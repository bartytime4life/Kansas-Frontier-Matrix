import { createViteMapLibreAdapter } from "../../src/maplibre-vite-adapter";
import { webglDetails } from "./webgl";
import "./style.css";

const policyViolations: { directive: string; blockedURI: string }[] = [];
window.addEventListener("securitypolicyviolation", (event) => {
  policyViolations.push({ directive: event.effectiveDirective, blockedURI: event.blockedURI });
});

// A real GeoJSON source makes successful startup depend on the emitted worker.
// It is synthetic, inline and independent of providers, PMTiles or admission.
const runtime = createViteMapLibreAdapter({
  containerId: "kfm-map-root",
  interactive: false,
  initializationDeadlineMs: 5_000,
  style: {
    version: 8,
    sources: {
      fixture: {
        type: "geojson",
        data: { type: "FeatureCollection", features: [
          { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [0, 0] } },
        ] },
      },
    },
    layers: [
      { id: "background", type: "background", paint: { "background-color": "#dce5ee" } },
      { id: "point", type: "circle", source: "fixture", paint: { "circle-radius": 10, "circle-color": "#1268a1" } },
    ],
  },
});

const states: string[] = [];
runtime.subscribeSnapshot((snapshot) => states.push(snapshot.state));
const webgl = webglDetails();
const settled = (async () => {
  let errorCode: string | null = null;
  try {
    await runtime.initialize({ longitude: 0, latitude: 0, zoom: 2, bearing: 0, pitch: 0 });
  } catch (error) {
    errorCode = error instanceof Error && "code" in error ? String(error.code) : "UNEXPECTED_ERROR";
  }
  const snapshot = runtime.getSnapshot();
  const canvasesBeforeDispose = document.querySelectorAll(".maplibregl-canvas").length;
  document.getElementById("outcome")!.textContent = `${snapshot.state} · ${errorCode ?? "worker and renderer ready"}`;
  return { snapshot, errorCode, states, webgl, canvasesBeforeDispose };
})();

// Test-only access to the renderer-neutral contract. No raw MapLibre instance.
Object.assign(window, {
  kfmStartupProbe: {
    settled,
    policyViolations,
    dispose() {
      runtime.dispose();
      return { snapshot: runtime.getSnapshot(), canvases: document.querySelectorAll(".maplibregl-canvas").length };
    },
  },
});
