"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { MultiPolygon, Polygon } from "geojson";
import { COUNTY_PAGES, countyPath } from "./county-pages";
import { kansasProjection } from "./living-welcome/stories/story-kit.mjs";
import { useStoryBundle } from "./living-welcome/stories/useStoryBundle.js";
import styles from "./county-map-fallback.module.css";

type CountyBoundary = { fips: string; year: number; geometry: Polygon | MultiPolygon };
const projection = kansasProjection(720, 396, { padding: 12 });

function boundaryPath(geometry: CountyBoundary["geometry"]) {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  return polygons.flatMap(polygon => polygon.map(ring => ring.map(([lon, lat], index) =>
    `${index ? "L" : "M"}${projection.x(lon).toFixed(1)},${projection.y(lat).toFixed(1)}`
  ).join("") + "Z")).join("");
}

export default function CountyMapFallback({ onOpenCatalog }: { onOpenCatalog: () => void }) {
  const { bundle, state, retry } = useStoryBundle("census-mosaic");
  const [selectedFips, setSelectedFips] = useState("");
  const selectedCounty = COUNTY_PAGES.find(county => county.fips === selectedFips);
  const paths = useMemo(() => {
    const year = Number(bundle?.observed.to);
    const boundaries: CountyBoundary[] = bundle?.data.records ?? [];
    return new Map(boundaries.filter(county => county.year === year)
      .map(county => [county.fips, boundaryPath(county.geometry)]));
  }, [bundle]);

  return <div className={styles.viewport} data-county-map-fallback>
    <div className={styles.panel}>
      <header>
        <h2>Kansas county map</h2>
        <p>WebGL2 is unavailable in this browser. Use this 2D map to browse counties. Terrain and map layers require WebGL2.</p>
      </header>
      {paths.size > 0 ? <svg className={styles.map} viewBox="0 0 720 396" aria-hidden="true" focusable="false">
        {COUNTY_PAGES.map(county => {
          const path = paths.get(county.fips);
          return path && <path key={county.fips} d={path} fillRule="evenodd" data-county={county.fips}
            data-selected={county.fips === selectedFips} onClick={() => setSelectedFips(county.fips)}>
            <title>{county.name}</title>
          </path>;
        })}
      </svg> : <div className={styles.message}>
        <p role="status">{state === "loading" ? "Loading county boundaries…" : "County boundaries are unavailable. You can still open county pages."}</p>
        {(state === "offline" || state === "waiting") && <button type="button" onClick={retry}>Retry county map</button>}
      </div>}
      <div className={styles.actions}>
        <label htmlFor="county-map-fallback-selection">County</label>
        <select id="county-map-fallback-selection" value={selectedFips} onChange={event => setSelectedFips(event.target.value)}>
          <option value="">Choose a county</option>
          {COUNTY_PAGES.map(county => <option key={county.fips} value={county.fips}>{county.name}</option>)}
        </select>
        {selectedCounty && <Link prefetch={false} href={countyPath(selectedCounty)}>Open {selectedCounty.name}</Link>}
        <Link prefetch={false} href="/counties">County directory</Link>
        <button type="button" onClick={onOpenCatalog}>Layer Catalog</button>
      </div>
      {paths.size > 0 && <small>Generalized county boundaries from U.S. Census Bureau TIGERweb</small>}
    </div>
  </div>;
}
