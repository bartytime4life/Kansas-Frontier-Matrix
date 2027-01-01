// A cut through the ground from Colorado to Missouri, made of drillers' own logs. Each step of two miles along the line
// shows one real log: the deepest within two miles of the line. Nothing is drawn between logs or below them. Pure functions,
// shared by the 3D land, the flat map, the page, the tests and scripts/prepare-cuts.mjs, which packs the logs.
import { drawn, type ArriveMap } from "../arrive-model";

type At = Pick<ArriveMap, "at">;
/** Lines from the south border to the north, steps along each line, and how many feet down the cut shows. */
export const LINES = 52, STEPS = 205, SHOWN_FEET = 300;
/** The line the cut opens on: a log at nearly every step, and sand, shale and limestone from west to east. */
export const FIRST_LINE = 26;
const WIDTH = 1000, SOUTH = 37, NORTH = 40;
export const lineLatitude = (line: number) => SOUTH + ((line + 0.5) * (NORTH - SOUTH)) / LINES;
/** Where the line lies on the county drawing. */
export const lineY = (map: At, line: number) => drawn(map, map.at.lon, lineLatitude(line))[1];
export const lineAt = (lat: number) => Math.min(LINES - 1, Math.max(0, Math.floor(((lat - SOUTH) / (NORTH - SOUTH)) * LINES)));
export const stepAt = (x: number) => Math.min(STEPS - 1, Math.max(0, Math.floor((x / WIDTH) * STEPS)));
export const stepX = (step: number) => ((step + 0.5) * WIDTH) / STEPS;

/** What the cut's colors mean. A few kinds, so it reads at a glance; the Drill shows each log's own words. */
export const KINDS = [["Clay, silt, soil", "#b0704e"], ["Sand, gravel", "#dcb76e"], ["Sandstone", "#c08a4e"], ["Shale, coal", "#5f6b73"], ["Limestone, gypsum", "#d9d2ba"], ["Unclear", "#8a8378"]] as const;
export const KIND_OF: Readonly<Record<string, number>> = { clay: 0, silt: 0, soil: 0, sand: 1, gravel: 1, sandstone: 2, shale: 3, coal: 3, limestone: 4, gypsum: 4, unclear: 5 };
export const WATER = "#35aaff", NO_LOG = "#131821", UNCLEAR = 5, GAP = -1;
const PLAIN = ["clay, silt and soil", "sand and gravel", "sandstone", "shale", "limestone or gypsum"];

/** One log as it is packed: which step it stands at, where it is in hundred-thousandths of a degree, its year (0 when unknown), its depth, where its water stood (-1 when not written), then each layer's foot and kind. */
export type Row = readonly [step: number, lon: number, lat: number, year: number, depth: number, water: number, ...layers: number[]];
export type Cuts = Readonly<{ captured: string; lines: readonly (readonly Row[])[] }>;
export type CutLog = Readonly<{ step: number; lon: number; lat: number; year: number | null; depth: number; water: number | null; layers: readonly (readonly [top: number, bottom: number, kind: number])[] }>;
export function readRow([step, lon, lat, year, depth, water, ...rest]: Row): CutLog {
  const layers: [number, number, number][] = []; for (let i = 0, top = 0; i < rest.length; i += 2) { layers.push([top, rest[i], rest[i + 1]]); top = rest[i]; }
  return { step, lon: lon / 1e5, lat: lat / 1e5, year: year || null, depth, water: water < 0 ? null : water, layers };
}
export const readLine = (cuts: Cuts, line: number): readonly CutLog[] => cuts.lines[line].map(readRow);
/** The log drawn at this place along the line, in the drawing's units from the west. */
export const logAt = (logs: readonly CutLog[] | null, x: number) => logs?.find(log => log.step === stepAt(x)) ?? null;
export const validCuts = (value: unknown): value is Cuts => { const lines = (value as Cuts | null)?.lines; return Array.isArray(lines) && lines.length === LINES && lines.every(Array.isArray); };

/** "mostly shale", or "clay, silt and soil with sand and gravel", by the feet of each. */
export function madeOf({ layers }: Pick<CutLog, "layers">): string | null {
  const feet = PLAIN.map(() => 0); let all = 0; for (const [top, bottom, kind] of layers) { if (kind === GAP) continue; all += bottom - top; if (kind < PLAIN.length) feet[kind] += bottom - top; }
  const [first, second] = feet.map((sum, kind) => ({ sum, kind })).filter(item => item.sum > 0).sort((a, b) => b.sum - a.sum); if (!first) return null;
  // "Mostly" needs most of the log. Where the driller's words for the rest can't be sorted, say so instead.
  if (first.sum / all > 0.57) return `mostly ${PLAIN[first.kind]}`;
  return second ? `${PLAIN[first.kind]}, then ${PLAIN[second.kind]}` : `some ${PLAIN[first.kind]}, the rest unclear`;
}
const feetWords = (feet: number) => `${Math.round(feet).toLocaleString("en-US")} ${Math.round(feet) === 1 ? "foot" : "feet"}`;
export const logWords = (log: CutLog) => `${feetWords(log.depth)}${log.year ? `, drilled in ${log.year}` : ""}`;
export const waterWords = ({ water }: CutLog) => water === null ? "" : `Water stood ${feetWords(water)} down when the well was made.`;
/** What the depth is stretched by, against the width of the state. `deep` is how tall 300 feet is drawn, and a unit is `kmPerUnit` across. */
export const stretchOf = (deep: number, kmPerUnit: number) => (deep * kmPerUnit * 3280.84) / SHOWN_FEET;

const ACROSS = 5, DOWN = 2;
/** The cut as one picture: a strip for each step, two rows for each foot. Where nobody logged the ground it stays see-through. */
export function cutPicture(logs: readonly CutLog[]): HTMLCanvasElement {
  const made = document.createElement("canvas"), pen = made.getContext("2d")!; made.width = STEPS * ACROSS; made.height = SHOWN_FEET * DOWN;
  for (const { step, water, layers } of logs) {
    for (const [top, bottom, kind] of layers) if (kind !== GAP) { pen.fillStyle = KINDS[kind][1]; pen.fillRect(step * ACROSS, top * DOWN, ACROSS, (bottom - top) * DOWN); }
    if (water !== null && water <= SHOWN_FEET) { pen.fillStyle = WATER; pen.fillRect(step * ACROSS, Math.min(SHOWN_FEET * DOWN - 8, Math.max(0, water * DOWN - 4)), ACROSS, 8); }
  }
  return made;
}
