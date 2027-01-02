/** Display health only: no provider requests, source admission or retry timers. */
export const BASEMAP_TILE_WARNING = "Part of the background map didn't load. What you chose to see still works.";
export const BASEMAP_SOURCE_WARNING = "The background map didn't load. What you chose to see still works.";
export const BASEMAP_MANY_WARNING = "Parts of the background map may not have loaded. What you chose to see still works.";
/** A missing background is said in one line that covers nothing; every other fault keeps its own notice. */
export const isBasemapWarning = (message: string): boolean => message === BASEMAP_TILE_WARNING || message === BASEMAP_SOURCE_WARNING || message === BASEMAP_MANY_WARNING;

const record = (value: unknown): Record<string, unknown> | null => value !== null && typeof value === "object" ? value as Record<string, unknown> : null;
const tiled = new Set(["raster", "raster-dem", "vector"]);

/** Compare request/decoder identity, never exception text. Values stay local. */
export function basemapSourceIdentity(value: unknown): string | null {
  const source = record(value);
  if (!source || typeof source.type !== "string") return null;
  const tiles = Array.isArray(source.tiles) && source.tiles.every(tile => typeof tile === "string") ? source.tiles : null;
  const url = typeof source.url === "string" ? source.url : null;
  if (!tiles && !url) return null;
  return JSON.stringify([source.type, url, tiles, source.encoding ?? null, source.tileSize ?? null, source.scheme ?? null]);
}

/** Internal correlation key; never include geographic tile coordinates in receipts. */
export function basemapTileKey(value: unknown): string | null {
  const event = record(value), tile = record(event?.tile);
  const id = record(tile?.tileID) ?? record(event?.coord), canonical = record(id?.canonical);
  if (!canonical || ![canonical.z, canonical.x, canonical.y].every(n => typeof n === "number" && Number.isInteger(n) && n >= 0)) return null;
  const { z, x, y } = canonical as { z: number; x: number; y: number };
  if (z > 30 || x >= 2 ** z || y >= 2 ** z) return null;
  return `${z}/${x}/${y}/${typeof id?.wrap === "number" ? id.wrap : 0}/${typeof id?.overscaledZ === "number" ? id.overscaledZ : z}`;
}

export type BasemapView = { west: number; east: number; south: number; north: number; zoom: number };

/** Whether a failed tile still belongs to the settled view. Conservative: the
 * zoom window spans the 512 px vector (zoom - 1), 256 px raster (zoom + 1) and
 * coarser pitched-horizon tiles, so an uncertain tile keeps its warning. */
export function basemapTileInView(key: string, view: BasemapView): boolean {
  const parts = key.split("/").map(Number);
  if (parts.length !== 5 || !parts.every(Number.isFinite) || ![view.west, view.east, view.south, view.north, view.zoom].every(Number.isFinite)) return true;
  const [z, x, y, wrap, overscaledZ] = parts;
  const level = Math.floor(view.zoom);
  if (overscaledZ < level - 3 || overscaledZ > level + 2) return false;
  const n = 2 ** z, latitude = (row: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * row / n))) * 180 / Math.PI;
  const west = (x + wrap * n) / n * 360 - 180, east = (x + 1 + wrap * n) / n * 360 - 180;
  return east > view.west && west < view.east && latitude(y) > view.south && latitude(y + 1) < view.north;
}

export type BasemapHealthInput = { sourceId: string; sourceInstance?: object; sourceSpec: unknown; event: unknown };
export type BasemapErrorKind = "tile" | "source" | "stale" | "cancelled" | "unrelated";

/** Navigation cancels are transport state, never evidence of a provider gap. */
export function isMapRequestCancelled(event: unknown): boolean {
  return record(record(event)?.error)?.name === "AbortError";
}

export function classifyBasemapError(input: BasemapHealthInput): BasemapErrorKind {
  const event = record(input.event), source = record(input.sourceSpec);
  const current = basemapSourceIdentity(source), origin = basemapSourceIdentity(event?.source);
  // Missing provenance is unknown, not proof of a stale event.
  if (current && origin && current !== origin) return "stale";
  if (!source || !tiled.has(String(source.type))) return "unrelated";
  if (isMapRequestCancelled(input.event)) return "cancelled";
  return basemapTileKey(event) ? "tile" : "source";
}

export function createBasemapHealth(maxFailures = 128) {
  if (!Number.isInteger(maxFailures) || maxFailures < 1) throw new RangeError("Invalid basemap health bound");
  type Failure = { sourceId: string; sourceInstance?: object; identity: string | null; tile: string | null; kind: "tile" | "source" };
  const failures: Failure[] = [];
  let generation = 0, overflowed = false;
  return {
    generation: () => generation,
    // Called BEFORE setStyle. Retire only the abandoned style's display state;
    // the opt-in trace independently retains its original first failure.
    beginStyle() { generation++; failures.length = 0; overflowed = false; },
    error(input: BasemapHealthInput): BasemapErrorKind {
      const kind = classifyBasemapError(input);
      if (kind !== "tile" && kind !== "source") return kind;
      const tile = kind === "tile" ? basemapTileKey(input.event) : null;
      const identity = basemapSourceIdentity(record(input.event)?.source) ?? basemapSourceIdentity(input.sourceSpec);
      if (!failures.some(f => f.sourceId === input.sourceId && f.sourceInstance === input.sourceInstance && f.identity === identity && f.tile === tile)) {
        if (failures.length === maxFailures) overflowed = true;
        else failures.push({ sourceId: input.sourceId, sourceInstance: input.sourceInstance, identity, tile, kind });
      }
      return kind;
    },
    // A provider switch may replace one source without replacing the style.
    // Retire only the exact abandoned source instance, retaining newer errors
    // for this ID and failures of every unrelated source.
    replaceSource(sourceId: string, previous: object, next: object) {
      if (!previous || !next || previous === next) return;
      for (let i = failures.length - 1; i >= 0; i--) {
        if (failures[i].sourceId === sourceId && failures[i].sourceInstance === previous) failures.splice(i, 1);
      }
    },
    loaded(input: BasemapHealthInput) {
      const event = record(input.event);
      if (record(event?.tile)?.state !== "loaded" || !input.sourceInstance) return;
      const tile = basemapTileKey(event), identity = basemapSourceIdentity(event?.source);
      // Settlement (isSourceLoaded/idle) also includes errored tiles. Only a
      // matching, positively loaded tile from the same current source recovers.
      if (!tile || !identity || identity !== basemapSourceIdentity(input.sourceSpec)) return;
      for (let i = failures.length - 1; i >= 0; i--) {
        const f = failures[i];
        if (f.kind === "tile" && f.tile === tile && f.sourceId === input.sourceId
          && f.sourceInstance === input.sourceInstance && f.identity === identity) failures.splice(i, 1);
      }
    },
    // Called when the map settles. A tile that failed during a flight, resize or
    // zoom and is no longer part of the view cannot leave a gap on screen; MapLibre
    // does not cache errored tiles, so returning re-requests and re-reports it.
    // Source-level failures (no tile identity) are never retired here.
    retainInView(view: BasemapView) {
      for (let i = failures.length - 1; i >= 0; i--) {
        const f = failures[i];
        if (f.kind === "tile" && f.tile && !basemapTileInView(f.tile, view)) failures.splice(i, 1);
      }
    },
    /** Tiles of this exact source instance that are still missing. */
    failedTiles(sourceId: string, sourceInstance: object): { z: number; x: number; y: number }[] {
      return failures.flatMap(f => {
        if (f.kind !== "tile" || !f.tile || f.sourceId !== sourceId || f.sourceInstance !== sourceInstance) return [];
        const [z, x, y] = f.tile.split("/").map(Number);
        return [{ z, x, y }];
      });
    },
    warning(): string | null {
      if (overflowed) return BASEMAP_MANY_WARNING;
      return failures.some(f => f.kind === "tile") ? BASEMAP_TILE_WARNING : failures.length ? BASEMAP_SOURCE_WARNING : null;
    },
  };
}
