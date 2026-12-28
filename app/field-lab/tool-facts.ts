// The fact cards and downloads of the Microscope, the Seismograph, the River Gauge and the Storm Counter.
import { table, type Fact } from "./take-table";
import { CLOSE, mudRange, total, type CoreFile, type Level, type Trust } from "./microscope-model";
import type { QuakeFile } from "./seismograph-model";
import { cfs, type Flow, type Gauge, type River, type RiverFile } from "./river-model";
import { decades, countIn, inYear, type Least, type StormFile } from "./storms-model";

export function microscopeFact(level: Level, trust: Trust): Fact {
  const [low, high] = mudRange(level), n = total(level);
  return { sentence: `Grass made ${level[1]} of ${n} pollen grains ${(level[0] / 100).toFixed(1)} meters down at Cheyenne Bottoms, Kansas.`, sure: `${trust.grains < n ? `Counting about ${trust.grains} grains gets within ${CLOSE} points of that, 19 times in 20. ` : "There were too few grains to settle. "}The mud's own share could be anywhere from ${low} to ${high} percent.`, source: "G. G. Fredlund (1995), North American Pollen Database, NOAA NCEI." };
}
export function microscopeTable(file: CoreFile, level: Level, order: Uint8Array) {
  const names = ["grass", "trees and shrubs", "sagebrush", "other plants"]; let grass = 0;
  return table([["grain", "kind", "grass_so_far", "grass_percent_so_far", "depth_cm", "source", "archived", "method"], ...Array.from(order, (kind, i) => { if (kind === 0) grass++; return [i + 1, names[kind], grass, Number((grass / (i + 1) * 100).toFixed(2)), level[0], `${file.source.citation} ${file.source.url}`, file.source.archived, "How many grains there were of each kind is the record. The order they were met in is dealt at random, because the file doesn't say."]; })]);
}

export function quakeFact(file: QuakeFile, size: number, count: number): Fact {
  const last = file.quakes.at(-1)![0].slice(0, 4), first = file.quakes[0][0].slice(0, 4);
  return { sentence: `Of ${file.quakes.length} recorded Kansas earthquakes of magnitude ${file.least} or more, ${count} reached ${size} (${first}–${last}).`, sure: "Smaller ones were often missed before 2014, so none under 2.5 are counted here.", source: "U.S. Geological Survey, ANSS Comprehensive Earthquake Catalog." };
}
export function quakeTable(file: QuakeFile, size: number) {
  return table([["date_utc", "magnitude", "county", `reached_${String(size).replace(".", "_")}`, "event_page", "source", "method"], ...file.quakes.map(([date, magnitude, county, id]) => [date, magnitude, file.counties[county], magnitude >= size ? "yes" : "no", `https://earthquake.usgs.gov/earthquakes/eventpage/${id}`, `U.S. Geological Survey, from ${file.release}`, `Every listed earthquake inside Kansas of magnitude ${file.least} or more`])]);
}

export function riverFact(gauge: Gauge, river: River, clear: boolean, reach: number): Fact {
  const { then, now } = river, unit = "cubic feet a second", when = (name: string) => name.startsWith("before") || name.startsWith("since") ? name : `in ${name.replace(" to ", "–")}`, name = `${gauge.river} ${gauge.where}`;
  const full = `${name}: middle flow ${cfs(then.usual)} ${unit} ${when(then.name)}, ${cfs(now.usual)} ${when(now.name)}.`, short = `${name}: ${cfs(then.usual)} ${unit} ${when(then.name)}, ${cfs(now.usual)} ${when(now.name)}.`;
  return { sentence: full.split(/\s+/).length < 20 ? full : short.split(/\s+/).length < 20 ? short : `${gauge.river}, ${gauge.county} County: ${cfs(then.usual)} ${unit} ${when(then.name)}, ${cfs(now.usual)} ${when(now.name)}.`,
    sure: `${clear ? "A steady change that luck rarely matches" : "Luck could make a change this size"} (${Math.abs(river.steady).toFixed(2)}, where luck can reach ${reach.toFixed(2)}). Dams, wells and canals change rivers as well as weather.`, source: "U.S. Geological Survey, National Water Information System. Years run October to September." };
}
export function riverTable(file: RiverFile, gauge: Gauge, flow: Flow, river: River) {
  return table([["gauge", "name", "water_year", "mean_cubic_feet_per_second", "part_compared", "source", "method"], ...flow.map(([year, value]) => [gauge.id, `${gauge.river} ${gauge.where}`, year, value, year >= river.then.from && year <= river.then.to ? river.then.name : year >= river.now.from && year <= river.now.to ? river.now.name : "", `U.S. Geological Survey, ${file.source}, from ${file.release}`, "Only complete water years, October to September. A year that isn't listed was not fully recorded; it is not zero."])]);
}

export function stormFact(file: StormFile, least: Least): Fact {
  const all = decades(file), of = (from: number, level: Least | "weakest") => { const decade = all.find(item => item.from === from)!; return level === "weakest" ? decade.ratings[0] : countIn(decade, level); }, n = (value: number) => value.toLocaleString("en-US");
  return { sentence: least === 0 ? `Kansas recorded ${n(of(1950, "weakest"))} tornadoes of the weakest rating in the 1950s and ${n(of(2000, "weakest"))} in the 2000s.` : `Kansas recorded ${n(of(1950, least))} tornadoes rated ${least} or stronger in the 1950s and ${n(of(2000, least))} in the 2000s.`,
    sure: "This is not a count of what the sky did. Radar and more people now catch weak tornadoes that once went unseen.", source: "NOAA Storm Prediction Center, tornadoes that began in Kansas." };
}
export function stormTable(file: StormFile, least: Least) {
  return table([["year", "rated_0", "rated_1", "rated_2", "rated_3", "rated_4", "rated_5", "not_rated", "counted_here", "counting", "source", "method"], ...file.years.map((year, i) => [file.first + i, ...year, inYear(year, least), least === 0 ? "every tornado" : `rated ${least} or stronger`, `NOAA Storm Prediction Center, ${file.source}`, "Whole tornadoes that began in Kansas, each counted once. Ratings are F before February 2007 and EF after."])]);
}
