// The Drill's numbers: what one driller's log says, how it is colored, how fast the drill goes through it, and what the
// page may say about it. Pure functions, shared by the 3D scene, the flat drawing, the page and the tests.
import { milesBetween } from "../light-table-model";
import { recordYear } from "../subsurface-materials";
import { distanceMeters, type Borehole, type Position } from "../subsurface-model";

/** The five kinds of ground a visitor can guess, softest first. */
export const GUESSES = ["soil", "clay", "sand", "shale", "limestone"] as const;
export type Guess = typeof GUESSES[number];
/** How the ground is drawn. "unclear" is a layer whose words don't name one of these materials. */
export const GROUNDS = ["soil", "clay", "sand", "silt", "gravel", "sandstone", "shale", "limestone", "gypsum", "coal", "unclear"] as const;
export type Ground = typeof GROUNDS[number];
export const GROUND_NAMES: Record<Ground, string> = { soil: "soil", clay: "clay", sand: "sand", silt: "silt", gravel: "gravel", sandstone: "sandstone", shale: "shale", limestone: "limestone", gypsum: "gypsum", coal: "coal", unclear: "mixed or unclear" };
export const GROUND_COLORS: Record<Ground, string> = { soil: "#5d4030", clay: "#b0704e", sand: "#dcb76e", silt: "#b39c7a", gravel: "#a89a82", sandstone: "#c08a4e", shale: "#5f6b73", limestone: "#d9d2ba", gypsum: "#e6dfd2", coal: "#26272a", unclear: "#8a8378" };
const ROCK: readonly Ground[] = ["sandstone", "shale", "limestone", "gypsum", "coal"];

const WORDS: readonly (readonly [Ground, RegExp])[] = [
  ["soil", /\b(topsoil|soil|dirt)\b/], ["clay", /\bclay\b/], ["sand", /\bsand\b/], ["silt", /\bsilt\b/], ["gravel", /\bgravel\b/], ["sandstone", /\bsandstone\b/],
  ["shale", /\bshale\b/], ["limestone", /\b(limestone|dolomite|dolostone)\b/], ["gypsum", /\bgypsum\b/], ["coal", /\bcoal\b/],
];
/** The materials a driller named, in the order they were named. A doubt, a "no" or a fluid makes the whole layer unclear, as in app/subsurface-materials.ts. "No odor" is not a doubt about the ground. */
export function namedGrounds(words: string): Ground[] {
  const text = words.toLowerCase().replace(/\b(no|without)( \w+)? (odou?rs?|stain(s|ing)?)\b/g, "");
  if (/\b(no|not|without|possible|possibly|probable|unknown|trace|water|oil|gas|brine)\b|\?/.test(text)) return [];
  return WORDS.flatMap(([ground, find]) => { const at = text.search(find); return at < 0 ? [] : [[ground, at] as const]; }).sort((a, b) => a[1] - b[1]).map(([ground]) => ground);
}

const TINTS: readonly (readonly [RegExp, string])[] = [
  [/\bred(dish)?\b/, "#a5422b"], [/\byellow(ish)?\b/, "#d6a343"], [/\bblu(e|ish)\b/, "#557892"], [/\bgreen(ish)?\b/, "#6f8a5e"], [/\bwhit(e|ish)\b/, "#efe8d8"], [/\bblack\b/, "#262322"],
  [/\bgr[ae]y(ish)?\b/, "#84837f"], [/\bbrown(ish)?\b/, "#7c4f31"], [/\btan\b/, "#c9a470"], [/\bbuff\b/, "#dbc08f"], [/\bpink(ish)?\b/, "#cb8d7c"], [/\borange\b/, "#cd7a35"], [/\bmaroon\b/, "#6d2a28"], [/\bcream\b/, "#ece0c2"],
];
export type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255) as unknown as Rgb;
const blend = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** The material's own color, pulled toward the colors the driller wrote down. */
export function groundColor(ground: Ground, words: string): Rgb {
  const text = words.toLowerCase(), named = TINTS.flatMap(([find, hex]) => { const at = text.search(find); return at < 0 ? [] : [[at, rgb(hex)] as const]; }).sort((a, b) => a[0] - b[0]).slice(0, 2).map(item => item[1]);
  let color = rgb(GROUND_COLORS[ground]);
  if (named.length) color = blend(color, named.length > 1 ? blend(named[0], named[1], 0.5) : named[0], 0.72);
  if (/\bdark\b/.test(text)) color = blend(color, [0, 0, 0], 0.28); else if (/\b(light|pale)\b/.test(text)) color = blend(color, [1, 1, 1], 0.2);
  return color;
}

export type Layer = Readonly<{ top: number; bottom: number; /** The driller's own words, or null where nothing was written down. */ words: string | null; ground: Ground; second: Ground | null; color: Rgb; secondColor: Rgb; hard: number; /** Plain rock with no material drawn on it, because the record names none. */ bare?: boolean; /** Coal, salt or gypsum when a record says so in another way than the driller's words. */ rare?: Special; /** The record says where this starts and not where it ends. */ open?: boolean; /** What a name means, in plain words. */ plain?: string; /** Nothing is here: miners took the rock away. */ hollow?: boolean }>;
export type DrillLog = Readonly<{ id: string; lon: number; lat: number; year: number | null; gps: boolean; link: string; depth: number; layers: readonly Layer[]; written: number }>;

/** How hard the drill finds it, 1 for loose ground to 3 for hard rock. This sets only the pace of the drawing. */
export function hardness(words: string, grounds: readonly Ground[]) {
  const text = words.toLowerCase();
  if (/\b(hard|dense|flint|cherty|chert)\b/.test(text)) return 3; if (/\b(soft|loose)\b/.test(text)) return 1;
  const first = grounds[0]; return first === "limestone" || first === "sandstone" ? 2.6 : first === "shale" || /\brock\b/.test(text) ? 2 : first === "gypsum" || first === "coal" ? 1.8 : first === "gravel" ? 1.5 : 1.15;
}
const EMPTY = { ground: "unclear", second: null, color: [0, 0, 0], secondColor: [0, 0, 0], hard: 1 } as const;
export const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** One well record as a column from the ground down. Gaps stay gaps, and where two layers overlap the upper one keeps its feet. */
export function readLog(record: Borehole): DrillLog | null {
  const sorted = [...record.intervals].sort((a, b) => a.top - b.top || a.bottom - b.bottom), layers: Layer[] = []; let end = 0;
  for (const { top, bottom, description } of sorted) {
    const words = description.trim().replace(/\s+/g, " "); if (bottom <= end || !words) continue;
    if (top > end + 0.01) layers.push({ ...EMPTY, top: end, bottom: top, words: null });
    const named = namedGrounds(words), ground = named[0] ?? "unclear", second = named[1] ?? null;
    layers.push({ top: Math.max(top, end), bottom, words, ground, second, color: groundColor(ground, words), secondColor: second ? blend(groundColor(second, words), rgb(GROUND_COLORS[second]), 0.5) : [0, 0, 0], hard: hardness(words, named) }); end = bottom;
  }
  if (!layers.length) return null;
  return { id: record.id, lon: record.coordinates[0], lat: record.coordinates[1], year: recordYear(record), gps: record.locationMethod === "GPS", link: record.sourceUrl, depth: end, layers, written: layers.filter(layer => layer.words !== null).length };
}

export type Found = Readonly<{ log: DrillLog; miles: number }>;
/** The closest log to a spot. `deeper` asks for one that goes at least that far down. Ties go to the deeper log, then by record number, so a spot always gives the same answer. */
export function nearestLog(records: readonly Borehole[], [lon, lat]: Position, deeper = 0): Found | null {
  const near = records.flatMap(record => {
    if (record.kind !== "well" || !record.intervals.length) return [];
    const depth = Math.max(...record.intervals.map(item => item.bottom)); return depth < deeper ? [] : [{ record, depth, meters: distanceMeters([lon, lat], record.coordinates) }];
  }).sort((a, b) => Math.round(a.meters) - Math.round(b.meters) || b.depth - a.depth || a.record.id.localeCompare(b.record.id, "en"));
  for (const { record } of near) { const log = readLog(record); if (log) return { log, miles: milesBetween(lon, lat, log.lon, log.lat) }; }
  return null;
}

// ---- The run ----
export type Run = Readonly<{ seconds: number; stops: readonly (readonly [seconds: number, feet: number])[] }>;
/** Soft ground goes fast and hard ground slowly, and even a one-foot layer is on screen long enough to see. The feet are always right; only the pace is ours. */
export function planRun({ layers, depth }: Pick<DrillLog, "layers" | "depth">): Run {
  const raw = layers.map(layer => 0.35 + ((layer.bottom - layer.top) / depth) * 7 * (layer.words === null || layer.hollow ? 0.4 : 0.5 + layer.hard * 0.45)), sum = raw.reduce((a, b) => a + b, 0);
  const seconds = Math.max(2.4, Math.min(13, sum)), stops: [number, number][] = [[0, 0]]; let at = 0;
  layers.forEach((layer, i) => { at += (raw[i] / sum) * seconds; stops.push([at, layer.bottom]); });
  return { seconds, stops };
}
export function feetAfter({ stops }: Run, seconds: number) {
  if (seconds <= 0) return 0;
  for (let i = 1; i < stops.length; i++) if (seconds <= stops[i][0]) { const [a, from] = stops[i - 1], [b, to] = stops[i]; return from + ((to - from) * (seconds - a)) / (b - a || 1); }
  return stops[stops.length - 1][1];
}
/** The reverse: how long the drill had run when it reached this depth. */
export function secondsTo({ stops }: Run, feet: number) {
  for (let i = 1; i < stops.length; i++) if (feet <= stops[i][1]) { const [a, from] = stops[i - 1], [b, to] = stops[i]; return a + ((b - a) * (feet - from)) / (to - from || 1); }
  return stops[stops.length - 1][0];
}
export const layerAt = (layers: readonly Layer[], feet: number) => { const at = layers.findIndex(layer => feet < layer.bottom); return at < 0 ? layers.length - 1 : at; };

// ---- The words ----
export const plainFeet = (feet: number) => `${(feet >= 20 ? Math.round(feet) : Math.round(feet * 10) / 10).toLocaleString("en-US")} ${feet === 1 ? "foot" : "feet"}`;
export const away = (miles: number) => miles < 0.1 ? "less than a tenth of a mile" : miles < 10 ? `${miles.toFixed(1)} miles` : `${Math.round(miles)} miles`;
/** How much of the column each kind of ground is, by the first material the driller named, largest first. */
export function shares({ layers, depth }: Pick<DrillLog, "layers" | "depth">) {
  const sum = new Map<Ground, number>(); for (const layer of layers) if (layer.words !== null) sum.set(layer.ground, (sum.get(layer.ground) ?? 0) + layer.bottom - layer.top);
  return [...sum].map(([ground, feet]) => ({ ground, feet, share: feet / depth })).sort((a, b) => b.feet - a.feet);
}
const most = (share: number) => share > 0.999 ? "All of it" : share > 0.85 ? "Nearly all of it" : share > 0.57 ? "Most of it" : share > 0.43 ? "About half of it" : share > 0.28 ? "About a third of it" : null;
/** The one written rule for what a finding says first: coal, then salt, then gypsum, however thin. A layer counts when the
 * driller's words name it without a doubt, first or second, or say plainly that the layer is salt ("salt shale" is shale). Water comes from the record's own water
 * level, and a mine from its own file, never from these words. */
export const SPECIAL = ["coal", "salt", "gypsum"] as const;
export type Special = typeof SPECIAL[number];
const SALT = /^((layer of )?(white|clayey|rock) |layer of )?(salt|halite)( rock)?\s*(,|$)/;
export function specialOf(layer: Pick<Layer, "words" | "ground" | "second" | "rare" | "hollow">): Special | null {
  if (layer.rare) return layer.rare; if (layer.words === null || layer.hollow) return null; const named = (kind: Ground) => layer.ground === kind || layer.second === kind, text = layer.words.toLowerCase();
  if (named("coal")) return "coal"; if (SALT.test(text) && !/\?/.test(text)) return "salt"; return named("gypsum") ? "gypsum" : null;
}
/** Every special layer in the hole, the rule's first kind first, then from the top down. */
export const specials = ({ layers }: Pick<DrillLog, "layers">) => layers.flatMap((layer, index) => { const kind = specialOf(layer); return kind ? [{ kind, index, top: layer.top, bottom: layer.bottom }] : []; }).sort((a, b) => SPECIAL.indexOf(a.kind) - SPECIAL.indexOf(b.kind) || a.top - b.top);
const COUNTS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
/** "The driller cut through coal twice, first at 47 feet." */
export function specialWords(log: DrillLog): string | null {
  const all = specials(log); if (!all.length) return null; const { kind, top } = all[0], times = all.filter(item => item.kind === kind).length;
  return top < 1 ? `The driller hit ${kind} right at the top.` : times === 1 ? `The driller hit ${kind} ${plainFeet(top)} down.` : `The driller hit ${kind} ${times === 2 ? "twice" : `${COUNTS[times] ?? times} times`}, first at ${plainFeet(top)}.`;
}

/** What the driller found, the special thing first: coal, salt or gypsum, then where the water stood, then the rest. */
export function finding(log: DrillLog, water: number | null = null): string {
  const kinds = shares(log).filter(item => item.ground !== "unclear"), first = log.layers.find(layer => layer.words !== null && ROCK.includes(layer.ground)), top = kinds[0];
  const start = log.written === 1 ? `The driller stopped at ${plainFeet(log.depth)} and wrote down one layer.` : `The driller went down ${plainFeet(log.depth)} and wrote down ${log.written} layers.`;
  const stood = water === null ? "" : `Water stood ${plainFeet(water)} down. `;
  if (log.written === 1) return `${stood}${start}`;
  const amount = top && most(top.share), body = !top ? "None of them names a single plain material." : amount ? `${amount} was ${GROUND_NAMES[top.ground]}${log.layers.some(layer => layer.ground === top.ground && layer.second) ? ", some of it mixed" : ""}.` : `The most common was ${GROUND_NAMES[top.ground]}.`;
  const rock = first ? first.top > 0 ? ` The first rock was ${GROUND_NAMES[first.ground]}, ${plainFeet(first.top)} down.` : "" : " No rock was named before the hole stopped.";
  const special = specialWords(log); return special ? `${special} ${stood}${start}` : stood ? `${stood}${start} ${body}` : `${start} ${body}${rock}`;
}
export const sureness = (log: DrillLog, miles: number, moved: boolean) => `This is what one driller saw and wrote down${log.year ? ` in ${log.year}` : ""}, not a lab test. The hole is ${away(miles)} from ${moved ? "the hole you drilled before it" : "where you touched"}, ${log.gps ? "placed by GPS" : "and its place was worked out from the land survey, so it is approximate"}.`;

/** What the guess and the log share. No score: only the names. */
export function compare(guess: readonly Guess[], log: DrillLog) {
  const drawn = [...new Set(guess)], found = [...new Set(log.layers.flatMap(layer => layer.words === null ? [] : [layer.ground, ...(layer.second ? [layer.second] : [])]))].filter(ground => ground !== "unclear");
  return { both: drawn.filter(item => found.includes(item)), guess: drawn.filter(item => !found.includes(item)), log: found.filter(item => !(drawn as Ground[]).includes(item)) };
}
export const list = (names: readonly string[]) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
/** Half the logs stop by this many feet, and nine in ten by the second number. Checked against every log by the tests. */
export const USUAL_DEPTHS = { half: 65, ninetieth: 202, logs: 245_750 } as const;
