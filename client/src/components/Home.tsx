import { useRef } from "react";
import Map from "./Map";
import ErrorBoundary from "./ErrorBoundary";

export default function Home() {
  const homeRef = useRef<HTMLDivElement | null>(null);

  const updateBackgroundPosition = (
    lng: number,
    _lat: number,
    _zoom: number,
    _pitch: number,
    bearing: number
  ) => {
    if (!homeRef.current) return;

    const normalizedLng = ((lng + 180) / 360) * 100;
    const bearingOffset = (bearing / 360) * 30;

    homeRef.current.style.backgroundPosition = `${normalizedLng + bearingOffset}% 50%`;
  };

  return (
    <div className="home" ref={homeRef}>
      <ErrorBoundary>
        <Map onMapMove={updateBackgroundPosition} />
      </ErrorBoundary>
    </div>
  );
}
