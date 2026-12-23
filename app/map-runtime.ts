import type { Feature, FeatureCollection, Geometry, Position } from "geojson";
import type {
  FilterSpecification,
  GeoJSONSource,
  LayerSpecification,
  Map as MapLibreMap,
  StyleSpecification,
  SourceSpecification,
} from "./maplibre-seam";
import { externalContextSource } from "./external-context-sources";
import { LAYER_REGISTRY, type EvidenceState } from "./explorer-data";
import { balanceMapFills, composeMapLayers, requestFillOpacity } from "./map-layer-composition";
import { ACTIVE_TERRAIN_SOURCE, type TerrainSourceRecord } from "./terrain-sources";
import type { TemporalSweepQuery } from "./temporal-sweep";
import { buildDaylightGeometry, solarPositionAt } from "./daylight-layer";
import { createDaylightShaderLayer, DAYLIGHT_SHADE_STOPS, type DaylightShaderLayer } from "./daylight-shader-layer";
import { ORIENTATION_SOURCE_ID, orientationLayers, orientationSource } from "./kansas-orientation";
import { BASEMAP_HILLSHADE_LAYER_ID, BASEMAP_RELIEF_DEM_SOURCE_ID, CATEGORY_BASEMAPS, localReliefShade, reliefDemSource } from "./category-basemaps";
import { CATEGORY_BASEMAP_KEYS, type CategoryBasemapKey } from "./category-basemap-keys";
import { cinematicEnvironment, GLOBE_ATMOSPHERE_BLEND, SELECTION_PULSE_LAYER_ID, effectiveSceneLight, registerCurtainLight, reliefPaintFor, sceneEffectsFor } from "./scene-effects";

export type BasemapKey = "standard" | CategoryBasemapKey | "imagery" | "kansas-aerial" | "photoreal" | "midnight" | "prairie" | "streets" | "topo";
export type AtmospherePreset = "night" | "dusk" | "clear";

const openFreeMapContext = externalContextSource("openfreemap-liberty");
const kansasAerialContext = externalContextSource("kansas-ng911-2024");
const esriImageryContext = externalContextSource("esri-world-imagery");
const openStreetMapContext = externalContextSource("openstreetmap-standard");
const usgsTopoContext = externalContextSource("usgs-national-map-topo");

/**
 * A local style's layers: its ground colour, the Kansas land fill, the shaded
 * relief across the whole view, then the state line on top. The relief keeps
 * real terrain under the data; if the DEM cannot load, the outline remains.
 */
function withLocalRelief(orientation: LayerSpecification[], ground: string, relief: LayerSpecification): LayerSpecification[] {
  const land = orientation.findIndex(layer => layer.id === "orientation-kansas-land");
  return [{ id: "kfm-background", type: "background", paint: { "background-color": ground } },
    ...orientation.slice(0, land + 1), relief, ...orientation.slice(land + 1)];
}

export const BASEMAPS: Record<BasemapKey, { title: string; note: string; style: StyleSpecification | string }> = {
  standard: {
    title: "Standard vector context",
    note: "OpenFreeMap · OpenMapTiles · OpenStreetMap · display context · not evidence",
    style: openFreeMapContext.requestUrl,
  },
  ...Object.fromEntries(CATEGORY_BASEMAP_KEYS.map(key => [key, { title: CATEGORY_BASEMAPS[key].title, note: CATEGORY_BASEMAPS[key].note, style: CATEGORY_BASEMAPS[key].style() }])) as Record<CategoryBasemapKey, { title: string; note: string; style: StyleSpecification }>,
  imagery: {
    title: "Satellite imagery",
    note: "Esri World Imagery · display context · not evidence",
    style: {
      version: 8,
      name: "KFM Satellite Imagery Context",
      sources: {
        "esri-imagery": {
          type: "raster",
          // World imagery must continue under oblique views beyond Kansas.
          tiles: [esriImageryContext.requestUrl],
          tileSize: 256,
          attribution: esriImageryContext.attribution,
          minzoom: 4,
          maxzoom: 19,
        },
      },
      layers: [{
        id: "esri-imagery-raster",
        type: "raster",
        source: "esri-imagery",
        paint: {
          "raster-opacity": 0.94,
          "raster-saturation": -0.08,
          "raster-contrast": 0.06,
          "raster-fade-duration": 180,
        },
      }],
    },
  },
  "kansas-aerial": {
    title: "Kansas aerial · 2024 · 1 foot",
    note: kansasAerialContext.boundary,
    style: {
      version: 8,
      name: "Kansas NG911 2024 aerial display context",
      sources: {
        "kansas-ng911-2024": {
          type: "raster", tiles: [kansasAerialContext.requestUrl], tileSize: 512,
          bounds: [-102.071, 36.93, -94.556, 40.077],
          attribution: kansasAerialContext.attribution, minzoom: 4, maxzoom: 18,
        },
      },
      layers: [{ id: "kansas-ng911-2024-raster", type: "raster", source: "kansas-ng911-2024",
        paint: { "raster-opacity": 1, "raster-resampling": "nearest", "raster-fade-duration": 0 } }],
    },
  },
  // Photo-real 3D: the 1-foot 2024 Kansas aerial over world imagery (which
  // carries oblique views past the state line), with OpenStreetMap buildings
  // raised to the heights OpenMapTiles records. Draped on a DEM it is the
  // landscape as photographed; nothing is painted or stylised.
  photoreal: {
    title: "Photo-real 3D · Kansas aerial 2024",
    note: `${kansasAerialContext.boundary} Buildings at OpenStreetMap heights where recorded (OpenMapTiles render height), otherwise its default; display context, not evidence.`,
    style: {
      version: 8,
      name: "KFM Photo-real 3D",
      sources: {
        "esri-imagery": { type: "raster", tiles: [esriImageryContext.requestUrl], tileSize: 256, attribution: esriImageryContext.attribution, minzoom: 4, maxzoom: 19 },
        "kansas-ng911-2024": { type: "raster", tiles: [kansasAerialContext.requestUrl], tileSize: 512, bounds: [-102.071, 36.93, -94.556, 40.077], attribution: kansasAerialContext.attribution, minzoom: 4, maxzoom: 18 },
        "photoreal-openmaptiles": { type: "vector", url: `${new URL(openFreeMapContext.requestUrl).origin}/planet`, attribution: openFreeMapContext.attribution },
      },
      layers: [
        { id: "photoreal-world-imagery", type: "raster", source: "esri-imagery", paint: { "raster-fade-duration": 120 } },
        { id: "photoreal-kansas-aerial", type: "raster", source: "kansas-ng911-2024", paint: { "raster-resampling": "linear", "raster-fade-duration": 120 } },
        { id: "photoreal-buildings", type: "fill-extrusion", source: "photoreal-openmaptiles", "source-layer": "building", minzoom: 13, paint: {
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], 0],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          // Neutral built-material tones by height, lit by the scene's sun.
          "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 0], 0, "#cfc9bf", 40, "#c3beb6", 120, "#b5b3b0"],
          "fill-extrusion-opacity": 0.92,
          "fill-extrusion-vertical-gradient": true,
        } },
      ],
    },
  },
  midnight: {
    title: "Midnight navy",
    note: "High-contrast local style · Census Kansas boundary over Terrarium shaded relief; the outline works offline",
    style: {
      version: 8,
      name: "KFM Midnight",
      sources: { [ORIENTATION_SOURCE_ID]: orientationSource(), [BASEMAP_RELIEF_DEM_SOURCE_ID]: reliefDemSource() },
      layers: withLocalRelief(orientationLayers({ land: "#0e2236", outline: "#d9b45f", muted: "#5fa8c9", graticule: "#1b3550" }), "#081624",
        localReliefShade(0.7, "#01060c", "#4f7ea6", "#0a1f33")),
    },
  },
  prairie: {
    title: "Prairie dusk",
    note: "Low-glare earthen local style · Census Kansas boundary over Terrarium shaded relief; the outline works offline",
    style: {
      version: 8,
      name: "KFM Prairie Dusk",
      sources: { [ORIENTATION_SOURCE_ID]: orientationSource(), [BASEMAP_RELIEF_DEM_SOURCE_ID]: reliefDemSource() },
      layers: withLocalRelief(orientationLayers({ land: "#22312a", outline: "#c9a466", muted: "#7fb3b0", graticule: "#2b3d35" }), "#17231f",
        localReliefShade(0.7, "#050a07", "#7d9a88", "#17251e")),
    },
  },
  streets: {
    title: "OpenStreetMap context",
    note: "Attributed online context · not evidence",
    style: {
      version: 8,
      name: "KFM OpenStreetMap Context",
      sources: {
        "osm-context": {
          type: "raster",
          // This provider is global; a Kansas tile bound clips the backdrop.
          tiles: [openStreetMapContext.requestUrl],
          tileSize: 256,
          attribution: openStreetMapContext.attribution,
          minzoom: 4,
          maxzoom: 19,
        },
      },
      layers: [{
        id: "osm-context-raster",
        type: "raster",
        source: "osm-context",
        paint: {
          "raster-opacity": 0.9,
          "raster-saturation": -0.12,
          "raster-contrast": 0.04,
          "raster-fade-duration": 180,
        },
      }],
    },
  },
  topo: {
    title: "USGS topographic map",
    note: "The National Map · display context · not evidence",
    style: {
      version: 8,
      name: "KFM USGS Topographic Context",
      sources: {
        "usgs-topo-context": {
          type: "raster",
          // Keep USGS coverage beyond the Kansas focus; the provider defines its extent.
          tiles: [usgsTopoContext.requestUrl],
          tileSize: 256,
          attribution: usgsTopoContext.attribution,
          minzoom: 4,
          maxzoom: 16,
        },
      },
      layers: [{
        id: "usgs-topo-context-raster",
        type: "raster",
        source: "usgs-topo-context",
        paint: { "raster-opacity": 0.94, "raster-fade-duration": 120 },
      }],
    },
  },
};

const emptyCollection = (): FeatureCollection => ({ type: "FeatureCollection", features: [] });

export const SELECTION_POINT_FILTER: FilterSpecification = ["all",
  ["==", ["geometry-type"], "Point"],
  ["!", ["in", ["get", "displaySourceId"], ["literal", ["nasa-gibs-fire-points", "nifc-fire-reports"]]]],
];

const SYSTEM_LAYER_IDS = [
  "kfm-import-preview-fill",
  "kfm-import-preview-fault-emphasis",
  "kfm-import-preview-line",
  "kfm-import-preview-point",
  "kfm-analysis-area-fill",
  "kfm-analysis-area-line",
  "kfm-measure-fill",
  "kfm-measure-line",
  "kfm-measure-points",
  "kfm-selection-glow",
  "kfm-selection-halo",
  "kfm-selection-fill",
  "kfm-selection-line",
  "kfm-selection-point",
  SELECTION_PULSE_LAYER_ID,
];

const addSystemLayers = (map: MapLibreMap) => {
  if (!map.getSource("kfm-import-preview")) {
    map.addSource("kfm-import-preview", { type: "geojson", data: emptyCollection() });
  }
  if (!map.getLayer("kfm-import-preview-fill")) {
    map.addLayer({ id: "kfm-import-preview-fill", type: "fill", source: "kfm-import-preview", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#e58bf0", "fill-opacity": 0.16 } });
  }
  if (!map.getLayer("kfm-import-preview-line")) {
    map.addLayer({ id: "kfm-import-preview-line", type: "line", source: "kfm-import-preview", filter: ["in", ["geometry-type"], ["literal", ["LineString", "Polygon"]]], paint: { "line-color": "#f0a8f6", "line-width": 3, "line-dasharray": [1.5, 1] } });
  }
  if (!map.getLayer("kfm-import-preview-fault-emphasis")) {
    map.addLayer({ id: "kfm-import-preview-fault-emphasis", source: "kfm-import-preview", type: "line",
      filter: ["==", ["geometry-type"], "LineString"], layout: { visibility: "none", "line-join": "round" },
      paint: { "line-color": "#081320", "line-opacity": 0.94, "line-width": ["interpolate", ["linear"], ["zoom"], 3, 5, 8, 8, 14, 11] },
    }, "kfm-import-preview-line");
  }
  if (!map.getLayer("kfm-import-preview-point")) {
    map.addLayer({ id: "kfm-import-preview-point", type: "circle", source: "kfm-import-preview", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-color": "#f4dfae", "circle-radius": 6, "circle-stroke-color": "#e58bf0", "circle-stroke-width": 3 } });
  }

  if (!map.getSource("kfm-analysis-area")) {
    map.addSource("kfm-analysis-area", { type: "geojson", data: emptyCollection() });
  }
  if (!map.getLayer("kfm-analysis-area-fill")) {
    map.addLayer({ id: "kfm-analysis-area-fill", type: "fill", source: "kfm-analysis-area", paint: { "fill-color": "#69d4bb", "fill-opacity": 0.08 } });
  }
  if (!map.getLayer("kfm-analysis-area-line")) {
    map.addLayer({ id: "kfm-analysis-area-line", type: "line", source: "kfm-analysis-area", paint: { "line-color": "#9debd8", "line-width": 2.5, "line-dasharray": [2, 1.5] } });
  }

  if (!map.getSource("kfm-selection")) {
    map.addSource("kfm-selection", { type: "geojson", data: emptyCollection() });
  }
  // Soft glow beneath the selection reads as emphasis without changing its geometry.
  if (!map.getLayer("kfm-selection-glow")) {
    map.addLayer({ id: "kfm-selection-glow", type: "line", source: "kfm-selection", filter: ["in", ["geometry-type"], ["literal", ["LineString", "MultiLineString", "Polygon", "MultiPolygon"]]], layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#ffd98a", "line-width": ["interpolate", ["linear"], ["zoom"], 0, 1, 4, 5, 7, 16], "line-blur": ["interpolate", ["linear"], ["zoom"], 0, 0.5, 4, 3, 7, 10], "line-opacity": 0.5 } });
  }
  if (!map.getLayer("kfm-selection-halo")) {
    map.addLayer({ id: "kfm-selection-halo", type: "circle", source: "kfm-selection", filter: SELECTION_POINT_FILTER, paint: { "circle-color": "#ffd98a", "circle-radius": ["interpolate", ["linear"], ["zoom"], 0, 4, 4, 10, 7, 26], "circle-blur": 0.85, "circle-opacity": 0.42 } });
  }
  if (!map.getLayer("kfm-selection-fill")) {
    map.addLayer({ id: "kfm-selection-fill", type: "fill", source: "kfm-selection", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#f4dfae", "fill-opacity": 0.18, "fill-outline-color": "#fff4ce" } });
  }
  if (!map.getLayer("kfm-selection-line")) {
    map.addLayer({ id: "kfm-selection-line", type: "line", source: "kfm-selection", filter: ["==", ["geometry-type"], "LineString"], paint: { "line-color": "#fff4ce", "line-width": ["interpolate", ["linear"], ["zoom"], 0, 1, 4, 2, 7, 6], "line-opacity": 0.95 } });
  }
  if (!map.getLayer("kfm-selection-point")) {
    map.addLayer({ id: "kfm-selection-point", type: "circle", source: "kfm-selection", filter: SELECTION_POINT_FILTER, paint: { "circle-color": "#fff4ce", "circle-radius": ["interpolate", ["linear"], ["zoom"], 0, 1.5, 4, 4, 7, 11], "circle-opacity": 0.95, "circle-stroke-color": "#061416", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 0, 0.75, 4, 1.5, 7, 4] } });
  }
  // Expanding ping ring, animated briefly after a selection (see scene-effects).
  if (!map.getLayer(SELECTION_PULSE_LAYER_ID)) {
    map.addLayer({ id: SELECTION_PULSE_LAYER_ID, type: "circle", source: "kfm-selection", filter: SELECTION_POINT_FILTER, paint: { "circle-color": "rgba(0, 0, 0, 0)", "circle-radius": 12, "circle-stroke-color": "#fff4ce", "circle-stroke-width": 2.5, "circle-stroke-opacity": 0 } });
  }

  if (!map.getSource("kfm-measure")) {
    map.addSource("kfm-measure", { type: "geojson", data: emptyCollection() });
  }
  if (!map.getLayer("kfm-measure-fill")) {
    map.addLayer({ id: "kfm-measure-fill", type: "fill", source: "kfm-measure", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#73c7d2", "fill-opacity": 0.16 } });
  }
  if (!map.getLayer("kfm-measure-line")) {
    map.addLayer({ id: "kfm-measure-line", type: "line", source: "kfm-measure", filter: ["in", ["geometry-type"], ["literal", ["LineString", "Polygon"]]], paint: { "line-color": "#8ee4ef", "line-width": 3, "line-dasharray": [2, 1] } });
  }
  if (!map.getLayer("kfm-measure-points")) {
    map.addLayer({ id: "kfm-measure-points", type: "circle", source: "kfm-measure", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-color": "#f4dfae", "circle-radius": 5, "circle-stroke-color": "#07171a", "circle-stroke-width": 2 } });
  }
};

const temporalFilter = (
  year: number,
  mode: "exact" | "through",
  query?: TemporalSweepQuery,
): FilterSpecification => {
  const frame = query?.frame ?? year;
  if (query?.mode === "moving-window" && mode === "exact") {
    return ["all", [">=", ["get", "year"], query.windowStart], ["<=", ["get", "year"], frame]] as FilterSpecification;
  }
  if (query?.mode === "accumulation") {
    return ["all", [">=", ["get", "year"], query.rangeStart], ["<=", ["get", "year"], frame]] as FilterSpecification;
  }
  return mode === "exact"
    ? (["==", ["get", "year"], frame] as FilterSpecification)
    : (["<=", ["get", "year"], frame] as FilterSpecification);
};

const mergeFilters = (...filters: Array<FilterSpecification | undefined>): FilterSpecification | undefined => {
  const activeFilters = filters.filter((filter): filter is FilterSpecification => Boolean(filter));
  if (activeFilters.length > 1) return ["all", ...activeFilters] as FilterSpecification;
  return activeFilters[0];
};

export type RegistryEvidenceFilter = EvidenceState | "ALL";

export const TERRAIN_SOURCE_ID = "kfm-terrain-dem";
export const TERRAIN_HILLSHADE_SOURCE_ID = "kfm-terrain-shadow-dem";
export const TERRAIN_HILLSHADE_LAYER_ID = "kfm-terrain-hillshade";
/** The photographic basemap's imagery layer; with it loaded, no painted relief is drawn over the photograph. */
export const PHOTOREAL_IMAGERY_LAYER_ID = "photoreal-world-imagery";
/**
 * The terrain hillshade is drawn only where nothing else shades the ground:
 * not over the photograph, which carries the real light of its flight, and
 * not over a category basemap, whose own hillshade is already lit by the
 * scene's sun. Two hillshades would double every shadow.
 */
const reliefShadingVisibility = (map: MapLibreMap): "visible" | "none" =>
  map.getLayer(PHOTOREAL_IMAGERY_LAYER_ID) || map.getLayer(BASEMAP_HILLSHADE_LAYER_ID) ? "none" : "visible";
export const TERRAIN_COLOR_SOURCE_ID = "kfm-terrain-color-dem";

/** Only failures from the standard style itself may replace it: its own tile
 * sources, or an unidentified error before its style document has loaded (the
 * style JSON, sprite or glyphs are unreachable). After that, unidentified errors
 * can also come from terrain, glyphs, or other overlays. */
/** Vector basemaps on the OpenFreeMap carrier: globe-safe, and replaced by the local style if that carrier fails. */
export const VECTOR_BASEMAPS: ReadonlySet<BasemapKey> = new Set<BasemapKey>(["standard", ...CATEGORY_BASEMAP_KEYS]);
export const isBasemapKey = (value: unknown): value is BasemapKey => typeof value === "string" && Object.hasOwn(BASEMAPS, value);
export const shouldFallbackStandardBasemap = (sourceId: string | undefined, localSource: boolean, officialSource: boolean, styleDocumentLoaded = true): boolean =>
  !localSource && !officialSource && (sourceId === "openmaptiles" || sourceId === "ne2_shaded" || (!sourceId && !styleDocumentLoaded));
export const TERRAIN_COLOR_RELIEF_LAYER_ID = "kfm-terrain-color-relief";
export const DAYLIGHT_GEOJSON_SOURCE_ID = "kfm-daylight-context";
export const DAYLIGHT_FILL_LAYER_ID = "kfm-daylight-context-fill";

const daylightShaderLayers = new WeakMap<MapLibreMap, DaylightShaderLayer>();
// Maps whose GPU could not compile the overlay keep the polygon layer instead.
const daylightShaderUnavailable = new WeakSet<MapLibreMap>();
const firstOverlayLayer = (map: MapLibreMap) => map.getStyle().layers?.find((layer) =>
  layer.id.startsWith("kfm-") && layer.id !== "kfm-background"
  || layer.id.startsWith("external-"),
)?.id;

/** The GPU overlay: one solar position per call, no geometry. False means use polygons. */
const setDaylightShader = (map: MapLibreMap, instant: Date | number): boolean => {
  const existing = map.getLayer(DAYLIGHT_FILL_LAYER_ID);
  if (existing && existing.type !== "custom") return false;
  let layer = daylightShaderLayers.get(map);
  if (!existing || !layer) {
    // A style swap drops custom layers, so each new style gets a fresh instance.
    layer = createDaylightShaderLayer(DAYLIGHT_FILL_LAYER_ID);
    map.addLayer(layer, firstOverlayLayer(map));
    if (layer.failed) {
      map.removeLayer(DAYLIGHT_FILL_LAYER_ID);
      daylightShaderUnavailable.add(map);
      return false;
    }
    daylightShaderLayers.set(map, layer);
    composeMapLayers(map);
  } else if (map.getLayoutProperty(DAYLIGHT_FILL_LAYER_ID, "visibility") === "none") {
    map.setLayoutProperty(DAYLIGHT_FILL_LAYER_ID, "visibility", "visible");
  }
  const sun = solarPositionAt(instant);
  layer.setSun(sun.subsolarLongitudeDegrees, sun.declinationDegrees);
  return true;
};

/** Adds or updates the calculated solar context without involving any source
 * registry, evidence state, or provider connection counts. The GPU draws it per
 * pixel; polygons are the fallback for a GPU that cannot compile the shader. */
export const setDaylightMapLayer = (map: MapLibreMap, enabled: boolean, instant: Date | number): boolean => {
  try {
    if (!enabled) {
      if (map.getLayer(DAYLIGHT_FILL_LAYER_ID)) map.setLayoutProperty(DAYLIGHT_FILL_LAYER_ID, "visibility", "none");
      return true;
    }
    if (!daylightShaderUnavailable.has(map) && setDaylightShader(map, instant)) return true;
    const data = buildDaylightGeometry(instant);
    const source = map.getSource(DAYLIGHT_GEOJSON_SOURCE_ID) as GeoJSONSource | undefined;
    if (!source) {
      map.addSource(DAYLIGHT_GEOJSON_SOURCE_ID, {
        type: "geojson",
        data,
        buffer: 0,
        tolerance: 0,
      });
    } else {
      source.setData(data);
    }
    let createdLayer = false;
    if (!map.getLayer(DAYLIGHT_FILL_LAYER_ID)) {
      const firstDataLayer = firstOverlayLayer(map);
      map.addLayer({
        id: DAYLIGHT_FILL_LAYER_ID,
        type: "fill",
        source: DAYLIGHT_GEOJSON_SOURCE_ID,
        layout: { visibility: "visible" },
        paint: {
          "fill-color": ["interpolate", ["linear"], ["get", "shade"], ...DAYLIGHT_SHADE_STOPS.flatMap(({ shade, color }) => [shade, color])],
          "fill-opacity": ["interpolate", ["linear"], ["get", "shade"], ...DAYLIGHT_SHADE_STOPS.flatMap(({ shade, opacity }) => [shade, opacity])],
          "fill-antialias": true,
        },
      } as LayerSpecification, firstDataLayer);
      createdLayer = true;
    } else {
      map.setLayoutProperty(DAYLIGHT_FILL_LAYER_ID, "visibility", "visible");
    }
    if (createdLayer) composeMapLayers(map);
    return true;
  } catch {
    return false;
  }
};
export type TerrainPresentationState = "OFF" | "LOADING" | "READY" | "ERROR";
export const terrainSourceLoadState = (state: TerrainPresentationState, loaded: boolean, failed: boolean): TerrainPresentationState =>
  state !== "LOADING" ? state : failed ? "ERROR" : loaded ? "READY" : "LOADING";
export const terrainPresentationSourceMatches = (map: MapLibreMap, source: TerrainSourceRecord): boolean => {
  const attached = map.getStyle().sources?.[TERRAIN_SOURCE_ID];
  return attached?.type === "raster-dem" && attached.tiles?.[0] === source.tileTemplate;
};
export const LIBERTY_STRUCTURES_3D_LAYER_ID = "building-3d";
export type Structures3DState = "OFF" | "READY" | "UNAVAILABLE" | "ERROR";

/** Rebind a category basemap's color/hillshade to the selected mesh provider.
 * Replace the source and its layers together: tile zoom/bounds cannot be changed
 * by repainting a layer. Keep every original layer's order, paint and metadata. */
function alignBasemapReliefSource(map: MapLibreMap, dem: SourceSpecification): void {
  if (!map.getSource(BASEMAP_RELIEF_DEM_SOURCE_ID)) return;
  const style = map.getStyle(), current = style.sources?.[BASEMAP_RELIEF_DEM_SOURCE_ID];
  if (current?.type !== "raster-dem" || dem.type !== "raster-dem") throw new Error("Incompatible basemap elevation source");
  if (current.tiles?.[0] === dem.tiles?.[0] && current.maxzoom === dem.maxzoom && current.minzoom === dem.minzoom && current.encoding === dem.encoding) return;
  const layers = style.layers ?? [], affected = layers.filter(layer => "source" in layer && layer.source === BASEMAP_RELIEF_DEM_SOURCE_ID);
  const ids = new Set(affected.map(layer => layer.id));
  for (const layer of [...affected].reverse()) map.removeLayer(layer.id);
  map.removeSource(BASEMAP_RELIEF_DEM_SOURCE_ID);
  map.addSource(BASEMAP_RELIEF_DEM_SOURCE_ID, dem);
  for (const layer of affected) {
    const before = layers.slice(layers.indexOf(layer) + 1).find(candidate => !ids.has(candidate.id) && map.getLayer(candidate.id))?.id;
    map.addLayer(layer, before);
  }
}

/**
 * Real elevation presentation is opt-in and remains a display carrier. The
 * active terrain carrier is not a KFM release and never changes evidence,
 * feature identity, or reported numeric source values.
 */
// Attaching terrain again (a provider change, or a new display scale) resets a
// ground-clamped camera center to the height of a mesh that has no tiles yet:
// sea level. In a close, tilted view the camera then sits below the DEM,
// MapLibre finds no terrain tile in view, never reads a height, and the map
// stays empty. Keep the height the view already had until the attached DEM
// gives its own reading at the center.
type CenterElevationHold = { ownsCenter: () => boolean; release: () => void; rescale: (exaggeration: number) => void };
const carriedCenterElevation = new WeakMap<MapLibreMap, CenterElevationHold>();
/** Keep terrain-relative heights distinct from another feature's camera target. */
const centerElevationToCarry = (map: MapLibreMap): { sourceElevation: number; independentElevation: number | null } => {
  const empty = { sourceElevation: 0, independentElevation: null };
  try {
    const held = carriedCenterElevation.get(map);
    // Check ownership before setTerrain replaces the renderer's center height.
    if (held && !held.ownsCenter()) held.release();
    const elevation = map.getCenterElevation();
    if (!map.getCenterClampedToGround() && !carriedCenterElevation.has(map)) {
      return { sourceElevation: 0, independentElevation: Number.isFinite(elevation) ? elevation : null };
    }
    const terrain = map.getTerrain(), exaggeration = Number(terrain?.exaggeration ?? 1);
    if (!terrain || !(exaggeration > 0)) return empty;
    const sourceElevation = elevation / exaggeration;
    return { sourceElevation: Number.isFinite(sourceElevation) && sourceElevation > 0 ? sourceElevation : 0, independentElevation: null };
  } catch {
    return empty;
  }
};
const carryCenterElevation = (map: MapLibreMap, sourceElevation: number, exaggeration: number): void => {
  try {
    carriedCenterElevation.get(map)?.release();
    if (!(sourceElevation > 0) || !map.getCenterClampedToGround()) return;
    let held = sourceElevation * exaggeration;
    map.setCenterClampedToGround(false);
    map.setCenterElevation(held);
    const ownsCenter = () => !map.getCenterClampedToGround() && map.getCenterElevation() === held;
    const release = () => {
      map.off("render", settle);
      map.off("idle", release);
      carriedCenterElevation.delete(map);
      // Leave the camera alone if another owner has since taken the center.
      try { if (ownsCenter()) map.setCenterClampedToGround(true); }
      catch { /* The map was removed. */ }
    };
    const settle = () => {
      let reading: number | null = null;
      try { reading = map.queryTerrainElevation(map.getCenter()); } catch { /* No reading yet. */ }
      if (reading !== null && reading > 0) release();
    };
    carriedCenterElevation.set(map, {
      ownsCenter,
      release,
      // The held height follows a display scale chosen before the DEM reads.
      rescale: next => {
        try {
          if (map.getCenterClampedToGround()) { release(); return; }
          held = sourceElevation * next;
          map.setCenterElevation(held);
        } catch { release(); }
      },
    });
    map.on("render", settle);
    // A DEM with no height here (or one that failed) still returns the camera.
    map.on("idle", release);
  } catch {
    // The camera keeps MapLibre's own behavior.
  }
};

export const setTerrainPresentation = (
  map: MapLibreMap,
  enabled: boolean,
  exaggeration: number,
  source: TerrainSourceRecord = ACTIVE_TERRAIN_SOURCE,
): TerrainPresentationState => {
  if (!enabled) {
    carriedCenterElevation.get(map)?.release();
    try {
      // Destroy MapLibre's terrain mesh before removing its tile manager. A
      // hidden layer/source can retain an incomplete DEM tile across a later
      // 2D → 3D toggle, leaving a rectangular zero-height terrain hole.
      map.setTerrain(null);
      for (const layerId of [TERRAIN_HILLSHADE_LAYER_ID, TERRAIN_COLOR_RELIEF_LAYER_ID]) {
        if (map.getLayer(layerId)) map.removeLayer(layerId);
      }
      for (const sourceId of [TERRAIN_HILLSHADE_SOURCE_ID, TERRAIN_COLOR_SOURCE_ID, TERRAIN_SOURCE_ID]) {
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      }
      return "OFF";
    } catch {
      return "ERROR";
    }
  }

  const carried = centerElevationToCarry(map);
  try {
    if (map.getSource(TERRAIN_SOURCE_ID) && !terrainPresentationSourceMatches(map, source)) {
      // Provider changes must replace both DEM tile managers. Keeping the old
      // source under a stable ID makes the selector and hover provenance false.
      if (setTerrainPresentation(map, false, 1) === "ERROR") return "ERROR";
    }
    const demSource = () => ({
      type: "raster-dem" as const,
      tiles: [source.tileTemplate!],
      tileSize: source.tileSize!,
      ...(source.minZoom === undefined ? {} : { minzoom: source.minZoom }),
      maxzoom: source.maxZoom!,
      ...(source.bounds === undefined ? {} : { bounds: [...source.bounds] as [number, number, number, number] }),
      encoding: source.encoding,
      attribution: source.attribution,
    });
    // MapLibre updates tile managers in insertion order and shares a bounded
    // image queue. Register the mesh before rebinding decorative relief so its
    // tiles can load within the startup budget instead of queuing behind shade.
    if (!map.getSource(TERRAIN_SOURCE_ID)) {
      map.addSource(TERRAIN_SOURCE_ID, demSource());
    }
    alignBasemapReliefSource(map, demSource());
    if (!map.getSource(TERRAIN_HILLSHADE_SOURCE_ID)) map.addSource(TERRAIN_HILLSHADE_SOURCE_ID, demSource());
    if (!map.getLayer(TERRAIN_HILLSHADE_LAYER_ID)) {
      const overlay = map.getStyle().layers?.find(layer => layer.id !== "kfm-background" && (layer.id.startsWith("kfm-") || layer.id.startsWith("external-") || layer.type === "symbol"))?.id;
      map.addLayer({
        id: TERRAIN_HILLSHADE_LAYER_ID,
        type: "hillshade",
        source: TERRAIN_HILLSHADE_SOURCE_ID,
        layout: { visibility: reliefShadingVisibility(map) },
        paint: {
          ...reliefPaintFor(map, "general", "clear", 235),
          "hillshade-illumination-anchor": "map",
        },
      }, overlay);
    } else {
      map.setLayoutProperty(TERRAIN_HILLSHADE_LAYER_ID, "visibility", reliefShadingVisibility(map));
    }
    const safeExaggeration = Math.max(0.1, Math.min(3, Number.isFinite(exaggeration) ? exaggeration : 1));
    map.setTerrain({ source: TERRAIN_SOURCE_ID, exaggeration: safeExaggeration });
    if (carried.independentElevation !== null && !map.getCenterClampedToGround()) {
      // MapLibre also resets an unclamped camera on attachment. Restore its
      // existing target without applying terrain exaggeration to another owner.
      map.setCenterElevation(carried.independentElevation, { kfmTerrainElevationRestore: true });
    } else {
      const held = carriedCenterElevation.get(map);
      if (held) held.rescale(safeExaggeration);
      else if (carried.sourceElevation > 0) carryCenterElevation(map, carried.sourceElevation, safeExaggeration);
    }
    return "LOADING";
  } catch {
    return "ERROR";
  }
};

/** MapLibre reports an elevation after terrain exaggeration. Divide by the
 * renderer's active display scale for a source DEM reading. A missing DEM tile
 * remains unavailable; never substitute a guessed height. */
export const unexaggeratedTerrainElevation = (map: MapLibreMap, coordinate: [number, number]): number | null => {
  const terrain = map.getTerrain();
  if (!terrain) return null;
  const exaggeration = Number(terrain.exaggeration ?? 1);
  if (!Number.isFinite(exaggeration) || exaggeration <= 0) return null;
  const rendered = map.queryTerrainElevation(coordinate);
  if (rendered === null || !Number.isFinite(rendered)) return null;
  // MapLibre returns zero when a DEM tile is missing. Kansas is above sea
  // level, so zero in the Kansas focus area is not a usable terrain reading.
  // Preserve legitimate sea-level readings elsewhere.
  const [longitude, latitude] = coordinate;
  if (rendered === 0 && longitude >= -102.1 && longitude <= -94.5 && latitude >= 36.9 && latitude <= 40.1) return null;
  return rendered / exaggeration;
};

/** Adds a quantitative color ramp over the active terrain using unexaggerated
 * DEM elevations. The ramp is a visual reading aid, not analytical evidence. */
export const setTerrainHeightOverlay = (map: MapLibreMap, enabled: boolean, source: TerrainSourceRecord = ACTIVE_TERRAIN_SOURCE): boolean => {
  try {
    if (!enabled) {
      if (map.getLayer(TERRAIN_COLOR_RELIEF_LAYER_ID)) {
        map.setLayoutProperty(TERRAIN_COLOR_RELIEF_LAYER_ID, "visibility", "none");
      }
      return false;
    }
    if (!map.getSource(TERRAIN_COLOR_SOURCE_ID)) {
      map.addSource(TERRAIN_COLOR_SOURCE_ID, {
        type: "raster-dem",
        tiles: [source.tileTemplate!],
        tileSize: source.tileSize!,
        ...(source.minZoom === undefined ? {} : { minzoom: source.minZoom }),
        maxzoom: source.maxZoom!,
        ...(source.bounds === undefined ? {} : { bounds: [...source.bounds] as [number, number, number, number] }),
        encoding: source.encoding,
        attribution: source.attribution,
      });
    }
    if (!map.getLayer(TERRAIN_COLOR_RELIEF_LAYER_ID)) {
      const firstSymbolLayerId = map.getStyle().layers?.find((layer) => layer.type === "symbol")?.id;
      map.addLayer({
        id: TERRAIN_COLOR_RELIEF_LAYER_ID,
        type: "color-relief",
        source: TERRAIN_COLOR_SOURCE_ID,
        layout: { visibility: "visible" },
        paint: {
          "color-relief-opacity": 0.58,
          "color-relief-color": [
            "interpolate", ["linear"], ["elevation"],
            200, "#163d59",
            300, "#1f6f78",
            400, "#5a916a",
            500, "#a5a95d",
            650, "#d0a957",
            800, "#c87945",
            1000, "#9e5145",
            1250, "#f1e5cf",
          ],
        },
      }, firstSymbolLayerId);
    } else {
      map.setLayoutProperty(TERRAIN_COLOR_RELIEF_LAYER_ID, "visibility", "visible");
    }
    return true;
  } catch {
    return false;
  }
};

/**
 * Controls the height-backed building extrusion already carried by OpenFreeMap
 * Liberty. That style reads render_height/render_min_height directly, so the
 * Site neither duplicates the layer nor invents a client-side height.
 */
export const setStructureExtrusions = (
  map: MapLibreMap,
  enabled: boolean,
): Structures3DState => {
  try {
    const layer = map.getLayer(LIBERTY_STRUCTURES_3D_LAYER_ID);
    if (!map.getSource("openmaptiles") || layer?.type !== "fill-extrusion") return enabled ? "UNAVAILABLE" : "OFF";
    map.setLayoutProperty(LIBERTY_STRUCTURES_3D_LAYER_ID, "visibility", enabled ? "visible" : "none");
    return enabled ? "READY" : "OFF";
  } catch {
    return "ERROR";
  }
};

const evidenceFilterForRecord = (record: (typeof LAYER_REGISTRY)[number], evidenceFilter: RegistryEvidenceFilter): FilterSpecification | undefined => {
  if (evidenceFilter === "ALL") return undefined;
  if (!record.sourceOptions?.cluster) return ["==", ["get", "evidenceState"], evidenceFilter] as FilterSpecification;
  const clusteredRecordMatches = record.data.features.some((feature) => feature.properties.evidenceState === evidenceFilter);
  return clusteredRecordMatches ? undefined : ["==", ["get", "fid"], "__no_matching_feature__"] as FilterSpecification;
};

// Weak renderer keys invalidate automatically after a style replacement.
const registryFilters = new WeakMap<object, string>();
const registryZooms = new WeakMap<object, string>();
const registryOrders = new WeakMap<MapLibreMap, { layers: object[]; order: string }>();
const setRegistryFilter = (map: MapLibreMap, id: string, filter: FilterSpecification | undefined) => {
  const layer = map.getLayer(id);
  if (!layer) return;
  const key = JSON.stringify(filter ?? null);
  if (registryFilters.get(layer) === key) return;
  map.setFilter(id, filter ?? null);
  registryFilters.set(layer, key);
};

/** Update only renderer filters during time playback. Sources, paint, zoom
 * ranges, and draw order remain untouched so large registries do not churn on
 * every frame. */
export const applyTemporalRegistryFilters = (
  map: MapLibreMap,
  year: number,
  evidenceFilter: RegistryEvidenceFilter = "ALL",
  temporalQuery?: TemporalSweepQuery,
) => {
  for (const record of LAYER_REGISTRY) {
    for (const renderer of record.renderers) {
      if (!map.getLayer(renderer.id)) continue;
      const filter = mergeFilters(
        renderer.baseFilter,
        record.temporal ? temporalFilter(year, record.temporal.mode, temporalQuery) : undefined,
        evidenceFilterForRecord(record, evidenceFilter),
      );
      setRegistryFilter(map, renderer.id, filter);
    }
  }
};

export const applyRegistryState = (
  map: MapLibreMap,
  visibility: Record<string, boolean>,
  opacity: Record<string, number>,
  year: number,
  order: string[],
  evidenceFilter: RegistryEvidenceFilter = "ALL",
  temporalQuery?: TemporalSweepQuery,
) => {
  for (const record of LAYER_REGISTRY) {
    if (!map.getSource(record.sourceId)) {
      map.addSource(record.sourceId, {
        type: "geojson",
        data: record.data,
        promoteId: "fid",
        ...(record.sourceOptions ?? {}),
        attribution: record.attribution,
      });
    }

    for (const renderer of record.renderers) {
      if (!map.getLayer(renderer.id)) map.addLayer(renderer.spec as LayerSpecification);
      const layer = map.getLayer(renderer.id)!;
      const zoom = `${record.minZoom}:${record.maxZoom}`;
      if (registryZooms.get(layer) !== zoom) {
        map.setLayerZoomRange(renderer.id, record.minZoom, record.maxZoom);
        registryZooms.set(layer, zoom);
      }
      const nextVisibility = visibility[record.id] ? "visible" : "none";
      if ((map.getLayoutProperty(renderer.id, "visibility") ?? "visible") !== nextVisibility)
        map.setLayoutProperty(renderer.id, "visibility", nextVisibility);
      const filter = mergeFilters(
        renderer.baseFilter,
        record.temporal ? temporalFilter(year, record.temporal.mode, temporalQuery) : undefined,
        evidenceFilterForRecord(record, evidenceFilter),
      );
      setRegistryFilter(map, renderer.id, filter);

      for (const property of renderer.opacityProperties ?? []) {
        if (property === "fill-opacity") requestFillOpacity(map, renderer.id, opacity[record.id] ?? record.defaultOpacity);
        else {
          const value = opacity[record.id] ?? record.defaultOpacity;
          if (map.getPaintProperty(renderer.id, property) !== value) map.setPaintProperty(renderer.id, property, value);
        }
      }
    }
  }

  addSystemLayers(map);
  balanceMapFills(map);
  reorderRegistryLayers(map, order);
};

export const setElevationExaggeration = (map: MapLibreMap, scale: number) => {
  if (!map.getLayer("elevation-concept-extrusion")) return;
  const safeScale = Math.max(0, Math.min(2, Number.isFinite(scale) ? scale : 1));
  map.setPaintProperty(
    "elevation-concept-extrusion",
    "fill-extrusion-height",
    ["*", ["get", "relativeHeightM"], safeScale],
  );
};

const setPaintIfPresent = (
  map: MapLibreMap,
  layerId: string,
  property: Parameters<MapLibreMap["setPaintProperty"]>[1],
  value: Parameters<MapLibreMap["setPaintProperty"]>[2],
) => {
  if (map.getLayer(layerId) && map.getLayoutProperty(layerId, "visibility") !== "none") map.setPaintProperty(layerId, property, value);
};

/**
 * Decorative, reversible MapLibre effects. These values change presentation only:
 * feature geometry, evidence state, time, source data, and report semantics remain fixed.
 */
export const applyDynamicMapEffects = (
  map: MapLibreMap,
  elapsedMs: number,
  opacity: Record<string, number>,
  active: boolean,
) => {
  const phase = active ? elapsedMs / 1000 : 0;
  const wave = active ? (Math.sin(phase * 2.1) + 1) / 2 : 0.5;
  const slowWave = active ? (Math.sin(phase * 0.82) + 1) / 2 : 0.5;
  const travelStep = active ? Math.floor(phase * 5) % 4 : 0;
  const waterWidth = active ? 1.8 + wave * 1.05 : 2.2;
  const fireWidth = active ? 1.25 + wave * 1.15 : 1.6;
  const roadWidth = active ? 2 + wave * 0.55 : 2.2;
  const metroRadius = active ? 6.6 + wave * 1.2 : 7;
  const regionalRadius = active ? 5.1 + wave * 0.7 : 5.5;
  const localRadius = active ? 4.2 + wave * 0.5 : 4.5;

  setPaintIfPresent(map, "water-context-flow", "line-opacity", (opacity["water-context"] ?? 0.9) * (active ? 0.68 + wave * 0.3 : 1));
  setPaintIfPresent(map, "water-context-flow", "line-width", waterWidth);
  setPaintIfPresent(map, "smoke-context-fill", "fill-opacity", (opacity["smoke-context"] ?? 0.28) * (active ? 0.72 + slowWave * 0.28 : 1));
  setPaintIfPresent(map, "smoke-context-outline", "line-dasharray", travelStep % 2 === 0 ? [2, 2] : [1.5, 2.5]);
  setPaintIfPresent(map, "fire-context-fill", "fill-opacity", (opacity["fire-context"] ?? 0.24) * (active ? 0.68 + wave * 0.32 : 1));
  setPaintIfPresent(map, "fire-context-outline", "line-width", ["case", ["boolean", ["feature-state", "hover"], false], fireWidth + 2, fireWidth]);
  setPaintIfPresent(map, "hazards-context-fill", "fill-opacity", (opacity["hazards-context"] ?? 0.12) * (active ? 0.72 + slowWave * 0.28 : 1));
  setPaintIfPresent(map, "habitat-connectivity-fill", "fill-opacity", (opacity["habitat-connectivity"] ?? 0.22) * (active ? 0.84 + slowWave * 0.16 : 1));
  setPaintIfPresent(map, "transport-context-road", "line-width", ["case", ["boolean", ["feature-state", "hover"], false], roadWidth + 2, roadWidth]);
  setPaintIfPresent(map, "transport-context-rail", "line-dasharray", active ? [3 + travelStep, 2, 1, 2] : [4, 2]);
  setPaintIfPresent(map, "communities-points", "circle-radius", [
    "+",
    ["match", ["get", "settlementClass"], "METRO", metroRadius, "REGIONAL", regionalRadius, "LOCAL", localRadius, 5],
    ["case", ["boolean", ["feature-state", "hover"], false], 3, 0],
  ]);
};

const SCENE_SKIES = Object.freeze({
  night: Object.freeze({
    "sky-color": "#07171a",
    "horizon-color": "#173438",
    "fog-color": "#0d2427",
    "fog-ground-blend": 0.35,
    "horizon-fog-blend": 0.7,
    "sky-horizon-blend": 0.82,
    "atmosphere-blend": 0.68,
  }),
  dusk: Object.freeze({
    "sky-color": "#263744",
    "horizon-color": "#d49c78",
    "fog-color": "#5f6867",
    "fog-ground-blend": 0.28,
    "horizon-fog-blend": 0.62,
    "sky-horizon-blend": 0.9,
    "atmosphere-blend": 0.82,
  }),
  clear: Object.freeze({
    "sky-color": "#6d9dac",
    "horizon-color": "#d4e5df",
    "fog-color": "#afc9c3",
    "fog-ground-blend": 0.22,
    "horizon-fog-blend": 0.48,
    "sky-horizon-blend": 0.78,
    "atmosphere-blend": 0.88,
  }),
}) satisfies Record<AtmospherePreset, Parameters<MapLibreMap["setSky"]>[0]>;

export const applySceneEnvironment = (map: MapLibreMap, preset: AtmospherePreset, lightAzimuth: number) => {
  const scene = effectiveSceneLight(map, preset, lightAzimuth);
  registerCurtainLight(map, scene.preset);
  if (!sceneEffectsFor(map).cinematic) {
    map.setSky(SCENE_SKIES[scene.preset]);
    map.setLight({
      anchor: "map",
      position: [1.45, scene.azimuth, scene.source === "manual" ? (scene.preset === "night" ? 50 : 38) : 90 - scene.altitude],
      color: scene.preset === "night" ? "#b9d5d8" : scene.preset === "dusk" ? "#ffd2a2" : "#fff8df",
      intensity: scene.preset === "night" ? 0.42 : scene.preset === "dusk" ? 0.68 : 0.58,
    });
    return;
  }
  const environment = cinematicEnvironment(scene);
  map.setSky({ ...environment.sky, "atmosphere-blend": GLOBE_ATMOSPHERE_BLEND as unknown as number });
  map.setLight({
    anchor: "map",
    // MapLibre's polar angle is measured from straight overhead.
    position: [1.5, scene.azimuth, Math.max(15, Math.min(84, 90 - scene.altitude))],
    color: environment.color,
    intensity: environment.intensity,
  });
};

export type TileCoordinate = Readonly<{ z: number; x: number; y: number; label: string }>;

export const lngLatToTile = (longitude: number, latitude: number, zoom: number): TileCoordinate => {
  const z = Math.max(0, Math.min(22, Math.floor(Number.isFinite(zoom) ? zoom : 0)));
  const lng = Math.max(-180, Math.min(180, Number.isFinite(longitude) ? longitude : 0));
  const lat = Math.max(-85.051129, Math.min(85.051129, Number.isFinite(latitude) ? latitude : 0));
  const tileCount = 2 ** z;
  const x = Math.max(0, Math.min(tileCount - 1, Math.floor(((lng + 180) / 360) * tileCount)));
  const latitudeRadians = radians(lat);
  const y = Math.max(0, Math.min(tileCount - 1, Math.floor(
    ((1 - Math.log(Math.tan(latitudeRadians) + (1 / Math.cos(latitudeRadians))) / Math.PI) / 2) * tileCount,
  )));
  return Object.freeze({ z, x, y, label: `${z}/${x}/${y}` });
};

export const reorderRegistryLayers = (map: MapLibreMap, order: string[]) => {
  const layers = LAYER_REGISTRY.flatMap(record => record.renderers.map(renderer => map.getLayer(renderer.id))).filter((layer): layer is NonNullable<typeof layer> => Boolean(layer));
  const key = JSON.stringify(order);
  const prior = registryOrders.get(map);
  if (prior?.order === key && prior.layers.length === layers.length && prior.layers.every((layer, index) => layer === layers[index])) {
    composeMapLayers(map);
    return;
  }
  for (const layerId of order) {
    const record = LAYER_REGISTRY.find((candidate) => candidate.id === layerId);
    for (const renderer of record?.renderers ?? []) {
      if (map.getLayer(renderer.id)) map.moveLayer(renderer.id);
    }
  }
  for (const id of SYSTEM_LAYER_IDS) if (map.getLayer(id)) map.moveLayer(id);
  composeMapLayers(map);
  registryOrders.set(map, { layers, order: key });
};

export const updateSelectionSource = (map: MapLibreMap, selection?: Feature<Geometry> | null) => {
  const source = map.getSource("kfm-selection") as GeoJSONSource | undefined;
  source?.setData({ type: "FeatureCollection", features: selection ? [selection] : [] });
};

export const buildMeasurementData = (coordinates: [number, number][], mode: "point" | "distance" | "area" | null): FeatureCollection => {
  if (!mode || coordinates.length === 0) return emptyCollection();
  const features: Feature[] = coordinates.map((coordinate, index) => ({
    type: "Feature",
    id: `measure-${index}`,
    properties: {},
    geometry: { type: "Point", coordinates: coordinate },
  }));
  if (mode === "distance" && coordinates.length > 1) {
    features.unshift({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates } });
  }
  if (mode === "area" && coordinates.length > 2) {
    features.unshift({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[...coordinates, coordinates[0]]] } });
  }
  return { type: "FeatureCollection", features };
};

export const updateMeasurementSource = (map: MapLibreMap, data: FeatureCollection) => {
  const source = map.getSource("kfm-measure") as GeoJSONSource | undefined;
  source?.setData(data);
};

export type AnalysisAreaBounds = Readonly<{ west: number; south: number; east: number; north: number }>;

export const buildAnalysisAreaData = (bounds?: AnalysisAreaBounds | null): FeatureCollection => {
  if (!bounds) return emptyCollection();
  return {
    type: "FeatureCollection",
    features: [{
      type: "Feature",
      id: "analysis-area",
      properties: { role: "site-local-analysis-area" },
      geometry: {
        type: "Polygon",
        coordinates: [[
          [bounds.west, bounds.south],
          [bounds.east, bounds.south],
          [bounds.east, bounds.north],
          [bounds.west, bounds.north],
          [bounds.west, bounds.south],
        ]],
      },
    }],
  };
};

export const updateAnalysisAreaSource = (map: MapLibreMap, bounds?: AnalysisAreaBounds | null) => {
  const source = map.getSource("kfm-analysis-area") as GeoJSONSource | undefined;
  source?.setData(buildAnalysisAreaData(bounds));
};

export const updateImportPreviewSource = (map: MapLibreMap, data?: FeatureCollection | null) => {
  const source = map.getSource("kfm-import-preview") as GeoJSONSource | undefined;
  source?.setData(data ?? emptyCollection());
};

const radians = (degrees: number) => degrees * (Math.PI / 180);

export const distanceMiles = (coordinates: [number, number][]) => {
  let miles = 0;
  for (let index = 1; index < coordinates.length; index += 1) {
    const [lng1, lat1] = coordinates[index - 1];
    const [lng2, lat2] = coordinates[index];
    const dLat = radians(lat2 - lat1);
    const dLng = radians(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLng / 2) ** 2;
    miles += 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  return miles;
};

export const areaSquareMiles = (coordinates: [number, number][]) => {
  if (coordinates.length < 3) return 0;
  const meanLat = coordinates.reduce((sum, coordinate) => sum + coordinate[1], 0) / coordinates.length;
  const points = coordinates.map(([lng, lat]) => [radians(lng) * Math.cos(radians(meanLat)) * 3958.8, radians(lat) * 3958.8]);
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const next = points[(index + 1) % points.length];
    area += points[index][0] * next[1] - next[0] * points[index][1];
  }
  return Math.abs(area) / 2;
};

export const geometryFromRendered = (geometry: Geometry): Feature<Geometry> => ({
  type: "Feature",
  properties: {},
  geometry: JSON.parse(JSON.stringify(geometry)) as Geometry,
});

export const boundsForCoordinates = (positions: Position[]): [number, number, number, number] => {
  const lngs = positions.map((position) => position[0]);
  const lats = positions.map((position) => position[1]);
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
};
