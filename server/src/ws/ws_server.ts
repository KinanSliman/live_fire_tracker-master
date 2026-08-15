import { createServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import type { FireRecord } from "../shared/types.js";
import {
  getSnapshotList,
  getSnapshotById,
  getFiresBySnapshotId,
} from "../db/connectdb.js";

// Render (like most PaaS hosts) assigns a port via the PORT env var and routes
// external traffic ONLY to that port. Binding to a hardcoded port makes the
// service unreachable from outside, even though it looks healthy in the logs.
// 5000 stays as the local-dev default so client/.env.example keeps working.
const PORT = Number(process.env.PORT) || 5000;

let wss: WebSocketServer;
let totalData: FireRecord[] = [];
let lastUpdateTime: string | null = null;

export const start_ws_server = (
  dataRef: FireRecord[],
  updateTimeRef: string | null
): void => {
  if (dataRef) totalData = dataRef;
  if (updateTimeRef) lastUpdateTime = updateTimeRef;

  // Minimal HTTP server — handles health checks; WebSocket upgrades are handled by `wss`
  const httpServer = createServer((req, res) => {
    if (req.url === "/health" || req.url === "/") {
      const body = JSON.stringify({
        status: "ok",
        fires: totalData.length,
        lastUpdate: lastUpdateTime,
        uptime: Math.floor(process.uptime()),
      });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(body);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  wss = new WebSocketServer({
    server: httpServer, // attach to HTTP server instead of standalone port
    perMessageDeflate: {
      zlibDeflateOptions: { level: 6 },
      threshold: 1024,
    },
  });

  httpServer.listen(PORT, () => {
    console.log(`🔥 Server running on port ${PORT} (HTTP health + WebSocket)`);
  });

  wss.on("connection", (ws) => {
    console.log("✅ New client connected to WebSocket server");
    console.log(`📊 Total clients connected: ${wss.clients.size}`);

    if (totalData && totalData.length > 0) {
      const message = JSON.stringify({
        type: "INITIAL_DATA",
        data: totalData,
        count: totalData.length,
        lastUpdateTime,
        timestamp: new Date().toISOString(),
      });
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(message);
        console.log(`📤 Sent initial data (${totalData.length} records) to new client`);
      }
    }

    ws.on("message", async (raw) => {
      try {
        const parsedMessage = JSON.parse(raw.toString()) as {
          type: string;
          snapshotId?: string;
        };
        console.log(`📨 Received message type: ${parsedMessage.type}`);

        switch (parsedMessage.type) {
          case "REQUEST_ALL_DATA":
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({
                type: "ALL_DATA",
                data: totalData,
                count: totalData.length,
                lastUpdateTime,
                timestamp: new Date().toISOString(),
              }));
            }
            break;

          case "REQUEST_DATA_COUNT":
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({
                type: "DATA_COUNT",
                count: totalData.length,
                lastUpdateTime,
                timestamp: new Date().toISOString(),
              }));
            }
            break;

          case "REQUEST_LAST_UPDATE":
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({
                type: "LAST_UPDATE_TIME",
                lastUpdateTime,
                timestamp: new Date().toISOString(),
              }));
            }
            break;

          case "PING":
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({
                type: "PONG",
                lastUpdateTime,
                timestamp: new Date().toISOString(),
              }));
            }
            break;

          // ── History ───────────────────────────────────────────────────────

          case "REQUEST_SNAPSHOT_LIST":
            try {
              const snapshots = await getSnapshotList();
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({
                  type: "SNAPSHOT_LIST",
                  snapshots,
                  timestamp: new Date().toISOString(),
                }));
              }
            } catch (err) {
              console.error("❌ Error fetching snapshot list:", err);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "ERROR", message: "Failed to fetch snapshot list" }));
              }
            }
            break;

          case "REQUEST_SNAPSHOT":
            try {
              const { snapshotId } = parsedMessage;
              if (!snapshotId) {
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({ type: "ERROR", message: "snapshotId required" }));
                }
                break;
              }
              const [snapshot, fires] = await Promise.all([
                getSnapshotById(snapshotId),
                getFiresBySnapshotId(snapshotId),
              ]);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({
                  type: "SNAPSHOT_DATA",
                  snapshotId,
                  snapshot,
                  data: fires,
                  count: fires.length,
                  timestamp: new Date().toISOString(),
                }));
              }
            } catch (err) {
              console.error("❌ Error fetching snapshot:", err);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "ERROR", message: "Failed to fetch snapshot" }));
              }
            }
            break;
        }
      } catch (error) {
        console.error("❌ Error processing client message:", error);
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ERROR", message: "Invalid message format" }));
        }
      }
    });

    ws.on("close", (code, reason) => {
      console.log(`❌ Client disconnected. Code: ${code}, Reason: ${reason}`);
      console.log(`📊 Remaining clients: ${wss.clients.size}`);
    });

    ws.on("error", (error) => {
      console.error("❌ WebSocket client error:", error);
    });
  });

  wss.on("error", (error) => {
    console.error("❌ WebSocket server error:", error);
  });
};

export const broadcastDataUpdate = (): void => {
  if (!wss || !totalData) {
    console.log("❌ Cannot broadcast: WebSocket server or data not available");
    return;
  }

  const message = JSON.stringify({
    type: "DATA_UPDATED",
    data: totalData,
    count: totalData.length,
    lastUpdateTime,
    timestamp: new Date().toISOString(),
  });

  let sentCount = 0;
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
      sentCount++;
    }
  });

  console.log(`📢 Broadcasted data update to ${sentCount} clients`);
  console.log(`🕒 Last update time: ${lastUpdateTime}`);
};

export const updateDataReference = (
  newData: FireRecord[],
  updateTime: string
): void => {
  totalData = newData;
  lastUpdateTime = updateTime;
  console.log(`📝 Updated data reference with ${newData.length} records`);
  console.log(`🕒 Last update time set to: ${lastUpdateTime}`);
};
