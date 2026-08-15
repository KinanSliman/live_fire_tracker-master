/**
 * Shared contract between the server and the client.
 *
 * This file is MIRRORED to client/src/shared/types.ts — the two packages deploy
 * separately on Render and cannot import across the boundary. This copy is the
 * source of truth; edit it here, then run `npm run sync:types` in client/.
 * `npm run typecheck` in client/ fails if the copies have drifted.
 */

export type Severity = "low" | "medium" | "high";

export interface RawFireRecord {
  latitude: string;
  longitude: string;
  frp: string;
  confidence: string;
  bright_ti4: string;
  acq_date: string;
  acq_time: string;
  instrument: string;
  region: string;
  [key: string]: string;
}

export interface FireRecord {
  latitude: string;
  longitude: string;
  frp: number;
  confidence: string;
  bright_ti4: string;
  acq_date: string;
  acq_time: string;
  instrument: string;
  region: string;
  severity: Severity;
  _id?: string;
}

export interface Snapshot {
  _id: string;
  fetchedAt: string;
  count: number;
  durationMs: number;
}

export interface WSMessage {
  type: string;
  data?: FireRecord[];
  count?: number;
  lastUpdateTime?: string | null;
  timestamp: string;
  message?: string;
  // History
  snapshots?: Snapshot[];
  snapshot?: Snapshot;
  snapshotId?: string;
}

export interface LocationInfo {
  country: string;
  city?: string;
  state?: string;
  displayName: string;
  rawAddress: Record<string, string>;
}

export type FilterState = {
  low: boolean;
  medium: boolean;
  high: boolean;
};

export interface FireState {
  fireData: FireRecord[];
  status: "idle" | "loading" | "succeeded" | "failed";
  error: string | null;
  connectionStatus: "disconnected" | "connecting" | "connected" | "reconnecting";
  lastUpdated: string | null;
  dataCount: number;
  // Phase 4 — history
  snapshots: Snapshot[];
  snapshotsStatus: "idle" | "loading" | "succeeded" | "failed";
  selectedSnapshot: string | null; // snapshotId — null means LIVE
  historicalData: FireRecord[];
}
