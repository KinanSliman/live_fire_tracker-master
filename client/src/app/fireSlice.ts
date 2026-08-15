import { createSlice, createAsyncThunk, type PayloadAction } from "@reduxjs/toolkit";
import type { FireRecord, FireState, Snapshot, WSMessage } from "../shared/types";

let socket: WebSocket | null = null;

// Minimal dispatch type to avoid circular imports with store.ts
type SliceDispatch = (action: { type: string; payload?: unknown }) => void;

// ── Reconnect backoff state (module-level) ────────────────────────────────────
let storedDispatch: SliceDispatch | null = null;
let reconnectDelay = 1_000; // ms; starts at 1s
const MAX_RECONNECT_DELAY = 30_000;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleReconnect(): void {
  if (reconnectTimer) clearTimeout(reconnectTimer);

  const delay = reconnectDelay;
  reconnectDelay = Math.min(reconnectDelay * 2, MAX_RECONNECT_DELAY);
  console.log(`🔄 Reconnecting in ${(delay / 1000).toFixed(1)}s...`);

  reconnectTimer = setTimeout(() => {
    if (!storedDispatch) return;
    storedDispatch(webSocketReconnecting());
    // Call inner function directly (bypasses thunk middleware, avoids circular import)
    connectWebSocketInternal()(storedDispatch).catch(() => {
      // onclose will fire after failure and schedule the next retry
    });
  }, delay);
}

// ── WebSocket URL resolution ──────────────────────────────────────────────────
// Vite inlines VITE_* at BUILD time, not at runtime. If the variable is missing
// when the static site is built, the deployed bundle ships the localhost fallback
// and every connection fails on the hosted page with no obvious cause.
function resolveWebSocketUrl(): string {
  const configured: string | undefined = import.meta.env.VITE_WS_URL?.trim();
  const pageIsSecure = window.location.protocol === "https:";

  if (!configured) {
    if (pageIsSecure) {
      console.error(
        "❌ VITE_WS_URL was not set when this bundle was built, so it is falling " +
          "back to ws://localhost:5000 — which cannot work on a hosted page. Set " +
          "VITE_WS_URL in the static site's environment and REDEPLOY (rebuilding " +
          "is required; changing the variable alone does nothing)."
      );
    }
    return "ws://localhost:5000";
  }

  // Catch malformed values early. Pasting a full https:// URL after the wss://
  // prefix ("wss://https://host") is an easy mistake and produces a socket that
  // can never connect, with a browser error that names no cause.
  if (!/^wss?:\/\/[^/]/.test(configured) || /^wss?:\/\/\w+:\/\//.test(configured)) {
    console.error(
      `❌ VITE_WS_URL is not a valid WebSocket URL: "${configured}". It must start ` +
        `with ws:// or wss:// followed directly by the host — e.g. ` +
        `"wss://my-service.onrender.com", not "wss://https://my-service.onrender.com".`
    );
  }

  // Browsers block insecure WebSockets opened from an https page as mixed content.
  if (pageIsSecure && configured.startsWith("ws://")) {
    const upgraded = `wss://${configured.slice("ws://".length)}`;
    console.warn(
      `⚠️ VITE_WS_URL is "${configured}" but this page is served over https — ` +
        `browsers block insecure WebSockets as mixed content. Using "${upgraded}" ` +
        `instead; update the environment variable to use wss:// directly.`
    );
    return upgraded;
  }

  return configured;
}

// ──────────────────────────────────────────────────────────────────────────────

const connectWebSocketInternal = () => (dispatch: SliceDispatch): Promise<void> => {
  return new Promise((resolve, reject) => {
    storedDispatch = dispatch; // save for reconnect use

    // Cancel any pending reconnect timer when making a new connection attempt
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    const WS_URL = resolveWebSocketUrl();
    console.log(`🔌 Connecting to ${WS_URL}`);

    socket = new WebSocket(WS_URL);

    socket.onopen = () => {
      console.log("✅ WebSocket connected");
      reconnectDelay = 1_000; // reset backoff on success
      dispatch(webSocketConnected());
      resolve();
    };

    socket.onmessage = (event: MessageEvent) => {
      try {
        const message = JSON.parse(event.data as string) as WSMessage;
        dispatch(handleWebSocketMessage(message));
      } catch (error) {
        console.error("❌ Error parsing message:", error);
      }
    };

    socket.onerror = () => {
      reject(new Error("WebSocket connection error"));
    };

    socket.onclose = () => {
      console.log("🔌 WebSocket disconnected");
      dispatch(webSocketDisconnected());
      scheduleReconnect();
    };
  });
};

const requestDataAndWait = (
  resolve: (value: { data: FireRecord[]; lastUpdateTime: string }) => void,
  reject: (reason: Error) => void
): void => {
  const handleResponse = (event: MessageEvent) => {
    try {
      const message = JSON.parse(event.data as string) as WSMessage;
      if (message.type === "ALL_DATA" || message.type === "INITIAL_DATA") {
        socket!.removeEventListener("message", handleResponse);
        resolve({
          data: message.data ?? [],
          lastUpdateTime: message.lastUpdateTime || message.timestamp,
        });
      }
    } catch (error) {
      socket!.removeEventListener("message", handleResponse);
      reject(error instanceof Error ? error : new Error("Parse error"));
    }
  };

  socket!.addEventListener("message", handleResponse);
  socket!.send(JSON.stringify({ type: "REQUEST_ALL_DATA" }));

  setTimeout(() => {
    socket?.removeEventListener("message", handleResponse);
    reject(new Error("Request timeout"));
  }, 10000);
};

export const fetchFireData = createAsyncThunk(
  "fire/fetchFireData",
  async (_, { rejectWithValue, dispatch }) => {
    return new Promise<{ data: FireRecord[]; lastUpdateTime: string }>(
      (resolve, reject) => {
        if (!socket || socket.readyState !== WebSocket.OPEN) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (dispatch as any)(connectWebSocketInternal())
            .then(() => requestDataAndWait(resolve, reject))
            .catch((error: Error) => {
              reject(rejectWithValue(error.message || "Connection failed"));
            });
        } else {
          requestDataAndWait(resolve, reject);
        }
      }
    );
  }
);

export const requestLastUpdate = createAsyncThunk(
  "fire/requestLastUpdate",
  async (_, { rejectWithValue }) => {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return rejectWithValue("WebSocket not connected");
    }

    return new Promise<string>((resolve, reject) => {
      const handleResponse = (event: MessageEvent) => {
        try {
          const message = JSON.parse(event.data as string) as WSMessage;
          if (message.type === "LAST_UPDATE_TIME") {
            socket!.removeEventListener("message", handleResponse);
            resolve(message.lastUpdateTime ?? message.timestamp);
          }
        } catch (error) {
          console.error("❌ Error parsing LAST_UPDATE_TIME:", error);
          socket!.removeEventListener("message", handleResponse);
          reject(rejectWithValue("Failed to parse update time response"));
        }
      };

      socket!.addEventListener("message", handleResponse);
      socket!.send(JSON.stringify({ type: "REQUEST_LAST_UPDATE" }));

      setTimeout(() => {
        socket?.removeEventListener("message", handleResponse);
        reject(rejectWithValue("Last update request timeout"));
      }, 5000);
    });
  }
);

export const connectWebSocket = createAsyncThunk(
  "fire/connectWebSocket",
  async (_, { dispatch }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (dispatch as any)(connectWebSocketInternal());
  }
);

// ── History thunks ─────────────────────────────────────────────────────────────
// NOTE: no component currently uses these. The Timeline UI was removed from the
// homepage — users only care about current fires — but the server still records a
// snapshot every fetch cycle, so this client-side plumbing is kept deliberately:
// restoring the feature means re-adding a component, not rebuilding the data path.

export const fetchSnapshotList = createAsyncThunk(
  "fire/fetchSnapshotList",
  async (_, { rejectWithValue }) => {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return rejectWithValue("WebSocket not connected");
    }

    return new Promise<Snapshot[]>((resolve, reject) => {
      const handleResponse = (event: MessageEvent) => {
        try {
          const message = JSON.parse(event.data as string) as WSMessage;
          if (message.type === "SNAPSHOT_LIST") {
            socket!.removeEventListener("message", handleResponse);
            resolve(message.snapshots ?? []);
          }
        } catch (error) {
          console.error("❌ Error parsing SNAPSHOT_LIST:", error);
          socket!.removeEventListener("message", handleResponse);
          reject(rejectWithValue("Failed to parse snapshot list response"));
        }
      };

      socket!.addEventListener("message", handleResponse);
      socket!.send(JSON.stringify({ type: "REQUEST_SNAPSHOT_LIST" }));

      setTimeout(() => {
        socket?.removeEventListener("message", handleResponse);
        reject(rejectWithValue("Snapshot list request timeout"));
      }, 10000);
    });
  }
);

export const fetchSnapshot = createAsyncThunk(
  "fire/fetchSnapshot",
  async (snapshotId: string, { rejectWithValue }) => {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return rejectWithValue("WebSocket not connected");
    }

    return new Promise<{ snapshot: Snapshot; data: FireRecord[] }>((resolve, reject) => {
      const handleResponse = (event: MessageEvent) => {
        try {
          const message = JSON.parse(event.data as string) as WSMessage;
          if (message.type === "SNAPSHOT_DATA" && message.snapshotId === snapshotId) {
            socket!.removeEventListener("message", handleResponse);
            resolve({
              snapshot: message.snapshot!,
              data: message.data ?? [],
            });
          }
        } catch (error) {
          console.error("❌ Error parsing SNAPSHOT_DATA:", error);
          socket!.removeEventListener("message", handleResponse);
          reject(rejectWithValue("Failed to parse snapshot data response"));
        }
      };

      socket!.addEventListener("message", handleResponse);
      socket!.send(JSON.stringify({ type: "REQUEST_SNAPSHOT", snapshotId }));

      setTimeout(() => {
        socket?.removeEventListener("message", handleResponse);
        reject(rejectWithValue("Snapshot data request timeout"));
      }, 15000);
    });
  }
);

// ──────────────────────────────────────────────────────────────────────────────

const initialState: FireState = {
  fireData: [],
  status: "idle",
  error: null,
  connectionStatus: "disconnected",
  lastUpdated: null,
  dataCount: 0,
  // Phase 4 — history
  snapshots: [],
  snapshotsStatus: "idle",
  selectedSnapshot: null,
  historicalData: [],
};

const fireSlice = createSlice({
  name: "fire",
  initialState,
  reducers: {
    clearFireData: (state) => {
      state.fireData = [];
      state.dataCount = 0;
      state.lastUpdated = null;
    },
    webSocketConnected: (state) => {
      state.connectionStatus = "connected";
      state.error = null;
    },
    webSocketDisconnected: (state) => {
      state.connectionStatus = "disconnected";
    },
    webSocketReconnecting: (state) => {
      state.connectionStatus = "reconnecting";
    },
    switchToLive: (state) => {
      state.selectedSnapshot = null;
      state.historicalData = [];
    },
    handleWebSocketMessage: (state, action: PayloadAction<WSMessage>) => {
      const message = action.payload;

      switch (message.type) {
        case "INITIAL_DATA":
        case "ALL_DATA":
        case "DATA_UPDATED":
          state.fireData = message.data ?? [];
          state.dataCount = message.count ?? message.data?.length ?? 0;
          state.lastUpdated = message.lastUpdateTime ?? message.timestamp;
          state.status = "succeeded";
          state.error = null;
          // New fetch cycle: mark the snapshot list stale so it refetches if the
          // history UI is ever reinstated (see the note on the history state below).
          if (message.type === "DATA_UPDATED") {
            state.snapshotsStatus = "idle";
          }
          break;

        case "DATA_COUNT":
          state.dataCount = message.count ?? 0;
          state.lastUpdated = message.lastUpdateTime ?? state.lastUpdated;
          break;

        case "LAST_UPDATE_TIME":
          state.lastUpdated = message.lastUpdateTime ?? null;
          break;

        case "SNAPSHOT_LIST":
          state.snapshots = message.snapshots ?? [];
          state.snapshotsStatus = "succeeded";
          break;

        case "SNAPSHOT_DATA":
          state.historicalData = message.data ?? [];
          state.selectedSnapshot = message.snapshot?._id ?? null;
          break;

        case "ERROR":
          state.error = message.message ?? "Unknown error";
          state.status = "failed";
          break;

        case "PONG":
          if (message.lastUpdateTime) {
            state.lastUpdated = message.lastUpdateTime;
          }
          break;
      }
    },
    updateLastUpdated: (state, action: PayloadAction<string>) => {
      state.lastUpdated = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchFireData.pending, (state) => {
        state.status = "loading";
        state.connectionStatus = "connecting";
      })
      .addCase(fetchFireData.fulfilled, (state, action) => {
        state.status = "succeeded";
        state.fireData = action.payload.data;
        state.lastUpdated = action.payload.lastUpdateTime;
        state.dataCount = action.payload.data.length;
        state.connectionStatus = "connected";
        state.error = null;
      })
      .addCase(fetchFireData.rejected, (state, action) => {
        state.status = "failed";
        state.connectionStatus = "disconnected";
        state.error = action.payload as string;
      })
      .addCase(requestLastUpdate.fulfilled, (state, action) => {
        state.lastUpdated = action.payload;
      })
      // Snapshot list
      .addCase(fetchSnapshotList.pending, (state) => {
        state.snapshotsStatus = "loading";
      })
      .addCase(fetchSnapshotList.fulfilled, (state, action) => {
        state.snapshots = action.payload;
        state.snapshotsStatus = "succeeded";
      })
      .addCase(fetchSnapshotList.rejected, (state) => {
        state.snapshotsStatus = "failed";
      })
      // Snapshot data
      .addCase(fetchSnapshot.fulfilled, (state, action) => {
        state.historicalData = action.payload.data;
        state.selectedSnapshot = action.payload.snapshot._id;
      });
  },
});

export const {
  clearFireData,
  webSocketConnected,
  webSocketDisconnected,
  webSocketReconnecting,
  switchToLive,
  handleWebSocketMessage,
  updateLastUpdated,
} = fireSlice.actions;

export default fireSlice.reducer;
