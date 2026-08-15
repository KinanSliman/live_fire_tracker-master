# 🌍🔥 Live Fire Tracker

A real-time global wildfire tracker. A Node.js service pulls NASA FIRMS satellite
detections across 50 geographic regions, pushes them to browsers over WebSocket, and
archives each fetch cycle to MongoDB so you can scrub back through the last ~48 hours.
Fires render on an interactive 3D globe / 2D map built on MapLibre GL.

---

## ✨ Features

- **Live NASA FIRMS data** — VIIRS_SNPP_NRT detections refreshed every 3 hours.
- **Push updates over WebSocket** — no polling; new data is broadcast to every
  connected client the moment a fetch cycle completes.
- **Historical timeline** — the last 16 fetch cycles are stored in MongoDB Atlas
  and replayable from a timeline strip; historical fires render desaturated so
  they're never mistaken for live ones.
- **Severity scoring** — each detection is graded low/medium/high from Fire
  Radiative Power combined with the satellite's detection confidence, and the
  legend doubles as a filter.
- **3D globe + 2D styles** — MapLibre globe projection plus MapTiler satellite,
  streets, dark, and basic styles.
- **Reverse geocoding** — clicking a fire resolves city/state/country via OSM
  Nominatim, cached client-side to stay within rate limits.
- **Resilient connection** — exponential reconnect backoff (1s → 30s) with a
  visible connection state, and an error boundary around the map.

---

## 🏗️ Structure

The repo holds two independently deployable packages. There is no root
`package.json` — install and run each one separately.

```
client/    React 19 · Vite 7 · Redux Toolkit · MapLibre GL 5 · SASS   → Render static site
server/    Node · tsx · ws · Axios · PapaParse · MongoDB driver       → Render web service
```

```
NASA FIRMS API → server (fetch · score · persist) ─┬→ WebSocket → React client → MapLibre
                                                   └→ MongoDB Atlas (snapshot history)
                                                                       ↘ OSM Nominatim (client-side)
```

`src/shared/types.ts` is mirrored in both packages because they build separately and
cannot import across the boundary. **The server copy is the source of truth** — edit
it there and run `npm run sync:types` in `client/`. The client's `npm run typecheck`
fails if the two have drifted.

---

## ⚡ Setup

### 1. Clone

```bash
git clone https://github.com/KinanSliman/wildfire-tracker.git
```

### 2. Backend

```bash
cd server && npm install
```

Create `server/.env` from `server/.env.example`:

```
MAP_KEY=your_nasa_firms_map_key
MONGODB_USERNAME=your_atlas_username
MONGODB_PASSWORD=your_atlas_password
```

Get a FIRMS key at <https://firms.modaps.eosdis.nasa.gov/api/area/>. MongoDB is
optional — if it is unreachable the live feed still works, you just lose history.

```bash
npm run dev
```

Serves WebSocket **and** a `/health` JSON endpoint on port 5000.

`npm run dev` runs the TypeScript sources directly, so it always reflects your
latest edits. `npm start` does **not** compile — it runs whatever is already in
`dist/`, which is the right behaviour on Render (build is a separate step) but
means a stale `dist/` locally will silently run old code. Locally, use
`npm run dev`, or `npm run start:local` to build and run in one step.

### 3. Frontend

```bash
cd client && npm install
```

Create `client/.env` from `client/.env.example`:

```
VITE_MAPTILER_KEY=your_maptiler_key
VITE_WS_URL=ws://localhost:5000
```

Everything prefixed `VITE_` is baked into the static bundle and publicly readable —
keep the NASA and MongoDB credentials out of it.

```bash
npm run dev
```

---

## 📜 Scripts

Run these inside `client/` or `server/`, not at the repo root.

| Package | Script | What it does |
|---------|--------|--------------|
| server | `npm run dev` | Backend with watch/auto-restart (`tsx watch`, runs TS directly) |
| server | `npm run build` | Compile TypeScript to `dist/` |
| server | `npm start` | Run the **already compiled** backend — does NOT build first |
| server | `npm run start:local` | Build, then run — use this locally to avoid running a stale `dist/` |
| server | `npm run typecheck` | Type-check the backend without emitting |
| client | `npm run dev` | Vite dev server |
| client | `npm run build` | Production build to `dist/` |
| client | `npm run preview` | Serve the production build |
| client | `npm run typecheck` | Shared-types drift check, then `tsc` |
| client | `npm run sync:types` | Copy the server's `types.ts` over the client's |
| client | `npm run lint` | ESLint — TypeScript, React Hooks, React Refresh |

---

## 🚀 Deploying to Render

| | Root directory | Build command | Start / publish |
|---|---|---|---|
| **Backend** (web service) | `server` | `npm ci --include=dev && npm run build` | `npm start` |
| **Frontend** (static site) | `client` | `npm ci --include=dev && npm run build` | publish `client/dist` |

`--include=dev` is required, not optional. Render sets `NODE_ENV=production`, which
makes npm skip devDependencies — and the build tools live there (`typescript`,
`@types/*` for the backend; `vite`, `typescript` for the frontend). Without it the
backend build fails with implicit-`any` errors from the missing `@types` packages.

The backend **must** be compiled before it starts. `dist/` is gitignored, so the
build command has to include `npm run build` — and the start command must be
`npm start` (which runs `node dist/src/main.js`), never `node src/main.ts`.
Running the TypeScript entrypoint under plain `node` fails with
`ERR_MODULE_NOT_FOUND`: Node's type stripping does not remap the `.js` import
specifiers that NodeNext requires in source, so `./data/fetch_data.js` is looked
up literally and no such file exists until `tsc` emits it.

Set each package's environment variables in its own Render service.

### If the client can't connect to the server

Four things must all hold. The first three are the usual culprits.

**1. `VITE_WS_URL` must be set before the frontend is built.** Vite inlines `VITE_*`
values into the bundle at *build* time — there is no runtime lookup. Add the variable
to the static site's environment and then **redeploy**; setting it without rebuilding
changes nothing. Verify it landed:

```bash
grep -o 'wss://[^"]*' client/dist/assets/*.js
```

If that prints `ws://localhost:5000`, the variable was missing at build time. The app
also logs a console error on a hosted page when it detects this.

**2. It must be `wss://`, not `ws://`.** Browsers block insecure WebSockets opened
from an https page as mixed content. The client auto-upgrades `ws://` → `wss://` on
a secure page and warns, but set it correctly rather than relying on that.

**3. The backend must bind Render's assigned port.** It reads `process.env.PORT` and
falls back to 5000 for local dev. Never hardcode a port — Render routes external
traffic only to the port it assigns, so a hardcoded one is unreachable even though
the logs look healthy.

**4. MongoDB Atlas must allow Render's IPs.** Add Render's egress IPs (or `0.0.0.0/0`
for a hobby project) to the Atlas Network Access allowlist. This will not stop the
service from starting — the port binds before the DB connect and a DB failure is
non-fatal — but without it you lose the historical timeline, and the logs will show
a server-selection timeout.

The backend self-pings `/health` every 14 minutes when `RENDER_EXTERNAL_URL` is
present, so the free tier doesn't spin down between the 3-hour fetch cycles. Render
injects that variable automatically; nothing to configure. `/health` is also the
fastest way to check the backend independently of the frontend:

```bash
curl https://your-service.onrender.com/health
```

---

## 📚 More

- `PLAN.md` — the phased upgrade plan (phases 1–5 complete).
