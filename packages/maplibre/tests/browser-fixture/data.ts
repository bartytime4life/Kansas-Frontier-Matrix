// Direct renderer probes live inside the owning package's test fixture.
// They do not add source mutation or raw renderer access to MapRuntimePort.
import { Map as MapLibreMap, setWorkerUrl, type CircleLayerSpecification, type GeoJSONSource, type GeoJSONSourceSpecification, type MapGeoJSONFeature, type QueryRenderedFeaturesOptions } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { webglDetails } from "./webgl";
import "./style.css";

setWorkerUrl(workerUrl);
const point = (id: number, coordinates: [number, number], category: string, revision: number) => ({
  type: "Feature" as const, id, properties: { category, revision }, geometry: { type: "Point" as const, coordinates },
});
const secondary = () => point(202, [8, -6], "secondary", 0);
const datasets: Record<string, Exclude<GeoJSONSourceSpecification["data"], string>> = {
  original: { type: "FeatureCollection", features: [point(101, [-8, 6], "selected", 0), secondary()] },
  moved: { type: "FeatureCollection", features: [point(101, [8, 6], "selected", 1), secondary()] },
  replaced: { type: "FeatureCollection", features: [point(303, [-8, 6], "selected", 2), secondary()] },
  empty: { type: "FeatureCollection", features: [] },
};
const policyViolations: { directive: string; blockedURI: string }[] = [];
window.addEventListener("securitypolicyviolation", event => {
  policyViolations.push({ directive: event.effectiveDirective, blockedURI: event.blockedURI });
});
const rendererErrors: string[] = [];
const webgl = webglDetails();
// Only the color probe retains the drawing buffer for bounded pixel reads.
const paintProbe = new URLSearchParams(location.search).get("paintProbe") === "1";
const map = new MapLibreMap({
  container: "kfm-map-root", center: [0, 0], zoom: 3,
  interactive: false, attributionControl: false, maplibreLogo: false,
  renderWorldCopies: false, fadeDuration: 0,
  canvasContextAttributes: { preserveDrawingBuffer: paintProbe },
  style: {
    version: 8,
    transition: { duration: 0, delay: 0 },
    sources: { fixture: { type: "geojson", data: datasets.original } },
    layers: [
      { id: "background", type: "background", paint: { "background-color": "#dce5ee" } },
      { id: "points", type: "circle", source: "fixture", paint: { "circle-radius": 12, "circle-color": "#1268a1" } },
      { id: "highlight", type: "circle", source: "fixture", filter: ["==", ["get", "category"], "selected"],
        paint: { "circle-radius": 6, "circle-color": "#db5e23" } },
    ],
  },
});
map.on("error", event => rendererErrors.push(String(event.error?.message ?? "renderer error")));
let removed = false;
map.on("remove", () => { removed = true; });

function eventWithin(name: "load" | "idle") {
  let unsubscribe = () => {};
  let timer: ReturnType<typeof setTimeout>;
  const promise = new Promise<void>((resolve, reject) => {
    timer = setTimeout(() => {
      unsubscribe();
      reject(new Error(`Renderer ${name} did not settle within 8 seconds`));
    }, 8_000);
    const subscription = map.on(name, () => { clearTimeout(timer); unsubscribe(); resolve(); });
    unsubscribe = subscription.unsubscribe;
  });
  return { promise, cancel: () => { clearTimeout(timer); unsubscribe(); } };
}

async function rendered(operation: () => unknown) {
  // Subscribe before mutation: a fast update must not race past the idle listener.
  const idle = eventWithin("idle");
  try { await Promise.all([Promise.resolve().then(operation), idle.promise]); }
  finally { idle.cancel(); }
}

function project(features: MapGeoJSONFeature[]) {
  return features.map(feature => ({
    id: feature.id, layer: feature.layer.id, source: feature.source,
    properties: feature.properties, geometry: feature.geometry,
  }));
}
function viewport(options: QueryRenderedFeaturesOptions = { layers: ["points"] }) {
  return project(map.queryRenderedFeatures(options));
}
function sample(label: string) {
  const visible = viewport();
  document.getElementById("outcome")!.textContent = `${label} · visible feature IDs: ${visible.map(f => f.id).join(", ") || "none"}`;
  return { label, loaded: map.loaded(), visible, rendererErrors: [...rendererErrors] };
}

function pixels(coordinates: [number, number][]) {
  if (!paintProbe) throw new Error("Pixel reads require the paint-probe fixture");
  const canvas = map.getCanvas();
  const gl = canvas.getContext("webgl2");
  if (!gl || gl.isContextLost()) throw new Error("Pixel reads require a live WebGL2 context");
  const previous = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
  // Read the presented canvas without changing the renderer's draw framebuffer.
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  try {
    const samples = coordinates.map(coordinate => {
      const point = map.project(coordinate);
      const x = Math.floor(point.x * canvas.width / canvas.clientWidth);
      const y = canvas.height - 1 - Math.floor(point.y * canvas.height / canvas.clientHeight);
      if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) throw new Error("Pixel sample is outside the canvas");
      const rgba = new Uint8Array(4);
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      return { coordinate, pixel: [x, y], rgba: [...rgba] };
    });
    return { samples, contextAttributes: gl.getContextAttributes(), glError: gl.getError() };
  } finally {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previous);
  }
}

const settled = (async () => {
  const load = eventWithin("load");
  try { await load.promise; } finally { load.cancel(); }
  return { webgl, fixture: { paintProbe }, rendererLoaded: map.loaded(), canvasesBeforeDispose: document.querySelectorAll(".maplibregl-canvas").length, initial: sample("original") };
})();

Object.assign(window, {
  kfmDataProbe: {
    settled, policyViolations, pixels,
    async paint(value: NonNullable<CircleLayerSpecification["paint"]>["circle-color"]) {
      await rendered(() => {
        map.setPaintProperty("points", "circle-color", value);
        // A rejected value must still get a frame and a bounded idle observation.
        map.triggerRepaint();
      });
      return { ...sample("paint update"), paint: map.getPaintProperty("points", "circle-color") };
    },
    async replace(name: string) {
      if (!Object.hasOwn(datasets, name)) throw new Error("Unknown synthetic dataset");
      await rendered(() => (map.getSource("fixture") as GeoJSONSource).setData(structuredClone(datasets[name])));
      return sample(name);
    },
    at(coordinate: [number, number], options: QueryRenderedFeaturesOptions = {}) {
      const pixel = map.project(coordinate);
      return { pixel: [pixel.x, pixel.y], features: project(map.queryRenderedFeatures(pixel, options)) };
    },
    box(coordinate: [number, number], padding: number, options: QueryRenderedFeaturesOptions = {}) {
      const pixel = map.project(coordinate);
      return project(map.queryRenderedFeatures([[pixel.x - padding, pixel.y - padding], [pixel.x + padding, pixel.y + padding]], options));
    },
    viewport,
    async visibility(value: "visible" | "none") {
      await rendered(() => map.setLayoutProperty("highlight", "visibility", value));
      return sample(`highlight ${value}`);
    },
    async onlySecondary() {
      await rendered(() => map.setFilter("points", ["==", ["get", "category"], "secondary"]));
      return sample("secondary filter");
    },
    async camera(center: [number, number]) {
      await rendered(() => map.jumpTo({ center, zoom: 3 }));
      return sample(`camera ${center.join(", ")}`);
    },
    dispose() {
      map.remove();
      return { removed, canvases: document.querySelectorAll(".maplibregl-canvas").length, rendererErrors: [...rendererErrors] };
    },
  },
});
