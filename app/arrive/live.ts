// The live maps of drought and smoke, measured over each county as /today does.
import type { FeatureCollection } from "geojson";
import { countySmoke } from "../county-today";
import { countyDroughtShares, type CountyDrought, type DroughtMap } from "../drought-monitor";

type Outlines = FeatureCollection;
export type LiveMap = Readonly<{ kind: "drought"; values: Record<string, number>; counties: Record<string, CountyDrought> } | { kind: "smoke"; values: Record<string, number>; counties: Record<string, { density: string; percent: number }> }>;
/** The driest level that covers at least half of the county, or -1. The monitor's shares are cumulative. */
export const levelOf = (county: Pick<CountyDrought, "shares">) => county.shares.findLastIndex(share => share >= 50);
export function droughtMap(map: DroughtMap, outlines: Outlines): LiveMap {
  const counties = Object.fromEntries(countyDroughtShares(map.data, outlines).map(county => [county.geoid, county]));
  return { kind: "drought", counties, values: Object.fromEntries(Object.entries(counties).map(([fips, county]) => [fips, levelOf(county)])) };
}
const DENSITY = ["NA", "Light", "Medium", "Heavy"];
export function smokeMap(smoke: FeatureCollection, outlines: Outlines): LiveMap {
  const fips = outlines.features.map(feature => String(feature.properties?.geoid)), counties = Object.fromEntries(smoke.features.length ? fips.flatMap(id => { const own = countySmoke(smoke, outlines, id); return own ? [[id, own]] : []; }) : []);
  return { kind: "smoke", counties, values: Object.fromEntries(fips.map(id => [id, counties[id] ? DENSITY.indexOf(counties[id].density) : -1])) };
}
