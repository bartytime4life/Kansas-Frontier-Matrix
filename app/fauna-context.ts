import type { Map as MapLibreMap } from "./maplibre-seam";
import type { MapKey } from "./map-keys";

/** Annual public Animalia aggregates through the existing proxy; never exact sites. */
export const FAUNA_YEARS = Object.freeze(Array.from({ length: 31 }, (_, i) => 2025 - i));
export const FAUNA_DEFAULT_YEAR = 2025;
export const FAUNA_SOURCE_PREFIX = "tool-fauna-records-";
export const faunaSourceId = (year: number, revision = 0) => `${FAUNA_SOURCE_PREFIX}${year}-${revision}`;
export const faunaTileUrl = (year: number): string => {
  if (!FAUNA_YEARS.includes(year)) throw new Error("Unsupported animal-record year");
  return `/api/event-atlas/tile?kind=fauna&date=${year}-01-01&z={z}&x={x}&y={y}`;
};
export type FaunaTileState = "loading" | "settled" | "failed";
export const faunaReading = (year: number, state: FaunaTileState) => state === "failed"
  ? `GBIF ${year} could not be loaded. Animal records are hidden; retry to request this year again.`
  : state === "loading" ? `Requesting GBIF animal-record tiles for ${year}…`
    : `GBIF ${year} tile requests settled. Empty areas do not establish animal absence; collecting effort and coverage vary.`;

export function faunaKey(year: number): MapKey {
  return { id: "fauna-records", title: `Animal records · ${year}`, items: [{ label: "GBIF animal-record density", color: "#c9a5df", shape: "area" }],
    note: "Provider-rendered Animalia records in coarse hexagons, source zoom ≤6. Purple/yellow shading uses GBIF's scale, not a numeric animal-count legend. Observations and specimens reflect collecting effort, not abundance, absence, migration or habitat suitability. Border cells can include neighboring US records; no exact sites or KFM EvidenceBundle." };
}

function removeOwned(map: MapLibreMap, id: string): void {
  if (!map.getStyle()) return;
  if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(id)) map.removeSource(id);
}

/** Keep vegetation below the animal aggregates and management boundaries/labels above them. */
function placeFaunaContext(map: MapLibreMap, id: string): void {
  let layers = map.getStyle()?.layers ?? [];
  let index = layers.findIndex(layer => layer.id === id);
  if (index < 0) return;
  const before = layers.findIndex(layer => layer.type === "symbol" || layer.id.startsWith("external-kdwp-wildlife-areas-") || layer.id.startsWith("external-kdwp-wiha-access-"));
  if (before >= 0 && index > before) map.moveLayer(id, layers[before].id);
  for (const cover of ["tool-nlcd-land-cover-raster", "tool-usda-cdl-raster"]) {
    layers = map.getStyle()?.layers ?? []; index = layers.findIndex(layer => layer.id === id);
    if (layers.findIndex(layer => layer.id === cover) > index) map.moveLayer(cover, id);
  }
}

export function syncFaunaContext(map: MapLibreMap, year: number | null, opacity = 0.75, revision = 0): void {
  const id = year === null ? null : faunaSourceId(year, revision);
  const tiles = year === null ? null : faunaTileUrl(year);
  const style = map.getStyle();
  if (!style) return;
  for (const layer of style.layers ?? []) if (layer.id.startsWith(FAUNA_SOURCE_PREFIX) && layer.id !== id) map.removeLayer(layer.id);
  for (const source of Object.keys(style.sources ?? {})) if (source.startsWith(FAUNA_SOURCE_PREFIX) && source !== id) map.removeSource(source);
  if (id === null || tiles === null) return;
  if (!map.getSource(id)) map.addSource(id, { type: "raster", tiles: [tiles], tileSize: 512, minzoom: 0, maxzoom: 6,
    bounds: [-102.1, 36.9, -94.5, 40.1], attribution: "GBIF occurrence contributors · Animalia · annual generalized records" });
  const alpha = Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 0.75;
  if (!map.getLayer(id)) map.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": alpha, "raster-resampling": "nearest", "raster-fade-duration": 0 } });
  else map.setPaintProperty(id, "raster-opacity", alpha);
  placeFaunaContext(map, id);
}

/** A failed/expired generation stays hidden until explicit retry. Cleanup owns its source. */
export function watchFaunaContext(map: MapLibreMap, year: number | null, revision: number,
  opacity: () => number, onState: (state: FaunaTileState) => void): () => void {
  if (year === null) { syncFaunaContext(map, null); return () => {}; }
  const id = faunaSourceId(year, revision);
  let failed = false, disposed = false, sawTile = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fail = () => {
    if (disposed || failed) return;
    failed = true; clearTimeout(timer); timer = undefined; onState("failed");
    if (map.getStyle() && map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none");
  };
  const waiting = () => {
    onState("loading");
    if (timer === undefined) timer = setTimeout(fail, 20_000);
  };
  const sync = () => {
    try {
      syncFaunaContext(map, year, opacity(), revision);
      if (failed && map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none");
    } catch { /* A style replacement retries on styledata, bounded by the deadline. */ }
  };
  const restore = () => {
    if (disposed || !map.isStyleLoaded()) return;
    if (!map.getSource(id)) { sawTile = false; if (!failed) waiting(); sync(); }
    else placeFaunaContext(map, id);
  };
  const loaded = (event: { sourceId?: string; isSourceLoaded?: boolean; tile?: { state?: string } }) => {
    if (disposed || failed || event.sourceId !== id) return;
    if (event.tile?.state === "loaded") sawTile = true;
    if (sawTile && event.isSourceLoaded === true) { clearTimeout(timer); timer = undefined; onState("settled"); }
    else waiting();
  };
  const error = (event: unknown) => { if ((event as { sourceId?: string } | null)?.sourceId === id) fail(); };
  waiting();
  map.on("sourcedata", loaded); map.on("error", error); map.on("styledata", restore); sync();
  return () => {
    disposed = true; clearTimeout(timer);
    map.off("sourcedata", loaded); map.off("error", error); map.off("styledata", restore);
    // A replacement year's source is distinct and must never be removed by this cleanup.
    try { removeOwned(map, id); } catch { /* Native context loss has already discarded the style. */ }
  };
}
