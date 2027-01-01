// The yearly figures the model shows, read on the server from the site's released tables. The page carries only the one
// an address asks for; the rest come one at a time from /api/kansas-figures when a visitor chooses them.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { COUNTY_PAGES } from "../county-pages";
import { kansasThroughTime } from "../kansas-through-time";
import { countyCrops, cropValue, CROPS_LAST, KANSAS_CROPS_SOURCE, type CropId } from "../kansas-county-crops";
import { climateSummary, countyClimate } from "../kansas-county-climate";
import { countyPopulation, POPULATION_FIRST, POPULATION_LAST } from "../kansas-county-population";
import { countyCattle, CATTLE_FIRST, CATTLE_LAST } from "../kansas-county-cattle";
import { countyGroundwater, GROUNDWATER_FIRST, GROUNDWATER_LAST } from "../kansas-groundwater";
import { countyHousing, HOUSING_FIRST, HOUSING_LAST, KANSAS_HOUSING } from "../kansas-county-housing";
import { countyJobs, JOBS_FIRST, JOBS_LAST } from "../kansas-county-jobs";
import { KANSAS_MAP } from "../kansas-county-map";
import { countyWater, readableStation } from "../kansas-watersheds";
import { KANSAS_STORIES } from "../kansas-stories";
import type { Era, Story } from "./answers";
import type { Table } from "./topics";
import holes from "./deep-wells.generated.json";
import wells from "./well-records.generated.json";
import twisters from "./tornado-paths.generated.json";
import type { Track } from "./tornadoes";

const run = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, i) => first + i);
const each = (make: (fips: string) => (number | null)[]) => Object.fromEntries(COUNTY_PAGES.map(({ fips }) => [fips, make(fips)]));
function statewide(name: string) {
  const rows = readFileSync(`${process.cwd()}/public/data/kansas-statewide-crops/v1/kansas_crops_since_1866.csv`, "utf8").trim().split("\n").slice(1).map(row => row.split(","));
  return new Map(rows.filter(row => row[1] === name && row[5]).map(row => [Number(row[0]), Number(row[5])]));
}
function build(): Record<string, Table> {
  const time = kansasThroughTime(), crop = (id: CropId, name: string) => {
    const by = each(fips => run(KANSAS_CROPS_SOURCE.firsts[id], CROPS_LAST).map(year => cropValue(countyCrops(fips)?.crops[id], id, "production", year))), all = run(KANSAS_CROPS_SOURCE.firsts[id], CROPS_LAST), state = statewide(name);
    // A year with no county published is left off the line of years.
    const keep = all.map((_, i) => Object.values(by).some(row => row[i] !== null)), only = <T,>(row: T[]) => row.filter((_, i) => keep[i]);
    return { years: only(all), by: Object.fromEntries(Object.entries(by).map(([fips, row]) => [fips, only(row)])), state: only(all.map(year => state.get(year) ?? null)) };
  };
  const census = time.censusYears.filter(year => year < POPULATION_FIRST), people = each(fips => [...census.map(year => time.people[fips][time.censusYears.indexOf(year)]), ...countyPopulation(fips)!.people]);
  const climate = run(...time.climateYears), sum = (by: Record<string, (number | null)[]>) => Object.values(by)[0].map((_, i) => Object.values(by).reduce<number>((total, row) => total + (row[i] ?? 0), 0));
  const cattle = each(fips => countyCattle(fips)?.all ?? run(CATTLE_FIRST, CATTLE_LAST).map(() => null));
  return {
    warmth: { years: climate, by: each(fips => { const own = countyClimate(fips)!, base = climateSummary(own).baseTemp; return own.temp.map(value => Math.round((value - base) * 10) / 10); }), state: null },
    rain: { years: climate, by: each(fips => countyClimate(fips)!.precip.map(value => Math.round(value * 10) / 10)), state: null },
    flow: measured(run(...time.flowYears), each(fips => time.rivers[fips] ?? run(...time.flowYears).map(() => null)), 1),
    wheat: crop("winter_wheat", "wheat"), corn: crop("corn", "corn"), soybeans: crop("soybeans", "soybeans"),
    cattle: { years: run(CATTLE_FIRST, CATTLE_LAST), by: cattle, state: null },
    people: { years: [...census, ...run(POPULATION_FIRST, POPULATION_LAST)], by: people, state: sum(people) },
    jobs: { years: run(JOBS_FIRST, JOBS_LAST), by: each(fips => countyJobs(fips)?.emp ?? run(JOBS_FIRST, JOBS_LAST).map(() => null)), state: null },
    homes: { years: run(HOUSING_FIRST, HOUSING_LAST), by: each(fips => countyHousing(fips)?.units ?? run(HOUSING_FIRST, HOUSING_LAST).map(() => null)), state: KANSAS_HOUSING.units },
    levels: levels(),
    logs: { years: run(wells.years[0], wells.years[1]), by: wells.counties, state: null },
    deep: deep(sum),
    // The state's figure is every tornado recorded, each once. A county's is every one that touched it, so a long path counts in each county it crossed.
    tornadoes: { years: run(twisters.years[0], twisters.years[1]), by: twisters.counties, state: run(twisters.years[0], twisters.years[1]).map(year => (twisters.paths as unknown as Record<string, Track[]>)[year].length), paths: twisters.paths as unknown as Record<string, Track[]> },
    quakes: fromFirst({ years: run(...time.quakeYears), by: time.quakes, state: sum(time.quakes) }),
  };
}
/** Holes drilled for oil and gas, added up year by year, with what else the state has on its maps in each county. */
function deep(sum: (by: Record<string, number[]>) => number[]): Table {
  const own: Record<string, { holes: number[]; undated: number; dug: number; coal: number }> = holes.counties, many = (n: number, one: string, more: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;
  const by = Object.fromEntries(Object.entries(own).map(([fips, row]) => { let total = 0; return [fips, row.holes.map(value => total += value)]; }));
  return { years: run(holes.years[0], holes.years[1]), by, state: sum(by), notes: Object.fromEntries(Object.entries(own).map(([fips, { undated, dug, coal }]) => [fips, [
    undated ? `${many(undated, "more has", "more have")} no date.` : "", coal ? `Maps copied in ${holes.source.copied.slice(0, 4)} show about ${many(coal, "old coal mine", "old coal mines")} and ${many(dug, "pit", "pits")}. Old mines are dangerous. Stay out.` : dug ? `Maps copied in ${holes.source.copied.slice(0, 4)} show about ${many(dug, "pit or quarry", "pits and quarries")}.` : "",
  ].filter(Boolean).join(" ")])) };
}
/** Winters with too few counties measured to draw a map of the state are left off the line of years. */
const ENOUGH = 20;
const levels = () => { const all = run(GROUNDWATER_FIRST, GROUNDWATER_LAST); return measured(all, each(fips => countyGroundwater(fips)?.change ?? all.map(() => null)), ENOUGH); };
/** The line of years starts at the first one with anything recorded. */
const fromFirst = ({ years, by, state }: Table): Table => { const from = state!.findIndex(value => value! > 0); return { years: years.slice(from), by: Object.fromEntries(Object.entries(by).map(([fips, row]) => [fips, row.slice(from)])), state: state!.slice(from) }; };
/** Only the years in which at least so many counties have a figure. */
function measured(all: readonly number[], by: Readonly<Record<string, readonly (number | null)[]>>, enough: number): Table {
  const keep = all.map((_, i) => Object.values(by).filter(row => row[i] !== null).length >= enough), only = <T,>(row: readonly T[]) => row.filter((_, i) => keep[i]);
  return { years: only(all), by: Object.fromEntries(Object.entries(by).map(([fips, row]) => [fips, only(row)])), state: null };
}
/** The county lines the law set, from the first to today's. */
export const borders = (): Era[] => KANSAS_MAP.eras.filter(era => era.kind === "county").map(({ name, fips, start, end, path }) => ({ name, fips, start, end, path }));
/** The stories, each at the year it happened. On /kansas-through-time a story's map may stand at a later census year; here the first year its date names is used, unless the story's own year lies inside a span of years. */
export const historyStories = (): Story[] => KANSAS_STORIES.map(({ id, when, title, place, year, counties }) => { const named = [...when.matchAll(/\b(1[89]|20)\d\d\b/g)].map(found => Number(found[0])); return { id, year: named.length > 1 && year >= named[0] && year <= named.at(-1)! ? year : named[0] ?? year, when, title, place, fips: counties }; });
/** Each county's own river gauges, with names people can read. */
export const gaugeNames = () => Object.fromEntries(COUNTY_PAGES.map(({ fips }) => [fips, (countyWater(fips)?.gauges ?? []).filter(gauge => gauge.reporting).map(gauge => [gauge.site, readableStation(gauge.name)] as const)]));
let held: { tables: Record<string, Table>; edition: string } | null = null;
/** The tables, made once, and a name for this edition of them, so a browser can keep a copy until the figures change. */
export function figures() {
  if (!held) { const tables = build(); held = { tables, edition: createHash("sha256").update(JSON.stringify([tables, borders(), gaugeNames(), historyStories()])).digest("hex").slice(0, 12) }; }
  return held;
}
