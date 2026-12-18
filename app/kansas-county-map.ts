// Statewide county drawing for the locator map on each county page and the map on /counties.
// app/kansas-county-map.generated.json is written by scripts/prepare-kansas-county-map.mjs from
// data/county-history-v1/ (Kansas county history v1, Newberry atlas boundaries, CC BY-NC-SA 2.5).
import map from "./kansas-county-map.generated.json";

export type MapCounty = { fips: string; name: string; path: string; label: [number, number] };
export type { EraKind } from "./kansas-county-map-view";
import type { EraKind } from "./kansas-county-map-view";
export type MapEra = { id: string; name: string; kind: EraKind; fips: string | null; start: string; end: string; path: string; box: [number, number, number, number] };


export const KANSAS_MAP = map as unknown as { source: typeof map.source; width: number; height: number; counties: MapCounty[]; eras: MapEra[] };
const BY_FIPS = new Map(KANSAS_MAP.counties.map(county => [county.fips, county]));
export const mapCounty = (fips: string) => BY_FIPS.get(fips);

/** The boundary versions in force at the end of a year, from the atlas's dated versions. */
export function erasInYear(eras: readonly MapEra[], year: number) {
  const day = `${year}-12-31`;
  return eras.filter(era => era.start <= day && era.end >= day);
}
