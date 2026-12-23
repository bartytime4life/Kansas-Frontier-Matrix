import data from "./where-from.json" with { type: "json" };

export type Counted = { name: string; path: string; counted: number; fips: string; from: Record<string, number>; beside: number; table: number | null; page: string };
export type WhereFrom = { origins: { code: string; name: string }[]; total: Record<string, number>; counties: (Counted | { name: string; path: string; counted: null })[] };

export const WHERE_FROM = data as unknown as WhereFrom;
export const DOWNLOAD = "/data/kansas-where-from-1875/v1/where_from_1875.csv";
/** Counts that are not a place someone moved from. */
export const NOT_PLACES = new Set(["K", "N"]);
export const isCounted = (county: WhereFrom["counties"][number]): county is Counted => county.counted !== null;
export const COUNTED = WHERE_FROM.counties.filter(isCounted);
export const PEOPLE = COUNTED.reduce((sum, county) => sum + county.counted, 0);
export const MOVED = PEOPLE - WHERE_FROM.total.K - WHERE_FROM.total.N;

export const LEADERS = [
  { code: "IL", label: "Illinois", color: "#338ced" }, { code: "MO", label: "Missouri", color: "#e76624" }, { code: "IA", label: "Iowa", color: "#00a888" },
] as const;
export const OTHER_LEADER = { label: "Somewhere else", color: "#c3ccd6" };

export const RAMP = ["#123f78", "#1b5fb4", "#257de0", "#519ced", "#84b9f3", "#c4dffb"], NO_TABLE = "#1c2733", NONE = "#2b3947";
export const EDGES = [1, 5, 10, 20, 30], CLASS_LABELS = ["Under 1%", "1–5%", "5–10%", "10–20%", "20–30%", "30% or more"];

export const share = (county: Counted, code: string) => 100 * (county.from[code] ?? 0) / county.counted;
export const shadeClass = (value: number) => value === 0 ? null : EDGES.filter(edge => value >= edge).length;
export const originName = (code: string) => WHERE_FROM.origins.find(item => item.code === code)!.name;
/** Places people came from, largest first. Leaves out people born in Kansas and people with no answer. */
export const sources = (county: Counted) => Object.entries(county.from).filter(([code]) => !NOT_PLACES.has(code)).map(([code, people]) => ({ code, people })).sort((a, b) => b.people - a.people);
export const leader = (county: Counted) => sources(county)[0].code;
export const leaderColor = (code: string) => LEADERS.find(item => item.code === code)?.color ?? OTHER_LEADER.color;
/** How far the table is from the book's own count, or 0 when it equals either figure the book prints. */
export const gap = (county: Counted) => county.counted === county.beside || county.counted === county.table ? 0 : county.counted - county.beside;
