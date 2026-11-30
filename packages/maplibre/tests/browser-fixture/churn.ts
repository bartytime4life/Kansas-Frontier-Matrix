// This fixture exercises the renderer within its package-owned test boundary.
// It does not add raw renderer or source mutation APIs to MapRuntimePort.
import { Map as MapLibreMap, setWorkerUrl, type GeoJSONSource, type MapSourceDataEvent } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { webglDetails } from "./webgl";
import { rendererEvent, renderUpdate } from "./renderer-observations";
import "./style.css";

setWorkerUrl(workerUrl);
const sourceId = "churn-grid";
const layerId = "grid-points";
const limits = { frames: 96, sourceEvents: 256 };
const grid = Array.from({ length: 17 }, (_, row) =>
  Array.from({ length: 21 }, (_, column) => ({
    index: row * 21 + column + 1,
    coordinate: [-60 + column * 6, -40 + row * 5] as [number, number],
  }))).flat();
function dataset(generation: number) {
  return {
    type: "FeatureCollection" as const,
    features: grid.map(point => ({
      type: "Feature" as const,
      id: generation * 10_000 + point.index,
      properties: { generation, index: point.index },
      geometry: { type: "Point" as const, coordinates: point.coordinate },
    })),
  };
}

const policyViolations: { directive: string; blockedURI: string }[] = [];
window.addEventListener("securitypolicyviolation", event => {
  policyViolations.push({ directive: event.effectiveDirective, blockedURI: event.blockedURI });
});
const rendererErrors: string[] = [];
const webgl = webglDetails();
const map = new MapLibreMap({
  container: "kfm-map-root", center: [0, 0], zoom: 4,
  interactive: false, attributionControl: false, maplibreLogo: false,
  renderWorldCopies: false, fadeDuration: 0,
  style: {
    version: 8, projection: { type: "mercator" }, transition: { duration: 0, delay: 0 },
    sources: { [sourceId]: { type: "geojson", data: dataset(0), maxzoom: 6 } },
    layers: [
      { id: "background", type: "background", paint: { "background-color": "#dce5ee" } },
      { id: layerId, type: "circle", source: sourceId,
        paint: { "circle-radius": 5, "circle-color": "#1268a1" } },
    ],
  },
});
map.on("error", event => rendererErrors.push(String(event.error?.message ?? "renderer error")));
let removed = false;
map.on("remove", () => { removed = true; });

function query() {
  const canvas = map.getCanvas();
  const center = [canvas.clientWidth / 2, canvas.clientHeight / 2] as [number, number];
  const features = map.queryRenderedFeatures([
    [center[0] - 190, center[1] - 130], [center[0] + 190, center[1] + 130],
  ], { layers: [layerId] });
  const selected = map.queryRenderedFeatures(center, { layers: [layerId] });
  const project = (items: typeof features) => items.map(f => [f.id, f.properties.generation, f.properties.index]);
  return { features: project(features), selected: project(selected), moving: map.isMoving(), loaded: map.loaded() };
}
function snapshot() {
  const canvas = map.getCanvas();
  return {
    ...query(), center: map.getCenter().toArray(), zoom: map.getZoom(),
    canvas: { width: canvas.clientWidth, height: canvas.clientHeight },
    queryHalfSize: [190, 130], sourceLoaded: map.isSourceLoaded(sourceId), tilesLoaded: map.areTilesLoaded(),
    rendererErrors: [...rendererErrors],
  };
}
type SourceObservation = {
  event: string; kind: string; loaded: boolean;
  tile: { z: number; x: number; y: number; overscaledZ: number; wrap: number } | null;
};
type Phase = {
  generation: number; target: { center: [number, number]; zoom: number };
  before: ReturnType<typeof snapshot>; issued?: ReturnType<typeof query>; settled?: ReturnType<typeof snapshot>;
  frames: ReturnType<typeof query>[]; sourceEvents: SourceObservation[];
  droppedFrames: number; droppedSourceEvents: number; durationMs: number;
  outcome: "RUNNING" | "PASS" | "ERROR"; error?: string;
};
let active: Phase | null = null;
let generation = 0;
map.on("render", () => {
  if (!active) return;
  if (active.frames.length < limits.frames) active.frames.push(query());
  else active.droppedFrames++;
});
function sourceEvent(event: MapSourceDataEvent) {
  if (!active || event.sourceId !== sourceId) return;
  if (active.sourceEvents.length === limits.sourceEvents) { active.droppedSourceEvents++; return; }
  const coord = event.coord;
  active.sourceEvents.push({
    event: event.type, kind: event.sourceDataType, loaded: event.isSourceLoaded,
    tile: coord ? { z: coord.canonical.z, x: coord.canonical.x, y: coord.canonical.y, overscaledZ: coord.overscaledZ, wrap: coord.wrap } : null,
  });
}
map.on("sourcedataloading", sourceEvent);
map.on("sourcedata", sourceEvent);

const settled = (async () => {
  const load = rendererEvent(map, "load");
  try { await load.promise; } finally { load.cancel(); }
  return {
    webgl, rendererLoaded: map.loaded(), canvasesBeforeDispose: document.querySelectorAll(".maplibregl-canvas").length,
    fixture: { gridPoints: grid.length, limits, circleRadius: 5, animationMs: 180 }, initial: snapshot(),
  };
})();

Object.assign(window, {
  kfmChurnProbe: {
    settled, policyViolations,
    async cycle(center: [number, number], zoom: number) {
      if (active) throw new Error("Only one bounded churn phase may run at a time");
      if (!Array.isArray(center) || center.length !== 2 || !center.every(Number.isFinite) || ![3, 4, 5].includes(zoom)) {
        throw new Error("Invalid synthetic camera phase");
      }
      const started = performance.now();
      const phase: Phase = {
        generation: ++generation, target: { center, zoom }, before: snapshot(),
        frames: [], sourceEvents: [], droppedFrames: 0, droppedSourceEvents: 0, durationMs: 0, outcome: "RUNNING",
      };
      active = phase;
      try {
        await renderUpdate(map, () => {
          (map.getSource(sourceId) as GeoJSONSource).setData(dataset(generation));
          map.easeTo({ center, zoom, duration: 180, easing: t => t });
          phase.issued = query();
        });
        phase.settled = snapshot();
        phase.outcome = "PASS";
      } catch (error) {
        // Return the bounded observations even when the idle deadline fails.
        phase.outcome = "ERROR";
        phase.error = String(error instanceof Error ? error.message : error);
      } finally {
        active = null;
        phase.durationMs = performance.now() - started;
      }
      document.getElementById("outcome")!.textContent = `Generation ${generation} · ${phase.frames.length} frames · ${phase.outcome}`;
      return phase;
    },
    dispose() {
      active = null;
      map.remove();
      return { removed, canvases: document.querySelectorAll(".maplibregl-canvas").length, rendererErrors: [...rendererErrors] };
    },
  },
});
