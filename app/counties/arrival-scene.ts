// The 3D of a county's arrival. It draws one moment at a time: show(seconds) places everything for that moment and
// nothing runs by itself, so skipping, replaying, going back to the line-up and standing still are all the same call.
// The ground is the Light Table's: every point of it is a measured height. In the line-up each county's own ground rides
// up on a column as tall as its figure.
import type { ArriveMap } from "../arrive-model";
import { countyRise, riseView, type CountyLabel } from "../county-rise-3d";
import { groundOfLight, landUniforms } from "../ground-of-light";
import { countyIds, feetAt, ringsOf, unitsPerFoot, unpackHeights, zOf, type Grid } from "../light-table-ground";
import { kmPerUnit } from "../light-table-model";
import { BEATS, brake, clamp, columnHeights, eased, eraYear, grown, liftTime, riseStart, type CountyFact, type FactLight } from "./arrival-model";

type Vec = readonly [number, number, number];
type View = Readonly<{ at: Vec; to: Vec; wide: number }>;
export type GroundFile = Readonly<{ href: string; step: number; width: number; height: number; x?: number; y?: number }>;
/** Words that stand on the land. `x` and `y` are where they point to, on the screen. */
export type Tag = Readonly<{ id: string; kind: CountyLabel["kind"] | "county"; words: string; note?: string; x: number; y: number; shown: number }>;
export type Inset = Readonly<{ top: number; right: number; bottom: number; left: number }>;
export type Era = Readonly<{ fips: string | null; start: string; end: string; path: string }>;
export type ArrivalScene = Readonly<{
  show: (seconds: number, look?: Readonly<{ yaw: number; tilt: number }>) => void; countyAt: (x: number, y: number) => string | null;
  /** Draws fewer points and pixels, for a device that can't keep up. False when it is already at its lowest. */
  lower: () => boolean; dispose: () => void;
}>;
type Options = Readonly<{
  host: HTMLElement; map: ArriveMap; fips: string; fact: CountyFact; /** One figure for each county in the map's order, or null for a fact that isn't a ranking. */ values: readonly (number | null)[] | null; eras: readonly Era[];
  state: GroundFile; county: GroundFile; towns: readonly (readonly [x: number, y: number, people: number, name: string])[]; rivers: readonly Readonly<{ name: string; line: readonly (readonly [x: number, y: number])[] }>[];
  /** Counties to name in the line-up, with the words to put under each name. */
  named: ReadonlyMap<string, string>; /** What the page's words cover, while the counties are lined up and at the end. */ space: () => Readonly<{ line: Inset; end: Inset }>; onTags: (tags: readonly Tag[]) => void; onLost: () => void;
}>;

/** Each kind of fact has its own light: the county's color, then its low, middle and high ground when it is lifted out. */
const DUSK: Vec = [0.20, 0.46, 0.62], EMBER: Vec = [0.72, 0.30, 0.10];
export const LIGHTS: Record<FactLight, { own: Vec; others: Vec; ramp: readonly [Vec, Vec, Vec] }> = {
  people: { own: [1, 0.62, 0.26], others: DUSK, ramp: [[0.17, 0.055, 0.018], [0.62, 0.27, 0.06], [1, 0.76, 0.4]] },
  crops: { own: [1, 0.76, 0.16], others: DUSK, ramp: [[0.07, 0.1, 0.015], [0.46, 0.4, 0.05], [1, 0.84, 0.34]] },
  water: { own: [0.16, 0.66, 1], others: EMBER, ramp: [[0.012, 0.05, 0.12], [0.05, 0.3, 0.5], [0.5, 0.86, 1]] },
  sky: { own: [1, 0.42, 0.5], others: DUSK, ramp: [[0.12, 0.03, 0.09], [0.6, 0.2, 0.24], [1, 0.72, 0.62]] },
  land: { own: [1, 0.88, 0.66], others: DUSK, ramp: [[0.09, 0.07, 0.06], [0.42, 0.36, 0.28], [1, 0.93, 0.8]] },
};
const MOST = 105, glsl = (v: Vec) => `vec3(${v.map(part => part.toFixed(3)).join(", ")})`;
const RISE = `uniform vec4 rise[${MOST}]; uniform vec3 ownLight, others; uniform float own, hush, cool;`;

async function readGrid(file: GroundFile): Promise<Grid> {
  const response = await fetch(file.href); if (!response.ok) throw new Error("The ground file did not load.");
  return { x: file.x ?? 0, y: file.y ?? 0, step: file.step, width: file.width, height: file.height, feet: unpackHeights(new Uint8Array(await response.arrayBuffer()), file.width, file.height) };
}
const mixVec = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mixView = (a: View, b: View, t: number): View => ({ at: mixVec(a.at, b.at, t), to: mixVec(a.to, b.to, t), wide: a.wide + (b.wide - a.wide) * t });

export async function startArrival({ host, map, fips, fact, values, eras, state, county, towns, rivers, named, space, onTags, onLost }: Options): Promise<ArrivalScene> {
  const [THREE, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, grid, near] = await Promise.all([import("three"), import("three/addons/postprocessing/EffectComposer.js"), import("three/addons/postprocessing/RenderPass.js"), import("three/addons/postprocessing/UnrealBloomPass.js"), import("three/addons/postprocessing/OutputPass.js"), readGrid(state), readGrid(county)]);
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" }), canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true"); renderer.setClearColor(0x000000); renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(46, 1, 1, 4000); camera.up.set(0, 0, 1);
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: devicePixelRatio >= 1.5 ? 0 : 4 }), composer = new EffectComposer(renderer, target), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.55, 0.6), finish = new OutputPass();
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(finish);
  const made: { dispose: () => void }[] = [bloom, finish, composer, target], keep = <T extends { dispose: () => void }>(item: T) => { made.push(item); return item; };
  const cx = map.width / 2, cy = map.height / 2, perFoot = unitsPerFoot(kmPerUnit(map)), ownAt = map.counties.findIndex(item => item.fips === fips), colors = LIGHTS[fact.light], ground = landUniforms(), { pixel } = ground;
  const ranked = values !== null, { heights, ruler } = ranked ? columnHeights(values, ownAt, fact.end ?? "high") : { heights: map.counties.map(() => 0), ruler: 0 };

  // ---- The ground of light, taught to ride up on the columns ----
  const rise = Array.from({ length: MOST }, () => new THREE.Vector4(1, 0, 1, 0)), extra = { rise: { value: rise }, ownLight: { value: new THREE.Vector3(...colors.own) }, others: { value: new THREE.Vector3(...colors.others) }, own: { value: ownAt }, hush: { value: 1 }, cool: { value: 0 } };
  const land = keep(await groundOfLight({ THREE, map, grid, perFoot, uniforms: Object.assign(ground, extra) }));
  const teach = (material: InstanceType<typeof THREE.ShaderMaterial>, bright: string) => {
    material.vertexShader = material.vertexShader.replace("void main() {", `${RISE} void main() { int which = int(look.x * 255.0 + 0.5) - 1; vec4 r = rise[which]; float ours = abs(float(which) - own) < 0.5 ? 1.0 : 0.0;`).replace("p.z += lift", "p.z = p.z * r.x + r.y + lift").replace(/\}$/, ` ${bright} }`);
    material.needsUpdate = true;
  };
  teach(land.points.material, "float lit = look.y * 1.5; float reach = whole * whole * dim * (1.0 - mine) * exp(-far * far / 1.6e6); shade = mix(mix(shade * hush, others * (0.06 + 1.5 * lit * lit) * reach * smoothstep(4.0, 26.0, far), cool), ownLight * (0.10 + 1.5 * lit * lit) * reach, ours * r.w) * (1.0 + 2.6 * r.z * (1.0 - ours));");
  // The dark body under the points stops at each border, where the columns' sides take over.
  teach(land.solid.material, "which2 = float(which); shade = mix(mix(shade * hush, others * (0.02 + 0.10 * look.y) * dim, cool), ownLight * 0.055 * dim, ours * r.w);");
  land.solid.material.vertexShader = `varying float which2; ${land.solid.material.vertexShader}`; land.solid.material.fragmentShader = land.solid.material.fragmentShader.replace("varying vec3 shade;", "varying float which2; varying vec3 shade;").replace("if (mine > 0.001) discard;", "if (mine > 0.001) discard; if (fwidth(which2) > 0.0001 && SPLIT > 0.5) discard;").replace("SPLIT", ranked ? "1.0" : "0.0");
  scene.add(land.solid, land.points);

  // Each county's middle height, so its column is measured from its own ground and not from sea level.
  const ids = countyIds(grid, map), sum = new Float64Array(MOST), count = new Uint32Array(MOST);
  for (let i = 0; i < ids.length; i++) if (ids[i]) { sum[ids[i] - 1] += grid.feet[i]; count[ids[i] - 1]++; }
  const middles = map.counties.map((_, i) => zOf(sum[i] / count[i], perFoot));
  const groundAt = (x: number, y: number) => zOf(feetAt(grid, x, y), perFoot);

  // ---- The columns' sides and their bright rims ----
  const wall: number[] = [], wallCounty: number[] = [], wallUp: number[] = [], wallLit: number[] = [], rim: number[] = [], rimCounty: number[] = [], rimAlong: number[] = [], lamp: number[] = [], lampCounty: number[] = [];
  const people = fact.figure === "people", each = people ? fact.end === "low" ? 20 : 100 : 0;
  let seed = 7; const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  map.counties.forEach((item, i) => {
    const pieces: [number, number, number, number, number][] = []; let around = 0;
    for (const ring of ringsOf(item.path)) {
      const turning = Math.sign(ring.reduce((total, [x, y], k) => { const [nx, ny] = ring[(k + 1) % ring.length]; return total + x * ny - nx * y; }, 0));
      ring.forEach(([ax, ay], k) => {
        const [bx, by] = ring[(k + 1) % ring.length], long = Math.hypot(bx - ax, by - ay); if (long < 0.01) return;
        const parts = Math.max(1, Math.ceil(long / 2.5)), facing = (((by - ay) * -0.8 + (bx - ax) * -0.6) / long) * turning;
        for (let j = 0; j < parts; j++) {
          const [px, py, qx, qy] = [ax + ((bx - ax) * j) / parts, ay + ((by - ay) * j) / parts, ax + ((bx - ax) * (j + 1)) / parts, ay + ((by - ay) * (j + 1)) / parts], pz = groundAt(px, py), qz = groundAt(qx, qy);
          for (const [x, y, z, up] of [[px, py, pz, 0], [qx, qy, qz, 0], [qx, qy, qz, 1], [px, py, pz, 0], [qx, qy, qz, 1], [px, py, pz, 1]]) { wall.push(x - cx, cy - y, z); wallCounty.push(i); wallUp.push(up); wallLit.push(facing); }
          for (let n = 0; n < (i === ownAt ? 4 : 1); n++) { rim.push(px - cx, cy - py, pz + 0.3 + n * 0.06, qx - cx, cy - qy, qz + 0.3 + n * 0.06); rimCounty.push(i, i); rimAlong.push(around + (long * j) / parts, around + (long * (j + 1)) / parts); }
        }
        pieces.push([ax, ay, bx, by, around]); around += long;
      });
    }
    for (let n = rimAlong.length - 1; n >= 0 && rimCounty[n] === i; n--) rimAlong[n] /= around;
    // One lamp for every so many people, spread over the sides. Those above the top of the view are left out.
    if (each && values?.[i]) { const tall = heights[i]!, all = Math.max(1, Math.round(values[i]! / each)), keepTo = Math.min(1, 420 / tall);
      for (let n = 0; n < all; n++) { const high = random(), spot = random() * around; if (high > keepTo) continue; let k = pieces.length - 1; while (k && pieces[k][4] > spot) k--; const [ax, ay, bx, by, from] = pieces[k], t = (spot - from) / (Math.hypot(bx - ax, by - ay) || 1); lamp.push(ax + (bx - ax) * t - cx, cy - ay - (by - ay) * t, 0.6 + high * Math.max(0.5, tall - 1.4)); lampCounty.push(i); } }
  });
  const shape = (parts: Record<string, [readonly number[], number]>) => { const own = keep(new THREE.BufferGeometry()); for (const [name, [list, size]] of Object.entries(parts)) own.setAttribute(name, new THREE.Float32BufferAttribute(list, size)); return own; };
  const add = <T extends InstanceType<typeof THREE.Object3D>>(item: T, order: number) => { item.frustumCulled = false; item.renderOrder = order; scene.add(item); return item; };
  const shared = { ...extra, pixel, dim: ground.dim, trace: { value: 1 }, fade: { value: 1 }, rule: { value: ruler } };
  const sides = add(new THREE.Mesh(shape({ position: [wall, 3], which: [wallCounty, 1], up: [wallUp, 1], facing: [wallLit, 1] }), keep(new THREE.ShaderMaterial({ uniforms: shared, side: THREE.DoubleSide,
    vertexShader: `${RISE} attribute float which, up, facing; varying float z, tall, ours, flash; varying vec3 tone; varying float lit, far; void main() { vec4 r = rise[int(which + 0.5)]; ours = abs(which - own) < 0.5 ? 1.0 : 0.0; float top = position.z * r.x + r.y, foot = mix(top, position.z * r.x * 0.0 - 0.6, smoothstep(0.0, 0.2, (1.0 - r.x) / 0.65)); z = mix(foot, top, up); tall = top; flash = r.z; lit = facing; tone = mix(others, ownLight, ours); vec4 v = modelViewMatrix * vec4(position.xy, z, 1.0); far = -v.z; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `uniform float dim, hush, rule; varying float z, tall, ours, flash, lit, far; varying vec3 tone; void main() {
  float down = max(0.0, tall - z), side = 0.55 + 0.45 * lit;
  // Bright under the top and dark toward the ground, so the eye finds the top of every column.
  float glow = 0.50 * exp(-down / 9.0) + 0.17 * exp(-down / 60.0) + 0.035;
  glow = mix(glow, (glow + 0.02 + 0.22 * exp(-down / 26.0)) * (0.16 + 0.84 * smoothstep(8.0, 60.0, tall)), ours);
  // A line at every round number, so a column reads like a ruler.
  float wide = max(fwidth(z / rule), 1e-5), line = rule > 0.0 ? (1.0 - smoothstep(0.5, 1.5, abs(fract(z / rule - 0.5) - 0.5) / wide)) * (1.0 - smoothstep(0.1, 0.3, wide)) * step(rule * 0.5, z) : 0.0;
  vec3 color = tone * (0.35 + 0.65 * tone) * (glow * (0.35 + 0.9 * side) * mix(0.8 * hush, 1.5, ours) + line * mix(0.16, 0.85, ours)) * (1.0 + 2.0 * flash * (1.0 - ours));
  gl_FragColor = vec4(color * dim * exp(-far * far / 1.6e6) + vec3(0.0015, 0.0018, 0.003), 1.0); }` }))), 0);
  const glowing = (vertexShader: string, fragmentShader: string) => keep(new THREE.ShaderMaterial({ uniforms: shared, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader, fragmentShader }));
  const rims = add(new THREE.LineSegments(shape({ position: [rim, 3], which: [rimCounty, 1], along: [rimAlong, 1] }), glowing(
    `${RISE} attribute float which, along; varying vec3 tone; varying float where, ours; void main() { vec4 r = rise[int(which + 0.5)]; ours = abs(which - own) < 0.5 ? 1.0 : 0.0; where = along; vec3 p = position; p.z = p.z * r.x + r.y; vec4 v = modelViewMatrix * vec4(p, 1.0); v.xyz *= 0.9985; gl_Position = projectionMatrix * v; tone = mix(others * (0.05 + 0.75 * smoothstep(0.0, 14.0, r.y) + 2.4 * r.z) * hush, ownLight, ours) * exp(-v.z * v.z / 1.6e6); }`,
    `uniform float trace, dim, fade; varying vec3 tone; varying float where, ours; void main() { float behind = trace - where, on = ours > 0.5 ? step(0.0, behind) * (0.55 + 7.0 * exp(-max(behind, 0.0) * 36.0) * step(trace, 1.02)) * fade : dim; gl_FragColor = vec4(tone * on, 1.0); }`)), 4);
  const lamps = lamp.length ? add(new THREE.Points(shape({ position: [lamp, 3], which: [lampCounty, 1] }), glowing(
    `${RISE} uniform float pixel, dim; attribute float which; varying vec3 shade; void main() { vec4 r = rise[int(which + 0.5)]; float ours = abs(which - own) < 0.5 ? 1.0 : 0.0, on = smoothstep(0.0, 3.0, r.y - position.z + 0.5) * r.w; vec4 v = modelViewMatrix * vec4(position, 1.0); v.xyz *= 0.997; gl_Position = projectionMatrix * v; float far = -v.z, size = 900.0 * pixel / far; gl_PointSize = clamp(size, 1.7 * pixel, 7.0 * pixel); shade = mix(vec3(1.0, 0.62, 0.24) * 1.1 * hush, vec3(1.0, 0.80, 0.46) * 1.7, ours) * on * dim * min(1.0, size / (1.7 * pixel)) * exp(-far * far / 1.6e6); if (on <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    "varying vec3 shade; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; gl_FragColor = vec4(shade * (smoothstep(0.75, 0.2, r) + 0.25 * (1.0 - r)), 1.0); }")), 3) : null;

  // ---- For a county whose borders never moved: every version of every other county's borders, lying on the land ----
  const lines: number[] = [], born: number[] = [], died: number[] = [];
  const when = (day: string) => { const [year, month, date] = day.split("-").map(Number); return year + (month - 1) / 12 + (date - 1) / 372; };
  if (!ranked) for (const era of eras) { if (era.fips === fips) continue; const from = when(era.start), to = era.end > "2000" ? 9999 : when(era.end);
    for (const ring of ringsOf(era.path)) ring.forEach(([ax, ay], k) => { const [bx, by] = ring[(k + 1) % ring.length], parts = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 5)); for (let j = 0; j < parts; j++) {
        const ends = [j / parts, (j + 1) / parts].map(t => [ax + (bx - ax) * t, ay + (by - ay) * t]); if (ends.some(([x, y]) => x < 0 || x >= map.width || y < 0 || y >= map.height)) continue;
        for (const [x, y] of ends) { lines.push(x - cx, cy - y, groundAt(x, y) + 0.9); born.push(from); died.push(to); }
      } }); }
  const clock = { value: 0 }, eraFade = { value: 0 };
  const borders = lines.length ? add(new THREE.LineSegments(shape({ position: [lines, 3], born: [born, 1], died: [died, 1] }), keep(new THREE.ShaderMaterial({ uniforms: { clock, eraFade }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: "attribute float born, died; uniform float clock; varying float force; void main() { float age = clock - born; force = age < 0.0 || clock >= died ? 0.0 : 0.42 + 4.2 * exp(-age * 0.5); vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v; force *= exp(-v.z * v.z / 1.6e6); }",
    fragmentShader: "uniform float eraFade; varying float force; void main() { if (force <= 0.0) discard; gl_FragColor = vec4(vec3(1.0, 0.50, 0.17) * force * eraFade, 1.0); }" }))), 4) : null;

  // ---- The county itself, lifted out in one piece ----
  const ramp = `vec3 ramp(float t) { t = clamp(t, 0.0, 1.0); return t < 0.5 ? mix(${glsl(colors.ramp[0])}, ${glsl(colors.ramp[1])}, t * 2.0) : mix(${glsl(colors.ramp[1])}, ${glsl(colors.ramp[2])}, t * 2.0 - 1.0); }`;
  const model = keep(countyRise({ THREE, map, fips, grid: near, perFoot, pixel, ramp, towns, rivers })); model.pose(0); scene.add(model.group);

  // ---- Where the camera stands ----
  const spots = map.counties.map(item => [item.label[0] - cx, cy - item.label[1]] as const), [ox, oy] = spots[ownAt], ownTall = heights[ownAt] ?? 0;
  let size = { width: 1, height: 1 };
  /** The side to look from: the county stands free in front, with as much of Kansas as possible behind it. */
  const side = (() => {
    let best = -Infinity, angle = 0; const far = fact.end === "low" ? 95 : 300;
    for (let turn = 0; turn < 360; turn += 5) {
      const a = (turn * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a); let score = 0;
      spots.forEach(([x, y], i) => { if (i === ownAt) return; const dx = x - ox, dy = y - oy, long = Math.hypot(dx, dy), ahead = dx * ux + dy * uy, off = Math.abs(dx * uy - dy * ux), tall = heights[i] ?? 0;
        // The next tallest must not hide behind the county.
        if (fact.end !== "low" && ahead < 0 && tall > ownTall * 0.2 && off < 52 - ahead * 0.12) score -= (tall / Math.max(8, ownTall)) * 1.5;
        if (ahead < 0) score += (Math.min(tall, 200) / (60 + long)) * (off < -ahead * 0.9 ? 1 : 0.2) + (off < -ahead * 0.8 ? 0.03 : 0); else if (ahead < far + 40 && off < 30 + ahead * 0.35) score -= (Math.max(0, tall - ownTall * 0.25) / Math.max(8, ownTall)) * 5 * (1 - (0.6 * off) / (30 + ahead * 0.35)); });
      // South is kept a little ahead, so north stays away from the viewer where nothing else decides.
      score -= 0.3 * uy; if (score > best) { best = score; angle = a; }
    }
    return angle;
  })();
  const around = (seconds: number): View => { const r = riseView(seconds), k = model.size * (size.width < size.height ? 1.6 : 1), [mx, my] = model.middle; return { at: [mx + r.x * k, my + r.y * k, model.floor + r.z * k], to: [mx, my, model.floor + r.look * model.size], wide: 46 }; };
  const lineUp = (free: Inset): View => {
    const tall = size.width < size.height, open = clamp((size.height - free.top - free.bottom) / size.height, 0.25, 1), ux = Math.cos(side), uy = Math.sin(side), px = -uy, py = ux;
    if (!ranked) { const k = tall ? 1.7 : 1; return { at: [ox + 20 * k, oy - 300 * k, 262 * k], to: [ox - Math.sign(ox) * 24, oy - 74, 0], wide: 50 }; }
    if (fact.end === "low") { const k = tall ? 1.4 : 1.22; return { at: [ox + ux * 88 * k + px * 12, oy + uy * 88 * k + py * 12, 42 * k], to: [ox - ux * 50, oy - uy * 50, tall ? 26 : 20], wide: 56 }; }
    // As close as the whole column still fits in the part of the screen the words leave free.
    const reach = Math.max(125, ownTall), k = reach / (2 * Math.tan(((tall ? 46 * 1.24 : 46) * Math.PI) / 360) * 0.76 * open) / 390; return { at: [ox + ux * 390 * k, oy + uy * 390 * k, (tall ? 175 : 135) * k], to: [ox - ux * 10, oy - uy * 10, reach * 0.47], wide: 46 };
  };
  const place = (now: number, look: Readonly<{ yaw: number; tilt: number }>) => {
    const tall = size.width < size.height, inset = space(), line = lineUp(inset.line), sway = (now - BEATS.wave) / (BEATS.fall - BEATS.wave), swung: View = { ...line, at: [line.at[0] + Math.sin(side) * 60 * (0.5 - sway) * (fact.end === "low" ? 0.4 : 1), line.at[1] - Math.cos(side) * 60 * (0.5 - sway) * (fact.end === "low" ? 0.4 : 1), line.at[2]] };
    let view = mixView(around(0), swung, eased((now - 0.55) / 2.1));
    const drop = (now - BEATS.fall + 0.1) / (BEATS.lift - BEATS.fall + 0.35);
    // Over the top and down, then braking hard above the county.
    if (drop > 0) { const t = brake(drop); view = mixView(view, around(2.2 + 8.3 * eased((now - BEATS.lift + 0.4) / (BEATS.end - BEATS.lift + 0.4))), t); view = { ...view, at: [view.at[0], view.at[1], view.at[2] + Math.sin(Math.PI * Math.min(1, t)) * 46] }; }
    const { at, to, wide } = view, dx = at[0] - to[0], dy = at[1] - to[1], dz = at[2] - to[2], flat = Math.hypot(dx, dy), yaw = Math.atan2(dy, dx) - (look.yaw * Math.PI) / 180, pitch = clamp(Math.atan2(dz, flat) + (look.tilt * Math.PI) / 180, 0.08, 1.45), long = Math.hypot(flat, dz), settled = drop > 0 ? brake(drop) : 0, cover = (edge: keyof Inset) => inset.line[edge] + (inset.end[edge] - inset.line[edge]) * settled;
    camera.fov = tall ? Math.min(94, wide * 1.24) : wide; camera.aspect = size.width / size.height; camera.setViewOffset(size.width, size.height, -(cover("left") - cover("right")) / 2, -(cover("top") - cover("bottom")) / 2, size.width, size.height);
    camera.position.set(to[0] + Math.cos(yaw) * Math.cos(pitch) * long, to[1] + Math.sin(yaw) * Math.cos(pitch) * long, to[2] + Math.sin(pitch) * long); camera.lookAt(...to); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  };
  const point = new THREE.Vector3(), outline = ringsOf(map.counties[ownAt].path).flat().map(([x, y]) => [x - cx, cy - y] as const);
  const seen = (x: number, y: number, z: number) => { point.set(x, y, z).project(camera); return { x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height, ahead: point.z < 1 }; };

  let disposed = false, seconds = 0, held = { yaw: 0, tilt: 0 }, detail = 0;
  const show = (now: number, look: Readonly<{ yaw: number; tilt: number }> = held) => {
    seconds = now; held = look; if (disposed) return;
    const lifted = now >= BEATS.lift, sinking = eased((now - BEATS.fall) / 0.42);
    map.counties.forEach((item, i) => {
      const level = ranked ? eased((now - 0.5 - 0.3 * (item.label[0] / map.width)) / 0.9) * (1 - sinking) : 0, share = item.label[0] / map.width, mine = i === ownAt, g = ranked && heights[i] !== null ? grown(now, share, mine) : 0, flat = level, age = now - riseStart(share, mine), flash = ranked && age > 0 && now < BEATS.fall ? Math.exp(-age * 5) : 0;
      rise[i].set(1 - 0.65 * flat, (heights[i] ?? 0) * g - 0.35 * flat * middles[i], flash, mine ? (ranked ? flat : eased((now - 0.7) / 0.5)) : clamp(g));
    });
    const trace = eased(now / 0.95) * 1.05; shared.trace.value = trace; shared.fade.value = lifted ? 0 : 1; rims.visible = ranked || !lifted; sides.visible = ranked && now > BEATS.wave && !lifted; if (lamps) lamps.visible = sides.visible;
    // In the dark before the wave the state waits; then each county lights as it rises.
    extra.hush.value = 1; extra.cool.value = ranked ? eased((now - 0.5) / 1.1) * (1 - sinking) : 0; const pose = model.pose(liftTime(now)); model.group.visible = lifted; ground.gone.value = lifted ? ownAt + 1 : 0;
    ground.dim.value = lifted ? Math.max(0.4, pose.dim * 1.1) + 0.22 * eased((now - BEATS.lift - 1) / 1) : 1 - 0.45 * eased((now - 0.4) / 0.6) * (1 - eased((now - BEATS.wave) / 1.4)) - 0.6 * sinking;
    if (borders) { clock.value = eraYear(now); eraFade.value = eased((now - 0.7) / 0.4) * (1 - 0.8 * sinking); borders.visible = eraFade.value > 0; }
    place(now, look); composer.render();
    const tags: Tag[] = [], turned = Math.atan2(camera.position.y - model.middle[1], camera.position.x - model.middle[0]) + Math.PI / 2;
    if (lifted) for (const { at, ...label } of model.labels([Math.cos(turned), Math.sin(turned)])) { const { ahead, ...spot } = seen(...at); tags.push({ ...label, ...spot, shown: ahead ? label.shown : 0 }); }
    else if (ranked) { const front = outline.map(([x, y]) => seen(x, y, rise[ownAt].y).x), [from, to] = [Math.min(...front), Math.max(...front)], ownTop = seen(ox, oy, rise[ownAt].y).y, ownFar = Math.hypot(camera.position.x - ox, camera.position.y - oy);
      for (const [id, note] of named) { const i = map.counties.findIndex(item => item.fips === id), item = map.counties[i], { ahead, ...spot } = seen(spots[i][0], spots[i][1], rise[i].y + middles[i] * rise[i].x), start = riseStart(item.label[0] / map.width, i === ownAt); tags.push({ id, kind: "county", words: item.name, note, ...spot, shown: ahead ? eased((now - start - 0.45) * 4) * (1 - eased((now - BEATS.fall + 0.1) * 6)) : 0 });
        // A county that stands behind this one's column isn't named on top of it.
        const last = tags.at(-1)!; if (i !== ownAt && last.x > from - 20 && last.x < to + 20 && last.y > ownTop - 10 && now > BEATS.own && fact.end !== "low" && Math.hypot(camera.position.x - spots[i][0], camera.position.y - spots[i][1]) > ownFar) tags.pop(); } }
    onTags(tags);
  };
  const ray = new THREE.Vector3();
  /** The column under a finger: the first one the line of sight runs into. */
  const countyAt = (px: number, py: number) => {
    ray.set((px / size.width) * 2 - 1, 1 - (py / size.height) * 2, 0.5).unproject(camera).sub(camera.position).normalize();
    for (let far = 4; far < 1400; far += 1.5) { const x = camera.position.x + ray.x * far, y = camera.position.y + ray.y * far, z = camera.position.z + ray.z * far, id = land.countyAt(x + cx, cy - y); if (id && z <= Math.max(1, rise[map.counties.findIndex(item => item.fips === id)].y + 1)) return id; }
    return null;
  };
  const resize = () => {
    size = { width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight) }; const ratio = Math.max(0.6, Math.min(devicePixelRatio, size.width < 700 ? 1.75 : 1.5) * [1, 0.72, 0.5][detail]);
    renderer.setPixelRatio(ratio); renderer.setSize(size.width, size.height); composer.setPixelRatio(ratio); composer.setSize(size.width, size.height); pixel.value = (size.height * ratio) / (size.width < size.height ? 1250 : 720); show(seconds);
  };
  const lower = () => { if (detail === 2) return false; detail++; land.share([1, 0.5, 0.25][detail]); resize(); return true; };
  const lost = (event: Event) => { event.preventDefault(); if (!disposed) onLost(); }; canvas.addEventListener("webglcontextlost", lost);
  host.append(canvas); const watcher = new ResizeObserver(resize); watcher.observe(host);
  return { show, countyAt, lower, dispose: () => { disposed = true; watcher.disconnect(); canvas.removeEventListener("webglcontextlost", lost); for (const item of made) item.dispose(); renderer.dispose(); canvas.remove(); } };
}
