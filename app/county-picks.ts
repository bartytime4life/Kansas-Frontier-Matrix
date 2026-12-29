// The six facts on a county's first screen, one from each topic, chosen by one rule for all 105 counties.
//
// The rule: in each topic every county is put in order for each record below. The county shows the record where its
// place is farthest from the middle of that order, at either end. When two are equally far, the one listed first is
// used. A record needs a figure for at least MIN_RANKED counties
// in the year compared (MIN_WELLS for the wells). The record in the county's large
// sentence is not told again, and no two facts tell the same one.
//
// Never a candidate: poverty, income, insurance, crime, deaths, storm damage, drought or disasters.
import { figures } from "./arrive/figures";
import { COUNTY_PAGES } from "./county-pages";
import { AGE_FIRST, AGE_LAST, countyAge } from "./kansas-county-age";
import { climateYears, countyClimate } from "./kansas-county-climate";
import { boundarySummary, countyHistory, populationSeries } from "./county-history";

export const MIN_RANKED = 40;
/** Winter well levels are measured in fewer counties. */
export const MIN_WELLS = 20;
/** The earthquake catalog starts here. Its line starts at the first year with an earthquake in Kansas. */
const QUAKES_SINCE = 1973;
export type PickTopic = "weather" | "water" | "farms" | "people" | "ground" | "history";
type Line = readonly (number | null)[];
/** One county's own words for a record. `value` is what the counties are ordered by. */
type Told = Readonly<{ value: number; show: string; unit: string; change: string; line: Line }>;
type Candidate = Readonly<{ id: string; topic: PickTopic; label: string; section: string; /** The headline's name for the same record. */ same?: readonly string[]; /** Only a high place is worth telling. */ high?: boolean; tell: (fips: string) => Told | null }>;
export type Pick = Readonly<{ id: string; topic: PickTopic; label: string; section: string; show: string; unit: string; change: string; /** "2nd highest of 105", only near an end. */ place: string | null; line: Line; years: readonly [number, number] }>;

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }), one = (value: number) => value.toFixed(1);
const mean = (row: Line) => { const known = row.filter((value): value is number => value !== null); return known.reduce((sum, value) => sum + value, 0) / known.length; };
const big = (value: number) => value >= 1e6 ? `${(value / 1e6).toFixed(1)} million` : whole.format(value);
const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

/** "Up 12% since 1998", or how many times larger where a percentage would be hard to picture. */
export function since(now: number, then: number, when: string): string {
  if (then <= 0) return now > 0 ? `None in ${when}` : `The same as ${when}`;
  const { times, percent } = change(now, then);
  return times ? `${times} times its ${when} figure` : Math.abs(percent) < 2 ? `About the same as in ${when}` : `${percent > 0 ? "Up" : "Down"} ${Math.abs(percent)}% since ${when}`;
}
/** Against an average of several years: "3.3 times the 1926–1935 average", "18% below the 1926–1935 average". */
export function against(now: number, then: number, when: string): string {
  if (then <= 0) return `None in ${when}`;
  const { times, percent } = change(now, then);
  return times ? `${times} times the ${when} average` : Math.abs(percent) < 2 ? `Close to the ${when} average` : `${Math.abs(percent)}% ${percent > 0 ? "above" : "below"} the ${when} average`;
}
const change = (now: number, then: number) => ({ times: now / then >= 2 ? now / then < 10 ? one(now / then).replace(/\.0$/, "") : whole.format(now / then) : null, percent: Math.round((now / then - 1) * 100) });
const most = (row: Line, years: readonly number[]) => { let at = 0; row.forEach((value, i) => { if ((value ?? -1) > (row[at] ?? -1)) at = i; }); return { year: years[at], value: row[at]! }; };

function candidates(): { list: Candidate[]; years: Record<string, readonly [number, number]> } {
  const { tables } = figures(), climate = climateYears(), recent = `${climate.at(-30)}–${climate.at(-1)}`, early = `${climate[0]}–${climate[29]}`;
  const years: Record<string, readonly [number, number]> = { warmth: [climate[0], climate.at(-1)!], rain: [climate[0], climate.at(-1)!], older: [AGE_FIRST, AGE_LAST] };
  for (const id of ["levels", "flow", "wheat", "corn", "soybeans", "cattle", "people", "jobs", "homes", "quakes", "logs"]) years[id] = [tables[id].years[0], tables[id].years.at(-1)!];
  /** The newest year in which enough counties have a figure. */
  const newest = (id: string) => tables[id].years.findLastIndex((_, i) => Object.values(tables[id].by).filter(row => row[i] !== null).length >= (id === "levels" ? MIN_WELLS : MIN_RANKED));
  /** The first year this county has a figure, and that figure. */
  const start = (id: string, row: Line) => { const at = row.findIndex(value => value !== null); return { year: tables[id].years[at], value: row[at]! }; };
  const yearly = (id: string, unit: string, tell?: (now: number, row: Line, year: number) => string) => { const at = newest(id); return (fips: string): Told | null => {
    const row = tables[id].by[fips], now = row[at]; if (now === null) return null;
    const year = tables[id].years[at], first = start(id, row); if (first.year === year) return null;
    return { value: now, show: big(now), unit: `${unit}, ${year}`, change: tell ? tell(now, row, year) : since(now, first.value, String(first.year)), line: row };
  }; };
  /** A harvest swings from year to year, so it is set against the average of the county's first ten. */
  const harvest = (id: string, unit: string) => yearly(id, unit, (now, row) => { const known = row.flatMap((value, i) => value === null ? [] : [[tables[id].years[i], value] as const]).slice(0, 10); return against(now, known.reduce((sum, [, value]) => sum + value, 0) / known.length, `${known[0][0]}–${known.at(-1)![0]}`); });
  /** Records counted one by one: how many in all, and the fullest year. */
  const counted = (id: string, unit: string, start = tables[id].years[0]) => (fips: string): Told | null => { const row = tables[id].by[fips], all = row.reduce<number>((sum, value) => sum + (value ?? 0), 0), top = most(row, tables[id].years); return all < 1 ? null : { value: all, show: whole.format(all), unit: `${unit} since ${start}`, change: top.value === 1 ? "Never more than one in a year" : `The most in one year: ${whole.format(top.value)}, in ${top.year}`, line: row }; };
  const list: Candidate[] = [
    { id: "rain", topic: "weather", label: "Rain and snow", section: "county-climate", same: ["rain"], tell: fips => { const row = countyClimate(fips)!.precip, now = mean(row.slice(-30)), then = mean(row.slice(0, 30)), more = now - then; return { value: now, show: one(now), unit: `inches a year, ${recent}`, change: Math.abs(more) < 0.05 ? `The same as in ${early}` : `${one(Math.abs(more))} ${more > 0 ? "more" : "fewer"} than in ${early}`, line: row }; } },
    { id: "warmth", topic: "weather", label: "Warmth", section: "county-climate", same: ["warmth", "july", "january", "swing"], tell: fips => { const row = countyClimate(fips)!.temp, now = mean(row.slice(-30)), more = now - mean(row.slice(0, 30)); return { value: now, show: `${one(now)}°F`, unit: `on average, ${recent}`, change: Math.abs(more) < 0.05 ? `The same as in ${early}` : `${one(Math.abs(more))}° ${more > 0 ? "warmer" : "cooler"} than in ${early}`, line: row }; } },
    { id: "levels", topic: "water", label: "Water in the wells", section: "county-groundwater", same: [], tell: fips => { const at = newest("levels"), row = tables.levels.by[fips], now = row[at]; if (now === null) return null; const year = tables.levels.years[at], feet = Math.round(Math.abs(now)); return { value: now, show: feet < 1 ? "Level" : `${whole.format(feet)} feet`, unit: feet < 1 ? `with the 1960s, winter ${year}` : `${now < 0 ? "lower" : "higher"} than the 1960s, winter ${year}`, change: tenYears(tables.levels.years, row, at), line: row }; } },
    { id: "flow", topic: "water", label: "River flow", section: "county-rivers", same: [], tell: fips => { const row = tables.flow.by[fips], last = row.slice(-10); if (last.filter(value => value !== null).length < 8) return null; const now = mean(last), top = most(row, tables.flow.years); return { value: now, show: `${whole.format(now)}%`, unit: `of the usual flow, ${tables.flow.years.at(-10)}–${tables.flow.years.at(-1)}`, change: `The fullest year on record was ${top.year}`, line: row }; } },
    { id: "wheat", topic: "farms", label: "Wheat", section: "county-crops", same: ["wheat", "wheat-acre"], tell: harvest("wheat", "bushels") },
    { id: "cattle", topic: "farms", label: "Cattle", section: "county-cattle", same: ["cattle", "beef", "herd"], tell: yearly("cattle", "head") },
    { id: "corn", topic: "farms", label: "Corn", section: "county-crops", same: ["corn", "corn-acre"], tell: harvest("corn", "bushels") },
    { id: "soybeans", topic: "farms", label: "Soybeans", section: "county-crops", same: ["soybeans", "soybeans-acre"], tell: harvest("soybeans", "bushels") },
    { id: "people", topic: "people", label: "People", section: "county-population", same: ["people", "room", "growth", "first", "in1890"], tell: yearly("people", "people", (now, row) => since(now, row[tables.people.years.indexOf(1980)]!, "1980")) },
    { id: "older", topic: "people", label: "Ages", section: "county-age", same: ["age"], tell: fips => { const row = countyAge(fips)?.older; if (!row) return null; const now = row.at(-1)!, then = row[0]; return { value: now, show: `${one(now)}%`, unit: `are 65 or older, ${AGE_LAST}`, change: Math.abs(now - then) < 0.05 ? `The same as in ${AGE_FIRST}` : `${now > then ? "Up" : "Down"} from ${one(then)}% in ${AGE_FIRST}`, line: row }; } },
    { id: "jobs", topic: "people", label: "Jobs", section: "county-jobs", same: ["factories", "drilling", "hauling", "care", "shops", "tables"], tell: yearly("jobs", "paid jobs") },
    { id: "homes", topic: "people", label: "New homes", section: "county-housing", same: ["homes"], tell: yearly("homes", "homes approved", (_, row) => { const top = most(row, tables.homes.years); return `The most in one year: ${whole.format(top.value)}, in ${top.year}`; }) },
    { id: "quakes", topic: "ground", label: "Earthquakes", section: "county-earthquakes", same: [], high: true, tell: counted("quakes", "located", QUAKES_SINCE) },
    { id: "logs", topic: "ground", label: "Water wells", section: "county-wells", same: [], tell: counted("logs", "recorded") },
    { id: "borders", topic: "history", label: "Borders", section: "county-history", same: ["size", "borders"], tell: fips => { const own = countyHistory(fips); if (!own) return null; const { moves } = boundarySummary(own), first = Number(own.created.slice(0, 4)), last = Number(own.versions.at(-1)!.end.slice(0, 4)), line = Array.from({ length: last - first + 1 }, (_, i) => own.versions.find(version => version.start <= `${first + i}-12-31` && version.end >= `${first + i}-12-31`)?.areaSqMi ?? null), then = own.versions[0].areaSqMi, now = own.versions.at(-1)!.areaSqMi;
      return { value: moves, show: moves ? `Moved ${moves === 1 ? "once" : moves === 2 ? "twice" : `${moves} times`}` : "Never moved", unit: `since ${first}`, change: moves && Math.round(then) !== Math.round(now) ? `${whole.format(then)} square miles then, ${whole.format(now)} now` : `${whole.format(now)} square miles`, line }; } },
    { id: "peak", topic: "history", label: "Census peak", section: "county-history", same: ["people", "growth", "first", "in1890"], tell: fips => { const own = countyHistory(fips); if (!own) return null; const { peak, counted: known } = populationSeries(own), last = known.at(-1)!, less = Math.round((1 - last[1] / peak[1]) * 100); return { value: last[1] / peak[1], show: whole.format(peak[1]), unit: `people in ${peak[0]}, its largest census`, change: peak[0] === last[0] ? `It counted ${whole.format(known[0][1])} in ${known[0][0]}` : `${whole.format(last[1])} in ${last[0]}, ${less < 1 ? "nearly as many" : `${less}% fewer`}`, line: known.map(([, value]) => value) }; } },
  ];
  return { list, years };
}
/** How the water level moved in the ten winters before this one, in words. */
function tenYears(years: readonly number[], row: Line, at: number): string {
  const from = years.findLastIndex((year, i) => year <= years[at] - 10 && row[i] !== null); if (from < 0) return "Too few winters measured to say more";
  const more = row[at]! - row[from]!, feet = Math.round(Math.abs(more)); return feet < 1 ? `Steady since ${years[from]}` : `${whole.format(feet)} ${feet === 1 ? "foot" : "feet"} ${more < 0 ? "lower" : "higher"} than in ${years[from]}`;
}

type Ranked = Readonly<{ candidate: Candidate; told: Told; /** 0 in the middle of the order, 1 at either end. */ far: number; place: string | null }>;
let held: { ranked: Record<string, Ranked[]>; years: Record<string, readonly [number, number]> } | null = null;
/** Every record of every county with its place, worked out once. */
function ranked() {
  if (held) return held;
  const { list, years } = candidates(), out: Record<string, Ranked[]> = Object.fromEntries(COUNTY_PAGES.map(({ fips }) => [fips, []]));
  for (const candidate of list) {
    const told = COUNTY_PAGES.flatMap(({ fips }) => { const own = candidate.tell(fips); return own ? [{ fips, own }] : []; }), of = told.length;
    if (of < (candidate.id === "levels" ? MIN_WELLS : MIN_RANKED)) continue;
    for (const { fips, own } of told) {
      const above = told.filter(other => other.own.value > own.value).length, below = told.filter(other => other.own.value < own.value).length, shared = of - above - below;
      // Counties that share a figure share the middle of the places they take up.
      const at = (above + (shared - 1) / 2) / (of - 1), far = candidate.high ? Math.max(0, 1 - 2 * at) : Math.abs(1 - 2 * at);
      out[fips].push({ candidate, told: own, far, place: placeWords(candidate.id, above, below, shared, of) });
    }
  }
  return held = { ranked: out, years };
}
const ENDS: Record<string, readonly [high: string, low: string]> = { warmth: ["warmest", "coolest"], rain: ["wettest", "driest"], borders: ["most often", "least often"], levels: ["highest", "lowest"] };
/** A place is told only near an end, where few counties come before, and never where several share it. */
function placeWords(id: string, above: number, below: number, shared: number, of: number): string | null {
  if (id === "borders" || id === "peak" || shared > 1) return null;
  const [high, low] = ENDS[id] ?? ["highest", "lowest"], n = Math.min(above, below) + 1; if (n > 10) return null;
  return `${n === 1 ? "The" : ordinal(n)} ${above < below ? high : low} of ${of === 105 ? "105 counties" : `the ${of} compared`}`;
}

const TOPIC_ORDER: readonly PickTopic[] = ["weather", "water", "farms", "people", "ground", "history"];
/** A topic without a record for this county is left out. Below this many facts, the farthest record not used yet joins them. */
const FEWEST = 5;
/** The facts for one county, in the order of the topics. `headline` is the record its large sentence already tells. */
export function countyPicks(fips: string, headline: string | null = null): Pick[] {
  const all = ranked(), used: Ranked[] = [], has = (id: string) => used.some(item => item.candidate.id === id);
  // The people line and the census peak are the same count told twice, so only one of them is shown.
  const open = (topic: PickTopic | null) => (all.ranked[fips] ?? []).filter(({ candidate: { id, topic: own, same } }) => (!topic || own === topic) && !has(id) && !(headline && same?.includes(headline)) && !(id === "peak" && has("people")) && !(id === "people" && has("peak")));
  const farthest = (list: Ranked[]) => list.reduce<Ranked | null>((top, item) => !top || item.far > top.far + 1e-9 ? item : top, null);
  for (const topic of TOPIC_ORDER) { const best = farthest(open(topic)); if (best) used.push(best); }
  while (used.length < FEWEST) { const next = farthest(open(null)); if (!next) break; used.push(next); }
  return used.sort((a, b) => TOPIC_ORDER.indexOf(a.candidate.topic) - TOPIC_ORDER.indexOf(b.candidate.topic)).map(({ candidate: { id, topic, label, section }, told, place }) => {
    const history = id === "borders" ? countyHistory(fips)! : null;
    return { id, topic, label, section, show: told.show, unit: told.unit, change: told.change, place, line: told.line, years: history ? [Number(history.created.slice(0, 4)), Number(history.versions.at(-1)!.end.slice(0, 4))] : id === "peak" ? [populationSeries(countyHistory(fips)!).counted[0][0], 2020] : all.years[id] };
  });
}
