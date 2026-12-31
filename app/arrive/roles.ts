// Kansas for one kind of work: which maps come first, which pages help next, and which tables to take along.
// Adding a role is adding an entry here. Nothing is hidden from anybody: a role only changes what is offered first.
import type { DATASET_GROUPS } from "../dataset-downloads";
import type { TopicId } from "./topics";

/** One map of the model: a topic, a choice inside it, and the short name on its button. */
export type RoleView = Readonly<{ topic: TopicId; shown: string; label: string }>;
/** A question, and the map and year that answer it. No year means the latest. */
export type RoleAsk = Readonly<{ words: string; topic: TopicId; shown: string; year: number | null }>;
export type Role = Readonly<{
  id: string; /** "Farmer" */ name: string; /** For a small button. */ brief?: string; /** "farmers" */ many: string; /** For the button on a county's card, where `many` is too long. */ few?: string; about: string;
  /** At most six. The first is the one the role opens with. */ views: readonly RoleView[];
  /** Questions the map answers by itself, in its heading, its first line or its colors. */ asks: readonly RoleAsk[];
  /** Pages of the site, with what each does for this work. */ open: readonly Readonly<{ href: string; name: string; why: string }>[];
  /** Ids of released tables, as in /datasets?set=. */ data: readonly string[];
  /** The topic a county page opens for this work. */ county: TopicId; /** What these records can't do for this work. */ limit?: string;
}>;
export type RoleTable = Readonly<{ id: string; title: string; years: string }>;
const view = (topic: TopicId, shown: string, label: string): RoleView => ({ topic, shown, label });
const ask = (words: string, topic: TopicId, shown: string, year: number | null = null): RoleAsk => ({ words, topic, shown, year });
const map = (...layers: string[]) => `/?ctx=${layers.join(",")}&c=-98.3,38.5&z=6.4`;

/** Ids are in addresses people keep, so an id must not change. */
export const ROLES: readonly Role[] = [
  { id: "farmer", name: "Farmer", many: "farmers", about: "Harvests, cattle, rain and the water under the fields.", county: "farms",
    views: [view("farms", "wheat", "Wheat"), view("farms", "corn", "Corn"), view("farms", "cattle", "Cattle"), view("weather", "rain", "Rain"), view("water", "drought", "Drought"), view("water", "levels", "Wells")],
    asks: [ask("Where have the wells dropped most?", "water", "levels"), ask("Who grew the most corn in 2012?", "farms", "corn", 2012), ask("Where is it dry now?", "water", "drought")],
    open: [{ href: "/farm-season", name: "Farm season planner", why: "Irrigation power and forage" }, { href: "/science/wheat-trade", name: "Grain markets and freight", why: "Prices, routes and trade" }, { href: "/labs/harvest-since-1866", name: "Crops since 1866", why: "Every harvest on one chart" }],
    data: ["crops", "cattle", "farms", "climate", "groundwater"], limit: "County figures, not advice for one field." },
  { id: "engineer", name: "Engineer", many: "engineers", about: "The shape of the land, what is under it, and the water that crosses it.", county: "ground",
    views: [view("ground", "now", "Hills"), view("ground", "logs", "Well logs"), view("ground", "quakes", "Quakes"), view("water", "now", "Rivers"), view("water", "flow", "River flow"), view("weather", "rain", "Rain")],
    asks: [ask("Where were the quakes in 2015?", "ground", "quakes", 2015), ask("How full were the rivers in 1993?", "water", "flow", 1993), ask("Where are the most well records?", "ground", "logs")],
    open: [{ href: map("kdot-roads", "kdot-bridges-state", "fema-flood-zones"), name: "Roads, bridges and flood zones", why: "On the expert map" }, { href: "/field-lab?tool=drill", name: "The Drill", why: "What lies under a spot" }, { href: "/labs/terrain", name: "Terrain and vegetation", why: "Ground and surface height" }],
    data: ["earthquakes", "rivers", "water", "groundwater", "storms"], limit: "For background. Not a survey, and no proof that a structure is safe." },
  { id: "scientist", name: "Scientist", many: "scientists", about: "Long measured records, with their sources and their gaps.", county: "weather",
    views: [view("weather", "warmth", "Warmth"), view("weather", "rain", "Rain"), view("water", "flow", "River flow"), view("water", "levels", "Wells"), view("ground", "quakes", "Quakes"), view("weather", "smoke", "Smoke")],
    asks: [ask("How warm was 2012?", "weather", "warmth", 2012), ask("Which county was wettest in 1951?", "weather", "rain", 1951), ask("Where have the wells dropped most?", "water", "levels")],
    open: [{ href: "/field-lab", name: "The Field Lab", why: "Guess, then test it" }, { href: "/science", name: "Labs", why: "Every lab and chart" }, { href: "/observatory/sources", name: "Sources and coverage", why: "Dates and gaps of each source" }],
    data: ["climate", "rivers", "groundwater", "earthquakes", "storms"] },
  { id: "economist", name: "Economist", many: "economists", about: "Work, homes, income and what the land earns.", county: "people",
    views: [view("people", "jobs", "Jobs"), view("people", "people", "People"), view("people", "homes", "New homes"), view("farms", "wheat", "Wheat"), view("farms", "corn", "Corn"), view("farms", "cattle", "Cattle")],
    asks: [ask("Where are new homes going up?", "people", "homes"), ask("Which county has the most cattle?", "farms", "cattle"), ask("Where were the jobs in 2009?", "people", "jobs", 2009)],
    open: [{ href: "/compare", name: "Compare", why: "Two counties or two years" }, { href: "/science/wheat-trade", name: "Grain markets and freight", why: "Prices, routes and trade" }, { href: "/labs/black-gold", name: "Oil and gas by county", why: "Yearly production" }],
    data: ["jobs", "income", "housing", "population", "farms"], limit: "Job counts leave out farm work, government and the self-employed." },
  { id: "official", name: "Government official", brief: "Government", many: "government officials", few: "officials", about: "Who lives where, what is being built, and what the weather is doing.", county: "people",
    views: [view("people", "people", "People"), view("people", "homes", "New homes"), view("people", "jobs", "Jobs"), view("weather", "now", "Alerts"), view("water", "drought", "Drought"), view("water", "levels", "Wells")],
    asks: [ask("Is a weather alert in force?", "weather", "now"), ask("Where is it dry now?", "water", "drought"), ask("Where are new homes going up?", "people", "homes")],
    open: [{ href: "/latest", name: "Latest Kansas numbers", why: "Road work, fires, crime and more" }, { href: "/civic", name: "Civic atlas", why: "Government, elections and budgets" }, { href: map("census-counties", "kdot-roads", "usgs-wbd-watersheds", "fema-flood-zones"), name: "Community planning map", why: "Roads, watersheds and flood zones" }],
    data: ["population", "age", "income", "insurance", "storms"], limit: "Not a warning service. In an emergency, follow official notices." },
  { id: "historian", name: "Historian", many: "historians", about: "How the lines, the towns and the harvests changed.", county: "history",
    views: [view("history", "borders", "Counties"), view("people", "people", "People"), view("farms", "wheat", "Wheat"), view("weather", "warmth", "Warmth"), view("weather", "rain", "Rain")],
    asks: [ask("How were the first counties drawn?", "history", "borders", 1855), ask("Where did the 1860 census find people?", "people", "people", 1860), ask("Was 1936 a warm year?", "weather", "warmth", 1936)],
    open: [{ href: "/kansas-through-time", name: "Kansas through time", why: "One slider, with stories" }, { href: "/labs/treaty-lands", name: "Treaty lands of Kansas", why: "Land each treaty named, 1825 to 1881" }, { href: "/labs/newspaper-pulse", name: "Newspaper Pulse", why: "Words in old newspapers" }],
    data: ["history", "towns", "population", "crops"] },
  { id: "archaeologist", name: "Archaeologist", many: "archaeologists", about: "Background for a place: its land, its water and its earliest maps.", county: "history",
    views: [view("ground", "now", "Hills"), view("water", "now", "Rivers"), view("history", "borders", "Counties"), view("ground", "logs", "Well logs")],
    asks: [ask("How were the first counties drawn?", "history", "borders", 1855), ask("Where do the rivers run?", "water", "now")],
    open: [{ href: "/field-notes", name: "Surveyors’ field notes", why: "The first land surveys, by hand" }, { href: "/labs/pollen-core", name: "Cheyenne Bottoms pollen", why: "Ancient plants, read from mud" }, { href: "/explore/historic-places", name: "Historic places", why: "The public National Register list" }],
    data: ["towns", "history", "water"], limit: "Places of archaeological sites are left out on purpose, to protect them." },
  { id: "teacher", name: "Teacher", many: "teachers", about: "Maps to ask questions about, and games to end the lesson with.", county: "history",
    views: [view("people", "people", "People"), view("history", "borders", "Counties"), view("ground", "now", "Hills"), view("water", "now", "Rivers"), view("farms", "wheat", "Wheat"), view("weather", "now", "Weather")],
    asks: [ask("How were the first counties drawn?", "history", "borders", 1855), ask("Was 1936 a warm year?", "weather", "warmth", 1936), ask("Which county grows the most wheat?", "farms", "wheat")],
    open: [{ href: "/journey", name: "The Kansas journey", why: "History in 3D, by county" }, { href: "/kansas-guess", name: "Kansas Guess", why: "One mystery county a day" }, { href: "/county-poster", name: "County posters", why: "To print for the wall" }],
    data: ["population", "history", "climate", "crops"] },
];
export const roleOf = (id: string | null | undefined): Role | null => ROLES.find(item => item.id === id) ?? null;
/** The names and years of the tables, as the Data page gives them. Read on the server, so the page doesn't carry the tables' notes. */
export const roleTables = (groups: typeof DATASET_GROUPS): readonly RoleTable[] => groups.flatMap(group => group.datasets.map(({ id, title, years }) => ({ id, title, years })));
