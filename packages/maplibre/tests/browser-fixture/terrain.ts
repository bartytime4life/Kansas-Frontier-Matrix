// Real renderer execution using committed synthetic tiles within the owning package.
import { Map as MapLibreMap, setWorkerUrl, type MapSourceDataEvent, type RasterDEMTileSource, type RasterDEMSourceSpecification, type StyleSpecification } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import baseAsset from "./terrain-base.png?url";
import replacementAsset from "./terrain-replacement.png?url";
import { canvasFrame, rendererEvent, renderUpdate } from "./renderer-observations";
import { observeTextures } from "./texture-observer";
import { webglDetails } from "./webgl";
import "./style.css";

setWorkerUrl(workerUrl);
const baseUrl = new URL(baseAsset, location.href).href;
const replacementUrl = new URL(replacementAsset, location.href).href;
const unavailableUrl = new URL("/terrain-unavailable.png", location.href).href;
const coordinates: [number, number][] = [[-12, 6], [-12, -6], [12, 6], [12, -6]];
const limits = { sourceEvents: 256, renderFrames: 512, terrainEvents: 32, errors: 16 };
const source = (url: string): RasterDEMSourceSpecification => ({
  type: "raster-dem", tiles: [url], minzoom: 0, maxzoom: 0, tileSize: 256, encoding: "terrarium",
});
function style(url?: string): StyleSpecification {
  return {
    version: 8, projection: { type: "mercator" }, transition: { duration: 0, delay: 0 },
    sources: {
      markers: { type: "geojson", data: { type: "FeatureCollection", features: coordinates.map((coordinate, index) => ({
        type: "Feature", id: index + 1, properties: { synthetic: true }, geometry: { type: "Point", coordinates: coordinate },
      })) } },
      ...(url ? { dem: source(url) } : {}),
    },
    layers: [
      { id: "background", type: "background", paint: { "background-color": url ? "#142536" : "#dce5ee" } },
      { id: "markers", type: "circle", source: "markers", paint: { "circle-radius": 9, "circle-color": url ? "#f1cc55" : "#1268a1" } },
    ],
    ...(url ? { terrain: { source: "dem", exaggeration: 1 } } : {}),
  };
}

const policyViolations: { directive: string; blockedURI: string }[] = [];
window.addEventListener("securitypolicyviolation", event => {
  policyViolations.push({ directive: event.effectiveDirective, blockedURI: event.blockedURI });
});
const rendererErrors: string[] = [];
const errorEvents: { sourceId: string | null; status: number | null; url: string | null; message: string; phase: string }[] = [];
const sourceEvents: { event: string; phase: string; kind: string; loaded: boolean; tile: { z: number; x: number; y: number; overscaledZ: number } | null }[] = [];
const renderFrames: { elapsedMs: number; phase: string }[] = [];
const terrainEvents: { phase: string; terrain: { source: string; exaggeration?: number } | null }[] = [];
const dropped = { sourceEvents: 0, renderFrames: 0, terrainEvents: 0, errors: 0 };
const started = performance.now();
let phase = "flat";
const webgl = webglDetails();
const map = new MapLibreMap({
  container: "kfm-map-root", center: [0, 0], zoom: 3, pitch: 40,
  interactive: false, attributionControl: false, maplibreLogo: false,
  renderWorldCopies: false, fadeDuration: 0,
  canvasContextAttributes: { preserveDrawingBuffer: true }, style: style(),
});
map.on("error", event => {
  const message = String(event.error?.message ?? "renderer error");
  if (errorEvents.length >= limits.errors) { dropped.errors++; return; }
  const error = event.error as Error & { status?: number; url?: string };
  rendererErrors.push(message);
  errorEvents.push({ sourceId: "sourceId" in event && typeof event.sourceId === "string" ? event.sourceId : null,
    status: typeof error.status === "number" ? error.status : null,
    url: typeof error.url === "string" ? error.url : null, message, phase });
});
function recordSource(event: MapSourceDataEvent) {
  if (event.sourceId !== "dem") return;
  if (sourceEvents.length >= limits.sourceEvents) { dropped.sourceEvents++; return; }
  const tile = event.coord;
  sourceEvents.push({ event: event.type, phase, kind: event.sourceDataType, loaded: event.isSourceLoaded,
    tile: tile ? { z: tile.canonical.z, x: tile.canonical.x, y: tile.canonical.y, overscaledZ: tile.overscaledZ } : null });
}
map.on("sourcedataloading", recordSource);
map.on("sourcedata", recordSource);
map.on("render", () => {
  if (renderFrames.length < limits.renderFrames) renderFrames.push({ elapsedMs: performance.now() - started, phase });
  else dropped.renderFrames++;
});
map.on("terrain", event => {
  const terrain = event.target.getTerrain();
  if (terrainEvents.length < limits.terrainEvents) terrainEvents.push({ phase, terrain: terrain ? { ...terrain } : null });
  else dropped.terrainEvents++;
});
let removed = false;
map.on("remove", () => { removed = true; });
let textures: ReturnType<typeof observeTextures>;
function snapshot(label: string) {
  document.getElementById("outcome")!.textContent = label;
  return {
    label, loaded: map.loaded(), sourcePresent: Boolean(map.getSource("dem")),
    sourceLoaded: map.getSource("dem") ? map.isSourceLoaded("dem") : null,
    tilesLoaded: map.areTilesLoaded(), terrain: map.getTerrain(),
    elevations: coordinates.map(coordinate => ({ coordinate, displayElevation: map.queryTerrainElevation(coordinate) })),
    visibleIds: map.queryRenderedFeatures({ layers: ["markers"] }).map(feature => feature.id).sort((a, b) => Number(a) - Number(b)),
    camera: { center: map.getCenter().toArray(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() },
    textures: textures.snapshot(), rendererErrors: [...rendererErrors], dropped: { ...dropped },
  };
}
async function change(label: string, operation: () => unknown) {
  phase = label;
  await renderUpdate(map, operation);
  return snapshot(label);
}
function enable() {
  map.addSource("dem", source(baseUrl));
  map.setTerrain({ source: "dem", exaggeration: 1 });
}

const settled = (async () => {
  const load = rendererEvent(map, "load");
  try { await load.promise; } finally { load.cancel(); }
  const gl = map.getCanvas().getContext("webgl2");
  if (!gl || gl.isContextLost()) throw new Error("Terrain observations require a live WebGL2 context");
  textures = observeTextures(gl);
  return { webgl, rendererLoaded: map.loaded(), canvasesBeforeDispose: document.querySelectorAll(".maplibregl-canvas").length,
    fixtures: { baseUrl, replacementUrl, unavailableUrl, encoding: "terrarium", tileSize: 256, maxzoom: 0, synthetic: true },
    initial: snapshot("flat") };
})();

Object.assign(window, {
  kfmTerrainProbe: {
    settled, policyViolations,
    frame: () => canvasFrame(map),
    enable: () => change("enabled", enable),
    exaggerate: () => change("exaggerated", () => map.setTerrain({ source: "dem", exaggeration: 2 })),
    camera: () => change("camera", () => map.jumpTo({ center: [2, 2], zoom: 3, pitch: 45, bearing: 15 })),
    replace: () => change("replaced", () => (map.getSource("dem") as RasterDEMTileSource).setTiles([replacementUrl])),
    switchStyle: () => change("style-switched", () => map.setStyle(style(replacementUrl), { diff: false })),
    async fail() {
      phase = "failed";
      // An error is a finite observation; it does not make an unavailable DEM ready.
      await new Promise<void>((resolve, reject) => {
        const subscription = map.on("error", event => {
          if (!("sourceId" in event) || event.sourceId !== "dem") return;
          clearTimeout(timer); subscription.unsubscribe(); resolve();
        });
        const timer = setTimeout(() => { subscription.unsubscribe(); reject(new Error("Synthetic DEM error was not observed within 8 seconds")); }, 8_000);
        try { (map.getSource("dem") as RasterDEMTileSource).setTiles([unavailableUrl]); }
        catch (error) { clearTimeout(timer); subscription.unsubscribe(); reject(error); }
      });
      return { ...snapshot("failed"), errorEvents: [...errorEvents] };
    },
    recover: () => change("recovered", () => (map.getSource("dem") as RasterDEMTileSource).setTiles([baseUrl])),
    disable: () => change("disabled", () => { map.setTerrain(null); map.removeSource("dem"); }),
    reenable: () => change("re-enabled", enable),
    observations: () => ({ limits, dropped: { ...dropped }, sourceEvents: [...sourceEvents], renderFrames: [...renderFrames],
      terrainEvents: [...terrainEvents], errorEvents: [...errorEvents], rendererErrors: [...rendererErrors] }),
    dispose() {
      map.remove();
      const finalTextures = textures.snapshot();
      const observationMethodsRestored = textures.stop();
      return { removed, canvases: document.querySelectorAll(".maplibregl-canvas").length, rendererErrors: [...rendererErrors],
        textures: finalTextures, observationMethodsRestored, dropped: { ...dropped } };
    },
  },
});
