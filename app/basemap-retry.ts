/** Bounded recovery for relief tiles that failed in the settled view. MapLibre
 * keeps an errored tile until it leaves the view and never requests it again,
 * so one brief transport failure would leave a gap and its warning on screen.
 * Health tracking stays the only judge of whether a tile is still missing. */
export type RetryTile = { z: number; x: number; y: number };

type RetryOptions = {
  /** Tiles the health model still reports as missing, limited to what may be retried. */
  failedTiles: () => readonly RetryTile[];
  refresh: (tiles: RetryTile[]) => void;
  /** Hidden page or replaced style: wait without spending an attempt. */
  paused: () => boolean;
  schedule: (callback: () => void, delayMs: number) => number;
  cancel: (timer: number) => void;
  delayMs?: number;
  maxAttempts?: number;
};

const keyOf = (tile: RetryTile) => `${tile.z}/${tile.x}/${tile.y}`;

export function createBasemapTileRetry({ failedTiles, refresh, paused, schedule, cancel, delayMs = 6_000, maxAttempts = 2 }: RetryOptions) {
  const attempts = new Map<string, number>();
  let timer: number | null = null, stopped = false;

  const retryable = () => {
    const current = new Map(failedTiles().map(tile => [keyOf(tile), tile]));
    // A tile that recovered or left the view gets a fresh allowance if it fails again.
    for (const key of attempts.keys()) if (!current.has(key)) attempts.delete(key);
    return [...current].filter(([key]) => (attempts.get(key) ?? 0) < maxAttempts);
  };
  const arm = (delay: number) => { timer = schedule(run, delay); };
  function run() {
    timer = null;
    if (stopped) return;
    const due = retryable();
    if (!due.length) return;
    if (paused()) { arm(delayMs); return; }
    for (const [key] of due) attempts.set(key, (attempts.get(key) ?? 0) + 1);
    refresh(due.map(([, tile]) => tile));
  }
  return {
    /** Call when the map settles. The wait grows with the least-tried tile. */
    settled() {
      if (stopped || timer !== null) return;
      const due = retryable();
      if (due.length) arm(delayMs * (1 + Math.min(...due.map(([key]) => attempts.get(key) ?? 0))));
    },
    stop() {
      stopped = true;
      if (timer !== null) cancel(timer);
      timer = null;
    },
  };
}
