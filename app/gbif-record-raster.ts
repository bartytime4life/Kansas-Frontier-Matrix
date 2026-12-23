import type { Map as MapLibreMap } from "./maplibre-seam";

/** Exactly the existing annual GBIF source envelope, not a biological range. */
export const GBIF_RECORD_BOUNDS: [number, number, number, number] = [-102.1, 36.9, -94.5, 40.1];
export type GbifRecordTileState = "outside" | "waiting" | "loading" | "settled" | "failed";
type Bounds = [number, number, number, number];
type Canonical = { z: number; x: number; y: number };
type Tile = { state?: string; tileID?: { canonical?: Canonical } };
type SourceEvent = { sourceId?: string; isSourceLoaded?: boolean; tile?: Tile };

function intersects(view: Bounds, coverage: Bounds): boolean {
  const [west, south, east, north] = view;
  if (south >= coverage[3] || north <= coverage[1]) return false;
  // MapLibre can return unwrapped longitudes or antimeridian-crossing bounds.
  const span = east >= west ? east - west : ((east - west) % 360 + 360) % 360;
  if (span >= 360) return true;
  const left = ((west + 180) % 360 + 360) % 360 - 180;
  return [-360, 0, 360].some(offset => left < coverage[2] + offset && left + span > coverage[0] + offset);
}

function tileBounds(tile: Canonical): Bounds {
  const n = 2 ** tile.z;
  const lat = (y: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI;
  return [tile.x / n * 360 - 180, lat(tile.y + 1), (tile.x + 1) / n * 360 - 180, lat(tile.y)];
}

/** Observe only renderer-reported tile activity for the owned source instance.
 * Source metadata and idle-without-tiles are not successful imagery. */
export function watchGbifRecordRaster(map: MapLibreMap, id: string, sync: () => void,
  place: () => void, onState: (state: GbifRecordTileState) => void): () => void {
  let disposed = false, failed = false, syncing = false;
  let source: ReturnType<MapLibreMap["getSource"]>;
  let state: GbifRecordTileState | undefined;
  const deadlines = new Map<Tile, ReturnType<typeof setTimeout>>();
  let owned = new WeakSet<Tile>();
  const pending = new Set<Tile>();
  const loaded = new Map<string, Bounds>();
  const emit = (next: GbifRecordTileState) => {
    if (next !== state) { state = next; onState(next); }
  };
  const clearTile = (tile: Tile) => {
    clearTimeout(deadlines.get(tile)); deadlines.delete(tile);
  };
  const clear = () => { for (const tile of deadlines.keys()) clearTile(tile); };
  const bind = () => {
    const current = map.getSource(id);
    if (source !== current) {
      source = current; clear(); pending.clear(); loaded.clear(); owned = new WeakSet<Tile>();
    }
  };
  const view = (): Bounds => {
    const bounds = map.getBounds();
    return [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
  };
  // Clip canonical tile coverage to the provider envelope before comparing
  // against the view. Unknown coordinates cannot prove an applicable request.
  const applicable = (tile: Tile, viewport: Bounds): boolean => {
    const c = tile.tileID?.canonical;
    if (!c || !Number.isInteger(c.z) || c.z < 0 || c.z > 6
      || !Number.isInteger(c.x) || c.x < 0 || c.x >= 2 ** c.z
      || !Number.isInteger(c.y) || c.y < 0 || c.y >= 2 ** c.z) return false;
    const b = tileBounds(c), k = GBIF_RECORD_BOUNDS;
    const clipped: Bounds = [Math.max(b[0], k[0]), Math.max(b[1], k[1]), Math.min(b[2], k[2]), Math.min(b[3], k[3])];
    return clipped[0] < clipped[2] && clipped[1] < clipped[3] && intersects(viewport, clipped);
  };
  const hide = () => {
    if (map.getStyle() && map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none");
  };
  const fail = () => { failed = true; clear(); emit("failed"); hide(); };
  const reconcile = () => {
    if (disposed) return;
    bind();
    if (failed) return;
    const viewport = view();
    const inCoverage = intersects(viewport, GBIF_RECORD_BOUNDS);
    // Source completion can also represent aborted/404 tiles; it never proves imagery.
    const settled = Boolean(source && map.isSourceLoaded(id));
    if (settled) pending.clear();
    if (!inCoverage) { clear(); emit("outside"); return; }
    if (!source) { clear(); emit("waiting"); return; }
    const relevant = new Set([...pending].filter(tile => applicable(tile, viewport)));
    for (const tile of deadlines.keys()) if (!relevant.has(tile)) clearTile(tile);
    if (relevant.size > 0) {
      emit("loading");
      for (const tile of relevant) {
        if (deadlines.has(tile)) continue;
        const deadline = setTimeout(() => {
          // A cancelled timer must never affect a replacement interval.
          if (deadlines.get(tile) !== deadline) return;
          deadlines.delete(tile);
          bind();
          if (disposed || failed) return;
          if (source && pending.has(tile) && applicable(tile, view()) && !map.isSourceLoaded(id)) fail();
          else reconcile();
        }, 20_000);
        deadlines.set(tile, deadline);
      }
      return;
    }
    clear();
    emit(settled && [...loaded.values()].some(bounds => intersects(viewport, bounds)) ? "settled" : "waiting");
  };
  const start = (event: SourceEvent) => {
    if (disposed || failed || event.sourceId !== id || !event.tile) return;
    bind();
    if (!source) return;
    owned.add(event.tile); pending.add(event.tile); reconcile();
  };
  const complete = (event: SourceEvent) => {
    if (disposed || failed || event.sourceId !== id) return;
    bind();
    const tile = event.tile;
    if (tile && owned.has(tile)) {
      pending.delete(tile);
      const coord = tile.tileID?.canonical;
      if (tile.state === "loaded" && coord && Number.isInteger(coord.z) && coord.z >= 0 && coord.z <= 6
        && Number.isInteger(coord.x) && coord.x >= 0 && coord.x < 2 ** coord.z
        && Number.isInteger(coord.y) && coord.y >= 0 && coord.y < 2 ** coord.z) {
        loaded.set(`${coord.z}/${coord.x}/${coord.y}`, tileBounds(coord));
      }
    }
    reconcile();
  };
  const abort = (event: SourceEvent) => {
    if (disposed || failed || event.sourceId !== id) return;
    bind();
    if (event.tile) { pending.delete(event.tile); owned.delete(event.tile); }
    reconcile();
  };
  const error = (event: unknown) => {
    if (disposed || failed) return;
    const e = event as SourceEvent | null;
    if (e?.sourceId !== id) return;
    bind();
    // Ignore callbacks from an aborted or replaced tile. Source-level errors
    // remain failures when the owned source exists in its applicable view.
    if (!source) return;
    if (!e.tile) {
      if (intersects(view(), GBIF_RECORD_BOUNDS)) fail();
      return;
    }
    if (!owned.has(e.tile)) return;
    if (applicable(e.tile, view())) fail();
    else {
      pending.delete(e.tile); owned.delete(e.tile); clearTile(e.tile); reconcile();
    }
  };
  const restore = () => {
    if (disposed || syncing) return;
    bind();
    if (map.getStyle()) {
      try {
        syncing = true;
        if (!map.getSource(id) || !map.getLayer(id)) sync();
        else if (map.isStyleLoaded()) place();
        bind();
        if (failed) hide();
      } catch { /* The next ready style event retries attachment. */ }
      finally { syncing = false; }
    }
    reconcile();
  };

  const idle = () => { if (!map.getSource(id) || !map.getLayer(id)) restore(); else reconcile(); };

  map.on("sourcedataloading", start); map.on("sourcedata", complete);
  map.on("sourcedataabort", abort); map.on("error", error);
  map.on("styledata", restore); map.on("style.load", restore);
  map.on("move", reconcile); map.on("resize", reconcile); map.on("idle", idle);
  restore();
  return () => {
    disposed = true; clear(); pending.clear(); loaded.clear();
    map.off("sourcedataloading", start); map.off("sourcedata", complete);
    map.off("sourcedataabort", abort); map.off("error", error);
    map.off("styledata", restore); map.off("style.load", restore);
    map.off("move", reconcile); map.off("resize", reconcile); map.off("idle", idle);
  };
}
