// Finds the nearest deep hole, where the water stood in a well, and the mines near a spot. All of it is packed in small dated
// files, and none is fetched until a visitor has drilled.
import { milesBetween } from "../light-table-model";
import about from "./deep.generated.json";
import { HOLE_KINDS, nearestDeep, type DeepHole, type FoundDeep } from "./deep-model";
import type { MineFile } from "./mine-model";

/** One packed square: its corner in half degrees, how many holes, and the first of its file's print. */
export type DeepIndex = Readonly<{ edition: string; names: readonly string[]; squares: readonly (readonly [west: number, south: number, holes: number, print: string])[]; /** Water levels, one file for each drill-log tile. */ water: readonly (readonly [tile: string, levels: number, print: string])[]; mines: string }>;
type Row = readonly [id: number, lon: number, lat: number, year: number, depth: number, kind: number, plugged: number, code: number, ...tops: number[]];
export type Square = Readonly<{ codes: readonly string[]; rows: readonly Row[] }>;
export const SQUARE = 0.5, DEEP_FILES = "/data/field-lab/deep", RECORD = "https://chasm.kgs.ku.edu/ords/qualified.well_page.DisplayWell?f_kid=";
const kept = new Map<string, Promise<DeepHole[]>>(); let indexed: Promise<DeepIndex> | null = null, mined: Promise<MineFile> | null = null;

async function unpacked<T>(href: string): Promise<T> {
  const response = await fetch(href); if (!response.ok) throw new Error("The deep holes did not load."); const bytes = new Uint8Array(await response.arrayBuffer()), packed = bytes[0] === 0x1f && bytes[1] === 0x8b;
  return JSON.parse(await new Response(packed ? new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")) : bytes).text()) as T;
}
export const deepIndex = () => { if (!indexed) { indexed = unpacked<DeepIndex>(`${DEEP_FILES}/index.json?print=${about.indexSha256.slice(0, 12)}`); indexed.catch(() => { indexed = null; }); } return indexed; };
export const mineFile = () => { if (!mined) { mined = deepIndex().then(index => unpacked<MineFile>(`${DEEP_FILES}/mines.json.gz?print=${index.mines}`)); mined.catch(() => { mined = null; }); } return mined; };
/** Record numbers are packed as steps from the one before, and each named rock as its number, its top and its base. */
export function readSquare({ codes, rows }: Square, names: readonly string[]): DeepHole[] {
  let id = 0;
  return rows.map(([step, lon, lat, year, depth, kind, plugged, code, ...tops]) => { id += step; return { id: String(id), lon: lon / 1e4, lat: lat / 1e4, year: year || null, depth, kind: HOLE_KINDS[kind], plugged: plugged === 1, code: codes[code], link: `${RECORD}${id}`, tops: Array.from({ length: tops.length / 3 }, (_, i) => [names[tops[i * 3]], tops[i * 3 + 1], tops[i * 3 + 2]] as const) }; });
}
export const squareName = (west: number, south: number) => `${Math.round(-west * 10)}-${Math.round(south * 10)}`;
/** Where the water stood in one well on the day the driller measured it, or null when the record does not say. */
export async function waterLevel(tile: string, record: string): Promise<number | null> {
  const print = (await deepIndex()).water.find(([id]) => id === tile)?.[2]; if (!print) return null;
  return (await unpacked<Record<string, number>>(`${DEEP_FILES}/water/${tile}.json.gz?print=${print}`))[record] ?? null;
}
export async function findDeep([lon, lat]: readonly [number, number], deeper: number, names = 0): Promise<FoundDeep | null> {
  const index = await deepIndex(), order = index.squares.map(([west, south, , print]) => ({ west, south, print, miles: milesBetween(lon, lat, Math.max(west, Math.min(west + SQUARE, lon)), Math.max(south, Math.min(south + SQUARE, lat))) })).sort((a, b) => a.miles - b.miles); let best: FoundDeep | null = null;
  for (const { west, south, print, miles } of order) {
    if (miles > (best?.miles ?? 40)) break; const name = squareName(west, south); let reading = kept.get(name);
    if (!reading) { reading = unpacked<Square>(`${DEEP_FILES}/holes/${name}.json.gz?print=${print}`).then(square => readSquare(square, index.names)); reading.catch(() => kept.delete(name)); kept.set(name, reading); }
    const found = nearestDeep(await reading, [lon, lat], deeper, names); if (found && (!best || found.miles < best.miles)) best = found;
  }
  return best;
}
