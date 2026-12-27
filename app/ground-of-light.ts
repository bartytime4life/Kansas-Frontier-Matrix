// Kansas drawn as light: one point for every height in the ground file, over a dim solid body that hides what is behind a
// hill. Seen from beneath, the body is open and only the points show. Each point's brightness is how it faces a low light.
import type { ArriveMap } from "./arrive-model";
import { around, countyIds, feetAt, lightAt, zOf, type Grid } from "./light-table-ground";

type Three = typeof import("three");
/** Shared by everything that moves with the land. */
export type LandUniforms = Readonly<{ lift: { value: number }; gone: { value: number }; dim: { value: number }; pixel: { value: number };
  /** The county that keeps its light while the rest dims, and how much brighter it is drawn; the color of the light; and the way to the light, east and north, for land made with `turns`. */
  own: { value: number }; bright: { value: number }; tone: { value: { x: number; y: number; z: number } }; toLight: { value: { x: number; y: number } };
  /** A wave of light crossing from the east: land west of `front` is still at `asleep` of its brightness. */
  front: { value: number }; asleep: { value: number }; crest: { value: number };
  /** How far the land stays bright before it fades into the distance. */ reach: { value: number };
  /** How strongly towns light the ground around them, for land made with `glow`. */ town: { value: number } }>;
export const landUniforms = (): LandUniforms => ({ lift: { value: 0 }, gone: { value: 0 }, dim: { value: 1 }, pixel: { value: 1 }, own: { value: 0 }, bright: { value: 1 }, tone: { value: { x: 1, y: 1, z: 1 } }, toLight: { value: { x: 0.81, y: -0.58 } }, front: { value: -1e4 }, asleep: { value: 1 }, crest: { value: 0 }, reach: { value: 620 }, town: { value: 1 } });

// Ember and wheat in the dry west, bluestem green in the east, pale gold where the light lands.
const LAND = `vec3 land(float light, float ridge, float x) { float east = clamp((x + 500.0) / 1000.0, 0.0, 1.0);
  vec3 low = mix(vec3(0.34, 0.045, 0.012), vec3(0.03, 0.13, 0.035), east), middle = mix(vec3(1.0, 0.27, 0.03), vec3(0.42, 0.52, 0.07), east), high = mix(vec3(1.0, 0.60, 0.20), vec3(1.0, 0.80, 0.34), east);
  vec3 shade = mix(mix(low, middle, smoothstep(0.12, 0.55, light)), high, smoothstep(0.5, 1.0, light));
  return shade * 0.74 * (0.10 + 0.20 * light + 1.15 * light * light * light + 0.35 * max(0.0, ridge) * light); }
`;
// The light a point catches: worked out beforehand, or, for land that follows the real sun, from which way the point faces.
const CATCH = `uniform float reach, own, bright, front, asleep, crest; uniform vec3 tone; uniform vec2 toLight; attribute vec2 face; attribute float warm; uniform float town;
vec3 homes(float light) { return GLOWS ? vec3(1.0, 0.55, 0.16) * -6.0 * log(1.0 - min(warm, 0.99)) * town * (0.35 + 0.9 * light) : vec3(0.0); }
float caught() { return TURNS ? max(0.0, 1.15 * dot(face, toLight) + 0.5 * sqrt(max(0.0, 1.0 - dot(face, face)))) : look.y * 1.5; }
vec3 lit(float x, float id) { float past = (x - front) / 26.0; return tone * (id > 0.5 && abs(id - own) < 0.5 ? bright : dim) * (mix(asleep, 1.0, smoothstep(-1.0, 1.0, past)) + crest * exp(-past * past)); }
`;
const POINTS = `attribute vec4 look; uniform float lift, gone, dim, pixel; varying vec3 shade; ${LAND}${CATCH}
void main() { vec3 p = position; float mine = gone > 0.5 && abs(look.x * 255.0 - gone) < 0.5 ? 1.0 : 0.0; p.z += lift; vec4 view = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * view; float far = -view.z, size = SPACING * pixel / far;
  gl_PointSize = clamp(size, 1.25 * pixel, 7.0 * pixel); float whole = min(1.0, size / (1.25 * pixel));
  float facing = dot(normalize(vec3(look.w * 2.0 - 1.0, 0.0, 1.0)), normalize(cameraPosition - p)), angle = clamp(abs(facing) * 1.5, 0.05, 1.0) * (facing < 0.0 ? 0.55 : 1.0);
  shade = (land(caught(), look.z * 2.0 - 1.0, p.x) + homes(caught())) * 0.72 * lit(p.x, look.x * 255.0) * (1.0 - mine) * whole * whole * angle * exp(-far * far / (reach * reach)) * smoothstep(4.0, 26.0, far); if (mine > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`;
const ROUND = "varying vec3 shade; void main() { float r = length(gl_PointCoord - 0.5) * 2.0, a = smoothstep(1.0, 0.25, r); if (a <= 0.0) discard; gl_FragColor = vec4(shade * a, 1.0); }";
const BODY = `attribute vec4 look; uniform float lift, gone, dim; varying vec3 shade; varying float mine; ${LAND}${CATCH}
void main() { vec3 p = position; mine = gone > 0.5 && abs(look.x * 255.0 - gone) < 0.5 ? 1.0 : 0.0; p.z += lift - 0.35; vec4 view = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * view; float far = length(view.xyz); shade = (land(caught(), look.z * 2.0 - 1.0, p.x) + homes(caught())) * 0.15 * lit(p.x, look.x * 255.0) * exp(-far * far / (reach * reach)) * smoothstep(3.0, 40.0, far); }`;

const pause = () => new Promise<void>(done => setTimeout(done));

export async function groundOfLight({ THREE, map, grid, perFoot, uniforms, turns = false, glow }: { /** From `townGlow`, one value for each point of the grid. */ glow?: Uint8Array; THREE: Three; map: ArriveMap; grid: Grid; perFoot: number; uniforms: LandUniforms; turns?: boolean }) {
  const { width, height, step, feet } = grid, cx = map.width / 2, cy = map.height / 2, ids = countyIds(grid, map);
  await pause();
  const level = around(grid, Math.round(10.7 / step));
  await pause();
  let count = 0; for (const id of ids) if (id) count++;
  const at = new Float32Array(count * 3), look = new Uint8Array(count * 4), face = turns ? new Int8Array(count * 2) : null, place = new Uint32Array(width * height), warm = glow ? new Uint8Array(count) : null;
  // Every fourth point first, evenly spread, so a slow device can draw a quarter of them and still show the whole state.
  let n = 0, worked = performance.now();
  for (const [firstRow, firstColumn] of [[0, 0], [1, 1], [0, 1], [1, 0]]) for (let row = firstRow; row < height; row += 2) {
    if (performance.now() - worked > 24) { await pause(); worked = performance.now(); }
    for (let column = firstColumn; column < width; column += 2) {
      const i = row * width + column; if (!ids[i]) continue;
      const left = feet[i - (column ? 1 : 0)], right = feet[i + (column < width - 1 ? 1 : 0)], slope = ((right - left) * perFoot) / (2 * step);
      at[n * 3] = column * step + grid.x - cx; at[n * 3 + 1] = cy - row * step - grid.y; at[n * 3 + 2] = zOf(feet[i], perFoot);
      look[n * 4] = ids[i]; look[n * 4 + 1] = Math.min(255, lightAt(grid, column, row, perFoot) * 170); look[n * 4 + 2] = Math.max(0, Math.min(255, 127.5 + ((feet[i] - level[i]) / 125) * 127.5)); look[n * 4 + 3] = Math.max(0, Math.min(255, 127.5 - slope * 127.5));
      if (face) { const rise = ((feet[i + (row < height - 1 ? width : 0)] - feet[i - (row ? width : 0)]) * perFoot) / (2 * step), long = Math.hypot(slope, rise, 1); face[n * 2] = (-slope / long) * 127; face[n * 2 + 1] = (rise / long) * 127; }
      if (warm) warm[n] = glow![i];
      place[i] = ++n;
    }
  }
  await pause();
  const positions = new THREE.BufferAttribute(at, 3), looks = new THREE.BufferAttribute(look, 4, true);
  const cloud = new THREE.BufferGeometry(); cloud.setAttribute("position", positions); cloud.setAttribute("look", looks); const faces = face && new THREE.BufferAttribute(face, 2, true); if (faces) cloud.setAttribute("face", faces); const warms = warm && new THREE.BufferAttribute(warm, 1, true); if (warms) cloud.setAttribute("warm", warms);
  const pointMaterial = new THREE.ShaderMaterial({ uniforms: uniforms as never, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: POINTS.replace("SPACING", (step * 546).toFixed(1)).replace("TURNS", String(turns)).replace("GLOWS", String(Boolean(glow))), fragmentShader: ROUND });
  const points = new THREE.Points(cloud, pointMaterial); points.frustumCulled = false; points.renderOrder = 1;
  const corners: number[] = [];
  for (let row = 2; row < height; row += 2) for (let column = 2; column < width; column += 2) {
    const d = place[row * width + column], c = place[row * width + column - 2], b = place[(row - 2) * width + column], a = place[(row - 2) * width + column - 2];
    if (a && b && c && d) corners.push(a - 1, c - 1, d - 1, a - 1, d - 1, b - 1);
  }
  const body = new THREE.BufferGeometry(); body.setAttribute("position", positions); body.setAttribute("look", looks); if (faces) body.setAttribute("face", faces); if (warms) body.setAttribute("warm", warms); body.setIndex(new THREE.BufferAttribute(Uint32Array.from(corners), 1));
  const bodyMaterial = new THREE.ShaderMaterial({ uniforms: uniforms as never, vertexShader: BODY.replace("TURNS", String(turns)).replace("GLOWS", String(Boolean(glow))), fragmentShader: "varying vec3 shade; varying float mine; void main() { if (mine > 0.001) discard; gl_FragColor = vec4(shade, 1.0); }" });
  const solid = new THREE.Mesh(body, bodyMaterial); solid.frustumCulled = false; solid.renderOrder = 0;
  return {
    points, solid, count, grid,
    z: (x: number, y: number) => zOf(feetAt(grid, x, y), perFoot),
    countyAt: (x: number, y: number) => map.counties[ids[Math.max(0, Math.min(height - 1, Math.round((y - grid.y) / step))) * width + Math.max(0, Math.min(width - 1, Math.round((x - grid.x) / step)))] - 1]?.fips ?? null,
    share: (part: number) => cloud.setDrawRange(0, Math.ceil(count * part)),
    dispose: () => { cloud.dispose(); body.dispose(); pointMaterial.dispose(); bodyMaterial.dispose(); },
  };
}
export type GroundOfLight = Awaited<ReturnType<typeof groundOfLight>>;

/** Soft round lights, larger when nearer. Set the clock and each one flares at the moment it was born, dark until then. */
export function lights(THREE: Three, count: number, pixel: { value: number }) {
  const shape = new THREE.BufferGeometry(), array = (name: string) => shape.attributes[name].array as Float32Array;
  for (const [name, size] of [["position", 3], ["tint", 3], ["size", 1], ["ring", 1], ["born", 1]] as const) shape.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * size), size));
  const material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { lift: { value: 0 }, dim: { value: 1 }, clock: { value: 1e9 }, reach: { value: 1000 }, pixel },
    vertexShader: "attribute vec3 tint; attribute float size, ring, born; uniform float lift, pixel, clock, reach; varying vec3 shade; varying float hollow; void main() { vec3 p = position; p.z += lift; vec4 view = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * view; float age = clock - born, spark = age < 0.0 ? 0.0 : exp(-min(age, 40.0) * 4.0), far = -view.z, s = age < 0.0 ? 0.0 : size * (1.0 + 2.6 * spark) * 620.0 * pixel / far; gl_PointSize = clamp(s, 1.6 * pixel, 150.0 * pixel); shade = tint * (1.0 + 3.0 * spark) * min(1.0, s / (1.6 * pixel)) * exp(-far * far / (reach * reach)) * smoothstep(3.0, 16.0, far); hollow = ring; }",
    fragmentShader: "uniform float dim; varying vec3 shade; varying float hollow; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float a = hollow > 0.5 ? smoothstep(0.30, 0.52, r) * smoothstep(1.0, 0.7, r) : pow(1.0 - r, 3.0) * 0.8 + smoothstep(0.22, 0.05, r) * 1.6; gl_FragColor = vec4(shade * a * dim, 1.0); }" });
  const points = new THREE.Points(shape, material); points.frustumCulled = false; points.renderOrder = 3;
  return { points, material, array, dispose: () => { shape.dispose(); material.dispose(); } };
}
export type Lights = ReturnType<typeof lights>;

/** Thin threads of light, each end with its own color. */
export function threads(THREE: Three, at: ArrayLike<number>, tint: ArrayLike<number>) {
  const shape = new THREE.BufferGeometry(); shape.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(at), 3)); shape.setAttribute("tint", new THREE.BufferAttribute(Float32Array.from(tint), 3));
  const material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { lift: { value: 0 }, dim: { value: 1 }, front: { value: -1e4 }, reach: { value: 900 } },
    vertexShader: "attribute vec3 tint; uniform float lift, front, reach; varying vec3 shade; void main() { vec3 p = position; p.z += lift; vec4 view = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * view; shade = tint * smoothstep(-20.0, 20.0, p.x - front) * exp(-view.z * view.z / (reach * reach)); }",
    fragmentShader: "uniform float dim; varying vec3 shade; void main() { gl_FragColor = vec4(shade * dim, 1.0); }" });
  const lines = new THREE.LineSegments(shape, material); lines.frustumCulled = false; lines.renderOrder = 2;
  return { lines, material, dispose: () => { shape.dispose(); material.dispose(); } };
}
