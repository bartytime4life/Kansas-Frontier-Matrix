// The one search. It reads what was typed as a place, a subject, a year or the name of a page, and puts the answer first.
// Every figure comes from the same released tables as the map and the county pages. No model writes any of it.
import { figures } from "./arrive/figures";
import { standing } from "./arrive/answers";
import { LOOKS, sourceIn } from "./arrive/topics";
import { COUNTY_PAGES, number, type CountyPage } from "./county-pages";
import { APPROVED_DATASETS, matchDatasets, stem, words, type DatasetSearchEntry } from "./dataset-search";
import { countyPlaces, PLACE_KIND_LABELS, type CountyPlace } from "./kansas-places";
import { pagesFor, SITE_PAGES, type SitePage } from "./site-pages";

export type SearchLink = Readonly<{ href: string; label: string }>;
/** What to read first. The first link is the way to all of it. */
export type SearchAnswer = Readonly<{ kind: "place" | "figure" | "page" | "record"; title: string; lead: string | null; unit: string | null; text: string; source: string | null; links: readonly SearchLink[]; /** The county whose topics to list. */ county?: string }>;
export type PlaceFound = Readonly<{ href: string; title: string; about: string }>;
export type SiteSearch = Readonly<{
  term: string; answer: SearchAnswer | null; places: readonly PlaceFound[]; pages: readonly SitePage[];
  records: readonly DatasetSearchEntry[]; recordCount: number; data: readonly SearchLink[];
  /** A place spelled nearly like the words typed. */ meant: string | null; /** Nothing was found, so the page may show the results for `meant` instead. */ nothing: boolean;
}>;
export const MOST_TYPED = 80;
export const RECORDS_PAGE = 40;
const SHORT = 4;

/** A subject people ask for: the words for it, its section on a county page and, where the map can show it, its topic there. */
type Subject = Readonly<{ words: string; section: string; name: string; /** What the map says, where it reads the figures live or has none of its own. */ live?: string; map?: readonly [topic: string, shown: string]; page?: string }>;
const SUBJECTS: readonly Subject[] = [
  { words: "wheat", section: "county-crops", name: "wheat", map: ["farms", "wheat"], page: "/labs/harvest-since-1866" },
  { words: "corn maize", section: "county-crops", name: "corn", map: ["farms", "corn"], page: "/labs/harvest-since-1866" },
  { words: "soybean soy", section: "county-crops", name: "soybeans", map: ["farms", "soybeans"], page: "/labs/harvest-since-1866" },
  { words: "crop sorghum milo harvest", section: "county-crops", name: "crops", page: "/labs/harvest-since-1866" },
  { words: "cattle cow beef livestock feedlot", section: "county-cattle", name: "cattle", map: ["farms", "cattle"] },
  { words: "farm farmland farming agriculture", section: "county-farms", name: "farms" },
  { words: "population people resident", section: "county-population", name: "people", map: ["people", "people"] },
  { words: "job employment employer work", section: "county-jobs", name: "jobs", map: ["people", "jobs"] },
  { words: "housing home house construction", section: "county-housing", name: "new homes", map: ["people", "homes"] },
  { words: "age older elderly senior", section: "county-age", name: "ages" },
  { words: "income poverty earning wage", section: "county-income", name: "income" },
  { words: "insurance uninsured", section: "county-insurance", name: "health insurance" },
  { words: "rain rainfall precipitation", section: "county-climate", name: "rain", map: ["weather", "rain"] },
  { words: "climate temperature warming heat", section: "county-climate", name: "warmth", map: ["weather", "warmth"] },
  { words: "groundwater aquifer ogallala well", section: "county-groundwater", name: "groundwater", map: ["water", "levels"] },
  { words: "streamflow flow", section: "county-rivers", name: "river flow", map: ["water", "flow"] },
  { words: "earthquake quake seismic", section: "county-earthquakes", name: "earthquakes", map: ["ground", "quakes"], page: "/labs/earthquakes" },
  { words: "tornado storm hail", section: "county-storms", name: "storms", page: "/labs/tornado-season" },
  { words: "drought", section: "county-climate", name: "drought", map: ["water", "drought"], page: "/labs/county-drought", live: "The map shows this week’s U.S. Drought Monitor, county by county." },
  { words: "smoke", section: "county-climate", name: "smoke", map: ["weather", "smoke"], live: "The map shows the smoke drawn over Kansas in the past 24 hours." },
  { words: "weather warning forecast alert", section: "weather", name: "weather", map: ["weather", "now"], live: "The latest airport temperatures and National Weather Service warnings." },
  { words: "water river", section: "water", name: "water", map: ["water", "now"], live: "The rivers at their gauges right now. Drought, river flow and wells are one press away." },
  { words: "border boundary boundaries", section: "county-history", name: "borders", map: ["history", "borders"] },
];
/** Words that ask, rather than name anything. */
const FILLER = new Set("a an and about are at by can compare count counties county data did do does each every find for from had has have history how in is kansa kansas ks last latest level list live lives living long many map me most much near new now number of on or output per production record show since the there to today total town city versus vs was water were what when where which who with year years".split(" "));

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

type Asked = Readonly<{ places: readonly Found[]; subject: Subject | null; year: number | null; /** Words that are none of these. */ left: readonly string[] }>;
/** Takes the words apart: names of places first, then a year, then a subject. */
export function readSearch(term: string): Asked {
  const typed = words(term).map(word => word === "saint" ? "st" : word), known = places(), found: Found[] = [], used = new Set<number>();
  for (let size = Math.min(4, typed.length); size > 0; size--) for (let at = 0; at + size <= typed.length; at++) {
    if (typed.slice(at, at + size).some((_, i) => used.has(at + i))) continue;
    const options = known.get(typed.slice(at, at + size).join(" ")), next = typed[at + size];
    if (!options) continue;
    // "Wichita" is the city, "Wichita County" the county. A name that is also a subject, or an everyday word, is only a place with "county" after it.
    const county = /^(?:county|co)$/.test(next ?? "") ? options.find(item => item.kind === "county") : undefined;
    if (!county && size === 1 && (FILLER.has(typed[at]) || SUBJECTS.some(subject => subject.words.split(" ").includes(stem(typed[at]))))) continue;
    found.push(county ?? options[0]); for (let i = at; i < at + size + (county ? 1 : 0); i++) used.add(i);
  }
  const rest = typed.filter((_, at) => !used.has(at)), year = rest.map(Number).find(value => Number.isInteger(value) && value >= 1850 && value <= 2100) ?? null;
  const subject = SUBJECTS.find(item => rest.some(word => item.words.split(" ").includes(stem(word)))) ?? null;
  const said = new Set(subject?.words.split(" "));
  // The Kansas River is a river, not all of Kansas.
  const river = rest.some((word, at) => word === "kansas" && /^rivers?$/.test(rest[at + 1] ?? ""));
  return { places: found, subject, year, left: river ? ["kansas river"] : rest.filter(word => word !== String(year) && !FILLER.has(word) && !FILLER.has(stem(word)) && !said.has(stem(word))) };
}

const titleOf = (href: string) => SITE_PAGES.find(page => page.href === href)!.title;
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
const mapOf = (subject: Subject | null, county: CountyPage | null, year: number | null = null) => {
  const next = new URLSearchParams();
  if (subject?.map) { next.set("topic", subject.map[0]); next.set("show", subject.map[1]); if (year) next.set("year", String(year)); }
  if (county) next.set("place", county.slug);
  return `/kansas?${next}`;
};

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
  const base = { kind: "figure", unit: `${county ? look.basis : look.basis.replace("in the county", "in Kansas")}, ${year}`, source: sourceIn(look, year).source } as const;
  if (county) {
    const links = [{ href: `/counties/${county.slug}#${subject.section}`, label: `More on ${subject.name} in ${county.name}` }, picture], value = table.by[county.fips][at], title = `${look.label} in ${county.name}`;
    if (missing || value === null) return { ...base, title, lead: "No figure", unit: missing ? `for ${asked}` : `for ${year}`, text: missing ? `These records run from ${table.years[0]} to ${table.years.at(-1)}.` : look.after && year > look.after.year ? look.after.none : "Nothing was published for this county that year. That does not mean zero.", links };
    return { ...base, title, lead: look.say(value), text: standing(county.fips, { shown: shown!, table, at }), links };
  }
  const links = [picture, ...(subject.page ? [{ href: subject.page, label: titleOf(subject.page) }] : [])], title = `${look.label} in Kansas`;
  if (missing) return { ...base, title, lead: "No figure", unit: `for ${asked}`, text: `These records run from ${table.years[0]} to ${table.years.at(-1)}.`, links };
  const order = rows.flatMap(([fips, row]) => row[at] === null ? [] : [[fips, row[at]!] as const]).sort((a, b) => (shown === "levels" ? a[1] - b[1] : b[1] - a[1]));
  const top = order[0], tied = order.filter(([, value]) => value === top?.[1]).length, name = COUNTY_PAGES.find(item => item.fips === top?.[0])?.name, state = table.state?.[at] ?? null;
  const first = top && tied === 1 && look.most && shown !== "warmth" ? `${name} ${look.most}: ${look.say(top[1])}.` : "Pick a county on the map to see its figure.";
  return state === null ? { ...base, title, lead: null, text: first, links } : { ...base, title, lead: look.say(state), text: first, links };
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

const same = (a: string, b: string) => { const plain = (text: string) => words(text).filter(word => word !== "the").map(stem).join(" "); return plain(a) === plain(b); };

/** Everything one search shows. `listed` asks for one page of the full list of records instead of the first few. */
export function siteSearch(typed: string, listed: number | null = null): SiteSearch {
  const term = typed.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, MOST_TYPED);
  if (!words(term).length) return { term, answer: null, places: [], pages: [], records: [], recordCount: 0, data: [], meant: null, nothing: true };
  const asked = readSearch(term), { subject, year, left } = asked, [first, second] = asked.places, clear = !left.length;
  const useful = words(term).map(stem).filter(word => !FILLER.has(word)), phrase = words(term).join(" ");
  // Rows whose name starts with exactly what was typed come before the rest.
  const matches = matchDatasets(term).map((row, at) => ({ row, at, off: words(row.title).join(" ").startsWith(phrase) ? 0 : 1 })).sort((a, b) => a.off - b.off || a.at - b.at).map(({ row }) => row), named = SITE_PAGES.find(page => page.href !== "/knowledge" && same(page.title, term));
  let pages = pagesFor(term, 5);

  let answer: SearchAnswer | null = null, two: SearchLink | null = null;
  if (first && second && first.county !== second.county) two = { href: `/compare?what=places&county=${first.county.fips}&with=${second.county.fips}`, label: `Compare ${first.county.name} and ${second.county.name}` };
  if (named && !(subject?.map && words(term).length === 1)) answer = pageAnswer(named);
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
    if (!answer && !first && year === null && subject.page) answer = pageAnswer(SITE_PAGES.find(page => page.href === subject.page)!);
  } else if (clear && first && year === null) answer = placeAnswer(first);
  // Then a page named so, a record named so, a dataset, and last a page that only mentions the words.
  const inName = (page: SitePage) => useful.every(word => words(page.title).map(stem).some(name => name.startsWith(word)));
  if (!answer && !useful.length) answer = pageAnswer(SITE_PAGES.find(page => page.href === "/kansas")!);
  const starts = (title: string) => words(title).filter(word => word !== "the").join(" ").startsWith(phrase);
  const byName = matches.find(row => ["place", "water", "storm", "disaster"].includes(row.kind) && useful.some(word => words(row.title).map(stem).some(name => name.startsWith(word))));
  // "Kansas River" and "Smoky Hill" begin a river's name, and no page's.
  const rowFirst = left.length > 0 && byName && starts(byName.title) && !pages.some(page => starts(page.title));
  if (!answer && !rowFirst && pages[0] && inName(pages[0]) && !matches.some(row => row.kind !== "topic" && row.kind !== "dataset" && same(row.title, term))) answer = pageAnswer(pages[0]);
  const lead = !answer ? byName : undefined;
  if (lead) answer = recordAnswer(lead);
  const set = !answer ? matches.find(row => row.kind === "dataset") : undefined;
  if (set) answer = { kind: "page", title: set.title.replace(/ dataset$/, ""), lead: null, unit: set.years, text: set.summary, source: set.sources.map(source => source.title).join("; "), links: [{ href: `/datasets?set=${set.id.slice("dataset:county-".length)}`, label: "Download the figures" }, { href: "/counties", label: "Choose a county" }] };
  if (!answer && !pages.length && first && left.length) pages = pagesFor(left.join(" "), 5);
  if (!answer && pages[0]) answer = pageAnswer(pages[0]);
  if (!answer && first) answer = placeAnswer(first);

  const shownPages = pages.filter(page => !answer?.links.some(link => link.href === page.href)).slice(0, SHORT);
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
  return { term, answer, places: shownPlaces, pages: shownPages, records: listed === null ? telling.slice(0, SHORT) : records.slice(listed * RECORDS_PAGE, (listed + 1) * RECORDS_PAGE), recordCount: records.length, data, nothing,
    // "Wheat production" is not Protection, Kansas: once something was found, only a one-letter slip is worth asking about.
    meant: nothing ? nearest(term, 2) : left.length > 0 && !matches.length && !named ? nearest(term, 1) : null };
}
