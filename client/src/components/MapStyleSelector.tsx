import { MAPTILER_STYLES } from "./mapTilerStyles";

interface MapStyleSelectorProps {
  selectedStyle: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

export default function MapStyleSelector({
  selectedStyle,
  onChange,
  disabled,
}: MapStyleSelectorProps) {
  return (
    <select
      className="mapStyleSelector"
      value={selectedStyle}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      aria-label="Map style"
    >
      {MAPTILER_STYLES.map((style) => (
        <option key={style.value} value={style.value}>
          {style.label}
        </option>
      ))}
    </select>
  );
}
