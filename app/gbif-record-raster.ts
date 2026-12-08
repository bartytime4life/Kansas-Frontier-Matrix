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
  let timer: ReturnType<typeof setTimeout> | undefined;
  let owned = new WeakSet<Tile>();
  const pending = new Set<Tile>();
  const loaded = new Map<string, Bounds>();
  const emit = (next: GbifRecordTileState) => {
    if (next !== state) { state = next; onState(next); }
  };
  const clear = () => { clearTimeout(timer); timer = undefined; };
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
    if (pending.size > 0) {
      emit("loading");
      if (timer === undefined) timer = setTimeout(() => {
        timer = undefined;
        bind();
        if (disposed || failed) return;
        if (source && pending.size && intersects(view(), GBIF_RECORD_BOUNDS) && !map.isSourceLoaded(id)) fail();
        else reconcile();
      }, 20_000);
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
    if (source && (e.tile ? owned.has(e.tile) : intersects(view(), GBIF_RECORD_BOUNDS))) fail();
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
