import { useState } from "react";
import { useSelector } from "react-redux";
import type { RootState } from "../app/store";
import type { FilterState } from "../shared/types";

interface InfoProps {
  onFilterChange: (filters: FilterState) => void;
}

export default function Info({ onFilterChange }: InfoProps) {
  const [activeFilters, setActiveFilters] = useState<FilterState>({
    low: true,
    medium: true,
    high: true,
  });

  const selectedSnapshot = useSelector(
    (state: RootState) => state.fire.selectedSnapshot
  );
  const isHistorical = selectedSnapshot !== null;

  const handleFilterToggle = (severity: keyof FilterState) => {
    const newFilters: FilterState = {
      ...activeFilters,
      [severity]: !activeFilters[severity],
    };

    setActiveFilters(newFilters);
    onFilterChange(newFilters);
  };

  return (
    <div className="info">
      {/* Mode badge */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          marginBottom: 8,
        }}
      >
        <span
          style={{
            padding: "2px 9px",
            borderRadius: 10,
            fontSize: 11,
            fontWeight: "bold",
            letterSpacing: "0.05em",
            background: isHistorical
              ? "rgba(220,130,0,0.88)"
              : "rgba(0,180,70,0.88)",
            color: "white",
          }}
        >
          {isHistorical ? "HISTORICAL" : "● LIVE"}
        </span>
      </div>

      <h3>Map Legend & Filters</h3>
      <div className="info__markers">
        <div
          className={`item ${activeFilters.low ? "active" : "inactive"}`}
          onClick={() => handleFilterToggle("low")}
          style={{ cursor: "pointer" }}
        >
          <div className="first_point"></div>
          <p>low severity</p>
        </div>
        <div
          className={`item ${activeFilters.medium ? "active" : "inactive"}`}
          onClick={() => handleFilterToggle("medium")}
          style={{ cursor: "pointer" }}
        >
          <div className="second_point"></div>
          <p>medium severity</p>
        </div>
        <div
          className={`item ${activeFilters.high ? "active" : "inactive"}`}
          onClick={() => handleFilterToggle("high")}
          style={{ cursor: "pointer" }}
        >
          <div className="third_point"></div>
          <p>high severity</p>
        </div>
      </div>
    </div>
  );
}
