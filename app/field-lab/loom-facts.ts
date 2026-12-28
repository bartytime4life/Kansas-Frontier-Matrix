// The Loom's fact card and download: one sentence, and exactly the rows behind it.
import { when, type Finding, type Place, type Thing, type Weave } from "./loom-model";
import { table, words, type Fact } from "./take-table";
import data from "./loom.generated.json";

export function loomFact(place: Place, a: Thing, b: Thing, { threads, match }: Weave, found: Finding, reach: number, tried: number): Fact {
  const span = a.clock === "year" ? `${threads[0].at}–${threads.at(-1)!.at}` : "2020–2025", start = `${place.name}, ${span}:`, share = `${start} in ${found.top} ${a.clock}s of unusually high ${a.short}, ${b.short} beat ${b.many ? "their" : "its"} ${a.clock === "month" ? "usual" : "trend"} in ${found.above}.`;
  const plain = `${start} ${a.short} and ${b.short} ${!found.clear ? "show no clear link" : match > 0 ? "rose together" : "went opposite ways"}.`;
  return { sentence: found.clear && words(share) < 20 ? share : plain, sure: `Match ${match.toFixed(2).replace("-", "−")}, where 0 is no link and 1 or −1 is perfect. Luck alone can reach ${reach.toFixed(2)} after ${tried} ${tried === 1 ? "test" : "tests"}. A link isn’t a cause.`, source: `${a.source}${a.source === b.source ? "" : `; ${b.source}`}. ${a.clock === "year" ? "Slow change taken out of both." : "The usual season taken out of both."}` };
}
export function loomTable(place: Place, a: Thing, b: Thing, { threads }: Weave, file: string) {
  const name = (thing: Thing) => `${thing.name} (${thing.unit})`, out = a.clock === "year" ? "slow change removed" : "season removed", value = (thing: Thing, x: number) => thing.id === "well" ? 0 - x : x, by = (thing: Thing) => `${thing.how} ${place.things[thing.id].at ? `Measured at ${place.things[thing.id].at}. ` : ""}${thing.source}`;
  return table([[a.clock, "place", name(a), name(b), `${a.name}, ${out}`, `${b.name}, ${out}`, `${a.name}, place from 0 lowest to 1 highest`, `${b.name}, place from 0 lowest to 1 highest`, "first_source", "second_source", "file", "method"], ...threads.map(thread => [when(a.clock, thread.at), place.name, value(a, thread.a), value(b, thread.b), Number(thread.aLeft.toFixed(4)), Number(thread.bLeft.toFixed(4)), Number(thread.aPlace.toFixed(4)), Number(thread.bPlace.toFixed(4)), by(a), by(b), `https://kansasfrontiermatrix.com${file}`, `Only ${a.clock}s with both. ${a.clock === "year" ? "A quadratic trend was taken out of each column" : "Each month was set against the average of the same month"}; the match is the correlation of the two places. A well's higher place means water nearer the surface.`])]);
}
type Towns = typeof data.towns;
export const inHundred = (part: number, whole: number) => Math.round(part / whole * 100);
export function townsFact({ digits, first, last }: Towns): Fact {
  const all = digits.reduce((sum, count) => sum + count, 0); return { sentence: `Of ${all.toLocaleString("en-US")} census counts of Kansas towns, ${inHundred(digits[0], all)} in 100 start with 1 and ${inHundred(digits[8], all)} with 9.`, sure: `Every counted town at each census, ${first} to ${last}. One town is counted at many censuses, so these are not all separate.`, source: "U.S. Census Bureau, in Kansas places v1. The pattern is known as Benford’s law." };
}
export function townsTable({ digits, latest, first, last }: Towns) {
  const all = digits.reduce((sum, count) => sum + count, 0), now = latest.reduce((sum, count) => sum + count, 0);
  return table([["first_digit", "counts", "percent", `counts_${last}`, `percent_${last}`, "percent_expected_by_benfords_law", "source", "method"], ...digits.map((count, i) => [i + 1, count, Number((count / all * 100).toFixed(2)), latest[i], Number((latest[i] / now * 100).toFixed(2)), Number((Math.log10(1 + 1 / (i + 1)) * 100).toFixed(2)), "https://kansasfrontiermatrix.com/data/kansas-places/v1/place_population.csv", `Every census count of a Kansas town above zero, ${first} to ${last}`])]);
}
