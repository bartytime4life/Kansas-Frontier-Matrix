// The 3D of a county's arrival. It draws one moment at a time: show(seconds) places everything for that moment and
// nothing runs by itself, so skipping, replaying, going back to the line-up and standing still are all the same call.
// The ground is the Light Table's: every point of it is a measured height. In the line-up each county's own ground rides
// up on a column of solid earth as tall as its figure. The first picture is the one the opening view ends on.
import type { ArriveMap } from "../arrive-model";
import { cityLights, townGlow } from "../city-lights";
import { CHOSEN_VIEW, countyRise, riseView, type CountyLabel } from "../county-rise-3d";
import { groundOfLight, landUniforms, lights, threads } from "../ground-of-light";
import { kansasLight } from "../kansas-light";
import { countyHeights, countyIds, feetAt, ringsOf, unitsPerFoot, unpackHeights, zOf, type Grid } from "../light-table-ground";
import { kmPerUnit } from "../light-table-model";
import { BEATS, brake, clamp, columnHeights, counting, eased, eraYear, grown, liftTime, riseStart, riverMoment, type CountyFact, type FactLight } from "./arrival-model";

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
  host: HTMLElement; map: ArriveMap; fips: string; fact: CountyFact; /** One figure for each county in the map's order, or null for a fact that isn't a ranking. */ values: readonly (number | null)[] | null; /** The moment whose sun or moon lights the first picture. */ ms: number; eras: readonly Era[];
  state: GroundFile; county: GroundFile; towns: readonly (readonly [x: number, y: number, people: number, name: string])[]; rivers: readonly Readonly<{ name: string; order: number; line: readonly (readonly [x: number, y: number])[] }>[];
  /** Counties to name in the line-up, with the words to put under each name. */
  named: ReadonlyMap<string, string>; /** What the page's words cover, while the counties are lined up and at the end. */ space: () => Readonly<{ line: Inset; end: Inset }>; onTags: (tags: readonly Tag[]) => void; onLost: () => void;
}>;

/** Each kind of fact has its own light: the county's color, then its low, middle and high ground when it is lifted out. */
const DUSK: Vec = [0.30, 0.45, 0.58], EMBER: Vec = [0.55, 0.36, 0.24];
export const LIGHTS: Record<FactLight, { own: Vec; others: Vec; ramp: readonly [Vec, Vec, Vec] }> = {
  people: { own: [1, 0.62, 0.26], others: DUSK, ramp: [[0.17, 0.055, 0.018], [0.62, 0.27, 0.06], [1, 0.76, 0.4]] },
  crops: { own: [1, 0.76, 0.16], others: DUSK, ramp: [[0.07, 0.1, 0.015], [0.46, 0.4, 0.05], [1, 0.84, 0.34]] },
  water: { own: [0.16, 0.66, 1], others: EMBER, ramp: [[0.012, 0.05, 0.12], [0.05, 0.3, 0.5], [0.5, 0.86, 1]] },
  sky: { own: [1, 0.42, 0.5], others: DUSK, ramp: [[0.12, 0.03, 0.09], [0.6, 0.2, 0.24], [1, 0.72, 0.62]] },
  land: { own: [1, 0.88, 0.66], others: DUSK, ramp: [[0.11, 0.065, 0.035], [0.5, 0.36, 0.21], [1, 0.9, 0.68]] },
};
const MOST = 105, glsl = (v: Vec) => `vec3(${v.map(part => part.toFixed(3)).join(", ")})`;
const RISE = `uniform vec4 rise[${MOST}]; uniform vec3 ownLight, others; uniform float mineAt, cool;`;
/** The light of the finished picture, whatever the hour. */
const STILL_TONE = { x: 1.12, y: 1.06, z: 1 };

async function readGrid(file: GroundFile): Promise<Grid> {
  const response = await fetch(file.href); if (!response.ok) throw new Error("The ground file did not load.");
  return { x: file.x ?? 0, y: file.y ?? 0, step: file.step, width: file.width, height: file.height, feet: unpackHeights(new Uint8Array(await response.arrayBuffer()), file.width, file.height) };
}
/** Lets the page answer a tap between two long pieces of work. */
const rest = () => new Promise<void>(done => setTimeout(done));
const mixVec = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mixView = (a: View, b: View, t: number): View => ({ at: mixVec(a.at, b.at, t), to: mixVec(a.to, b.to, t), wide: a.wide + (b.wide - a.wide) * t });

export async function startArrival({ host, map, fips, fact, values, ms, eras, state, county, towns, rivers, named, space, onTags, onLost }: Options): Promise<ArrivalScene> {
  const [THREE, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, grid, near] = await Promise.all([import("three"), import("three/addons/postprocessing/EffectComposer.js"), import("three/addons/postprocessing/RenderPass.js"), import("three/addons/postprocessing/UnrealBloomPass.js"), import("three/addons/postprocessing/OutputPass.js"), readGrid(state), readGrid(county)]);
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" }), canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true"); renderer.setClearColor(0x000000); renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(46, 1, 1, 4000); camera.up.set(0, 0, 1);
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: devicePixelRatio >= 1.5 ? 0 : 4 }), composer = new EffectComposer(renderer, target), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.5, 0.6), finish = new OutputPass();
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(finish);
  const made: { dispose: () => void }[] = [bloom, finish, composer, target], keep = <T extends { dispose: () => void }>(item: T) => { made.push(item); return item; };
  const cx = map.width / 2, cy = map.height / 2, perFoot = unitsPerFoot(kmPerUnit(map)), ownAt = map.counties.findIndex(item => item.fips === fips), colors = LIGHTS[fact.light], ground = landUniforms(), { pixel } = ground;
  const ranked = values !== null, { heights } = ranked ? columnHeights(values, ownAt, fact.end ?? "high") : { heights: map.counties.map(() => 0) };

  // ---- The ground of light, taught to ride up on the columns ----
  const rise = Array.from({ length: MOST }, () => new THREE.Vector4(1, 0, 0, 0)), extra = { rise: { value: rise }, ownLight: { value: new THREE.Vector3(...colors.own) }, others: { value: new THREE.Vector3(...colors.others) }, mineAt: { value: ownAt }, cool: { value: 0 } };
  const homes = towns.map(([x, y, people]) => ({ x, y, people })).filter(home => home.people > 0), light = keep(kansasLight(THREE, ground)), { day } = light.light(ms), first = { tone: ground.tone.value, toLight: ground.toLight.value }; scene.add(light.mesh);
  const glow = townGlow(grid, homes); await rest();
  const land = keep(await groundOfLight({ THREE, map, grid, perFoot, uniforms: Object.assign(ground, extra), turns: true, glow })); await rest();
  const teach = (material: InstanceType<typeof THREE.ShaderMaterial>, which: string, after: string) => {
    Object.assign(material.uniforms, extra);
    material.vertexShader = material.vertexShader.replace("void main() {", `${RISE} void main() { int place = ${which}; vec4 r = rise[place]; float ours = abs(float(place) - mineAt) < 0.5 ? 1.0 : 0.0;`).replace("p.z += lift", "p.z = p.z * r.x + r.y + lift").replace(/\}$/, ` ${after} }`);
    material.needsUpdate = true;
  };
  // The other counties turn to dusk while they stand in line, so the eye goes to this one.
  const dusk = "shade = mix(shade, dot(shade, vec3(0.35, 0.5, 0.15)) * others * 3.0, cool * 0.7 * (1.0 - ours));", id = "int(look.x * 255.0 + 0.5) - 1";
  teach(land.points.material, id, dusk);
  // The dark body under the points stops at each border, where the columns' sides take over.
  teach(land.solid.material, id, `which2 = float(place); ${dusk}`);
  land.solid.material.vertexShader = `varying float which2; ${land.solid.material.vertexShader}`; land.solid.material.fragmentShader = land.solid.material.fragmentShader.replace("varying vec3 shade;", "uniform float cool; varying float which2; varying vec3 shade;").replace("if (mine > 0.001) discard;", `if (mine > 0.001) discard; if (cool > 0.0 && fwidth(which2) > 0.0001) discard;`);
  scene.add(land.solid, land.points);

  // Towns are the opening's city lights: one for every hundred people, lying on the land and carried up with it.
  const placeOf = (x: number, y: number) => { const found = land.countyAt(x, y); return found === null ? -1 : map.counties.findIndex(item => item.fips === found); };
  const people = keep(cityLights({ THREE, map, homes, ground: land.z, inside: (x, y) => land.countyAt(x, y) !== null, pixel })), spotCounty = Float32Array.from(people.spots, spot => Math.max(0, placeOf(spot.x, spot.y)));
  people.points.geometry.setAttribute("which", new THREE.BufferAttribute(spotCounty, 1)); teach(people.material, "int(which + 0.5)", "if (ours > 0.5 && gone > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);"); people.material.vertexShader = `attribute float which; uniform float gone; ${people.material.vertexShader}`; people.material.uniforms.gone = ground.gone; scene.add(people.points);
  await rest();
  const wet: number[] = [], wetTint: number[] = [];
  for (const { order, line } of rivers) for (let i = 1; i < line.length; i++) { const [ax, ay] = line[i - 1], [bx, by] = line[i], strength = (order - 4) / 4, parts = Math.max(1, Math.ceil(Math.hypot(ax - bx, ay - by) / 1.5)); for (let j = 0; j < parts; j++) for (const share of [j / parts, (j + 1) / parts]) { const x = ax + (bx - ax) * share, y = ay + (by - ay) * share; wet.push(x - cx, cy - y, land.z(x, y) + 0.7); wetTint.push(0.09 * strength, 0.42 * strength, 0.52 * strength); } }
  const flowing = keep(threads(THREE, wet, wetTint)); scene.add(flowing.lines);

  await rest();

  // Each county's middle height, so its column is measured from its own ground and not from sea level.
  const ids = countyIds(grid, map), sum = new Float64Array(MOST), count = new Uint32Array(MOST);
  for (let i = 0; i < ids.length; i++) if (ids[i]) { sum[ids[i] - 1] += grid.feet[i]; count[ids[i] - 1]++; }
  const middles = map.counties.map((_, i) => zOf(sum[i] / count[i], perFoot));
  const groundAt = (x: number, y: number) => zOf(feetAt(grid, x, y), perFoot);

  await rest();

  // ---- The columns: solid earth, lit from one side, with the land's own edge on top ----
  const wall: number[] = [], wallCounty: number[] = [], wallUp: number[] = [], wallFace: number[] = [], rim: number[] = [], rimCounty: number[] = [], rimAlong: number[] = [];
  map.counties.forEach((item, i) => {
    let along = 0;
    for (const ring of ringsOf(item.path)) {
      const turning = Math.sign(ring.reduce((total, [x, y], k) => { const [nx, ny] = ring[(k + 1) % ring.length]; return total + x * ny - nx * y; }, 0));
      ring.forEach(([ax, ay], k) => {
        const [bx, by] = ring[(k + 1) % ring.length], long = Math.hypot(bx - ax, by - ay); if (long < 0.01) return;
        // Which way this stretch of the side faces, east and north.
        const parts = Math.max(1, Math.ceil(long / (i === ownAt ? 0.5 : 2.5))), east = ((by - ay) / long) * turning, north = ((bx - ax) / long) * turning;
        for (let j = 0; j < parts; j++) {
          const [px, py, qx, qy] = [ax + ((bx - ax) * j) / parts, ay + ((by - ay) * j) / parts, ax + ((bx - ax) * (j + 1)) / parts, ay + ((by - ay) * (j + 1)) / parts], pz = groundAt(px, py), qz = groundAt(qx, qy);
          if (ranked) for (const [x, y, z, up] of [[px, py, pz, 0], [qx, qy, qz, 0], [qx, qy, qz, 1], [px, py, pz, 0], [qx, qy, qz, 1], [px, py, pz, 1]]) { wall.push(x - cx, cy - y, z); wallCounty.push(i); wallUp.push(up); wallFace.push(east, north); }
          for (let n = 0; n < (i === ownAt ? 4 : ranked ? 1 : 0); n++) { rim.push(px - cx, cy - py, pz + 0.4 + n * 0.14, qx - cx, cy - qy, qz + 0.4 + n * 0.14); rimCounty.push(i, i); rimAlong.push(along + (long * j) / parts, along + (long * (j + 1)) / parts); }
        }
        along += long;
      });
    }
    for (let n = rimAlong.length - 1; n >= 0 && rimCounty[n] === i; n--) rimAlong[n] /= along;
  });
  await rest();
  const shape = (parts: Record<string, [readonly number[], number]>) => { const own = keep(new THREE.BufferGeometry()); for (const [name, [list, size]] of Object.entries(parts)) own.setAttribute(name, new THREE.Float32BufferAttribute(list, size)); return own; };
  const add = <T extends InstanceType<typeof THREE.Object3D>>(item: T, order: number) => { item.frustumCulled = false; item.renderOrder = order; scene.add(item); return item; };
  const shared = { ...extra, pixel, dim: { value: 1 }, toLight: ground.toLight, fade: { value: 1 } };
  const sides = add(new THREE.Mesh(shape({ position: [wall, 3], which: [wallCounty, 1], up: [wallUp, 1], face: [wallFace, 2] }), keep(new THREE.ShaderMaterial({ uniforms: shared, side: THREE.DoubleSide,
    vertexShader: `${RISE} uniform vec2 toLight; attribute float which, up; attribute vec2 face; varying float z, tall, ours, sun, far; varying vec2 at; varying vec3 earth; void main() { at = position.xy; vec4 r = rise[int(which + 0.5)]; ours = abs(which - mineAt) < 0.5 ? 1.0 : 0.0; tall = position.z * r.x + r.y; z = mix(mix(tall, -0.6, smoothstep(0.0, 0.2, (1.0 - r.x) / 0.65)), tall, up); sun = max(0.0, dot(face, toLight)); earth = mix(others * 0.62, mix(vec3(0.50, 0.25, 0.10), ownLight * vec3(0.72, 0.62, 0.6), 0.35), ours); vec4 v = modelViewMatrix * vec4(position.xy, z, 1.0); far = -v.z; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `uniform float dim; varying float z, tall, ours, sun, far; varying vec2 at; varying vec3 earth;
float bit(float n) { return fract(sin(n * 91.345) * 47453.5453); }
float grain(float x) { float i = floor(x), f = fract(x); return mix(bit(i), bit(i + 1.0), f * f * (3.0 - 2.0 * f)); }
void main() {
  float down = max(0.0, tall - z);
  // Earth in beds, as in a road cut: pale ledges of stone between darker clay, worn by water down the face. The beds
  // only show that the column is ground; they are not a scale.
  float along = at.x * 0.8 + at.y * 0.6 + (at.x - at.y) * 0.31, wave = (z + 1.3 * grain(along * 0.13) + 0.5 * grain(along * 0.6)) * 0.30, bed = floor(wave), part = fract(wave), hard = step(0.62, bit(bed + 3.0)), worn = grain(along * 2.6 + bed * 7.0) * 0.6 + grain(along * 6.3 + z * 0.4) * 0.4;
  float layer = mix(0.95, mix(0.60 + 0.28 * bit(bed + 11.0), 1.18, hard) * mix(0.72 + 0.45 * worn, 0.92 + 0.16 * worn, hard) * (0.62 + 0.38 * smoothstep(0.0, 0.22, part)), exp(-fwidth(wave) * 1.6));
  float soil = exp(-down / 2.2), foot = mix(0.5, 1.0, smoothstep(0.0, 34.0, z));
  vec3 rock = mix(earth, vec3(dot(earth, vec3(0.4, 0.5, 0.1))) * vec3(1.12, 1.0, 0.84), (0.25 + 0.4 * hard) * ours), color = rock * (0.16 + 0.84 * sun) * layer * foot * mix(1.0, 0.45, soil * 0.8) * mix(0.9, 1.1, ours);
  gl_FragColor = vec4(color * dim * exp(-far * far / 1.6e6) + vec3(0.0015, 0.0018, 0.003), 1.0); }` }))), 0);
  const glowing = (uniforms: Record<string, { value: unknown }>, vertexShader: string, fragmentShader: string) => keep(new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader, fragmentShader }));
  // This county's border is lit from the first picture on, as the opening left it. The others only catch the light on their edges.
  const rims = add(new THREE.LineSegments(shape({ position: [rim, 3], which: [rimCounty, 1] }), glowing(shared,
    `${RISE} uniform float fade, dim; attribute float which; varying vec3 tone; void main() { vec4 r = rise[int(which + 0.5)]; float ours = abs(which - mineAt) < 0.5 ? 1.0 : 0.0; vec3 p = position; p.z = p.z * r.x + r.y; vec4 v = modelViewMatrix * vec4(p, 1.0); v.xyz *= mix(1.0, 0.9985, cool); gl_Position = projectionMatrix * v; tone = mix(others * 0.30 * smoothstep(0.0, 14.0, r.y) * dim * exp(-v.z * v.z / 1.6e6), mix(vec3(1.0, 0.72, 0.34) * 0.5, ownLight * 0.34, cool) * fade, ours); }`,
    "varying vec3 tone; void main() { gl_FragColor = vec4(tone, 1.0); }")), 5);

  // ---- For a fact about borders: every version of every county's borders, lying on the land. This county's own old shapes are the bright ones ----
  const lines: number[] = [], born: number[] = [], died: number[] = [], mineToo: number[] = [], moving = fact.kind === "borders", redrawn = moving && eras.filter(era => era.fips === fips).length > 1;
  const when = (day: string) => { const [year, month, date] = day.split("-").map(Number); return year + (month - 1) / 12 + (date - 1) / 372; };
  if (moving) for (const era of eras) { const mine = era.fips === fips; if (mine && !redrawn) continue; const from = when(era.start), to = era.end > "2000" ? 9999 : when(era.end);
    for (const ring of ringsOf(era.path)) ring.forEach(([ax, ay], k) => { const [bx, by] = ring[(k + 1) % ring.length], parts = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 5)); for (let j = 0; j < parts; j++) {
        const ends = [j / parts, (j + 1) / parts].map(t => [ax + (bx - ax) * t, ay + (by - ay) * t]); if (ends.some(([x, y]) => x < 0 || x >= map.width || y < 0 || y >= map.height)) continue;
        for (let n = 0; n < (mine ? 5 : 1); n++) for (const [x, y] of ends) { lines.push(x - cx, cy - y, groundAt(x, y) + 0.9 + n * 0.22); born.push(from); died.push(to); mineToo.push(mine ? 1 : 0); }
      } }); }
  const clock = { value: 0 }, eraFade = { value: 0 };
  const borders = lines.length ? add(new THREE.LineSegments(shape({ position: [lines, 3], born: [born, 1], died: [died, 1], mine: [mineToo, 1] }), keep(new THREE.ShaderMaterial({ uniforms: { clock, eraFade }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: "attribute float born, died, mine; uniform float clock; varying float force, ours; void main() { ours = mine; float age = clock - born; force = age < 0.0 || clock >= died ? 0.0 : 0.42 + 4.2 * exp(-age * 0.5); vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v; force *= exp(-v.z * v.z / 1.6e6); }",
    fragmentShader: `uniform float eraFade; varying float force, ours; void main() { if (force <= 0.0) discard; gl_FragColor = vec4(mix(vec3(0.42, 0.50, 0.60) * ${redrawn ? "0.5" : "1.0"}, vec3(1.0, 0.74, 0.36) * 1.1, ours) * force * eraFade, 1.0); }` }))), 4) : null;

  // ---- For a county's first census: one light for each person counted. Where a light falls is not a record ----
  const inside = countyHeights(near, ringsOf(map.counties[ownAt].path)).inside, nearAt = (x: number, y: number) => zOf(feetAt(near, x, y), perFoot);
  const counted = fact.kind === "first" ? keep(lights(THREE, fact.value, pixel)) : null;
  if (counted) {
    let seed = 7; const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, big = clamp(7 - Math.log10(fact.value) * 1.8, 1.9, 6);
    for (let i = 0; i < fact.value; i++) { let x = 0, y = 0; for (let go = 0; go < 400; go++) { const column = Math.floor(random() * near.width), row = Math.floor(random() * near.height); if (!inside[row * near.width + column]) continue; x = near.x + column * near.step; y = near.y + row * near.step; break; }
      counted.array("position").set([x - cx, cy - y, nearAt(x, y) + 0.5], i * 3); counted.array("tint").set([1.5, 1.05, 0.55], i * 3); counted.array("size")[i] = big; counted.array("born")[i] = i + 1; }
    counted.points.visible = false; scene.add(counted.points);
  }

  // ---- For a river: its course through the county, as wide as the water its gauge measured in one year ----
  const water = fact.kind === "river" ? (() => {
    const [left, right] = [near.x, near.x + near.width * near.step], [top, bottom] = [near.y, near.y + near.height * near.step], [gx, gy] = fact.at ? [fact.at[0], fact.at[1]] : [0, 0], at: number[] = [], out: number[] = [], share: number[] = [], thin: number[] = [];
    let gauge = [gx, gy] as [number, number], closest = Infinity;
    for (const { name, line } of rivers) { if (name !== fact.river) continue;
      const path: (readonly [number, number])[] = []; for (let i = 1; i < line.length; i++) { const [ax, ay] = line[i - 1], [bx, by] = line[i], parts = Math.max(1, Math.ceil(Math.hypot(ax - bx, ay - by) / 0.35)); for (let j = 0; j < parts; j++) path.push([ax + ((bx - ax) * j) / parts, ay + ((by - ay) * j) / parts]); } path.push(line.at(-1)!);
      // Small bends are smoothed out, or a wide river would fold over itself.
      const calm = path.map((_, i) => { let x = 0, y = 0, n = 0; for (let j = Math.max(0, i - 12); j <= Math.min(path.length - 1, i + 12); j++) { x += path[j][0]; y += path[j][1]; n++; } return [x / n, y / n] as const; });
      const held = calm.map(([x, y]) => { const column = Math.round((x - near.x) / near.step), row = Math.round((y - near.y) / near.step); return x > left && x < right && y > top && y < bottom && Boolean(inside[row * near.width + column]); });
      calm.forEach(([x, y]) => { const far = Math.hypot(x - gx, y - gy); if (far < closest) { closest = far; gauge = [x, y]; } });
      for (let i = 1; i < calm.length; i++) { if (!held[i] || !held[i - 1]) continue;
        const side = (k: number) => { const a = calm[Math.max(0, k - 2)], b = calm[Math.min(calm.length - 1, k + 2)], long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / long, (b[0] - a[0]) / long] as const; }, [p, q, ps, qs] = [calm[i - 1], calm[i], side(i - 1), side(i)], pz = nearAt(...p) + 0.5, qz = nearAt(...q) + 0.5;
        for (const [point, z, way, edge] of [[p, pz, ps, -1], [q, qz, qs, -1], [q, qz, qs, 1], [p, pz, ps, -1], [q, qz, qs, 1], [p, pz, ps, 1]] as const) { at.push(point[0] - cx, cy - point[1], z); out.push(way[0] * edge, way[1] * edge); share.push(edge); }
        thin.push(p[0] - cx, cy - p[1], pz, q[0] - cx, cy - q[1], qz); } }
    const own = { wide: { value: 0 }, show: { value: 0 }, known: { value: 1 }, slim: { value: 1 } };
    const ribbon = add(new THREE.Mesh(shape({ position: [at, 3], aside: [out, 2], edge: [share, 1] }), keep(new THREE.ShaderMaterial({ uniforms: own, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: "uniform float wide; attribute vec2 aside; attribute float edge; varying float over; void main() { over = edge; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy + aside * wide * 0.5, position.z, 1.0); }",
      fragmentShader: "uniform float show; varying float over; void main() { float bank = smoothstep(0.72, 0.98, abs(over)); gl_FragColor = vec4(mix(vec3(0.02, 0.24, 0.52), vec3(0.06, 0.40, 0.72), bank), 1.0); }" }))), 6);
    const course = add(new THREE.LineSegments(shape({ position: [thin, 3] }), glowing(own, "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", "uniform float show, known, slim; void main() { gl_FragColor = vec4(mix(vec3(0.22), vec3(0.10, 0.48, 0.72), known) * show * slim, 1.0); }")), 7); course.material.depthTest = false;
    return { ribbon, course, own, gauge };
  })() : null;

  await rest();

  // ---- The county itself, lifted out in one piece ----
  const ramp = `vec3 ramp(float t) { t = clamp(t, 0.0, 1.0); return t < 0.5 ? mix(${glsl(colors.ramp[0])}, ${glsl(colors.ramp[1])}, t * 2.0) : mix(${glsl(colors.ramp[1])}, ${glsl(colors.ramp[2])}, t * 2.0 - 1.0); }`;
  const model = keep(countyRise({ THREE, map, fips, grid: near, perFoot, pixel, ramp, towns, rivers, townLight: Math.min(1, 26 / Math.sqrt(homes.reduce((sum, home) => sum + (placeOf(home.x, home.y) === ownAt ? home.people / 100 : 0), 1))) })); model.pose(0); scene.add(model.group); await rest();

  // Beside a big city the lights around the lifted county are drawn softer, or they would drown it.
  const crowd = Math.min(1, Math.sqrt(1500 / Math.max(1, homes.reduce((sum, home) => sum + (Math.hypot(home.x - cx - model.middle[0], cy - home.y - model.middle[1]) < 75 ? home.people / 100 : 0), 0))));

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
  /** Exactly where the opening view leaves the camera, before the page's own words push the picture aside. */
  const opening = (): View => { const r = CHOSEN_VIEW, k = model.size * (size.width < size.height ? 1.6 : 1), [mx, my] = model.middle; return { at: [mx + r.x * k, my + r.y * k, model.floor + r.z * k], to: [mx, my, model.floor + r.look * model.size], wide: 46 }; };
  // The light in the line-up falls across the columns, so one side of each is bright and the other dark.
  const across = side + 0.95, lowLight = { x: Math.cos(across), y: Math.sin(across) };
  const lineUp = (free: Inset): View => {
    const tall = size.width < size.height, open = clamp((size.height - free.top - free.bottom) / size.height, 0.25, 1), ux = Math.cos(side), uy = Math.sin(side), px = -uy, py = ux;
    // A river and a first census happen inside the county, so the camera only leans in.
    if (!ranked && !moving) { const k = model.size * (tall ? 1.5 : 1), [mx, my] = model.middle; return { at: [mx + 34 * k, my - 128 * k, model.floor + 112 * k], to: [mx, my, model.floor - 4 * model.size], wide: 46 }; }
    if (!ranked) { const k = (redrawn ? 0.62 : 1) * (tall ? 1.7 : 1); return { at: [ox + 20 * k, oy - 300 * k, 262 * k], to: [ox - (redrawn ? 0 : Math.sign(ox) * 24), oy - (redrawn ? 30 : 74), 0], wide: 50 }; }
    if (fact.end === "low") { const k = tall ? 1.4 : 1.22; return { at: [ox + ux * 88 * k + px * 12, oy + uy * 88 * k + py * 12, 42 * k], to: [ox - ux * 50, oy - uy * 50, tall ? 26 : 20], wide: 56 }; }
    // As close as the whole column still fits in the part of the screen the words leave free.
    const reach = Math.max(125, ownTall), k = reach / (2 * Math.tan(((tall ? 46 * 1.24 : 46) * Math.PI) / 360) * 0.76 * open) / 390; return { at: [ox + ux * 390 * k, oy + uy * 390 * k, (tall ? 175 : 135) * k], to: [ox - ux * 10, oy - uy * 10, reach * 0.47], wide: 46 };
  };
  const place = (now: number, look: Readonly<{ yaw: number; tilt: number }>) => {
    const tall = size.width < size.height, inset = space(), line = lineUp(inset.line), sway = (now - BEATS.wave) / (BEATS.fall - BEATS.wave), swing = ranked || moving ? 60 : 16, swung: View = { ...line, at: [line.at[0] + Math.sin(side) * swing * (0.5 - sway) * (fact.end === "low" ? 0.4 : 1), line.at[1] - Math.cos(side) * swing * (0.5 - sway) * (fact.end === "low" ? 0.4 : 1), line.at[2]] };
    const left = eased((now - 0.35) / 1.9); let view = mixView(opening(), swung, left);
    const drop = (now - BEATS.fall + 0.1) / (BEATS.lift - BEATS.fall + 0.35);
    // Over the top and down, then braking hard above the county.
    if (drop > 0) { const t = brake(drop); view = mixView(view, around(2.2 + 8.3 * eased((now - BEATS.lift + 0.4) / (BEATS.end - BEATS.lift + 0.4))), t); view = { ...view, at: [view.at[0], view.at[1], view.at[2] + Math.sin(Math.PI * Math.min(1, t)) * 46] }; }
    const { at, to, wide } = view, dx = at[0] - to[0], dy = at[1] - to[1], dz = at[2] - to[2], flat = Math.hypot(dx, dy), yaw = Math.atan2(dy, dx) - (look.yaw * Math.PI) / 180, pitch = clamp(Math.atan2(dz, flat) + (look.tilt * Math.PI) / 180, 0.08, 1.45), long = Math.hypot(flat, dz), settled = drop > 0 ? brake(drop) : 0, cover = (edge: keyof Inset) => inset.line[edge] + (inset.end[edge] - inset.line[edge]) * settled;
    camera.fov = tall ? Math.min(94, wide * 1.24) : wide; camera.aspect = size.width / size.height; 
    const low = size.height < 560 && size.width >= 600, shift = (from: number, to: number) => from + (to - from) * left; camera.setViewOffset(size.width, size.height, shift(low ? -0.24 * size.width : 0, -(cover("left") - cover("right")) / 2), shift(low ? 0 : -0.2 * size.height, -(cover("top") - cover("bottom")) / 2), size.width, size.height);
    camera.position.set(to[0] + Math.cos(yaw) * Math.cos(pitch) * long, to[1] + Math.sin(yaw) * Math.cos(pitch) * long, to[2] + Math.sin(pitch) * long); camera.lookAt(...to); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); light.follow(camera);
    const reach = Math.max(620, long * 1.5); ground.reach.value = reach; people.material.uniforms.reach.value = flowing.material.uniforms.reach.value = Math.max(900, reach * 1.2);
  };
  const point = new THREE.Vector3(), outline = ringsOf(map.counties[ownAt].path).flat().map(([x, y]) => [x - cx, cy - y] as const);
  const seen = (x: number, y: number, z: number) => { point.set(x, y, z).project(camera); return { x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height, ahead: point.z < 1 }; };

  let disposed = false, seconds = 0, ratio = 1, held = { yaw: 0, tilt: 0 }, detail = 0;
  const show = (now: number, look: Readonly<{ yaw: number; tilt: number }> = held) => {
    seconds = now; held = look; if (disposed) return;
    const lifted = now >= BEATS.lift, close = (size.height * ratio) / (size.width < size.height ? 1250 : 720), sinking = eased((now - BEATS.fall) / 0.42);
    map.counties.forEach((item, i) => {
      const level = ranked ? eased((now - 0.5 - 0.3 * (item.label[0] / map.width)) / 0.9) * (1 - sinking) : 0, share = item.label[0] / map.width, mine = i === ownAt, g = ranked && heights[i] !== null ? grown(now, share, mine) : 0;
      rise[i].set(1 - 0.65 * level, (heights[i] ?? 0) * g - 0.35 * level * middles[i], 0, mine ? 1 : clamp(g));
    });
    // From the light of this very moment, as the opening left it, to the same steady light for every county.
    const steady = eased((now - 0.3) / 1), blend = (a: number, b: number) => a + (b - a) * steady; ground.tone.value = { x: blend(first.tone.x, STILL_TONE.x), y: blend(first.tone.y, STILL_TONE.y), z: blend(first.tone.z, STILL_TONE.z) };
    const from = Math.atan2(first.toLight.y, first.toLight.x), turnBy = Math.atan2(Math.sin(across - from), Math.cos(across - from)) * steady; ground.toLight.value = steady === 1 ? lowLight : { x: Math.cos(from + turnBy), y: Math.sin(from + turnBy) };
    light.material.uniforms.fade.value = 1 - steady; pixel.value = blend(ratio, close);
    const up = ranked ? eased((now - 0.5) / 1.1) * (1 - sinking) : 0, pose = model.pose(liftTime(now)); extra.cool.value = up; model.group.visible = lifted; ground.gone.value = lifted ? ownAt + 1 : 0; ground.own.value = ownAt + 1;
    shared.dim.value = 1 - 0.7 * sinking; shared.fade.value = 1 - (redrawn ? eased((now - 0.8) / 0.4) * (1 - sinking) : 0); rims.visible = !lifted; sides.visible = ranked && up > 0 && !lifted;
    // The rest of the state is as dim as the opening left it, wakes for the line-up, and dims again under the lifted county.
    const wake = ranked ? 1.2 : moving ? 0.34 : counted ? 0.05 : 0.16; ground.dim.value = lifted ? Math.max(0.4, pose.dim * 1.1) + 0.22 * eased((now - BEATS.lift - 1) / 1) : 0.16 + (wake - 0.16) * eased((now - 0.4) / 1.2) * (1 - sinking) + 0.24 * sinking;
    ground.bright.value = blend(1.95 - 0.75 * day, ranked ? 1.5 : moving ? 0.9 : counted ? 0.13 : 0.62) * (1 - 0.4 * sinking); ground.town.value = 1;
    people.material.uniforms.dim.value = lifted ? 0.4 * crowd : fact.kind === "first" ? 0.4 * (1 - eased((now - 0.3) / 0.6)) : blend(0.4, ranked ? 0.42 : moving ? 0.3 : 0.2); flowing.material.uniforms.dim.value = 0.38 * (ranked || moving ? 1 - eased((now - 0.35) / 0.5) : 1 - 0.5 * steady) * (lifted ? 0 : 1);
    if (borders) { clock.value = eraYear(now, fact); eraFade.value = eased((now - 0.7) / 0.4) * (1 - 0.8 * sinking); borders.visible = eraFade.value > 0 && !(redrawn && lifted); }
    if (counted) { counted.points.visible = now > BEATS.wave && !lifted; counted.material.uniforms.clock.value = counting(now) * fact.value + (counting(now) === 1 ? (now - BEATS.held) * 6 : 0); counted.material.uniforms.dim.value = 1 - sinking; }
    if (water) { const moment = riverMoment(now, fact); water.own.show.value = eased((now - 0.6) / 0.5) * (1 - sinking); water.own.wide.value = moment.share * 13 * model.size * water.own.show.value; water.own.known.value = moment.known && moment.share > 0 ? 1 : 0; water.course.material.uniforms.slim.value = 1 - 0.85 * eased(moment.share * 4); water.course.visible = water.own.show.value > 0 && !lifted; water.ribbon.visible = water.course.visible && moment.known; }
    place(now, look); composer.render();
    const tags: Tag[] = [], turned = Math.atan2(camera.position.y - model.middle[1], camera.position.x - model.middle[0]) + Math.PI / 2;
    if (lifted) for (const { at, ...label } of model.labels([Math.cos(turned), Math.sin(turned)])) { const { ahead, ...spot } = seen(...at); tags.push({ ...label, ...spot, shown: ahead ? label.shown : 0 }); }
    else if (ranked) { const front = outline.map(([x, y]) => seen(x, y, rise[ownAt].y).x), [from, to] = [Math.min(...front), Math.max(...front)], ownTop = seen(ox, oy, rise[ownAt].y).y, ownFar = Math.hypot(camera.position.x - ox, camera.position.y - oy);
      for (const [id, note] of named) { const i = map.counties.findIndex(item => item.fips === id), item = map.counties[i], { ahead, ...spot } = seen(spots[i][0], spots[i][1], rise[i].y + middles[i] * rise[i].x), start = riseStart(item.label[0] / map.width, i === ownAt); tags.push({ id, kind: "county", words: item.name, note, ...spot, shown: ahead ? eased((now - start - 0.45) * 4) * (1 - eased((now - BEATS.fall + 0.1) * 6)) : 0 });
        // A county that stands behind this one's column isn't named on top of it.
        const last = tags.at(-1)!; if (i !== ownAt && last.x > from - 20 && last.x < to + 20 && last.y > ownTop - 10 && now > BEATS.own && fact.end !== "low" && Math.hypot(camera.position.x - spots[i][0], camera.position.y - spots[i][1]) > ownFar) tags.pop(); } }
    else if (water && fact.river) { const [x, y] = water.gauge, { ahead, ...spot } = seen(x - cx, cy - y, nearAt(x, y) + 1); tags.push({ id: "gauge", kind: "end", words: fact.river, note: "measured here", ...spot, shown: ahead ? water.own.show.value : 0 }); }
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
    size = { width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight) }; ratio = Math.max(0.6, Math.min(devicePixelRatio, size.width < 700 ? 1.75 : 1.5) * [1, 0.72, 0.5][detail]);
    renderer.setPixelRatio(ratio); renderer.setSize(size.width, size.height); composer.setPixelRatio(ratio); composer.setSize(size.width, size.height); show(seconds);
  };
  const lower = () => { if (detail === 2) return false; detail++; land.share([1, 0.5, 0.25][detail]); resize(); return true; };
  const lost = (event: Event) => { event.preventDefault(); if (!disposed) onLost(); }; canvas.addEventListener("webglcontextlost", lost);
  host.append(canvas); const watcher = new ResizeObserver(resize); watcher.observe(host);
  return { show, countyAt, lower, dispose: () => { disposed = true; watcher.disconnect(); canvas.removeEventListener("webglcontextlost", lost); for (const item of made) item.dispose(); renderer.dispose(); canvas.remove(); } };
}
