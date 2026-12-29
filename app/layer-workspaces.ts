import type { LayerCategory } from "./explorer-data";
import type { OfficialContextId, OfficialContextSource } from "./live-context";

export type LayerWorkspace = "groundwater" | "all" | "disaster" | "land" | "transport" | "water" | "terrain" | "places"
  | "engineering" | "aviation" | "science" | "weather" | "history" | "people" | "government" | "public-safety" | "geology" | "ecology" | "fauna" | "flora" | "agriculture" | "sky" | "evidence";
export type TopicId = Exclude<LayerWorkspace, "all">;
export type TopicGroup = "Built systems" | "Earth & environment" | "People & place" | "Research & reference";
export type TopicDefinition = Readonly<{
  id: TopicId; title: string; group: TopicGroup; description: string;
  facets: readonly string[]; limitation: string;
  resources: readonly Readonly<{ title: string; href: string }>[];
}>;

/** Application navigation only: subjects do not admit data or activate a domain lane. */
export const TOPIC_GROUPS: readonly TopicGroup[] = ["Built systems", "Earth & environment", "People & place", "Research & reference"];
export const TOPIC_STRUCTURE: readonly TopicDefinition[] = Object.freeze(([
  { id: "engineering", title: "Engineering & infrastructure", group: "Built systems", description: "Inspect the built landscape and the terrain and water context around it.", facets: ["Bridges & structures", "Survey & measurement", "Terrain & drainage"], limitation: "Recorded bridge status, map measurements and terrain context do not establish structural safety, design suitability or permission to access an asset.", resources: [{ title: "Measure on the map", href: "/?maptab=measure&mapui=open" }] },
  { id: "transport", title: "Transportation & movement", group: "Built systems", description: "Follow Kansas roads, rail corridors, bridges and community-reported ALPR areas.", facets: ["Roads & bridges", "Active & abandoned rail", "Historic networks", "DeFlock ALPR reports"], limitation: "Source designations are not live traffic, train movement or proof of access. Missing routes are not inferred closed.", resources: [{ title: "Compare maps", href: "/?maptab=compare&mapui=open" }] },
  { id: "aviation", title: "Aviation & airspace", group: "Built systems", description: "Read airports, runways and the airspace above them as a chart, flat or as 3D volumes over the terrain.", facets: ["Airports & runways", "Airspace in 3D", "Drone rules", "Aviation weather"], limitation: "Chart display context only. It is not for navigation, flight planning or drone authorization; check current FAA charts, NOTAMs and TFRs.", resources: [{ title: "3D scene & terrain controls", href: "/?maptab=scene&mapui=open" }] },
  { id: "weather", title: "Weather & climate", group: "Earth & environment", description: "Compare observed weather, storm reports, outlooks, forecast guidance and climate summaries on their own clocks.", facets: ["Radar & satellite", "Storm reports & outlooks", "Wind & lightning", "Rainfall & climate"], limitation: "Observations, forecasts and historical composites are different products. A missing frame is not clear weather; these displays are not a warning service.", resources: [{ title: "Event Observatory", href: "/observatory" }, { title: "Heat & Rain Lab · daily observations, 2020–2025", href: "/labs/heat-and-rain" }, { title: "Daily Air Quality Lab · reported county AQI", href: "/labs/daily-air-quality" }, { title: "Sunlight & Sky Lab · modeled daily energy", href: "/labs/sunlight-and-sky" }] },
  { id: "disaster", title: "Hazards & disasters", group: "Earth & environment", description: "Inspect flood, fire, smoke, seismic and disaster-declaration context.", facets: ["Flooding", "Fire & smoke", "Seismic events", "Declared disasters"], limitation: "Declaration areas, hazard zones, detections and observations do not share one footprint and do not establish current safety.", resources: [{ title: "Event Observatory", href: "/observatory" }] },
  { id: "water", title: "Water & watersheds", group: "Earth & environment", description: "Connect station observations, rivers, watershed boundaries and modeled water guidance.", facets: ["River observations", "Hydrography & basins", "Water forecasts"], limitation: "A gauge reading does not establish flow across a river or basin. Modeled guidance remains separate from observations.", resources: [{ title: "Water observations in the Observatory", href: "/observatory" }, { title: "Water Chemistry near Sedgwick", href: "/labs/water-chemistry" }, { title: "2012 Drought Replay", href: "/labs/drought-replay" }, { title: "County Drought Lab · 105 counties, 2020–2025", href: "/labs/county-drought" }] },
  { id: "groundwater", title: "Aquifers & groundwater", group: "Earth & environment", description: "Explore aquifer extents, High Plains maps and groundwater monitoring references.", facets: ["Aquifer extents", "Depth & thickness", "Monitoring wells"], limitation: "Overlays have different vintages and depth meanings. Well locations and aquifer extents do not establish underground flow or a continuous geological model.", resources: [{ title: "Inspect mapped records", href: "/?maptab=inspect&mapui=open" }] },
  { id: "geology", title: "Geology & subsurface", group: "Earth & environment", description: "Explore KGS monitoring wells, recorded WWC5 well and core locations, and live oil, gas and mine points on the map.", facets: ["Wells & cores", "Oil, gas & mines", "Seismic monitoring", "Landforms"], limitation: "Crowded views group recorded locations; zoom in for individual source points. Live resource queries may be incomplete or unavailable. Source coordinates do not establish a continuous underground model or surveyed trajectories.", resources: [{ title: "Inspect mapped records", href: "/?maptab=inspect&mapui=open" }] },
  { id: "terrain", title: "Terrain & elevation", group: "Earth & environment", description: "Read elevation mosaics, hillshade, slope and calculated daylight together.", facets: ["Elevation", "Slope & hillshade", "Light & shadow"], limitation: "Mixed acquisition dates and display exaggeration must remain visible. Hillshade and slope colors are not survey measurements.", resources: [{ title: "Terrain appearance", href: "/?maptab=scene&mapui=open" }] },
  { id: "ecology", title: "Ecology & land cover", group: "Earth & environment", description: "Use NLCD land cover, public and protected lands, imagery and water networks as context for ecological questions.", facets: ["Vegetation & land cover", "Public & protected lands", "Water corridors", "Landscape change"], limitation: "Land-cover classes and satellite composites do not prove species presence, habitat condition or critical-habitat status. No species inventory is connected here.", resources: [{ title: "Imagery catalogue", href: "/earth-engine" }] },
  { id: "agriculture", title: "Agriculture & soils", group: "Earth & environment", description: "Compare land cover, crop classes, soil-moisture context, rainfall estimates and the drought outlook.", facets: ["Crop history & soils", "Growing season & frost", "Rainfall & drought"], limitation: "Crop classes do not establish ownership or current farming activity. Modeled soil moisture is separate from sampled soil and agronomic advice.", resources: [{ title: "Imagery catalogue", href: "/earth-engine" }, { title: "Soil Profile Lab · five measured depths", href: "/labs/soil-profile" }, { title: "County Drought Lab · weekly county-area assessments", href: "/labs/county-drought" }, { title: "Farm season planner · pumping, forage and calendar", href: "/farm-season" }, { title: "Grain markets & freight · cash bids and trade replay", href: "/science/wheat-trade" }] },
  { id: "flora", title: "Flora & vegetation", group: "Earth & environment", description: "Explore mapped vegetation cover, annual plant-record density and crop context with their separate dates and methods.", facets: ["Vegetation & wetlands", "Plant-record density", "Crop context"], limitation: "Land cover is a classification, not a species inventory. GBIF hexagons summarize records, not abundance or absence. Exact plant sites and reviewed Flora evidence are not connected.", resources: [{ title: "Plant sources & limitations", href: "/observatory/sources#ecology" }, { title: "Imagery catalogue", href: "/earth-engine" }] },
  { id: "fauna", title: "Fauna & wildlife", group: "Earth & environment", description: "Compare annual GBIF animal-record coverage with KDWP wildlife-management areas and optional vegetation context.", facets: ["Animal-record density", "Wildlife-management areas", "Collecting effort & safeguards"], limitation: "GBIF density counts records, not animals or population trends. KDWP areas are management boundaries, not animal habitat or legal access; sensitive sites stay withheld. Reviewed Fauna evidence is not connected.", resources: [{ title: "Animal sources & limitations", href: "/observatory/sources#ecology" }, { title: "KDWP area records", href: "https://ksoutdoors.gov/Hunting/Where-to-Hunt-in-Kansas" }] },
  { id: "history", title: "History & cultural context", group: "People & place", description: "Explore National Register places, dated transportation maps, Census editions and attributed historical research.", facets: ["Historic places & landmarks", "Historic maps & routes", "People & events", "Archives & accounts"], limitation: "A historical account or current survey overlay does not establish past ownership, identity or exact archaeological locations. Research entries remain distinct from released evidence.", resources: [{ title: "People & events research", href: "/history/people-events" }, { title: "Kansas history · 1909", href: "/history/prentis-1909" }, { title: "Historic map sheets", href: "/?maptab=history&mapui=open" }, { title: "Douglas County post-office timeline", href: "/labs/ghost-towns" }, { title: "Newspaper Pulse", href: "/labs/newspaper-pulse" }] },
  { id: "land", title: "Land ownership & purpose", group: "People & place", description: "Organize survey references, lease-case context, land use and soil information.", facets: ["Survey & cadastral reference", "Lease cases", "Land use & cover", "Ownership evidence"], limitation: "Land ownership instruments are not connected to this Explorer. PLSS divisions are survey references; matched BLM lease cases are not exact lease boundaries, deeds or proof of ownership. Unreleased records and private parcel detail stay off the map.", resources: [{ title: "Released knowledge search", href: "/knowledge" }] },
  { id: "people", title: "People & communities", group: "People & place", description: "Explore aggregate population and housing context alongside attributed people-and-event research.", facets: ["Population & housing", "Communities & places", "People & events"], limitation: "Census counts describe areas, not individuals. Historical research does not resolve living-person identity, ancestry, DNA or property ownership. Restricted personal detail remains unavailable.", resources: [{ title: "Government & civic atlas", href: "/civic" }, { title: "People & events research", href: "/history/people-events" }, { title: "Released knowledge search", href: "/knowledge" }] },
  { id: "government", title: "Government & civic", group: "People & place", description: "Explore Kansas’s four U.S. House districts, then compare counties and places and follow official government records.", facets: ["Congressional districts", "Counties & seats", "Offices & public records"], limitation: "Boundaries are display geography from OpenStreetMap and the Census, not legal descriptions. Office and record links are references, not advice or endorsements.", resources: [{ title: "Kansas Civic Atlas", href: "/civic" }] },
  { id: "places", title: "Places & boundaries", group: "People & place", description: "Orient by counties, survey divisions, watersheds and saved investigation places.", facets: ["Counties & communities", "Survey divisions", "Watershed boundaries"], limitation: "Reference geography has its own edition and purpose. County, watershed, survey and ownership boundaries are not interchangeable.", resources: [{ title: "Released place knowledge", href: "/knowledge" }] },
  { id: "public-safety", title: "Public safety & civic geography", group: "People & place", description: "Orient by Kansas civic geography and optionally view community-reported plate-reader areas.", facets: ["Counties & communities", "Civic boundaries", "Reported plate-reader areas"], limitation: "Crime and justice feeds are not connected. The map has no live incident feed. Community reports are generalized and mapped gaps do not establish safety. Personal and precise incident details stay withheld.", resources: [{ title: "Source catalogue", href: "/observatory/sources" }, { title: "Government context", href: "/civic" }] },
  { id: "science", title: "Science & observations", group: "Research & reference", description: "Browse measurements, remote sensing, calculated context and model products across disciplines.", facets: ["Observations & monitoring", "Remote sensing", "Models & methods"], limitation: "Grouping observations and models does not make them equivalent. Check method, units, time, uncertainty and evidence support before drawing a conclusion.", resources: [{ title: "Research pathways · across Kansas disciplines", href: "/science?show=sources#research-pathways" }, { title: "Science & Labs · questions and reports", href: "/science" }, { title: "Daily Air Quality Lab · EPA daily records", href: "/labs/daily-air-quality" }, { title: "Sunlight & Sky Lab · NASA modeled energy", href: "/labs/sunlight-and-sky" }, { title: "Event Observatory", href: "/observatory" }, { title: "Source catalogue", href: "/observatory/sources" }] },
  { id: "sky", title: "Sky & solar context", group: "Research & reference", description: "Explore modeled daily sunlight energy, calculated daylight and the map’s astronomical presentation tools.", facets: ["Modeled solar energy", "Daylight & twilight", "Sun geometry", "Night-sky presentation"], limitation: "NASA POWER energy is coarse grid model context, separate from calculated daylight geometry. Neither establishes individual-site energy yield or observed cloud cover. Sky appearance is presentation and does not establish visibility or weather conditions.", resources: [{ title: "Sunlight & Sky Lab · modeled horizontal energy", href: "/labs/sunlight-and-sky" }, { title: "Sky appearance", href: "/?maptab=scene&mapui=open" }] },
  { id: "evidence", title: "Evidence & research tools", group: "Research & reference", description: "Organize source inspection, citations, comparison, reports and governance workflows.", facets: ["Sources & citations", "Time & comparison", "Rights & review", "Reports & correction"], limitation: "A tool’s presence or repository maturity label does not prove a live evidence service, approved dataset, release or publication.", resources: [{ title: "Released knowledge search", href: "/knowledge" }, { title: "Source catalogue", href: "/observatory/sources" }] },
] satisfies TopicDefinition[]).map(topic => Object.freeze({ ...topic, facets: Object.freeze(topic.facets), resources: Object.freeze(topic.resources) })));

export const topicDefinition = (id: LayerWorkspace) => TOPIC_STRUCTURE.find(topic => topic.id === id);
export function restoreTopic(value: string | null): LayerWorkspace {
  return TOPIC_STRUCTURE.some(topic => topic.id === value) ? value as TopicId : "all";
}
export const topicSearchText = (ids: readonly LayerWorkspace[]) => ids.map(id => {
  const topic = topicDefinition(id);
  return topic ? topic.title : "";
}).join(" ");
export type CatalogFilter = "all" | "selected" | "attention";
export type CatalogStatus = Readonly<{ selected: boolean; held: boolean; state: string; canDisplay: boolean }>;

export function catalogDisplayStatus(status: CatalogStatus): string {
  if (!status.selected) return "Not selected";
  if (status.held) return "Held";
  if (status.state === "error") return "Unavailable";
  if (status.state === "loading") return "Loading";
  if (status.state === "empty") return "Selected · no features in response";
  if (!status.canDisplay) return "Selected · not displayed";
  if (status.state === "partial") return "Displayed · partial response";
  return status.state === "ready" ? "Displayed" : "Selected";
}

/** Catalog filtering is a projection; it never writes visibility. */
export function catalogFilterMatches(filter: CatalogFilter, status: CatalogStatus): boolean {
  return filter === "all" || filter === "selected" && status.selected
    || filter === "attention" && status.selected && (status.held || !status.canDisplay || ["error", "partial", "empty"].includes(status.state));
}

export const DISASTER_SOURCE_IDS: readonly OfficialContextId[] = Object.freeze([
  "fema-disaster-declarations", "fema-flood-zones",
  "usgs-streamflow", "noaa-nwps-gauges", "noaa-nwm-analysis", "noaa-nwm-short-range",
  "usgs-earthquakes", "raspberry-shake-stations", "noaa-hms-smoke",
  "nasa-firms-active-fire", "nasa-gibs-fire-points", "nifc-fire-reports",
  "nws-alerts", "nws-radar", "noaa-goes-geocolor", "nws-forecast-wind",
  "noaa-lightning-density", "nasa-lightning-climatology",
  "noaa-spc-fire-weather", "noaa-cpc-drought-outlook",
]);
export const LAND_SOURCE_IDS: readonly OfficialContextId[] = Object.freeze([
  "blm-mlrs-leases-authorized", "blm-mlrs-leases-closed",
  "blm-plss-townships", "blm-plss-sections", "blm-plss-intersected",
]);

export const TRANSPORT_SOURCE_IDS: readonly OfficialContextId[] = Object.freeze(["deflock-alpr", "kdot-bridges-state", "kdot-bridges-local", "kdot-bridges-historic", "kdot-bridges-old", "kdot-bridges-closed", "kdot-roads-1918", "kdot-roads", "kdot-rail-active", "kdot-rail-abandoned"]);

/** Catalog category of a clicked official-source feature. Exhaustive by source identity, so a new
 * source cannot silently fall into an unrelated category. */
export const OFFICIAL_SOURCE_CATEGORY: Readonly<Record<OfficialContextId, LayerCategory>> = Object.freeze({
  "census-congress-119": "Reference boundaries & locators",
  "census-counties": "Reference boundaries & locators",
  "blm-plss-townships": "Reference boundaries & locators",
  "blm-plss-sections": "Reference boundaries & locators",
  "blm-plss-intersected": "Reference boundaries & locators",
  "blm-mlrs-leases-authorized": "Reference boundaries & locators",
  "blm-mlrs-leases-closed": "Reference boundaries & locators",
  "uswtdb-wind-turbines": "Settlements & cities",
  "deflock-alpr": "Roads, rail & movement",
  "kdot-roads": "Roads, rail & movement",
  "kdot-roads-1918": "Roads, rail & movement",
  "kdot-rail-active": "Roads, rail & movement",
  "kdot-rail-abandoned": "Roads, rail & movement",
  "kdot-bridges-state": "Roads, rail & movement",
  "kdot-bridges-local": "Roads, rail & movement",
  "kdot-bridges-historic": "Roads, rail & movement",
  "kdot-bridges-old": "Roads, rail & movement",
  "kdot-bridges-closed": "Roads, rail & movement",
  "kgs-aquifer-alluvial": "Hydrology & water",
  "kgs-aquifer-dakota": "Hydrology & water",
  "kgs-aquifer-glacial-drift": "Hydrology & water",
  "kgs-aquifer-high-plains": "Hydrology & water",
  "kgs-aquifer-ozark": "Hydrology & water",
  "kgs-aquifer-osage": "Hydrology & water",
  "kgs-aquifer-flint-hills": "Hydrology & water",
  "kgs-water-table": "Hydrology & water",
  "kgs-saturated-thickness": "Hydrology & water",
  "kgs-depth-to-water": "Hydrology & water",
  "kgs-monitoring-wells": "Hydrology & water",
  "usgs-streamflow": "Hydrology & water",
  "noaa-nwps-gauges": "Hydrology & water",
  "usgs-3dhp-hydrography": "Hydrology & water",
  "usgs-wbd-watersheds": "Hydrology & water",
  "noaa-nwm-analysis": "Hydrology & water",
  "noaa-nwm-short-range": "Hydrology & water",
  "usgs-3dep-hillshade": "Geology & landforms",
  "usgs-3dep-slope": "Geology & landforms",
  "usgs-earthquakes": "Geology & landforms",
  "raspberry-shake-stations": "Geology & landforms",
  "usgs-padus-lands": "Habitat, fauna & flora",
  "kdwp-wildlife-areas": "Habitat, fauna & flora",
  "kdwp-wiha-access": "Habitat, fauna & flora",
  "nrcs-ssurgo-soils": "Agriculture",
  "nps-nrhp-places": "Historical geography",
  "nps-historic-trails": "Historical geography",
  "nps-trail-places": "Historical geography",
  "noaa-hms-smoke": "Fire, smoke & hazards",
  "nasa-firms-active-fire": "Fire, smoke & hazards",
  "nasa-gibs-fire-points": "Fire, smoke & hazards",
  "nifc-fire-reports": "Fire, smoke & hazards",
  "noaa-spc-fire-weather": "Fire, smoke & hazards",
  "fema-flood-zones": "Weather & hazards",
  "fema-disaster-declarations": "Weather & hazards",
  "noaa-cpc-drought-outlook": "Weather & hazards",
  "noaa-goes-geocolor": "Weather & hazards",
  "nws-alerts": "Weather & hazards",
  "nws-radar": "Weather & hazards",
  "nws-forecast-wind": "Weather & hazards",
  "noaa-lightning-density": "Weather & hazards",
  "nasa-lightning-climatology": "Weather & hazards",
});

export const LAYER_WORKSPACES: readonly (readonly [LayerWorkspace, string])[] = Object.freeze([
  ["all", "All topics"], ...TOPIC_STRUCTURE.map(topic => [topic.id, topic.title] as const),
]);

const weatherIds = ["nws-alerts", "nws-radar", "nws-forecast-wind", "noaa-goes-geocolor", "noaa-lightning-density", "nasa-lightning-climatology"];
const waterIds = ["usgs-streamflow", "noaa-nwps-gauges", "usgs-3dhp-hydrography", "usgs-wbd-watersheds", "noaa-nwm-analysis", "noaa-nwm-short-range"];
const terrainIds = ["usgs-3dep-hillshade", "usgs-3dep-slope"];
const seismicIds = ["usgs-earthquakes", "raspberry-shake-stations"];
const groundwaterIds = ["kgs-aquifer-alluvial", "kgs-aquifer-dakota", "kgs-aquifer-glacial-drift", "kgs-aquifer-high-plains", "kgs-aquifer-ozark", "kgs-aquifer-osage", "kgs-aquifer-flint-hills", "kgs-water-table", "kgs-saturated-thickness", "kgs-depth-to-water", "kgs-monitoring-wells"];
const historicalTransportIds = ["kdot-roads-1918", "kdot-rail-abandoned", "kdot-bridges-historic", "kdot-bridges-old", "kdot-bridges-closed"];

/** November 2026 discovery layers: explicit membership by source identity. */
const discoveryTopics: Readonly<Record<string, readonly TopicId[]>> = Object.freeze({
  "noaa-spc-fire-weather": ["weather", "science"],
  "noaa-cpc-drought-outlook": ["weather", "agriculture", "water", "science"],
  "usgs-padus-lands": ["ecology", "land", "places"],
  "uswtdb-wind-turbines": ["engineering", "science"],
  "nps-nrhp-places": ["history", "places"],
  "nps-historic-trails": ["history", "places"],
  "nps-trail-places": ["history", "places"],
  "nrcs-ssurgo-soils": ["agriculture", "land", "science"],
  "kdwp-wildlife-areas": ["ecology", "fauna", "land", "places"],
  "kdwp-wiha-access": ["ecology", "fauna", "land"],
});

/** Source identity, rather than provider name or a broad domain string, determines membership. */
export function officialSourceTopics(id: string): readonly TopicId[] {
  const topics = new Set<TopicId>();
  if (DISASTER_SOURCE_IDS.includes(id as OfficialContextId)) topics.add("disaster");
  if (LAND_SOURCE_IDS.includes(id as OfficialContextId)) topics.add("land");
  if (TRANSPORT_SOURCE_IDS.includes(id as OfficialContextId)) { topics.add("transport"); topics.add("engineering"); }
  if (id === "deflock-alpr") topics.add("public-safety");
  if (weatherIds.includes(id) || ["noaa-hms-smoke", "usgs-streamflow"].includes(id)) topics.add("weather");
  if (waterIds.includes(id)) topics.add("water");
  if (terrainIds.includes(id)) { topics.add("terrain"); topics.add("geology"); topics.add("engineering"); }
  if (id === "usgs-wbd-watersheds" || id === "usgs-3dhp-hydrography") { topics.add("places"); topics.add("ecology"); }
  if (id === "usgs-wbd-watersheds" || id === "usgs-3dhp-hydrography" || id === "fema-flood-zones") topics.add("engineering");
  if (groundwaterIds.includes(id)) { topics.add("groundwater"); topics.add("geology"); topics.add("water"); }
  if (seismicIds.includes(id)) topics.add("geology");
  if (["blm-plss-townships", "blm-plss-sections", "blm-plss-intersected"].includes(id)) { topics.add("places"); topics.add("engineering"); }
  if (id === "census-congress-119") topics.add("government");
  if (id === "census-counties") { topics.add("places"); topics.add("people"); topics.add("history"); topics.add("government"); }
  if (discoveryTopics[id]) for (const topic of discoveryTopics[id]) topics.add(topic);
  if (historicalTransportIds.includes(id) || id === "fema-disaster-declarations" || id === "nasa-lightning-climatology" || id === "blm-mlrs-leases-closed") topics.add("history");
  if (["nws-alerts", "nws-radar", "nws-forecast-wind", "noaa-goes-geocolor"].includes(id)) topics.add("agriculture");
  if (weatherIds.includes(id) || waterIds.includes(id) || terrainIds.includes(id) || seismicIds.includes(id) || groundwaterIds.includes(id) || ["noaa-hms-smoke", "nasa-firms-active-fire", "nasa-gibs-fire-points"].includes(id)) topics.add("science");
  return Array.from(topics);
}

export function specialtyLayerTopics(id: string): readonly TopicId[] {
  if (id === "fauna-records") return ["fauna", "ecology"];
  if (id === "daylight") return ["terrain", "disaster", "science", "sky"];
  if (id === "soil" || id === "crop") return ["water", "land", "agriculture", "science"];
  if (id === "reviewed-water") return ["water", "science"];
  if (id === "reviewed-weather") return ["weather", "disaster", "water", "agriculture", "science"];
  if (id === "reviewed-soil") return ["agriculture", "water", "land", "science"];
  if (id === "reviewed-storm-events") return ["weather", "disaster", "history", "science"];
  if (id === "reviewed-earthquakes") return ["geology", "disaster", "science"];
  if (id === "aviation") return ["aviation", "weather", "engineering"];
  return [];
}

export const SPECIALTY_LAYER_CATALOG = Object.freeze([
  { id: "fauna-records", title: "Animal records · GBIF" },
  { id: "daylight", title: "Daylight & twilight" }, { id: "soil", title: "Soil moisture" },
  { id: "crop", title: "Soil moisture 1 km hybrid" }, { id: "reviewed-water", title: "Reviewed water stations" },
  { id: "reviewed-weather", title: "Reviewed daily weather" }, { id: "aviation", title: "Airspace, airports & aviation weather" },
]);

export function registryLayerTopics(domain: string): readonly TopicId[] {
  const topics = new Set<TopicId>();
  if (/history|histor|archaeolog/i.test(domain)) topics.add("history");
  if (/people|communit|population/i.test(domain)) topics.add("people");
  if (/hydro|water/i.test(domain)) topics.add("water");
  if (/weather|atmospher|climat/i.test(domain)) topics.add("weather");
  if (/land|soil/i.test(domain)) topics.add("land");
  if (/geolog|subsurface/i.test(domain)) topics.add("geology");
  if (/flora|fauna|habitat|ecolog/i.test(domain)) topics.add("ecology");
  if (/flora/i.test(domain)) topics.add("flora");
  if (/fauna/i.test(domain)) topics.add("fauna");
  if (/crime|justice|public[ _/-]?safety/i.test(domain)) topics.add("public-safety");
  if (/agricultur/i.test(domain)) topics.add("agriculture");
  if (/road|rail|transport/i.test(domain)) topics.add("transport");
  if (/infrastruct|engineer/i.test(domain)) topics.add("engineering");
  if (/terrain|elevation/i.test(domain)) topics.add("terrain");
  if (/hazard|disaster/i.test(domain)) topics.add("disaster");
  if (/place|boundar|locator/i.test(domain) || topics.size === 0) topics.add("places");
  return Array.from(topics);
}

const atlasMembership: Readonly<Record<string, readonly TopicId[]>> = {
  "kansas-overview": ["places", "people", "water"], "county-atlas": ["places", "people", "history"],
  "terrain-landforms": ["terrain", "geology", "engineering", "science"], "living-waters": ["water", "ecology", "science"],
  "smoke-transport": ["disaster", "weather", "science"],
};
export const atlasViewTopics = (id: string): readonly TopicId[] => atlasMembership[id] ?? [];

const featureMembership: Readonly<Record<string, readonly TopicId[]>> = {
  "huc-crosswalk": ["water", "places", "science"], "air-quality": ["weather", "disaster", "science"],
  "environmental-cadence": ["weather", "science"], "ndvi-change": ["ecology", "agriculture", "science"],
  "anomaly-scorecard": ["science", "disaster"], "soil-change": ["agriculture", "land", "science"],
  "streamflow-qc": ["water", "science"], "layer-lineage": ["history"], "story-player": ["history", "people"],
  "consent-card": ["people", "land"], "redaction-preview": ["people", "land"], "reveal-session": ["people", "land"],
  "compare": ["science", "history"], "map-runtime": ["engineering"], "maplibre-runtime": ["engineering"],
};
/** Keep original feature maturity and owning area untouched; subjects are additional facets. */
export const featureTopics = (id: string): readonly TopicId[] => ["evidence", ...(featureMembership[id] ?? [])];
export function functionTopics(id: string): readonly TopicId[] {
  if (["timeline-scrub", "compare-releases", "compare", "story-node", "story", "correction"].includes(id)) return ["evidence", "history", "science"];
  if (["map-navigation", "explore", "feature-click", "legend-view", "diagnostics", "debug-proof-view"].includes(id)) return ["evidence", "engineering", "science"];
  return ["evidence"];
}

export function sourceMinimumZoom(source: OfficialContextSource): number {
  return source.minDisplayZoom ?? (source.id === "usgs-3dep-hillshade" || source.id === "usgs-3dep-slope" ? 7 : 0);
}

export function sourceNeedsCloserView(source: OfficialContextSource, selected: boolean, held: boolean, state: string, zoom: number): boolean {
  return selected && !held && state !== "error" && zoom < sourceMinimumZoom(source);
}

/** These families remain visible as holds until an adapter and its geometry are verified. */
export const DISASTER_COVERAGE_HOLDS = Object.freeze([
  { title: "NOAA Storm Events", detail: "Historical event points, county records, and reported impacts cannot share one footprint.", sourceUrl: "https://www.ncei.noaa.gov/access/storm-events-database/" },
  { title: "Drought and harmful algal blooms", detail: "Source-specific dates, scale, and waterbody extent remain to be validated.", sourceUrl: "https://www.drought.gov/states/kansas" },
]);

export function filterOfficialSources(
  sources: readonly OfficialContextSource[], workspace: LayerWorkspace, query: string,
): OfficialContextSource[] {
  const term = query.trim().toLowerCase();
  return sources.filter(source => (workspace === "all" || officialSourceTopics(source.id).includes(workspace))
    && (!term || `${source.id} ${source.title} ${source.shortTitle} ${source.organization} ${source.domain} ${topicSearchText(officialSourceTopics(source.id))}`.toLowerCase().includes(term)))
    .sort((a, b) => Number(b.defaultVisibility) - Number(a.defaultVisibility));
}

/** The catalog is only a projection of existing owners. Never mount by these results. */
export type LayerBrowseView = "official" | "selected" | "local";

/** Serialize only catalogue navigation; source selection, camera and evidence keys stay untouched. */
export function serializeTopicSelection(params: URLSearchParams, topic: LayerWorkspace, view: LayerBrowseView): void {
  const boundedTopic = restoreTopic(topic);
  if (boundedTopic === "all") params.delete("topic");
  else params.set("topic", boundedTopic);
  if (view === "local") params.set("layerView", "imagery");
  else if (view === "selected") params.set("layerView", "selected");
  else params.delete("layerView");
}

export type LayerCatalogEntry = Readonly<{ id: string; title: string; keywords: string; topics: readonly LayerWorkspace[]; selected: boolean; imagery?: boolean }>;
export function layerEntryMatches(entry: LayerCatalogEntry, view: LayerBrowseView, topic: LayerWorkspace, query: string): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return (view !== "selected" || entry.selected) && (view !== "local" || entry.imagery === true) && (view !== "official" || !entry.imagery)
    && (topic === "all" || entry.topics.includes(topic))
    && terms.every(term => `${entry.title} ${entry.keywords} ${entry.id} ${topicSearchText(entry.topics)}`.toLowerCase().includes(term));
}
export function selectedCatalogCount(entries: readonly LayerCatalogEntry[]): number {
  return new Set(entries.filter(entry => entry.selected).map(entry => entry.id)).size;
}
export function imageryTopics(id: string): readonly LayerWorkspace[] {
  if (id === "ee-3dep") return ["terrain", "geology", "engineering", "science"];
  if (/^ee-(chirps|prism-monthly|prism-daily|terraclimate)$/.test(id)) return ["water", "weather", "disaster", "agriculture", "science"];
  if (id === "ee-cdl") return ["land", "agriculture", "ecology", "science"];
  if (/^ee-(sentinel2|landsat[45789])$/.test(id)) return ["land", "ecology", "agriculture", "flora", "science", "history"];
  return [];
}
