import { useSelector, useDispatch } from "react-redux";
import type { AppDispatch, RootState } from "../app/store";
import { fetchSnapshot, switchToLive } from "../app/fireSlice";
import type { Snapshot } from "../shared/types";

function relativeTime(isoString: string): string {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const mins = Math.floor(diffMs / 60_000);
  const hours = Math.floor(diffMs / 3_600_000);
  const days = Math.floor(diffMs / 86_400_000);
  if (mins < 1) return "just now";
  if (hours < 1) return `${mins}m ago`;
  if (days < 1) return `${hours}h ago`;
  return `${days}d ago`;
}

export default function Timeline() {
  const dispatch = useDispatch<AppDispatch>();
  const { snapshots, snapshotsStatus, selectedSnapshot } = useSelector(
    (state: RootState) => state.fire
  );

  if (snapshots.length === 0) return null;

  // Server returns newest-first; display oldest-first (scroll left = past)
  const ordered = [...snapshots].reverse();
  const isLive = selectedSnapshot === null;

  return (
    <div
      style={{
        position: "absolute",
        bottom: 60,
        left: 10,
        right: 10,
        zIndex: 1000,
        display: "flex",
        alignItems: "center",
        gap: 6,
      }}
    >
      {/* Scrollable snapshot pills */}
      <div
        style={{
          display: "flex",
          gap: 6,
          overflowX: "auto",
          flex: 1,
          paddingBottom: 2,
          scrollbarWidth: "none",
        }}
      >
        {ordered.map((snap: Snapshot) => {
          const isSelected = snap._id === selectedSnapshot;
          return (
            <button
              key={snap._id}
              onClick={() => dispatch(fetchSnapshot(snap._id))}
              title={`${snap.count.toLocaleString()} fires — ${new Date(snap.fetchedAt).toLocaleString()}`}
              style={{
                flexShrink: 0,
                padding: "5px 10px",
                borderRadius: 20,
                border: isSelected
                  ? "2px solid #ff9900"
                  : "2px solid rgba(255,255,255,0.35)",
                background: isSelected
                  ? "rgba(255,153,0,0.88)"
                  : "rgba(0,0,0,0.65)",
                color: "white",
                fontSize: 12,
                fontWeight: isSelected ? "bold" : "normal",
                cursor: "pointer",
                whiteSpace: "nowrap",
                lineHeight: 1.3,
              }}
            >
              {relativeTime(snap.fetchedAt)}
              <span
                style={{ opacity: 0.75, marginLeft: 5, fontSize: 11 }}
              >
                ({snap.count.toLocaleString()})
              </span>
            </button>
          );
        })}
      </div>

      {/* Loading indicator */}
      {snapshotsStatus === "loading" && (
        <span style={{ color: "rgba(255,255,255,0.55)", fontSize: 11, flexShrink: 0 }}>
          loading…
        </span>
      )}

      {/* LIVE button */}
      <button
        onClick={() => dispatch(switchToLive())}
        style={{
          flexShrink: 0,
          padding: "5px 12px",
          borderRadius: 20,
          border: isLive
            ? "2px solid #00e676"
            : "2px solid rgba(255,255,255,0.35)",
          background: isLive ? "rgba(0,200,83,0.88)" : "rgba(0,0,0,0.65)",
          color: "white",
          fontSize: 12,
          fontWeight: isLive ? "bold" : "normal",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          gap: 5,
        }}
      >
        <span
          style={{
            width: 7,
            height: 7,
            borderRadius: "50%",
            background: isLive ? "#00e676" : "rgba(255,255,255,0.4)",
            display: "inline-block",
          }}
        />
        LIVE
      </button>
    </div>
  );
}
