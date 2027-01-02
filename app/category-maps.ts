import type { TopicId } from "./layer-workspaces";
import type { OfficialContextId } from "./live-context";
import type { BasemapKey } from "./map-runtime";
import type { SceneRecipe } from "./scene-studio";

/**
 * Category maps: the map look each start-page subject opens with. One entry per
 * topic names its basemap, renderer, camera and a few starter context layers,
 * so the welcome, the Layers panel and shared URLs agree on what "the aviation
 * map" or "the water map" is. Choosing one is presentation and navigation:
 * starters are existing provider-context switches, never admitted evidence.
 */
export type CategoryScene = "2d" | "terrain" | "globe";
export type CategoryCamera = Readonly<{ center: readonly [number, number]; zoom: number; pitch: number; bearing: number }>;
export type CategoryMap = Readonly<{
  topic: TopicId;
  /** Short name for the map look, shown on cards and in the scene dock. */
  name: string;
  /** What the visitor will see, in one sentence. */
  lede: string;
  /** One thing to try on this map, shown in the tip strip while the map is open. */
  tip: string;
  basemap: BasemapKey;
  scene: CategoryScene;
  /** Explicit elevation provider for this category only; others retain their current choice. */
  terrainProvider?: "mapzen" | "usgs-3dep";
  camera: CategoryCamera;
  starters: readonly OfficialContextId[];
  /** Existing provider layers offered on demand; never enabled by opening a look. */
  contextLayers?: readonly Readonly<{ id: OfficialContextId; title: string; note: string }>[];
  /** Specialty overlays this look switches on, such as the 3D airspace layer. */
  overlays?: readonly ("aviation" | "population")[];
  /**
   * Explorer tools the dock offers for this look. `transect` starts the
   * existing terrain investigation: draw a line, then preview its
   * unexaggerated display-DEM profile. `flow` switches the Scene studio's
   * flowing-water effect on or off. `underground` opens the Underground view
   * of recorded well logs, cores and aquifer sections. `daylight` shows the
   * calculated night side and twilight bands at the current time. `area`
   * starts the existing polygon measurement for outlining a field or parcel.
   * `radar` opens the live NOAA radar loop on the map. `population` shows or
   * hides the county population prisms and their Kansas density-group legend.
   * `soil` shows NASA SMAP L4 modelled soil moisture (9 km cells) at a chosen
   * depth, pulling a field-scale view out to the region the cells describe.
   * `aquifer` switches the High Plains map between KGS saturated thickness,
   * depth to water and the aquifer extent, with the KGS classes as its legend.
   * `reviewed` steps through the reviewed hourly snapshots the site's own
   * database holds for the look's source (gauges or alerts). `photoreal`
   * drapes the 2024 one-foot Kansas aerial on the USGS 3DEP DEM at true
   * vertical scale, with OSM building heights, and flies to real landscapes.
   */
  tools?: readonly ("transect" | "flow" | "underground" | "daylight" | "area" | "radar" | "population" | "soil" | "aquifer" | "reviewed" | "photoreal" | "quakes" | "outlook" | "reports" | "drought" | "flood" | "fema" | "rainfall" | "landcover" | "plants" | "animals" | "crops" | "farm-planning" | "field-almanac" | "legislature" | "tornadoes" | "wells" | "surface" | "sunyear")[];
  /**
   * The light this look opens under, by scene recipe: only its atmosphere and
   * sun azimuth are applied, never its effect settings. Relief reads best under
   * a raking sun, weather on a dark sky.
   */
  light?: SceneRecipe;
  /** Three colours that sketch the basemap on the start card. */
  swatch: readonly [string, string, string];
}>;

export type CategoryTool = NonNullable<CategoryMap["tools"]>[number];

const STATEWIDE = Object.freeze({ center: [-98.38, 38.48] as const, zoom: 5.9, pitch: 0, bearing: 0 });
const tilted = (pitch: number, bearing: number, zoom = 6.1, center: readonly [number, number] = STATEWIDE.center): CategoryCamera =>
  Object.freeze({ center, zoom, pitch, bearing });

export const CATEGORY_MAPS: Readonly<Record<TopicId, CategoryMap>> = Object.freeze({
  engineering: { topic: "engineering", name: "Structures in relief", lede: "State bridges on a lit 3D landscape where the Big Blue meets the Kansas River, so crossings read against the valleys they span.", tip: "Inspect bridge records near the view from Layers for this map, or draw a cross-section across a valley.", basemap: "network", scene: "terrain", camera: tilted(56, -16, 8.6, [-96.6, 39.17]), starters: ["kdot-bridges-state"], tools: ["transect"], light: "survey", swatch: ["#f2efe9", "#d6553a", "#3a3a3a"] },
  transport: { topic: "transport", name: "Network map", lede: "KDOT highways and active rail around Wichita on a clean network base; zoom out for the statewide road classes.", tip: "KDOT roads and rail draw from city scale; zoom out for the statewide road classes on the base.", basemap: "network", scene: "2d", camera: Object.freeze({ center: [-97.34, 37.69] as const, zoom: 9, pitch: 0, bearing: 0 }), starters: ["kdot-roads", "kdot-rail-active"], swatch: ["#f2efe9", "#e08a3c", "#3a3a3a"] },
  aviation: { topic: "aviation", name: "Aviation chart", lede: "A sectional-style chart with the FAA airspace above it as 3D volumes, airports, drone ceilings and live weather.", tip: "FAA airspace drawn in 3D over the chart, with airports and drone ceilings. Display only; not for navigation.", basemap: "aviation-chart", scene: "terrain", camera: tilted(58, -18, 7.9, [-97.4, 37.72]), starters: [], overlays: ["aviation"], light: "daylight", swatch: ["#cfe0ae", "#14306a", "#f5d96a"] },
  weather: { topic: "weather", name: "Storms", lede: "Latest radar and active NWS alerts over towns. Play exact scans when you want motion; add other context on demand.", tip: "Latest scan + NWS alerts first. Play the radar loop for change over time; add other context separately.", basemap: "storm", scene: "2d", camera: STATEWIDE, starters: ["nws-alerts", "nws-radar"],
    contextLayers: [
      { id: "noaa-goes-geocolor", title: "GOES satellite", note: "Dated cloud imagery; may cover radar colours." },
      { id: "nws-forecast-wind", title: "Forecast wind", note: "Model guidance, not observed storm motion." },
      { id: "noaa-lightning-density", title: "Lightning density", note: "15-minute ground-network density, not individual strike locations." },
      { id: "noaa-hms-smoke", title: "Smoke footprints", note: "Analyst imagery footprints, not surface air quality." },
      { id: "usgs-streamflow", title: "River gauges", note: "Provisional station discharge, not flood extent." },
    ], tools: ["radar", "surface", "outlook", "reports", "rainfall", "tornadoes", "reviewed"], light: "blue", swatch: ["#12171d", "#3fae6a", "#e0c33a"] },
  disaster: { topic: "disaster", name: "Hazard watch", lede: "Alerts, satellite fire detections and fire reports on a dark base, and every FEMA disaster declaration for Kansas since 1953.", tip: "Select a fire detection to compare with fire reports; the FEMA record shades counties by declarations.", basemap: "storm", scene: "2d", camera: STATEWIDE, starters: ["nws-alerts", "nasa-gibs-fire-points", "nifc-fire-reports"], tools: ["fema", "reviewed"], light: "blue", swatch: ["#12171d", "#e8622c", "#f2c14e"] },
  water: { topic: "water", name: "River network", lede: "Stream gauges along glowing rivers, streams and lakes on a deep-water base, with NWS flood stages and river forecasts.", tip: "Select a gauge for its USGS discharge; Show flood forecasts gives NWS stage hydrographs.", basemap: "hydro", scene: "2d", camera: STATEWIDE, starters: ["usgs-streamflow"], tools: ["flow", "flood", "rainfall", "reviewed"], light: "blue", swatch: ["#0b1d2c", "#1c6a99", "#7fd3f7"] },
  groundwater: { topic: "groundwater", name: "Aquifer map", lede: "How much water-bearing High Plains aquifer is left: KGS 2022–2024 saturated thickness and depth to water, and measured levels at wells.", tip: "Switch views, pick a well for its measured water levels, or explore underground for well logs and cores.", basemap: "prairie", scene: "2d", camera: Object.freeze({ center: [-100.0, 38.45] as const, zoom: 6.2, pitch: 0, bearing: 0 }), starters: ["kgs-saturated-thickness"], tools: ["aquifer", "wells", "underground"], light: "survey", swatch: ["#17231f", "#7fb3b0", "#c9a466"] },
  geology: { topic: "geology", name: "Geology & subsurface", lede: "Kansas well, core, oil, gas and mine source locations over relief, with USGS earthquake windows and historical cadence.", tip: "Switch point layers, inspect source counts, or open Underground for well logs and core inventories.", basemap: "relief", scene: "terrain", camera: tilted(52, 20), starters: ["usgs-earthquakes"], tools: ["quakes", "transect", "underground", "reviewed"], light: "survey", swatch: ["#cdc884", "#a98965", "#c94c3c"] },
  // Open on a regional view inside Mapzen's usable detail. Close Kansas views
  // still request the finer USGS 3DEP display DEM after the camera settles.
  terrain: { topic: "terrain", name: "Relief model", lede: "Flint Hills relief at true vertical scale. Mapzen shows the regional view, with USGS 3DEP detail available as you zoom in.", tip: "Zoom in for finer USGS relief, or draw a cross-section to inspect unexaggerated elevations.", basemap: "relief", scene: "terrain", terrainProvider: "mapzen", camera: tilted(42, -20, 11, [-96.585, 39.09]), starters: [], tools: ["transect", "photoreal"], light: "golden", swatch: ["#86a866", "#dcc58f", "#a98965"] },
  ecology: { topic: "ecology", name: "Landscape imagery", lede: "Satellite imagery with watershed boundaries, and a 2021 land cover map (USGS National Land Cover Database) to read it by.", tip: "Show land cover, then click the map for the kind at a point. Watersheds are USGS units.", basemap: "imagery", scene: "2d", camera: STATEWIDE, starters: ["usgs-wbd-watersheds"], tools: ["landcover"], swatch: ["#3b4a2c", "#7d8f4e", "#a8c7d8"] },
  agriculture: { topic: "agriculture", name: "Field view", lede: "Kansas 2024 aerial imagery for reading fields up close, with NASA's modelled soil moisture and the weekly U.S. Drought Monitor.", tip: "Show soil moisture, or the Drought Monitor week by week since 2000; Measure an area outlines a field or pivot.", basemap: "kansas-aerial", scene: "2d", camera: Object.freeze({ center: [-100.9, 37.98] as const, zoom: 10.5, pitch: 0, bearing: 0 }), starters: [], tools: ["area", "soil", "drought", "rainfall", "landcover", "crops", "farm-planning", "field-almanac"], swatch: ["#5c6b3a", "#b7a36a", "#3f5d2e"] },
  history: { topic: "history", name: "Historic atlas", lede: "The 1918 road map and abandoned railroads along the Abilene–Salina corridor, on a parchment atlas of today's rails and towns.", tip: "The 1918 roads and abandoned rail are dated KDOT references over today's geography.", basemap: "historic", scene: "2d", camera: Object.freeze({ center: [-97.45, 38.86] as const, zoom: 8.2, pitch: 0, bearing: 0 }), starters: ["kdot-roads-1918", "kdot-rail-abandoned"], swatch: ["#efe4c8", "#4a3523", "#8c6d47"] },
  land: { topic: "land", name: "Survey grid", lede: "PLSS townships counted from the Sixth Principal Meridian and the 40th-parallel baseline: survey references, not ownership.", tip: "Townships count south from the 40th parallel; ranges count east and west of the Sixth Principal Meridian.", basemap: "topo", scene: "2d", camera: Object.freeze({ center: [-97.37, 39.62] as const, zoom: 8.4, pitch: 0, bearing: 0 }), starters: ["blm-plss-townships"], tools: ["area"], swatch: ["#eae4d3", "#b08a52", "#6c7a5a"] },
  people: { topic: "people", name: "Population in 3D", lede: "Every county as a column of 2020 Census people per square mile of land, by Kansas's density groups, or shaded by its change since 2010.", tip: "Columns rise 100 m per person per sq mi of land; select one for its counts, or show the change since 2010.", basemap: "civic", scene: "terrain", camera: tilted(54, -14, 6.3, [-97.3, 38.15]), starters: ["census-counties"], overlays: ["population"], tools: ["population"], swatch: ["#f3f1ec", "#e3dcef", "#6d559b"] },
  government: { topic: "government", name: "Kansas representation", lede: "Kansas congressional districts from statehood onward, and the 40 Senate and 125 House districts of the Kansas Legislature.", tip: "Choose a Congress or a chamber, then a district. Colors identify numbers, not parties.", basemap: "civic", scene: "2d", camera: STATEWIDE, starters: ["census-congress-119"], tools: ["legislature", "reviewed"], swatch: ["#f3f1ec", "#397f7a", "#7762a5"] },
  places: { topic: "places", name: "Reference map", lede: "Counties and watersheds on the civic base for orienting an investigation.", tip: "Select a county to start an investigation there; watershed lines show the drainage it sits in.", basemap: "civic", scene: "2d", camera: STATEWIDE, starters: ["census-counties", "usgs-wbd-watersheds"], swatch: ["#f3f1ec", "#9fc0d4", "#6d559b"] },
  science: { topic: "science", name: "Satellite view", lede: "NOAA GeoColor, infrared, water vapor and true color over Kansas and its neighbours, with source dates and availability.", tip: "Choose a product; check its scan time or image-date availability. The day–night line is calculated.", basemap: "standard", scene: "2d", camera: Object.freeze({ center: [-98.38, 38.5] as const, zoom: 5.4, pitch: 0, bearing: 0 }), starters: ["noaa-goes-geocolor"], tools: ["daylight"], swatch: ["#0b1830", "#2c6fb0", "#e8eef5"] },
  sky: { topic: "sky", name: "Sky globe", lede: "The globe under calculated daylight, and a year of sunrise, sunset and twilight for any Kansas place.", tip: "Show day and night for the terminator, or chart a year of daylight at a Kansas place; clouds are not shown.", basemap: "standard", scene: "globe", camera: Object.freeze({ center: [-98.38, 38.48] as const, zoom: 2.6, pitch: 0, bearing: 0 }), starters: [], tools: ["daylight", "sunyear"], swatch: ["#060c1c", "#3b4f8f", "#f2d27a"] },
  evidence: { topic: "evidence", name: "Reference base", lede: "The standard vector base with nothing extra switched on, for inspecting sources.", tip: "Select any mapped feature to open its source, time and limits in the Evidence Drawer.", basemap: "standard", scene: "2d", camera: STATEWIDE, starters: [], swatch: ["#efece4", "#9fb7c9", "#4d4a3f"] },
  flora: { topic: "flora", name: "Plants & vegetation", lede: "Plants and other land cover in 2021 (USGS National Land Cover Database), with plant-record hexagons by year and optional crop classes from USDA.", tip: "Click for the land-cover class. Add plant records by year; records and cover measure different things.", basemap: "prairie", scene: "2d", camera: STATEWIDE, starters: [], tools: ["landcover", "plants", "crops", "area"], swatch: ["#17231f", "#68ab5f", "#dfdfc2"] },
  fauna: { topic: "fauna", name: "Wildlife records & areas", lede: "Compare annual GBIF animal-record coverage with KDWP wildlife-management areas to plan further investigation.", tip: "Change the animal-record year; compare management areas. Add vegetation context only when useful.", basemap: "standard", scene: "2d", camera: STATEWIDE, starters: ["kdwp-wildlife-areas"], tools: ["animals", "landcover"], swatch: ["#efece4", "#d8ad61", "#7fbf6a"] },
  "public-safety": { topic: "public-safety", name: "Public-safety context", lede: "Civic reference geography. Plate-reader reports are optional context; crime, court and live incident feeds are not connected.", tip: "Open Layers for reported plate-reader areas. These are not crime reports or live camera activity.", basemap: "civic", scene: "2d", camera: STATEWIDE, starters: [], contextLayers: [{ id: "deflock-alpr", title: "Reported plate-reader areas", note: "Existing community reports, not crimes, live camera activity or emergency-response coverage." }], swatch: ["#f3f1ec", "#397f7a", "#7762a5"] },
} satisfies Record<TopicId, CategoryMap>);

export const categoryMap = (topic: string): CategoryMap | undefined =>
  Object.hasOwn(CATEGORY_MAPS, topic) ? CATEGORY_MAPS[topic as TopicId] : undefined;

/** Renderer-facing values for a category scene, matching activateMapRepresentation's modes. */
export const categorySceneLabel = (scene: CategoryScene): string =>
  scene === "terrain" ? "3D terrain" : scene === "globe" ? "Globe" : "2D map";


/** Card selections are ordered: the first topic owns the single basemap/camera.
 * Layer and tool unions never duplicate sources or admit additional data. */
export function normalizeCategoryTopics(values: readonly string[]): TopicId[] {
  return [...new Set(values.filter((id): id is TopicId => Object.hasOwn(CATEGORY_MAPS, id)))];
}
export function combineCategoryMaps(values: readonly string[], primary?: string) {
  const topics = normalizeCategoryTopics(values);
  if (!topics.length) return null;
  if (primary && topics.includes(primary as TopicId)) {
    topics.splice(topics.indexOf(primary as TopicId), 1);
    topics.unshift(primary as TopicId);
  }
  const first = CATEGORY_MAPS[topics[0]];
  const maps = topics.map(id => CATEGORY_MAPS[id]);
  const look: CategoryMap = topics.length === 1 ? first : {
    ...first,
    name: 'Your combined map',
    lede: `Starter layers from ${topics.length} topics, using the ${first.name.toLowerCase()} view.`,
    tip: 'Your selected topics share one map. Adjust individual layers or change your topics.',
    starters: [...new Set(maps.flatMap(map => [...map.starters]))],
    overlays: [...new Set(maps.flatMap(map => [...(map.overlays ?? [])]))],
    tools: [...new Set(maps.flatMap(map => [...(map.tools ?? [])]))],
    contextLayers: maps.flatMap(map => [...(map.contextLayers ?? [])]).filter((layer, index, all) => all.findIndex(item => item.id === layer.id) === index),
  };
  return { topics, look };
}
