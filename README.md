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
| server | `npm run dev` | Backend with watch/auto-restart (`tsx watch`) |
| server | `npm start` | Backend, production |
| server | `npm run typecheck` | Type-check the backend |
| client | `npm run dev` | Vite dev server |
| client | `npm run build` | Production build to `dist/` |
| client | `npm run preview` | Serve the production build |
| client | `npm run typecheck` | Shared-types drift check, then `tsc` |
| client | `npm run sync:types` | Copy the server's `types.ts` over the client's |
| client | `npm run lint` | ESLint — TypeScript, React Hooks, React Refresh |

---

## 🚀 Deploying to Render

| | Root directory | Build | Start |
|---|---|---|---|
| **Backend** (web service) | `server` | `npm install` | `npm start` |
| **Frontend** (static site) | `client` | `npm install && npm run build` | publish `client/dist` |

Set each package's environment variables in its own Render service. Point the
frontend's `VITE_WS_URL` at the backend's `wss://` URL.

The backend self-pings `/health` every 14 minutes when `RENDER_EXTERNAL_URL` is
present, so the free tier doesn't spin down between the 3-hour fetch cycles. Render
injects that variable automatically; nothing to configure.

---

## 📚 More

- `CLAUDE.md` — architecture reference, WebSocket protocol, conventions.
- `PLAN.md` — the phased upgrade plan (phases 1–5 complete).
