// What a question asks for besides a place, a subject and a year.
//
// "How many people live in the county with the most wheat?" has a subject and no odd word, and still the wheat harvest of Kansas
// is no answer to it. Search may show the nearest figure it has. The chat speaks for itself, so it may only say what was asked.
// Each rule in PARTS is one thing that a question can ask for, with the answers that do say it. docs/site-search.md lists them.
// Every function here reads the words of a question as " how many people live in # ", with a space at both ends. In what
// readSearch() gives, # stands for a named place, so that "Dodge City" and "New Strawn" are not a city and something new.
import { stem } from "./dataset-search";
import type { SearchAnswer } from "./site-search";

const SUPERLATIVE = "(?:(?:second |third |next )?(?:biggest|largest|smallest|tiniest|greatest|highest|lowest|oldest|newest|youngest|hottest|warmest|coldest|coolest|wettest|driest|richest|wealthiest|poorest|best|worst|top|leading)|(?:most|least) [a-z]+|number one)";
const ABOUT = "(?:in|of|for|from|about|near|around|do|does|did|has|have|had|hit|hits|struck|touched|reached|shook)", TOWN = "(?:city|cities|town|towns)";
const THAT_COUNTY = `(?:the )?(?:(?:county|counties) (?:with|that|where|which|whose|having)|${SUPERLATIVE}(?: (?!of |in |any |and |or |than |for |per )[a-z]+){0,2} (?:county|counties))`;
const DESCRIBED = new RegExp(` ${ABOUT} ${THAT_COUNTY} |^ how .* (?:is|are|was|were) ${THAT_COUNTY} `);
/** "The county with the most wheat" and "the largest county" are described and not named, and nothing here looks them up first. */
export const describesCounty = (t: string) => DESCRIBED.test(t);
/** "Since 2000" asks for all the years from then on, not for the year 2000. */
export const sinceYear = (t: string) => / since (?:the )?(?:year )?\d{4} /.test(t);
/** "Which county", "who", "where" and "what is the county with the most" ask for a place, and a figure for the whole state is none. */
export const asksWhichCounty = (t: string) => / (?:(?:which|what) (?:county|counties)|who|whose|where) |^ (?:(?:what|which) (?:is|are|was|were) )?the (?:county|counties) (?:with|that|where) /.test(t);

const GROWN_MOST = / (?:grow|grows|growing|grown|grew) (?:the )?(?:most|least|fastest) (?:$|(?:since|in|over|from|during|between|by|of) )/, CROP = "(?:wheat|corn|soybeans?|soy)";
/** "When did Hays grow the most" asks for the best stretch of years, and a change from one year to another is none. */
export const asksWhenItGrewMost = (t: string) => / (?:when|(?:which|what) (?:years?|decades?)) /.test(t) && GROWN_MOST.test(t);
/** "Has corn grown in Finney County" asks for a change, and "how much corn does it grow" for the harvest. */
export const cropHasGrown = (t: string) => GROWN_MOST.test(t) || new RegExp(` (?:has|have) (?:the |our |kansas )?${CROP}(?: (?!grown )[a-z#]+){0,5} grown `).test(t);

const TOP = { crop: / (?:most|highest|biggest|largest|best|top|peak|record) /, people: / (?:most|highest|biggest|largest|peak|record) /, count: / (?:most|highest|peak|record) /, event: / (?:most|record) /, rain: / (?:most|least|highest|lowest|record) / };
/** "The record low for wheat" asks for the other end of the row. */
export const asksLeast = (t: string) => / (?:least|low|lowest|fewest|smallest|minimum|dry|driest) /.test(t);
/** "When did Smith County have the most people" and "the record for wheat in Reno County" ask for the top of a row of years. Rain has both ends.
 *  Where no place is named, "the most" may ask for a county instead, so there has to be a word about time. */
export function asksPeak(t: string, place: boolean, kind: keyof typeof TOP): boolean {
  if (!TOP[kind].test(t) || / worst /.test(t) || asksLeast(t) && (kind !== "rain" || / (?:most|high|highest|wet|wettest|maximum) /.test(t)) || asksWhichCounty(t) || GROWN_MOST.test(t) || new RegExp(` (?:which|what) (?:kansas )?${TOWN} | most recent | records | record of | on record `).test(t)) return false;
  return / (?:when|years?|ever) /.test(t) || place && (/ the (?:most|least) | record /.test(t) || (kind === "crop" || kind === "people" || kind === "rain") && / (?:highest|lowest|biggest|largest|best|peak) /.test(t));
}

/** What is known about a question: its subject, whether a place was named, and whether site-answers.ts read all of it. */
type Asked = Readonly<{ subject: string | null; place: boolean; whole: boolean }>;
type Part = Readonly<{ asks: string; test: (t: string, asked: Asked) => boolean; /** The answers that do say it. Without this, none does. */ says?: (answer: SearchAnswer, t: string) => boolean; /** Only for an answer made from the place, the subject and the year. */ apart?: true }>;
const RECORD = / record (?!of )/, LEADS = /\b(?:(?:has|had|harvested|approved) the most|touched by the most|ran fullest)\b/;
/** "Where is Hays" and "what county is Hays in", and nothing more. */
export const WHERE_IS = /^ (?:where (?:is|are|was|s) #|(?:which|what) county (?:is|was) #(?: located)?(?: in)?)(?: kansas)? $/;
/** Subjects that count people. */
const PEOPLE: readonly (string | null)[] = ["people", "jobs", "ages", "income", "health insurance"];
/** Subjects that a field grows, and those where the map shows how it is right now, which nobody else here knows better. */
const GROWN_OR_LIVE: readonly (string | null)[] = ["wheat", "corn", "soybeans", "crops", "drought", "smoke", "weather", "water"];
/** Subjects whose figures are for a whole year, where a question may mean one day. */
const BY_THE_YEAR: readonly (string | null)[] = ["rain", "warmth", "storms", "earthquakes", "river flow"];

export const PARTS: readonly Part[] = [
  { asks: "a county that is described", test: describesCounty },
  { asks: "a town that is described", test: t => new RegExp(` ${ABOUT} (?:the )?${SUPERLATIVE} ${TOWN} `).test(t), says: ({ title }) => /^The (?:largest|smallest) city/.test(title) },
  { asks: "all the years since one", test: sinceYear },
  { asks: "a figure for each", test: t => / (?:per|each|every) (?!(?:single )?(?:year|spring|summer|fall|winter) )[a-z#]+ | an? (?:day|week|month|hour|acre|square) /.test(t) },
  { asks: "an average", test: t => / (?:average|averages|averaged|usual|usually|normal|normally|typical|typically|mean|median) /.test(t),
    says: ({ title, unit, text }, t) => /^Warmth /.test(title) ? / (?:than|above|below|from) (?:the |its |their )?(?:average|usual|normal) /.test(t) : /\b(?:usual|average|median|middle)\b/i.test(`${title} ${unit}`) || /\bmedian\b/.test(text) },
  { asks: "a share", test: t => / (?:percent|percentage|proportion|fraction|share|ratio) /.test(t), says: ({ lead, unit, text }) => `${lead} ${unit} ${text}`.includes("%") },
  { asks: "how many, or how much", test: (t, { subject }) => / how many /.test(t) || / how much /.test(t) && subject !== "drought" && subject !== "smoke", says: ({ lead, unit, text }) => lead !== null || unit !== null || /\d/.test(text) },
  { asks: "how many wells, or how much water is in them", test: (t, { subject }) => subject === "groundwater" && / how (?:many (?:[a-z]+ ){0,2}wells|much (?:ground ?)?water) /.test(t), apart: true },
  { asks: "a number of people", test: (t, { subject }) => / how many (?:people|residents|families) /.test(t) && subject !== null && !PEOPLE.includes(subject) },
  { asks: "whether someone can", test: t => /^ (?:can|could|may) (?:i|we|you|they|it|people|farmers|anyone|someone) (?!(?:please |also )?(?:see|find|get|look|tell|show|give|help|download|read|compare|ask) )/.test(t) },
  { asks: "the harvest from an acre", test: t => / yields? /.test(t), says: ({ title }) => !/^(?:Wheat|Corn|Soybeans) /.test(title) },
  { asks: "feedlots", test: t => / feed ?(?:lots?|yards?) /.test(t) },
  { asks: "all homes, or what one costs", test: (t, { subject }) => subject === "new homes" && /^ (?:how|what|which|where|who|when|is|are|do|does|did|can) /.test(t) && !/ (?:new|newly|built|build|building|constructed|construction|permits?|approved) /.test(t) },
  { asks: "only the new ones", test: (t, { subject }) => / new /.test(t) && subject !== null && subject !== "new homes" },
  { asks: "a day", test: (t, { subject }) => / (?:today|tonight|tomorrow|now) /.test(t) && BY_THE_YEAR.includes(subject), says: ({ unit }) => unit === null },
  { asks: "the county that leads", test: (t, { subject, place }) => !place && subject !== null && asksWhichCounty(t) && / most /.test(t), says: ({ title, text }) => LEADS.test(text) || /^The (?:county with the most|largest city)/.test(title) },
  { asks: "a change", test: (t, { subject }) => / chang(?:e|es|ed|ing) /.test(t) || GROWN_MOST.test(t) || / (?:growing|grown|grew) /.test(t) && subject !== null && !GROWN_OR_LIVE.includes(subject), says: ({ unit }) => / against the 1960s/.test(unit ?? ""), apart: true },
  { asks: "when people settled", test: t => / settled /.test(t), apart: true },
  { asks: "who", test: t => / (?:who|whose) /.test(t), says: ({ text }, t) => / most /.test(t) && LEADS.test(text), apart: true },
  // A town's card names its county. A county's own card does not say where the county is.
  { asks: "where", test: t => / where | (?:which|what) county (?:is|was) # /.test(t), says: ({ kind, title, text }, t) => kind === "place" ? WHERE_IS.test(t) && !/ County$/.test(title) : LEADS.test(text), apart: true },
  { asks: "when", test: t => / (?:when|(?:which|what) year) /.test(t), says: ({ title }) => title.startsWith("When "), apart: true },
  { asks: "how long", test: t => / how long /.test(t), says: ({ title }) => title.startsWith("The last big drought") },
  { asks: "what kind, or what people do", test: t => / what (?:kinds?|types?|sorts?|jobs|work|people|homes|houses|farms) | what (?:do|does|did|can) [a-z# ]*(?:people|residents|folks|farmers|you|i|we) | list /.test(t), apart: true },
  { asks: "the most of all years", test: (t, { place }) => place && / most (?!recent )/.test(t) || RECORD.test(t), apart: true },
  { asks: "which town, or how many", test: t => new RegExp(` (?:which|what|how many) (?:kansas )?${TOWN} | how many (?:kansas )?counties `).test(t), apart: true },
  { asks: "the nearest one", test: t => / (?:nearest|closest) /.test(t), apart: true },
];

/** What no page answers by being shown, unless its card says it: "when was the most snow" is not settled by the page on winter storms. */
export const PAGE_PARTS: readonly Part[] = [
  { asks: "a county or a town that is described", test: t => describesCounty(t) || new RegExp(` ${ABOUT} (?:the )?${SUPERLATIVE} ${TOWN} `).test(t) },
  { asks: "how many", test: t => / how many /.test(t), says: ({ text }, t) => / (?:die|died|dead|deaths?|killed) /.test(t) && /\b(?:killed|died|deaths)\b/.test(text) },
  // "The site has no lake levels" does answer how much water is in a lake.
  { asks: "how much, how long or how big", test: t => / how (?:much|long|far|big|large|tall|high|old|fast|deep|wide|heavy|often) /.test(t), says: ({ text }, t) => / how much /.test(t) && /\bhas no\b/.test(text) },
  { asks: "an average", test: t => / (?:average|averages|usual|usually|normal|normally|typical|typically|mean|median) /.test(t), says: ({ text }) => /\b(?:average|usual|median|middle)\b/.test(text) },
  { asks: "a share", test: t => / (?:percent|percentage|proportion|fraction|ratio) /.test(t), says: ({ text }) => text.includes("%") },
  { asks: "when", test: t => / (?:when|(?:which|what) (?:years?|decades?|months?|days?|dates?)) /.test(t), says: ({ title, text }) => /\b(?:1[5-9]|20)\d\d\b|\bWhen\b/.test(`${title} ${text}`) },
  { asks: "the most, the first or the last", test: t => new RegExp(` ${SUPERLATIVE} | (?:most|least|first) | record (?:for|in|high|low|year) | last (?!(?:[a-z0-9]+ )?(?:years?|months?|weeks?|decades?|century) )`).test(t), says: ({ text }) => /\b(?:most|highest|largest)\b/.test(text) },
  { asks: "which one", test: t => new RegExp(` (?:who|whose) | (?:which|what) (?:kansas )?(?:${TOWN}|county|counties) `).test(t), says: ({ text }) => /\bcounties that\b/.test(text) },
  { asks: "what kind", test: t => / (?:kinds?|types?|sorts?) /.test(t) },
];

/** What a question asks for that its answer does not say, or null when the answer fits. `found` are the stems of the words that led to a page:
 *  who asks how deep the wells are has come to the page on that. */
export function passedOver(t: string, answer: SearchAnswer, asked: Asked, found: readonly string[] = []): string | null {
  const founder = / who (?:founded|started|created|settled) /.test(t), page = answer.kind === "page" || answer.kind === "record";
  if (answer.kind === "elsewhere" && !founder || page && asked.whole) return null;
  const said = page ? ` ${t.trim().split(" ").filter(word => !found.includes(stem(word))).join(" ")} ` : t;
  return (page ? PAGE_PARTS : PARTS).find(part => !(part.apart && asked.whole) && part.test(said, asked) && !part.says?.(answer, said))?.asks ?? null;
}
