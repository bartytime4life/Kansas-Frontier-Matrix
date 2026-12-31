// Mines in the Drill. Three places have a depth in print, so the drill can break into them. Old coal mines have an outline
// and no depth, so they lie on the land. Every other pit or mine is only a mark and what was dug there. Pure functions.
import { milesBetween } from "../light-table-model";
import { plainFeet, type DrillLog, type Layer, type Rgb } from "./drill-model";
import { UNWRITTEN } from "./deep-model";

export const MINES = ["salt", "coal", "lead"] as const;
export type BuiltMine = typeof MINES[number];
export type Mine = Readonly<{ id: BuiltMine; name: string; /** The town, never the mine: the page gives no way to walk there. */ town: string; near: string; lon: number; lat: number; room: readonly [top: number, floor: number]; year: number; found: string; more: string; sure: string; source: string; link: string; old: boolean; log: DrillLog }>;
const BARE: Rgb = [0.36, 0.35, 0.34], NONE = { second: null, secondColor: [0, 0, 0] as Rgb };
const plain = (top: number, bottom: number): Layer => ({ ...NONE, top, bottom, words: UNWRITTEN, ground: "unclear", color: BARE, hard: 1.4, bare: true });
const room = (top: number, bottom: number, words: string, color: Rgb): Layer => ({ ...NONE, top, bottom, words, ground: "unclear", color, hard: 0.3, hollow: true });
const log = (id: string, lon: number, lat: number, year: number, link: string, layers: Layer[]): DrillLog => ({ id, lon, lat, year, gps: false, link, depth: layers[layers.length - 1].bottom, layers, written: layers.filter(layer => layer.words !== UNWRITTEN).length });
const SALT: Rgb = [0.86, 0.87, 0.88], COAL: Rgb = [0.17, 0.17, 0.18], LIME: Rgb = [0.6, 0.56, 0.47];

const B214 = "https://www.kgs.ku.edu/Publications/Bulletins/214/03_salt.html", B52 = "https://www.kgs.ku.edu/Publications/Bulletins/52_5/index.html", OFR83 = "https://www.kgs.ku.edu/Publications/OFR/1983/83-2/04_mining.html";
export const BUILT: Readonly<Record<BuiltMine, Mine>> = {
  salt: { id: "salt", name: "Salt at Hutchinson", town: "Hutchinson", near: "At Hutchinson", lon: -97.93, lat: 38.06, room: [635, 645], year: 1978, old: false, link: B214,
    found: "You broke into a salt mine 635 feet down.", more: "The salt here is 286 feet thick. The miners cut their rooms in one clean bed of it, about 10 feet from top to bottom.",
    sure: "A geologist matched the mined bed to salt in a test hole south of town, so these depths come from that hole and not from inside the mine.", source: "Kansas Geological Survey, Bulletin 214 (1978)",
    log: log("mine-salt", -97.93, 38.06, 1978, B214, [plain(0, 426), { ...NONE, top: 426, bottom: 635, words: "Salt, with thin beds of shale", ground: "gypsum", color: SALT, hard: 1.4, rare: "salt" }, room(635, 645, "The salt mine", SALT)]) },
  coal: { id: "coal", name: "Coal near Pittsburg", town: "Arma, north of Pittsburg", near: "Near Pittsburg", lon: -94.7, lat: 37.54, room: [282.3, 285], year: 1944, old: true, link: B52,
    found: "You broke into a coal mine 285 feet down.", more: "This was the deepest shaft dug to this coal. The coal is only about 32 inches thick here, and the shafts averaged about 150 feet.",
    sure: "The depth and the thickness come from a 1944 report. The thickness is the usual one for this coal bed, not a measurement in this mine.", source: "Kansas Geological Survey, Bulletin 52, part 5 (1944)",
    log: log("mine-coal", -94.7, 37.54, 1944, B52, [plain(0, 282.3), room(282.3, 285, "The coal mine", COAL)]) },
  lead: { id: "lead", name: "Lead and zinc near Treece", town: "Treece", near: "Near Treece", lon: -94.84, lat: 37.01, room: [303, 428], year: 1983, old: true, link: OFR83,
    found: "You broke into a lead and zinc mine, 428 feet down.", more: "One room here was 125 feet high, about as tall as a 12-story building. Miners followed the ore and left the room behind.",
    sure: "The report gives the depth and the height of the room. It is drawn with its floor at 428 feet, which the report does not spell out.", source: "Kansas Geological Survey, Open-File Report 83-2 (1983)",
    log: log("mine-lead", -94.84, 37.01, 1983, OFR83, [plain(0, 303), room(303, 428, "The lead and zinc mine", LIME)]) },
};
export const STAY_OUT = "Old mines and pits are dangerous. Stay out of them, and stay off the ground around them.";

// ---- Mines near a spot ----
/** Places are packed in hundredths of a degree, about half a mile, so nothing here can lead anyone to a mine. */
export type MineFile = Readonly<{ dug: readonly string[]; marks: readonly (readonly [lon: number, lat: number, dug: number, under: number, state: number])[]; outlines: readonly (readonly [lon: number, lat: number, acres: number, ...rings: number[][]])[] }>;
export type NearMine = Readonly<{ kind: "built"; mine: Mine; miles: number } | { kind: "outline"; miles: number; acres: number; /** Corners in feet from the middle of the mine, west to east and north to south. */ rings: readonly (readonly (readonly [x: number, y: number])[])[] } | { kind: "mark"; miles: number; dug: string; under: boolean; washed: boolean; water: boolean; state: "working" | "left" | null }>;
export const REACH = { built: 6, outline: 3, mark: 5 };
const RARE = ["coal", "salt", "gypsum", "lead", "zinc"];
/** One rule: a mine with a depth in print, then a mine with an outline, then a mine underground or of something rare, then the nearest pit. */
export function nearestMine(file: MineFile, [lon, lat]: readonly [number, number]): NearMine | null {
  const built = MINES.map(id => ({ mine: BUILT[id], miles: milesBetween(lon, lat, BUILT[id].lon, BUILT[id].lat) })).sort((a, b) => a.miles - b.miles)[0]; if (built.miles <= REACH.built) return { kind: "built", ...built };
  const nearest = <T extends readonly [number, number, ...unknown[]]>(rows: readonly T[], reach: number) => { let best: { row: T; miles: number } | null = null; for (const row of rows) { if (Math.abs(row[1] / 100 - lat) > reach / 60) continue; const miles = milesBetween(lon, lat, row[0] / 100, row[1] / 100); if (miles <= reach && (!best || miles < best.miles)) best = { row, miles }; } return best; };
  const shape = nearest(file.outlines, REACH.outline); if (shape) { const [, , acres, ...rings] = shape.row; return { kind: "outline", miles: shape.miles, acres, rings: rings.map(ring => Array.from({ length: ring.length / 2 }, (_, i) => [ring[i * 2] * 10, ring[i * 2 + 1] * 10] as const)) }; }
  const mark = nearest(file.marks.filter(row => row[3] === 1 || row[3] === 2 || RARE.includes(file.dug[row[2]])), REACH.mark) ?? nearest(file.marks, REACH.mark); if (!mark) return null; const [, , dug, under, state] = mark.row;
  return { kind: "mark", miles: mark.miles, dug: file.dug[dug], under: under === 1, washed: under === 2, water: under === 3, state: state === 1 ? "working" : state === 2 ? "left" : null };
}
/** Whole miles only, because the place is rounded. */
export const roughMiles = (miles: number) => miles < 1 ? "less than a mile" : `about ${Math.round(miles)} ${Math.round(miles) === 1 ? "mile" : "miles"}`;
const QUARRIED = /limestone|sandstone|dolomite|chalk|stone|gypsum/;
export function mineName(near: NearMine) {
  if (near.kind === "built") return { salt: "a salt mine", coal: "an old coal mine", lead: "an old lead and zinc mine" }[near.mine.id];
  if (near.kind === "outline") return "an old coal mine";
  const { dug, under, washed, state } = near, what = dug === "not recorded" ? "" : `${dug} `, old = state === "left" ? "old " : "", one = (words: string) => `${/^[aeiou]/.test(words) ? "an" : "a"} ${words}`;
  return washed ? one(`${what}field worked by dissolving the ${what.trim() || "rock"} with water`) : under ? one(`${old}underground ${what}mine`) : /coal|lead|zinc|salt/.test(dug) ? one(`${old}${what}mine`) : one(`${old}${what}${QUARRIED.test(dug) ? "quarry" : "pit"}`);
}
export const mineHead = (near: NearMine) => `There is ${mineName(near)} near here.`;
export const needsWarning = (near: NearMine) => near.kind === "outline" || (near.kind === "built" ? near.mine.old : near.state !== "working" || near.under);
export const mineDepth = (near: NearMine) => near.kind === "built" ? `${plainFeet(near.mine.room[0])} down` : "Depth not recorded";
export const fromHere = (near: NearMine) => `It is ${roughMiles(near.miles)} from the water well.`;
export function acresWords(acres: number) { return acres < 1 ? "less than an acre" : `about ${acres.toLocaleString("en-US")} ${acres === 1 ? "acre" : "acres"}`; }
