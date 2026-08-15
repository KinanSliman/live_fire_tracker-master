/**
 * Keeps client/src/shared/types.ts identical to the server's copy.
 *
 * The two packages deploy separately on Render (client as a static site, server
 * as a web service), so neither can import across the boundary at build time and
 * the file has to be mirrored. This turns silent drift into a loud failure.
 *
 *   node scripts/sync-shared-types.mjs          copy server -> client
 *   node scripts/sync-shared-types.mjs --check  fail if they differ (CI/typecheck)
 *
 * The server is the source of truth: it produces FireRecord, so it owns the shape.
 * If the server copy is not on disk (an isolated single-package checkout), the
 * script exits 0 rather than breaking the build.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const clientCopy = resolve(here, "../src/shared/types.ts");
const serverCopy = resolve(here, "../../server/src/shared/types.ts");

const checkOnly = process.argv.includes("--check");

if (!existsSync(serverCopy)) {
  console.warn(
    "⚠️  server/src/shared/types.ts not found — skipping shared-types check " +
      "(expected in an isolated client-only checkout)."
  );
  process.exit(0);
}

const source = readFileSync(serverCopy, "utf8");
const current = existsSync(clientCopy) ? readFileSync(clientCopy, "utf8") : null;

if (source === current) {
  console.log("✅ shared types are in sync");
  process.exit(0);
}

if (checkOnly) {
  console.error(
    "❌ client/src/shared/types.ts has drifted from server/src/shared/types.ts.\n" +
      "   Edit the server copy (it is the source of truth), then run:\n" +
      "     npm run sync:types"
  );
  process.exit(1);
}

writeFileSync(clientCopy, source);
console.log("📄 synced client/src/shared/types.ts from the server copy");
