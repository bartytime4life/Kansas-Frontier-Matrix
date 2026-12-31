// What a visitor can take away: one sentence for a fact card, and a table of exactly the rows behind it. Pure functions.
import { GROUND_NAMES, plainFeet, shares, specials, type DrillLog } from "./drill-model";
import { deepFinding, deepSureness, kindName, times, UNWRITTEN, type FoundDeep } from "./deep-model";
import { acresWords, mineHead, mineName, roughMiles, type Mine, type NearMine } from "./mine-model";
import { table, words, type Fact } from "./take-table";
import { MONTH_NAMES, monthName, rainIn, result, type Crop, type RainFile, type Study, type Window } from "./rain-model";

export { words, type Fact };

export function drillFact(log: DrillLog, near: string): Fact {
  const top = shares(log).find(item => item.ground !== "unclear"), share = top?.share ?? 0, size = share > 0.999 ? "all" : share > 0.85 ? "nearly all" : share > 0.57 ? "mostly" : share > 0.43 ? "about half" : share > 0.28 ? "about a third" : null;
  const place = near.charAt(0).toLowerCase() + near.slice(1), body = !top ? "" : log.written === 1 ? `, ${GROUND_NAMES[top.ground]}` : size ? `, ${size} ${GROUND_NAMES[top.ground]}` : "";
  const rare = specials(log)[0];
  return {
    sentence: rare ? `A driller ${place} went down ${plainFeet(log.depth)}${log.year ? ` in ${log.year}` : ""} and hit ${rare.kind}${rare.top < 1 ? " at the top" : ` ${plainFeet(rare.top)} down`}.` : `A driller ${place} went down ${plainFeet(log.depth)}${log.year ? ` in ${log.year}` : ""} and logged ${log.written === 1 ? "one layer" : `${log.written} layers`}${body}.`,
    sure: `What one driller saw and wrote down, not a lab test. ${log.gps ? "The hole was placed by GPS." : "The hole's place was worked out from the land survey."}`,
    source: `Kansas Geological Survey, water well record ${log.id.replace(/^wwc5-/, "WWC5 ")}. All Rights Reserved.`,
  };
}
/** The deep hole beside the water well: one sentence, and both holes' rows. */
export function deepFact({ hole, log, miles }: FoundDeep, shallow: DrillLog, near: string): Fact {
  const place = near.charAt(0).toLowerCase() + near.slice(1), many = times(hole.depth, shallow.depth), rare = specials(log)[0];
  return { sentence: `${kindName(hole)} ${place}: ${plainFeet(hole.depth)} deep${rare ? `, with ${rare.kind} ${plainFeet(rare.top)} down` : many >= 2 ? `, about ${many.toLocaleString("en-US")} times the nearest water well` : ""}.`, sure: `${deepFinding({ hole, log }, shallow.depth)} ${deepSureness(hole, miles)}`, source: `Kansas Geological Survey, oil and gas well record ${hole.id}, and water well record ${shallow.id.replace(/^wwc5-/, "WWC5 ")}. All Rights Reserved.` };
}
export function deepTable({ hole, log }: FoundDeep, shallow: DrillLog, editions: Readonly<{ deep: string; shallow: string }>) {
  return table([["hole", "record", "year", "longitude", "latitude", "kind_of_hole", "state_code", "total_depth_feet", "top_feet", "bottom_feet", "bottom_is", "words_or_named_layer", "record_page", "source", "source_edition", "method"],
    ...shallow.layers.filter(layer => layer.words !== null).map(layer => ["water well", shallow.id, shallow.year, shallow.lon, shallow.lat, "water well", "", shallow.depth, layer.top, layer.bottom, "recorded", layer.words, shallow.link, "Kansas Geological Survey, WWC5 (https://www.kgs.ku.edu/). All Rights Reserved.", editions.shallow, "The nearest well log to the chosen spot, in the driller's words."]),
    ...log.layers.map(layer => ["deep hole", hole.id, hole.year, hole.lon, hole.lat, `${hole.kind}${hole.plugged ? ", plugged" : ""}`, hole.code, hole.depth, layer.top, layer.bottom, layer.open ? "where the next name starts" : layer.words === UNWRITTEN ? "" : "recorded", layer.words === UNWRITTEN ? "not recorded" : layer.words, hole.link, "Kansas Geological Survey, oil and gas wells and rock tops (https://www.kgs.ku.edu/). All Rights Reserved.", editions.deep, "The nearest recorded hole deeper than that water well. Only the names many holes share are kept; the state's record has the rest."])]);
}
export function mineFact(mine: Mine): Fact {
  const [top, floor] = mine.room, high = floor - top;
  return { sentence: mine.id === "salt" ? "At Hutchinson, miners dig salt 635 feet under the ground." : mine.id === "coal" ? "The deepest shaft to the coal near Pittsburg went down 285 feet." : `A lead and zinc mine near Treece had a room ${plainFeet(high)} high, 428 feet down.`, sure: `${mine.more}${mine.old ? " Old mines are dangerous: stay out of them." : ""} ${mine.sure}`, source: `${mine.source}.` };
}
export function mineTable(mine: Mine) {
  return table([["mine", "town", "year_of_source", "top_feet", "bottom_feet", "what_is_there", "source", "source_page", "method"], ...mine.log.layers.map(layer => [mine.name, mine.town, mine.year, layer.top, layer.bottom, layer.words === UNWRITTEN ? "not recorded" : layer.words, mine.source, mine.link, mine.sure])]);
}
type Flat = Exclude<NearMine, { kind: "built" }>;
export const MINE_SOURCES = { outline: { name: "Kansas Department of Health and Environment, map of underground coal mines from before 1977", link: "https://maps.kdhe.ks.gov/kdhe_doe/rest/services/BER/Mining_viewer_public/MapServer/3" }, mark: { name: "Kansas Geological Survey, Quarries and Mines", link: "https://services2.arcgis.com/ZOdjAzAQ2B0f85zi/arcgis/rest/services/Quarries_and_Mines/FeatureServer/0" } } as const;
export function landFact(near: Flat, place: string): Fact {
  const at = place.charAt(0).toLowerCase() + place.slice(1), name = mineName(near);
  return { sentence: near.kind === "outline" ? `${name.charAt(0).toUpperCase() + name.slice(1)} lies under ${acresWords(near.acres)} ${at}.` : `The state lists ${name} ${at}.`, sure: "Its depth is not recorded. Old mines are dangerous: stay out of them.", source: `${MINE_SOURCES[near.kind].name}.${near.kind === "mark" ? " All Rights Reserved." : ""}` };
}
export function landTable(near: Flat, place: string, date: string) {
  return table([["near", "what", "acres", "depth_feet", "distance_from_spot", "state_of_the_mine", "source", "source_page", "source_date", "method"], [place, mineHead(near).replace(/^There is | near here\.$/g, ""), near.kind === "outline" ? near.acres : "", "not recorded", roughMiles(near.miles), near.kind === "outline" ? "old, worked before 1977" : near.state === "working" ? "listed as active" : near.state === "left" ? "listed as abandoned" : "not recorded", MINE_SOURCES[near.kind].name, MINE_SOURCES[near.kind].link, date, "Exact places are left out on purpose. Distances are rounded to a mile."]]);
}
export function drillTable(log: DrillLog, edition: string, water: number | null = null) {
  return table([["record", "year", "longitude", "latitude", "location_from", "layer", "top_feet", "bottom_feet", "drillers_words", "first_material_named", "second_material_named", "water_stood_at_feet", "record_page", "source", "source_edition", "method"],
    ...log.layers.filter(layer => layer.words !== null).map((layer, i) => [log.id, log.year, log.lon, log.lat, log.gps ? "GPS" : "land survey", i + 1, layer.top, layer.bottom, layer.words, layer.ground === "unclear" ? "" : GROUND_NAMES[layer.ground], layer.second ? GROUND_NAMES[layer.second] : "", water ?? "", log.link,
      "Kansas Geological Survey, WWC5 (https://www.kgs.ku.edu/). All Rights Reserved.", edition, "The nearest well log to the chosen spot. The words are the driller's; the material columns are read from those words. Where two logged layers overlap, the upper one keeps its feet. The water level is what the driller measured when the well was made."])]);
}

/** The window's months in as few words as stay clear. */
export function shortWindow([from, to]: Window) {
  const before = to < 6 ? " the year before" : ""; if (from === to) return `${monthName(from)}${before}`; return `${monthName(from)} to ${to - from > 11 ? "the next " : ""}${monthName(to)}${before}`;
}
export function rainFact(found: Study, crop: Crop, window: Window, luck: number, tried: number, file: RainFile): Fact {
  const said = result(found, crop, window, luck), start = `Kansas ${crop}, ${file.first}–${file.last}:`, name = shortWindow(window), gap = Math.round(Math.abs(found.gap));
  const clear = `${start} a wet ${name} went with ${gap} ${found.gap >= 0 ? "more" : "fewer"} ${gap === 1 ? "bushel" : "bushels"} an acre`, full = `${clear} than a dry one.`;
  return {
    sentence: said.clear ? words(full) < 20 ? full : `${clear}.` : `${start} ${name} rain shows ${Math.abs(found.match) > luck ? "only a loose link" : "no clear link"} to the harvest.`,
    sure: `Match ${found.match.toFixed(2)}, where 0 is no pattern and 1 a perfect line. Luck alone can reach ${luck.toFixed(2)} after ${tried} ${tried === 1 ? "try" : "tries"}. Rising together doesn't prove cause.`,
    source: "Rain: NOAA nClimDiv. Yields: USDA National Agricultural Statistics Service. Slow change over the years taken out of both.",
  };
}
export function rainTable(file: RainFile & { sources: { rain: string; rainEdition: string; yields: string } }, crop: Crop, window: Window, found: Study) {
  const raw = rainIn(file, window), rank = new Map(found.order.map((year, i) => [year, i + 1])), when = (month: number, year: number) => `${month < 6 ? year - 1 : year}-${String(MONTH_NAMES.indexOf(monthName(month)) + 1).padStart(2, "0")}`;
  return table([["harvest_year", "crop", "rain_from", "rain_to", "rain_inches", "yield_bushels_per_acre", "rain_slow_change_removed", "yield_slow_change_removed", "rank_driest_to_wettest", "third", "rain_source", "rain_edition", "yield_source", "method"],
    ...found.order.map((_, i) => i).map(i => { const year = file.first + i, place = rank.get(i)!; return [year, crop, when(window[0], year), when(window[1], year), Number(raw[i].toFixed(2)), file.yields[crop][i], Number(found.rain[i].toFixed(4)), Number(found.harvest[i].toFixed(4)), place, place <= found.third ? "driest" : place > found.order.length - found.third ? "wettest" : "middle",
      file.sources.rain, file.sources.rainEdition, file.sources.yields, "Whole-state figures. A quadratic trend over the years was taken out of both columns and the average put back; the match is the correlation of the two."]; })]);
}
