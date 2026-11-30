import type { Map as MapLibreMap } from "maplibre-gl";

export function rendererEvent(map: MapLibreMap, name: "load" | "idle") {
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

export async function renderUpdate(map: MapLibreMap, operation: () => unknown) {
  // Subscribe before mutation: a fast update must not race past the idle listener.
  const idle = rendererEvent(map, "idle");
  try { await Promise.all([Promise.resolve().then(operation), idle.promise]); }
  finally { idle.cancel(); }
}

export function canvasPixels(map: MapLibreMap, coordinates: [number, number][]) {
  const canvas = map.getCanvas();
  const gl = canvas.getContext("webgl2");
  if (!gl || gl.isContextLost()) throw new Error("Pixel reads require a live WebGL2 context");
  if (!gl.getContextAttributes()?.preserveDrawingBuffer) throw new Error("Pixel reads require a preserved drawing buffer");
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
