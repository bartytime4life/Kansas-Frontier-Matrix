// Answers to whole questions: "when was the last big drought", "has corn gone up in Finney County", "the biggest city".
// Search and the chat both read them through siteSearch(). Every figure comes from a table the site already shows, with its
// date and its source. A question with a word these rules don't know gets no answer here. docs/site-search.md lists them.
import { readFileSync } from "node:fs";
import { figures } from "./arrive/figures";
import { LOOKS, sourceIn } from "./arrive/topics";
import { historyDate } from "./county-history";
import { COUNTY_PAGES, number, type CountyPage } from "./county-pages";
import { words } from "./dataset-search";
import drought from "./drought-weeks.generated.json";
import { climateYears, countyClimate } from "./kansas-county-climate";
import { countyIncome, dollars, INCOME_FIRST, INCOME_LAST, KANSAS_INCOME } from "./kansas-county-income";
import { countyQuakes, KANSAS_QUAKES_SOURCE, KANSAS_QUAKES_TOTALS, magnitude, type Quake } from "./kansas-county-earthquakes";
import { countyStorms, type NotableStorm } from "./kansas-county-storms";
import { countyPlaces } from "./kansas-places";
import { KANSAS_RECORDS } from "./kansas-records";
import { cfs, flowGauge, flowYears, countyFlowGauges } from "./kansas-river-flow";
import newestQuakes from "./newest-earthquakes.generated.json";
import { TREATY_LANDS } from "./labs/treaty-lands/treaty-model";
import { KANSAS_STORIES } from "./kansas-stories";
import { readableStation } from "./kansas-watersheds";
import { CROPS_SINCE_1866, FIRST_YEAR, LAST_YEAR, type Crop } from "./labs/harvest-since-1866/crops-model";
import { amount, OIL_GAS, PRODUCTS, ranking, type Product } from "./labs/black-gold/oil-gas-model";
import { asksLeast, asksPeak, asksWhenItGrewMost, asksWhichCounty, cropHasGrown, describesCounty, sinceYear } from "./site-question";
import type { SearchAnswer, SearchLink } from "./site-search";

/** What readSearch() made of the words: the place, the subject, the year, and the words that are none of these. */
export type AskedAbout = Readonly<{ place: Readonly<{ kind: "town" | "county"; name: string; county: CountyPage }> | null; places: number; subject: string | null; year: number | null; left: readonly string[] }>;

/** Words that ask for the most, the newest or a change. Any other leftover word means the question is about something else. */
const ASKS = new Set("big biggest large larger largest small smallest strong strongest deadliest deadly worst bad longest severe severest oldest newest hottest warmest coldest coolest driest wettest record recent recently previous peak highest lowest best top changed changing gone going risen rising rise fallen falling fall dropped dropping drop shrinking shrunk declined declining decline increased increasing increase decreased decreasing decrease better worse still current currently moment week right path paths track tracks state statehood become became becoming join joined union admitted happen happening hit hits struck strike usually average normally ever past decade decades century touched see mapped run running low dry wet high bridge longest occur occurred come came end ended start started begin began flood flooded flooding flow flows river capita produced produces producing pump pumped barrel barrels natural gas oil petroleum crude wells well drilled hole holes dust produce up down over time times along usual deep built see".split(" "));
const has = (t: string, pattern: RegExp) => pattern.test(t);
const STRONGEST = / (?:strongest|biggest|largest|most powerful|most severe|severest) /, WORST = / (?:worst|biggest|largest|strongest|deadliest|longest|most severe|severest|hardest) /, LAST = / (?:last|most recent|previous|recent) /, NOW = / (?:now|right now|today|currently|current|this week|still|at the moment) /;
const MOVED = / (?:chang(?:e|ed|ing)|gone (?:up|down)|going (?:up|down)|go (?:up|down)|went (?:up|down)|risen|rising|rise|fallen|falling|fall|dropp(?:ed|ing)|drop|shrinking|shrunk|declin(?:e|ed|ing)|increas(?:e|ed|ing)|decreas(?:e|ed|ing)|over time|over the years|better|worse) /, CHANGE = new RegExp(`${MOVED.source}| (?:grow|growing|grown|grew) `);
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" });
const dayOf = (compact: number) => DAY.format(Date.UTC(Math.floor(compact / 1e4), Math.floor(compact / 100) % 100 - 1, compact % 100));
/** "How many tornadoes has Kansas had" asks for all the years on file together. */
const ALL_YEARS = / how many (?:[a-z]+ )?(?:tornadoes|twisters|earthquakes|quakes) (?:has|have) /;
const share = (value: number) => value > 0 && value < 1 ? "less than 1%" : `${value >= 99.5 && value < 100 ? "more than 99" : Math.round(value)}%`;
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const nameOf = (fips: string) => COUNTY_PAGES.find(county => county.fips === fips)!.name;
const own = ({ slug }: CountyPage, section: string, label: string): SearchLink => ({ href: `/counties/${slug}#${section}`, label });
const figure = (title: string, lead: string | null, unit: string | null, text: string, source: string | null, links: readonly SearchLink[]): SearchAnswer => ({ kind: "figure", title, lead, unit, text, source, links });

// ---- Drought ----
/** A big drought is every week with at least half of Kansas in severe drought or worse. Breaks of up to thirteen weeks are part of it. */
export const BIG_DROUGHT = 50, BREAK_WEEKS = 13;
export type BigDrought = Readonly<{ from: number; to: number; weeks: number; most: number; at: number }>;
export function bigDroughts(weeks: readonly (readonly number[])[] = drought.weeks): BigDrought[] {
  const found: { from: number; to: number; weeks: number; most: number; at: number; last: number }[] = [];
  weeks.forEach(([date, severe], i) => {
    if (severe < BIG_DROUGHT) return;
    const open = found.at(-1);
    if (open && i - open.last <= BREAK_WEEKS + 1) { open.to = date; open.weeks++; open.last = i; if (severe > open.most) { open.most = severe; open.at = date; } }
    else found.push({ from: date, to: date, weeks: 1, most: severe, at: date, last: i });
  });
  return found.map(({ from, to, weeks: count, most, at }) => ({ from, to, weeks: count, most, at }));
}
const DROUGHT_LINKS: readonly SearchLink[] = [{ href: "/kansas?topic=water&show=drought", label: "This week’s drought on the map" }, { href: "/labs/county-drought", label: "Drought in one county, year by year" }];
const RULE = "“Big” here means at least half of Kansas was in severe drought or worse. A break of three months or less does not end it.";
function droughtAnswer(t: string, place: AskedAbout["place"], now: number): SearchAnswer | null {
  const newest = drought.weeks.at(-1)!, through = dayOf(newest[0]);
  // How long the longest lasted and whom one hurt are other questions than how dry it was.
  if (has(t, / (?:longest|deadliest) /)) return null;
  if (has(t, WORST)) {
    const years = climateYears(), index = place ? countyClimate(place.county.fips)!.pdsi : years.map((_, i) => mean(COUNTY_PAGES.map(({ fips }) => countyClimate(fips)!.pdsi[i])));
    const at = index.indexOf(Math.min(...index)), where = place?.county.name ?? "Kansas", deep = bigDroughts().reduce((a, b) => b.most > a.most ? b : a), worst = drought.weeks.reduce((a, b) => b[2] > a[2] ? b : a);
    return figure(`The worst drought year in ${where}`, String(years[at]), `Lowest yearly drought index since ${years[0]}`,
      place ? `NOAA’s drought index for the county averaged ${index[at].toFixed(1).replace("-", "−")} that year. Below −4 is extreme drought.`
        : `NOAA’s drought index for the 105 counties averaged ${index[at].toFixed(1).replace("-", "−")} that year. Below −4 is extreme drought. Since weekly maps began in 2000, the worst week was ${dayOf(worst[0])}: ${share(worst[2])} of Kansas was in the highest level. Half the state or more was in severe drought for ${deep.weeks} weeks between ${dayOf(deep.from)} and ${dayOf(deep.to)}.`,
      `${KANSAS_CLIMATE_SOURCE_NAME}${place ? "" : "; U.S. Drought Monitor"}`, place ? [own(place.county, "county-climate", `Climate in ${place.county.name}`), DROUGHT_LINKS[1]] : [{ href: `/kansas-through-time?year=${years[at]}&show=drought`, label: `See ${years[at]} on the map` }, ...DROUGHT_LINKS]);
  }
  if (place) return null;
  if (has(t, NOW) || / (?:is|are) /.test(t) && !has(t, LAST)) {
    const fresh = now - Date.UTC(Math.floor(newest[0] / 1e4), Math.floor(newest[0] / 100) % 100 - 1, newest[0] % 100) < 15 * 864e5;
    return figure("Drought in Kansas right now", fresh ? `${share(newest[1]).replace("less", "Less").replace("more", "More")} of Kansas` : null, fresh ? `in severe drought or worse, ${through}` : null, "The map shows this week’s U.S. Drought Monitor, county by county. A new one comes out every Thursday.", "U.S. Drought Monitor", DROUGHT_LINKS);
  }
  if (!has(t, LAST)) return null;
  const last = bigDroughts().at(-1)!, going = last.to === newest[0];
  return figure("The last big drought in Kansas", `${dayOf(last.from).replace(/ \d+,/, "")} to ${going ? "now" : dayOf(last.to).replace(/ \d+,/, "")}`, null,
    `${RULE} Half or more was that dry in ${last.weeks} weeks of this one. The worst was ${dayOf(last.at)}, at ${share(last.most)} of the state. The weekly record runs from 2000 to ${through}.`, "U.S. Drought Monitor", [{ href: `/kansas-through-time?year=${String(last.at).slice(0, 4)}&show=drought`, label: `See the drought of ${String(last.at).slice(0, 4)} on the map` }, ...DROUGHT_LINKS]);
}

// ---- Storms and earthquakes ----
const KANSAS_CLIMATE_SOURCE_NAME = "NOAA county climate estimates (nClimDiv)", TORNADO_MAP: SearchLink = { href: "/kansas?topic=weather&show=tornadoes", label: "See the paths on the map" }, SEASON: SearchLink = { href: "/labs/tornado-season", label: "When tornadoes come" };
function tornadoAnswer(t: string, place: AskedAbout["place"], year: number | null): SearchAnswer | null {
  const table = figures().tables.tornadoes, look = LOOKS.tornadoes, years = table.years, state = table.state as number[], newest = years.length - 1, county = place?.county, fewest = asksLeast(t);
  if (has(t, / (?:paths?|tracks?|mapped|map) /) && year !== null) {
    const at = years.indexOf(year); if (at < 0) return null;
    return figure(`Tornado paths of ${year}`, null, `${number(state[at])} recorded in Kansas`, "The map draws where each reported tornado touched down and lifted that year.", look.source, [{ href: `/kansas?topic=weather&show=tornadoes&year=${year}${county ? `&place=${county.slug}` : ""}`, label: county ? `See the paths around ${county.name}` : `See ${year} on the map` }, SEASON]);
  }
  if (has(t, / (?:paths?|tracks?|mapped|map) /)) return figure("Tornado paths, year by year", null, `${years[0]} to ${years[newest]}`, `The map draws where each reported tornado touched down and lifted. ${state[newest]} were recorded in ${years[newest]}. Slide back to see any year.`, look.source, [county ? { href: `/kansas?topic=weather&show=tornadoes&place=${county.slug}`, label: `See the paths around ${county.name}` } : TORNADO_MAP, SEASON]);
  if (!county && year === null && !fewest && (/ year /.test(t) && has(t, / (?:worst|most|biggest|record|highest) /) || asksPeak(t, false, "event") || / the record for /.test(t))) {
    const top = state.indexOf(Math.max(...state)), after = state.indexOf(Math.max(...state.filter((_, i) => i !== top)));
    return figure("The year with the most tornadoes in Kansas", String(years[top]), `${number(state[top])} tornadoes`, `Next comes ${years[after]}, with ${number(state[after])}. The record runs from ${years[0]} to ${years[newest]}, and early years missed many small ones.`, look.source, [{ href: `/kansas?topic=weather&show=tornadoes&year=${years[top]}`, label: `See ${years[top]} on the map` }, SEASON]);
  }
  if (!county && year === null && ALL_YEARS.test(t) && !has(t, / (?:each|every|per|a) /)) return figure("All tornadoes recorded in Kansas", `${number(state.reduce((sum, value) => sum + value, 0))} tornadoes`, `From ${years[0]} to ${years[newest]}`, `Each one counts once. Early years missed many small ones. In ${years[newest]} there were ${number(state[newest])}.`, look.source, [TORNADO_MAP, SEASON]);
  // A year's own worst tornado is not in these tables, and neither is the length of a path.
  if (has(t, / longest /) || year !== null && has(t, WORST)) return null;
  if (has(t, STRONGEST)) {
    const rated = (county ? [county] : COUNTY_PAGES).flatMap(item => { const top = countyStorms(item.fips)?.strongestTornado; return top ? [{ item, ...top, level: Number(top.rating.replace(/\D/g, "")) }] : []; }), level = Math.max(...rated.map(({ level }) => level)), top = rated.filter(row => row.level === level);
    if (!top.length) return null;
    const from = "The record starts in 1950. The ratings run from 0 to 5, and F became EF in 2007.";
    if (county) return figure(`The strongest tornado on record in ${county.name}`, top[0].rating, historyDate(top[0].date), `It is the highest rating on file for the county. ${from}`, "NOAA Storm Events", [own(county, "county-storms", `Storms in ${county.name}`), { ...TORNADO_MAP, href: `${TORNADO_MAP.href}&year=${top[0].date.slice(0, 4)}`, label: `The tornadoes of ${top[0].date.slice(0, 4)} on the map` }]);
    const days = [...new Set(top.map(({ date }) => date))].sort().map(date => `${historyDate(date)} (${top.filter(row => row.date === date).map(({ item }) => item.name.replace(/ County$/, "")).join(", ")})`);
    return figure("The strongest tornadoes on record in Kansas", [...new Set(top.map(({ rating }) => rating))].join(" or "), "The highest rating there is", `The records can’t rank these against each other. The days, with the counties that list one as their strongest: ${days.join("; ")}. ${from}`, "NOAA Storm Events", [TORNADO_MAP, SEASON]);
  }
  if (has(t, WORST)) {
    const all = (county ? [county] : COUNTY_PAGES).flatMap(({ fips }) => (countyStorms(fips)?.notable ?? []).filter(row => row.type === "Tornado").map(row => ({ row, fips })));
    const top = all.sort((a, b) => b.row.deaths - a.row.deaths || b.row.injuries - a.row.injuries)[0] as { row: NotableStorm; fips: string } | undefined;
    if (!top?.row.deaths) return null;
    return figure(`The deadliest tornado on record in ${county?.name ?? "Kansas"}`, historyDate(top.row.date), `${nameOf(top.fips)}, rated ${top.row.magnitude}`, `${number(top.row.deaths)} ${top.row.deaths === 1 ? "person" : "people"} died there. The record starts in 1950, and counts each county a tornado crossed by itself.`, "NOAA Storm Events", [{ href: `/counties/${COUNTY_PAGES.find(item => item.fips === top.fips)!.slug}#county-storms`, label: `Storms in ${nameOf(top.fips)}` }, { ...TORNADO_MAP, href: `${TORNADO_MAP.href}&year=${top.row.date.slice(0, 4)}`, label: `The tornadoes of ${top.row.date.slice(0, 4)} on the map` }]);
  }
  if (year !== null && years.includes(year) && (county || has(t, / (?:how many|number|count|total) /))) {
    const many = county ? table.by[county.fips][years.indexOf(year)]! : state[years.indexOf(year)];
    return figure(`Tornadoes in ${county?.name ?? "Kansas"}`, `${number(many)} ${many === 1 ? "tornado" : "tornadoes"}`, `Recorded in ${year}`, county ? "Every one that touched the county counts." : "Each one counts once.", look.source, [{ href: `/kansas?topic=weather&show=tornadoes&year=${year}${county ? `&place=${county.slug}` : ""}`, label: `See ${year} on the map` }, SEASON]);
  }
  if (county && has(t, LAST)) {
    const row = table.by[county.fips] as number[], at = row.findLastIndex(value => value > 0);
    if (at < 0) return figure(`Tornadoes in ${county.name}`, "None recorded", `${years[0]} to ${years[newest]}`, "No reported tornado path touched the county.", look.source, [own(county, "county-storms", `Storms in ${county.name}`), TORNADO_MAP]);
    return figure(`The last tornado recorded in ${county.name}`, String(years[at]), `${number(row[at])} touched the county that year`, `The record runs from ${years[0]} to ${years[newest]}. It is a yearly count, so this is the year and not the day.`, look.source, [{ href: `/kansas?topic=weather&show=tornadoes&year=${years[at]}&place=${county.slug}`, label: `See ${years[at]} on the map` }, own(county, "county-storms", `Storms in ${county.name}`)]);
  }
  if (!county && !fewest && has(t, / (?:each|every|per|a) year |average|usually|normally/)) {
    const ten = state.slice(-10), top = state.indexOf(Math.max(...state));
    return figure("Tornadoes in Kansas in a usual year", `About ${Math.round(mean(ten))}`, `Average of ${years.at(-10)} to ${years[newest]}`, `The fewest in those ten years was ${Math.min(...ten)} and the most was ${Math.max(...ten)}. The record is ${state[top]}, in ${years[top]}.`, look.source, [TORNADO_MAP, SEASON]);
  }
  if (!county && has(t, LAST)) return figure("Tornadoes in Kansas", `${number(state[newest])} tornadoes`, `Recorded in ${years[newest]}, the newest year on file`, "This is a yearly record, so it can’t give the day of the last one. Storm warnings in force now are on the weather map.", look.source, [TORNADO_MAP, { href: "/kansas?topic=weather&show=now", label: "Warnings in force now" }]);
  return null;
}
function quakeAnswer(t: string, place: AskedAbout["place"]): SearchAnswer | null {
  if (!place && ALL_YEARS.test(t) && !has(t, / (?:each|every|per|a) /)) { const [from, to] = KANSAS_QUAKES_SOURCE.years; return figure("All earthquakes located in Kansas", `${number(KANSAS_QUAKES_TOTALS.earthquakes)} earthquakes`, `From ${from} to ${to}`, `They were in ${KANSAS_QUAKES_TOTALS.counties} of the 105 counties. Few small ones were located before 2014.`, "U.S. Geological Survey earthquake catalog", [{ href: "/labs/earthquakes", label: "See the earthquakes" }, { href: "/kansas?topic=ground&show=quakes", label: "See it on the map" }]); }
  if (has(t, LAST) || place && has(t, / (?:ever|has there been|have there been|have hit|any|had) /)) {
    const [from, to] = KANSAS_QUAKES_SOURCE.years, rows = Object.entries(newestQuakes).filter(([fips]) => !place || fips === place.county.fips).map(([fips, [date, size, spot]]) => ({ fips, date: date as string, size: size as number, spot: spot as string })).sort((a, b) => a.date < b.date ? 1 : -1), [last] = rows, where = place?.county.name ?? "Kansas";
    const links = [place ? own(place.county, "county-earthquakes", `Earthquakes in ${place.county.name}`) : { href: "/labs/earthquakes", label: "See the earthquakes" }, { href: `/kansas?topic=ground&show=quakes${place ? `&place=${place.county.slug}` : ""}`, label: "See it on the map" }], source = "U.S. Geological Survey earthquake catalog";
    if (!last) return figure(`Earthquakes in ${where}`, "None located", `${from} to ${to}`, "No earthquake in this record was located in the county. Small ones could be missed before 2014.", source, links);
    const all = place && countyQuakes(place.county.fips)!, strongest = all && all.strongest[0];
    return figure(`The last earthquake on file in ${where}`, historyDate(last.date), `${magnitude(last.size)}, ${last.spot}${place ? "" : `, in ${nameOf(last.fips)}`}`, `${all ? `${number(all.earthquakes)} ${all.earthquakes === 1 ? "has" : "have"} been located in the county since ${from}${strongest && all.earthquakes > 1 ? `; the strongest was ${magnitude(strongest.magnitude)} on ${historyDate(strongest.date)}` : ""}. ` : ""}The record ends with ${to}, so newer ones may be missing.`, source, links);
  }
  if (!has(t, WORST) || has(t, / (?:longest|deadliest) /)) return null;
  const all = (place ? [place.county] : COUNTY_PAGES).flatMap(({ fips }) => (countyQuakes(fips)?.strongest ?? []).map(quake => ({ quake, fips }))), top = all.sort((a, b) => b.quake.magnitude - a.quake.magnitude)[0] as { quake: Quake; fips: string } | undefined;
  const [first, last] = KANSAS_QUAKES_SOURCE.years, where = place?.county.name ?? "Kansas";
  if (!top) return figure(`The strongest earthquake in ${where}`, "None located", `${first} to ${last}`, "No earthquake in this record was located in the county. Small ones could be missed before 2014.", "U.S. Geological Survey earthquake catalog", [{ href: "/labs/earthquakes", label: "See the earthquakes" }]);
  return figure(`The strongest earthquake on record in ${where}`, magnitude(top.quake.magnitude), historyDate(top.quake.date), `${top.quake.place}${place ? "" : `, in ${nameOf(top.fips)}`}. The record runs from ${first} to ${last}. Stronger ones may have come before it.`, "U.S. Geological Survey earthquake catalog", [{ href: "/labs/earthquakes", label: "See the earthquakes" }, { href: `/kansas?topic=ground&show=quakes&year=${top.quake.date.slice(0, 4)}`, label: `${top.quake.date.slice(0, 4)} on the map` }]);
}

// ---- Weather by the year ----
const EXTREMES = [[/ driest /, "precip", "driest", -1], [/ wettest /, "precip", "wettest", 1], [/ (?:hottest|warmest) /, "temp", "warmest", 1], [/ (?:coldest|coolest) /, "temp", "coldest", -1]] as const;
function climateAnswer(t: string, place: AskedAbout["place"], rain: boolean): SearchAnswer | null {
  // "The wettest and the driest year" are two, and one of them would be half an answer.
  const named = EXTREMES.filter(([pattern]) => pattern.test(t)), ask = rain && asksPeak(t, place !== null, "rain") ? EXTREMES[asksLeast(t) ? 0 : 1] : / years? /.test(t) && named.length === 1 ? named[0] : undefined; if (!ask) return null;
  const [, kind, word, way] = ask, years = climateYears(), row = place ? countyClimate(place.county.fips)![kind] : years.map((_, i) => mean(COUNTY_PAGES.map(({ fips }) => countyClimate(fips)![kind][i])));
  const order = years.map((year, i) => ({ year, value: row[i] })).sort((a, b) => way * (b.value - a.value)), say = (value: number) => kind === "precip" ? `${value.toFixed(1)} inches` : `${value.toFixed(1)}°F`, [top, next] = order, where = place?.county.name ?? "Kansas", shown = kind === "precip" ? "rain" : "warmth";
  return figure(`The ${word} year in ${where}`, String(top.year), `${say(top.value)} ${kind === "precip" ? "of rain and melted snow" : "average temperature"}`, `Next comes ${next.year}, with ${say(next.value)}. The record runs from ${years[0]} to ${years.at(-1)}.${place ? "" : " This is the plain average of the 105 counties."}`, KANSAS_CLIMATE_SOURCE_NAME,
    [{ href: `/kansas?topic=weather&show=${shown}&year=${top.year}${place ? `&place=${place.county.slug}` : ""}`, label: `See ${top.year} on the map` }, place ? own(place.county, "county-climate", `Climate in ${place.county.name}`) : { href: "/kansas-through-time", label: "Every year since 1895" }]);
}

// ---- One subject over the years ----
/** The subjects with a yearly table that a peak or a change can be read from, and the section of the county page that has them. */
const YEARLY: Readonly<Record<string, readonly [table: string, topic: string, section: string, word: string, kind: "crop" | "people" | "count" | "event"]>> = {
  wheat: ["wheat", "farms", "county-crops", "Wheat", "crop"], corn: ["corn", "farms", "county-crops", "Corn", "crop"], soybeans: ["soybeans", "farms", "county-crops", "Soybeans", "crop"], cattle: ["cattle", "farms", "county-cattle", "Cattle", "count"],
  people: ["people", "people", "county-population", "People", "people"], jobs: ["jobs", "people", "county-jobs", "Jobs", "count"], "new homes": ["homes", "people", "county-housing", "New homes", "count"],
  earthquakes: ["quakes", "ground", "county-earthquakes", "Earthquakes", "event"], tornadoes: ["tornadoes", "weather", "county-storms", "Tornadoes", "event"],
};
const percent = (from: number, to: number) => `${Math.abs(Math.round((to / from - 1) * 100)) || "less than 1"}%`;
/** The years with a figure, for a county or for all of Kansas, and the links that go with them. */
function rowOf(subject: string, place: AskedAbout["place"]) {
  const own_ = YEARLY[subject]; if (!own_) return null;
  const [id, topic, section, word, kind] = own_, table = figures().tables[id], look = LOOKS[id], where = place?.county.name ?? "Kansas", row = place ? table.by[place.county.fips] : table.state; if (!row) return null;
  const known = table.years.flatMap((year, i) => row[i] === null ? [] : [{ year, value: row[i]! }]); if (known.length < 2) return null;
  const map = (year?: number): SearchLink => ({ href: `/kansas?topic=${topic}&show=${id}${year ? `&year=${year}` : ""}${place ? `&place=${place.county.slug}` : ""}`, label: year ? `See ${year} on the map` : "See it on the map" });
  const more = place ? [own(place.county, section, `${word} in ${place.county.name}`)] : kind === "crop" ? [{ href: "/labs/harvest-since-1866", label: "Kansas crops since 1866" }] : id === "quakes" ? [{ href: "/labs/earthquakes", label: "See the earthquakes" }] : [];
  return { word, kind, look, where, known, newest: known.at(-1)!, source: sourceIn(look, known.at(-1)!.year).source, map, more };
}
/** The top of the row: "when did Smith County have the most people", "the record for wheat in Reno County". */
function peakAnswer(subject: string, t: string, place: AskedAbout["place"]): SearchAnswer | null {
  const row = rowOf(subject, place); if (!row || !asksPeak(t, place !== null, row.kind)) return null;
  const { word, kind, look, where, known, newest, source, map, more } = row, most = Math.max(...known.map(item => item.value)), years = known.filter(item => item.value === most).map(item => item.year), [first] = known;
  if (most === 0) return figure(`${word} in ${where}`, "None on file", `${first.year} to ${newest.year}`, look.more ?? "", source, [...more, map()]);
  const when = years.length > 3 ? `${years.length} different years` : years.length > 1 ? `${years.slice(0, -1).join(", ")} and ${years.at(-1)}` : String(years[0]);
  return figure(`The most ${word.toLowerCase()} in ${where}`, when, `${look.say(most)}${years.length > 1 ? " each time" : ""}`,
    [years.includes(newest.year) ? years.length > 1 ? "" : "That is the newest year on file." : `In ${newest.year} it was ${look.say(newest.value)}.`, `The record runs from ${first.year} to ${newest.year}.`, years[0] === first.year && kind !== "event" ? "There may have been more before it starts." : "", kind === "event" ? look.more ?? "" : ""].filter(Boolean).join(" "), source, [map(years.at(-1)), ...more]);
}
function yearly(subject: string, t: string, place: AskedAbout["place"]): SearchAnswer | null {
  const row = rowOf(subject, place); if (!row || row.kind === "event" || !(row.kind === "crop" ? has(t, MOVED) || cropHasGrown(t) : has(t, CHANGE))) return null;
  const { word, kind, look, where, known, newest, source, map, more } = row;
  // One harvest can be good or bad by luck, so ten years are set against ten years.
  if (kind === "crop") {
    if (known.length < 30) return null;
    const first = known.slice(0, 10), last = known.slice(-10), a = mean(first.map(item => item.value)), b = mean(last.map(item => item.value));
    return figure(`${word} in ${where} over the years`, `${b / a >= 3 ? `${Math.round(b / a)} times as much` : `${b >= a ? "Up" : "Down"} ${percent(a, b)}`}`, "Newest ten years on file against the first ten", `It averaged ${look.say(b)} a year in the ten years from ${last[0].year} to ${last[9].year}, and ${look.say(a)} in those from ${first[0].year} to ${first[9].year}. Years without a published figure are left out.`, source, [...more, map()]);
  }
  const back = known.findLast(item => item.year <= newest.year - 10) ?? known[0], top = known.reduce((a, b) => b.value > a.value ? b : a), moved = newest.value - back.value;
  return figure(`${word} in ${where} over the years`, moved === 0 ? "No change" : `${moved > 0 ? "Up" : "Down"} ${percent(back.value, newest.value)}`, `From ${back.year} to ${newest.year}`, `${look.say(back.value)} in ${back.year}, and ${look.say(newest.value)} in ${newest.year}. ${top.year === newest.year ? "That is the most on file" : `The most was ${look.say(top.value)}, in ${top.year}`}. The record starts in ${known[0].year}.`, source, [...more, map()]);
}
function incomeAnswer(t: string, place: AskedAbout["place"]): SearchAnswer | null {
  if (!has(t, CHANGE)) return null;
  const poor = / poverty | poor /.test(t), row = (place ? countyIncome(place.county.fips) : KANSAS_INCOME)?.[poor ? "poverty" : "income"] as readonly (number | null)[] | undefined; if (!row) return null;
  const known = row.flatMap((value, i) => value === null ? [] : [{ year: INCOME_FIRST + i, value }]), newest = known.at(-1)!, back = known.findLast(item => item.year <= newest.year - 10) ?? known[0], say = (value: number) => poor ? `${value.toFixed(1)}%` : dollars(value), where = place?.county.name ?? "Kansas";
  return figure(`${poor ? "Poverty" : "Household income"} in ${where} over the years`, `${say(back.value)} to ${say(newest.value)}`, `From ${back.year} to ${newest.year}`, `${poor ? "These are shares of all people." : "Half of households earn more than this and half earn less. Prices rose too: these dollars are not adjusted for that."} The record runs from ${INCOME_FIRST} to ${INCOME_LAST}.`, "U.S. Census Bureau, Small Area Income and Poverty Estimates",
    place ? [own(place.county, "county-income", `Income in ${place.county.name}`), { href: "/datasets?set=income", label: "Download the figures" }] : [{ href: "/datasets?set=income", label: "Download the figures" }, { href: "/counties", label: "Choose a county" }]);
}
/** The wells of the whole state: how many counties stand lower than in the 1960s. */
function wellsAnswer(t: string, place: AskedAbout["place"]): SearchAnswer | null {
  if (place || / (?:my|run dry) /.test(t) || !(has(t, CHANGE) || has(t, / (?:dry|drying|low|lower|running) /))) return null;
  const table = figures().tables.levels, at = table.years.length - 1, year = table.years[at], known = Object.entries(table.by).flatMap(([fips, row]) => row[at] === null ? [] : [{ fips, value: row[at]! }]), lower = known.filter(item => item.value <= -10), least = known.reduce((a, b) => b.value < a.value ? b : a);
  return figure("Water in the wells of Kansas", `Lower in ${lower.length} of ${known.length} counties`, `Winter ${year} against the 1960s, where enough wells were measured`, `Those counties stand 10 feet lower or more. The largest drop is in ${nameOf(least.fips)}: ${LOOKS.levels.say(least.value)}. The deepest drops are in the west, over the High Plains (Ogallala) aquifer.`, sourceIn(LOOKS.levels, year).source, [{ href: "/kansas?topic=water&show=levels", label: "See it on the map" }, { href: "/farm-season", label: "How far down the water is, by county" }]);
}

// ---- The harvest before the county records ----
const CROP_IDS: readonly string[] = Object.keys(CROPS_SINCE_1866.crops);
/** The whole state's crop in a year from before its county figures begin. */
function earlyHarvest(subject: string | null, year: number | null): SearchAnswer | null {
  if (!subject || !CROP_IDS.includes(subject) || year === null || year < FIRST_YEAR || year > LAST_YEAR || year >= figures().tables[subject as "wheat"].years[0]) return null;
  const grown = CROPS_SINCE_1866.crops[subject as Crop].production[year - FIRST_YEAR], name = `${subject[0].toUpperCase()}${subject.slice(1)}`;
  return figure(`${name} in Kansas`, grown === null ? "No figure" : LOOKS[subject as "wheat"].say(grown), grown === null ? `for ${year}` : `Bushels harvested in the whole state, ${year}`, `The statewide record runs from ${FIRST_YEAR} to ${LAST_YEAR}. The counties’ own figures start in ${figures().tables[subject as "wheat"].years[0]}.`, "USDA National Agricultural Statistics Service", [{ href: "/labs/harvest-since-1866", label: "See every harvest since 1866" }, { href: `/kansas?topic=farms&show=${subject}`, label: "The counties on the map" }]);
}

// ---- Oil and gas ----
function oilAnswer(t: string, place: AskedAbout["place"], year: number | null): SearchAnswer | null {
  if (!/ (?:oil|petroleum|gas|crude) /.test(t) || / (?:wells?|holes?|drill(?:ed|ing)?|station|price|prices|pipeline|line) /.test(t)) return null;
  const which = !place && asksWhichCounty(t) && / (?:most|highest|biggest|largest|top) /.test(t), product: Product = / gas /.test(t) && !/ oil /.test(t) ? "gas" : "oil", { label, unit } = PRODUCTS[product], [first, last] = place || which ? OIL_GAS.years : OIL_GAS.state.years, asked = year ?? last;
  // The county figures start in 1999 and the state's in 1975, when most fields were long past their best, so they can't say when that was.
  const moved = year === null && !which && has(t, CHANGE); if (!place && !which && !moved && !/ (?:how much|barrels?) /.test(t) || asksPeak(t, place !== null, "event") || place && / (?:most|least|fewest|highest|lowest|biggest|largest|smallest|best|worst|peak|record) /.test(t)) return null;
  const links: SearchLink[] = [{ href: "/labs/black-gold", label: "Kansas oil and gas by county" }, ...(place ? [{ href: `/counties/${place.county.slug}`, label: `Open ${place.county.name}` }] : [])], title = which ? `The county with the most ${label.toLowerCase()} in ${asked}` : `${label} from ${place?.county.name ?? "Kansas"}`, source = "Kansas Geological Survey, through the University of Kansas";
  const made = (when: number) => (place ? amount(OIL_GAS, product, place.county.fips, when) : OIL_GAS.state[product][when - first]) || null, newest = which ? null : made(last), runs = `These records run from ${first} to ${last}.`;
  if (asked < first || asked > last) return figure(title, "No figure", `for ${asked}`, `${runs}${asked > last && newest ? ` In ${last} it was ${number(newest)} ${unit}.` : ""}`, source, links);
  if (moved) { const back = made(last - 10); return newest && back ? figure(`${title} over the years`, newest === back ? "No change" : `${newest > back ? "Up" : "Down"} ${percent(back, newest)}`, `From ${last - 10} to ${last}`, `${number(back)} ${unit} in ${last - 10}, and ${number(newest)} in ${last}. ${runs}`, source, links) : null; }
  const rows = ranking(OIL_GAS, product, asked), [top, second, third] = rows;
  if (which) return figure(title, nameOf(top.fips), `${number(top.value)} ${unit}`, `Next come ${nameOf(second.fips)} with ${number(second.value)} and ${nameOf(third.fips)} with ${number(third.value)}. ${rows.length} counties produced any.`, source, links);
  const value = made(asked);
  if (!value) return figure(title, "No figure", `for ${asked}`, "The county is not in that year’s table, or is listed with zero.", source, links);
  return figure(title, `${number(value)} ${unit}`, `Produced in ${asked}`, place ? `That is number ${rows.findIndex(row => row.fips === place.county.fips) + 1} of the ${rows.length} counties that produced any.` : top ? `${nameOf(top.fips)} produced the most: ${number(top.value)} ${unit}.` : `The counties’ own figures start in ${OIL_GAS.years[0]}.`, source, links);
}

// ---- Rivers ----
/** The words of a question about how much water a river usually carries, and of one about how it is right now. How wide or how clean it is, or where it goes, is neither. */
const CARRIES = "a an at average carried carries carry cubic do does down feet flow flowing flows for goes have has how in is it its kansas much normal normally of on passes per run running runs second that the there through typical typically usual usually water what whats year".split(" ");
const RIVER_WORDS = new Set(CARRIES), RIVER_NOW_WORDS = new Set([...CARRIES, ..."any are current currently day doing dry falling flood flooded flooding full gauge gauges gets going high level levels like looking low moment now reading readings right rise rising show still this today up week".split(" ")]);
/** The gauge on a river that usually carries the most, for "how much water flows in the Kansas River". */
function riverAnswer(t: string): SearchAnswer | null {
  const river = / (?:the |in )*((?:\w+ ){1,3})river /.exec(t)?.[1].replace(/^.*\b(?:the|in|does|down) /, "").trim(); if (!river || !/ (?:how much|flow|flows|carry|carries) /.test(t) && !has(t, NOW)) return null;
  const now = has(t, NOW), known = now ? RIVER_NOW_WORDS : RIVER_WORDS; if (t.replace(` ${river} river `, " ").trim().split(" ").some(word => !known.has(word))) return null;
  const gauges = COUNTY_PAGES.flatMap(county => countyFlowGauges(county.fips).map(gauge => ({ county, site: gauge.site, name: readableStation(gauge.name) }))).filter(({ name }) => words(name).join(" ").startsWith(`${river} river `)).map(item => ({ ...item, flow: flowGauge(item.site)! })).filter(({ flow }) => flow.median !== null).sort((a, b) => b.flow.median! - a.flow.median!);
  const [top] = gauges; if (!top) return null;
  if (now) return { kind: "page", title: "The rivers right now", lead: null, unit: null, text: `The map shows the newest readings at the river gauges, the ${river[0].toUpperCase()}${river.slice(1)} River among them. The county page has its usual flow.`, source: "U.S. Geological Survey river gauges", links: [{ href: "/kansas?topic=water&show=now", label: "See the rivers right now" }, { href: `/counties/${top.county.slug}#county-rivers`, label: `Rivers in ${top.county.name}` }] };
  const years = flowYears(), at = top.flow.flow.findLastIndex(value => value !== null);
  return figure(top.name, cfs(top.flow.median!), "Usual yearly flow, the middle of 1991 to 2020", `${at >= 0 ? `In ${years[at]} it averaged ${cfs(top.flow.flow[at]!)}. ` : ""}It is the gauge with the most water of the ${gauges.length === 1 ? "one" : gauges.length} on this river with enough years to say.`.replace("It is the gauge with the most water of the one on this river with enough years to say.", "It is the only gauge on this river with enough years to say."), "U.S. Geological Survey river gauges",
    [{ href: `/counties/${top.county.slug}#county-rivers`, label: `Rivers in ${top.county.name}` }, { href: "/kansas?topic=water&show=now", label: "The rivers right now" }]);
}

// ---- Places ----
let counts: Map<string, [year: number, people: number][]> | undefined;
/** Every census count of a town, from the file the site publishes. */
function townCounts(county: CountyPage, name: string) {
  if (!counts) {
    const read = (file: string) => readFileSync(`${process.cwd()}/public/data/kansas-places/v1/${file}`, "utf8").trim().split("\n").slice(1).map(row => row.split(",")), town = new Map(read("places.csv").map(row => [row[0], `${row[4]}:${row[1]}`]));
    counts = new Map();
    for (const [id, , year, people] of read("place_population.csv")) { const key = town.get(id)!; counts.set(key, [...counts.get(key) ?? [], [Number(year), Number(people)]]); }
  }
  return [...counts.get(`${county.fips}:${name}`) ?? []].sort((a, b) => a[0] - b[0]);
}
/** A town's count in the census of a year, or in its newest one. */
export const townCount = (county: CountyPage, name: string, year: number | null) => year === null ? townCounts(county, name).at(-1) ?? null : townCounts(county, name).find(row => row[0] === year) ?? null;
function townAnswer(t: string, { name, county }: NonNullable<AskedAbout["place"]>, year: number | null): SearchAnswer | null {
  const rows = townCounts(county, name), links = [own(county, "county-towns", `Towns in ${county.name}`), { href: `/counties/${county.slug}#county-population`, label: `People in ${county.name}, year by year` }], source = "U.S. Census Bureau"; if (!rows.length) return null;
  if (year !== null) {
    const found = rows.find(row => row[0] === year);
    return figure(`People in ${name}`, found ? `${number(found[1])} people` : "No figure", found ? `Census count, ${year}` : `for ${year}`, found ? `The town is in ${county.name}.` : `The census counts on file for ${name} are from every ten years, ${rows[0][0]} to ${rows.at(-1)![0]}.`, source, links);
  }
  const top = rows.reduce((a, b) => b[1] > a[1] ? b : a), newest = rows.at(-1)!, before = rows.at(-2);
  if (asksPeak(t, true, "people")) return figure(`The most people in ${name}`, String(top[0]), `${number(top[1])} people`, top === newest ? "That is the newest census." : `The ${newest[0]} census counted ${number(newest[1])}.`, source, links);
  if (!before || !has(t, CHANGE)) return null;
  const moved = newest[1] - before[1];
  return figure(`People in ${name} over the years`, moved === 0 ? "No change" : `${moved > 0 ? "Up" : "Down"} ${number(Math.abs(moved))} people`, `From the ${before[0]} census to the ${newest[0]} census`, `${number(before[1])} people in ${before[0]}, and ${number(newest[1])} in ${newest[0]}. ${top === newest ? "That is the most on file." : `The most was ${number(top[1])}, in ${top[0]}.`}`, source, links);
}
function largestTown(t: string): SearchAnswer | null {
  if (!/ (?:city|cities|town|towns) /.test(t) || !/ (?:biggest|largest|most people|smallest|most populous) /.test(t)) return null;
  const small = / smallest /.test(t), all = COUNTY_PAGES.flatMap(county => countyPlaces(county.fips).filter(place => place.kind === "city" && place.latest?.[0] === 2020).map(place => ({ county, name: place.name, people: place.latest![1] })))
    .sort((a, b) => small ? a.people - b.people : b.people - a.people), [top, second, third] = all, people = (value: number) => `${number(value)} ${value === 1 ? "person" : "people"}`;
  return figure(`The ${small ? "smallest" : "largest"} city in Kansas`, top.name, `${people(top.people)}, census count, 2020`, `It is in ${top.county.name}. Next come ${second.name} with ${people(second.people)} and ${third.name} with ${people(third.people)}.`, "U.S. Census Bureau", [{ href: `/counties/${top.county.slug}`, label: `Open ${top.county.name}` }, { href: "/kansas?topic=people&show=people", label: "Where Kansans live" }]);
}
function bridgeAnswer(t: string): SearchAnswer | null {
  const ask = / oldest /.test(t) ? "Oldest recorded built year" : / (?:longest|biggest|largest) /.test(t) ? "Longest structure" : null, section = KANSAS_RECORDS.find(item => item.id === "bridges")!, row = section.items.find(item => item.label === ask);
  return row ? figure(`The ${ask === "Longest structure" ? "longest" : "oldest"} bridge in the Kansas list`, row.value, null, `${row.where}. The list can hold mistakes, and it is not a safety report.`, section.source, [{ href: row.href!, label: "See where it is" }, { href: "/explore/kansas-bridges", label: "Kansas bridges on one map" }]) : null;
}
/** A story the site tells, when its place and its year were asked for: "what happened in Greensburg in 2007". */
function storyAnswer(name: string, year: number): SearchAnswer | null {
  const story = KANSAS_STORIES.find(item => (item.year === year || item.when.includes(String(year))) && words(`${item.title} ${item.place}`).join(" ").includes(words(name).join(" ")));
  return story ? { kind: "page", title: story.title, lead: null, unit: story.when, text: story.text, source: story.sources.map(source => source.label).join("; "), links: [{ href: `/kansas-through-time#story-${story.id}`, label: "Read the story" }] } : null;
}

/** Every nation that the treaties, laws and orders for Kansas land name, in today's spelling. The test checks the list against the records. */
export const TREATY_NATIONS = ["Kansa (Kaw)", "Osage", "Pawnee", "Comanche", "Kiowa", "Cheyenne", "Arapaho", "Cherokee", "Delaware", "Shawnee", "Potawatomi", "Kickapoo", "Sauk and Fox", "Iowa", "Oto", "Missouria", "Ottawa", "Chippewa", "Miami", "Wea", "Piankashaw", "Peoria", "Kaskaskia", "Wyandot", "Seneca", "Quapaw", "Munsee", "the New York nations"];
const nationsAnswer = () => figure("The nations named in the treaties for Kansas land", null, "Treaties, laws and orders, 1825 to 1881", `They are the ${TREATY_NATIONS.slice(0, -1).join(", ")} and ${TREATY_NATIONS.at(-1)}. Some lived here long before. Others were moved here from the East. The records name them in older spellings.`, "Charles C. Royce’s Indian Land Cessions, 1899",
  [{ href: "/labs/treaty-lands", label: "See whose land, treaty by treaty" }, { href: "/kansas-through-time#story-medicine-lodge", label: "The Medicine Lodge treaties" }]);

const nationsToday = () => {
  const here = [...new Set(TREATY_LANDS.areas.flatMap(area => area.today))].filter(name => /\bKansas\b/.test(name));
  return figure("Nations of today with Kansas in their names", null, null, `These nations of today, named in the treaties for Kansas land, have Kansas in their official names: ${here.join("; ")}. Many more were moved on, most of them to Oklahoma.`, "U.S. Forest Service, tribes and treaty lands", [{ href: "/labs/treaty-lands", label: "See whose land, treaty by treaty" }]);
};

/** The answer to a whole question, or null when these rules don't settle it. `said` is the question as readSearch() gives it, with # for each place,
 *  so that nobody asks for a fall in "Fall River". */
export function questionAnswer(said: string, { place, places, subject, year, left }: AskedAbout, now = Date.now()): SearchAnswer | null {
  const t = ` ${said.trim()} `;
  // Why, whether it is good, and what to do are not in a table.
  if (places > 1 || / (?:why|how come|should|explain|because|cause[ds]?|reason|reasons) /.test(t)) return null;
  // Nor are a county that is only described, all the years since one, and when or where something changed most, but for the wells.
  // "How long does a tornado last" asks for no last tornado.
  if (/ how long (?:do|does|can|will) /.test(t) || describesCounty(t) || sinceYear(t) || asksWhenItGrewMost(t) || !place && subject !== "groundwater" && asksWhichCounty(t) && has(t, CHANGE)) return null;
  const rest = left.filter(word => !ASKS.has(word) && !(word === "least" && subject === "rain")), plain = !rest.length;
  if (!place && / (?:become|became|becoming|join|joined|admitted|statehood) /.test(t) && / (?:state|statehood|union) /.test(t) && rest.length === 0) return figure("When Kansas became a state", "January 29, 1861", null, "Kansas joined the Union as a free state after years of fighting over slavery.", "National Park Service; Kansas Historical Society", [{ href: "/kansas-through-time#story-bleeding-kansas", label: "Read Bleeding Kansas" }, { href: "/kansas?topic=history&show=borders&year=1861", label: "The counties in 1861" }]);
  if (place && year !== null && / (?:what|happened|happen|tornado|flood|storm) /.test(t) && plain) { const story = storyAnswer(place.name, year); if (story) return story; }
  if (!place && !subject && year === null && / (?:which|what|who|whose) /.test(t) && / (?:tribes?|indians?|native (?:american )?(?:nations?|people|peoples|tribes?)) /.test(t)) return / (?:today|now|still|currently) /.test(t) ? nationsToday() : / (?:how many|population) /.test(t) ? null : nationsAnswer();
  const river = !place && year === null ? riverAnswer(t) : null; if (river) return river;
  if (!place && / river /.test(t) && / (?:flood|flooded|flooding) /.test(t) && / (?:when|last|worst|biggest) /.test(t) && / kansas river /.test(t) && (year === null || year === 1951)) return storyAnswer("flood", 1951);
  if (!plain) return null;
  // These records name one year, one day or the newest count. A year of the visitor's own choice is not in them.
  if (year !== null && (subject === "drought" || subject === "earthquakes" || / bridges? /.test(t))) return null;
  if (!place && !subject && left.some(word => /^bridges?$/.test(word))) return bridgeAnswer(t);
  if (subject === "drought") return droughtAnswer(t, place, now);
  const twisters = / tornado(?:es|s)? /.test(t), top = year === null && (place?.kind !== "town" || subject !== "people") && !(twisters && !place) ? peakAnswer(twisters ? "tornadoes" : subject ?? "", t, place) : null; if (top) return top;
  if (twisters) return tornadoAnswer(t, place, year);
  if (subject === "earthquakes") return quakeAnswer(t, place);
  const early = place ? null : earlyHarvest(subject, year); if (early) return early;
  const extreme = year === null ? climateAnswer(t, place, subject === "rain") : null; if (extreme) return extreme;
  const oil = oilAnswer(t, place, year); if (oil) return oil;
  if (!place && (!subject || subject === "people")) { const town = year === null || year === 2020 ? largestTown(t) : null; if (town) return town; }
  if (subject === "groundwater" && year === null) return wellsAnswer(t, place);
  if (place?.kind === "town" && (subject === "people" || !subject && has(t, CHANGE))) return townAnswer(t, place, year);
  if (year !== null) return null;
  if (subject === "income") return incomeAnswer(t, place);
  // "Population change" is the page on where Kansas grows and shrinks.
  if (!place && subject === "people" && has(t, CHANGE) && !has(t, WORST)) return null;
  // "Is Reno County growing" and "how much has Kansas grown" are about people.
  return yearly(subject ?? (place && has(t, CHANGE) || /^ (?:is|has|did|how (?:much |fast )?(?:is|has|did)) kansas (?:still )?(?:grow|growing|grown|shrinking|shrunk) /.test(t) ? "people" : ""), t, place);
}
