// Place, topic and time, and the address that remembers them. Pure, so it can be tested on its own.
import { TOPICS, topicOf, type TopicId } from "./topics";

/** What the model shows. A null year is the latest one, so a kept link moves on when new figures come out. */
export type Shown = Readonly<{ picked: string | null; other: string | null; topic: TopicId | null; shown: string; year: number | null }>;
export const START: Shown = { picked: null, other: null, topic: null, shown: "now", year: null };
type County = Readonly<{ fips: string; slug: string }>;

export function fromAddress(search: string, counties: readonly County[]): Shown {
  const asked = new URLSearchParams(search), topic = topicOf(asked.get("topic")), place = (name: string) => counties.find(item => item.slug === asked.get(name))?.fips ?? null;
  const options = (topic?.options ?? ["now"]) as readonly string[], shown = asked.get("show"), year = Number(asked.get("year")), picked = place("place"), other = place("with");
  return { picked, other: picked && other !== picked ? other : null, topic: topic?.id ?? null, shown: shown && options.includes(shown) ? shown : options[0], year: Number.isInteger(year) && year > 1800 && year < 2200 ? year : null };
}
/** "/topics#water" was a list of subjects. The browser carries the part after # here, and the model opens the topic that holds it. */
const SUBJECTS: Readonly<Record<string, TopicId>> = { weather: "weather", disaster: "weather", sky: "weather", water: "water", groundwater: "water", agriculture: "farms", people: "people", government: "people", places: "people", geology: "ground", terrain: "ground", ecology: "ground", flora: "ground", fauna: "ground", land: "ground", history: "history" };
export const subjectAddress = (hash: string) => { const subject = hash.replace(/^#/, ""); return Object.hasOwn(SUBJECTS, subject) ? `?topic=${SUBJECTS[subject]}` : null; };
/** The part after the path, with its question mark, or nothing for the plain model. */
export function toAddress({ picked, other, topic, shown, year }: Shown, counties: readonly County[]): string {
  const next = new URLSearchParams(), slug = (fips: string | null) => counties.find(item => item.fips === fips)?.slug;
  if (topic) next.set("topic", topic);
  if (topic && shown !== TOPICS.find(item => item.id === topic)!.options[0]) next.set("show", shown);
  if (topic && year !== null) next.set("year", String(year));
  if (picked && slug(picked)) next.set("place", slug(picked)!);
  if (picked && other && slug(other)) next.set("with", slug(other)!);
  return next.size ? `?${next}` : "";
}
