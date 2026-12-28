// The Microscope's arithmetic: real pollen counts from one level of mud, met one grain at a time.
import { dice, shuffle } from "./luck";
/** Depth in centimeters, then grains of grass, trees and shrubs, sagebrush, and other plants. */
export type Level = readonly [depth: number, grass: number, trees: number, sage: number, other: number];
export type CoreFile = Readonly<{ source: Readonly<{ url: string; citation: string; doi: string; archived: string; breakCm: number }>; levels: readonly Level[] }>;
export const KINDS = ["Grass", "Trees and shrubs", "Sagebrush", "Other plants"] as const, FIRST_DEPTH = 1540, COUNTS = 200, CLOSE = 5;
export const levelAt = (file: CoreFile, depth: number) => file.levels.find(level => level[0] === depth) ?? null;
export const total = (level: Level) => level[1] + level[2] + level[3] + level[4];
export const grassShare = (level: Level) => level[1] / total(level) * 100;
/** The level's own grains in a dealt order: 0 is grass. The file lists how many of each kind there were, not which came first. */
export function deal(level: Level, turn: number): Uint8Array {
  const grains = new Uint8Array(total(level)); let at = 0; for (let kind = 0; kind < 4; kind++) for (let i = 0; i < level[kind + 1]; i++) grains[at++] = kind; return shuffle(grains, dice(level[0] * 1000 + turn));
}
/** Percent grass after each grain. */
export function sharesAlong(grains: Uint8Array): Float32Array { const out = new Float32Array(grains.length); let grass = 0; for (let i = 0; i < grains.length; i++) { if (grains[i] === 0) grass++; out[i] = grass / (i + 1) * 100; } return out; }
export type Trust = Readonly<{ /** From this many grains on, 19 counts in 20 stay close for good. */ grains: number; runs: readonly Float32Array[] }>;
/** Counts the same grains many times over, each in its own order. */
export function countAgain(level: Level, times = COUNTS): Trust {
  const runs = Array.from({ length: times }, (_, i) => sharesAlong(deal(level, 1000 + i))), end = grassShare(level);
  const settled = runs.map(run => { let last = -1; for (let i = 0; i < run.length; i++) if (Math.abs(run[i] - end) > CLOSE) last = i; return last + 2; }).sort((a, b) => a - b); return { grains: settled[Math.ceil(times * 0.95) - 1], runs };
}
/** The jar is a sample too: how far the mud's own share could be from the count, 19 times in 20 (Wilson's interval). */
export function mudRange(level: Level): readonly [number, number] { const n = total(level), p = level[1] / n, z = 1.96, base = 1 + z * z / n, mid = (p + z * z / (2 * n)) / base, reach = z / base * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [Math.round((mid - reach) * 100), Math.round((mid + reach) * 100)]; }
export const oneIn = (share: number) => share <= 0 ? "none of them" : `about 1 in ${Math.max(1, Math.round(100 / share))}`;
