import { useEffect, useRef, useState, useCallback } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useSelector, useDispatch } from "react-redux";
import { fetchFireData, fetchSnapshotList, switchToLive } from "../app/fireSlice";
import type { AppDispatch, RootState } from "../app/store";
import MapStyleSelector from "./MapStyleSelector";
import { MAPTILER_STYLES, type MapStyle } from "./mapTilerStyles";
import Info from "./Info";
import FireDetails from "./FireDetails";
import Timeline from "./Timeline";
import config from "./config";
import type { FireRecord, FilterState } from "../shared/types";

const MAPTILLER_KEY = config.MAPTILER_KEY;
void MAPTILLER_KEY; // referenced via MAPTILER_STYLES urls

interface MapProps {
  onMapMove?: (
    lng: number,
    lat: number,
    zoom: number,
    pitch: number,
    bearing: number
  ) => void;
}

function relativeTime(isoString: string): string {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const hours = Math.floor(diffMs / 3_600_000);
  const days = Math.floor(diffMs / 86_400_000);
  if (hours < 1) return "< 1h ago";
  if (days < 1) return `${hours}h ago`;
  return `${days}d ago`;
}

export default function Map({ onMapMove }: MapProps) {
  const mapContainer = useRef<HTMLDivElement | null>(null);
  const map = useRef<maplibregl.Map | null>(null);
  // Records currently drawn on the map, indexed exactly as the layer features are.
  // The click handler is registered once and reads this — never a stale closure.
  const renderedData = useRef<FireRecord[]>([]);
  const dispatch = useDispatch<AppDispatch>();

  const {
    fireData,
    status,
    connectionStatus,
    lastUpdated,
    dataCount,
    snapshots,
    snapshotsStatus,
    selectedSnapshot,
    historicalData,
  } = useSelector((state: RootState) => state.fire);

  // Derived display data: historical when a snapshot is selected, live otherwise
  const displayData = selectedSnapshot ? historicalData : fireData;
  const isHistorical = selectedSnapshot !== null;

  const [selectedStyle, setSelectedStyle] = useState("streets");
  const [mapLoaded, setMapLoaded] = useState(false);
  const [activeFilters, setActiveFilters] = useState<FilterState>({
    low: true,
    medium: true,
    high: true,
  });
  const [selectedFire, setSelectedFire] = useState<FireRecord | null>(null);

  const formatLastUpdateTime = (isoString: string | null): string => {
    if (!isoString) return "Never";

    const date = new Date(isoString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);

    if (diffMins < 1) return "Just now";
    if (diffMins < 60)
      return `${diffMins} minute${diffMins === 1 ? "" : "s"} ago`;
    if (diffHours < 24)
      return `${diffHours} hour${diffHours === 1 ? "" : "s"} ago`;

    return (
      date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) +
      " • " +
      date.toLocaleDateString([], { month: "short", day: "numeric" })
    );
  };

  const handleFireClick = useCallback((fire: FireRecord) => {
    setSelectedFire(fire);
  }, []);

  const handleCloseFireDetails = useCallback(() => {
    setSelectedFire(null);
  }, []);

  const throttle = useCallback((func: () => void, limit: number) => {
    let inThrottle = false;
    return () => {
      if (!inThrottle) {
        func();
        inThrottle = true;
        setTimeout(() => {
          inThrottle = false;
        }, limit);
      }
    };
  }, []);

  // Setting state is enough — the render effect below reacts to `activeFilters`.
  const handleFilterChange = useCallback((filters: FilterState) => {
    setActiveFilters(filters);
  }, []);

  const emitMapMovement = useCallback(() => {
    if (!map.current || !onMapMove) return;
    const center = map.current.getCenter();
    const zoom = map.current.getZoom();
    const pitch = map.current.getPitch();
    const bearing = map.current.getBearing();
    onMapMove(center.lng, center.lat, zoom, pitch, bearing);
  }, [onMapMove]);

  // Fetch fire data on first mount if idle
  useEffect(() => {
    if (status === "idle" && fireData.length === 0) {
      dispatch(fetchFireData());
    }
  }, [dispatch, fireData.length, status]);

  // Fetch snapshot list whenever connection is live and list is stale
  useEffect(() => {
    if (connectionStatus === "connected" && snapshotsStatus === "idle") {
      dispatch(fetchSnapshotList());
    }
  }, [connectionStatus, snapshotsStatus, dispatch]);

  // Clear selected fire when switching data source
  useEffect(() => {
    setSelectedFire(null);
  }, [selectedSnapshot]);

  useEffect(() => {
    if (map.current) return;
    const styleObj = MAPTILER_STYLES.find((s) => s.value === selectedStyle);
    if (!styleObj) return;
    initializeMap(styleObj);

    // Tear the map down on unmount — this releases every listener bound to the
    // instance, including the layer-scoped ones registered in initializeMap.
    return () => {
      map.current?.remove();
      map.current = null;
      renderedData.current = [];
      setMapLoaded(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Projection is a map-level setting, not part of the tile style — it has to be
  // re-applied whenever the selected style switches between 3D and 2D.
  const applyProjection = (m: maplibregl.Map, styleType: MapStyle["type"]) => {
    m.setProjection({ type: styleType === "3d" ? "globe" : "mercator" });
  };

  const initializeMap = (styleObj: MapStyle) => {
    if (!mapContainer.current) return;

    const m = new maplibregl.Map({
      container: mapContainer.current,
      style: styleObj.url,
      center: [0, 0],
      zoom: 1.5,
      // MapLibre 5 moved antialias here from the top level; the old top-level
      // option was silently ignored (it was hidden behind an `any` cast).
      canvasContextAttributes: { antialias: true },
    });
    map.current = m;

    const throttledEmitMovement = throttle(emitMapMovement, 50);

    m.on("load", () => {
      console.log("Map loaded successfully");
      applyProjection(m, styleObj.type);
      setMapLoaded(true);
      emitMapMovement();
    });

    m.on("move", throttledEmitMovement);
    m.on("rotate", throttledEmitMovement);
    m.on("zoom", throttledEmitMovement);
    m.on("pitch", throttledEmitMovement);

    // Layer-scoped handlers are registered ONCE per map instance. They survive the
    // fires-layer being removed and re-added, so registering them per render would
    // stack duplicates that each fire with stale data.
    m.on("click", "fires-layer", (e: maplibregl.MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      if (!feature) return;
      const index = feature.properties?.featureIndex;
      const fire =
        typeof index === "number" ? renderedData.current[index] : undefined;
      handleFireClick(fire ?? (feature.properties as unknown as FireRecord));
    });

    m.on("mouseenter", "fires-layer", () => {
      m.getCanvas().style.cursor = "pointer";
    });

    m.on("mouseleave", "fires-layer", () => {
      m.getCanvas().style.cursor = "";
    });
  };

  const removeFireLayers = () => {
    if (!map.current) return;
    try {
      if (map.current.getLayer("fires-layer")) {
        map.current.removeLayer("fires-layer");
      }
      if (map.current.getSource("fires")) {
        map.current.removeSource("fires");
      }
    } catch (error) {
      console.log("Error removing fire layers:", error);
    }
  };

  const addFirePoints = (
    data: FireRecord[],
    filters: FilterState = activeFilters,
    historical: boolean = false
  ) => {
    if (!map.current || !data?.length) {
      console.log("Cannot add fire points - missing map or data");
      return;
    }

    try {
      removeFireLayers();

      const validFireData = data.filter(
        (f) =>
          f.longitude != null &&
          f.latitude != null &&
          !isNaN(Number(f.longitude)) &&
          !isNaN(Number(f.latitude)) &&
          filters[f.severity]
      );

      if (validFireData.length === 0) {
        console.warn("No valid coordinates in fire data after filtering");
        renderedData.current = [];
        removeFireLayers();
        return;
      }

      console.log(`Adding ${validFireData.length} fire points after filtering`);

      // Live records carry no `_id` (it only exists on records read back from
      // MongoDB), so features are identified by their position in this array.
      renderedData.current = validFireData;

      const geojson: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features: validFireData.map((f, featureIndex) => ({
          type: "Feature",
          geometry: {
            type: "Point",
            coordinates: [Number(f.longitude), Number(f.latitude)],
          },
          properties: {
            ...f,
            featureIndex,
            date: f.acq_date, // explicit alias
          },
        })),
      };

      map.current.addSource("fires", { type: "geojson", data: geojson });

      // Historical mode uses muted colours and reduced opacity
      const colors = historical
        ? { low: "#b5cc7a", medium: "#e8c46a", high: "#e07b50", fallback: "#888" }
        : { low: "green", medium: "orange", high: "red", fallback: "gray" };
      const opacity = historical ? 0.55 : 0.85;

      map.current.addLayer({
        id: "fires-layer",
        type: "circle",
        source: "fires",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 3, 10, 7],
          "circle-color": [
            "match",
            ["get", "severity"],
            "low", colors.low,
            "medium", colors.medium,
            "high", colors.high,
            colors.fallback,
          ],
          "circle-stroke-color": "white",
          "circle-stroke-width": 0.6,
          "circle-opacity": opacity,
        },
      });

      console.log("Fire layer added successfully with filters");
    } catch (error) {
      console.error("Error adding fire points:", error);
    }
  };

  const handleStyleChange = (newStyle: string) => {
    if (!map.current) return;

    setSelectedStyle(newStyle);
    const styleObj = MAPTILER_STYLES.find((s) => s.value === newStyle);
    if (!styleObj) return;

    const m = map.current;
    removeFireLayers();
    m.setStyle(styleObj.url);

    m.once("idle", () => {
      console.log("New style fully loaded and idle:", newStyle);
      applyProjection(m, styleObj.type);
      if (displayData?.length) {
        console.log("Re-adding fire points after style change");
        addFirePoints(displayData, activeFilters, isHistorical);
      }
    });
  };

  // Re-render fire points whenever display data or filters change
  useEffect(() => {
    const m = map.current;
    if (!mapLoaded || !m || !displayData?.length) return;

    const addPointsWhenIdle = () => {
      console.log("Map is idle, adding fire points");
      addFirePoints(displayData, activeFilters, isHistorical);
    };

    if (m.isMoving() || m.isZooming()) {
      console.log("Data loaded, waiting for map to be idle before adding points");
      m.once("idle", addPointsWhenIdle);
      // Same reference as the one registered — this `off` actually unregisters.
      return () => {
        m.off("idle", addPointsWhenIdle);
      };
    }

    addPointsWhenIdle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayData, mapLoaded, activeFilters, isHistorical]);

  // Find snapshot metadata for the banner label
  const selectedSnap = selectedSnapshot
    ? snapshots.find((s) => s._id === selectedSnapshot)
    : null;

  return (
    <div style={{ width: "100%", height: "100vh", position: "relative" }}>
      {/* ── CSS for spinner animation ─────────────────────────────────────── */}
      <style>{`@keyframes _spin { to { transform: rotate(360deg); } }`}</style>

      {/* ── Loading skeleton — shown only during the very first data load ─── */}
      {status === "loading" && fireData.length === 0 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 900,
            background: "rgba(0,0,0,0.18)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              background: "rgba(0,0,0,0.75)",
              color: "white",
              padding: "14px 22px",
              borderRadius: 10,
              display: "flex",
              alignItems: "center",
              gap: 12,
              fontSize: 14,
              boxShadow: "0 4px 16px rgba(0,0,0,0.4)",
            }}
          >
            <div
              style={{
                width: 18,
                height: 18,
                borderRadius: "50%",
                border: "2px solid rgba(255,255,255,0.25)",
                borderTopColor: "white",
                animation: "_spin 0.8s linear infinite",
                flexShrink: 0,
              }}
            />
            Loading fire data…
          </div>
        </div>
      )}

      {/* ── Status badge ─────────────────────────────────────────────────── */}
      {connectionStatus !== "disconnected" && (
        <div
          style={{
            position: "absolute",
            bottom: 10,
            left: 10,
            background:
              connectionStatus === "connected"
                ? "green"
                : connectionStatus === "reconnecting"
                ? "#c0392b"
                : "orange",
            color: "white",
            padding: "8px 12px",
            borderRadius: "6px",
            zIndex: 1000,
            fontSize: "14px",
            fontWeight: "bold",
            minWidth: "200px",
            boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            {connectionStatus === "connected" ? "✅" : "🔄"}
            {connectionStatus === "connected"
              ? "Live Data Connected"
              : connectionStatus === "reconnecting"
              ? "Reconnecting…"
              : "Connecting…"}
          </div>
          {lastUpdated && connectionStatus === "connected" && (
            <div
              style={{
                fontSize: "12px",
                fontWeight: "normal",
                marginTop: "4px",
                opacity: 0.9,
                borderTop: "1px solid rgba(255,255,255,0.3)",
                paddingTop: "4px",
              }}
            >
              Updated: {formatLastUpdateTime(lastUpdated)}
            </div>
          )}
          {connectionStatus === "connected" && dataCount > 0 && (
            <div
              style={{ fontSize: "12px", fontWeight: "normal", opacity: 0.9 }}
            >
              Active fires: {dataCount}
            </div>
          )}
          {connectionStatus === "reconnecting" && lastUpdated && (
            <div
              style={{ fontSize: "12px", fontWeight: "normal", marginTop: 4, opacity: 0.9 }}
            >
              Last data: {formatLastUpdateTime(lastUpdated)}
            </div>
          )}
        </div>
      )}

      {connectionStatus === "disconnected" && status === "failed" && (
        <div
          style={{
            position: "absolute",
            bottom: 10,
            left: 10,
            background: "#c0392b",
            color: "white",
            padding: "8px 12px",
            borderRadius: "6px",
            zIndex: 1000,
            fontSize: "14px",
            fontWeight: "bold",
            minWidth: "200px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            ❌ Connection failed
          </div>
          <div
            style={{
              fontSize: "12px",
              fontWeight: "normal",
              marginTop: "4px",
              opacity: 0.9,
            }}
          >
            Reconnecting…
          </div>
        </div>
      )}

      {/* ── Historical snapshot banner ────────────────────────────────────── */}
      {isHistorical && (
        <div
          style={{
            position: "absolute",
            top: 55,
            left: "50%",
            transform: "translateX(-50%)",
            background: "rgba(220,130,0,0.92)",
            color: "white",
            padding: "6px 16px",
            borderRadius: 20,
            zIndex: 1000,
            fontSize: 13,
            fontWeight: "bold",
            display: "flex",
            alignItems: "center",
            gap: 10,
            boxShadow: "0 2px 8px rgba(0,0,0,0.35)",
            whiteSpace: "nowrap",
          }}
        >
          <span>
            📷 Snapshot —{" "}
            {selectedSnap ? relativeTime(selectedSnap.fetchedAt) : "loading…"}
            {selectedSnap && (
              <span style={{ fontWeight: "normal", marginLeft: 6, opacity: 0.85 }}>
                ({selectedSnap.count.toLocaleString()} fires)
              </span>
            )}
          </span>
          <button
            onClick={() => dispatch(switchToLive())}
            style={{
              background: "rgba(255,255,255,0.25)",
              border: "1px solid rgba(255,255,255,0.6)",
              color: "white",
              cursor: "pointer",
              borderRadius: 12,
              padding: "2px 10px",
              fontSize: 11,
              fontWeight: "normal",
            }}
          >
            ✕ Go Live
          </button>
        </div>
      )}

      {/* ── Title ────────────────────────────────────────────────────────── */}
      <div className="title">
        <h2
          style={{
            color: "white",
            fontSize: "1rem",
            backgroundColor: "black",
            border: "none",
            borderRadius: "2px",
            padding: "5px 12px",
            position: "absolute",
            top: "2%",
            right: "5%",
          }}
        >
          Live Wildfire Tracker
        </h2>
      </div>

      <MapStyleSelector
        selectedStyle={selectedStyle}
        onChange={handleStyleChange}
      />
      <Info onFilterChange={handleFilterChange} />
      <Timeline />
      <FireDetails fire={selectedFire} onClose={handleCloseFireDetails} />
      <div
        className="map"
        ref={mapContainer}
        style={{ width: "100%", height: "100%" }}
      />
    </div>
  );
}
