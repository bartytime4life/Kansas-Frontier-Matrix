// Finds the nearest deep hole. The holes are packed in small dated squares, and nothing here is fetched until a visitor
// chooses to keep going down.
import { milesBetween } from "../light-table-model";
import { HOLE_KINDS, nearestDeep, type DeepHole, type FoundDeep } from "./deep-model";

/** One packed square: its corner in half degrees, how many holes, and the first of its file's print. */
export type DeepIndex = Readonly<{ edition: string; source: string; names: readonly string[]; squares: readonly (readonly [west: number, south: number, holes: number, print: string])[] }>;
type Row = readonly [id: number, lon: number, lat: number, year: number, depth: number, kind: number, plugged: number, code: number, tops: readonly number[]];
type Square = Readonly<{ codes: readonly string[]; rows: readonly Row[] }>;
export const SQUARE = 0.5, DEEP_FILES = "/data/field-lab/deep/v1", RECORD = "https://chasm.kgs.ku.edu/ords/qualified.well_page.DisplayWell?f_kid=";
const kept = new Map<string, Promise<DeepHole[]>>(); let indexed: Promise<DeepIndex> | null = null;

async function unpacked<T>(href: string): Promise<T> {
  const response = await fetch(href); if (!response.ok) throw new Error("The deep holes did not load."); const bytes = new Uint8Array(await response.arrayBuffer()), packed = bytes[0] === 0x1f && bytes[1] === 0x8b;
  return JSON.parse(await new Response(packed ? new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")) : bytes).text()) as T;
}
export const deepIndex = () => { if (!indexed) { indexed = unpacked<DeepIndex>(`${DEEP_FILES}/index.json`); indexed.catch(() => { indexed = null; }); } return indexed; };
export function readSquare({ codes, rows }: Square, names: readonly string[]): DeepHole[] {
  return rows.map(([id, lon, lat, year, depth, kind, plugged, code, tops]) => ({ id: String(id), lon, lat, year: year || null, depth, kind: HOLE_KINDS[kind], plugged: plugged === 1, code: codes[code], link: `${RECORD}${id}`, tops: Array.from({ length: tops.length / 2 }, (_, i) => [names[tops[i * 2]], tops[i * 2 + 1]] as const) }));
}
export const squareName = (west: number, south: number) => `${Math.round(-west * 10)}-${Math.round(south * 10)}`;
export async function findDeep([lon, lat]: readonly [number, number], deeper: number): Promise<FoundDeep | null> {
  const index = await deepIndex(), order = index.squares.map(([west, south, , print]) => ({ west, south, print, miles: milesBetween(lon, lat, Math.max(west, Math.min(west + SQUARE, lon)), Math.max(south, Math.min(south + SQUARE, lat))) })).sort((a, b) => a.miles - b.miles); let best: FoundDeep | null = null;
  for (const { west, south, print, miles } of order) {
    if (miles > (best?.miles ?? 40)) break; const name = squareName(west, south); let reading = kept.get(name);
    if (!reading) { reading = unpacked<Square>(`${DEEP_FILES}/${name}.json.gz?print=${print}`).then(square => readSquare(square, index.names)); reading.catch(() => kept.delete(name)); kept.set(name, reading); }
    const found = nearestDeep(await reading, [lon, lat], deeper); if (found && (!best || found.miles < best.miles)) best = found;
  }
  return best;
}
