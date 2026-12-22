// Automatic 3DEP startup is independent of global map/overlay readiness.
// An observer is bound to one attached source instance. Events are wakeups,
// never proof by themselves: the owner inspects the current renderer.
export type TerrainStartupObservation = "waiting" | "progress" | "ready" | "retired";

type StartupOptions = {
  now: () => number;
  schedule: (callback: () => void, delayMs: number) => number;
  cancel: (timer: number) => void;
  observeCurrent: (needProgress: boolean) => TerrainStartupObservation;
  fallback: () => void;
  noProgressMs: number;
  hardDeadlineMs: number;
};

// The no-progress allowance only counts time in which this page could have read
// an answer. Rendering the first terrain frame can freeze the page for seconds;
// decoded tiles then sit unread in its queue while an overdue timer runs first.
const HEARTBEAT_MS = 1_000;
const FROZEN_AFTER_MS = 250;

export function watchTerrainStartup(options: StartupOptions) {
  const started = options.now();
  let active = true, progressed = false;
  let frozenMs = 0;
  let timer: number | null = null;
  let scheduledDeadline: number | null = null;
  let wakeDue = Infinity;

  const stop = () => {
    active = false;
    if (timer !== null) options.cancel(timer);
    timer = null;
    scheduledDeadline = null;
  };

  const observe = () => {
    if (!active) return;
    const state = options.observeCurrent(!progressed);
    if (state === "retired" || state === "ready") { stop(); return; }
    if (state === "progress") progressed = true;
    // An overdue wake means the page was frozen, whether the timer or a queued
    // map event got here first. Return the lost time plus one heartbeat so
    // queued answers are handled first. The hard deadline never moves.
    const late = options.now() - wakeDue;
    if (late > FROZEN_AFTER_MS) {
      frozenMs += late + HEARTBEAT_MS;
      wakeDue = Infinity;
    }
    const deadline = started + (progressed ? options.hardDeadlineMs
      : Math.min(options.hardDeadlineMs, options.noProgressMs + frozenMs));
    const remaining = deadline - options.now();
    // Recheck current evidence before fallback, even when the timer callback
    // was delayed by other browser tasks. Never slide the absolute deadline.
    if (remaining <= 0) {
      stop();
      options.fallback();
      return;
    }
    if (scheduledDeadline === deadline) return;
    if (timer !== null) options.cancel(timer);
    scheduledDeadline = deadline;
    // Until a tile decodes, wake at least every heartbeat to notice a freeze.
    const delay = progressed ? remaining : Math.min(remaining, HEARTBEAT_MS);
    wakeDue = options.now() + delay;
    timer = options.schedule(() => {
      timer = null;
      scheduledDeadline = null;
      observe();
    }, delay);
  };
  observe();
  return { observe, stop };
}

type RendererTile = { state?: string; actor?: unknown; dem?: unknown };
type PinnedTileInspection = {
  style?: { tileManagers?: Record<string, { _inViewTiles?: { getAllTiles?: () => readonly RendererTile[] } }> };
};

/** Positive progress only, NOT a readiness or provider-health assertion.
 * MapLibre 6.9.0's existing hosted retry proof inspects this same tile manager.
 * Keep the private compatibility probe isolated and optional. The current
 * manager (not an event's old tile, a shared URL or an HTTP status) owns these
 * tiles. A changed renderer layout grants no extra time via this probe.
 */
export function currentTerrainHasDecodedTiles(map: unknown, sourceId: string): boolean {
  try {
    const manager = (map as PinnedTileInspection).style?.tileManagers?.[sourceId];
    return Boolean(manager?._inViewTiles?.getAllTiles?.().some(tile =>
      tile.state === "loaded" && tile.actor && tile.dem));
  } catch {
    return false;
  }
}

type TerrainStartupMap = {
  getSource: (id: string) => unknown;
  getTerrain: () => { source: string } | null | undefined;
  isSourceLoaded: (id: string) => boolean;
};

/** Stable IDs can be reused. Require the exact live source and attachment
 * before interpreting readiness (or granting more time). */
export function inspectTerrainStartup(
  map: TerrainStartupMap, sourceId: string, expectedSource: unknown,
  eligible: boolean, failedSource: unknown, needProgress: boolean,
): TerrainStartupObservation {
  if (!eligible || !expectedSource || failedSource === expectedSource
      || map.getSource(sourceId) !== expectedSource || map.getTerrain()?.source !== sourceId) return "retired";
  if (map.isSourceLoaded(sourceId)) return "ready";
  if (needProgress && currentTerrainHasDecodedTiles(map, sourceId)) return "progress";
  return "waiting";
}
