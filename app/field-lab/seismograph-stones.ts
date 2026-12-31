// 983 stones in a sieve, one for each earthquake. They have weight and push on each other. A stone smaller than the holes
// drops through. The same start always settles the same way.
import { dice } from "./luck";
export type Stones = { x: Float32Array; y: Float32Array; px: Float32Array; py: Float32Array; r: Float32Array; size: Float32Array; out: Uint8Array; /** Seconds before each stone finds a hole. */ wait: Float32Array; width: number; floor: number; unit: number; still: number };
/** Bigger earthquakes get slightly bigger stones, close enough in size that a pile half as high holds about half as many. */
const grow = (size: number) => 1 + (size - 2.5) * 0.14;
export function makeStones(sizes: readonly number[], width: number, height: number): Stones {
  const roll = dice(1981), n = sizes.length, share = sizes.reduce((sum, size) => sum + grow(size) ** 2, 0), unit = Math.sqrt(width * height * 0.8 / (Math.PI * share)), stones: Stones = { x: new Float32Array(n), y: new Float32Array(n), px: new Float32Array(n), py: new Float32Array(n), r: new Float32Array(n), size: Float32Array.from(sizes), out: new Uint8Array(n), wait: new Float32Array(n), width, floor: height, unit, still: 0 };
  const across = Math.floor(width / (unit * 2.35)); for (let i = 0; i < n; i++) { stones.r[i] = unit * grow(sizes[i]); stones.x[i] = stones.px[i] = (i % across + 0.5 + (roll() - 0.5) * 0.3) * (width / across); stones.y[i] = stones.py[i] = height - unit * (1 + Math.floor(i / across) * 2.05); stones.wait[i] = roll(); } return stones;
}
/** One step of 1/120 second. `sway` is how fast the sieve is moving sideways, `holes` the size that no longer fits. */
export function step(stones: Stones, sway: number, passed: number) {
  const { x, y, px, py, r, out, width, floor, unit } = stones, n = x.length, cell = unit * 2.8, across = Math.max(1, Math.ceil(width / cell)), down = Math.ceil((floor * 2) / cell) + 1, grid = heads(across * down), next = links(n), pull = unit * 260 * passed * passed; let busy = 0;
  for (let i = 0; i < n; i++) { if (out[i] === 2) continue; const vx = (x[i] - px[i]) * 0.985, vy = (y[i] - py[i]) * 0.985; px[i] = x[i]; py[i] = y[i]; x[i] += Math.max(-unit, Math.min(unit, vx)) + (out[i] ? 0 : sway * passed); y[i] += Math.max(-unit, Math.min(unit * 1.4, vy)) + pull; if (out[i] && y[i] > floor + 260) out[i] = 2; }
  for (let pass = 0; pass < 3; pass++) {
    grid.fill(-1); for (let i = 0; i < n; i++) { if (out[i]) continue; const at = Math.max(0, Math.min(across - 1, Math.floor(x[i] / cell))) + across * Math.max(0, Math.min(down - 1, Math.floor((y[i] + floor) / cell))); next[i] = grid[at]; grid[at] = i; }
    for (let i = 0; i < n; i++) {
      if (out[i]) continue; const cx = Math.floor(x[i] / cell), cy = Math.floor((y[i] + floor) / cell);
      for (let gy = Math.max(0, cy - 1); gy <= Math.min(down - 1, cy + 1); gy++) for (let gx = Math.max(0, cx - 1); gx <= Math.min(across - 1, cx + 1); gx++) for (let j = grid[gx + across * gy]; j >= 0; j = next[j]) {
        if (j <= i) continue; const dx = x[j] - x[i], dy = y[j] - y[i], reach = r[i] + r[j], far = dx * dx + dy * dy; if (far >= reach * reach || far < 1e-6) continue; const gap = Math.sqrt(far), push = (reach - gap) / gap * 0.46; x[i] -= dx * push; y[i] -= dy * push; x[j] += dx * push; y[j] += dy * push;
      }
      if (x[i] < r[i]) x[i] = r[i]; else if (x[i] > width - r[i]) x[i] = width - r[i]; if (y[i] > floor - r[i]) { y[i] = floor - r[i]; px[i] += (x[i] - px[i]) * 0.3; }
    }
  }
  for (let i = 0; i < n; i++) if (out[i] === 1 || (!out[i] && Math.abs(y[i] - py[i]) + Math.abs(x[i] - px[i]) > unit * 0.03)) busy++; stones.still = busy < 4 ? stones.still + 1 : 0;
}
let gridStore = new Int32Array(0), linkStore = new Int32Array(0); const heads = (size: number) => gridStore.length === size ? gridStore : (gridStore = new Int32Array(size)), links = (size: number) => linkStore.length === size ? linkStore : (linkStore = new Int32Array(size));
/** Opens the holes: every stone under this size is free to drop once its own wait is over. */
export function loosen(stones: Stones, holes: number, since: number) { for (let i = 0; i < stones.x.length; i++) if (!stones.out[i] && stones.size[i] < holes && since > stones.wait[i] * 0.9) { stones.out[i] = 1; stones.px[i] = stones.x[i]; stones.py[i] = stones.y[i]; } }
/** A line more or less in the words above moves the mesh a little. The pile rides with it, which costs nothing. */
export function lift(stones: Stones, floor: number) { const by = floor - stones.floor; if (!by) return; for (let i = 0; i < stones.y.length; i++) { stones.y[i] += by; stones.py[i] += by; } stones.floor = floor; }
/** A fresh pile is at rest after about 120 steps. */
export function settle(stones: Stones, steps = 150) { for (let i = 0; i < steps; i++) step(stones, 0, 1 / 120); stones.px.set(stones.x); stones.py.set(stones.y); }
/** Where each stone that is left goes when the view moves in: rows across the tray, in the order the earthquakes came, as large as they fit. */
export function spread(stones: Stones, width: number, height: number, under = 0) {
  const left: number[] = []; for (let i = 0; i < stones.x.length; i++) if (!stones.out[i]) left.push(i); const n = left.length, seats = new Map<number, readonly [x: number, y: number, r: number]>(); let best = { across: 1, rows: 1, r: 0 };
  for (let across = 1; across <= n; across++) { const rows = Math.ceil(n / across), r = Math.min(width / across, height / rows - under) * 0.44; if (r > best.r) best = { across, rows, r }; }
  const r = Math.min(64, best.r), most = Math.max(...left.map(i => stones.r[i])), high = height / best.rows; left.forEach((i, at) => { const row = Math.floor(at / best.across), many = Math.min(best.across, n - row * best.across); seats.set(i, [width / 2 + (at % best.across - (many - 1) / 2) * (width / best.across), (row + 0.5) * high - under / 2, r * stones.r[i] / most]); });
  return { seats, r, wide: width / best.across };
}
/** How high the pile stands above the mesh, taken from the stones near its top so one stray doesn't count. */
export function pileHeight(stones: Stones) { const tops: number[] = []; for (let i = 0; i < stones.x.length; i++) if (!stones.out[i]) tops.push(stones.y[i] - stones.r[i]); tops.sort((a, b) => a - b); return tops.length ? stones.floor - tops[Math.floor(tops.length * 0.02)] : 0; }
