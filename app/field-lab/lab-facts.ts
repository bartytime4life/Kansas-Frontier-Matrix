// What a visitor can take away: one sentence for a fact card, and a table of exactly the rows behind it. Pure functions.
import { GROUND_NAMES, plainFeet, shares, specials, type DrillLog } from "./drill-model";
import { deepFinding, deepSureness, kindName, times, UNWRITTEN, type FoundDeep } from "./deep-model";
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
export function deepFact({ hole, miles }: FoundDeep, shallow: DrillLog, near: string): Fact {
  const place = near.charAt(0).toLowerCase() + near.slice(1), many = times(hole.depth, shallow.depth);
  return { sentence: `${kindName(hole)} ${place}: ${plainFeet(hole.depth)} deep${many >= 2 ? `, about ${many.toLocaleString("en-US")} times the nearest water well` : ""}.`, sure: `${deepFinding(hole, shallow.depth)} ${deepSureness(hole, miles)}`, source: `Kansas Geological Survey, oil and gas well record ${hole.id}, and water well record ${shallow.id.replace(/^wwc5-/, "WWC5 ")}. All Rights Reserved.` };
}
export function deepTable({ hole, log }: FoundDeep, shallow: DrillLog, editions: Readonly<{ deep: string; shallow: string }>) {
  return table([["hole", "record", "year", "longitude", "latitude", "kind_of_hole", "state_code", "total_depth_feet", "top_feet", "bottom_feet", "words_or_named_layer", "record_page", "source", "source_edition", "method"],
    ...shallow.layers.filter(layer => layer.words !== null).map(layer => ["water well", shallow.id, shallow.year, shallow.lon, shallow.lat, "water well", "", shallow.depth, layer.top, layer.bottom, layer.words, shallow.link, "Kansas Geological Survey, WWC5 (https://www.kgs.ku.edu/). All Rights Reserved.", editions.shallow, "The nearest well log to the chosen spot, in the driller's words."]),
    ...log.layers.map(layer => ["deep hole", hole.id, hole.year, hole.lon, hole.lat, `${hole.kind}${hole.plugged ? ", plugged" : ""}`, hole.code, hole.depth, layer.top, layer.bottom, layer.words === UNWRITTEN ? "not recorded" : layer.words, hole.link, "Kansas Geological Survey, oil and gas wells (https://www.kgs.ku.edu/). All Rights Reserved.", editions.deep, "The nearest recorded hole deeper than that water well. A named layer is drawn from where its record begins to where the next name begins."])]);
}
export function drillTable(log: DrillLog, edition: string) {
  return table([["record", "year", "longitude", "latitude", "location_from", "layer", "top_feet", "bottom_feet", "drillers_words", "first_material_named", "second_material_named", "record_page", "source", "source_edition", "method"],
    ...log.layers.filter(layer => layer.words !== null).map((layer, i) => [log.id, log.year, log.lon, log.lat, log.gps ? "GPS" : "land survey", i + 1, layer.top, layer.bottom, layer.words, layer.ground === "unclear" ? "" : GROUND_NAMES[layer.ground], layer.second ? GROUND_NAMES[layer.second] : "", log.link,
      "Kansas Geological Survey, WWC5 (https://www.kgs.ku.edu/). All Rights Reserved.", edition, "The nearest well log to the chosen spot. The words are the driller's; the material columns are read from those words. Where two logged layers overlap, the upper one keeps its feet."])]);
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
