// The names that appear as the land comes closer: large towns, then rivers, then small towns. No name covers another, the
// words, the card or the controls. Which names fit is worked out without the page, so it can be tested on its own.
import type { Town } from "../arrive-model";
import type { Rivers } from "../light-table-model";

export type Box = Readonly<{ left: number; top: number; right: number; bottom: number }>;
type Spot = Readonly<{ x: number; y: number; shown: boolean }>;
export type NearName = Readonly<{ id: string; name: string; kind: "town" | "river"; x: number; y: number }>;
/** The fewest people a town needs to be named, by how many pixels one unit of the drawing takes (the state is 1,000 wide). */
export const townsFrom = (scale: number) => scale < 1 ? 20_000 : scale < 1.6 ? 10_000 : scale < 2.6 ? 2_500 : scale < 4 ? 500 : 0;
/** The smallest river that is named, by its stream order. */
export const riversFrom = (scale: number) => scale < 1.1 ? 99 : scale < 1.7 ? 8 : scale < 2.6 ? 7 : 6;
const LARGE = 10_000, MIDDLE = 2_500;
export const apart = (a: Box, b: Box) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
/** About as wide as the words will be drawn. */
const wide = (name: string, size: number) => name.length * size * 0.56 + 8;
const around = (name: string, kind: NearName["kind"], x: number, y: number): Box => { const half = wide(name, kind === "town" ? 15 : 14) / 2; return kind === "town" ? { left: x - half, right: x + half, top: y - 24, bottom: y + 5 } : { left: x - half, right: x + half, top: y - 10, bottom: y + 10 }; };

type Ask = Readonly<{ towns: readonly Town[]; rivers: Rivers["rivers"]; /** Names already on the land, which are not said twice. */ said: ReadonlySet<string>; where: (lon: number, lat: number) => Spot; scale: number; /** Where names may stand. */ room: Box; taken: readonly Box[]; most: number; /** Where each river was named last, so its name stays put while it can. */ kept: Map<string, readonly [number, number]> }>;
export function nearNames({ towns, rivers, said, where, scale, room, taken, most, kept }: Ask): NearName[] {
  const found: NearName[] = [], boxes = [...taken], people = townsFrom(scale), order = riversFrom(scale), middle = { x: (room.left + room.right) / 2, y: (room.top + room.bottom) / 2 };
  const fits = (box: Box) => box.left >= room.left && box.right <= room.right && box.top >= room.top && box.bottom <= room.bottom && boxes.every(other => apart(box, other));
  const put = (id: string, name: string, kind: NearName["kind"], { x, y, shown }: Spot) => { if (!shown || found.length >= most) return false; const box = around(name, kind, x, y); if (!fits(box)) return false; boxes.push(box); found.push({ id, name, kind, x, y }); return true; };
  const sized = towns.filter(town => (town[5] ?? 0) >= Math.max(1, people) && !said.has(town[0])).sort((a, b) => b[5]! - a[5]!), name = (least: number, under: number) => { for (const [title, , county, lon, lat, count] of sized) if (count! >= least && count! < under) put(`${title}-${county}`, title, "town", where(lon, lat)); };
  name(LARGE, Infinity); name(MIDDLE, LARGE);
  for (const river of [...rivers].sort((a, b) => b.order - a.order)) {
    if (river.order < order) continue; const last = kept.get(river.name); if (last && put(river.name, river.name, "river", where(...last))) continue;
    // The place on the river nearest the middle of the view where its name fits.
    const spots = river.lines.flatMap(line => line.filter((_, i) => i % 3 === 1)).map(([lon, lat]) => ({ lon, lat, spot: where(lon, lat) })).filter(item => item.spot.shown).sort((a, b) => Math.hypot(a.spot.x - middle.x, a.spot.y - middle.y) - Math.hypot(b.spot.x - middle.x, b.spot.y - middle.y));
    const good = spots.find(item => put(river.name, river.name, "river", item.spot)); if (good) kept.set(river.name, [good.lon, good.lat]); else kept.delete(river.name);
  }
  name(0, MIDDLE);
  return found;
}

/** Puts the names on the page. Each name keeps its own element, so it moves with the land and fades in and out. */
export function nameSheet(root: HTMLElement) {
  const made = new Map<string, HTMLElement>(), kept = new Map<string, readonly [number, number]>();
  return {
    kept,
    lay(names: readonly NearName[]) {
      const now = new Set(names.map(item => item.id));
      for (const [id, node] of made) if (!now.has(id)) { if (node.dataset.shown) delete node.dataset.shown; else if (made.size > 120) { node.remove(); made.delete(id); } }
      for (const { id, name, kind, x, y } of names) {
        let node = made.get(id); if (!node) { node = document.createElement("span"); node.dataset.nearby = kind; const words = document.createElement("b"); words.textContent = name; node.append(words); root.append(node); made.set(id, node); }
        node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; node.dataset.shown = "true";
      }
    },
  };
}
