// Search across the 17 datasets the owner approved for this site. No model, no network and no database: every entry is
// read from the same checksummed tables the county pages use, and names its release and the checksum of its file.
// This is separate from the governed knowledge reader (kansas-knowledge-server.ts), which chat uses for reviewed records.
import { COUNTY_PAGES, number, type CountyPage } from "./county-pages";
import { COUNTY_HISTORY_DOWNLOADS, COUNTY_HISTORY_SOURCE, countyHistory, historyDate, populationSeries } from "./county-history";
import { AGE_FIRST, AGE_LAST, KANSAS_AGE_DOWNLOADS, KANSAS_AGE_SOURCE, countyAge } from "./kansas-county-age";
import { CATTLE_FIRST, CATTLE_LAST, KANSAS_CATTLE_DOWNLOADS, KANSAS_CATTLE_SOURCE, countyCattle, head } from "./kansas-county-cattle";
import { CLIMATE_FIRST_YEAR, CLIMATE_LAST_YEAR, KANSAS_CLIMATE_DOWNLOADS, KANSAS_CLIMATE_SOURCE, climateSummary, countyClimate } from "./kansas-county-climate";
import { CROPS_FIRST, CROPS_LAST, CROP_LABELS, KANSAS_CROPS_DOWNLOADS, KANSAS_CROPS_SOURCE, acres, countyCrops, cropValue, type CropId } from "./kansas-county-crops";
import { KANSAS_QUAKES_DOWNLOADS, KANSAS_QUAKES_SOURCE, countyQuakes, magnitude } from "./kansas-county-earthquakes";
import { KANSAS_FARMS_DOWNLOADS, KANSAS_FARMS_SOURCE, countyFarms } from "./kansas-county-farms";
import { HOUSING_FIRST, HOUSING_LAST, KANSAS_HOUSING_DOWNLOADS, KANSAS_HOUSING_SOURCE, countyHousing, unitsIn } from "./kansas-county-housing";
import { INCOME_FIRST, INCOME_LAST, KANSAS_INCOME_DOWNLOADS, KANSAS_INCOME_SOURCE, countyIncome, dollars, incomeValue, percent } from "./kansas-county-income";
import { INSURANCE_FIRST, INSURANCE_LAST, KANSAS_INSURANCE_DOWNLOADS, KANSAS_INSURANCE_SOURCE, countyInsurance, uninsuredIn } from "./kansas-county-insurance";
import { JOBS_FIRST, JOBS_LAST, KANSAS_JOBS_DOWNLOADS, KANSAS_JOBS_SOURCE, countyJobs, jobsIn } from "./kansas-county-jobs";
import { KANSAS_POPULATION_DOWNLOADS, KANSAS_POPULATION_SOURCE, POPULATION_FIRST, POPULATION_LAST, countyPopulation, people, populationIn } from "./kansas-county-population";
import { KANSAS_STORMS_DOWNLOADS, KANSAS_STORMS_SOURCE, casualties, countyStorms, damage, declarationKind, sentenceCase } from "./kansas-county-storms";
import { KANSAS_GROUNDWATER_DOWNLOADS, KANSAS_GROUNDWATER_SOURCE, countyGroundwater } from "./kansas-groundwater";
import { KANSAS_PLACES_DOWNLOADS, KANSAS_PLACES_SOURCE, PLACE_KIND_LABELS, countedSpan, countyPlaces } from "./kansas-places";
import { FLOW_FIRST_YEAR, FLOW_LAST_YEAR, RIVER_FLOW_DOWNLOADS, RIVER_FLOW_SOURCE, cfs, countyFlowGauges } from "./kansas-river-flow";
import { KANSAS_WATERSHEDS_DOWNLOADS, KANSAS_WATERSHEDS_SOURCE, countyWater, readableStation, recordYear } from "./kansas-watersheds";

export const DATASET_SEARCH_PAGE = 20;
export const DATASET_SEARCH_KINDS = ["county", "dataset", "topic", "place", "water", "storm", "disaster"] as const;
export type DatasetSearchKind = (typeof DATASET_SEARCH_KINDS)[number];
type Source = { title: string; publisher: string; url: string };
type DataFile = { href: string; sha256: string };
export type DatasetSearchEntry = {
  id: string; kind: DatasetSearchKind; title: string; summary: string; place: string; years: string | null; href: string;
  sources: Source[]; release: string; dataset: string; files: DataFile[];
};
export type DatasetSearchQuery = { term: string; offset: number };

type Dataset = {
  section: string; topic: string; about: string; words: string; years: string;
  source: { release: string; dataset: string }; sources: Source[]; files: (DataFile & { bytes: number })[];
  /** Words that describe the dataset as a whole but may not hold for one county. */
  wide?: string;
  /** One sentence for a county, or null when the release has nothing for it. */
  fact: (fips: string) => string | null;
};

const span = (from: number | string, to: number | string) => String(from) === String(to) ? String(from) : `${from}–${to}`;
const listed = (values: string[]) => values.length < 2 ? values.join("") : `${values.slice(0, -1).join(", ")} and ${values.at(-1)}`;

export const APPROVED_DATASETS: Dataset[] = [
  { section: "county-history", topic: "History and boundaries", about: "Dated county boundaries and census population for every county.", words: "created formed founded organized border census atlas",
    years: "1855–2020", source: COUNTY_HISTORY_SOURCE, sources: [COUNTY_HISTORY_SOURCE.boundaries, COUNTY_HISTORY_SOURCE.population], files: COUNTY_HISTORY_DOWNLOADS.dataset,
    fact: fips => { const county = countyHistory(fips); if (!county) return null; const { peak, counted } = populationSeries(county), last = counted.at(-1)!;
      return `Created ${historyDate(county.created)}. The ${last[0]} census counted ${people(last[1])}${peak[0] === last[0] ? ", the most of any census" : `; the most was ${number(peak[1])} in ${peak[0]}`}.`; } },
  { section: "county-population", topic: "Population year by year", about: "Census counts and estimates of the people in every county, each year.", words: "people residents growth births deaths migration census estimate",
    years: span(POPULATION_FIRST, POPULATION_LAST), source: KANSAS_POPULATION_SOURCE, sources: [KANSAS_POPULATION_SOURCE.popest], files: KANSAS_POPULATION_DOWNLOADS.dataset,
    fact: fips => { const county = countyPopulation(fips), first = populationIn(county, POPULATION_FIRST), last = populationIn(county, POPULATION_LAST);
      return first == null || last == null ? null : `${people(last)} in ${POPULATION_LAST}, compared with ${number(first)} in ${POPULATION_FIRST}.`; } },
  { section: "county-age", topic: "Ages", about: "The age and sex of the people in every county, each year.", words: "age older elderly seniors children young median pyramid sex male female",
    years: span(AGE_FIRST, AGE_LAST), source: KANSAS_AGE_SOURCE, sources: [KANSAS_AGE_SOURCE.popest], files: KANSAS_AGE_DOWNLOADS.dataset,
    fact: fips => { const county = countyAge(fips); if (!county) return null;
      return `${percent(county.older.at(-1)!)} of people were 65 or older in ${AGE_LAST}, compared with ${percent(county.older[0])} in ${AGE_FIRST}.`; } },
  { section: "county-towns", topic: "Towns and places", about: "Cities and places the census counted, and historical towns and military posts.", words: "city town village settlement", wide: "ghost fort gazetteer",
    years: "1900–2020", source: KANSAS_PLACES_SOURCE, sources: [KANSAS_PLACES_SOURCE.counts, KANSAS_PLACES_SOURCE.places, KANSAS_PLACES_SOURCE.historical], files: KANSAS_PLACES_DOWNLOADS.dataset,
    fact: fips => { const places = countyPlaces(fips); return places.length ? `${number(places.length)} ${places.length === 1 ? "place" : "places"} listed, including ${listed(places.slice(0, 3).map(place => place.name))}.` : null; } },
  { section: "county-income", topic: "Income and poverty", about: "Estimated median household income and poverty in every county.", words: "household earnings poor wages money",
    years: span(INCOME_FIRST, INCOME_LAST), source: KANSAS_INCOME_SOURCE, sources: [KANSAS_INCOME_SOURCE.saipe], files: KANSAS_INCOME_DOWNLOADS.dataset,
    fact: fips => { const county = countyIncome(fips), income = incomeValue(county, "income", INCOME_LAST), poverty = incomeValue(county, "poverty", INCOME_LAST);
      return income == null || poverty == null ? null : `Estimated median household income was ${dollars(income)} in ${INCOME_LAST}, and an estimated ${percent(poverty)} of people were in poverty.`; } },
  { section: "county-insurance", topic: "Health insurance", about: "Estimated share of people under 65 without health insurance in every county.", words: "uninsured medical coverage healthcare",
    years: span(INSURANCE_FIRST, INSURANCE_LAST), source: KANSAS_INSURANCE_SOURCE, sources: [KANSAS_INSURANCE_SOURCE.sahie], files: KANSAS_INSURANCE_DOWNLOADS.dataset,
    fact: fips => { const share = uninsuredIn(countyInsurance(fips), INSURANCE_LAST); return share == null ? null : `An estimated ${percent(share)} of people under 65 had no health insurance in ${INSURANCE_LAST}.`; } },
  { section: "county-jobs", topic: "Jobs by industry", about: "Jobs, employers and payroll by industry in every county.", words: "employment employers business work industry payroll manufacturing",
    years: span(JOBS_FIRST, JOBS_LAST), source: KANSAS_JOBS_SOURCE, sources: [KANSAS_JOBS_SOURCE.cbp], files: KANSAS_JOBS_DOWNLOADS.dataset,
    fact: fips => { const jobs = jobsIn(countyJobs(fips), JOBS_LAST); return jobs == null ? null : `${number(jobs)} jobs with private employers in ${JOBS_LAST}. Farm work, most government and self-employment are not counted.`; } },
  { section: "county-housing", topic: "New homes", about: "Homes authorized by building permits in every county.", words: "housing building permits construction apartments houses",
    years: span(HOUSING_FIRST, HOUSING_LAST), source: KANSAS_HOUSING_SOURCE, sources: [KANSAS_HOUSING_SOURCE.bps], files: KANSAS_HOUSING_DOWNLOADS.dataset,
    fact: fips => { const units = unitsIn(countyHousing(fips), HOUSING_LAST); return units == null ? null : `Building permits authorized ${number(units)} new ${units === 1 ? "home" : "homes"} in ${HOUSING_LAST}.`; } },
  { section: "county-water", topic: "Watersheds and stream gauges", about: "Watersheds and USGS stream gauges in every county.", words: "river creek stream basin drainage huc water",
    years: "", source: KANSAS_WATERSHEDS_SOURCE, sources: [KANSAS_WATERSHEDS_SOURCE.watersheds, KANSAS_WATERSHEDS_SOURCE.gauges], files: KANSAS_WATERSHEDS_DOWNLOADS.dataset,
    fact: fips => { const water = countyWater(fips); return water ? `${number(water.watersheds.length)} watersheds touch the county, with ${number(water.gauges.length)} stream ${water.gauges.length === 1 ? "gauge" : "gauges"} on record.` : null; } },
  { section: "county-rivers", topic: "River flow", about: "Average flow for each complete water year at Kansas stream gauges.", words: "river creek stream discharge streamflow gauge water",
    years: span(FLOW_FIRST_YEAR, FLOW_LAST_YEAR), source: RIVER_FLOW_SOURCE, sources: [RIVER_FLOW_SOURCE.usgs], files: RIVER_FLOW_DOWNLOADS.dataset,
    fact: fips => { const gauges = countyFlowGauges(fips); return gauges.length ? `Yearly flow at ${number(gauges.length)} ${gauges.length === 1 ? "gauge" : "gauges"}, including ${readableStation(gauges[0].name)}.` : null; } },
  { section: "county-groundwater", topic: "Groundwater", about: "Winter depth to water in Kansas wells.", words: "aquifer well water table", wide: "ogallala high plains irrigation",
    years: span(KANSAS_GROUNDWATER_SOURCE.releaseWinters[0], KANSAS_GROUNDWATER_SOURCE.releaseWinters[1]), source: KANSAS_GROUNDWATER_SOURCE, sources: [KANSAS_GROUNDWATER_SOURCE.usgs, KANSAS_GROUNDWATER_SOURCE.state], files: [...KANSAS_GROUNDWATER_DOWNLOADS.dataset, ...KANSAS_GROUNDWATER_DOWNLOADS.later],
    fact: fips => { const water = countyGroundwater(fips); return water ? `Winter water levels from ${number(water.wells)} ${water.wells === 1 ? "well" : "wells"}, measured between ${water.firstWinter} and ${water.lastWinter}.` : null; } },
  { section: "county-climate", topic: "Climate", about: "Yearly temperature, rain and drought for every county.", words: "weather temperature rain rainfall precipitation drought heat warming hot dry",
    years: span(CLIMATE_FIRST_YEAR, CLIMATE_LAST_YEAR), source: KANSAS_CLIMATE_SOURCE, sources: [KANSAS_CLIMATE_SOURCE.noaa], files: KANSAS_CLIMATE_DOWNLOADS.dataset,
    fact: fips => { const climate = countyClimate(fips); if (!climate) return null; const { warmest } = climateSummary(climate);
      return `The warmest year since ${CLIMATE_FIRST_YEAR} was ${warmest.year}, averaging ${warmest.value.toFixed(1)} °F.`; } },
  { section: "county-storms", topic: "Storm history", about: "Storm records and federal disaster declarations for every county.", words: "tornado hail wind flood blizzard winter severe weather fema disaster",
    years: span(KANSAS_STORMS_SOURCE.years[0], KANSAS_STORMS_SOURCE.years[1]), source: KANSAS_STORMS_SOURCE, sources: [KANSAS_STORMS_SOURCE.storms, KANSAS_STORMS_SOURCE.declarations], files: KANSAS_STORMS_DOWNLOADS.dataset,
    fact: fips => { const storms = countyStorms(fips); return storms ? `${number(storms.events)} storm records since ${KANSAS_STORMS_SOURCE.years[0]}, including ${number(storms.groups.tornado)} for tornadoes. Early years recorded fewer kinds of storm.` : null; } },
  { section: "county-farms", topic: "Farms", about: "Farms, farmland and sales from the 2022 Census of Agriculture.", words: "agriculture farmland ranch farming sales",
    years: "2002–2022", source: KANSAS_FARMS_SOURCE, sources: [KANSAS_FARMS_SOURCE.census, KANSAS_FARMS_SOURCE.tables], files: KANSAS_FARMS_DOWNLOADS.dataset,
    fact: fips => { const farms = countyFarms(fips); return farms ? `${number(farms.farms)} farms on ${number(farms.landInFarms)} acres in ${KANSAS_FARMS_SOURCE.censusYear}.` : null; } },
  { section: "county-crops", topic: "Crops", about: "Winter wheat, corn, sorghum and soybeans harvested in every county.", words: "wheat corn sorghum milo soybeans harvest yield grain irrigated agriculture",
    years: span(CROPS_FIRST, CROPS_LAST), source: KANSAS_CROPS_SOURCE, sources: [KANSAS_CROPS_SOURCE.nass], files: KANSAS_CROPS_DOWNLOADS.dataset,
    fact: fips => { const crops = countyCrops(fips)?.crops; if (!crops) return null;
      const latest = (Object.keys(crops) as CropId[]).flatMap(id => { const year = crops[id]?.lastYear, area = year == null ? null : cropValue(crops[id], id, "harvested", year); return area == null ? [] : [`${CROP_LABELS[id]}: ${acres(area)} harvested in ${year}`]; });
      return latest.length ? `${latest.join(". ")}.` : null; } },
  { section: "county-cattle", topic: "Cattle", about: "Cattle on hand each January 1 in every county.", words: "cows beef milk dairy feedlot livestock ranch agriculture",
    years: span(CATTLE_FIRST, CATTLE_LAST), source: KANSAS_CATTLE_SOURCE, sources: [KANSAS_CATTLE_SOURCE.nass], files: KANSAS_CATTLE_DOWNLOADS.dataset,
    fact: fips => { const latest = countyCattle(fips)?.latest; return latest ? `${head(latest.head)} of cattle on January 1, ${latest.year}.` : null; } },
  { section: "county-earthquakes", topic: "Earthquakes", about: "Earthquakes located in every county.", words: "quake seismic magnitude",
    years: span(KANSAS_QUAKES_SOURCE.years[0], KANSAS_QUAKES_SOURCE.years[1]), source: KANSAS_QUAKES_SOURCE, sources: [KANSAS_QUAKES_SOURCE.catalog], files: KANSAS_QUAKES_DOWNLOADS.dataset,
    fact: fips => { const quakes = countyQuakes(fips); if (!quakes) return null; const strongest = quakes.strongest[0];
      return quakes.earthquakes ? `${number(quakes.earthquakes)} ${quakes.earthquakes === 1 ? "earthquake" : "earthquakes"} located since ${KANSAS_QUAKES_SOURCE.years[0]}${strongest ? `; the strongest was ${magnitude(strongest.magnitude)} on ${historyDate(strongest.date)}` : ""}.` : `No earthquakes located here from ${KANSAS_QUAKES_SOURCE.years[0]} to ${KANSAS_QUAKES_SOURCE.years[1]}.`; } },
];

const IGNORED = new Set(["a", "an", "and", "at", "county", "counties", "for", "from", "in", "kansas", "ks", "near", "of", "on", "the", "to"]);
const fold = (text: string) => text.normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase();
export const words = (text: string) => fold(text).split(/[^a-z0-9]+/).filter(Boolean);
/** "tornadoes" and "tornado", "cities" and "city", "wells" and "well" meet in the middle. */
export const stem = (word: string) => word.length < 4 || /^\d/.test(word) || word.endsWith("ss") ? word
  : word.endsWith("ies") ? `${word.slice(0, -3)}y` : /(?:o|s|x|ch|sh)es$/.test(word) ? word.slice(0, -2) : word.endsWith("s") ? word.slice(0, -1) : word;

type Indexed = { entry: DatasetSearchEntry; order: number; heading: string; title: string[]; other: string[]; text: string[] };
let index: Indexed[] | undefined;

function build(): Indexed[] {
  const rows: Indexed[] = [];
  const add = (entry: Omit<DatasetSearchEntry, "sources" | "release" | "dataset" | "files">, from: Dataset, extra = "") => {
    const full = { ...entry, sources: from.sources.map(({ title, publisher, url }) => ({ title, publisher, url })), release: from.source.release, dataset: from.source.dataset,
      files: from.files.map(({ href, sha256 }) => ({ href, sha256: `sha256:${sha256}` })) };
    rows.push({ entry: full, order: rows.length, heading: words(entry.title).filter(word => !IGNORED.has(word)).join(" "),
      title: words(entry.title).map(stem), other: words(`${entry.place} ${extra}`).map(stem), text: words(entry.summary).map(stem) });
  };
  const by = new Map(APPROVED_DATASETS.map(dataset => [dataset.section, dataset]));
  const stormFile = (name: string): Dataset => ({ ...by.get("county-storms")!, files: KANSAS_STORMS_DOWNLOADS.dataset.filter(file => file.name === name) });
  const link = (county: CountyPage, section: string) => `/counties/${county.slug}#${section}`;

  for (const county of COUNTY_PAGES) {
    const history = by.get("county-history")!;
    add({ id: `county:${county.fips}`, kind: "county", title: county.name, summary: history.fact(county.fips) ?? "", place: `${county.name}, Kansas`, years: history.years, href: `/counties/${county.slug}` }, history, county.fips);
  }
  for (const dataset of APPROVED_DATASETS) add({ id: `dataset:${dataset.section}`, kind: "dataset", title: `${dataset.topic} dataset`, summary: dataset.about, place: "All of Kansas", years: dataset.years || null, href: "/counties" }, dataset, `${dataset.words} ${dataset.wide ?? ""} ${dataset.sources.map(source => `${source.title} ${source.publisher}`).join(" ")}`);
  for (const county of COUNTY_PAGES) for (const dataset of APPROVED_DATASETS) {
    const summary = dataset.fact(county.fips);
    if (summary) add({ id: `topic:${dataset.section}:${county.fips}`, kind: "topic", title: `${dataset.topic} in ${county.name}`, summary, place: `${county.name}, Kansas`, years: dataset.years || null, href: link(county, dataset.section) }, dataset, dataset.words);
  }
  for (const county of COUNTY_PAGES) {
    for (const [i, place] of countyPlaces(county.fips).entries()) {
      const counted = countedSpan(place);
      add({ id: `place:${county.fips}:${i}`, kind: "place", title: place.name, place: `${county.name}, Kansas`, years: counted || null, href: link(county, "county-towns"),
        summary: place.latest ? `${PLACE_KIND_LABELS[place.kind]}. The ${place.latest[0]} census counted ${people(place.latest[1])}${place.peak && place.peak[0] !== place.latest[0] ? `; the most was ${number(place.peak[1])} in ${place.peak[0]}` : ""}.` : `${PLACE_KIND_LABELS[place.kind]} listed by USGS. No census count in this dataset.` }, by.get("county-towns")!, place.kind === "historical town" ? "ghost town" : "");
    }
    for (const gauge of countyWater(county.fips)?.gauges ?? []) {
      const flow = countyFlowGauges(county.fips).find(row => row.site === gauge.site);
      const from = flow ? "county-rivers" : "county-water";
      add({ id: `gauge:${gauge.site}`, kind: "water", title: readableStation(gauge.name), place: `${county.name}, Kansas`, years: gauge.begin && gauge.end ? span(recordYear(gauge.begin), recordYear(gauge.end)) : null, href: link(county, from),
        summary: `USGS stream gauge ${gauge.site}.${flow?.median != null ? ` Median yearly flow, 1991–2020: ${cfs(flow.median)}.` : ""}${gauge.reporting ? " Still reporting when the dataset was made." : ""}` }, by.get(from)!, "river creek stream gauge flow");
    }
    const storms = countyStorms(county.fips);
    for (const event of storms?.notable ?? []) add({ id: `storm:${county.fips}:${event.eventId}`, kind: "storm", title: `${event.type}${event.magnitude ? ` (${event.magnitude})` : ""}, ${historyDate(event.date)}`, place: `${county.name}, Kansas`, years: event.date.slice(0, 4), href: link(county, "county-storms"),
      summary: `One of the most harmful storms on record in ${county.name}: ${[casualties(event.deaths, event.injuries), event.damageProperty ? `${damage(event.damageProperty)} in property damage` : "", event.damageCrops ? `${damage(event.damageCrops)} in crop damage` : ""].filter(Boolean).join(", ") || "no casualties or damage listed"}.` }, stormFile("county_notable_events.csv"), "storm");
  }
  // One watershed or disaster can touch many counties, so each is listed once with its counties.
  const watersheds = new Map<string, { name: string; counties: CountyPage[] }>(), disasters = new Map<string, { title: string; kind: string; date: string; counties: CountyPage[] }>();
  for (const county of COUNTY_PAGES) {
    for (const row of countyWater(county.fips)?.watersheds ?? []) (watersheds.get(row.huc12) ?? watersheds.set(row.huc12, { name: row.name, counties: [] }).get(row.huc12)!).counties.push(county);
    for (const row of countyStorms(county.fips)?.declarations ?? []) (disasters.get(row.id) ?? disasters.set(row.id, { title: sentenceCase(row.title), kind: declarationKind(row.type), date: row.date, counties: [] }).get(row.id)!).counties.push(county);
  }
  const names = (counties: CountyPage[]) => counties.length > 4 ? `${counties.length} Kansas counties` : `${listed(counties.map(county => county.name))}, Kansas`;
  for (const [huc12, row] of watersheds) add({ id: `watershed:${huc12}`, kind: "water", title: `${row.name} watershed`, summary: `Subwatershed ${huc12} in the national Watershed Boundary Dataset.`, place: names(row.counties), years: null, href: link(row.counties[0], "county-water") }, by.get("county-water")!, "river creek basin");
  for (const [id, row] of disasters) add({ id: `disaster:${id}`, kind: "disaster", title: `${row.title} (${id})`, summary: `Federal ${row.kind} declaration of ${historyDate(row.date)}.`, place: names(row.counties), years: row.date.slice(0, 4), href: link(row.counties[0], "county-storms") }, stormFile("fema_declarations.csv"), `fema federal disaster declaration ${row.counties.map(county => county.name).join(" ")}`);
  return rows;
}

export function datasetSearchQuery(url: string): DatasetSearchQuery {
  const parsed = new URL(url), fields = [...parsed.searchParams.keys()];
  if (parsed.search.length > 400 || new Set(fields).size !== fields.length || fields.some(key => key !== "term" && key !== "offset")) throw new Error("INVALID_QUERY");
  const term = (parsed.searchParams.get("term") ?? "").trim(), offset = parsed.searchParams.get("offset") ?? "0";
  if (term.length > 80 || /[\u0000-\u001f\u007f]/.test(term) || !/^\d{1,5}$/.test(offset)) throw new Error("INVALID_QUERY");
  return { term, offset: Number(offset) };
}

/** Every match, best first. Every word must match the start of a word in the entry. A match in the title counts most. */
export function matchDatasets(term: string): DatasetSearchEntry[] {
  index ??= build();
  const typed = words(term), useful = typed.filter(word => !IGNORED.has(word)), wanted = useful.length ? useful : typed;
  const heading = wanted.join(" "), stems = wanted.map(stem);
  if (term && !stems.length) return [];
  const hit = (list: string[], word: string) => list.includes(word) ? 2 : word.length > 2 && list.some(value => value.startsWith(word)) ? 1 : 0;
  const found = !term ? index.filter(row => row.entry.kind === "dataset").map(row => ({ row, score: 0 })) : index.flatMap(row => {
    let score = row.heading === heading ? 100 : 0;
    for (const word of stems) {
      const points = 5 * hit(row.title, word) || 2 * hit(row.other, word) || hit(row.text, word);
      if (!points) return [];
      score += points;
    }
    return [{ row, score }];
  });
  return found.sort((a, b) => b.score - a.score || a.row.order - b.row.order).map(({ row }) => row.entry);
}
export function searchDatasets({ term, offset }: DatasetSearchQuery) {
  const found = matchDatasets(term);
  return { total: found.length, results: found.slice(offset, offset + DATASET_SEARCH_PAGE) };
}
