import https from "node:https";
import http from "node:http";
import { fetchRegionData } from "./data/fetch_data.js";
import COUNTRY_BOUNDS from "./constants/CONSTANTS.js";
import {
  start_ws_server,
  broadcastDataUpdate,
  updateDataReference,
} from "./ws/ws_server.js";
import {
  connectToDB,
  saveSnapshot,
  saveFireRecords,
  pruneOldSnapshots,
} from "./db/connectdb.js";
import type { FireRecord, RawFireRecord, Severity } from "./shared/types.js";

// Pulls the useful part out of an axios-style failure. The full error object dumps
// the entire request/response including headers, which buries the actual cause —
// the API's message body is what tells you what went wrong.
function describeFetchError(err: unknown): string {
  if (typeof err === "object" && err !== null && "response" in err) {
    const response = (err as { response?: { status?: number; data?: unknown } }).response;
    if (response) {
      return `HTTP ${response.status} — ${String(response.data).trim().slice(0, 200)}`;
    }
  }
  return err instanceof Error ? err.message : String(err);
}

// ── Severity scoring ───────────────────────────────────────────────────────────
// Factors in both FRP (Fire Radiative Power) and detection confidence.
function getSeverity(frp: number, confidence: string): Severity {
  const conf = confidence.toLowerCase();
  if (frp >= 50 && conf !== "low") return "high";
  if (frp >= 30 || (frp >= 20 && conf === "high")) return "medium";
  return "low";
}

let isInitiateRunning = false;
let totalData: FireRecord[] = [];
let lastUpdateTime: string | null = null;

const initiate = async (): Promise<void> => {
  if (isInitiateRunning) {
    console.log("⚠️ Initiate is already running, skipping...");
    return;
  }

  isInitiateRunning = true;
  totalData = [];
  const fetchStartTime = Date.now();
  console.log("🚀 Starting data fetch cycle...");

  const failedRegions: string[] = [];

  try {
    const regions = Object.entries(COUNTRY_BOUNDS);
    const totalRegions = regions.length;

    for (let index = 0; index < totalRegions; index++) {
      const [regionName, coordinates] = regions[index];

      console.log(`📡 [${index + 1}/${totalRegions}] Fetching data for ${regionName}...`);
      // One bad region must not abort the cycle. Previously a single rejection threw
      // straight out of the loop, so a fault in region 1 meant zero data overall.
      const regionData = await fetchRegionData(regionName, coordinates).catch(
        (regionError: unknown): RawFireRecord[] => {
          failedRegions.push(regionName);
          console.error(`❌ Failed to fetch ${regionName}: ${describeFetchError(regionError)}`);
          return [];
        }
      );
      console.log(`✅ Fetched ${regionData.length} records for ${regionName}`);

      if (regionData.length > 0) {
        const filteredData: FireRecord[] = regionData
          .map((d) => {
            const frp = Number(d.frp);
            return {
              // Trim to exactly the fields the frontend consumes — drops extra CSV columns
              latitude: d.latitude,
              longitude: d.longitude,
              frp,
              confidence: d.confidence,
              bright_ti4: d.bright_ti4,
              acq_date: d.acq_date,
              acq_time: d.acq_time,
              instrument: d.instrument,
              region: regionName,
              severity: getSeverity(frp, d.confidence),
            } satisfies FireRecord;
          })
          .filter((d) => d.frp >= 20);

        const dataSizeBytes = Buffer.byteLength(JSON.stringify(filteredData), "utf8");
        console.log(
          `Region ${regionName} size: ${dataSizeBytes} bytes (${(dataSizeBytes / 1024).toFixed(2)} KB)`
        );

        totalData.push(...filteredData);
        console.log("Total fetched so far:", totalData.length);
      } else {
        console.log(`⚠️ No fire data for ${regionName}`);
      }

      if (index < totalRegions - 1) {
        await new Promise<void>((resolve) => setTimeout(resolve, 2000));
      }
    }

    lastUpdateTime = new Date().toISOString();
    const durationMs = Date.now() - fetchStartTime;
    if (failedRegions.length > 0) {
      console.warn(
        `⚠️ ${failedRegions.length}/${Object.keys(COUNTRY_BOUNDS).length} regions failed: ${failedRegions.join(", ")}`
      );
    }
    console.log("🎉 All regions processed successfully");
    console.log(`🕒 Last update time: ${lastUpdateTime} (took ${(durationMs / 1000).toFixed(1)}s)`);

    // Update live in-memory feed and broadcast — always runs regardless of DB
    updateDataReference(totalData, lastUpdateTime);
    broadcastDataUpdate();

    // Persist to MongoDB — failure here does NOT affect the live feed
    try {
      const snapshotId = await saveSnapshot(totalData.length, durationMs);
      await saveFireRecords(totalData, snapshotId);
      await pruneOldSnapshots();
      console.log(`💾 Snapshot ${snapshotId} saved to MongoDB`);
    } catch (dbError) {
      console.error("❌ Failed to save snapshot to DB (live feed unaffected):", dbError);
    }
  } catch (error) {
    console.error("❌ Error in initiate function:", error);
  } finally {
    isInitiateRunning = false;
  }
};

// ── Keep-alive ping ────────────────────────────────────────────────────────────
// Render free tier spins down after 15 min of HTTP inactivity.
// RENDER_EXTERNAL_URL is injected automatically by Render — no manual config needed.
function startKeepAlive(): void {
  const selfUrl = process.env.RENDER_EXTERNAL_URL;
  if (!selfUrl) {
    console.log("ℹ️  RENDER_EXTERNAL_URL not set — keep-alive disabled (local dev)");
    return;
  }

  const INTERVAL_MS = 14 * 60 * 1000; // 14 min — just under Render's 15-min cutoff
  const ping = selfUrl.startsWith("https://") ? https : http;

  setInterval(() => {
    ping
      .get(`${selfUrl}/health`, (res) => {
        console.log(`🏓 Keep-alive ping → ${res.statusCode}`);
        res.resume(); // drain response so socket closes cleanly
      })
      .on("error", (err) => {
        console.error("❌ Keep-alive ping failed:", err.message);
      });
  }, INTERVAL_MS);

  console.log(`🏓 Keep-alive enabled — pinging ${selfUrl}/health every 14 min`);
}

const startServer = async (): Promise<void> => {
  // Bind the port FIRST, before anything that can block.
  // Render routes external traffic only once the port is listening, and
  // connectToDB() stalls for the driver's full ~30s server-selection timeout when
  // Atlas is unreachable (a missing IP allowlist entry is the usual cause). Doing
  // the DB connect first left the port unbound through that window, so the
  // platform saw a dead service and clients could never connect.
  start_ws_server(totalData, lastUpdateTime);

  startKeepAlive();

  // Attempt DB connection — non-fatal, live feed works without it
  try {
    await connectToDB();
  } catch (dbError) {
    console.error("⚠️ MongoDB unavailable at startup — historical data disabled:", dbError);
  }

  try {
    await initiate();

    const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
    setInterval(async () => {
      await initiate();
    }, THREE_HOURS_MS);
    console.log(`🕒 Scheduled data fetch every 3 hours (${THREE_HOURS_MS} ms)`);
  } catch (error) {
    console.error("❌ Failed to start server:", error);
  }
};

startServer();
