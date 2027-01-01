// Puts the week's U.S. Drought Monitor map onto the county drawing, and measures each county on it.
import type { FeatureCollection, Position } from "geojson";
import { USDM_CATEGORIES, countyDroughtShares, type CountyDrought, type DroughtMap } from "../../drought-monitor";
import type { MapCounty } from "../../labs/county-map";

/** Where one known point stands on the drawing, and how many of its units a degree takes. */
export type Anchor = Readonly<{ lon: number; lat: number; x: number; y: number; perLon: number; perLat: number }>;
export type Week = Pick<DroughtMap, "date" | "data" | "kansas">;
export type Dryness = Readonly<{ date: string; kansas: readonly number[]; levels: readonly Readonly<{ dm: number; path: string }>[]; counties: Readonly<Record<string, CountyDrought>> }>;

const ringsOf = (geometry: DroughtMap["data"]["features"][number]["geometry"]): Position[][] => geometry.type === "Polygon" ? geometry.coordinates : geometry.coordinates.flat();
const one = (value: number) => Math.round(value * 10) / 10;

export function dryness({ date, data, kansas }: Week, shapes: readonly MapCounty[], at: Anchor): Dryness {
  const onMap = ([lon, lat]: Position) => `${one(at.x + (lon - at.lon) * at.perLon)} ${one(at.y + (at.lat - lat) * at.perLat)}`, onEarth = (pair: string): Position => { const [x, y] = pair.split(" ").map(Number); return [at.lon + (x - at.x) / at.perLon, at.lat - (y - at.y) / at.perLat]; };
  const outlines = { type: "FeatureCollection", features: shapes.map(({ fips, name, path }) => ({ type: "Feature", properties: { geoid: fips, name }, geometry: { type: "MultiPolygon", coordinates: path.split("Z").filter(Boolean).map(ring => { const points = ring.slice(1).split("L").map(onEarth); return [[...points, points[0]]]; }) } })) } as FeatureCollection;
  return { date, kansas, levels: data.features.map(feature => ({ dm: feature.properties.dm, path: ringsOf(feature.geometry).map(ring => `M${ring.map(onMap).join("L")}Z`).join("") })), counties: Object.fromEntries(countyDroughtShares(data, outlines).map(county => [county.geoid, county])) };
}
/** Driest first: the worst level that reaches the county, then how much of it. */
export const driestFirst = (counties: Dryness["counties"]) => Object.values(counties).sort((a, b) => b.worst - a.worst || (b.worst >= 0 ? b.shares[b.worst] - a.shares[a.worst] : 0) || a.name.localeCompare(b.name)).map(county => county.geoid);
export const levelName = (worst: number) => worst < 0 ? "not dry" : USDM_CATEGORIES[worst].name.toLowerCase();
