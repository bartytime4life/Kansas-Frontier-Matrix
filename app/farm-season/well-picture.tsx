"use client";
// One well through the years, cut open: the dry ground above the water, and the water. Deeper is further down the picture.
import { THING } from "../chart-colors.mjs";
import RowsOverTime from "../labs/rows-over-time.jsx";
import { feet } from "./feet";

const GROUND = "#6b5138";

export function WellPicture({ name, first, depth }: { name: string; first: number; depth: (number | null)[] }) {
  const deepest = Math.max(...depth.map(value => value ?? 0)), step = [5, 10, 20, 50, 100].find(size => deepest / size <= 4) ?? 200, floor = Math.max(step, deepest * 1.25);
  const lines = Array.from({ length: Math.floor(floor / step) }, (_, i) => ({ at: -(i + 1) * step, label: `${(i + 1) * step} feet down` })).filter(line => -line.at < floor * 0.93);
  return <RowsOverTime key={name} dates={depth.map((_, i) => String(first + i))} rows={[{ name: "", items: depth.map(value => value === null ? null : [[-value, 0, GROUND], [-floor, -value, THING.water]]) }]} solid min={-floor} max={0} lines={lines}
    marks={depth.flatMap((_, i) => (first + i) % 10 ? [] : [{ i, text: String(first + i) }])} chosen={depth.findLastIndex(value => value !== null)}
    name={`Depth to water in a well in ${name}, by winter`} tell={(at: number) => { const value = depth[at]; return `${first + at}: ${value === null ? "not measured" : `water ${feet(value)} down`}`; }} />;
}
