import { useState } from "react";
import type { FilterState } from "../shared/types";

interface InfoProps {
  onFilterChange: (filters: FilterState) => void;
}

const SEVERITIES = [
  { key: "low", label: "low severity", dot: "first_point" },
  { key: "medium", label: "medium severity", dot: "second_point" },
  { key: "high", label: "high severity", dot: "third_point" },
] as const;

export default function Info({ onFilterChange }: InfoProps) {
  const [activeFilters, setActiveFilters] = useState<FilterState>({
    low: true,
    medium: true,
    high: true,
  });

  // Expanded by default — collapsing is opt-in, for when the panel is covering
  // fires the user wants to see (most valuable on a phone).
  const [expanded, setExpanded] = useState(true);

  const handleFilterToggle = (severity: keyof FilterState) => {
    const newFilters: FilterState = {
      ...activeFilters,
      [severity]: !activeFilters[severity],
    };

    setActiveFilters(newFilters);
    onFilterChange(newFilters);
  };

  return (
    <div className={`info ${expanded ? "info--expanded" : "info--collapsed"}`}>
      <button
        type="button"
        className="info__notch"
        onClick={() => setExpanded((open) => !open)}
        aria-expanded={expanded}
        aria-controls="info-panel"
        aria-label={expanded ? "Hide map legend" : "Show map legend"}
        title={expanded ? "Hide legend" : "Show legend"}
      >
        <span className="info__grip" />
        <span className="info__notch-label">
          {expanded ? "Hide legend" : "Legend & filters"}
        </span>
      </button>

      {/* Collapsed state is handled in CSS via max-height + visibility rather than
          `hidden`, so the panel can animate while still leaving the a11y tree and
          tab order when closed. */}
      <div className="info__panel" id="info-panel">
        <div className="info__mode">
          <span className="info__live">● LIVE</span>
        </div>

        <h3>Map Legend &amp; Filters</h3>

        <div className="info__markers">
          {SEVERITIES.map(({ key, label, dot }) => (
            <button
              key={key}
              type="button"
              className={`item ${activeFilters[key] ? "active" : "inactive"}`}
              onClick={() => handleFilterToggle(key)}
              aria-pressed={activeFilters[key]}
            >
              <span className={dot} />
              <p>{label}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
