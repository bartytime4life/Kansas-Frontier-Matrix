import data from "./treaty-lands.json" with { type: "json" };

export type TreatyDate = { date: string; royce: string[]; kappler: string[] };
export type TreatyArea = { number: string; nations: string[]; today: string[]; dates: TreatyDate[]; documents: string[]; reachesBeyond: string[]; size: number; path: string };
export type TreatyLands = { capturedAt: string; held: number; width: number; height: number; areas: TreatyArea[]; sourceHashes: { records: string[]; shapes: string[] } };
export type AreaState = "ahead" | "now" | "between" | "past";

export const TREATY_LANDS = data as TreatyLands;

export const treatyDates = (areas: TreatyArea[]) => [...new Set(areas.flatMap(area => area.dates.map(item => item.date)))].sort();

/** Where an area stands on a date, from its recorded dates alone. It says nothing about who held the land. */
export function areaState(area: TreatyArea, date: string): AreaState {
  if (area.dates.some(item => item.date === date)) return "now";
  if (area.dates[0].date > date) return "ahead";
  return area.dates.at(-1)!.date > date ? "between" : "past";
}

export const longDate = (date: string) => new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

/** With no date in the address, the lab opens here: the Shawnee treaty its own words explain, in the year with the most dates. */
export const STANDOUT_DATE = "1854-05-10";
