// What the model's card says about one county: a large figure, a sentence, the date and the source.
import type { FeatureCollection } from "geojson";
import { kansasTime, readingNear } from "../arrive-model";
import { droughtSentence, flowWords, gaugeReadings, share } from "../county-today";
import { madeOf, waterWords, type CutLog } from "./cuts";
import type { LiveMap } from "./live";
import { LOOKS, sourceIn, type Table, type TopicId } from "./topics";

export type Answer = Readonly<{ lead: string; unit: string; text: string; source: string; href: string; /** For comparing two counties, where that makes sense. */ value: number | null; /** What is happening there right now, said after the county's own fact. */ also?: string }>;
export type Era = Readonly<{ name: string; fips: string | null; start: string; end: string; path: string }>;
export type Facts = Readonly<{
  topic: TopicId | null; shown: string; table: Table | null; at: number; live: LiveMap | null; liveDay: string | null;
  /** The temperatures are more than two hours old. */ stale: boolean; /** The records are still on their way. */ waiting: boolean; near: ReturnType<typeof readingNear>; /** "12 mph from the south", measured with that temperature. */ wind?: string | null; warnings: readonly string[]; alertsKnown: boolean; flow: FeatureCollection | null; gauges: readonly (readonly [string, string])[] | null; feet: number; eras: readonly Era[]; /** The deepest log inside the county on the line that is cut, or null when the line has none there. */ log?: CutLog | null;
}>;
/** The years whose last day shows different county lines from the year before, with the first year and this one. */
/** One checked story of Kansas history, as the model names it: the year it happened, where, and which counties. The whole story is on /kansas-through-time. */
export type Story = Readonly<{ id: string; year: number; when: string; title: string; place: string; fips: readonly string[] }>;
/** The line of years under History: every year the county lines changed, every year with a story, and today. */
export const historyYears = (eras: readonly Pick<Era, "start" | "end" | "path">[], stories: readonly Story[], today: number) => [...new Set([...yearsRedrawn(eras, today), ...stories.map(story => story.year).filter(year => year >= 1855 && year < today)])].sort((a, b) => a - b);
export function yearsRedrawn(eras: readonly Pick<Era, "start" | "end" | "path">[], today: number): number[] {
  const first = 1855, last = Math.max(first, ...eras.map(era => Number(era.end.slice(0, 4)))), drawn = (year: number) => eras.flatMap(era => era.start <= `${year}-12-31` && era.end >= `${year}-12-31` ? [era.path] : []).sort().join("|");
  const years = [first]; for (let year = first + 1, before = drawn(first); year <= last; year++) { const now = drawn(year); if (now !== before) years.push(year); before = now; }
  return [...years, today];
}
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
/** "12.4 million bushels" as the large part and the small part after it. */
const cut = (text: string): [string, string] => { const found = /^([\d.,]+(?: million)?°?%?)\s*(.*)$/.exec(text); return found ? [found[1], found[2]] : [text, ""]; };

/** The records the cut is made of. */
export const WELL_LOGS = { source: "Kansas Geological Survey water well records", href: "https://www.kgs.ku.edu/Magellan/WaterWell/" };
function sourceOf({ topic, shown }: Pick<Facts, "topic" | "shown">): Pick<Answer, "source" | "href"> {
  const look = LOOKS[shown]; if (look) return { source: look.source, href: look.href };
  if (shown === "cut") return WELL_LOGS;
  return topic === "history" ? { source: "Newberry Library, Atlas of Historical County Boundaries", href: "https://digital.newberry.org/ahcb/" } : topic === "ground" ? { source: "U.S. Geological Survey 3D Elevation Program", href: "https://www.usgs.gov/3d-elevation-program" }
    : topic === "water" ? { source: "U.S. Geological Survey river gauges", href: "https://waterdata.usgs.gov/" } : { source: "Aviation Weather Center", href: "https://aviationweather.gov/" };
}

export function answerFor(fips: string, facts: Facts): Answer {
  const { topic, shown, table, at, live, near } = facts, look = LOOKS[shown], own = { value: null, unit: "" };
  if (facts.waiting) return { ...own, lead: "One moment", text: "Getting the latest record.", ...sourceOf(facts) };
  if ((shown === "drought" || shown === "smoke") && !live) return { ...own, lead: "No answer", text: `The ${shown} map isn’t available right now.`, source: look.source, href: look.href };
  if (look && !live && !table) return { ...own, lead: "No answer", text: "These figures didn’t load.", source: look.source, href: look.href };
  if (live) {
    const from = { source: look.source, href: look.href }, when = facts.liveDay ? ` ${facts.liveDay}` : "";
    if (live.kind === "drought") { const county = live.counties[fips]; return { ...own, ...from, lead: county ? look.say(live.values[fips]) : "No answer", text: county ? `${droughtSentence(county)}${when}` : "The county’s outline is missing, so its share can’t be measured." }; }
    const smoke = live.counties[fips]; return { ...own, ...from, lead: look.say(live.values[fips] ?? -1), text: `${smoke ? `Drawn over ${smoke.percent >= 99.95 ? "all" : share(smoke.percent)} of the county in the past 24 hours.` : "Clouds and night can hide smoke from the satellites."}${when}` };
  }
  if (look && table) {
    const value = table.by[fips][at], year = table.years[at], from = sourceIn(look, year);
    const lastKnown = table.years[table.by[fips].findLastIndex(known => known !== null)];
    if (value === null) return { ...own, ...from, lead: "No figure", text: look.after && year > look.after.year ? `${look.after.none}${lastKnown && lastKnown < year ? ` Its last figure is for ${lastKnown}.` : ""}` : `None was published for ${year}. That does not mean zero.` };
    const [lead, unit] = cut(look.say(value)); return { ...from, value, lead, unit, text: [`${look.basis}, ${year}.`, standing(fips, facts), table.notes?.[fips]].filter(Boolean).join(" ") };
  }
  if (topic === "history") {
    if (!facts.eras.length) return { ...own, lead: "No answer", text: "The older maps didn’t load.", ...sourceOf(facts) };
    const drawn = facts.eras.filter(era => era.fips === fips).sort((a, b) => a.start < b.start ? -1 : 1), first = drawn[0]?.start.slice(0, 4), last = drawn.at(-1)?.start.slice(0, 4);
    return { ...own, lead: first ?? "No date", unit: first ? "first on the map" : "", text: first === last ? "Its lines have not moved since." : `Its lines took today’s shape in ${last}, after ${whole.format(drawn.length - 1)} ${drawn.length === 2 ? "change" : "changes"}.`, ...sourceOf(facts) };
  }
  if (shown === "cut") {
    const { log } = facts, made = log && madeOf(log); if (!log) return { ...own, lead: "No log", text: "The line has no driller’s log in this county. Move it north or south.", ...WELL_LOGS };
    return { ...own, lead: whole.format(log.depth), unit: "feet down", text: [`The deepest log on the line here${log.year ? `, from ${log.year}` : ""}${made ? `: ${made}` : ""}.`, waterWords(log)].filter(Boolean).join(" "), ...WELL_LOGS };
  }
  if (topic === "ground") return { ...own, value: facts.feet, lead: whole.format(facts.feet), unit: "feet", text: "The county’s average height above the sea.", ...sourceOf(facts) };
  if (topic === "water") {
    const from = sourceOf(facts), known = facts.flow && facts.gauges ? gaugeReadings(facts.gauges, facts.flow) : [], most = known.find(item => item.value !== null && item.value >= 0);
    if (facts.gauges && !facts.gauges.length) return { ...own, ...from, lead: "No gauge", text: "No river gauge stands in this county." };
    if (!most) return { ...own, ...from, lead: "No reading", text: facts.flow && facts.gauges ? "None of its river gauges gave a flow in the past day. That does not mean the river is dry." : "River readings aren’t available right now." };
    const [lead, unit] = most.value === 0 ? ["No flow", ""] : cut(flowWords(most.value!));
    return { ...from, value: most.value, lead, unit, text: `${most.name}${most.observedAt ? `, at ${kansasTime(Date.parse(most.observedAt))}` : ""}.${known.length > 1 ? ` The most of ${known.length} gauges here.` : ""}` };
  }
  const alerts = facts.warnings.length ? `In force: ${facts.warnings.join(", ")}.` : topic === "weather" && facts.alertsKnown ? "No weather alert names this county." : "";
  return { ...own, lead: near ? `${near.degrees}°` : "No reading", unit: near ? facts.stale ? "at the last report" : "now" : "", text: [near ? `At the ${near.place} airport at ${kansasTime(Date.parse(near.observedAt))}.`.concat(topic === "weather" && facts.wind ? ` Wind ${facts.wind}.` : "") : "No airport near enough has reported a temperature.", alerts].filter(Boolean).join(" "), ...sourceOf(facts) };
}

/** The one fact that sets a county apart, as on its own page (app/county-arrival.generated.json, docs/county-facts.md). */
export type Standout = Readonly<{ show: string; unit: string; sentence: string; kind: string; year?: number | string | null; source: Readonly<{ label: string; section?: string }> }>;
/** The card before any topic is chosen: what sets the county apart, then what is happening there now. An alert comes before the temperature. */
export function standoutFor(fact: Standout, slug: string, facts: Facts): Answer {
  const { near, warnings, waiting, stale } = facts;
  const also = waiting ? "" : [warnings.length ? `In force: ${warnings.join(", ")}.` : "", near ? `${stale ? "At the last report" : "Now"} ${near.degrees}° at the ${near.place} airport, ${kansasTime(Date.parse(near.observedAt))}.` : "No temperature from an airport nearby right now."].filter(Boolean).join(" ");
  return { lead: fact.show, unit: fact.unit, text: fact.sentence, value: null, source: `${fact.source.label}${fact.kind === "rank" && fact.year ? `, ${fact.year}` : ""}`, href: `/counties/${slug}${fact.source.section ? `#${fact.source.section}` : ""}`, also };
}

/** Where the county stands among the others that year, and its share of Kansas. */
export function standing(fips: string, { shown, table, at }: Pick<Facts, "shown" | "table" | "at">): string {
  const look = LOOKS[shown], value = table!.by[fips][at]!, others = Object.values(table!.by).flatMap(row => row[at] === null ? [] : [row[at]!]);
  if (look.after && table!.years[at] > look.after.year) return look.after.more;
  if (look.more && !look.times) return look.more;
  const above = others.filter(other => other > value).length, ties = others.filter(other => other === value).length, state = table!.state?.[at] ?? null, share = state && value > 0 && look.part ? state / value : null;
  const place = value === 0 ? "" : `That is ${above === 0 ? "the most of any county" : `${ordinal(above + 1)} of the ${others.length === 105 ? "105 counties" : `${others.length} counties with a figure`}`}${ties > 1 ? ", shared" : ""}.`;
  return [place, share && share >= 1.5 ? `About 1 in every ${whole.format(Math.round(share))} ${look.part}.` : null, look.more].filter(Boolean).join(" ");
}

/** One plain sentence that sets the second county against the first, or nothing where the two can't be compared. */
export function against(first: { name: string; answer: Answer }, second: { name: string; answer: Answer }, shown: string): string | null {
  const a = first.answer.value, b = second.answer.value; if (a === null || b === null) return null;
  if (LOOKS[shown] && !LOOKS[shown].times) return null;
  if (a === b) return `The two are the same.`; if (Math.min(a, b) <= 0) return null;
  const [more, less, times] = a > b ? [first.name, second.name, a / b] : [second.name, first.name, b / a];
  return times < 1.05 ? "The two are nearly the same." : `${more}’s figure is ${times < 10 ? times.toFixed(1).replace(/\.0$/, "") : whole.format(times)} times ${less}’s.`;
}

/** Two counties with no temperature to compare: what sets each apart, and under it every alert in force in either. */
export function standoutPair(one: { name: string; answer: Answer; warnings: readonly string[] }, two: typeof one): [Answer, Answer] {
  const a = one.answer, b = two.answer, source = a.source === b.source ? {} : { source: `${a.source}; ${b.source}`, href: "/datasets" };
  const also = [one, two].filter(({ warnings }) => warnings.length).map(({ name, warnings }) => `In force in ${name}: ${warnings.join(", ")}.`).join(" ");
  return [{ ...a, ...source, also }, { ...b, text: `${one.name}: ${a.text} ${two.name}: ${b.text}`, also: "" }];
}
