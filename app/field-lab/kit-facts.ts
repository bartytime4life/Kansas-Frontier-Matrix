// The fact cards and downloads of the Field Kit. They say each time that the measurement was made at home.
import { table, type Fact } from "./take-table";
import { latitudeFrom, milesPerDegree, softEdge, type Earth, type Reading, type Try } from "./shadow-model";
import { FAINTEST, limitOf, PATTERNS, type Count, type PatternId, type Star } from "./stars-model";
import { townOf, type KitTown } from "./kit-store";

const whole = (value: number) => Math.round(value).toLocaleString("en-US");
const made = (example: boolean) => example ? "Example, not measured." : "Measured at home.";
export const milesOff = (read: Reading, town: KitTown) => (read.lat - town.lat) * milesPerDegree(town.lat);
export function shadowFact(read: Reading, town: KitTown, tries: number, example: boolean): Fact {
  const miles = Math.round(Math.abs(milesOff(read, town)));
  return { sentence: `A stick\u2019s shadow near ${town.name}, Kansas put us at ${read.lat.toFixed(1)}\u00b0 north, ${miles < 1 ? "less than a mile" : `${whole(miles)} ${miles === 1 ? "mile" : "miles"}`} off.`,
    sure: `${made(example)} ${tries === 1 ? "One try" : `${tries} tries together`} could be off by about ${whole(read.off * milesPerDegree(read.lat))} miles either way. This is a lesson, not a survey.`, source: "Sun: NOAA solar equations. Towns: U.S. Census Bureau and Geographic Names." };
}
export function shadowTable(tries: readonly Try[], read: Reading, example: boolean) {
  return table([["day", "nearest_town", "town_latitude", "stick_inches", "shadow_inches", "latitude_from_shadow", "soft_edge_inches", "middle_of_all_tries", "could_be_off_degrees", "source", "method"], ...tries.map(item => { const town = townOf(item.town)!; return [item.date, town.name, town.lat, item.stick, item.shadow, Number(latitudeFrom(item, town.lon).toFixed(3)), Number(softEdge(item.stick, item.shadow).toFixed(2)), Number(read.lat.toFixed(3)), Number(read.off.toFixed(3)), example ? "example, calculated and not measured" : "measured at home by a visitor", "90 degrees, less the sun's height at its highest, plus how far north the sun stood that day (NOAA solar equations), with the bending of light by air taken out"]; })]);
}
export function earthFact(earth: Earth, a: KitTown, b: KitTown, example: boolean): Fact {
  return { sentence: `Two shadows, near ${a.name} and ${b.name}, Kansas, made the Earth ${whole(Math.round(earth.around! / 100) * 100)} miles around.`, sure: `${made(example)} It could be anywhere from ${whole(Math.round(earth.low! / 100) * 100)} to ${whole(Math.round(earth.high! / 100) * 100)} miles. The real distance through the poles is about 24,860.`, source: "The method is Eratosthenes\u2019, from more than 2,200 years ago. Sun: NOAA solar equations." };
}
export function starFact(stars: readonly Star[], id: PatternId, seen: number, example: boolean): Fact {
  const limit = limitOf(stars, seen), { inside } = PATTERNS[id];
  return { sentence: `We counted ${seen} ${seen === 1 ? "star" : "stars"} ${inside}. ${limit.beyond ? "A dark sky." : `Under a dark sky there are at least ${stars.length}.`}`, sure: `${made(example)} ${limit.beyond ? `Our list stops at magnitude ${FAINTEST}, so this sky shows fainter stars than it can measure.` : `That is a sky where stars fainter than about magnitude ${limit.to.toFixed(1)} are lost.`} Eyes, haze and the moon change a count.`, source: "Stars: Hipparcos catalog, brightest 2,851." };
}
export function starTable(stars: readonly Star[], id: PatternId, counts: readonly Count[], seen: number, example: boolean) {
  return table([["star_brightest_first", "right_ascension", "declination", "magnitude", "in_a_count_of_this_many", "pattern", "counts_made", "source", "method"], ...stars.map((star, i) => [i + 1, star.ra, star.dec, Number(star.mag.toFixed(2)), i < seen ? "yes" : "no", PATTERNS[id].name, counts.map(item => `${item.date}: ${item.seen}`).join("; "), `Hipparcos catalog; ${example ? "the count is an example, not measured" : "the counts were made at home by a visitor"}`, "Stars inside the corners, corners left out. Stars closer than 4 arc minutes are joined, with their light added."])]);
}
