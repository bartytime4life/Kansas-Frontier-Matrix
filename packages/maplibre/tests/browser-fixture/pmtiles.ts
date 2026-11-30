import { Map as MapLibreMap, addProtocol, removeProtocol, setWorkerUrl, type MapSourceDataEvent, type VectorTileSource } from "maplibre-gl";
import { Protocol } from "pmtiles";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import baseAsset from "./pmtiles-base.pmtiles?url";
import replacementAsset from "./pmtiles-replacement.pmtiles?url";
import emptyAsset from "./pmtiles-empty.pmtiles?url";
import malformedAsset from "./pmtiles-malformed.pmtiles?url";
import { canvasFrame, rendererEvent, renderUpdate } from "./renderer-observations";
import { webglDetails } from "./webgl";
import "./style.css";

setWorkerUrl(workerUrl);
const protocol = new Protocol({ metadata: true });
addProtocol("pmtiles", protocol.tile);
const urls = Object.fromEntries(Object.entries({ base: baseAsset, replacement: replacementAsset,
  empty: emptyAsset, malformed: malformedAsset, unavailable: "/pmtiles-unavailable.pmtiles" })
  .map(([name, asset]) => [name, new URL(asset, location.href).href]));
const policyViolations: { directive: string; blockedURI: string }[] = [];
window.addEventListener("securitypolicyviolation", event => {
  policyViolations.push({ directive: event.effectiveDirective, blockedURI: event.blockedURI });
});
const limits = { sourceEvents: 256, renderFrames: 512, errors: 16 };
const dropped = { sourceEvents: 0, renderFrames: 0, errors: 0 };
const rendererErrors: string[] = [];
const errorEvents: { phase: string; sourceId: string | null; message: string }[] = [];
const sourceEvents: { phase: string; event: string; kind: string; loaded: boolean;
  tile: { z: number; x: number; y: number; overscaledZ: number } | null }[] = [];
const renderFrames: { phase: string; elapsedMs: number }[] = [];
const started = performance.now();
let phase = "initial", removed = false;
const webgl = webglDetails();
const map = new MapLibreMap({
  container: "kfm-map-root", center: [0, 0], zoom: 3, interactive: false,
  attributionControl: false, maplibreLogo: false, renderWorldCopies: false, fadeDuration: 0,
  canvasContextAttributes: { preserveDrawingBuffer: true },
  style: { version: 8, projection: { type: "mercator" }, transition: { duration: 0, delay: 0 },
    sources: { archive: { type: "vector", url: `pmtiles://${urls.base}` } },
    layers: [
      { id: "background", type: "background", paint: { "background-color": "#dce5ee" } },
      { id: "markers", type: "circle", source: "archive", "source-layer": "markers", paint: {
        "circle-radius": 9, "circle-color": ["match", ["get", "revision"], "base", "#1268a1", "#d25b1e"],
      } },
    ],
  },
});
map.on("error", event => {
  if (errorEvents.length >= limits.errors) { dropped.errors++; return; }
  const message = String(event.error?.message ?? "renderer error");
  rendererErrors.push(message);
  errorEvents.push({ phase, message,
    sourceId: "sourceId" in event && typeof event.sourceId === "string" ? event.sourceId : null });
});
function recordSource(event: MapSourceDataEvent) {
  if (event.sourceId !== "archive") return;
  if (sourceEvents.length >= limits.sourceEvents) { dropped.sourceEvents++; return; }
  const tile = event.coord;
  sourceEvents.push({ phase, event: event.type, kind: event.sourceDataType, loaded: event.isSourceLoaded,
    tile: tile ? { z: tile.canonical.z, x: tile.canonical.x, y: tile.canonical.y, overscaledZ: tile.overscaledZ } : null });
}
map.on("sourcedata", recordSource);
map.on("sourcedataloading", recordSource);
map.on("render", () => {
  if (renderFrames.length < limits.renderFrames) renderFrames.push({ phase, elapsedMs: performance.now() - started });
  else dropped.renderFrames++;
});
map.on("remove", () => { removed = true; });
let initialSource: VectorTileSource;
function features(rendered: boolean) {
  const rows = rendered ? map.queryRenderedFeatures({ layers: ["markers"] })
    : map.querySourceFeatures("archive", { sourceLayer: "markers" });
  return rows.map(row => ({ id: row.id, source: "source" in row ? row.source : null,
    sourceLayer: "sourceLayer" in row ? row.sourceLayer : null,
    properties: { ...row.properties }, geometry: row.geometry })).sort((a, b) => Number(a.id) - Number(b.id));
}
function snapshot(label: string) {
  document.getElementById("outcome")!.textContent = label;
  return { label, loaded: map.loaded(), sourceLoaded: map.isSourceLoaded("archive"), tilesLoaded: map.areTilesLoaded(),
    sameSource: map.getSource("archive") === initialSource, sourceUrl: (map.getSource("archive") as VectorTileSource).url,
    visible: features(true), sourceFeatures: features(false), rendererErrors: [...rendererErrors], dropped: { ...dropped },
    camera: { center: map.getCenter().toArray(), zoom: map.getZoom() } };
}
async function change(label: string, operation: () => unknown) {
  phase = label;
  await renderUpdate(map, operation);
  return snapshot(label);
}
const setArchive = (name: string) => (map.getSource("archive") as VectorTileSource).setUrl(`pmtiles://${urls[name]}`);
const settled = (async () => {
  const load = rendererEvent(map, "load");
  try { await load.promise; } finally { load.cancel(); }
  initialSource = map.getSource("archive") as VectorTileSource;
  return { webgl, rendererLoaded: map.loaded(), canvasesBeforeDispose: document.querySelectorAll(".maplibregl-canvas").length,
    fixtures: { urls, synthetic: true, metadata: true, errorOnMissingTile: false }, initial: snapshot("initial") };
})();

Object.assign(window, { kfmPmtilesProbe: {
  settled, policyViolations, frame: () => canvasFrame(map),
  camera: () => change("camera", () => map.jumpTo({ center: [2, 1], zoom: 3.25 })),
  resetCamera: () => change("camera-reset", () => map.jumpTo({ center: [0, 0], zoom: 3 })),
  replace: (name: "base" | "replacement" | "empty") => change(name, () => setArchive(name)),
  async fail(name: "malformed" | "unavailable") {
    phase = name;
    await new Promise<void>((resolve, reject) => {
      const subscription = map.on("error", event => {
        if (!("sourceId" in event) || event.sourceId !== "archive") return;
        clearTimeout(timer); subscription.unsubscribe(); resolve();
      });
      const timer = setTimeout(() => { subscription.unsubscribe(); reject(new Error("PMTiles failure did not settle within 8 seconds")); }, 8_000);
      try { setArchive(name); }
      catch (error) { clearTimeout(timer); subscription.unsubscribe(); reject(error); }
    });
    return { ...snapshot(name), errorEvents: [...errorEvents] };
  },
  observations: () => ({ limits, dropped: { ...dropped }, sourceEvents: [...sourceEvents],
    renderFrames: [...renderFrames], errorEvents: [...errorEvents], rendererErrors: [...rendererErrors] }),
  dispose() {
    map.remove();
    removeProtocol("pmtiles");
    return { removed, canvases: document.querySelectorAll(".maplibregl-canvas").length,
      rendererErrors: [...rendererErrors], protocolCleanup: "removeProtocol called" };
  },
} });
