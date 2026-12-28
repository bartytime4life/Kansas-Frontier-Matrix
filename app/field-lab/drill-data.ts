// Finds the nearest driller's log, loading only the map tiles around the visitor's finger.
import { nearestLog, type Found } from "./drill-model";
import { milesBetween } from "../light-table-model";
import { validBorehole, type Borehole, type Position } from "../subsurface-model";

export type Tile = readonly [id: string, west: number, south: number, east: number, north: number, sha256: string];
const kept = new Map<string, Promise<Borehole[]>>();

async function readTile([id, , , , , sha256]: Tile): Promise<Borehole[]> {
  const response = await fetch(`/data/subsurface/${id}.json.gz?sha256=${sha256}`); if (!response.ok) throw new Error("The drill logs did not load.");
  const bytes = new Uint8Array(await response.arrayBuffer()), packed = bytes[0] === 0x1f && bytes[1] === 0x8b;
  // A host may already have unpacked the file on the way.
  const text = await new Response(packed ? new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")) : bytes).text(), rows: unknown = JSON.parse(text);
  if (!Array.isArray(rows)) throw new Error("The drill logs could not be read.");
  return rows.filter(validBorehole);
}
const tile = (item: Tile) => {
  const had = kept.get(item[0]); if (had) return had;
  const reading = readTile(item); reading.catch(() => kept.delete(item[0])); kept.set(item[0], reading); if (kept.size > 10) kept.delete(kept.keys().next().value!); return reading;
};
/** Miles from a spot to the nearest edge of a tile, 0 inside it. */
export const milesTo = ([lon, lat]: Position, [, west, south, east, north]: Tile) => milesBetween(lon, lat, Math.max(west, Math.min(east, lon)), Math.max(south, Math.min(north, lat)));

/** Reads tiles outward from the spot until no unread tile could hold a closer log. */
export async function findLog(tiles: readonly Tile[], spot: Position, deeper = 0): Promise<Found | null> {
  const order = tiles.map(item => ({ item, miles: milesTo(spot, item) })).sort((a, b) => a.miles - b.miles); let best: Found | null = null;
  for (const { item, miles } of order) {
    if (miles > (best?.miles ?? 60)) break;
    const found = nearestLog(await tile(item), spot, deeper);
    if (found && (!best || found.miles < best.miles)) best = found;
  }
  return best;
}
