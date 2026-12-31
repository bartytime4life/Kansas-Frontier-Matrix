import data from "./where-born.json" with { type: "json" };
import { COUNTED, LEADERS, OTHER_LEADER, share as share1875, WHERE_FROM } from "./where-from-model.ts";

export type Born = { name: string; path: string; at: [number, number]; fips: string | null; counted: number; born: Record<string, number> };
export type WhereBorn = { places: { code: string; name: string }[]; total: Record<string, number>; people: number; counties: Born[] };

export const WHERE_BORN = data as unknown as WhereBorn;
export const BORN_DOWNLOAD = "/data/kansas-where-born-1880/v1/where_born_1880.csv";
/** Below this many people a county has no leading birthplace on the map. */
export const FEWEST = 200;
export const SETTLED = WHERE_BORN.counties.filter(county => county.counted >= FEWEST);
export const BORN_LEADERS = [LEADERS[0], { code: "OH", label: "Ohio", color: "#c65fb4" }, LEADERS[2], LEADERS[1], { ...OTHER_LEADER, code: "" }] as const;
/** Two letters on the map, so that colour is not the only sign. */
export const SHORT: Record<string, string> = { GER: "GER", RUS: "RUS", SWN: "SWE", SEU: "EUR" };

export const bornShare = (county: Born, code: string) => 100 * (county.born[code] ?? 0) / county.counted;
export const bornName = (code: string) => WHERE_BORN.places.find(item => item.code === code)!.name;
/** Listed birthplaces outside Kansas, largest first. */
export const birthplaces = (county: Born) => Object.entries(county.born).filter(([code]) => code !== "K").map(([code, people]) => ({ code, people })).sort((a, b) => b.people - a.people);
export const bornLeader = (county: Born) => birthplaces(county)[0]?.code ?? "";
export const bornLeaderColor = (code: string) => BORN_LEADERS.find(item => item.code === code)?.color ?? OTHER_LEADER.color;
export const elsewhere = (county: Born) => county.counted - Object.values(county.born).reduce((sum, people) => sum + people, 0);
/** The share of the same county that came from the same place in 1875, or null when the two censuses cannot be set side by side. */
export const cameFrom = (county: Born, code: string) => {
  const before = COUNTED.find(item => item.name === county.name);
  return before && WHERE_FROM.origins.some(item => item.code === code) ? share1875(before, code) : null;
};
