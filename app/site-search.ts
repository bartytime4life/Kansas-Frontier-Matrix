// The one search. It reads what was typed as a place, a subject, a year or the name of a page, and puts the answer first.
// Every figure comes from the same released tables as the map and the county pages. No model writes any of it.
import { figures } from "./arrive/figures";
import { standing } from "./arrive/answers";
import { LOOKS, sourceIn } from "./arrive/topics";
import { countyHistory, historyDate } from "./county-history";
import { climateSummary, countyClimate, KANSAS_CLIMATE_SOURCE } from "./kansas-county-climate";
import { COUNTY_PAGES, number, type CountyPage } from "./county-pages";
import { APPROVED_DATASETS, matchDatasets, stem, words, type DatasetSearchEntry } from "./dataset-search";
import { countyPlaces, PLACE_KIND_LABELS, type CountyPlace } from "./kansas-places";
import spots from "./kansas-place-search.generated.json";
import { questionAnswer, townCount } from "./site-answers";
import { SEARCH_TOPICS, type Spot, type Topic } from "./search-topics";
import { pagesFor, SITE_PAGES, type SitePage } from "./site-pages";
import { passedOver, WHERE_IS } from "./site-question";

export type SearchLink = Readonly<{ href: string; label: string }>;
/** What to read first. The first link is the way to all of it. */
export type SearchAnswer = Readonly<{ kind: "place" | "figure" | "page" | "record" | "elsewhere"; title: string; lead: string | null; unit: string | null; text: string; source: string | null; links: readonly SearchLink[]; /** The county whose topics to list. */ county?: string }>;
export type PlaceFound = Readonly<{ href: string; title: string; about: string }>;
export type SiteSearch = Readonly<{
  /** What was typed. */ said: string; /** What was looked for: the same, or with a misspelled subject put right. */ term: string; answer: SearchAnswer | null; /** True when every word was understood and nothing that was asked is passed over, so the answer is to the question and not only near it. */ sure: boolean; /** True when the question as a whole was answered, and not only its place, subject and year. */ whole: boolean; places: readonly PlaceFound[]; pages: readonly SitePage[];
  records: readonly DatasetSearchEntry[]; recordCount: number; data: readonly SearchLink[];
  /** A place spelled nearly like the words typed. */ meant: string | null; /** Nothing was found, so the page may show the results for `meant` instead. */ nothing: boolean;
}>;
export const MOST_TYPED = 80;
export const RECORDS_PAGE = 40;
const SHORT = 4;

/** A subject people ask for: the words for it, its section on a county page and, where the map can show it, its topic there. */
type Subject = Readonly<{ words: string; /** Words that only belong to it beside one of its own. */ beside?: string; section: string; name: string; /** What the map says, where it reads the figures live or has none of its own. */ live?: string; map?: readonly [topic: string, shown: string]; page?: string }>;
const SUBJECTS: readonly Subject[] = [
  { words: "oil petroleum", beside: "well drill drilling drilled hole", section: "county-topic-ground", name: "oil wells", map: ["ground", "deep"], page: "/labs/black-gold" },
  { words: "wheat", beside: "harvest crop bushel yield farm grain", section: "county-crops", name: "wheat", map: ["farms", "wheat"], page: "/labs/harvest-since-1866" },
  { words: "corn maize", beside: "harvest crop bushel yield farm grain", section: "county-crops", name: "corn", map: ["farms", "corn"], page: "/labs/harvest-since-1866" },
  { words: "soybean soy", beside: "harvest crop bushel yield farm grain", section: "county-crops", name: "soybeans", map: ["farms", "soybeans"], page: "/labs/harvest-since-1866" },
  { words: "crop sorghum milo harvest", section: "county-crops", name: "crops", page: "/labs/harvest-since-1866" },
  { words: "cattle cow beef livestock feedlot", section: "county-cattle", name: "cattle", map: ["farms", "cattle"] },
  { words: "farm farmland farming agriculture", section: "county-farms", name: "farms" },
  { words: "population people resident", section: "county-population", name: "people", map: ["people", "people"] },
  { words: "job employment employer work", beside: "farm farming", section: "county-jobs", name: "jobs", map: ["people", "jobs"] },
  { words: "housing home house construction", beside: "built build", section: "county-housing", name: "new homes", map: ["people", "homes"] },
  { words: "age older elderly senior 65", beside: "over than", section: "county-age", name: "ages" },
  { words: "income poverty earning wage poor earn", section: "county-income", name: "income" },
  { words: "insurance uninsured", section: "county-insurance", name: "health insurance" },
  { words: "rain rainfall precipitation", section: "county-climate", name: "rain", map: ["weather", "rain"] },
  { words: "climate temperature warming heat", section: "county-climate", name: "warmth", map: ["weather", "warmth"] },
  { words: "groundwater aquifer ogallala well", section: "county-groundwater", name: "groundwater", map: ["water", "levels"] },
  { words: "streamflow flow", section: "county-rivers", name: "river flow", map: ["water", "flow"] },
  { words: "earthquake quake seismic", section: "county-earthquakes", name: "earthquakes", map: ["ground", "quakes"], page: "/labs/earthquakes" },
  { words: "tornado storm hail", section: "county-storms", name: "storms", page: "/labs/tornado-season" },
  { words: "drought", section: "county-climate", name: "drought", map: ["water", "drought"], page: "/labs/county-drought", live: "The map shows this week’s U.S. Drought Monitor, county by county." },
  { words: "smoke smoky", section: "county-climate", name: "smoke", map: ["weather", "smoke"], live: "The map shows the smoke drawn over Kansas in the past 24 hours." },
  { words: "weather warning forecast alert", section: "weather", name: "weather", map: ["weather", "now"], live: "The latest airport temperatures and National Weather Service warnings." },
  { words: "water river", section: "water", name: "water", map: ["water", "now"], live: "The rivers at their gauges right now. Drought, river flow and wells are one press away." },
  { words: "border boundary boundaries", section: "county-history", name: "borders", map: ["history", "borders"] },
];
/** Common words of questions, so that no typing slip is seen in them: "died" is not a deed, and "least" is not "last". */
const EVERYDAY = "least same close declined raise raises raised settled lose foot pounds call called died dies death dead kill killed hurt fell lived drown lost build largest employer moved speak spoken cost worth paid pays born grew named".split(" ");
/** Words that ask, rather than name anything. */
const FILLER = new Set("see fell lived hit hits a an and about are at average be been by can change changed compare could count counties county data did do does each every find for from get go gone got grew grow growing grown had happen happened has have her here his history how i if in is it its kansa kansas ks last latest level list live lives living long many map me median most much my near nearest nearby new now number of on or our output per please production rate record share percent percentage should show since so tell than that the them there these they this to today tomorrow tonight total town city us versus very vs was water we were what when where which who why will with would year years you your".split(" "));

/** Towns named by an everyday word. */
const WORD_TOWNS = new Set("admire agenda beaver bison buffalo burden burns cedar climax coats colony countryside enterprise gas gem glade green gypsum haven highland hope hunter independence liberal liberty mentor mission monument paradise park partridge peck plains protection radium ransom reading reserve rock severance soldier speed stark sterling sycamore tribune walnut wayside".split(" "));
/** Those that are typed for the thing itself more often than for the town. */
const THINGS = new Set("beaver bison buffalo cedar gas green gypsum highland park partridge plains protection radium reading reserve rock soldier speed sycamore walnut".split(" ")), ANIMALS = /^(?:beaver|bison|buffalo|partridge)$/;
const COUNTED = /^(?:population|people|residents?|census)$/, NAMES_IT = /^(?:kansas|ks|city|town)$/, ENDS = /^(?:|\d{4}|and|or|versus|vs|in|on|during|since|last|this|than|compared|kansas|ks|city|town)$/;
const SKY = /^(?:weather|forecast|rain|rainfall|snow|snowfall)$/, DID = /^(?:located|have|get|gets|grow|grown|lost|gained|founded|settled|named|incorporated|established)$/;
const isSubject = (word: string) => SUBJECTS.some(subject => subject.words.split(" ").includes(stem(word)));
/** "The speed of a tornado", "the price of gas" and "a herd of bison" name no town. "In Speed", "Gas, Kansas", "the population of Gas" and "Hays and Liberal" do. */
function isTown(typed: readonly string[], at: number, used: ReadonlySet<number>): boolean {
  const word = typed[at], [one, before, after, later] = [typed[at - 2] ?? "", typed[at - 1] ?? "", typed[at + 1] ?? "", typed[at + 2] ?? ""]; if (!WORD_TOWNS.has(word)) return true;
  const asked = /^(?:is|was|does|did|has)$/.test(before), beside = /^(?:and|or|versus|vs|with|than)$/.test(before) && used.has(at - 2);
  // "Where is Gas" and "what county is Gas in" end there, and "is gas produced here" goes on.
  if (THINGS.has(word)) return at === 0 || asked ? after === "" || NAMES_IT.test(after) || SKY.test(after) || COUNTED.test(after) && !ANIMALS.test(word) || asked && (DID.test(after) || after === "in" && later === "" || after === "a" && /^(?:city|town)$/.test(later))
    : ENDS.test(after) && (beside || /^(?:in|near|around|outside|between|compare)$/.test(before) || COUNTED.test(before) || SKY.test(before) || /^(?:of|for)$/.test(before) && (COUNTED.test(one) || SKY.test(one) || /^(?:city|town|outside|north|south|east|west)$/.test(one)));
  if (beside || asked || /^(?:in|near|around|outside|within|from|to|at|of|between|compare)$/.test(before) || NAMES_IT.test(after)) return true;
  // "Population for Liberal" and "rainfall Independence", and at the start "Liberal population" but not "liberal arts".
  if (at > 0) return before === "for" ? isSubject(one) || COUNTED.test(one) || /^(?:data|facts|figures?|history|map|numbers?|records?|\d{4})$/.test(one) : (isSubject(before) || COUNTED.test(before)) && ENDS.test(after);
  return ENDS.test(after) || isSubject(after) || COUNTED.test(after) || FILLER.has(after) && !/^(?:of|from|for|per|production)$/.test(after);
}

/** "Buffalo population", "history of Plains" and "tell me about Liberal" may mean the town. Search shows it where nothing else was found, and the chat does not say so. */
function maybeTown(term: string): Found | null {
  const typed = words(term), name = typed.find(word => WORD_TOWNS.has(word) && word !== "gas");
  return name && typed.length <= 4 && typed.every(word => word === name || (FILLER.has(word) || COUNTED.test(word) || /^(?:tell|visit|founded)$/.test(word)) && !/^(?:many|much|number|per|see|can)$/.test(word)) ? places().get(name)?.find(item => item.kind === "town") ?? null : null;
}

type Town = Readonly<{ kind: "town"; name: string; county: CountyPage; place: CountyPlace; people: number }>;
type Found = Town | Readonly<{ kind: "county"; name: string; county: CountyPage; people: number }>;
let named: Map<string, Found[]> | undefined;
const key = (name: string) => words(name).map(word => word === "saint" ? "st" : word).join(" ");
/** Every county and every place the census counted, by name. The one with the most people comes first. */
function places() {
  if (named) return named;
  named = new Map();
  const add = (name: string, found: Found) => { const at = key(name); named!.set(at, [...named!.get(at) ?? [], found].sort((a, b) => b.people - a.people)); };
  for (const county of COUNTY_PAGES) {
    add(county.name.replace(/ County$/, ""), { kind: "county", name: county.name, county, people: county.population.value });
    for (const place of countyPlaces(county.fips)) if (place.latest) add(place.name, { kind: "town", name: place.name, county, place, people: place.latest[1] });
  }
  return named;
}

type Asked = Readonly<{ places: readonly Found[]; subject: Subject | null; year: number | null; /** Words that are none of these. */ left: readonly string[]; /** The words of places with a longer name: in "Fort Scott" nobody asks for forts. */ names: readonly string[];
  /** The question with # for each place: " how many people live in # ". */ said: string; /** The town of that name, where a county was taken and the word "county" was not typed. */ town: Town | null }>;
/** Takes the words apart: names of places first, then a year, then a subject. */
export function readSearch(term: string): Asked {
  const typed = words(term).map(word => word === "saint" ? "st" : word), known = places(), found: Found[] = [], used = new Set<number>(), starts = new Set<number>(), names: string[] = []; let town: Town | null = null, stream: string | null = null;
  for (let size = Math.min(4, typed.length); size > 0; size--) for (let at = 0; at + size <= typed.length; at++) {
    if (typed.slice(at, at + size).some((_, i) => used.has(at + i))) continue;
    const options = known.get(typed.slice(at, at + size).join(" ")), next = typed[at + size];
    if (!options) continue;
    // "Wichita" is the city, "Wichita County" the county. A name that is also a subject, or an everyday word, is only a place with "county" after it.
    const county = /^(?:county|co)$/.test(next ?? "") ? options.find(item => item.kind === "county") : undefined;
    // "The Neosho River" is not Neosho County, and "the Fall River" is not the town.
    const last = typed[at + size - 1], along = !county && (/^(?:river|creek)$/.test(next ?? "") ? size + 1 : typed[at - 1] === "the" && last === "river" ? size : 0);
    if (along) { stream ??= typed.slice(at, at + along).join(" "); continue; }
    if (!county && size === 1 && !isTown(typed, at, used)) continue;
    if (!county && size === 1 && (FILLER.has(typed[at]) || SUBJECTS.some(subject => subject.words.split(" ").includes(stem(typed[at]))))) continue;
    if (size > 1) names.push(...typed.slice(at, at + size));
    found.push(county ?? options[0]); starts.add(at); for (let i = at; i < at + size + (county ? 1 : 0); i++) used.add(i);
    if (!county && options[0].kind === "county") town ??= options.find((item): item is Town => item.kind === "town") ?? null;
  }
  const rest = typed.filter((_, at) => !used.has(at)), year = rest.map(Number).find(value => Number.isInteger(value) && value >= 1850 && value <= 2100) ?? null;
  // The subject that leaves the fewest words unread: "farm jobs" are jobs.
  const unread = (item: Subject) => rest.filter(word => !`${item.words} ${item.beside ?? ""}`.split(" ").includes(stem(word))).length;
  const subject = SUBJECTS.filter(item => rest.some(word => item.words.split(" ").includes(stem(word)))).sort((a, b) => unread(a) - unread(b) || Number(a.name === "people") - Number(b.name === "people"))[0] ?? null;
  const said = new Set([...(subject && subject.name !== "people" ? ["people", "resident"] : []), ...(subject?.words.split(" ") ?? []), ...(subject?.beside?.split(" ") ?? [])]);
  // The Kansas River is a river, not all of Kansas.
  if (rest.some((word, at) => word === "kansas" && /^rivers?$/.test(rest[at + 1] ?? ""))) stream = "kansas river";
  return { places: found, subject, year, names, town, said: ` ${typed.flatMap((word, at) => used.has(at) ? starts.has(at) ? ["#"] : [] : [word]).join(" ")} `, left: stream ? [stream] : rest.filter(word => word !== String(year) && !FILLER.has(word) && !FILLER.has(stem(word)) && !said.has(stem(word))) };
}

const stems = (text: string) => words(text).map(stem);
let phrases: { topic: Topic; say: string[] }[] | undefined;
type Everyday = Readonly<{ topic: Topic; /** The words of it that were typed. */ say: readonly string[]; /** How many they are. */ size: number; /** The places named, apart from the topic's own words. */ places: readonly Found[]; /** True when nothing else was typed but places, years, subjects and small words. */ whole: boolean }>;
/** The everyday topic whose words were all typed, in any order. The one with the most words wins. */
export function everyday(term: string): Everyday | null {
  phrases ??= SEARCH_TOPICS.flatMap(topic => topic.says.map(say => ({ topic, say: stems(say) }))).sort((a, b) => b.say.length - a.say.length);
  const { names } = readSearch(term), known = places();
  // "Hays" is a town, not hay, and a town's own name is no topic.
  const typed = words(term), free = typed.filter(word => !names.includes(word) && (stem(word) === word || !known.has(word))).map(stem);
  const found = known.has(key(term)) && !phrases.some(({ say }) => say.join(" ") === key(term)) ? undefined : phrases.find(({ topic, say }) => say.every(word => free.includes(word)) && (!topic.only || topic.only.test(term)));
  if (!found) return null;
  const rest = readSearch(typed.filter(word => !found.say.includes(stem(word))).join(" "));
  return { topic: found.topic, say: found.say, size: found.say.length, places: rest.places, whole: !rest.left.length };
}
/** The middle of a town. A county is as good as its largest town. */
function spotOf(found: Found): Spot {
  const county = found.county.name.replace(/ County$/, ""), towns = (spots as [string, string, string, number, number, number][]).filter(row => row[2] === county).sort((a, b) => b[5] - a[5]);
  const town = (found.kind === "town" && towns.find(row => row[0] === found.name)) || towns[0];
  return { name: town?.[0] ?? found.county.name, county: found.county.name, slug: found.county.slug, at: town ? [town[3], town[4]] : found.county.center };
}
function topicAnswer({ topic, places: [found] }: Everyday): SearchAnswer {
  const near = found && topic.near?.(spotOf(found)), own = found && !near ? [{ href: `/counties/${found.county.slug}`, label: `Open ${found.county.name}` }] : [];
  return { kind: topic.elsewhere ? "elsewhere" : "page", title: topic.title, lead: null, unit: null, text: topic.text, source: topic.source ?? null, links: [...(near ? [near] : []), ...topic.links.filter(link => !near || link.href.split("&c=")[0] !== near.href.split("&c=")[0]), ...own].slice(0, 3) };
}

/** "When was Topeka founded": the site has the day each county was created, and no town's. */
function founding(found: Found): SearchAnswer {
  const { county } = found, town = found.kind === "town", created = historyDate(countyHistory(county.fips)!.created);
  return { kind: town ? "elsewhere" : "figure", title: town ? `We don’t have ${found.name}’s founding date` : `When ${county.name} was created`, lead: town ? null : created, unit: null,
    text: town ? `${county.name}, where it stands, was created ${created}. The Kansas Historical Society has the history of each county and its towns.` : "The day the county was created, in the atlas of county boundaries.",
    source: APPROVED_DATASETS.find(row => row.section === "county-history")!.sources[0].title,
    links: [{ href: `/counties/${county.slug}#county-history`, label: `History of ${county.name}` }, ...(town ? [{ href: "https://www.kansashistory.gov/p/kansas-counties/11304", label: "Kansas Historical Society" }] : []), { href: "/county-family-tree", label: titleOf("/county-family-tree") }] };
}

const titleOf = (href: string) => SITE_PAGES.find(page => page.href === href)!.title;
const capital = (text: string) => text[0].toUpperCase() + text.slice(1), small = (text: string) => text[0].toLowerCase() + text.slice(1);
const mapOf = (subject: Subject | null, county: CountyPage | null, year: number | null = null) => {
  const next = new URLSearchParams();
  if (subject?.map) { next.set("topic", subject.map[0]); next.set("show", subject.map[1]); if (year) next.set("year", String(year)); }
  if (county) next.set("place", county.slug);
  return `/kansas?${next}`;
};

/** What the 105 counties may be added up to, or averaged, where no table has the state's own figure. */
const TOGETHER: Readonly<Record<string, "sum" | "average">> = { cattle: "sum", jobs: "sum", rain: "average" };
/** The figure for one county, or for all of Kansas, in the year asked for or the newest one. */
function figure(subject: Subject, county: CountyPage | null, asked: number | null): SearchAnswer | null {
  const shown = subject.map?.[1], table = shown ? figures().tables[shown] : undefined, look = shown ? LOOKS[shown] : undefined;
  if (subject.map && subject.live) return { kind: "figure", title: `${capital(subject.name)} in ${county?.name ?? "Kansas"}`, lead: null, unit: null, text: subject.live, source: null,
    links: [{ href: mapOf(subject, county), label: "See it on the map" }, ...(county ? [{ href: `/counties/${county.slug}`, label: `Open ${county.name}` }] : subject.page ? [{ href: subject.page, label: titleOf(subject.page) }] : [])] };
  if (!subject.map || !table || !look) return null;
  const rows = Object.entries(table.by), known = table.years.map((_, at) => rows.filter(([, row]) => row[at] !== null).length);
  const wanted = asked === null ? table.years.findLastIndex((_, at) => known[at] >= (shown === "levels" ? 20 : 40)) : table.years.indexOf(asked);
  const missing = asked !== null && wanted < 0, at = missing ? table.years.length - 1 : wanted, year = table.years[at];
  const picture: SearchLink = { href: mapOf(subject, county, at === table.years.length - 1 ? null : year), label: "See it on the map" };
  const runs = (newest: number | null) => `These records run from ${table.years[0]} to ${table.years.at(-1)}.${asked! > table.years.at(-1)! && newest !== null ? ` In ${table.years.at(-1)} it was ${small(look.say(newest))}.` : ""}`;
  const base = { kind: "figure", unit: `${county ? look.basis : look.basis.replace("in the county", "in Kansas")}, ${year}`, source: sourceIn(look, year).source } as const;
  if (county) {
    const links = [{ href: `/counties/${county.slug}#${subject.section}`, label: `More on ${subject.name} in ${county.name}` }, picture], value = table.by[county.fips][at], title = `${look.label} in ${county.name}`;
    if (missing || value === null) return { ...base, title, lead: "No figure", unit: missing ? `for ${asked}` : `for ${year}`, text: missing ? runs(value) : look.after && year > look.after.year ? look.after.none : "Nothing was published for this county that year. That does not mean zero.", links };
    return { ...base, title, lead: look.say(value), text: [standing(county.fips, { shown: shown!, table, at }), shown === "quakes" && asked === null ? APPROVED_DATASETS.find(row => row.section === subject.section)!.fact(county.fips) : null].filter(Boolean).join(" "), links };
  }
  const links = [picture, ...(subject.page ? [{ href: subject.page, label: titleOf(subject.page) }] : [])], title = `${look.label} in Kansas`, together = table.state ? undefined : TOGETHER[shown!];
  const all = (i: number) => { const row = rows.map(([, own]) => own[i]), sum = row.reduce<number>((total, value) => total + (value ?? 0), 0); return table.state ? table.state[i] : !together || row.includes(null) ? null : together === "sum" ? sum : sum / row.length; };
  if (missing) return { ...base, title, lead: "No figure", unit: `for ${asked}`, text: runs(all(table.years.length - 1)), links };
  const order = rows.flatMap(([fips, row]) => row[at] === null ? [] : [[fips, row[at]!] as const]).sort((a, b) => (shown === "levels" ? a[1] - b[1] : b[1] - a[1]));
  const top = order[0], tied = order.filter(([, value]) => value === top?.[1]).length, name = COUNTY_PAGES.find(item => item.fips === top?.[0])?.name, state = all(at);
  const first = top && tied === 1 && look.most && shown !== "warmth" ? `${name} ${look.most}: ${look.say(top[1])}.` : "Pick a county on the map to see its figure.";
  const usual = () => KANSAS_CLIMATE_SOURCE.normalsPeriod.join(" to "), how = shown === "people" && year < 1900 ? "This adds up the counties on file. The census counted some people elsewhere in Kansas too. " : together === "sum" ? state === null ? "Not every county has a figure for that year, so they are not added up. " : "This adds up the 105 counties. "
    : together === "average" ? `This is the plain average of the 105 counties. ${asked === null ? `In a usual year, from ${usual()}, it is ${look.say(COUNTY_PAGES.reduce((sum, { fips }) => sum + climateSummary(countyClimate(fips)!).normalPrecip, 0) / COUNTY_PAGES.length)}. ` : ""}` : "";
  return { ...base, title, lead: state === null ? null : together === "sum" ? `${number(state)} ${look.unit}` : look.say(state), text: `${how}${first}`, links };
}

function placeAnswer(found: Found): SearchAnswer {
  const { county } = found, open = { href: `/counties/${county.slug}`, label: `Open ${county.name}` }, map = { href: mapOf(null, county), label: "See it on the map" };
  if (found.kind === "county") {
    const { value, year } = county.population, history = matchDatasets(county.name).find(row => row.id === `county:${county.fips}`);
    return { kind: "place", title: county.name, lead: `${number(value)} people`, unit: `Census estimate, ${year}`, text: history?.summary ?? "", source: "U.S. Census Bureau; Newberry Library Atlas of Historical County Boundaries", links: [open, map], county: county.slug };
  }
  const { place } = found, [year, value] = place.latest!, peak = place.peak;
  return { kind: "place", title: place.name, lead: `${number(value)} people`, unit: `Census count, ${year}`, source: "U.S. Census Bureau",
    text: `${PLACE_KIND_LABELS[place.kind]} in ${county.name}.${peak && peak[0] !== year ? ` It had the most people in ${peak[0]}: ${number(peak[1])}.` : ""}`, links: [open, map], county: county.slug };
}

const pageAnswer = (page: SitePage): SearchAnswer => ({ kind: "page", title: page.title, lead: null, unit: null, text: page.about, source: null, links: [{ href: page.href, label: `Open ${page.title}` }] });
/** For hail and other storms: the page on the tornado season has none of them. */
const STORMS: SearchAnswer = { kind: "page", title: "Storms on record", lead: null, unit: null, text: "Each county’s page counts its tornadoes, hail, wind, floods and winter storms, and names the worst. Early years recorded fewer kinds of storm.", source: null,
  links: [{ href: "/counties?by=hail#county-atlas", label: "Hail records in every county" }, { href: "/counties", label: "Choose a county" }, { href: "/datasets?set=storms", label: "Download the storm records" }] };
const recordAnswer = (row: DatasetSearchEntry): SearchAnswer => ({ kind: "record", title: row.title, lead: null, unit: row.place, text: row.summary, source: row.sources.map(source => source.title).join("; "), links: [{ href: row.href, label: `Open it on the ${COUNTY_PAGES.find(county => row.href.startsWith(`/counties/${county.slug}#`))?.name ?? "county"} page` }] });

/** How many letters must change to turn one word into the other, counted up to three. */
export function apart(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return Math.min(row[b.length], 3);
}
/** The words typed with one misspelled place put right, or null when no place is within `most` letters. */
function nearest(term: string, most: number): string | null {
  const typed = words(term), names = [...places()].map(([name, [first]]) => ({ name, first }));
  let best: { off: number; people: number; text: string } | null = null;
  for (let size = Math.min(3, typed.length); size > 0; size--) for (let at = 0; at + size <= typed.length; at++) {
    const said = typed.slice(at, at + size).join(" "), room = Math.min(most, said.length > 7 ? 2 : said.length > 4 ? 1 : 0);
    if (room) for (const { name, first } of names) {
      const off = apart(said, name);
      if (off > 0 && off <= room && (!best || off < best.off || (off === best.off && first.people > best.people))) best = { off, people: first.people, text: [...typed.slice(0, at), first.kind === "county" ? first.name.replace(/ County$/, "") : first.name, ...typed.slice(at + size).filter(word => word !== "county")].join(" ") };
    }
  }
  return best?.text ?? null;
}

let known: Set<string> | undefined, subjectWords: string[] | undefined;
/** The words typed with a misspelled subject put right ("wheet" is wheat), or null. Only for a word the site uses nowhere, one letter off. */
function respelled(term: string): string | null {
  known ??= new Set([...FILLER, ...EVERYDAY, ...[...places().keys()].flatMap(name => name.split(" ")), ...SITE_PAGES.flatMap(page => stems(`${page.title} ${page.about}`))]);
  subjectWords ??= [...new Set([...SUBJECTS.flatMap(subject => subject.words.split(" ")), ...SEARCH_TOPICS.flatMap(topic => topic.says.flatMap(stems))])].filter(word => word.length > 3);
  let changed = false;
  const typed = words(term).map(word => {
    const own = stem(word); if (own.length < 4 || /\d/.test(own) || known!.has(word) || known!.has(own) || subjectWords!.includes(own) || matchDatasets(word).length) return word;
    const room = own.length > 7 ? 2 : 1, best = subjectWords!.map(want => ({ want, off: apart(own, want) })).filter(({ want, off }) => off <= room && want[0] === own[0]).sort((a, b) => a.off - b.off)[0];
    // A town one letter off has the first claim: "Pittsberg" is a place.
    if (!best || [...places().keys()].some(name => apart(word, name) <= Math.min(best.off, 1))) return word;
    changed = true; return best.want;
  });
  return changed ? typed.join(" ") : null;
}

const same = (a: string, b: string) => { const plain = (text: string) => words(text).filter(word => word !== "the").map(stem).join(" "); return plain(a) === plain(b); };

/** Everything one search shows. `listed` asks for one page of the full list of records instead of the first few. */
export function siteSearch(typed: string, listed: number | null = null, now = Date.now()): SiteSearch {
  const term = typed.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, MOST_TYPED);
  if (!words(term).length) return { said: term, term, answer: null, sure: false, whole: false, places: [], pages: [], records: [], recordCount: 0, data: [], meant: null, nothing: true };
  const fixed = respelled(term); if (fixed) return { ...siteSearch(fixed, listed, now), said: term };
  const exact = matchDatasets(term), typedWords = words(term), everydayWords = everyday(term);
  // "Coal Valley" and "School Creek" are names. Only the very words of a topic come before them.
  const record = exact.some(row => (row.kind === "place" || row.kind === "water") && (key(row.title) === key(term) || (typedWords.length > 1 && words(row.title).join(" ").startsWith(typedWords.join(" ")))));
  const topic = record && everydayWords?.size !== typedWords.length ? null : everydayWords; if (topic?.topic.as && topic.whole) return { ...siteSearch([topic.topic.as, ...topic.places.map(found => found.name)].join(" "), null, now), said: term, term, records: [], recordCount: 0 };
  const asked = readSearch(term), { subject, left } = asked, [first, second] = asked.places, clear = !left.length;
  // "Last year" is the year before this one, even while its figures are not out. Of a drought it asks whether there was one.
  const ago = subject?.name === "drought" || / the last year /.test(asked.said) ? null : / last year /.test(asked.said) ? 1 : / this year /.test(asked.said) ? 0 : null, year = asked.year ?? (ago === null ? null : new Date(now).getUTCFullYear() - ago);
  const useful = words(term).map(stem).filter(word => !FILLER.has(word)), sought = / (?:river|creek)$/.test(left[0] ?? "") ? left[0] : term, phrase = words(sought).join(" ");
  // Rows whose name starts with exactly what was typed come before the rest.
  const matches = (sought !== term ? matchDatasets(sought) : exact.length || !useful.length || left.length ? exact : matchDatasets(useful.join(" "))).map((row, at) => ({ row, at, off: words(row.title).join(" ").startsWith(phrase) ? 0 : 1 })).sort((a, b) => a.off - b.off || a.at - b.at).map(({ row }) => row), named = SITE_PAGES.find(page => page.href !== "/knowledge" && same(page.title, term));
  let pages = pagesFor(term, 5);

  let answer: SearchAnswer | null = questionAnswer(asked.said, { place: first ?? null, places: new Set(asked.places.map(({ county }) => county)).size, subject: subject?.name ?? null, year, left }, now), two: SearchLink | null = null;
  const whole = answer !== null;
  if (first && second && first.county !== second.county) two = { href: `/compare?what=places&county=${first.county.fips}&with=${second.county.fips}`, label: `Compare ${first.county.name} and ${second.county.name}` };
  if (answer) { /* A whole question came first. */ }
  else if (named && !(subject?.map && words(term).length === 1)) answer = pageAnswer(named);
  else if (first && left.length && left.every(word => /^(?:found|founded|created|create|formed|established|settled|incorporated|begin|began|start|started|old)$/.test(word)) && !subject) answer = founding(first);
  // Everyday words come before a subject when they say more than its name: "wheat prices", "1951 flood".
  else if (topic?.whole && !topic.topic.as && !(subject && clear && topic.size === 1 && !topic.topic.elsewhere)) answer = topicAnswer(topic);
  else if (clear && two) answer = { kind: "page", title: `${first.county.name} and ${second.county.name}`, lead: null, unit: null, text: `${[first, second].some(item => item.kind === "town") ? `Figures are by county: ${[first, second].filter(item => item.kind === "town").map(item => `${item.name} is in ${item.county.name}`).join(", and ")}.` : "See the two side by side, with the same figures for each."}`, source: null, links: [two, ...asked.places.slice(0, 2).map(({ county }) => ({ href: `/counties/${county.slug}`, label: `Open ${county.name}` }))] };
  else if (clear && first?.kind === "town" && year === null && subject?.section === "county-population") answer = placeAnswer(first);
  else if (clear && subject && !(subject.live && year !== null && subject.name !== "water")) {
    // A year asks for the yearly record of the rivers, not for how they run today.
    answer = figure(subject.name === "water" && year !== null ? SUBJECTS.find(item => item.name === "river flow")! : subject, first?.county ?? null, year);
    // Without a drawing on the map, the county's own fact answers. It is about the newest year, so not when another was asked for.
    if (!answer && first && year === null) {
      const set = APPROVED_DATASETS.find(row => row.section === subject.section)!, text = set.fact(first.county.fips);
      if (text) answer = { kind: "figure", title: `${set.topic} in ${first.county.name}`, lead: null, unit: null, text, source: set.sources.map(source => source.title).join("; "), links: [{ href: `/counties/${first.county.slug}#${subject.section}`, label: `More on ${subject.name} in ${first.county.name}` }] };
    }
    if (!answer && !first && year === null && subject.page) answer = subject.name === "storms" && !/ tornado/.test(asked.said) ? STORMS : pageAnswer(SITE_PAGES.find(page => page.href === subject.page)!);
  } else if (clear && first && year === null) answer = placeAnswer(first);
  // A county's or a town's own card answers a question about its people or about where it is, and nothing else that was asked.
  let sure = answer !== null && (answer.kind !== "place" || subject?.section === "county-population" || words(term).length <= 3 || WHERE_IS.test(asked.said));
  // Then a page named so, a record named so, a dataset, and last a page that only mentions the words.
  const inName = (page: SitePage) => useful.every(word => words(page.title).map(stem).some(name => name.startsWith(word)));
  if (!answer && !useful.length) answer = pageAnswer(SITE_PAGES.find(page => page.href === "/kansas")!);
  const starts = (title: string) => words(title).filter(word => word !== "the").join(" ").startsWith(phrase);
  const byName = matches.find(row => ["place", "water", "storm", "disaster"].includes(row.kind) && useful.some(word => words(row.title).map(stem).some(name => name.startsWith(word))));
  // "Kansas River" and "Smoky Hill" begin a river's name, and no page's.
  const rowFirst = left.length > 0 && byName && starts(byName.title) && !pages.some(page => starts(page.title));
  if (!answer && !rowFirst && pages[0] && inName(pages[0]) && !matches.some(row => row.kind !== "topic" && row.kind !== "dataset" && same(row.title, term))) { answer = pageAnswer(pages[0]); sure = words(term).length <= 4; }
  const lead = !answer ? byName : undefined;
  if (lead) answer = recordAnswer(lead);
  if (!answer && topic && !topic.topic.as) { answer = topicAnswer(topic); sure = topic.topic.elsewhere === true; }
  const set = !answer ? matches.find(row => row.kind === "dataset") ?? (clear && !first && year === null ? matchDatasets("").find(row => row.id === `dataset:${subject?.section}`) : undefined) : undefined;
  if (set) answer = { kind: "page", title: set.title.replace(/ dataset$/, ""), lead: null, unit: set.years, text: set.summary, source: set.sources.map(source => source.title).join("; "), links: [{ href: `/datasets?set=${set.id.slice("dataset:county-".length)}`, label: "Download the figures" }, { href: "/counties", label: "Choose a county" }] };
  if (!answer && !pages.length && first && left.length) pages = pagesFor(left.join(" "), 5);
  if (!answer && pages[0]) answer = pageAnswer(pages[0]);
  if (!answer && first) answer = placeAnswer(first);
  const maybe = answer ? null : maybeTown(term); if (maybe) { answer = placeAnswer(maybe); sure = false; }
  // The words that led to a page are answered by it: "how deep is my well" by the page on how deep the wells are.
  sure &&= answer !== null && passedOver(asked.said, answer, { subject: subject?.name ?? null, place: Boolean(first), whole: whole || Boolean(two && answer.links.includes(two)) }, topic && answer.title === topic.topic.title ? topic.say : stems(answer.title)) === null;
  // A town's question may only have its county's figure, and a name without "county" may have meant the town.
  if (answer && first && (answer.kind === "figure" || answer.kind === "place") && answer.title.includes(first.county.name)) {
    const count = asked.town && (answer.kind === "place" || (subject ?? SUBJECTS.find(item => item.name === "people")!).section === "county-population" && / people in |^People in /i.test(answer.title)) ? townCount(asked.town.county, asked.town.name, year) : null;
    const also = first.kind === "town" ? `${first.name} is in ${first.county.name}, and this is for the whole county.` : count ? `The ${asked.town!.place.kind === "city" ? "city" : "place"} of ${asked.town!.name}${asked.town!.county === first.county ? " itself" : `, in ${asked.town!.county.name},`} had ${number(count[1])} people in the ${count[0]} census.` : "";
    if (also) answer = { ...answer, text: `${answer.text} ${also}`.trim() };
  }

  const shownPages = pages.filter(page => !answer?.links.some(link => link.href.split("#")[0] === page.href)).slice(0, SHORT);
  const here = first ? [...new Set([...places().get(key(first.kind === "county" ? first.name.replace(/ County$/, "") : first.name)) ?? []])] : [];
  // Other places by name. Wheat is a crop first, so Wheaton stays out of it.
  const found = subject && !first ? [] : matches.filter(row => (row.kind === "county" || row.kind === "place") && row !== lead && words(row.title).map(stem).some(word => useful.some(want => word.startsWith(want))));
  const title = answer?.kind === "place" ? `${answer.title} ${first?.county.name}` : "";
  const list = [...here.map(item => ({ href: `/counties/${item.county.slug}${item.kind === "town" ? "#county-towns" : ""}`, title: item.name, about: item.kind === "town" ? `${PLACE_KIND_LABELS[item.place.kind]} in ${item.county.name}` : `County, ${number(item.people)} people` })),
    ...found.map(row => ({ href: row.href, title: row.title, about: row.kind === "county" ? "County" : `${row.summary.split(/[. ]*(?:The|listed)/)[0]} in ${row.place.replace(/, Kansas$/, "")}` }))];
  const seen = new Set<string>(), shownPlaces = list.filter(item => { const at = `${item.title} ${item.href.split("#")[0]}`; if (seen.has(at) || `${item.title} ${COUNTY_PAGES.find(county => item.href.split("#")[0] === `/counties/${county.slug}`)?.name}` === title) return false; seen.add(at); return true; }).slice(0, SHORT);
  const records = matches.filter(row => row !== lead && row.kind !== "dataset");
  // The same sentence for each of 105 counties says little, and a county's own page tells its topics better. Both wait behind the count.
  const own = records.filter(row => !["topic", "county", "place"].includes(row.kind)), telling = own.length || records.length > 2 * SHORT ? own : records;
  const sets = new Set([...(subject ? [subject.section] : []), ...matches.filter(row => row.kind === "dataset").map(row => row.id.slice("dataset:".length))]);
  const data = APPROVED_DATASETS.filter(row => sets.has(row.section)).slice(0, 3).map(row => ({ href: `/datasets?set=${row.section.replace("county-", "")}`, label: row.topic }));
  const nothing = !answer && !shownPlaces.length && !records.length && !shownPages.length;
  return { said: term, term, answer, sure, whole, places: shownPlaces, pages: shownPages, records: listed === null ? telling.slice(0, SHORT) : records.slice(listed * RECORDS_PAGE, (listed + 1) * RECORDS_PAGE), recordCount: records.length, data, nothing,
    // "Wheat production" is not Protection, Kansas: once something was found, only a one-letter slip is worth asking about.
    meant: nothing ? nearest(term, 2) : left.length > 0 && !matches.length && !named && !topic ? nearest(term, 1) : null };
}
