// The one list of public pages behind the shared menu, "Everything on the site" and the footer.
// tests/site-navigation.test.mjs fails when a page exists but is missing here, so nothing gets orphaned.
// A page has one name: the title here. Its browser title starts with the same words.
export type SitePage = Readonly<{ href: string; title: string; about: string }>;
export type SiteSection = Readonly<{ id: string; title: string; about: string; pages: readonly SitePage[] }>;
/** One of the five words in the menu. `href` is where the word itself goes. */
export type SiteChoice = Readonly<{ id: string; title: string; href: string; about: string; sections: readonly SiteSection[] }>;
const page = (href: string, title: string, about: string): SitePage => ({ href, title, about });

export const SITE_CHOICES: readonly SiteChoice[] = [
  { id: "map", title: "Map", href: "/kansas", about: "The map itself, ready-made views of it, and pictures from above.", sections: [
    { id: "map", title: "The map", about: "Start on the map or with a ready-made view of it.", pages: [
      page("/kansas", "Map", "Kansas on one solid map: pick a place, a topic and a year."),
      page("/?map=expert", "Expert map", "Every layer, date and source, for detailed work."),
      page("/observatory", "Event Observatory", "Replay dated radar, smoke, river and weather records."),
      page("/satellites", "Satellite library", "Satellite pictures of Kansas by date."),
      page("/terrain", "3D terrain", "Konza Prairie in three dimensions."),
    ] },
    { id: "guides", title: "Map guides", about: "Short guides that open the expert map with the right layers on.", pages: [
      page("/explore/drought-and-water", "Kansas drought outlook, rivers and groundwater", "Guide to the drought outlook, stream gauges and aquifer."),
      page("/explore/frontier-trails", "Frontier trails across Kansas", "Guide to the historic trails across Kansas."),
      page("/explore/historic-places", "Historic places in Kansas", "Guide to places on the National Register."),
      page("/explore/hunting-and-wildlife-areas", "Kansas wildlife areas and walk-in hunting access", "Guide to public wildlife and hunting access."),
      page("/explore/kansas-bridges", "Kansas bridges on one map", "Guide to state, local, historic and closed bridges."),
    ] },
  ] },
  { id: "counties", title: "Counties", href: "/counties", about: "Everything the site holds about a place.", sections: [
    { id: "counties", title: "Your county", about: "Everything the site holds about a place.", pages: [
      page("/counties", "Counties", "All 105 counties: weather warnings and rivers today, history, people, water, climate, farms and storms."),
      page("/my-places", "My places", "Counties and rivers you keep, on this device only."),
      page("/records", "Kansas records", "The highest, lowest, oldest and largest in the data."),
      page("/county-family-tree", "County family tree", "Which older counties each county was made from."),
      page("/county-poster", "County posters and postcards", "Print or save a picture of any county, with its source."),
      page("/compare", "Compare", "Two counties, two years or two records, side by side."),
      page("/labs/county-coverage", "County data coverage", "Which records exist for a county, and for which years."),
    ] },
  ] },
  { id: "stories", title: "Stories", href: "/all-pages#stories", about: "Kansas over time, to watch, read and play.", sections: [
    { id: "history", title: "History", about: "Kansas over time, from treaties to this decade.", pages: [
      page("/journey", "The Kansas journey", "Follow your county through Kansas history in 3D."),
      page("/light-table", "The Light Table", "Pull Kansas apart in 3D: towns, land, wells and earthquakes."),
      page("/kansas-through-time", "Kansas through time", "Every county table on one time slider, with stories."),
      page("/labs/treaty-lands", "Treaty lands of Kansas", "Which land each treaty, law or order named, 1825 to 1881."),
      page("/labs/kansas-in-congress", "Kansans in Congress", "Who held each seat, and when."),
      page("/field-notes", "Read the surveyors' field notes", "Help type out handwritten notes from the first land surveys."),
      page("/labs/black-gold", "Kansas oil and gas by county", "Yearly production in each county."),
      page("/labs/ghost-towns", "Boom and ghost towns", "Post offices that opened and closed."),
      page("/labs/paper-towns", "Paper towns of Kansas", "Towns that were planned or cancelled and never counted."),
      page("/labs/where-from-1875", "Where Kansans came from, 1875 and 1880", "Origins and birthplaces in each county, 1875 and 1880."),
      page("/labs/newspaper-pulse", "Newspaper Pulse", "How often words appear in old Kansas newspapers."),
      page("/labs/fort-larned", "Fort Larned", "The parade ground, building by building."),
      page("/labs/then-now", "Garden City then and now", "Two dates, one place."),
      page("/history/people-events", "People and events", "Research entries with their sources."),
      page("/history/prentis-1909", "Prentis 1909 reader", "A 1909 Kansas history you can search."),
      page("/civic", "Civic atlas", "Where to find government, election and budget records."),
    ] },
    { id: "games", title: "Games", about: "Quick puzzles made from the data.", pages: [
      page("/kansas-guess", "Kansas Guess", "One mystery county a day."),
      page("/older-map", "Which map is older?", "Compare two old survey maps."),
      page("/sanborn", "What vanished from downtown Garden City", "A 1920 fire insurance map of Garden City over photos from 1939 and 2023."),
    ] },
  ] },
  { id: "labs", title: "Labs", href: "/science", about: "Questions to test, and tools to work with.", sections: [
    { id: "weather-water-land", title: "Weather, water and farms", about: "Labs that answer one question each.", pages: [
      page("/field-lab", "The Field Lab", "Guess, then test it on real records: the ground, rain, pollen, earthquakes, rivers, storms, or a question of your own."),
      page("/science", "Labs", "Eight questions to start with, then every lab, chart and map source."),
      page("/labs/heat-and-rain", "Heat and rain", "Hot days, freezes and rain at weather stations."),
      page("/labs/weather-twin", "Weather twin", "The past year whose weather was most like another."),
      page("/labs/tornado-season", "Tornado season", "When tornadoes come, by month and year."),
      page("/labs/county-drought", "County drought", "Drought weeks in each county."),
      page("/labs/drought-replay", "2012 drought replay", "Watch the 2012 drought spread."),
      page("/labs/river-flow", "River flow", "Compare a river's flow between years."),
      page("/labs/water-chemistry", "Water chemistry", "Measured water samples near Wichita."),
      page("/labs/soil-profile", "Soil profile", "Soil moisture and temperature by depth."),
      page("/labs/daily-air-quality", "Daily air quality", "Air readings day by day."),
      page("/labs/sunlight-and-sky", "Sunlight and sky", "Sunlight measured through the year."),
      page("/labs/earthquakes", "Earthquakes", "Kansas earthquakes by place, depth and size."),
      page("/labs/terrain", "Terrain and vegetation", "Ground, surface and plant height."),
      page("/labs/pollen-core", "Cheyenne Bottoms pollen", "Ancient plants, read from mud."),
      page("/labs/flint-hills-fires", "Flint Hills fires", "Where the prairie burned each spring, and how often."),
      page("/labs/harvest-since-1866", "Kansas crops since 1866", "Wheat, corn, sorghum and soybeans over 160 years."),
      page("/labs/harvest-history", "Harvest ledger", "Why one harvest differed from another."),
      page("/farm-season", "Farm season planner", "Irrigation power and forage estimates."),
      page("/science/wheat-trade", "Kansas grain markets and freight", "Prices, routes and trade."),
    ] },
    { id: "tools", title: "Research and write it up", about: "Tools for your own question.", pages: [
      page("/labs/reports", "Report studio", "Build a free report from what you find."),
      page("/labs/notebook", "Notebook", "Investigations saved on this device."),
    ] },
  ] },
  { id: "data", title: "Data", href: "/datasets", about: "The records themselves, and where they come from.", sections: [
    { id: "research", title: "Search and download", about: "Find a record, read it and take it with you.", pages: [
      page("/datasets", "Data", "Choose a topic, see the table and download it, free."),
      page("/knowledge", "Search", "Find a place, a topic, a page or a record, answer first."),
      page("/latest", "Latest Kansas numbers", "Road work, fires, drought, crime and more, updated from each source."),
      page("/data-library", "Data library", "The original records: every collection, old newspapers and outside archives."),
      page("/earth-engine", "Earth Engine catalogue", "Imagery and how each picture is made."),
    ] },
    { id: "about", title: "About this site", about: "How it works and where the data comes from.", pages: [
      page("/about", "About", "How to use the map, and its limits."),
      page("/observatory/sources", "Sources and coverage", "Every source, its dates and its gaps."),
      page("/acquisition", "How data is collected", "Receipts for gathered data."),
      page("/science/services", "Custom science projects", "Ask for work on your own question."),
      page("/privacy", "Privacy and contact", "What is stored, and how to get in touch."),
    ] },
  ] },
];

/** What the menu shows: at most five places under each word. Everything else is behind one link, "Everything on the site". */
export const EVERYTHING = { href: "/all-pages", title: "Everything on the site" } as const;
export const MENU: readonly Readonly<{ choice: string; places: readonly Readonly<{ href: string; title: string }>[] }>[] = [
  { choice: "map", places: [{ href: "/kansas", title: "The map of Kansas" }, { href: "/?map=expert", title: "Expert map" }] },
  { choice: "counties", places: [{ href: "/counties", title: "All counties" }, { href: "/my-places", title: "My places" }, { href: "/compare", title: "Compare" }, { href: "/county-poster", title: "County posters" }] },
  { choice: "stories", places: [{ href: "/journey", title: "The Kansas journey" }, { href: "/light-table", title: "The Light Table" }, { href: "/kansas-through-time", title: "Kansas through time" }, { href: "/labs/treaty-lands", title: "Treaty lands" }, { href: "/kansas-guess", title: "Kansas Guess" }] },
  { choice: "labs", places: [{ href: "/field-lab", title: "The Field Lab" }, { href: "/science", title: "Labs" }] },
  { choice: "data", places: [{ href: "/datasets", title: "Data" }, { href: "/latest", title: "Latest Kansas numbers" }, { href: "/about", title: "About" }, { href: "/science/services", title: "Custom science projects" }] },
];

export const SITE_SECTIONS: readonly SiteSection[] = SITE_CHOICES.flatMap(choice => choice.sections);
export const SITE_PAGES: readonly SitePage[] = SITE_SECTIONS.flatMap(section => section.pages);
/** Pages that work at their own address but have nothing to show yet, so no list points at them. */
export const QUIET_PAGES: readonly SitePage[] = [
  page("/curated", "Curated snapshots", "Hand-picked sets of records."),
];

/** Where an address belongs: its choice in the menu, and its name when it is one of the listed pages. Search belongs to no word. */
export function sitePlace(pathname: string | null): { choice: SiteChoice | null; page: SitePage | null } {
  const path = (pathname ?? "").replace(/\/$/, "") || "/";
  // Two pages answer at "/": the model, and the expert map behind its own link.
  if (path === "/") return { choice: SITE_CHOICES[0], page: null };
  let best: { choice: SiteChoice; page: SitePage } | null = null;
  for (const choice of SITE_CHOICES) for (const section of choice.sections) for (const item of section.pages) {
    if (item.href === path) return { choice: path === "/knowledge" ? null : choice, page: item };
    // /counties/sumner belongs with /counties; the longest match wins.
    if (path.startsWith(`${item.href}/`) && item.href.length > (best?.page.href.length ?? 0)) best = { choice, page: item };
  }
  return { choice: best?.page.href === "/knowledge" ? null : best?.choice ?? null, page: null };
}

const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’]/g, "");
const stems = (term: string) => plain(term).split(/[^a-z0-9]+/).filter(word => word.length > 2 && word !== "the" && word !== "and").map(word => word.length > 4 ? word.replace(/(?:ies|es|s|y)$/, "") : word);
const starts = (text: string, word: string) => ` ${plain(text).replace(/[^a-z0-9]+/g, " ")}`.includes(` ${word}`);
/** Whether a page's name or description holds every word of a search. "posters" finds "poster" and the other way round; words of one or two letters say nothing. */
export const pageMatches = (item: SitePage, term: string) => stems(term).every(word => starts(`${item.title} ${item.about}`, word));
/** Pages that match a search. A name counts before a description. */
export function pagesFor(term: string, most = 4): readonly SitePage[] {
  const words = stems(term);
  if (!words.length) return [];
  return SITE_PAGES.filter(item => item.href !== "/knowledge" && pageMatches(item, term))
    .map(item => ({ item, inName: words.filter(word => starts(item.title, word)).length }))
    .sort((a, b) => b.inName - a.inName).slice(0, most).map(({ item }) => item);
}

const pick = (...hrefs: string[]) => hrefs.map(href => {
  const found = SITE_PAGES.find(item => item.href === href);
  if (!found) throw new Error(`No public page at ${href}`);
  return found;
});
/** The short set under every page. Everything else is one step away. */
export const FOOTER_GROUPS = [
  { title: "Map", pages: pick("/kansas", "/?map=expert", "/satellites") },
  { title: "Counties", pages: pick("/counties", "/my-places", "/compare", "/records") },
  { title: "Stories", pages: pick("/journey", "/light-table", "/kansas-through-time", "/kansas-guess", "/older-map") },
  { title: "Labs", pages: pick("/science", "/field-lab", "/labs/reports") },
  { title: "Data", pages: pick("/datasets", "/knowledge", "/data-library", "/about", "/privacy") },
] as const;

/** Full-screen workspaces with no page bottom, so no footer. */
export const FULL_SCREEN_PAGES: readonly string[] = ["/", "/kansas", "/field-lab", "/light-table", "/observatory"];
/** These pages scroll inside their own frame, so they place the footer at the end of that frame. */
export const FRAMED_PAGES: readonly string[] = ["/acquisition", "/data-library", "/earth-engine", "/history/people-events", "/history/prentis-1909",
  "/observatory/sources", "/terrain"];
/** Pages that open on a full-screen picture. They place the small menu button themselves, so the shared bar stays away. */
export const hasOwnMenu = (pathname: string | null) => {
  const path = (pathname ?? "").replace(/\/$/, "") || "/";
  return FULL_SCREEN_PAGES.includes(path) || path === "/journey" || path === "/kansas-through-time" || /^\/counties\/[^/]+$/.test(path);
};
