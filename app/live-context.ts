import { CIVIC_SOURCE } from "./civic-districts";
import { DEFLOCK_SOURCE, DEFLOCK_COLOR } from "./deflock";
import { AQUIFER_RASTER_SOURCES, GROUNDWATER_SNAPSHOT_SOURCES } from "./aquifer-layers";
import { hiDpiExportUrl } from "./hd-rasters";
import { KANSAS_REFERENCE_SOURCES, KANSAS_REFERENCE_BOUNDS } from "./kansas-reference-layers";
import { KANSAS_DISCOVERY_SOURCES } from "./kansas-discovery-layers";
import { ACCESS_OVERVIEW_CLUSTER_PROPERTIES, ACCESS_OVERVIEW_CLUSTER_RADIUS, ACCESS_OVERVIEW_MAX_ZOOM, ACCESS_OVERVIEW_SOURCE_ID, accessOverviewPoints, HISTORIC_PLACE_CLUSTER_MAX_ZOOM, HISTORIC_PLACE_CLUSTER_PROPERTIES, HISTORIC_PLACE_CLUSTER_RADIUS, TRAIL_PLACE_CLUSTER_MAX_ZOOM, TRAIL_PLACE_CLUSTER_PROPERTIES, TRAIL_PLACE_CLUSTER_RADIUS } from "./context-clusters";
import { BRIDGE_CLOSED_COLOR, BRIDGE_CLUSTER_MAX_ZOOM, BRIDGE_CLUSTER_RADIUS, BRIDGE_ERA_STOPS, BRIDGE_FEED_IDS, BRIDGE_POSTED_COLOR, BRIDGE_UNKNOWN_ERA_COLOR } from "./kdot-bridges";
import { turbineColor, turbineDatedFilter, TURBINE_LAYERS, TURBINE_UNDATED_COLOR, turbineUndatedFilter, WIND_TURBINE_ID, WIND_TURBINE_SOURCE } from "./wind-turbines";
import type { FeatureCollection } from "geojson";
import type { ExpressionSpecification, GeoJSONSource, GeoJSONSourceSpecification, LayerSpecification, Map as MapLibreMap, RasterTileSource } from "./maplibre-seam";
import { noaaRadarTileUrl } from "./noaa-radar";
import { lightningTilePath, NASA_LIGHTNING_METADATA_URL, NASA_LIGHTNING_TILES } from "./lightning-data";
import { noaaSatelliteTileUrl, type NoaaSatelliteFrame } from "./noaa-satellite";
import { rememberGeoJSON, updateGeoJSON, setVisibleIfChanged, setPaintIfChanged } from "./map-performance";
import { balanceMapFills, balanceMapRasters, composeMapLayers, requestFillOpacity, requestRasterOpacity } from "./map-layer-composition";
import { BUILD_UTC_YEAR } from "./build-clock";
import { POPULATION_PRISM_LAYER_ID, PRISM_OPACITY, populationPrismLayer, populationPrismsOn } from "./population-prisms";
import { drawReviewedSnapshot } from "./reviewed-snapshot-layers";
import { civicDistrictColor, earthquakeColor, earthquakeRadius, FLOOD_STATUS, nwsSeverityColor } from "./map-keys";
import { globeOverviewPaintSize } from "./globe-context";
// Only exports the CI fire baseline (a pinned earlier renderer) also has, so its comparison build still links.
import { FIRE_HIT_RADIUS, refreshFireFootprints, syncFireDetectionDisplay, syncFireReportDisplay } from "./fire-detection-style";

export type OfficialContextId = "census-congress-119" | "uswtdb-wind-turbines" | "deflock-alpr" | "kgs-aquifer-alluvial" | "kgs-aquifer-dakota" | "kgs-aquifer-glacial-drift" | "kgs-aquifer-high-plains" | "kgs-aquifer-ozark" | "kgs-aquifer-osage" | "kgs-aquifer-flint-hills" | "kgs-water-table" | "kgs-saturated-thickness" | "kgs-depth-to-water" | "kgs-monitoring-wells" | "census-counties" | "usgs-streamflow" | "noaa-nwps-gauges" | "usgs-3dhp-hydrography" | "usgs-wbd-watersheds" | "noaa-nwm-analysis" | "noaa-nwm-short-range" | "usgs-earthquakes" | "noaa-hms-smoke" | "nasa-firms-active-fire" | "nasa-gibs-fire-points" | "nifc-fire-reports" | "noaa-goes-geocolor" | "raspberry-shake-stations" | "usgs-3dep-hillshade" | "usgs-3dep-slope" | "nws-alerts" | "nws-radar" | "nws-forecast-wind" | "nasa-lightning-climatology" | "noaa-lightning-density" | "blm-plss-townships" | "blm-plss-sections" | "blm-plss-intersected" | "blm-mlrs-leases-authorized" | "blm-mlrs-leases-closed" | "fema-disaster-declarations" | "kdot-roads" | "kdot-rail-active" | "kdot-rail-abandoned" | "kdot-bridges-state" | "kdot-bridges-local" | "kdot-bridges-historic" | "kdot-bridges-old" | "kdot-bridges-closed" | "kdot-roads-1918" | "fema-flood-zones" | "noaa-spc-fire-weather" | "noaa-cpc-drought-outlook" | "usgs-padus-lands" | "nps-nrhp-places" | "nrcs-ssurgo-soils" | "kdwp-wildlife-areas" | "kdwp-wiha-access" | "nps-historic-trails" | "nps-trail-places";
export type OfficialContextFeedId = "census-congress-119" | "uswtdb-wind-turbines" | "deflock-alpr" | "census-counties" | "usgs-streamflow" | "noaa-nwps-gauges" | "usgs-earthquakes" | "nws-alerts" | "noaa-hms-smoke" | "nasa-gibs-fire-points" | "nifc-fire-reports" | "raspberry-shake-stations" | "fema-disaster-declarations" | "nps-nrhp-places" | "kdwp-wildlife-areas" | "kdwp-wiha-access" | "nps-historic-trails" | "nps-trail-places" | "kdot-bridges-state" | "kdot-bridges-local" | "kdot-bridges-historic" | "kdot-bridges-old" | "kdot-bridges-closed";
export type OfficialContextState = "idle" | "loading" | "ready" | "empty" | "partial" | "error";

export type OfficialContextPayload = Readonly<{
  smokeCoverage?: { day: string | null; firstDay: string; availableDays: string[]; missingDays: string[] };
  feed: OfficialContextFeedId;
  state: "ready" | "empty" | "partial";
  retrievedAt: string;
  upstreamUpdatedAt: string | null;
  sourceDay?: string;
  license?: string;
  featureCount: number;
  data: FeatureCollection;
  source: string;
  limitation: string;
  truncated: boolean;
}>;

export type OfficialContextSource = Readonly<{
  id: OfficialContextId;
  title: string;
  shortTitle: string;
  organization: string;
  domain: string;
  kind: "SNAPSHOT_GEOJSON" | "OPERATIONAL_GEOJSON" | "OPERATIONAL_WMS" | "HISTORICAL_RASTER" | "MODEL_CANVAS";
  sourceId: string;
  layerIds: readonly string[];
  interactiveLayerIds: readonly string[];
  apiPath?: `/api/live-context?feed=${OfficialContextFeedId}`;
  managedAdapterPath?: string;
  mapUrl?: string;
  minDisplayZoom?: number;
  maxNativeZoom?: number;
  tileSize?: 256 | 512;
  legend?: string;
  legendUrl?: string;
  endpointLabel: string;
  sourceUrl: string;
  serviceUrl: string;
  cadence: string;
  freshness: string;
  defaultVisibility: boolean;
  defaultOpacity: number;
  color: string;
  attribution: string;
  evidenceRole: "EXTERNAL_CONTEXT_ONLY";
  boundary: string;
  fallback: string;
}>;

const BLM_PLSS_SERVICE = "https://gis.blm.gov/arcgis/rest/services/Cadastral/BLM_Natl_PLSS_CadNSDI/MapServer";
const blmPlssImageUrl = (layer: 1 | 2 | 3, where: string) =>
  `${BLM_PLSS_SERVICE}/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256%2C256&format=png32&transparent=true&layers=show%3A${layer}&layerDefs=${encodeURIComponent(JSON.stringify({ [layer]: where }))}&f=image`;

/** Fixed allowlist of public external context, never claim-bearing KFM evidence or admission/release state.
 * Explicitly selected eligible public features may retain allowlisted drawer fields in separately
 * labeled transient source-context reports/exports; per-source boundaries still apply (not raster pixels).
 */
export const OFFICIAL_CONTEXT_SOURCES: readonly OfficialContextSource[] = Object.freeze([
  CIVIC_SOURCE,
  DEFLOCK_SOURCE,
  ...KANSAS_REFERENCE_SOURCES,
  ...AQUIFER_RASTER_SOURCES, ...GROUNDWATER_SNAPSHOT_SOURCES,
  ...KANSAS_DISCOVERY_SOURCES,
  WIND_TURBINE_SOURCE,
  Object.freeze({
    id: "nps-nrhp-places", title: "National Register of Historic Places · Kansas listings", shortTitle: "Historic places · National Register",
    organization: "National Park Service", domain: "History & cultural heritage", kind: "OPERATIONAL_GEOJSON",
    sourceId: "external-nps-nrhp-places",
    layerIds: Object.freeze(["external-nps-nrhp-places-halo", "external-nps-nrhp-places-points", "external-nps-nrhp-places-labels", "external-nps-nrhp-places-clusters", "external-nps-nrhp-places-cluster-count"]),
    interactiveLayerIds: Object.freeze(["external-nps-nrhp-places-clusters", "external-nps-nrhp-places-points"]),
    apiPath: "/api/live-context?feed=nps-nrhp-places",
    endpointLabel: "mapservices.nps.gov · nrhp_locations · Kansas points",
    sourceUrl: "https://www.nps.gov/subjects/nationalregister/database-research.htm", serviceUrl: "https://mapservices.nps.gov/arcgis/rest/services/cultural_resources/nrhp_locations/MapServer",
    cadence: "NPS cultural-resources service; listings and spatial edits are published periodically",
    freshness: "Current public NPS spatial service; certification dates are carried by each listing",
    defaultVisibility: false, defaultOpacity: 0.95, color: "#e8c27a",
    attribution: "National Park Service · National Register of Historic Places",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    legend: "Numbered circles count markers and split as you zoom in. Gold markers · listed buildings, districts, sites, structures and objects. Larger rings mark National Historic Landmarks.",
    boundary: "This layer shows only the public, non-restricted National Register point locations NPS publishes for Kansas. Sensitive archaeological and restricted locations are withheld by NPS and never inferred here. A point is a representative location, not a property boundary, public-access permission, ownership record or current condition. Listing does not mean a property still stands. External context only.",
    fallback: "A failed or capped NPS query stays labeled. Missing markers do not mean no historic resources exist; restricted listings are intentionally absent.",
  }),
  Object.freeze({
    id: "nps-historic-trails", title: "Frontier trails across Kansas · NPS National Trails", shortTitle: "Frontier trails · Santa Fe, Oregon, Pony Express",
    organization: "National Park Service", domain: "History & cultural heritage", kind: "OPERATIONAL_GEOJSON",
    sourceId: "external-nps-historic-trails",
    layerIds: Object.freeze(["external-nps-historic-trails-casing", "external-nps-historic-trails-line", "external-nps-historic-trails-cattle", "external-nps-historic-trails-labels"]),
    interactiveLayerIds: Object.freeze(["external-nps-historic-trails-line", "external-nps-historic-trails-cattle"]),
    apiPath: "/api/live-context?feed=nps-historic-trails",
    endpointLabel: "services1.arcgis.com · NPS National Trails (SAFE, OREG, CALI, POEX, Chisholm–Western study)",
    sourceUrl: "https://www.nps.gov/subjects/nationaltrailssystem/national-historic-trails.htm", serviceUrl: "https://services1.arcgis.com/fBc8EJBxQRMcHlei/arcgis/rest/services/SAFE_NHT/FeatureServer/0",
    cadence: "NPS National Trails Office updates trail alignments as mapping is revised",
    freshness: "Current NPS mapped alignments at retrieval time",
    defaultVisibility: false, defaultOpacity: 0.9, color: "#e07a3f",
    attribution: "National Park Service, National Trails Office",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    legend: "Solid lines · Santa Fe, Oregon, California and Pony Express National Historic Trails. Dashed lines · Chisholm and Western cattle-trail routes from the NPS feasibility study. Click a line for its trail and status.",
    boundary: "Approximate 1:100,000 NPS alignments of 19th-century routes where they cross Kansas. Most of the land along these lines is private; a line is not public access, a property boundary or a precise ruts location. The cattle-trail routes were studied by NPS and are not designated National Historic Trails. External context only, not KFM evidence.",
    fallback: "If an NPS layer is unavailable the rest still draw and the source card names the missing trail; missing lines never mean no historic route existed.",
  }),
  Object.freeze({
    id: "nps-trail-places", title: "Trail sites · NPS National Trails points of interest", shortTitle: "Trail sites · forts, crossings & ruts",
    organization: "National Park Service", domain: "History & cultural heritage", kind: "OPERATIONAL_GEOJSON",
    sourceId: "external-nps-trail-places",
    layerIds: Object.freeze(["external-nps-trail-places-points", "external-nps-trail-places-labels", "external-nps-trail-places-clusters", "external-nps-trail-places-cluster-count"]),
    interactiveLayerIds: Object.freeze(["external-nps-trail-places-clusters", "external-nps-trail-places-points"]),
    apiPath: "/api/live-context?feed=nps-trail-places",
    endpointLabel: "services1.arcgis.com · NPS National Trails points of interest",
    sourceUrl: "https://www.nps.gov/safe/planyourvisit/places-to-go.htm", serviceUrl: "https://services1.arcgis.com/fBc8EJBxQRMcHlei/arcgis/rest/services/SAFE_SantaFeNHTPointsofInterest_pt/FeatureServer/0",
    cadence: "NPS National Trails Office updates trail sites as partners and pages change",
    freshness: "Current NPS points of interest at retrieval time",
    defaultVisibility: false, defaultOpacity: 0.95, color: "#f2c46d",
    attribution: "National Park Service, National Trails Office",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    legend: "Numbered circles count sites and split as you zoom in. Gold markers · forts, crossings, ruts, museums and other public trail sites. Click one for its story and the NPS page.",
    boundary: "Public points of interest NPS publishes for the National Historic Trails. Sites NPS describes as private or not open to visitors are left out. A marker is not a property boundary, an access permission or KFM evidence; hours and access change, so check the linked page before visiting.",
    fallback: "A failed NPS request leaves the layer empty and labeled; missing markers do not mean no trail sites exist.",
  }),
  Object.freeze({
    id: "kdwp-wildlife-areas", title: "KDWP public wildlife areas", shortTitle: "Wildlife areas · KDWP",
    organization: "Kansas Department of Wildlife and Parks", domain: "Land cover & ecology", kind: "OPERATIONAL_GEOJSON",
    sourceId: "external-kdwp-wildlife-areas",
    layerIds: Object.freeze(["external-kdwp-wildlife-areas-fill", "external-kdwp-wildlife-areas-line"]),
    interactiveLayerIds: Object.freeze(["external-kdwp-wildlife-areas-fill"]),
    apiPath: "/api/live-context?feed=kdwp-wildlife-areas",
    endpointLabel: "services1.arcgis.com · KDWPT_Wildlife_Areas_view (KDWP public hunting atlas)",
    sourceUrl: "https://ksoutdoors.gov/Hunting/Where-to-Hunt-in-Kansas", serviceUrl: "https://services1.arcgis.com/q2CglofYX6ACNEeu/arcgis/rest/services/KDWPT_Wildlife_Areas_view/FeatureServer/0",
    cadence: "KDWP updates its public hunting atlas layers as areas and rules change",
    freshness: "KDWP public layer as retrieved; boundary update time is not supplied by this adapter",
    defaultVisibility: false, defaultOpacity: 0.55, color: "#7fbf6a",
    attribution: "Kansas Department of Wildlife and Parks",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    legend: "Green fill · KDWP-managed public wildlife areas. Click an area for its name, manager and access notes.",
    boundary: "KDWP's public wildlife-area polygons, simplified for display. Refuges, closures, seasons, permits and special rules change during the year and are not complete here. This is not a legal boundary, a regulation, hunting permission or KFM evidence; check KDWP before entering or hunting.",
    fallback: "A failed KDWP request leaves the layer empty and labeled; missing areas never imply no public land.",
  }),
  Object.freeze({
    id: "kdwp-wiha-access", title: "KDWP Walk-In Hunting Access tracts · 2026–2027", shortTitle: "Walk-in hunting access",
    organization: "Kansas Department of Wildlife and Parks", domain: "Land cover & ecology", kind: "OPERATIONAL_GEOJSON",
    sourceId: "external-kdwp-wiha-access",
    layerIds: Object.freeze(["external-kdwp-wiha-access-fill", "external-kdwp-wiha-access-line", "external-kdwp-wiha-access-overview", "external-kdwp-wiha-access-overview-count"]),
    interactiveLayerIds: Object.freeze(["external-kdwp-wiha-access-overview", "external-kdwp-wiha-access-fill"]),
    apiPath: "/api/live-context?feed=kdwp-wiha-access",
    endpointLabel: "services1.arcgis.com · WIHA access layer in KDWP's 2026–2027 WIHA web map",
    sourceUrl: "https://ksoutdoors.gov/Hunting/Where-to-Hunt-in-Kansas/Walk-In-Hunting-Access", serviceUrl: "https://services1.arcgis.com/q2CglofYX6ACNEeu/arcgis/rest/services/24_25_7_29/FeatureServer/0",
    cadence: "KDWP publishes WIHA enrollments by hunting season; tracts can change during the season",
    freshness: "Layer used by KDWP's public 2026–2027 WIHA map at retrieval time",
    defaultVisibility: false, defaultOpacity: 0.5, color: "#e5b54b",
    attribution: "Kansas Department of Wildlife and Parks · Walk-In Hunting Access",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    legend: "Zoomed out, numbered circles count tracts and their recorded acres; zoom in for the tracts themselves. Gold fill · private land enrolled in Walk-In Hunting Access. Click a tract for acres, species and archery-only status.",
    boundary: "Walk-In Hunting Access tracts are private land that owners enroll for public hunting only during posted seasons and under KDWP rules. Outlines are simplified display geometry. Enrollment is not general public access, trespass permission outside the program, ownership information or KFM evidence; public administrative references and notes are tract context, not owner identification or permission to track people. Check the current KDWP atlas and regulations before going.",
    fallback: "A failed KDWP request leaves the layer empty and labeled; a missing tract never implies access is allowed or prohibited.",
  }),
  Object.freeze({
    id: "fema-disaster-declarations", title: "FEMA Kansas disaster declaration areas", shortTitle: "FEMA declarations",
    organization: "Federal Emergency Management Agency", domain: "Weather & hazards", kind: "OPERATIONAL_GEOJSON",
    sourceId: "external-fema-disaster-declarations", layerIds: Object.freeze(["external-fema-disaster-declarations-fill", "external-fema-disaster-declarations-line"]), interactiveLayerIds: Object.freeze(["external-fema-disaster-declarations-fill"]),
    apiPath: "/api/live-context?feed=fema-disaster-declarations", endpointLabel: "OpenFEMA v2 · latest Kansas county declarations",
    sourceUrl: "https://www.fema.gov/api/open/v2/DisasterDeclarationsSummaries", serviceUrl: "https://www.fema.gov/about/openfema/data-sets",
    cadence: "Provider-published declaration records; checked on request", freshness: "Recent returned declarations, not current hazard conditions",
    defaultVisibility: false, defaultOpacity: 0.43, color: "#f1ad84", attribution: "FEMA OpenFEMA · U.S. Census Bureau 2020 county geometry",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "A dated federal declaration names a designated county, not the disaster's observed footprint, warning polygon, current danger, or a KFM evidence release. The displayed outline is 2020 Census reference geography even for older declarations. This bounded recent-record view is not the complete FEMA history.",
    fallback: "Unmatched, statewide, invalid, or over-cap records are withheld and disclosed. Missing declarations never mean no disaster or no assistance.",
  }),
  Object.freeze({
    minDisplayZoom: 8, legendUrl: `${BLM_PLSS_SERVICE}/legend`,
    id: "blm-plss-townships", title: "BLM Kansas PLSS townships", shortTitle: "BLM survey townships",
    organization: "Bureau of Land Management", domain: "Land records & survey", kind: "OPERATIONAL_WMS",
    sourceId: "external-blm-plss-townships", layerIds: Object.freeze(["external-blm-plss-townships-raster"]), interactiveLayerIds: Object.freeze([]),
    mapUrl: blmPlssImageUrl(1, "STATEABBR='KS'"), endpointLabel: "BLM CadNSDI · Kansas township reference geometry",
    sourceUrl: `${BLM_PLSS_SERVICE}/1`, serviceUrl: BLM_PLSS_SERVICE,
    cadence: "Provider-current cadastral reference service", freshness: "Current service display; survey source dates vary by feature",
    defaultVisibility: false, defaultOpacity: 0.7, color: "#e9bd74", attribution: "BLM National PLSS CadNSDI",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "Kansas PLSSID township survey reference only. These lines are not county parcels, present ownership, legal title, public access, or a reviewed KFM land release. Features may straddle the Kansas border.",
    fallback: "When BLM image tiles fail, no substitute boundaries or ownership claims are drawn.",
  }),
  Object.freeze({
    minDisplayZoom: 11, legendUrl: `${BLM_PLSS_SERVICE}/legend`,
    id: "blm-plss-sections", title: "BLM Kansas PLSS sections", shortTitle: "BLM survey sections",
    organization: "Bureau of Land Management", domain: "Land records & survey", kind: "OPERATIONAL_WMS",
    sourceId: "external-blm-plss-sections", layerIds: Object.freeze(["external-blm-plss-sections-raster"]), interactiveLayerIds: Object.freeze([]),
    mapUrl: blmPlssImageUrl(2, "PLSSID LIKE 'KS%'"), endpointLabel: "BLM CadNSDI · Kansas section reference geometry",
    sourceUrl: `${BLM_PLSS_SERVICE}/2`, serviceUrl: BLM_PLSS_SERVICE,
    cadence: "Provider-current cadastral reference service", freshness: "Visible at local scale; source dates vary by feature",
    defaultVisibility: false, defaultOpacity: 0.72, color: "#f1d6a2", attribution: "BLM National PLSS CadNSDI",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "Kansas PLSSID section survey reference only. The section layer has no STATEABBR field; its fixed server filter uses the Kansas PLSSID prefix. Sections are not ownership or patent footprints.",
    fallback: "At overview scale or on provider failure, sections are absent rather than estimated.",
  }),
  Object.freeze({
    minDisplayZoom: 12, legendUrl: `${BLM_PLSS_SERVICE}/legend`,
    id: "blm-plss-intersected", title: "BLM Kansas PLSS intersected divisions", shortTitle: "BLM survey divisions",
    organization: "Bureau of Land Management", domain: "Land records & survey", kind: "OPERATIONAL_WMS",
    sourceId: "external-blm-plss-intersected", layerIds: Object.freeze(["external-blm-plss-intersected-raster"]), interactiveLayerIds: Object.freeze([]),
    mapUrl: blmPlssImageUrl(3, "STATEABBR='KS'"), endpointLabel: "BLM CadNSDI · Kansas intersected survey divisions",
    sourceUrl: `${BLM_PLSS_SERVICE}/3`, serviceUrl: BLM_PLSS_SERVICE,
    cadence: "Provider-current cadastral reference service", freshness: "Visible at close scale; source dates vary by feature",
    defaultVisibility: false, defaultOpacity: 0.68, color: "#e6d3ae", attribution: "BLM National PLSS CadNSDI",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "Intersected division geometry is survey reference, not legal title, a parcel, or public access. Density and source dates vary; no feature-level review is implied by this image carrier.",
    fallback: "At overview scale or on provider failure, no subdivisions are inferred.",
  }),
  Object.freeze({
    id: "census-counties",
    title: "Census Kansas counties + population",
    shortTitle: "Counties + population",
    organization: "U.S. Census Bureau",
    domain: "Reference boundaries & locators",
    kind: "SNAPSHOT_GEOJSON",
    sourceId: "external-census-counties",
    layerIds: Object.freeze(["external-census-counties-fill", "external-census-counties-line"]),
    // The population prisms are drawn from the same source when a map asks for them.
    interactiveLayerIds: Object.freeze(["external-census-counties-fill", POPULATION_PRISM_LAYER_ID]),
    apiPath: "/api/live-context?feed=census-counties",
    endpointLabel: "TIGERweb Census2020 counties · population, housing, land/water area",
    sourceUrl: "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/tigerWMS_Census2020/MapServer/82",
    serviceUrl: "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb",
    cadence: "2020 decennial Census county baseline; 2010 comparison in the archive",
    freshness: "2020 Census geography, population and housing counts",
    defaultVisibility: false,
    defaultOpacity: 0.72,
    color: "#8fd8d0",
    attribution: "U.S. Census Bureau TIGERweb",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "Census baseline for all 105 Kansas counties. Geometry, population, housing, and land/water area retain their 2020 edition. It is not present-day population or a reconstruction of older boundaries.",
    fallback: "If the published Census service is unavailable, the overlay stays unavailable. No county or population count is inferred.",
  }),
  Object.freeze({
    id: "usgs-streamflow",
    title: "USGS River Pulse observations + history",
    shortTitle: "River Pulse",
    organization: "U.S. Geological Survey",
    domain: "Living waters",
    kind: "OPERATIONAL_GEOJSON",
    sourceId: "external-usgs-streamflow",
    layerIds: Object.freeze(["external-usgs-streamflow-glow", "external-usgs-streamflow-points", "external-usgs-streamflow-labels"]),
    interactiveLayerIds: Object.freeze(["external-usgs-streamflow-points"]),
    managedAdapterPath: "/api/hydrology/streamflow?mode=network&range=24h",
    endpointLabel: "api.waterdata.usgs.gov · OGC API v1 continuous + daily",
    sourceUrl: "https://api.waterdata.usgs.gov/ogcapi/v1/collections/continuous",
    serviceUrl: "https://api.waterdata.usgs.gov/ogcapi/v1/",
    cadence: "Instantaneous observations, commonly 15-minute; daily means for the one-year selected-station view",
    freshness: "Bounded 24-hour network window + on-demand selected-station history",
    defaultVisibility: false,
    defaultOpacity: 0.92,
    color: "#55d9ec",
    attribution: "U.S. Geological Survey Water Data APIs",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "The map steps exact USGS samples without interpolation. Statewide playback is a deterministic, bounded gauge sample; longer histories are station-specific. Values may be provisional, delayed, revised, qualified, or incomplete. Discharge is not comparable across differently sized basins and is not painted onto ungauged reaches. This is not flood guidance, a certified statistic, an admitted KFM observation, or an all-stations inventory.",
    fallback: "A timeout, malformed response, missing sample, or upstream error becomes an explicit unavailable or gap state; the Site never converts it into zero flow, carries a future value backward, or declares a statewide all-clear.",
  }),
  Object.freeze({
    id: "noaa-nwps-gauges",
    title: "NOAA NWPS observations + forecasts",
    shortTitle: "NWPS gauges + forecast",
    organization: "NOAA National Water Prediction Service",
    domain: "Living waters",
    kind: "OPERATIONAL_GEOJSON",
    sourceId: "external-noaa-nwps-gauges",
    layerIds: Object.freeze(["external-noaa-nwps-gauges-halo", "external-noaa-nwps-gauges-points"]),
    interactiveLayerIds: Object.freeze(["external-noaa-nwps-gauges-points"]),
    managedAdapterPath: "/api/hydrology/noaa?mode=network",
    endpointLabel: "api.water.noaa.gov · NWPS v1 gauges + NWM reach series",
    sourceUrl: "https://api.water.noaa.gov/nwps/v1/gauges",
    serviceUrl: "https://water.noaa.gov/about/api",
    cadence: "Provider operational observations, forecasts, and model series",
    freshness: "Exact provider valid times; rolling availability discovered on request",
    defaultVisibility: false,
    defaultOpacity: 0.86,
    color: "#b995ff",
    attribution: "NOAA National Water Prediction Service",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "Observed, forecast, and modeled series retain separate source-role labels and valid times. Flood categories appear only when NOAA supplies them. The NWPS API is operational and does not provide a durable general historical archive; this Site is not a warning service, inundation map, emergency guide, or KFM EvidenceBundle.",
    fallback: "Sentinel values, invalid dates, missing geometry, and failed requests are withheld. A missing or stale NOAA record is never shown as normal, safe, or zero flow.",
  }),
  Object.freeze({
    minDisplayZoom: 10, tileSize: 512,
    id: "usgs-3dhp-hydrography",
    title: "USGS 3D Hydrography Program network",
    shortTitle: "3DHP hydrography",
    organization: "U.S. Geological Survey",
    domain: "Living waters",
    kind: "OPERATIONAL_WMS",
    sourceId: "external-usgs-3dhp-hydrography",
    layerIds: Object.freeze(["external-usgs-3dhp-hydrography-raster"]),
    interactiveLayerIds: Object.freeze([]),
    mapUrl: "https://3dhp.nationalmap.gov/arcgis/rest/services/usgs_3dhp_all/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512%2C512&format=png32&transparent=true&layers=show%3A50%2C60&f=image",
    endpointLabel: "3dhp.nationalmap.gov · usgs_3dhp_all flowlines + waterbodies",
    sourceUrl: "https://3dhp.nationalmap.gov/arcgis/rest/services/usgs_3dhp_all/MapServer",
    serviceUrl: "https://www.usgs.gov/3d-hydrography-program",
    cadence: "Provider-current transitional 3DHP/NHD service",
    freshness: "Current published service mosaic; feature vintages vary by collection area",
    defaultVisibility: false,
    defaultOpacity: 0.20,
    color: "#5bd6e7",
    attribution: "USGS The National Map · 3D Hydrography Program",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "This image carrier renders provider flowlines and waterbodies. 3DHP is transitional and can include legacy NHD-sourced work units; current Kansas samples do not support a claim that displayed reaches carry meaningful elevation or 3D geometry. It is not a vector analysis surface, velocity measurement, complete topology proof, site-specific regulatory determination, or KFM release.",
    fallback: "Failed or slow map-service tiles stay transparent. The Site does not draw substitute streams, infer downstream direction, or extend gauge values along the network.",
  }),
  Object.freeze({
    id: "usgs-wbd-watersheds",
    title: "USGS/NRCS Watershed Boundary Dataset",
    shortTitle: "WBD watersheds",
    organization: "U.S. Geological Survey · USDA NRCS",
    domain: "Living waters",
    kind: "OPERATIONAL_WMS",
    sourceId: "external-usgs-wbd-watersheds",
    layerIds: Object.freeze(["external-usgs-wbd-watersheds-raster"]),
    interactiveLayerIds: Object.freeze([]),
    mapUrl: "https://hydro.nationalmap.gov/arcgis/rest/services/wbd/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256%2C256&format=png32&transparent=true&layers=show%3A4%2C5%2C6&f=image",
    endpointLabel: "hydro.nationalmap.gov · WBD HUC8/HUC10/HUC12",
    sourceUrl: "https://hydro.nationalmap.gov/arcgis/rest/services/wbd/MapServer",
    serviceUrl: "https://www.usgs.gov/national-hydrography/watershed-boundary-dataset",
    cadence: "Published legacy national watershed service; WBD is no longer maintained as a current USGS product",
    freshness: "Current service availability does not establish a current boundary vintage",
    defaultVisibility: false,
    defaultOpacity: 0.58,
    color: "#74cdbd",
    attribution: "USGS Watershed Boundary Dataset · USDA NRCS",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "Scale-dependent HUC8, HUC10, and HUC12 boundaries are rendered from the published legacy WBD service for watershed identity and orientation. USGS now classifies WBD as a legacy product no longer maintained. These images are not selected-vector geometry, a basin condition estimate, a site-specific regulatory boundary, or a KFM EvidenceBundle.",
    fallback: "Unavailable watershed tiles remain transparent. Gauge observations are never generalized into watershed-wide conditions when this carrier is visible.",
  }),
  Object.freeze({
    id: "noaa-nwm-analysis",
    title: "NOAA NWM high-flow analysis guidance",
    shortTitle: "NWM high-flow analysis",
    organization: "NOAA Office of Water Prediction",
    domain: "Living waters",
    kind: "OPERATIONAL_WMS",
    sourceId: "external-noaa-nwm-analysis",
    layerIds: Object.freeze(["external-noaa-nwm-analysis-raster"]),
    interactiveLayerIds: Object.freeze([]),
    mapUrl: "https://maps.water.noaa.gov/server/rest/services/nwm/ana_high_flow_magnitude/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256%2C256&format=png32&transparent=true&f=image",
    endpointLabel: "NOAA HydroVIS · ana_high_flow_magnitude",
    sourceUrl: "https://maps.water.noaa.gov/server/rest/services/nwm/ana_high_flow_magnitude/MapServer",
    serviceUrl: "https://water.noaa.gov/about/nwm",
    cadence: "Provider-current hourly National Water Model analysis summary",
    freshness: "Current service snapshot; exact historic frames are not advertised by this map carrier",
    defaultVisibility: false,
    defaultOpacity: 0.7,
    color: "#62d7c6",
    attribution: "NOAA National Water Model · HydroVIS",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "This provider-rendered layer is modeled high-flow analysis guidance, not a gauge observation, warning polygon, observed inundation extent, or KFM evidence. Its service metadata does not advertise a selectable time axis, so the Site does not animate or relabel it as historical.",
    fallback: "Unavailable tiles remain transparent and are never interpreted as no high flow. Consult official NWS products for decisions.",
  }),
  Object.freeze({
    id: "noaa-nwm-short-range",
    title: "NOAA NWM next-18-hour maximum high-flow guidance",
    shortTitle: "NWM 18-hour outlook",
    organization: "NOAA Office of Water Prediction",
    domain: "Living waters",
    kind: "OPERATIONAL_WMS",
    sourceId: "external-noaa-nwm-short-range",
    layerIds: Object.freeze(["external-noaa-nwm-short-range-raster"]),
    interactiveLayerIds: Object.freeze([]),
    mapUrl: "https://maps.water.noaa.gov/server/rest/services/nwm/srf_18hr_max_high_flow_magnitude/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256%2C256&format=png32&transparent=true&f=image",
    endpointLabel: "NOAA HydroVIS · srf_18hr_max_high_flow_magnitude",
    sourceUrl: "https://maps.water.noaa.gov/server/rest/services/nwm/srf_18hr_max_high_flow_magnitude/MapServer",
    serviceUrl: "https://water.noaa.gov/about/nwm",
    cadence: "Provider-current hourly short-range National Water Model summary",
    freshness: "Maximum modeled guidance for the provider's current next-18-hour window",
    defaultVisibility: false,
    defaultOpacity: 0.72,
    color: "#bd9cff",
    attribution: "NOAA National Water Model · HydroVIS",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "This is a modeled maximum over a forecast window—not an observation, official River Forecast Center forecast, warning, deterministic outcome, floodplain, or KFM evidence. The raster carrier exposes no selectable historic time axis in its current service metadata.",
    fallback: "Missing tiles or an empty-looking image are never labeled safe. The Site withholds failed imagery and does not synthesize forecast values.",
  }),
  Object.freeze({
    id: "usgs-earthquakes",
    title: "USGS recent earthquakes near Kansas",
    shortTitle: "Recent earthquakes",
    organization: "U.S. Geological Survey",
    domain: "Geology & hazards",
    kind: "OPERATIONAL_GEOJSON",
    sourceId: "external-usgs-earthquakes",
    layerIds: Object.freeze(["external-usgs-earthquakes-points"]),
    interactiveLayerIds: Object.freeze(["external-usgs-earthquakes-points"]),
    apiPath: "/api/live-context?feed=usgs-earthquakes",
    endpointLabel: "earthquake.usgs.gov · FDSN event query",
    sourceUrl: "https://earthquake.usgs.gov/fdsnws/event/1/",
    serviceUrl: "https://earthquake.usgs.gov/earthquakes/search/",
    cadence: "USGS event catalog; bounded rolling 30-day request",
    freshness: "Events reported or revised within the past 30 days",
    defaultVisibility: false,
    defaultOpacity: 0.92,
    color: "#f2a65a",
    attribution: "U.S. Geological Survey Earthquake Hazards Program",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "Catalog locations, times, depths, and magnitudes may be preliminary, reviewed, revised, or deleted. This display is not an earthquake alert, felt-report service, hazard forecast, emergency guide, or admitted KFM observation.",
    fallback: "An unavailable or empty catalog is shown as such; it is never interpreted as proof that no earthquake occurred or that seismic risk is absent.",
  }),
  Object.freeze({
    id: "noaa-hms-smoke",
    title: "NOAA HMS satellite-analyzed smoke footprints",
    shortTitle: "HMS smoke footprints",
    organization: "NOAA Hazard Mapping System",
    domain: "Fire, smoke & hazards",
    kind: "OPERATIONAL_GEOJSON",
    sourceId: "external-noaa-hms-smoke",
    layerIds: Object.freeze(["external-noaa-hms-smoke-fill", "external-noaa-hms-smoke-glow", "external-noaa-hms-smoke-line"]),
    interactiveLayerIds: Object.freeze(["external-noaa-hms-smoke-fill"]),
    apiPath: "/api/live-context?feed=noaa-hms-smoke",
    endpointLabel: "satepsanone.nesdis.noaa.gov · HMS Smoke_Polygons KML",
    sourceUrl: "https://satepsanone.nesdis.noaa.gov/pub/FIRE/web/HMS/Smoke_Polygons/KML/",
    serviceUrl: "https://www.ospo.noaa.gov/products/land/hms.html",
    cadence: "Daily analyst KML publications; bounded rolling 24-hour map window",
    freshness: "Provider Start/End intervals and density category from retrieved KML",
    defaultVisibility: false,
    defaultOpacity: 0.38,
    color: "#d67d62",
    attribution: "NOAA Hazard Mapping System smoke polygons",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "The map draws only NOAA HMS polygons whose provider Start/End intervals intersect the bounded rolling 24-hour window and Kansas bounds. Density is qualitative provider metadata. A footprint is not a fire perimeter, plume altitude, surface PM2.5, exposure, measured transport, health guidance, warning, or all-clear; this layer remains outside KFM evidence and releases.",
    fallback: "A failed daily publication becomes PARTIAL or ERROR, and an empty intersection remains time-stamped. The Site never substitutes a forecast/model, carries a polygon forward, or treats missing smoke as clear air.",
  }),
  Object.freeze({
    id: "nasa-firms-active-fire",
    title: "NASA GIBS daily VIIRS NOAA-20 thermal anomalies",
    shortTitle: "Daily fire detections",
    organization: "NASA GIBS · VIIRS NOAA-20",
    domain: "Fire, smoke & hazards",
    kind: "OPERATIONAL_WMS",
    sourceId: "external-nasa-firms-active-fire",
    layerIds: Object.freeze(["external-nasa-firms-active-fire-raster"]),
    interactiveLayerIds: Object.freeze([]),
    mapUrl: "https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=VIIRS_NOAA20_Thermal_Anomalies_375m_All&STYLES=&FORMAT=image%2Fpng&TRANSPARENT=TRUE&HEIGHT=256&WIDTH=256&CRS=EPSG%3A3857&BBOX={bbox-epsg-3857}",
    endpointLabel: "gibs.earthdata.nasa.gov · daily VIIRS NOAA-20 thermal anomalies",
    sourceUrl: "https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/VIIRS_NOAA20_Thermal_Anomalies_375m_All.json",
    serviceUrl: "https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi",
    cadence: "Daily provider imagery; satellite pass, publication, and tile availability may lag",
    freshness: "Provider-default daily image at tile retrieval time; the Site does not resolve the exact UTC image date",
    defaultVisibility: false,
    defaultOpacity: 0.92,
    color: "#ff7b35",
    attribution: "NASA GIBS · VIIRS NOAA-20 thermal anomalies",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "This provider-rendered daily NOAA-20 carrier indicates satellite thermal anomalies. It is not a rolling 24-hour FIRMS feed. The Site does not resolve the image date or individual detection metadata. A pixel is not a mapped perimeter, incident boundary, ignition point, burn severity estimate, evacuation area, response status, or safety guidance. It remains outside KFM evidence, reports, exports, and releases.",
    fallback: "Unavailable or blank tiles remain transparent. A blank tile can mean no detection, incomplete coverage, delayed publication, or a service gap; the Site never converts it into no fire, no smoke, containment, or an all-clear.",
  }),
  Object.freeze({
    id: "nasa-gibs-fire-points",
    title: "NASA GIBS selectable NOAA-20 thermal detections",
    shortTitle: "Fire detections · details",
    organization: "NASA GIBS · VIIRS NOAA-20",
    domain: "Fire, smoke & hazards",
    kind: "OPERATIONAL_GEOJSON",
    sourceId: "external-nasa-gibs-fire-points",
    // Halo and circle stay first: they are the selectable provider points. The
    // footprint layers are display-only derivatives.
    layerIds: Object.freeze(["external-nasa-gibs-fire-points-halo", "external-nasa-gibs-fire-points-circle", "external-nasa-gibs-fire-points-footprint-shimmer", "external-nasa-gibs-fire-points-footprint-edge"]),
    interactiveLayerIds: Object.freeze(["external-nasa-gibs-fire-points-halo", "external-nasa-gibs-fire-points-circle"]),
    apiPath: "/api/live-context?feed=nasa-gibs-fire-points",
    endpointLabel: "gibs.earthdata.nasa.gov · dated VIIRS NOAA-20 vector tiles",
    sourceUrl: "https://gibs.earthdata.nasa.gov/vector-metadata/v1.0/FIRMS_VIIRS_Thermal_Anomalies.json",
    serviceUrl: "https://nasa-gibs.github.io/gibs-api-docs/access-advanced-topics/#vector-visualizations",
    cadence: "Daily UTC detection records; satellite pass and publication may lag",
    freshness: "Exact UTC acquisition date and time carried by each returned detection",
    defaultVisibility: false,
    defaultOpacity: 1,
    color: "#ff6a32",
    attribution: "NASA GIBS · VIIRS NOAA-20 thermal anomalies",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "Selectable points come from NASA GIBS NOAA-20 VIIRS daily vector tiles and retain provider acquisition time, confidence, radiative power, brightness temperatures, scan/track pixel dimensions, and hot-spot type when supplied. A thermal detection can be a non-vegetation heat source; it is not a verified wildfire, ignition point, fire perimeter, burned area, incident status, evacuation zone, or safety guidance. These points are external display context, not KFM evidence or release. At close zoom, a dashed outline shows the provider scan × track pixel on the ground, approximately oriented to the satellite pass; that shape is the satellite detection pixel, not a fire perimeter, flame front, or burned area. Each detection is a fixed-size dot at its pixel centre, coloured by the provider's detection confidence; its size does not encode radiative power, spread, wind, or current activity.",
    fallback: "If a current UTC-day Kansas tile is missing, the Site checks only the previous day and labels that dated snapshot partial. Explicit archive days and other tile failures remain unavailable; no substitute or complete-coverage claim is inferred. A zero-point response does not establish no fire or full satellite coverage.",
  }),
  Object.freeze({
    id: "nifc-fire-reports",
    title: "NIFC Kansas fire reports and news context",
    shortTitle: "Fire news · reports",
    organization: "National Interagency Fire Center · WFIGS",
    domain: "Fire, smoke & hazards",
    kind: "OPERATIONAL_GEOJSON",
    sourceId: "external-nifc-fire-reports",
    layerIds: Object.freeze(["external-nifc-fire-reports-halo", "external-nifc-fire-reports-point"]),
    interactiveLayerIds: Object.freeze(["external-nifc-fire-reports-halo", "external-nifc-fire-reports-point"]),
    apiPath: "/api/live-context?feed=nifc-fire-reports",
    endpointLabel: "NIFC WFIGS/IRWIN · incident locations year to date",
    sourceUrl: "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations_YearToDate/FeatureServer/0",
    serviceUrl: "https://data-nifc.opendata.arcgis.com/pages/d6ef1367fadc4405b5f09c98e52ed972",
    cadence: "Working incident records; queried for Kansas discoveries in the last 30 days",
    freshness: "Provider discovery and last-modified times, not a live fire status",
    defaultVisibility: false,
    defaultOpacity: 1,
    color: "#ffd37e",
    attribution: "NIFC WFIGS · IRWIN incident locations",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "This layer reports incident records in the NIFC WFIGS/IRWIN working dataset, including wildfire, prescribed fire, and incident complex. Its ring, coloured by incident type, marks an approximate reported location, not a perimeter or measured fire behavior. A missing out date does not establish that a fire remains active. Reported size, containment, and cause can be absent or revised. Nearby satellite thermal detections are spatial context only and do not independently confirm the same incident. Official news pages are linked for further reporting, but articles are not ingested or automatically matched to a specific record. These reports are not KFM EvidenceBundles or certified occurrence records.",
    fallback: "A failed or partial query stays labeled. Missing incident records or thermal matches are never presented as no fire or an all-clear.",
  }),
  Object.freeze({
    id: "noaa-goes-geocolor",
    title: "NOAA satellite imagery",
    shortTitle: "NOAA satellite imagery",
    organization: "NOAA NESDIS / nowCOAST",
    domain: "Fire, smoke & hazards",
    kind: "OPERATIONAL_WMS",
    sourceId: "external-noaa-goes-geocolor",
    layerIds: Object.freeze(["external-noaa-goes-geocolor-raster"]),
    interactiveLayerIds: Object.freeze([]),
    endpointLabel: "NOAA GeoColor · infrared · water vapor · true color",
    sourceUrl: "https://www.nesdis.noaa.gov/imagery/satellite-maps/earth-real-time",
    serviceUrl: "https://satellitemaps.nesdis.noaa.gov/arcgis/rest/services/ABIGC_Last_24hr/ImageServer",
    cadence: "GOES GeoColor, infrared and water vapor commonly every 10 minutes; true color is a daily composite; gaps and delays may occur",
    freshness: "Selected GOES scan time; true-color cache image date unavailable",
    defaultVisibility: false,
    defaultOpacity: 0.58,
    color: "#72d8f2",
    attribution: "NOAA NESDIS · satellite imagery",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "Choose GOES East GeoColor, Band 13 infrared, Band 10 water vapor, or NOAA daily true color. GOES images are locked to a checked raster ID and keep their provider start/end times. True color uses NOAA's official tile cache, which supplies no image date or exact scan time; retrieval time does not date its imagery. Water vapor is atmospheric moisture context, not surface humidity. The separately labeled nowCOAST visible fallback applies only to GeoColor. Imagery is informational, not a surface measurement, fire or smoke finding, forecast, warning, or KFM EvidenceBundle.",
    fallback: "The dated nowCOAST visible fallback applies only to GeoColor. Other products never substitute a different product. True color explicitly uses NOAA's undated daily-composite tile cache; failed services stay unavailable.",
  }),
  Object.freeze({
    id: "raspberry-shake-stations",
    title: "Raspberry Shake AM station network",
    shortTitle: "Raspberry Shake stations",
    organization: "Raspberry Shake · FDSN AM network",
    domain: "Geology & hazards",
    kind: "OPERATIONAL_GEOJSON",
    sourceId: "external-raspberry-shake-stations",
    layerIds: Object.freeze(["external-raspberry-shake-stations-halo", "external-raspberry-shake-stations-points", "external-raspberry-shake-stations-labels"]),
    interactiveLayerIds: Object.freeze(["external-raspberry-shake-stations-points"]),
    apiPath: "/api/live-context?feed=raspberry-shake-stations",
    endpointLabel: "data.raspberryshake.org · FDSN station/1 query",
    sourceUrl: "https://manual.raspberryshake.org/fdsn.html",
    serviceUrl: "https://stationview.raspberryshake.org/",
    cadence: "Station metadata on demand; archived waveforms are provider-delayed and realtime streaming is a separate service",
    freshness: "FDSN station inventory retrieved at request time",
    defaultVisibility: false,
    defaultOpacity: 0.9,
    color: "#c4a2ff",
    attribution: "Raspberry Shake · FDSN AM network",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "The active map connection is a bounded FDSN station metadata snapshot: network, station, coordinates, elevation, site name, and provider time bounds. FDSN is not realtime, the provider documents a delay boundary and no fdsnws-event service, and waveform counts require response metadata and a separate bounded adapter. StationView is linked for provider realtime inspection. This layer is not an earthquake alert, waveform measurement, warning, or KFM evidence.",
    fallback: "Malformed, out-of-bounds, capped, or unavailable station rows remain explicit. No station is invented, no waveform is inferred from a marker, and no absence of stations is treated as absence of seismic activity.",
  }),
  Object.freeze({
    id: "usgs-3dep-hillshade",
    title: "USGS 3DEP multidirectional hillshade",
    shortTitle: "3DEP hillshade",
    organization: "U.S. Geological Survey",
    domain: "Terrain & landforms",
    kind: "OPERATIONAL_WMS",
    sourceId: "external-usgs-3dep-hillshade",
    layerIds: Object.freeze(["external-usgs-3dep-hillshade-raster"]),
    interactiveLayerIds: Object.freeze([]),
    mapUrl: "/api/terrain-tile?kind=hillshade&z={z}&x={x}&y={y}",
    endpointLabel: "elevation.nationalmap.gov · 3DEPElevation",
    sourceUrl: "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer",
    serviceUrl: "https://www.usgs.gov/3d-elevation-program",
    cadence: "USGS seamless service; provider-controlled refresh",
    freshness: "Provider-current 3DEP mosaic; validated display tiles cached for up to 6 hours. Acquisition dates vary by work unit.",
    defaultVisibility: false,
    defaultOpacity: 0.46,
    color: "#d7c7a0",
    attribution: "USGS 3D Elevation Program",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "The service renders a provider-current hillshade from the 3DEP elevation mosaic, whose source products include LiDAR point clouds and derived DEMs. It is not a native raster-dem terrain source, point-elevation answer, pinned work-unit tile, pulse-spacing or vertical-datum assertion, accuracy certificate, or admitted KFM elevation artifact.",
    fallback: "Slow or failed image-service tiles remain transparent. The existing 2D map and Terrarium display terrain remain available without substituting a numeric 3DEP claim.",
  }),
  Object.freeze({
    id: "usgs-3dep-slope",
    title: "USGS 3DEP slope context",
    shortTitle: "3DEP slope",
    organization: "U.S. Geological Survey",
    domain: "Terrain & landforms",
    kind: "OPERATIONAL_WMS",
    sourceId: "external-usgs-3dep-slope",
    layerIds: Object.freeze(["external-usgs-3dep-slope-raster"]),
    interactiveLayerIds: Object.freeze([]),
    mapUrl: "/api/terrain-tile?kind=slope&z={z}&x={x}&y={y}",
    endpointLabel: "elevation.nationalmap.gov · 3DEPElevation · Slope raster function",
    sourceUrl: "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer",
    serviceUrl: "https://www.usgs.gov/3d-elevation-program/about-3dep-products-services",
    cadence: "USGS dynamic 3DEP service; provider-controlled refresh",
    freshness: "Provider-current 3DEP Slope Map; validated display tiles cached for up to 6 hours. It does not provide numerical slope measurements.",
    defaultVisibility: false,
    defaultOpacity: 0.56,
    color: "#e0a56c",
    attribution: "USGS 3D Elevation Program",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "This optional slope visualization is dynamically derived by the USGS 3DEP service. It provides terrain-form context and does not expose raw point clouds, establish a selected work-unit identity, prove a vertical datum or accuracy for a pixel, or create a KFM elevation or hazard claim.",
    fallback: "If the slope raster function is unavailable, the layer remains transparent and the attributed 2D/Terrarium display path remains available. No numeric slope or elevation value is inferred from image colors.",
  }),
  Object.freeze({
    id: "nws-alerts",
    title: "NWS active Kansas alert areas",
    shortTitle: "Active alert areas",
    organization: "NOAA National Weather Service",
    domain: "Weather & hazards",
    kind: "OPERATIONAL_GEOJSON",
    sourceId: "external-nws-alerts",
    layerIds: Object.freeze(["external-nws-alerts-fill", "external-nws-alerts-line"]),
    interactiveLayerIds: Object.freeze(["external-nws-alerts-fill"]),
    apiPath: "/api/live-context?feed=nws-alerts",
    endpointLabel: "api.weather.gov · active?area=KS",
    sourceUrl: "https://www.weather.gov/documentation/services-web-api",
    serviceUrl: "https://api.weather.gov/alerts/active?area=KS",
    cadence: "Upstream active-alert collection; refreshed on demand",
    freshness: "Active alert snapshot at retrieval time",
    defaultVisibility: false,
    defaultOpacity: 0.34,
    color: "#ef7b61",
    attribution: "NOAA National Weather Service",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "Alert polygons are assembled from the NWS affected-zone links returned with active Kansas alerts. This is situational context—not an emergency service, warning delivery guarantee, KFM release, or proof that no hazard exists.",
    fallback: "Any alert or zone lookup failure is shown as unavailable or partial. Zero returned features is time-stamped and never labeled safe or all-clear.",
  }),
  Object.freeze({
    id: "nws-forecast-wind",
    title: "Wind direction & speed · GFS 10 m forecast",
    shortTitle: "Wind direction & speed",
    organization: "Open-Meteo · NCEP GFS",
    domain: "Atmosphere",
    kind: "MODEL_CANVAS",
    sourceId: "external-gfs-wind-flow",
    layerIds: Object.freeze([]),
    interactiveLayerIds: Object.freeze([]),
    endpointLabel: "Open-Meteo NCEP GFS 10 m wind grid · animated flow canvas",
    sourceUrl: "https://open-meteo.com/en/docs/gfs-api",
    serviceUrl: "https://api.open-meteo.com/v1/gfs",
    cadence: "Forecast grid fetched for the visible Kansas map area and refreshed while selected",
    freshness: "The selected model valid time and retrieval time are shown with the flow",
    defaultVisibility: false,
    defaultOpacity: 1,
    color: "#92d8e5",
    attribution: "Open-Meteo · NCEP GFS",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "Streamlines depict NCEP GFS forecast 10 m wind supplied by Open-Meteo at sampled grid points. With motion off, arrows at model points indicate where wind blows toward; reported wind-from bearings retain the meteorological convention. Motion, spacing and interpolation are illustrative, not observed airflow, gusts, smoke transport, or particle trajectories. This is external context, not admitted KFM evidence.",
    fallback: "If the model grid is unavailable or incomplete, no wind flow is drawn. No static barbs, synthetic wind field, or historical frame are substituted.",
  }),
  Object.freeze({
    id: "nws-radar",
    title: "NOAA nowCOAST CONUS radar reflectivity loop",
    shortTitle: "NOAA radar loop",
    organization: "NOAA nowCOAST · NWS/OAR MRMS",
    domain: "Weather & hazards",
    kind: "OPERATIONAL_WMS",
    sourceId: "external-nws-radar",
    layerIds: Object.freeze(["external-nws-radar-raster"]),
    interactiveLayerIds: Object.freeze([]),
    endpointLabel: "nowcoast.noaa.gov · conus_base_reflectivity_mosaic",
    sourceUrl: "https://nowcoast.noaa.gov/",
    serviceUrl: "https://nowcoast.noaa.gov/geoserver/weather_radar/wms",
    cadence: "Time-enabled MRMS mosaic; cadence is discovered from advertised observations (currently about four minutes)",
    freshness: "Exact available observation times loaded from the fixed NOAA WMS capabilities adapter",
    defaultVisibility: false,
    defaultOpacity: 0.68,
    color: "#f2c14e",
    attribution: "NOAA nowCOAST · NWS/OAR MRMS",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "Observed 1 km CONUS base-reflectivity mosaics are shown at exact NOAA-advertised frame times. The Site does not infer values from rendered colors, interpolate frames, resolve beam blockage or quality flags, convert reflectivity to rainfall, predict motion, determine warning status, or create KFM evidence support.",
    fallback: "If the frame manifest or requested WMS tiles fail, the radar is frozen or withheld with a visible error; no prior frame is relabeled as current and no synthetic radar is substituted. Consult official NWS products for decisions.",
  }),
  Object.freeze({
    id: "noaa-lightning-density", title: "NOAA nowCOAST 15-minute lightning density", shortTitle: "Lightning · 15-min density",
    organization: "NOAA nowCOAST", domain: "Weather & hazards", kind: "OPERATIONAL_WMS",
    sourceId: "external-noaa-lightning-density", layerIds: Object.freeze(["external-noaa-lightning-density-raster", "external-noaa-lightning-density-glow"]), interactiveLayerIds: Object.freeze([]),
    managedAdapterPath: "/api/lightning/frames", endpointLabel: "nowcoast.noaa.gov · ldn_lightning_strike_density",
    sourceUrl: "https://nowcoast.noaa.gov/geoserver/observations/lightning_detection/ows?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities",
    serviceUrl: "https://nowcoast.noaa.gov/geoserver/observations/lightning_detection/ows",
    cadence: "Exact NOAA-advertised 15-minute observation intervals", freshness: "Current advertised frame; retrieval and observation times shown separately",
    defaultVisibility: false, defaultOpacity: 0.68, color: "#a890f7", attribution: "NOAA nowCOAST · ground-based detection networks",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "Provider-rendered 8 × 8 km 15-minute lightning strike density from ground-based networks. Image cells do not identify individual strike coordinates, types, safety status, or a complete local event inventory. Empty image pixels do not establish an all-clear. Not KFM evidence.",
    fallback: "When capabilities, a selected image, or a current-view preview fails, no untimed or synthetic flashes are substituted. Playback stops and the frame remains labeled by its provider UTC time.",
  }),
  Object.freeze({
    id: "nasa-lightning-climatology", title: "NASA LIS/OTD historical lightning flash-rate climatology", shortTitle: "Lightning average · 1995–2014",
    organization: "NASA Earthdata · GIBS", domain: "Weather & hazards", kind: "HISTORICAL_RASTER",
    sourceId: "external-nasa-lightning-climatology", layerIds: Object.freeze(["external-nasa-lightning-climatology-raster"]), interactiveLayerIds: Object.freeze([]),
    mapUrl: NASA_LIGHTNING_TILES, endpointLabel: "NASA GIBS · LIS/OTD full flash-rate climatology",
    sourceUrl: NASA_LIGHTNING_METADATA_URL, serviceUrl: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/wmts.cgi",
    cadence: "Fixed multi-year composite, 1995–2014", freshness: "Historical climate field, not a 2026 observation",
    defaultVisibility: false, defaultOpacity: 0.27, color: "#8779c9", attribution: "NASA GIBS · LIS/OTD lightning climatology",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    boundary: "1995–2014 LIS/OTD combined flash-rate climatology at 0.5° resolution, rendered as a broad historical composite. The WMTS date key is a carrier identifier, not a single strike date. No fine local variation, current detection, local warning, or KFM evidence is inferred.",
    fallback: "If GIBS tiles fail, the historical field is unavailable. There is no substitute live lightning or invented flash-rate surface.",
  }),
]);

const smokeFade = new WeakMap<MapLibreMap, number>();
/** Drop a cancelled style's fade even when its layers no longer exist. */
export function resetHmsSmokeFade(map: MapLibreMap) { smokeFade.delete(map); }
export function setHmsSmokeFade(map: MapLibreMap, value: number, opacity: number) {
  smokeFade.set(map, Math.max(0, Math.min(1, value)));
  const source = OFFICIAL_CONTEXT_BY_ID["noaa-hms-smoke"];
  for (const id of source.layerIds) if (map.getLayer(id)) {
    const amount = Math.max(0, Math.min(1, opacity)) * value;
    if (map.getLayer(id)?.type === "fill") requestFillOpacity(map, id, amount);
    else setPaintIfChanged(map, id, "line-opacity", id.endsWith("-glow") ? amount * .3 : amount);
  }
  balanceMapFills(map);
}
export const OFFICIAL_CONTEXT_BY_ID = Object.freeze(Object.fromEntries(OFFICIAL_CONTEXT_SOURCES.map((source) => [source.id, source])) as Record<OfficialContextId, OfficialContextSource>);
// The hunting-access overview is a second, display-only map source; a hit on it belongs to the hunting-access layer.
export const OFFICIAL_CONTEXT_BY_SOURCE_ID = Object.freeze({ ...Object.fromEntries(OFFICIAL_CONTEXT_SOURCES.map((source) => [source.sourceId, source])),
  [ACCESS_OVERVIEW_SOURCE_ID]: OFFICIAL_CONTEXT_SOURCES.find(source => source.id === "kdwp-wiha-access")! } as Record<string, OfficialContextSource>);
export const OFFICIAL_CONTEXT_INTERACTIVE_LAYER_IDS = Object.freeze(OFFICIAL_CONTEXT_SOURCES.flatMap((source) => source.interactiveLayerIds));
export const OFFICIAL_CONTEXT_PRESENT_FRAME = BUILD_UTC_YEAR;
/** Keep dynamic 3DEP image-service requests within the Kansas inspection scale.
 * The upstream adapter still validates its own broader tile range; this client
 * cap prevents overview and high-detail camera changes from flooding it. */
export const TERRAIN_DISPLAY_MIN_ZOOM = 7;
export const TERRAIN_DISPLAY_MAX_ZOOM = 12;

export type OfficialContextTemporalSupport = Readonly<{
  axis: "joined-source-snapshot" | "rolling-retrieval-window" | "provider-current-mosaic" | "provider-observation-loop" | "provider-observation-history" | "provider-forecast-series" | "fixed-historical-composite";
  supportedFrames: readonly number[];
  limitation: string;
}>;

/** Source-specific support declarations. A shared 2026 atlas tick represents
 * the operational-present UI frame; it is not asserted as every source's
 * observation, publication, or acquisition year. */
export const OFFICIAL_CONTEXT_TEMPORAL_SUPPORT: Readonly<Record<OfficialContextId, OfficialContextTemporalSupport>> = Object.freeze({
  "census-congress-119": Object.freeze({ axis: "joined-source-snapshot", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Present uses Census 119th Congress geography. Dated history from 1861-01-29 uses an exact checked Congress plan; annual frames select January 1, with gaps withheld. No officeholder feed." }),
  "deflock-alpr": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Current community reports only. OSM database time is not camera installation or observation time; historical playback is unavailable." }),
  "kgs-aquifer-alluvial": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Reference aquifer extent; source vintage not supplied. No groundwater measurement time axis." }),
  "kgs-aquifer-dakota": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Reference aquifer extent; source vintage not supplied. No groundwater measurement time axis." }),
  "kgs-aquifer-glacial-drift": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Reference aquifer extent; source vintage not supplied. No groundwater measurement time axis." }),
  "kgs-aquifer-high-plains": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Reference aquifer extent; source vintage not supplied. No groundwater measurement time axis." }),
  "kgs-aquifer-ozark": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Reference aquifer extent; source vintage not supplied. No groundwater measurement time axis." }),
  "kgs-aquifer-osage": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Reference aquifer extent; source vintage not supplied. No groundwater measurement time axis." }),
  "kgs-aquifer-flint-hills": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Reference aquifer extent; source vintage not supplied. No groundwater measurement time axis." }),
  "kgs-water-table": Object.freeze({ axis: "joined-source-snapshot", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Pinned KGS snapshot retrieved 2026-10-04. 2022\u20132024 regional classified estimates, not current conditions or a precise head surface." }),
  "kgs-saturated-thickness": Object.freeze({ axis: "joined-source-snapshot", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Pinned KGS snapshot retrieved 2026-10-04. 2022\u20132024 regional classified estimates, not current conditions or a precise head surface." }),
  "kgs-depth-to-water": Object.freeze({ axis: "joined-source-snapshot", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Pinned KGS snapshot retrieved 2026-10-04. 2022\u20132024 regional classified estimates, not current conditions or a precise head surface." }),
  "kgs-monitoring-wells": Object.freeze({ axis: "joined-source-snapshot", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Pinned KGS snapshot retrieved 2026-10-04. 2026 monitoring locations, not current water-level measurements." }),

  "kdot-bridges-state": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Current provider inventory with feature-specific dates. Classification is not a live condition or a reconstruction at map time." }),
  "kdot-bridges-local": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Current provider inventory with feature-specific dates. Classification is not a live condition or a reconstruction at map time." }),
  "kdot-bridges-historic": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Current provider inventory with feature-specific dates. Classification is not a live condition or a reconstruction at map time." }),
  "kdot-bridges-old": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Current provider inventory with feature-specific dates. Classification is not a live condition or a reconstruction at map time." }),
  "kdot-bridges-closed": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Current provider inventory with feature-specific dates. Classification is not a live condition or a reconstruction at map time." }),
  "kdot-roads-1918": Object.freeze({ axis: "fixed-historical-composite", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Digitized 1918 source map; no present closure status is inferred." }),
  "kdot-roads": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Provider-current map reference; feature and panel dates vary. This is not a historical reconstruction or current incident observation." }),
  "kdot-rail-active": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Provider-current map reference; feature and panel dates vary. This is not a historical reconstruction or current incident observation." }),
  "kdot-rail-abandoned": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Provider-current map reference; feature and panel dates vary. This is not a historical reconstruction or current incident observation." }),
  "fema-flood-zones": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Provider-current map reference; feature and panel dates vary. This is not a historical reconstruction or current incident observation." }),

  "noaa-spc-fire-weather": Object.freeze({ axis: "provider-forecast-series", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Provider-current Day 1 fire-weather issuance only; not an archive of past outlooks or observed fire behavior." }),
  "noaa-cpc-drought-outlook": Object.freeze({ axis: "provider-forecast-series", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Provider-current seasonal outlook; not a historical drought record or current drought intensity." }),
  "usgs-padus-lands": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "PAD-US 4.0 compilation; agency submission dates vary and no historical ownership series is connected." }),
  "nrcs-ssurgo-soils": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Provider-current SSURGO edition; survey-area dates vary and no historical soil series is replayed." }),
  "nps-trail-places": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Current NPS points of interest; the story text describes the past, but the map does not replay when each site was in use." }),
  "nps-historic-trails": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Current NPS mapped alignments of routes used mainly between the 1820s and 1880s; the map does not replay when each route was in use." }),
  "kdwp-wildlife-areas": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Current KDWP public layer; past area boundaries and rules are not replayed." }),
  "kdwp-wiha-access": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Current KDWP season layer; earlier seasons' enrollments are not replayed." }),
  "uswtdb-wind-turbines": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Current turbine list. The layer has its own start-year slider; turbines since taken down are not in the list, so it does not reconstruct a past year." }),
  "nps-nrhp-places": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Current public NPS listing locations. Certification dates are attributes, not a reconstruction of the landscape at that date." }),
  "fema-disaster-declarations": Object.freeze({ axis: "provider-observation-history", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Dated historical declaration records with 2020 county locator geometry. The current atlas frame does not turn their declaration dates into present hazard conditions." }),
  "blm-plss-townships": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Provider-current Kansas township survey image. Feature-level survey dates are not a selectable historical series or a KFM release." }),
  "blm-plss-sections": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Provider-current Kansas section survey image, shown at local scale. No parcel or historical title time axis is connected." }),
  "blm-plss-intersected": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Provider-current intersected survey divisions at close scale. A bounded point lookup can show identifiers; no title inference or historical survey series is provided." }),
  "blm-mlrs-leases-authorized": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Current MLRS authorized-case image for Kansas direct PLSS matches only. Neither authorization nor source retrieval is a timestamp for operations, production, or a historical lease reconstruction." }),
  "blm-mlrs-leases-closed": Object.freeze({ axis: "provider-current-mosaic", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]), limitation: "Current MLRS closed-case image for Kansas direct PLSS matches only. Closed is a provider disposition, not a dated map of when a lease ended." }),
  "census-counties": Object.freeze({
    axis: "joined-source-snapshot",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "Pinned 2020 Census geography and counts. Older event dates do not change this independent baseline edition.",
  }),
  "usgs-streamflow": Object.freeze({
    axis: "provider-observation-history",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "A separate ISO-time River Pulse clock provides exact recent instantaneous observations plus selected-station instantaneous and daily history. It remains subordinate to the operational-present atlas frame and is not a pinned KFM release.",
  }),
  "noaa-nwps-gauges": Object.freeze({
    axis: "provider-forecast-series",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "Operational observations, forecasts, and NWM model series retain provider valid times and separate roles. NWPS is not a durable historical archive; this carrier is held outside the operational-present atlas frame.",
  }),
  "usgs-3dhp-hydrography": Object.freeze({
    axis: "provider-current-mosaic",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "Provider-current transitional 3DHP/NHD image service; collection-area vintages are not exposed as selectable historical slices.",
  }),
  "usgs-wbd-watersheds": Object.freeze({
    axis: "provider-current-mosaic",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "Published legacy HUC boundary image service; USGS no longer maintains WBD as a current product, and boundary vintages are not exposed as historical watershed snapshots in this Site.",
  }),
  "noaa-nwm-analysis": Object.freeze({
    axis: "provider-current-mosaic",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "Provider-current NWM analysis summary with no time-enabled map-service axis; never replayed as a historic observation.",
  }),
  "noaa-nwm-short-range": Object.freeze({
    axis: "provider-current-mosaic",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "Provider-current next-18-hour maximum modeled guidance with no time-enabled map-service axis; never replayed as an observation.",
  }),
  "usgs-earthquakes": Object.freeze({
    axis: "rolling-retrieval-window",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "The Explorer can check one UTC archive day and step through returned event timestamps on this map. The default view remains a rolling 30-day catalog. Provider record limits, revisions, and empty days remain explicit; historical coverage is not presumed continuous.",
  }),
  "noaa-hms-smoke": Object.freeze({
    axis: "rolling-retrieval-window",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "A selected UTC daily NOAA HMS publication can be checked on this map. Provider Start/End intervals remain validity metadata, not second-by-second measurements or a plume model. Missing and partial daily publications remain visible.",
  }),
  "nasa-firms-active-fire": Object.freeze({
    axis: "provider-current-mosaic",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "The provider-default daily NOAA-20 image is available only at the operational-present atlas frame. The Site does not resolve its exact UTC image date or provide an incident history, perimeter archive, or KFM observation. Blank tiles are not an all-clear.",
  }),
  "nasa-gibs-fire-points": Object.freeze({
    axis: "rolling-retrieval-window",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "One explicitly dated NASA GIBS NOAA-20 UTC day is queried at a time, with acquisition timestamps on each point. This is not a continuous fire history or a rolling 24-hour FIRMS feed; blank coverage is not an all-clear.",
  }),
  "nifc-fire-reports": Object.freeze({
    axis: "rolling-retrieval-window",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "The Site checks Kansas WFIGS/IRWIN incident discoveries in the preceding 30 days. It does not reconstruct historical report snapshots, infer ongoing activity, or treat proximity to a satellite thermal detection as incident confirmation.",
  }),
  "noaa-goes-geocolor": Object.freeze({
    axis: "provider-observation-loop",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "NOAA GeoColor, infrared and water vapor retain exact scan times. True color uses the official cached daily composite with its observation date unavailable; checked time is retrieval only. The daylight-dependent visible fallback applies only to GeoColor. Only true color uses an explicitly labeled undated cache.",
  }),
  "raspberry-shake-stations": Object.freeze({
    axis: "rolling-retrieval-window",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "FDSN station metadata can be checked for one UTC date on this map. Those records are station inventory, not waveform frames. Archived waveforms have provider latency and realtime inspection belongs to StationView/separate services; the atlas clock is not a seismic waveform history.",
  }),
  "usgs-3dep-hillshade": Object.freeze({
    axis: "provider-current-mosaic",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "Provider-current mosaic with no pinned acquisition-time slice in this Site.",
  }),
  "usgs-3dep-slope": Object.freeze({
    axis: "provider-current-mosaic",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "Provider-current dynamically derived slope visualization with no pinned work-unit or acquisition-time slice in this Site.",
  }),
  "nws-alerts": Object.freeze({
    axis: "rolling-retrieval-window",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "Active-alert snapshot at retrieval time; expired historical alerts are not requested.",
  }),
  "nws-forecast-wind": Object.freeze({
    axis: "provider-forecast-series",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "GFS wind wisps use an explicitly labeled model valid time. They are held outside the operational-present atlas frame; no historical wind sweep is connected.",
  }),
  "nws-radar": Object.freeze({
    axis: "provider-observation-loop",
    supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "A bounded recent observation-time loop is available only inside the operational-present atlas frame. It is not a historical archive or a released KFM time series.",
  }),
  "noaa-lightning-density": Object.freeze({
    axis: "provider-observation-loop", supportedFrames: Object.freeze([OFFICIAL_CONTEXT_PRESENT_FRAME]),
    limitation: "An exact 15-minute NOAA density frame is selected independently of the atlas year. No individual bolt positions or historical archive are inferred.",
  }),
  "nasa-lightning-climatology": Object.freeze({
    axis: "fixed-historical-composite", supportedFrames: Object.freeze([]),
    limitation: "Fixed 1995–2014 climatology independent of the atlas year, never a current observation. This composite has no daily or 15-minute playback.",
  }),
});

/**
 * Official adapters in this Site expose one current snapshot or rolling window,
 * not a historical archive. Preserve each user's visibility intent while
 * withholding those carriers whenever the committed atlas frame is not the
 * operational-present frame.
 */
export const officialContextVisibilityForFrame = (
  visibility: Record<OfficialContextId, boolean>,
  frame: number,
  buildYearCurrent = true,
): Record<OfficialContextId, boolean> => Object.fromEntries(OFFICIAL_CONTEXT_SOURCES.map((source) => [
  source.id,
  visibility[source.id] === true && (source.id === "nasa-lightning-climatology" || buildYearCurrent && OFFICIAL_CONTEXT_TEMPORAL_SUPPORT[source.id].supportedFrames.includes(frame)),
])) as Record<OfficialContextId, boolean>;

export const defaultOfficialContextVisibility = (): Record<OfficialContextId, boolean> => Object.fromEntries(OFFICIAL_CONTEXT_SOURCES.map((source) => [source.id, source.defaultVisibility])) as Record<OfficialContextId, boolean>;
export const defaultOfficialContextOpacity = (): Record<OfficialContextId, number> => Object.fromEntries(OFFICIAL_CONTEXT_SOURCES.map((source) => [source.id, source.defaultOpacity])) as Record<OfficialContextId, number>;

const EMPTY_CONTEXT: FeatureCollection = { type: "FeatureCollection", features: [] };
const ACCESS_OVERVIEW_LAYER_ID = "external-kdwp-wiha-access-overview";
/** Overview circles follow the layer's opacity slider but sit at 0.85 where the tract fill sits at its default 0.5. */
const overviewOpacity = (layerOpacity: number) => Math.min(1, layerOpacity * 1.7);
const emptyCollection = (): FeatureCollection => EMPTY_CONTEXT;
/** Build-year colour for one bridge or, given a cluster's average year, for a cluster. */
const bridgeEraColor = (year: ExpressionSpecification): ExpressionSpecification =>
  ["case", ["<", year, 0], BRIDGE_UNKNOWN_ERA_COLOR, ["step", year, BRIDGE_ERA_STOPS[0].color, ...BRIDGE_ERA_STOPS.slice(1).flatMap(stop => [stop.from, stop.color])] as unknown as ExpressionSpecification];
/** Totals MapLibre keeps for each cluster, read by the cluster colour, ring and summary. */
export const BRIDGE_CLUSTER_PROPERTIES = {
  builtSum: ["+", ["coalesce", ["get", "built"], 0]],
  builtCount: ["+", ["case", ["has", "built"], 1, 0]],
  earliest: ["min", ["coalesce", ["get", "built"], 9999]],
  longestFt: ["max", ["coalesce", ["get", "lengthFt"], 0]],
  closed: ["+", ["case", ["==", ["get", "statusClass"], "closed"], 1, 0]],
  posted: ["+", ["case", ["==", ["get", "statusClass"], "posted"], 1, 0]],
} as const;
const firstRegistryLayer = (map: MapLibreMap) => map.getStyle().layers?.find((layer) => layer.id.startsWith("kfm-") && layer.id !== "kfm-background")?.id;
const ensureGeoJsonSource = (map: MapLibreMap, source: OfficialContextSource, data: FeatureCollection, options: Partial<GeoJSONSourceSpecification> = {}) => {
  const existing = map.getSource(source.sourceId) as GeoJSONSource | undefined;
  if (existing) updateGeoJSON(existing, data);
  else {
    map.addSource(source.sourceId, { type: "geojson", data, promoteId: "featureId", attribution: source.attribution, ...options });
    rememberGeoJSON(map.getSource(source.sourceId) as GeoJSONSource, data);
  }
};
/** Remove a failed current feed's old features without waiting for unrelated
 * raster-frame transitions to finish before React reapplies map state. */
export const clearOfficialContextFeed = (map: MapLibreMap, feed: OfficialContextFeedId): boolean => {
  const cleared = updateGeoJSON(map.getSource(OFFICIAL_CONTEXT_BY_ID[feed].sourceId) as GeoJSONSource | undefined, EMPTY_CONTEXT);
  if (feed === "kdwp-wiha-access") updateGeoJSON(map.getSource(ACCESS_OVERVIEW_SOURCE_ID) as GeoJSONSource | undefined, accessOverviewPoints(EMPTY_CONTEXT));
  if (feed === "nasa-gibs-fire-points") refreshFireFootprints(map);
  if (feed === "nifc-fire-reports") syncFireReportDisplay(map, false, 0);
  return cleared;
};
/** The statewide monitoring snapshot stays present but recedes beneath source
 * groups until a visitor zooms close enough to inspect individual locations. */
export const monitoringWellOpacity = (opacity: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 5, opacity * 0.22, 7, opacity * 0.38, 10, opacity];
const ensureLayer = (map: MapLibreMap, specification: LayerSpecification, beforeId?: string) => {
  if (!map.getLayer(specification.id)) map.addLayer(specification, beforeId);
  // The fire renderer selects a footprint hit radius or a bounded fallback
  // radius and applies globe scaling. Do not reset it on every state sync.
  if (specification.id === "external-nasa-gibs-fire-points-circle") return;
  if (specification.type !== "circle" && specification.type !== "line") return;
  const property = specification.type === "circle" ? "circle-radius" : "line-width";
  const base = specification.type === "circle" ? specification.paint?.["circle-radius"] : specification.paint?.["line-width"];
  if (base === undefined) return;
  const globe = map.getProjection()?.type === "globe";
  const size = globe ? globeOverviewPaintSize(base as number | unknown[]) : base;
  if (JSON.stringify(map.getPaintProperty(specification.id, property)) !== JSON.stringify(size)) {
    map.setPaintProperty(specification.id, property, size as typeof base);
  }
  if (specification.type === "circle" && specification.paint?.["circle-stroke-width"] !== undefined) {
    const stroke = specification.paint["circle-stroke-width"];
    const strokeSize = globe ? globeOverviewPaintSize(stroke as number | unknown[]) : stroke;
    if (JSON.stringify(map.getPaintProperty(specification.id, "circle-stroke-width")) !== JSON.stringify(strokeSize)) {
      map.setPaintProperty(specification.id, "circle-stroke-width", strokeSize as typeof stroke);
    }
  }
};

/** The start year chosen for each map; no entry shows every turbine. New layers start with it, so it survives a style change. */
const turbineYear = new WeakMap<MapLibreMap, number>();
export const setWindTurbineYear = (map: MapLibreMap, year: number | null): void => {
  if (year === null) turbineYear.delete(map); else turbineYear.set(map, year);
  if (map.getLayer(TURBINE_LAYERS.dated)) map.setFilter(TURBINE_LAYERS.dated, turbineDatedFilter(year));
  if (map.getLayer(TURBINE_LAYERS.undated)) map.setFilter(TURBINE_LAYERS.undated, turbineUndatedFilter(year));
};

export const applyOfficialContextState = (
  map: MapLibreMap,
  visibility: Record<OfficialContextId, boolean>,
  opacity: Record<OfficialContextId, number>,
  payloads: Partial<Record<OfficialContextFeedId, OfficialContextPayload>>,
) => {
  const county = OFFICIAL_CONTEXT_BY_ID["census-counties"];
  ensureGeoJsonSource(map, county, payloads["census-counties"]?.data ?? emptyCollection());
  ensureLayer(map, { id: county.layerIds[0], type: "fill", source: county.sourceId, paint: { "fill-color": county.color, "fill-opacity": 0.05 } });
  ensureLayer(map, { id: county.layerIds[1], type: "line", source: county.sourceId, paint: { "line-color": county.color, "line-width": ["interpolate", ["linear"], ["zoom"], 4, 1.15, 10, 2.5], "line-opacity": 0.72 } });

  const streamflow = OFFICIAL_CONTEXT_BY_ID["usgs-streamflow"];
  const gaugeConditions: ExpressionSpecification = ["==", ["get", "gaugeConditions"], true];
  ensureGeoJsonSource(map, streamflow, payloads["usgs-streamflow"]?.data ?? emptyCollection());
  ensureLayer(map, { id: streamflow.layerIds[0], type: "circle", source: streamflow.sourceId, filter: ["all", ["!=", ["get", "missing"], true], [">", ["get", "value"], 0]], paint: {
    "circle-color": ["case", ["==", ["get", "trend"], "rising"], "#67e8f9", ["==", ["get", "trend"], "falling"], "#a5b4ff", ["==", ["get", "trend"], "steady"], "#72d5a7", streamflow.color],
    "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["interpolate", ["linear"], ["coalesce", ["get", "visualMagnitude"], 0], 0, 7, 4, 20], 10, ["interpolate", ["linear"], ["coalesce", ["get", "visualMagnitude"], 0], 0, 12, 4, 34]],
    "circle-blur": 0, "circle-opacity": 0,
  } });
  ensureLayer(map, { id: streamflow.layerIds[1], type: "circle", source: streamflow.sourceId, paint: {
    "circle-color": ["case", ["!", gaugeConditions], "#456778", ["==", ["get", "missing"], true], "#17343b", ["==", ["get", "value"], 0], "#ffb869", ["==", ["get", "trend"], "rising"], "#55e6ff", ["==", ["get", "trend"], "falling"], "#a5b4ff", ["==", ["get", "trend"], "steady"], "#73cfa8", streamflow.color],
    "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["case", ["==", ["get", "selected"], true], 5, gaugeConditions, ["interpolate", ["linear"], ["coalesce", ["get", "visualMagnitude"], 0], 0, 3, 4, 6], 2.8], 10, ["case", ["==", ["get", "selected"], true], 6, gaugeConditions, ["interpolate", ["linear"], ["coalesce", ["get", "visualMagnitude"], 0], 0, 4, 4, 9], 4]],
    "circle-opacity": ["case", ["==", ["get", "missing"], true], 0.38, 0.96],
    "circle-stroke-color": ["case", ["==", ["get", "selected"], true], "#d9fffa", ["!", gaugeConditions], "#456778", ["==", ["get", "missing"], true], "#a4bdc2", "#e7f4f4"],
    "circle-stroke-width": ["case", ["==", ["get", "selected"], true], 2, 1],
  } });
  ensureLayer(map, { id: streamflow.layerIds[2], type: "symbol", source: streamflow.sourceId, minzoom: 8.5, layout: {
    "text-font": ["Noto Sans Regular"], "text-field": ["coalesce", ["get", "stationName"], ["get", "name"], ["get", "monitoringLocationId"]], "text-size": 10.5, "text-offset": [0, 1.25], "text-anchor": "top", "text-optional": true,
  }, paint: { "text-color": "#d8f7f7", "text-halo-color": "#04171b", "text-halo-width": 1.5, "text-opacity": 0.86 } });

  const nwps = OFFICIAL_CONTEXT_BY_ID["noaa-nwps-gauges"];
  ensureGeoJsonSource(map, nwps, payloads["noaa-nwps-gauges"]?.data ?? emptyCollection());
  ensureLayer(map, { id: nwps.layerIds[0], type: "circle", source: nwps.sourceId, paint: {
    "circle-color": nwps.color, "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 8, 10, 18], "circle-blur": 0.82, "circle-opacity": 0.24,
  } });
  ensureLayer(map, { id: nwps.layerIds[1], type: "circle", source: nwps.sourceId, paint: {
    "circle-color": ["match", ["get", "floodStatus"], ...(["major", "moderate", "minor", "action", "none", "not_defined", "low_water", "not_current", "out_of_service"] as const).flatMap(status => [status, FLOOD_STATUS[status].color]), nwps.color] as unknown as ExpressionSpecification,
    "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3.4, 10, 7.5, 14, 10], "circle-opacity": 0.9, "circle-stroke-color": ["case", ["==", ["get", "hasForecast"], true], "#e7d9ff", "#172e36"], "circle-stroke-width": ["case", ["==", ["get", "hasForecast"], true], 2.2, 1.2],
  } });

  const civic = CIVIC_SOURCE;
  if (visibility[civic.id] || map.getSource(civic.sourceId)) {
    ensureGeoJsonSource(map, civic, payloads["census-congress-119"]?.data ?? emptyCollection());
    const numberedOrSole = ["any", ["!=", ["get", "district"], 0], ["==", ["get", "atLargeOnly"], true]] as const;
    ensureLayer(map, { id: civic.layerIds[0], source: civic.sourceId, type: "fill", filter: numberedOrSole as unknown as ExpressionSpecification, paint: { "fill-color": civicDistrictColor(), "fill-opacity": civic.defaultOpacity } });
    ensureLayer(map, { id: civic.layerIds[1], source: civic.sourceId, type: "line", filter: ["!=", ["get", "district"], 0], paint: { "line-color": civicDistrictColor(), "line-width": 2 } });
    ensureLayer(map, { id: civic.layerIds[3], source: civic.sourceId, type: "line", filter: ["==", ["get", "district"], 0], paint: { "line-color": "#4b5666", "line-width": 3, "line-dasharray": [3, 2] } });
    ensureLayer(map, { id: civic.layerIds[2], source: civic.sourceId, type: "symbol", filter: numberedOrSole as unknown as ExpressionSpecification, layout: { "text-field": ["case", ["==", ["get", "district"], 0], "Statewide at-large", ["concat", "District ", ["to-string", ["get", "district"]]]], "text-size": 14, "text-font": ["Noto Sans Regular"] },
      paint: { "text-color": "#2d3040", "text-halo-color": "#ffffff", "text-halo-width": 2 } });
  }

  // Generalized report cells, never exact camera points or field-of-view cones.
  const deflock = DEFLOCK_SOURCE;
  if (visibility[deflock.id] || map.getSource(deflock.sourceId)) {
    ensureGeoJsonSource(map, deflock, payloads["deflock-alpr"]?.data ?? emptyCollection());
    ensureLayer(map, { id: deflock.layerIds[0], source: deflock.sourceId, type: "fill", paint: { "fill-color": DEFLOCK_COLOR, "fill-opacity": deflock.defaultOpacity } });
    ensureLayer(map, { id: deflock.layerIds[1], source: deflock.sourceId, type: "line", paint: { "line-color": DEFLOCK_COLOR, "line-width": 1.5, "line-dasharray": [2, 2] } });
    ensureLayer(map, { id: deflock.layerIds[2], source: deflock.sourceId, type: "symbol", minzoom: 8,
      layout: { "text-field": ["to-string", ["get", "reportCount"]], "text-size": 12, "text-font": ["Noto Sans Regular"] },
      paint: { "text-color": "#241438", "text-halo-color": "#ffffff", "text-halo-width": 1.5 } });
  }

  const earthquakes = OFFICIAL_CONTEXT_BY_ID["usgs-earthquakes"];
  ensureGeoJsonSource(map, earthquakes, payloads["usgs-earthquakes"]?.data ?? emptyCollection());
  ensureLayer(map, { id: earthquakes.layerIds[0], type: "circle", source: earthquakes.sourceId, paint: {
    "circle-color": earthquakeColor(),
    "circle-radius": earthquakeRadius(),
    "circle-opacity": 0.92, "circle-stroke-color": "#27130a", "circle-stroke-width": 1.5,
  } });

  const smoke = OFFICIAL_CONTEXT_BY_ID["noaa-hms-smoke"];
  ensureGeoJsonSource(map, smoke, payloads["noaa-hms-smoke"]?.data ?? emptyCollection());
  const smokeColor = ["match", ["get", "density"], "Heavy", "#df6b51", "Medium", "#d79862", "Light", "#b9c47b", "#8b9aa0"] as unknown as string;
  ensureLayer(map, { id: smoke.layerIds[0], type: "fill", source: smoke.sourceId, paint: { "fill-color": smokeColor, "fill-opacity": 0.32 } });
  ensureLayer(map, { id: smoke.layerIds[1], type: "line", source: smoke.sourceId, paint: { "line-color": smokeColor, "line-width": ["interpolate", ["linear"], ["zoom"], 4, 3, 9, 7], "line-blur": 3, "line-opacity": 0.18 } });
  ensureLayer(map, { id: smoke.layerIds[2], type: "line", source: smoke.sourceId, paint: { "line-color": smokeColor, "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.7, 9, 1.8], "line-opacity": 0.74 } });

  const firePoints = OFFICIAL_CONTEXT_BY_ID["nasa-gibs-fire-points"];
  ensureGeoJsonSource(map, firePoints, payloads["nasa-gibs-fire-points"]?.data ?? emptyCollection());
  // The halo is the transparent hover/selection target (the marker zoomed out,
  // the ground footprint zoomed in); the circle is the confidence marker.
  // syncFireDetectionDisplay owns their paint from here on.
  ensureLayer(map, { id: firePoints.layerIds[0], type: "circle", source: firePoints.sourceId, paint: {
    "circle-color": "#000000", "circle-radius": FIRE_HIT_RADIUS, "circle-opacity": 0, "circle-stroke-opacity": 0,
  } });
  ensureLayer(map, { id: firePoints.layerIds[1], type: "circle", source: firePoints.sourceId, paint: {
    "circle-color": "#ff713b", "circle-opacity": 0, "circle-stroke-opacity": 0,
  } });
  syncFireDetectionDisplay(map, visibility[firePoints.id], opacity[firePoints.id] ?? firePoints.defaultOpacity);

  const fireReports = OFFICIAL_CONTEXT_BY_ID["nifc-fire-reports"];
  ensureGeoJsonSource(map, fireReports, payloads["nifc-fire-reports"]?.data ?? emptyCollection());
  // A transparent hit target and the incident ring; syncFireReportDisplay owns their paint.
  ensureLayer(map, { id: fireReports.layerIds[0], type: "circle", source: fireReports.sourceId, paint: { "circle-color": "#000000", "circle-opacity": 0, "circle-stroke-opacity": 0 } });
  ensureLayer(map, { id: fireReports.layerIds[1], type: "circle", source: fireReports.sourceId, paint: { "circle-color": "#11161b", "circle-opacity": 0, "circle-stroke-opacity": 0 } });

  syncFireReportDisplay(map, visibility[fireReports.id], opacity[fireReports.id] ?? fireReports.defaultOpacity);

  const historicPlaces = OFFICIAL_CONTEXT_BY_ID["nps-nrhp-places"];
  // In towns the markers pile up at statewide scale, so nearby ones are counted in one circle that splits on zoom.
  ensureGeoJsonSource(map, historicPlaces, payloads["nps-nrhp-places"]?.data ?? emptyCollection(), { cluster: true, clusterMaxZoom: HISTORIC_PLACE_CLUSTER_MAX_ZOOM, clusterRadius: HISTORIC_PLACE_CLUSTER_RADIUS, clusterProperties: HISTORIC_PLACE_CLUSTER_PROPERTIES });
  const onePlace: ExpressionSpecification = ["!", ["has", "point_count"]];
  ensureLayer(map, { id: historicPlaces.layerIds[0], type: "circle", source: historicPlaces.sourceId, filter: ["all", onePlace, ["==", ["get", "landmark"], true]], paint: {
    "circle-color": "rgba(0,0,0,0)", "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 6.5, 12, 15],
    "circle-stroke-color": "#fff0c2", "circle-stroke-width": 2, "circle-opacity": 0.3,
  } });
  ensureLayer(map, { id: historicPlaces.layerIds[1], type: "circle", source: historicPlaces.sourceId, filter: onePlace, paint: {
    "circle-color": ["match", ["get", "resourceType"], "district", "#d99a4e", "site", "#c7a46b", "structure", "#e2b866", "object", "#f0d9a0", historicPlaces.color],
    "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 2.4, 9, 4.5, 13, 7.5],
    "circle-stroke-color": "#3a2a12", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0.6, 12, 1.4],
  } });
  ensureLayer(map, { id: historicPlaces.layerIds[2], type: "symbol", source: historicPlaces.sourceId, filter: onePlace, minzoom: 11, layout: {
    "text-font": ["Noto Sans Regular"], "text-field": ["get", "name"], "text-size": 10.5, "text-offset": [0, 1.1], "text-anchor": "top", "text-optional": true, "text-max-width": 9,
  }, paint: { "text-color": "#f6e4bd", "text-halo-color": "#1c140a", "text-halo-width": 1.5, "text-opacity": 0.9 } });
  // A light ring marks a circle that holds a National Historic Landmark, as the larger ring does for one marker.
  ensureLayer(map, { id: historicPlaces.layerIds[3], type: "circle", source: historicPlaces.sourceId, filter: ["has", "point_count"], paint: {
    "circle-color": historicPlaces.color, "circle-radius": ["step", ["get", "point_count"], 12, 10, 15, 50, 19, 150, 24],
    "circle-stroke-color": ["case", [">", ["get", "landmarks"], 0], "#fff0c2", "#3a2a12"],
    "circle-stroke-width": ["case", [">", ["get", "landmarks"], 0], 3, 1.4], "circle-opacity": historicPlaces.defaultOpacity,
  } });
  ensureLayer(map, { id: historicPlaces.layerIds[4], type: "symbol", source: historicPlaces.sourceId, filter: ["has", "point_count"], layout: {
    "text-font": ["Noto Sans Regular"], "text-field": ["get", "point_count_abbreviated"], "text-size": ["step", ["get", "point_count"], 11.5, 50, 12.5],
    "text-allow-overlap": true, "text-ignore-placement": true,
  }, paint: { "text-color": "#2a1d0a", "text-halo-color": "rgba(255,255,255,0.5)", "text-halo-width": 1 } });

  const trailPlaces = OFFICIAL_CONTEXT_BY_ID["nps-trail-places"];
  if (visibility["nps-trail-places"] || map.getSource(trailPlaces.sourceId)) {
    // Sites crowd each other where the trails leave the Missouri River, so nearby ones are counted in one circle that splits on zoom.
    ensureGeoJsonSource(map, trailPlaces, payloads["nps-trail-places"]?.data ?? emptyCollection(), { cluster: true, clusterMaxZoom: TRAIL_PLACE_CLUSTER_MAX_ZOOM, clusterRadius: TRAIL_PLACE_CLUSTER_RADIUS, clusterProperties: TRAIL_PLACE_CLUSTER_PROPERTIES });
    const oneSite: ExpressionSpecification = ["!", ["has", "point_count"]];
    ensureLayer(map, { id: trailPlaces.layerIds[0], type: "circle", source: trailPlaces.sourceId, filter: oneSite, paint: {
      "circle-color": trailPlaces.color, "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3, 9, 5.5, 13, 8],
      "circle-stroke-color": "#3b210c", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 1, 12, 2], "circle-opacity": trailPlaces.defaultOpacity,
    } });
    ensureLayer(map, { id: trailPlaces.layerIds[1], type: "symbol", source: trailPlaces.sourceId, filter: oneSite, minzoom: 8, layout: {
      "text-font": ["Noto Sans Regular"], "text-field": ["get", "name"], "text-size": 11, "text-offset": [0, 1.1], "text-anchor": "top", "text-optional": true, "text-max-width": 10,
    }, paint: { "text-color": "#fbe7c2", "text-halo-color": "#1d140c", "text-halo-width": 1.6, "text-opacity": 0.95 } });
    ensureLayer(map, { id: trailPlaces.layerIds[2], type: "circle", source: trailPlaces.sourceId, filter: ["has", "point_count"], paint: {
      "circle-color": trailPlaces.color, "circle-radius": ["step", ["get", "point_count"], 11, 5, 14, 15, 17, 40, 21],
      "circle-stroke-color": "#3b210c", "circle-stroke-width": 1.6, "circle-opacity": trailPlaces.defaultOpacity,
    } });
    ensureLayer(map, { id: trailPlaces.layerIds[3], type: "symbol", source: trailPlaces.sourceId, filter: ["has", "point_count"], layout: {
      "text-font": ["Noto Sans Regular"], "text-field": ["get", "point_count_abbreviated"], "text-size": 11.5, "text-allow-overlap": true, "text-ignore-placement": true,
    }, paint: { "text-color": "#2a1d0a", "text-halo-color": "rgba(255,255,255,0.5)", "text-halo-width": 1 } });
  }

  const trails = OFFICIAL_CONTEXT_BY_ID["nps-historic-trails"];
  if (visibility["nps-historic-trails"] || map.getSource(trails.sourceId)) {
    ensureGeoJsonSource(map, trails, payloads["nps-historic-trails"]?.data ?? emptyCollection());
    const trailColor = ["match", ["get", "trailGroup"], "santa-fe", "#e07a3f", "oregon", "#5aa9e6", "california", "#b48ee0", "pony-express", "#e5c34b", "cattle", "#c98b5a", trails.color] as ExpressionSpecification;
    const designated: ExpressionSpecification = ["!=", ["get", "trailGroup"], "cattle"];
    // Oregon, California and Pony Express share the same ruts across northeast Kansas; side-by-side
    // offsets keep each trail visible instead of the last-drawn line hiding the others.
    const trailOffset = ["match", ["get", "trailGroup"], "oregon", -3, "california", 3, 0] as ExpressionSpecification;
    ensureLayer(map, { id: trails.layerIds[0], type: "line", source: trails.sourceId, filter: designated, layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#1d140c", "line-width": ["interpolate", ["linear"], ["zoom"], 4, 3.2, 9, 6, 13, 9], "line-offset": trailOffset, "line-opacity": 0.55 } });
    ensureLayer(map, { id: trails.layerIds[1], type: "line", source: trails.sourceId, filter: designated, layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": trailColor, "line-width": ["interpolate", ["linear"], ["zoom"], 4, 1.6, 9, 3.2, 13, 5], "line-offset": trailOffset, "line-opacity": trails.defaultOpacity } });
    ensureLayer(map, { id: trails.layerIds[2], type: "line", source: trails.sourceId, filter: ["==", ["get", "trailGroup"], "cattle"], layout: { "line-join": "round" },
      paint: { "line-color": trailColor, "line-width": ["interpolate", ["linear"], ["zoom"], 4, 1.4, 9, 2.6, 13, 4], "line-dasharray": [2, 1.5], "line-opacity": trails.defaultOpacity } });
    ensureLayer(map, { id: trails.layerIds[3], type: "symbol", source: trails.sourceId, minzoom: 7, layout: {
      "symbol-placement": "line", "text-font": ["Noto Sans Regular"], "text-field": ["get", "name"], "text-size": 11, "symbol-spacing": 420, "text-optional": true,
    }, paint: { "text-color": "#f8e6c8", "text-halo-color": "#1d140c", "text-halo-width": 1.6, "text-opacity": 0.92 } });
  }

  for (const [id, color, line] of [["kdwp-wildlife-areas", "#7fbf6a", "#cfeec4"], ["kdwp-wiha-access", "#e5b54b", "#fde7b0"]] as const) {
    const area = OFFICIAL_CONTEXT_BY_ID[id];
    if (!visibility[id] && !map.getSource(area.sourceId)) continue;
    ensureGeoJsonSource(map, area, payloads[id]?.data ?? emptyCollection());
    ensureLayer(map, { id: area.layerIds[0], type: "fill", source: area.sourceId, paint: { "fill-color": color, "fill-opacity": area.defaultOpacity } }, firstRegistryLayer(map));
    ensureLayer(map, { id: area.layerIds[1], type: "line", source: area.sourceId, paint: { "line-color": line, "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.4, 10, 1.2, 14, 2], "line-opacity": 0.85 } });
  }
  // Thousands of hunting tracts are specks at statewide scale. Below zoom 8 numbered circles count the
  // tracts and their recorded acres from one point per tract; from zoom 8 only the tracts are drawn.
  const access = OFFICIAL_CONTEXT_BY_ID["kdwp-wiha-access"];
  if (map.getSource(access.sourceId)) {
    ensureGeoJsonSource(map, { ...access, sourceId: ACCESS_OVERVIEW_SOURCE_ID }, accessOverviewPoints(payloads["kdwp-wiha-access"]?.data ?? emptyCollection()),
      { cluster: true, clusterMaxZoom: ACCESS_OVERVIEW_MAX_ZOOM - 1, clusterRadius: ACCESS_OVERVIEW_CLUSTER_RADIUS, clusterProperties: ACCESS_OVERVIEW_CLUSTER_PROPERTIES });
    ensureLayer(map, { id: access.layerIds[2], type: "circle", source: ACCESS_OVERVIEW_SOURCE_ID, maxzoom: ACCESS_OVERVIEW_MAX_ZOOM, filter: ["has", "point_count"], paint: {
      "circle-color": access.color, "circle-radius": ["step", ["get", "point_count"], 12, 25, 15, 100, 19, 300, 24],
      "circle-stroke-color": "#5a4210", "circle-stroke-width": 1.4, "circle-opacity": access.defaultOpacity,
    } });
    ensureLayer(map, { id: access.layerIds[3], type: "symbol", source: ACCESS_OVERVIEW_SOURCE_ID, maxzoom: ACCESS_OVERVIEW_MAX_ZOOM, filter: ["has", "point_count"], layout: {
      "text-font": ["Noto Sans Regular"], "text-field": ["get", "point_count_abbreviated"], "text-size": ["step", ["get", "point_count"], 11.5, 100, 12.5],
      "text-allow-overlap": true, "text-ignore-placement": true,
    }, paint: { "text-color": "#2a1d0a", "text-halo-color": "rgba(255,255,255,0.5)", "text-halo-width": 1 } });
  }

  const raspberryShake = OFFICIAL_CONTEXT_BY_ID["raspberry-shake-stations"];
  ensureGeoJsonSource(map, raspberryShake, payloads["raspberry-shake-stations"]?.data ?? emptyCollection());
  ensureLayer(map, { id: raspberryShake.layerIds[0], type: "circle", source: raspberryShake.sourceId, paint: {
    "circle-color": raspberryShake.color, "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 9, 10, 20], "circle-blur": 0.8, "circle-opacity": 0.24,
  } });
  ensureLayer(map, { id: raspberryShake.layerIds[1], type: "circle", source: raspberryShake.sourceId, paint: {
    "circle-color": raspberryShake.color, "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3.8, 10, 7.2, 14, 9], "circle-opacity": 0.94, "circle-stroke-color": "#271d3f", "circle-stroke-width": 1.4,
  } });
  ensureLayer(map, { id: raspberryShake.layerIds[2], type: "symbol", source: raspberryShake.sourceId, minzoom: 8.5, layout: {
    "text-font": ["Noto Sans Regular"], "text-field": ["coalesce", ["get", "name"], ["get", "station"]], "text-size": 10.5, "text-offset": [0, 1.25], "text-anchor": "top", "text-optional": true,
  }, paint: { "text-color": "#eadfff", "text-halo-color": "#100d1d", "text-halo-width": 1.5, "text-opacity": 0.86 } });

  const alerts = OFFICIAL_CONTEXT_BY_ID["nws-alerts"];
  ensureGeoJsonSource(map, alerts, payloads["nws-alerts"]?.data ?? emptyCollection());
  // The same ordinal severity palette as the reviewed snapshots and the dock's key (map-keys.ts).
  ensureLayer(map, { id: alerts.layerIds[0], type: "fill", source: alerts.sourceId, paint: { "fill-color": nwsSeverityColor(), "fill-opacity": 0.34 } });
  ensureLayer(map, { id: alerts.layerIds[1], type: "line", source: alerts.sourceId, paint: { "line-color": nwsSeverityColor(), "line-width": 2.4, "line-opacity": 0.94 } });

  const declarations = OFFICIAL_CONTEXT_BY_ID["fema-disaster-declarations"];
  ensureGeoJsonSource(map, declarations, payloads["fema-disaster-declarations"]?.data ?? emptyCollection());
  ensureLayer(map, { id: declarations.layerIds[0], type: "fill", source: declarations.sourceId, paint: { "fill-color": declarations.color, "fill-opacity": 0.28 } });
  ensureLayer(map, { id: declarations.layerIds[1], type: "line", source: declarations.sourceId, paint: { "line-color": declarations.color, "line-width": 1.7, "line-opacity": 0.72 } });

  // KDOT bridges: one clustered point source per layer. A numbered circle counts the bridges
  // under it and splits on zoom; past the cluster limit each bridge sits at its recorded point.
  for (const id of BRIDGE_FEED_IDS) {
    const bridges = OFFICIAL_CONTEXT_BY_ID[id];
    if (!visibility[id] && !map.getSource(bridges.sourceId)) continue;
    ensureGeoJsonSource(map, bridges, payloads[id]?.data ?? emptyCollection(), { cluster: true, clusterMaxZoom: BRIDGE_CLUSTER_MAX_ZOOM, clusterRadius: BRIDGE_CLUSTER_RADIUS, clusterProperties: BRIDGE_CLUSTER_PROPERTIES });
    const clustered: ExpressionSpecification = ["has", "point_count"], single: ExpressionSpecification = ["!", ["has", "point_count"]];
    ensureLayer(map, { id: bridges.layerIds[0], type: "circle", source: bridges.sourceId, filter: clustered, paint: {
      "circle-color": bridgeEraColor(["case", [">", ["get", "builtCount"], 0], ["/", ["get", "builtSum"], ["get", "builtCount"]], -1]),
      "circle-radius": ["step", ["get", "point_count"], 13, 10, 16, 50, 20, 250, 25, 1000, 31, 5000, 38],
      "circle-stroke-color": ["case", [">", ["get", "closed"], 0], BRIDGE_CLOSED_COLOR, "#0f1a20"],
      "circle-stroke-width": ["case", [">", ["get", "closed"], 0], 3, 1.5], "circle-opacity": bridges.defaultOpacity,
    } });
    ensureLayer(map, { id: bridges.layerIds[1], type: "symbol", source: bridges.sourceId, filter: clustered, layout: {
      "text-font": ["Noto Sans Regular"], "text-field": ["get", "point_count_abbreviated"], "text-size": ["step", ["get", "point_count"], 11.5, 50, 12.5, 1000, 14],
      "text-allow-overlap": true, "text-ignore-placement": true,
    }, paint: { "text-color": "#0b1418", "text-halo-color": "rgba(255,255,255,0.55)", "text-halo-width": 1.1 } });
    ensureLayer(map, { id: bridges.layerIds[2], type: "circle", source: bridges.sourceId, filter: single, paint: {
      "circle-color": bridgeEraColor(["coalesce", ["get", "built"], -1]),
      // Longer bridges draw larger: about 20 ft at the small end, a quarter mile and more at the large end.
      "circle-radius": ["interpolate", ["linear"], ["zoom"],
        4, ["interpolate", ["linear"], ["sqrt", ["coalesce", ["get", "lengthFt"], 20]], 4.5, 3, 40, 6.5],
        11, ["interpolate", ["linear"], ["sqrt", ["coalesce", ["get", "lengthFt"], 20]], 4.5, 4.5, 40, 10],
        16, ["interpolate", ["linear"], ["sqrt", ["coalesce", ["get", "lengthFt"], 20]], 4.5, 7, 40, 16]],
      "circle-stroke-color": ["match", ["get", "statusClass"], "closed", BRIDGE_CLOSED_COLOR, "posted", BRIDGE_POSTED_COLOR, "#0f1a20"],
      "circle-stroke-width": ["match", ["get", "statusClass"], "closed", 3, "posted", 2.2, 1], "circle-opacity": bridges.defaultOpacity,
    } });
    ensureLayer(map, { id: bridges.layerIds[3], type: "symbol", source: bridges.sourceId, filter: single, minzoom: 12.5, layout: {
      "text-font": ["Noto Sans Regular"], "text-field": ["case", ["has", "built"], ["concat", ["get", "name"], "\n", ["to-string", ["get", "built"]]], ["get", "name"]],
      "text-size": 10.5, "text-offset": [0, 1.2], "text-anchor": "top", "text-optional": true, "text-max-width": 9,
    }, paint: { "text-color": "#f3f7f8", "text-halo-color": "#0f1a20", "text-halo-width": 1.5, "text-opacity": 0.92 } });
  }

  // Wind turbines: every turbine is its own dot, never a count, so wind farms keep their real shape.
  if (visibility[WIND_TURBINE_ID] || map.getSource(WIND_TURBINE_SOURCE.sourceId)) {
    const chosen = turbineYear.get(map) ?? null;
    ensureGeoJsonSource(map, WIND_TURBINE_SOURCE, payloads[WIND_TURBINE_ID]?.data ?? emptyCollection());
    ensureLayer(map, { id: TURBINE_LAYERS.undated, type: "circle", source: WIND_TURBINE_SOURCE.sourceId, filter: turbineUndatedFilter(chosen), paint: {
      "circle-color": "rgba(0,0,0,0)", "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 1.4, 7, 2.6, 11, 5, 15, 9],
      "circle-stroke-color": TURBINE_UNDATED_COLOR, "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0.7, 11, 1.8],
    } });
    ensureLayer(map, { id: TURBINE_LAYERS.dated, type: "circle", source: WIND_TURBINE_SOURCE.sourceId, filter: turbineDatedFilter(chosen), paint: {
      "circle-color": turbineColor(), "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 1.4, 7, 2.6, 11, 5, 15, 9],
      "circle-stroke-color": "#0f1a20", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0.3, 11, 1.2], "circle-opacity": WIND_TURBINE_SOURCE.defaultOpacity,
    } });
  }

  for (const raster of [...KANSAS_REFERENCE_SOURCES, ...AQUIFER_RASTER_SOURCES, ...KANSAS_DISCOVERY_SOURCES, OFFICIAL_CONTEXT_BY_ID["usgs-3dhp-hydrography"], OFFICIAL_CONTEXT_BY_ID["usgs-wbd-watersheds"], OFFICIAL_CONTEXT_BY_ID["noaa-nwm-analysis"], OFFICIAL_CONTEXT_BY_ID["noaa-nwm-short-range"], OFFICIAL_CONTEXT_BY_ID["nasa-firms-active-fire"], OFFICIAL_CONTEXT_BY_ID["usgs-3dep-hillshade"], OFFICIAL_CONTEXT_BY_ID["usgs-3dep-slope"], OFFICIAL_CONTEXT_BY_ID["nasa-lightning-climatology"], OFFICIAL_CONTEXT_BY_ID["blm-plss-townships"], OFFICIAL_CONTEXT_BY_ID["blm-plss-sections"], OFFICIAL_CONTEXT_BY_ID["blm-plss-intersected"]]) {
    // Bridges are drawn above as clustered points, not provider images.
    if (raster.kind === "OPERATIONAL_GEOJSON") continue;
    // Disabled services should not download tiles during startup or style swaps.
    if (!visibility[raster.id] && !map.getSource(raster.sourceId)) continue;
    const terrainDisplay = raster.id === "usgs-3dep-hillshade" || raster.id === "usgs-3dep-slope";
    if (!map.getSource(raster.sourceId)) map.addSource(raster.sourceId, {
      type: "raster", tiles: [hiDpiExportUrl(raster.mapUrl!, typeof map.getPixelRatio === "function" ? map.getPixelRatio() : 1)], tileSize: raster.tileSize ?? 256, attribution: raster.attribution,
      ...(raster.id === "nasa-lightning-climatology" ? {} : { bounds: [...([...KANSAS_REFERENCE_SOURCES, ...AQUIFER_RASTER_SOURCES].some(source => source.id === raster.id) || raster.id.startsWith("blm-") ? KANSAS_REFERENCE_BOUNDS : [-104.8, 34.8, -92, 42.2])] as [number, number, number, number] }),
      // BLM source-layer minScale: township 1:4m, section 1:500k, intersected 1:200k.
      minzoom: raster.minDisplayZoom ?? (raster.id === "nasa-lightning-climatology" ? 0 : terrainDisplay ? TERRAIN_DISPLAY_MIN_ZOOM : 3),
      maxzoom: raster.maxNativeZoom ?? (raster.id === "nasa-lightning-climatology" ? 6 : terrainDisplay ? TERRAIN_DISPLAY_MAX_ZOOM : 16),
    });
    ensureLayer(map, {
      id: raster.layerIds[0], type: "raster", source: raster.sourceId,
      ...(raster.minDisplayZoom !== undefined ? { minzoom: raster.minDisplayZoom } : terrainDisplay ? { minzoom: TERRAIN_DISPLAY_MIN_ZOOM } : {}),
      paint: { "raster-opacity": raster.defaultOpacity, "raster-fade-duration": terrainDisplay ? 0 : 120 },
    }, firstRegistryLayer(map));
  }

  for (const source of GROUNDWATER_SNAPSHOT_SOURCES) {
    if (!visibility[source.id] && !map.getSource(source.sourceId)) continue;
    if (!map.getSource(source.sourceId)) map.addSource(source.sourceId, { type: "geojson", data: source.mapUrl!, attribution: source.attribution });
    if (source.id === "kgs-monitoring-wells") {
      ensureLayer(map, { id: source.layerIds[0], type: "circle", source: source.sourceId, paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 1, 5, 1.25, 7, 1.8, 10, 5], "circle-color": source.color,
        "circle-stroke-color": "#092b31", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0, 5, 0, 8, 0.5, 10, 1], "circle-opacity": monitoringWellOpacity(source.defaultOpacity),
      } });
    } else {
      ensureLayer(map, { id: source.layerIds[0], type: "fill", source: source.sourceId, filter: ["==", ["get", "hasValue"], true], paint: {
        "fill-color": ["get", "color"], "fill-opacity": source.defaultOpacity,
      } }, firstRegistryLayer(map));
    }
  }

  const globeView = map.getProjection?.()?.type === "globe";
  for (const source of OFFICIAL_CONTEXT_SOURCES) {
    // Fire display sync owns both visibility and paint, including its checked
    // image fallback. Generic styling must not re-enable an unavailable symbol.
    if (source.id === "nasa-gibs-fire-points" || source.id === "nifc-fire-reports") continue;
    for (const layerId of source.layerIds) {
      if (!map.getLayer(layerId)) continue;
      // Regional rasters use a Mercator tile grid. Hiding them in globe mode
      // prevents stretched imagery and false-looking color fields at global scale.
      const globeSafeVisibility = (source.kind === "OPERATIONAL_WMS" || source.kind === "HISTORICAL_RASTER") && globeView ? false : visibility[source.id];
      setVisibleIfChanged(map, layerId, globeSafeVisibility);
      const safeOpacity = Math.max(0, Math.min(1, opacity[source.id] ?? source.defaultOpacity)) * (source.id === "noaa-hms-smoke" ? smokeFade.get(map) ?? 1 : 1);
      const layer = map.getLayer(layerId);
      if (layer?.type === "circle") {
        if (source.id === "usgs-streamflow" && layerId.endsWith("-points")) {
          const expression: ExpressionSpecification = ["case", ["==", ["get", "missing"], true], 0, ["==", ["get", "selected"], true], safeOpacity, gaugeConditions, safeOpacity * 0.82, safeOpacity * 0.16];
          if (JSON.stringify(map.getPaintProperty(layerId, "circle-opacity")) !== JSON.stringify(expression)) map.setPaintProperty(layerId, "circle-opacity", expression);
        } else if (source.id === "usgs-streamflow") setPaintIfChanged(map, layerId, "circle-opacity", 0);
        else if (source.id === "kgs-monitoring-wells") {
          const expression = monitoringWellOpacity(safeOpacity);
          if (JSON.stringify(map.getPaintProperty(layerId, "circle-opacity")) !== JSON.stringify(expression)) map.setPaintProperty(layerId, "circle-opacity", expression);
        }
        // The hunting-access layer's default opacity suits a tract fill; its numbered overview circles need to read more strongly at the same setting.
        else setPaintIfChanged(map, layerId, "circle-opacity", layerId.endsWith("-glow") || layerId.endsWith("-halo") ? safeOpacity * 0.3 : layerId === ACCESS_OVERVIEW_LAYER_ID ? overviewOpacity(safeOpacity) : safeOpacity);
      }
      if (layer?.type === "circle" && source.id === "kgs-monitoring-wells") {
        const expression = monitoringWellOpacity(safeOpacity);
        if (JSON.stringify(map.getPaintProperty(layerId, "circle-stroke-opacity")) !== JSON.stringify(expression)) map.setPaintProperty(layerId, "circle-stroke-opacity", expression);
      } else if (layer?.type === "circle") setPaintIfChanged(map, layerId, "circle-stroke-opacity", safeOpacity);
      if (layer?.type === "fill") requestFillOpacity(map, layerId, source.id === "census-counties" ? safeOpacity * 0.18 : safeOpacity);
      if (layer?.type === "line") setPaintIfChanged(map, layerId, "line-opacity", layerId.endsWith("-glow") ? safeOpacity * 0.3 : source.id === "census-counties" ? safeOpacity * 0.58 : safeOpacity);
      if (layer?.type === "raster") requestRasterOpacity(map, layerId, source.id === "noaa-lightning-density" && layerId.endsWith("-glow") ? 0 : safeOpacity);
      if (layer?.type === "symbol") setPaintIfChanged(map, layerId, "text-opacity", layerId === `${ACCESS_OVERVIEW_LAYER_ID}-count` ? overviewOpacity(safeOpacity) : safeOpacity);
    }
  }
  // County population prisms, for maps that ask for them: they stand in for the
  // county outline, which would otherwise draw across the columns.
  const prisms = Boolean(visibility["census-counties"]) && populationPrismsOn(map) && !globeView;
  if (prisms) ensureLayer(map, populationPrismLayer(county.sourceId));
  if (map.getLayer(POPULATION_PRISM_LAYER_ID)) {
    // The prisms follow the county opacity slider: as drawn at its default
    // setting, fading below it and leaving the map at zero.
    const countyOpacity = Math.max(0, Math.min(1, opacity["census-counties"] ?? county.defaultOpacity));
    setVisibleIfChanged(map, POPULATION_PRISM_LAYER_ID, prisms && countyOpacity > 0);
    setPaintIfChanged(map, POPULATION_PRISM_LAYER_ID, "fill-extrusion-opacity", Math.min(1, PRISM_OPACITY * countyOpacity / county.defaultOpacity));
  }
  if (prisms && map.getLayer(county.layerIds[1])) setVisibleIfChanged(map, county.layerIds[1], false);
  // A reviewed snapshot from the site database, for maps that show one.
  drawReviewedSnapshot(map);
  const radar = OFFICIAL_CONTEXT_BY_ID["nws-radar"];
  const radarBuffer = radarBufferIds();
  const radarVisible = visibility["nws-radar"] && !globeView;
  const activeRadarSource = radarActiveBuffer.get(map) === true ? radarBuffer.source : radar.sourceId;
  for (const ids of [{ source: radar.sourceId, layer: radar.layerIds[0] }, radarBuffer]) {
    if (!map.getLayer(ids.layer)) continue;
    // Only an active scan or an explicitly pending frame may load tiles.
    // A parked zero-opacity raster otherwise downloads on every pan and zoom.
    setVisibleIfChanged(map, ids.layer, radarVisible && (ids.source === activeRadarSource || ids.source === radarStagedSource.get(map)));
    setPaintIfChanged(map, ids.layer, "raster-opacity", radarVisible && ids.source === activeRadarSource ? Math.max(0, Math.min(1, opacity["nws-radar"])) : 0);
  }
  balanceMapFills(map);
  balanceMapRasters(map);
  composeMapLayers(map);
};

/** Select one provider catalog raster. No service-default or undated tile is used. */
export const setNoaaSatelliteFrame = (map: MapLibreMap, frame: NoaaSatelliteFrame, visible: boolean, opacity: number): void => {
  const satellite = OFFICIAL_CONTEXT_BY_ID["noaa-goes-geocolor"];
  const tileUrl = noaaSatelliteTileUrl(frame, typeof map.getPixelRatio === "function" ? map.getPixelRatio() : 1);
  let source = map.getSource(satellite.sourceId) as RasterTileSource | undefined;
  if (!source) {
    map.addSource(satellite.sourceId, { type: "raster", tiles: [tileUrl], tileSize: 256, attribution: satellite.attribution,
      bounds: [-104.8, 34.8, -92, 42.2], minzoom: 3, maxzoom: 11 });
    source = map.getSource(satellite.sourceId) as RasterTileSource | undefined;
  } else if (typeof source.setTiles === "function" && source.serialize().tiles?.[0] !== tileUrl) source.setTiles([tileUrl]);
  const beforeId = map.getLayer(OFFICIAL_CONTEXT_BY_ID["census-counties"].layerIds[0])
    ? OFFICIAL_CONTEXT_BY_ID["census-counties"].layerIds[0] : firstRegistryLayer(map);
  ensureLayer(map, { id: satellite.layerIds[0], type: "raster", source: satellite.sourceId,
    paint: { "raster-opacity": Math.max(0, Math.min(1, opacity)), "raster-fade-duration": 0 } }, beforeId);
  setVisibleIfChanged(map, satellite.layerIds[0], visible && map.getProjection?.()?.type !== "globe");
  requestRasterOpacity(map, satellite.layerIds[0], opacity);
  balanceMapRasters(map);
  composeMapLayers(map);
};

export const clearNoaaSatelliteFrame = (map: MapLibreMap): void => {
  const satellite = OFFICIAL_CONTEXT_BY_ID["noaa-goes-geocolor"];
  if (map.getLayer(satellite.layerIds[0])) map.removeLayer(satellite.layerIds[0]);
  if (map.getSource(satellite.sourceId)) map.removeSource(satellite.sourceId);
};

/** Checks the renderer source without mutating or reloading it. */
export const noaaRadarObservationTimeIsApplied = (map: MapLibreMap, observedAt: string): boolean => {
  const radar = OFFICIAL_CONTEXT_BY_ID["nws-radar"];
  return [radar.sourceId, `${radar.sourceId}-buffer`].some((sourceId) => {
    const source = map.getSource(sourceId) as RasterTileSource | undefined;
    return Boolean(source && source.serialize().tiles?.[0] === noaaRadarTileUrl(observedAt));
  });
};

const radarActiveBuffer = new WeakMap<MapLibreMap, boolean>();
const radarStagedSource = new WeakMap<MapLibreMap, string>();
const radarBufferIds = () => {
  const radar = OFFICIAL_CONTEXT_BY_ID["nws-radar"];
  return { source: `${radar.sourceId}-buffer`, layer: `${radar.layerIds[0]}-buffer` };
};

/** Resolve a MapLibre source, including the radar's staging buffer, to its official context. */
export const officialContextForMapSource = (sourceId: string | undefined): OfficialContextSource | undefined => {
  if (!sourceId) return undefined;
  return OFFICIAL_CONTEXT_BY_SOURCE_ID[sourceId]
    ?? (sourceId === radarBufferIds().source ? OFFICIAL_CONTEXT_BY_ID["nws-radar"] : undefined);
};

/** Keep the inactive raster loading at zero opacity; only a settled exact frame is shown. */
export const stageNoaaRadarObservationTime = (map: MapLibreMap, observedAt: string): string => {
  const radar = OFFICIAL_CONTEXT_BY_ID["nws-radar"];
  const buffered = radarActiveBuffer.get(map) === true;
  const ids = buffered ? { source: radar.sourceId, layer: radar.layerIds[0] } : radarBufferIds();
  const tileUrl = noaaRadarTileUrl(observedAt);
  radarStagedSource.set(map, ids.source);
  const source = map.getSource(ids.source) as RasterTileSource | undefined;
  if (!source) map.addSource(ids.source, { type: "raster", tiles: [tileUrl], tileSize: 256, attribution: radar.attribution, minzoom: 3, maxzoom: 12 });
  else if (source.serialize().tiles?.[0] !== tileUrl) source.setTiles([tileUrl]);
  ensureLayer(map, { id: ids.layer, type: "raster", source: ids.source, paint: { "raster-opacity": 0, "raster-fade-duration": 0, "raster-resampling": "nearest" } }, firstRegistryLayer(map));
  setVisibleIfChanged(map, ids.layer, true);
  setPaintIfChanged(map, ids.layer, "raster-opacity", 0);
  return ids.source;
};

export const commitNoaaRadarObservationTime = (map: MapLibreMap, sourceId: string, visible: boolean, opacity: number): void => {
  const radar = OFFICIAL_CONTEXT_BY_ID["nws-radar"];
  const buffer = radarBufferIds();
  if (sourceId !== radar.sourceId && sourceId !== buffer.source) throw new Error("Unknown NOAA radar frame source.");
  radarActiveBuffer.set(map, sourceId === buffer.source);
  radarStagedSource.delete(map);
  for (const ids of [{ source: radar.sourceId, layer: radar.layerIds[0] }, buffer]) {
    if (!map.getLayer(ids.layer)) continue;
    setVisibleIfChanged(map, ids.layer, visible && ids.source === sourceId);
    setPaintIfChanged(map, ids.layer, "raster-opacity", visible && ids.source === sourceId ? Math.max(0, Math.min(1, opacity)) : 0);
  }
};

export const discardNoaaRadarStagedFrame = (map: MapLibreMap, sourceId: string): void => {
  const radar = OFFICIAL_CONTEXT_BY_ID["nws-radar"];
  const buffer = radarBufferIds();
  const layer = sourceId === buffer.source ? buffer.layer : sourceId === radar.sourceId ? radar.layerIds[0] : null;
  if (radarStagedSource.get(map) === sourceId) radarStagedSource.delete(map);
  if (layer && map.getLayer(layer)) {
    setPaintIfChanged(map, layer, "raster-opacity", 0);
    setVisibleIfChanged(map, layer, false);
  }
};

/** Switches the fixed NOAA raster source to one advertised observation time.
 * Invalid timestamps are rejected, and the tile URL never omits TIME. */
export const setNoaaRadarObservationTime = (map: MapLibreMap, observedAt: string): "changed" | "unchanged" | null => {
  const radar = OFFICIAL_CONTEXT_BY_ID["nws-radar"];
  const tileUrl = noaaRadarTileUrl(observedAt);
  let source = map.getSource(radar.sourceId) as RasterTileSource | undefined;
  let changed = false;
  if (!source) {
    map.addSource(radar.sourceId, { type: "raster", tiles: [tileUrl], tileSize: 256, attribution: radar.attribution, minzoom: 3, maxzoom: 12 });
    source = map.getSource(radar.sourceId) as RasterTileSource | undefined;
    changed = true;
  } else if (typeof source.setTiles === "function" && source.serialize().tiles?.[0] !== tileUrl) {
    source.setTiles([tileUrl]);
    changed = true;
  }
  ensureLayer(map, { id: radar.layerIds[0], type: "raster", source: radar.sourceId, paint: { "raster-opacity": radar.defaultOpacity, "raster-fade-duration": 0, "raster-resampling": "nearest" } }, firstRegistryLayer(map));
  radarActiveBuffer.set(map, false);
  radarStagedSource.delete(map);
  const buffer = radarBufferIds();
  if (map.getLayer(buffer.layer)) {
    setPaintIfChanged(map, buffer.layer, "raster-opacity", 0);
    setVisibleIfChanged(map, buffer.layer, false);
  }
  requestRasterOpacity(map, radar.layerIds[0], radar.defaultOpacity);
  balanceMapRasters(map);
  composeMapLayers(map);
  if (!source) return null;
  return changed ? "changed" : "unchanged";
};

/** Both paints use the same verified NOAA pixels. The glow cannot create a
 * strike location where the transparent provider image has no coverage. */
export const setNoaaLightningObservationTime = (map: MapLibreMap, observedAt: string, opacity: number, visible: boolean): void => {
  const lightning = OFFICIAL_CONTEXT_BY_ID["noaa-lightning-density"];
  const tileUrl = lightningTilePath(observedAt);
  let source = map.getSource(lightning.sourceId) as RasterTileSource | undefined;
  if (!source) {
    map.addSource(lightning.sourceId, { type: "raster", tiles: [tileUrl], tileSize: 256, maxzoom: 10, attribution: lightning.attribution });
    source = map.getSource(lightning.sourceId) as RasterTileSource | undefined;
  } else if (source.serialize().tiles?.[0] !== tileUrl) {
    source.setTiles([tileUrl]);
  }
  ensureLayer(map, { id: lightning.layerIds[0], type: "raster", source: lightning.sourceId, paint: { "raster-opacity": opacity, "raster-fade-duration": 420, "raster-saturation": 0.2, "raster-contrast": 0.12 } }, firstRegistryLayer(map));
  ensureLayer(map, { id: lightning.layerIds[1], type: "raster", source: lightning.sourceId, paint: { "raster-opacity": 0, "raster-fade-duration": 0, "raster-saturation": 0.45, "raster-contrast": 0.3, "raster-brightness-max": 1 } }, firstRegistryLayer(map));
  for (const id of lightning.layerIds) setVisibleIfChanged(map, id, visible && map.getProjection?.()?.type !== "globe");
  requestRasterOpacity(map, lightning.layerIds[0], opacity);
  requestRasterOpacity(map, lightning.layerIds[1], 0);
  balanceMapRasters(map);
  composeMapLayers(map);
};

export const setNoaaLightningGlow = (map: MapLibreMap, amount: number): void => {
  const id = OFFICIAL_CONTEXT_BY_ID["noaa-lightning-density"].layerIds[1];
  if (!map.getLayer(id)) return;
  requestRasterOpacity(map, id, Math.max(0, Math.min(0.28, amount)));
  balanceMapRasters(map);
};

