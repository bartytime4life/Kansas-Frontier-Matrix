// The River Gauge's arithmetic: one gauge's yearly flow, then against now, and whether luck could do the same.
import { climb, luckReach, middle, wrongYears } from "./luck";
export type Flow = readonly (readonly [year: number, cfs: number])[];
export type Gauge = Readonly<{ id: string; river: string; where: string; county: string; x: number; y: number }>;
export type RiverFile = Readonly<{ source: string; release: string; flows: string; first: Readonly<{ id: string; years: Flow }>; gauges: readonly Gauge[] }>;
export const TIMES = 2000, SPLIT = [1970, 1990] as const;
type Part = Readonly<{ usual: number; name: string; years: number; from: number; to: number }>;
export type River = Readonly<{ then: Part; now: Part; steady: number; dry: number; most: readonly [number, number]; top: number }>;
export function readRiver(flow: Flow): River {
  const old = flow.filter(([year]) => year < SPLIT[0]), late = flow.filter(([year]) => year >= SPLIT[1]), named = old.length >= 10 && late.length >= 10 && late.at(-1)![0] >= 2015, third = Math.floor(flow.length / 3);
  const part = (rows: Flow, name: string): Part => ({ usual: middle(rows.map(row => row[1])), name, years: rows.length, from: rows[0][0], to: rows.at(-1)![0] }), a = named ? old : flow.slice(0, third), b = named ? late : flow.slice(-third);
  const sorted = flow.map(row => row[1]).sort((x, y) => y - x), next = sorted[Math.min(1, sorted.length - 1)];
  // One giant flood year would press every other year flat, so it alone runs off the top of the board with its number written there.
  return { then: part(a, named ? `before ${SPLIT[0]}` : `${a[0][0]} to ${a.at(-1)![0]}`), now: part(b, named ? `since ${SPLIT[1]}` : `${b[0][0]} to ${b.at(-1)![0]}`), steady: climb(flow.map(row => row[0]), flow.map(row => row[1])), dry: flow.filter(row => row[1] === 0).length, most: flow.reduce((best, row) => row[1] > best[1] ? row : best), top: sorted[0] > next * 1.5 && next > 0 ? next * 1.15 : Math.max(sorted[0] * 1.06, 0.01) };
}
export const wrongRivers = (flow: Flow, times = TIMES) => wrongYears(flow.map(row => row[0]), flow.map(row => row[1]), times);
export const reachFor = luckReach;
/** Flow in the fewest digits that stay true. */
export const cfs = (value: number) => value === 0 ? "0" : value < 0.1 ? "under 0.1" : value < 10 ? String(Number(value.toFixed(1))) : Math.round(value).toLocaleString("en-US");
export const POOL = 88_287; // cubic feet in an Olympic pool of 2,500 cubic meters
/** How long this flow takes to fill an Olympic pool. */
export function poolTime(value: number): string {
  if (value <= 0) return "never"; const seconds = POOL / value, days = seconds / 86400, hours = seconds / 3600, minutes = seconds / 60, say = (count: number, one: string) => { const whole = Math.round(count); return `${whole.toLocaleString("en-US")} ${whole === 1 ? one : `${one}s`}`; };
  return days >= 1.5 ? say(days, "day") : hours >= 1.5 ? say(hours, "hour") : minutes >= 1.5 ? say(minutes, "minute") : say(Math.max(1, seconds), "second");
}
export function riverWords(river: River, reach: number) {
  const clear = Math.abs(river.steady) > reach, { then, now } = river, less = now.usual < then.usual;
  const title = !clear ? "No clear change" : river.steady < 0 !== less ? "No clear change" : now.usual < 1 && then.usual > 10 ? "The river all but vanished" : less ? "It carries less water now" : "It carries more water now";
  return { clear: title !== "No clear change", title, words: `The middle year carried ${cfs(then.usual)} cubic feet a second ${then.name.startsWith("before") ? then.name : `from ${then.name}`}, and ${cfs(now.usual)} ${now.name.startsWith("since") ? now.name : `from ${now.name}`}.` };
}
/** The years in unbroken runs. A year that was not fully recorded ends the water; it is never drawn as dry. */
export function runs(flow: Flow): Flow[] { const out: (readonly [number, number])[][] = []; for (const row of flow) { const last = out.at(-1); if (last && row[0] - last.at(-1)![0] === 1) last.push(row); else out.push([row]); } return out; }
