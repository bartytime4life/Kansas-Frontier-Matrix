// Which sections a county has, under the six topics of the model. A section without data for this county is left out.
import { countyHistory } from "../county-history";
import { countyStorms } from "../kansas-county-storms";
import { countyQuakes } from "../kansas-county-earthquakes";
import { countyFarms } from "../kansas-county-farms";
import { countyPlaces } from "../kansas-places";
import { countyWater } from "../kansas-watersheds";
import { countyFlowGauges } from "../kansas-river-flow";
import { countyGroundwater } from "../kansas-groundwater";
import { countyCrops } from "../kansas-county-crops";
import { countyCattle } from "../kansas-county-cattle";
import { countyIncome } from "../kansas-county-income";
import { countyInsurance } from "../kansas-county-insurance";
import { countyPopulation } from "../kansas-county-population";
import { countyAge } from "../kansas-county-age";
import { countyJobs } from "../kansas-county-jobs";
import { countyClimate } from "../kansas-county-climate";
import type { PickTopic } from "../county-picks";

type Section = readonly [id: string, words: string, has: (fips: string) => unknown];
export const COUNTY_TOPICS: Readonly<Record<PickTopic, readonly Section[]>> = {
  weather: [["county-climate", "climate since 1895", countyClimate], ["county-storms", "storm history", countyStorms]],
  water: [["county-water", "streams and gauges", countyWater], ["county-rivers", "river flow", fips => countyFlowGauges(fips).length], ["county-groundwater", "groundwater", countyGroundwater]],
  farms: [["county-farms", "farms", countyFarms], ["county-crops", "crops", countyCrops], ["county-cattle", "cattle", fips => countyCattle(fips)?.latest]],
  people: [["county-population", "population", countyPopulation], ["county-age", "ages", countyAge], ["county-towns", "towns", fips => countyPlaces(fips).length], ["county-glance", "a census survey", () => true], ["county-jobs", "jobs", countyJobs], ["county-housing", "new homes", () => true], ["county-income", "income", countyIncome], ["county-insurance", "health insurance", countyInsurance]],
  ground: [["county-earthquakes", "earthquakes", countyQuakes], ["county-wells", "water wells", () => true], ["county-bridges", "bridges", () => true], ["county-map", "a map", () => true]],
  history: [["county-history", "borders, census counts", countyHistory]],
};
export const topicSections = (topic: PickTopic, fips: string) => COUNTY_TOPICS[topic].filter(([, , has]) => Boolean(has(fips)));
/** "Farms, crops and cattle" */
export function topicHolds(topic: PickTopic, fips: string) {
  const words: string[] = topicSections(topic, fips).map(([, name]) => name); if (topic === "history") words.push("stories");
  const text = words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
  return text[0].toUpperCase() + text.slice(1);
}
