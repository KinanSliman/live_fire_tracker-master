import { MongoClient, ObjectId, Db } from "mongodb";
import config from "../../config.js";
import type { FireRecord, Snapshot } from "../shared/types.js";

const SNAPSHOT_RETENTION = 16; // keep last 16 (~48h at 3h cycles)

const url = `mongodb+srv://${config.MONGODB_USERNAME}:${config.MONGODB_PASSWORD}@cluster0.shhuxk9.mongodb.net/`;
const client = new MongoClient(url);
let db: Db | undefined;

export const connectToDB = async (): Promise<Db> => {
  if (db) return db;
  try {
    console.log("🔌 Connecting to MongoDB...");
    await client.connect();
    db = client.db("FireData");
    // Indexes for fast history queries
    await db.collection("fires").createIndex({ snapshotId: 1 });
    await db.collection("snapshots").createIndex({ fetchedAt: -1 });
    console.log("✅ Connected to MongoDB");
    return db;
  } catch (err) {
    console.error("❌ DB Connection Error:", err);
    throw err;
  }
};

// ── Snapshot write ────────────────────────────────────────────────────────────

export const saveSnapshot = async (
  count: number,
  durationMs: number
): Promise<string> => {
  const database = await connectToDB();
  const result = await database.collection("snapshots").insertOne({
    fetchedAt: new Date(),
    count,
    durationMs,
  });
  return result.insertedId.toString();
};

export const saveFireRecords = async (
  fires: FireRecord[],
  snapshotId: string
): Promise<void> => {
  if (fires.length === 0) return;
  const database = await connectToDB();
  const docs = fires.map(({ _id: _ignored, ...rest }) => ({
    ...rest,
    snapshotId: new ObjectId(snapshotId),
  }));
  await database.collection("fires").insertMany(docs);
  console.log(`📥 Saved ${fires.length} fire records to snapshot ${snapshotId}`);
};

export const pruneOldSnapshots = async (
  keepCount: number = SNAPSHOT_RETENTION
): Promise<void> => {
  const database = await connectToDB();
  const all = await database
    .collection("snapshots")
    .find({})
    .sort({ fetchedAt: 1 })
    .toArray();

  const toDelete = all.slice(0, Math.max(0, all.length - keepCount));
  if (toDelete.length === 0) return;

  const ids = toDelete.map((s) => s._id);
  await database.collection("fires").deleteMany({ snapshotId: { $in: ids } });
  await database.collection("snapshots").deleteMany({ _id: { $in: ids } });
  console.log(`🗑️  Pruned ${toDelete.length} old snapshot(s)`);
};

// ── Snapshot read ─────────────────────────────────────────────────────────────

export const getSnapshotList = async (): Promise<Snapshot[]> => {
  const database = await connectToDB();
  const docs = await database
    .collection("snapshots")
    .find({})
    .sort({ fetchedAt: -1 })
    .limit(SNAPSHOT_RETENTION)
    .toArray();

  return docs.map((s) => ({
    _id: s._id.toString(),
    fetchedAt: s.fetchedAt instanceof Date ? s.fetchedAt.toISOString() : String(s.fetchedAt),
    count: s.count as number,
    durationMs: s.durationMs as number,
  }));
};

export const getSnapshotById = async (
  snapshotId: string
): Promise<Snapshot | null> => {
  const database = await connectToDB();
  const doc = await database
    .collection("snapshots")
    .findOne({ _id: new ObjectId(snapshotId) });

  if (!doc) return null;
  return {
    _id: doc._id.toString(),
    fetchedAt: doc.fetchedAt instanceof Date ? doc.fetchedAt.toISOString() : String(doc.fetchedAt),
    count: doc.count as number,
    durationMs: doc.durationMs as number,
  };
};

export const getFiresBySnapshotId = async (
  snapshotId: string
): Promise<FireRecord[]> => {
  const database = await connectToDB();
  const docs = await database
    .collection("fires")
    .find({ snapshotId: new ObjectId(snapshotId) })
    .toArray();

  return docs.map((doc) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { _id, snapshotId: _sid, ...rest } = doc;
    return { ...rest, _id: _id.toString() } as FireRecord;
  });
};
