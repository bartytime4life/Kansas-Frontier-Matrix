// Synthetic image-source probes stay inside the renderer-owning test package.
import { Map as MapLibreMap, setWorkerUrl, type ImageSource, type ImageSourceSpecification } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { canvasPixels, rendererEvent, renderUpdate } from "./renderer-observations";
import { observeTextures } from "./texture-observer";
import { webglDetails } from "./webgl";
import "./style.css";

setWorkerUrl(workerUrl);
type InputKind = "image-data" | "canvas" | "bitmap";
const definitions = [
  { name: "red16", size: 16, rgba: [224, 79, 95, 255] },
  { name: "green32", size: 32, rgba: [51, 204, 102, 255] },
  { name: "blue16", size: 16, rgba: [18, 104, 161, 255] },
] as const;
const coordinates: ImageSourceSpecification["coordinates"] = [[-4, 4], [4, 4], [4, -4], [-4, -4]];
const policyViolations: { directive: string; blockedURI: string }[] = [];
window.addEventListener("securitypolicyviolation", event => {
  policyViolations.push({ directive: event.effectiveDirective, blockedURI: event.blockedURI });
});
const rendererErrors: string[] = [];
const webgl = webglDetails();
const map = new MapLibreMap({
  container: "kfm-map-root", center: [0, 0], zoom: 3,
  interactive: false, attributionControl: false, maplibreLogo: false,
  renderWorldCopies: false, fadeDuration: 0,
  canvasContextAttributes: { preserveDrawingBuffer: true },
  style: { version: 8, transition: { duration: 0, delay: 0 }, sources: {},
    layers: [{ id: "background", type: "background", paint: { "background-color": "#dce5ee" } }],
  },
});
map.on("error", event => rendererErrors.push(String(event.error?.message ?? "renderer error")));
let removed = false;
map.on("remove", () => { removed = true; });
let textures: ReturnType<typeof observeTextures>;
let bitmapsCreated = 0, bitmapsClosed = 0, bitmapsStillSized = 0;

function rgbaData(definition: typeof definitions[number]) {
  const bytes = new Uint8ClampedArray(definition.size * definition.size * 4);
  for (let i = 0; i < bytes.length; i += 4) bytes.set(definition.rgba, i);
  return new ImageData(bytes, definition.size, definition.size);
}

async function imageInput(kind: InputKind, definition: typeof definitions[number]) {
  const data = rgbaData(definition);
  if (kind === "image-data") return { image: data, release: () => {} };
  if (kind === "canvas") {
    const image = document.createElement("canvas");
    image.width = data.width; image.height = data.height;
    const context = image.getContext("2d");
    if (!context) throw new Error("Synthetic image needs a 2D canvas context");
    context.putImageData(data, 0, 0);
    return { image, release: () => {} };
  }
  const image = await createImageBitmap(data, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  bitmapsCreated++;
  let released = false;
  return { image, release: () => {
    if (released) return;
    released = true;
    image.close(); bitmapsClosed++;
    if (image.width !== 0 || image.height !== 0) bitmapsStillSized++;
  } };
}

function sample(stage: string) {
  const pixels = canvasPixels(map, [[0, 0]]);
  const counts = textures.counts();
  document.getElementById("outcome")!.textContent = `${stage} · ${counts.active} observed texture handles`;
  return { stage, rgba: pixels.samples[0].rgba, glError: pixels.glError, counts,
    loaded: map.loaded(), source: Boolean(map.getSource("image")), layer: Boolean(map.getLayer("image")) };
}

const settled = (async () => {
  const load = rendererEvent(map, "load");
  try { await load.promise; } finally { load.cancel(); }
  const gl = map.getCanvas().getContext("webgl2");
  if (!gl || gl.isContextLost()) throw new Error("Texture observations require a live WebGL2 context");
  textures = observeTextures(gl);
  const fixtures = await Promise.all(definitions.map(async definition => {
    const data = rgbaData(definition);
    const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(data.data));
    return { name: definition.name, width: data.width, height: data.height,
      rgba: definition.rgba, bytes: data.data.byteLength,
      sha256: [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("") };
  }));
  return { webgl, rendererLoaded: map.loaded(), canvasesBeforeDispose: document.querySelectorAll(".maplibregl-canvas").length,
    contextAttributes: gl.getContextAttributes(), coordinates, sampleCoordinate: [0, 0], fixtures,
    initial: sample("initial background"), textures: textures.snapshot(), rendererErrors: [...rendererErrors] };
})();

Object.assign(window, {
  kfmImageProbe: {
    settled, policyViolations,
    async cycle(kind: InputKind, holdMs: number) {
      if (!["image-data", "canvas", "bitmap"].includes(kind)) throw new Error("Unknown synthetic input kind");
      if (holdMs !== 0 && holdMs !== 1_000) throw new Error("Only warm-up or one-second holds are supported");
      if (map.getSource("image") || map.getLayer("image")) throw new Error("Previous image source/layer was not removed");
      const started = performance.now();
      const before = textures.counts();
      const inputs: Awaited<ReturnType<typeof imageInput>>[] = [];
      const stages = [];
      let heldMs = 0;
      try {
        for (const definition of definitions) inputs.push(await imageInput(kind, definition));
        await renderUpdate(map, () => {
          map.addSource("image", { type: "image", coordinates });
          (map.getSource("image") as ImageSource).updateImage({ image: inputs[0].image });
          map.addLayer({ id: "image", type: "raster", source: "image", paint: { "raster-fade-duration": 0, "raster-resampling": "nearest" } });
        });
        stages.push(sample("initial red 16"));
        await renderUpdate(map, () => (map.getSource("image") as ImageSource).updateImage({ image: inputs[1].image }));
        inputs[0].release();
        stages.push(sample("resized green 32"));
        await renderUpdate(map, () => (map.getSource("image") as ImageSource).updateImage({ image: inputs[2].image }));
        inputs[1].release();
        const holdStarted = performance.now();
        const deadline = holdStarted + holdMs;
        while (performance.now() < deadline) await new Promise(resolve => setTimeout(resolve, Math.max(1, deadline - performance.now())));
        heldMs = performance.now() - holdStarted;
        stages.push(sample("restored blue 16 after hold"));
        await renderUpdate(map, () => { map.removeLayer("image"); map.removeSource("image"); });
        stages.push(sample("removed background"));
      } finally {
        // Close caller-owned bitmaps only after replacement/removal, or a failed cycle.
        for (const input of inputs) input.release();
      }
      return { kind, inputTypes: inputs.map(input => input.image.constructor.name), heldMs, durationMs: performance.now() - started, before, stages,
        textures: textures.snapshot(), rendererErrors: [...rendererErrors],
        bitmaps: { created: bitmapsCreated, closed: bitmapsClosed, stillSized: bitmapsStillSized } };
    },
    dispose() {
      map.remove();
      const finalTextures = textures.snapshot();
      const observationMethodsRestored = textures.stop();
      return { removed, canvases: document.querySelectorAll(".maplibregl-canvas").length,
        textures: finalTextures, observationMethodsRestored, rendererErrors: [...rendererErrors],
        bitmaps: { created: bitmapsCreated, closed: bitmapsClosed, stillSized: bitmapsStillSized } };
    },
  },
});
