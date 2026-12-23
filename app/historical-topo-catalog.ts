// Searches the Kansas rows of the USGS list of historical maps, which are stored with the site. Server only: the list is
// too large for the browser. scripts/prepare-historical-topo-sheets.py writes it.
import type { Feature, Polygon } from "geojson";
import { TOPO_PAGE_SIZE, topoViewerHref, type TopoSearch, type TopoSheet } from "./historical-topo";
import catalog from "./historical-topo-sheets.generated.json";

type Row = readonly [scanId: number, name: string, year: number, imprintYear: number | null, scale: number, series: string, datum: string, west: number, south: number, east: number, north: number];
/** Newest first, then by name. */
const ROWS = catalog.sheets as unknown as readonly Row[];
export const TOPO_CATALOG_SOURCE = catalog.source;

function sheet([scanId, name, year, imprintYear, scale, series, datum, west, south, east, north]: Row): TopoSheet {
  const footprint: Feature<Polygon> = { type: "Feature", properties: { scanId }, geometry: { type: "Polygon", coordinates: [[[west, south], [west, north], [east, north], [east, south], [west, south]]] } };
  return { id: scanId, scanId, name, state: "KS", year, imprintYear, scale, series, datum, footprint, viewerHref: topoViewerHref((west + east) / 2, (south + north) / 2) };
}

/** Sheets that touch the area around the map center, one page at a time. */
export function searchTopoSheets(search: TopoSearch): { sheets: TopoSheet[]; more: boolean } {
  const name = search.name.toLowerCase();
  const found = ROWS.filter(([, title, year, , scale, , , west, south, east, north]) =>
    year >= search.from && year <= search.through && (search.scale === "all" || scale === Number(search.scale)) && title.toLowerCase().includes(name)
    && west <= search.lng + 0.65 && east >= search.lng - 0.65 && south <= search.lat + 0.45 && north >= search.lat - 0.45);
  const end = search.offset + TOPO_PAGE_SIZE;
  return { sheets: found.slice(search.offset, end).map(sheet), more: found.length > end };
}

export function topoSheetById(id: number): TopoSheet | null {
  const row = ROWS.find(([scanId]) => scanId === id);
  return row ? sheet(row) : null;
}
