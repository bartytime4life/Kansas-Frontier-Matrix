import type { Feature, Polygon } from "geojson";

export const TOPO_PAGE_SIZE = 24;
export type TopoSearch = { lng: number; lat: number; from: number; through: number; scale: "all" | "24000" | "62500" | "125000" | "250000"; name: string; offset: number };
export type TopoSheet = { id: number; scanId: number; name: string; state: string; year: number; imprintYear: number | null; scale: number; series: string; datum: string; footprint: Feature<Polygon>; viewerHref: string };

const integer = (value: unknown, min: number, max: number) => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

export function parseTopoSearch(url: string): TopoSearch {
  const params = new URL(url).searchParams;
  const allowed = new Set(["lng", "lat", "from", "through", "scale", "name", "offset"]);
  if ([...params.keys()].some((key) => !allowed.has(key) || params.getAll(key).length !== 1)) throw new Error("Invalid historical map search.");
  const lng = Number(params.get("lng"));
  const lat = Number(params.get("lat"));
  const from = Number(params.get("from") ?? 1930);
  const through = Number(params.get("through") ?? 1960);
  const offset = Number(params.get("offset") ?? 0);
  const scale = params.get("scale") ?? "all";
  const name = (params.get("name") ?? "").trim();
  if (!Number.isFinite(lng) || lng < -125 || lng > -66 || !Number.isFinite(lat) || lat < 24 || lat > 50
    || !integer(from, 1800, 2100) || !integer(through, 1800, 2100) || from > through
    || !integer(offset, 0, 240) || offset % TOPO_PAGE_SIZE !== 0
    || !["all", "24000", "62500", "125000", "250000"].includes(scale)
    || (name.length > 40 || (name && !/^[\p{L}\p{N} .'-]+$/u.test(name)))) throw new Error("Choose a valid U.S. map center, year range, scale, and sheet name.");
  return { lng, lat, from, through, scale: scale as TopoSearch["scale"], name, offset };
}

export function topoViewerHref(lng: number, lat: number): string {
  return `https://ngmdb.usgs.gov/topoview/viewer/#12/${lat.toFixed(5)}/${lng.toFixed(5)}`;
}
