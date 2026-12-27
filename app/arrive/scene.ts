// The 3D Kansas behind the opening view: the ground of light the Light Table uses, seen from low over the land. The sun,
// moon and stars stand where they really are over Kansas at the moment shown, and the light falls from that side. Light
// crosses the state from the east as the page opens. Choosing a county flies down to it and traces its border, and ends
// on the picture its own page starts from. It draws only while something is moving.
import { altitudeOf, drawn, KANSAS_CENTRE, lightsOn, skyAt, starsOut, gaugeLight, sunFrom, towards, type ArriveMap, type Gauge, type Town } from "../arrive-model";
import { CHOSEN_VIEW } from "../county-rise-3d";
import { groundOfLight, landUniforms, lights, threads } from "../ground-of-light";
import { countyHeights, feetAt, ringsOf, unitsPerFoot, unpackHeights, zOf, type Grid } from "../light-table-ground";
import { kmPerUnit, type Rivers } from "../light-table-model";
import { moonIllumination, moonPosition } from "../moon";
import { equatorialVector, equatorialToEarthFixed, earthFixedToLocal, greenwichSiderealDegrees, starAppearance, starColor, transform3, type NightSkyCatalog } from "../night-sky";

/** A name that stands on the land, with its temperature when one was measured. */
export type Named = Readonly<{ id: string; lon: number; lat: number }>;
export type ArriveState = Readonly<{ ms: number; picked: string | null; hover: string | null; names: readonly Named[]; gauges: readonly Gauge[] }>;
export type ArriveScene = Readonly<{ show: (state: ArriveState) => void; rivers: (records: Rivers) => void; dispose: () => void }>;
export type Spot = Readonly<{ x: number; y: number; shown: boolean }>;
type GroundFile = Readonly<{ href: string; step: number; width: number; height: number }>;
type Options = Readonly<{
  host: HTMLElement; map: ArriveMap; towns: readonly Town[]; ground: GroundFile; reduced: boolean;
  onPick: (fips: string) => void; onHover: (fips: string | null, x: number, y: number) => void; onPlace: (names: readonly Spot[]) => void; onLost: () => void;
}>;
type Vec = readonly [number, number, number];

const FAR = 3600, /** Seconds the light takes to cross the state, and where it starts and ends. */ CROSS = 3.6, EAST = 560, WEST = -620;

const SKY_VERTEX = `varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }`;
const SKY_FRAGMENT = `
varying vec2 at; uniform mat4 unproject; uniform vec3 eye, top, middle, horizon, below, glow, sun; uniform float strength, sink;
void main() {
  vec4 far = unproject * vec4(at, 1.0, 1.0); vec3 ray = normalize(far.xyz / far.w - eye);
  // The color bands sit lower than the true horizon, so they meet the far edge of the land. The sun, moon and stars do not move with them.
  float up = ray.z + sink;
  vec3 color = up > 0.0 ? mix(mix(horizon, middle, smoothstep(0.0, 0.17, up)), top, smoothstep(0.12, 0.5, up)) : mix(horizon, below, smoothstep(0.0, 0.3, -up));
  float toward = max(dot(normalize(vec3(ray.xy, max(ray.z, 0.0) * 1.6)), normalize(vec3(sun.xy, max(sun.z, 0.0) * 1.6))), 0.0);
  color += glow * strength * (0.34 * pow(toward, 6.0) + 0.5 * pow(toward, 60.0)) * (up > 0.0 ? exp(-abs(ray.z) * 2.2) : 0.6);
  color += glow * smoothstep(0.99955, 0.9998, dot(ray, sun)) * step(0.0, ray.z) * 1.6;
  // Kept low, so the land and its lights are the brightest things on the screen and white words stay readable.
  gl_FragColor = vec4(color * mix(1.0, 0.3, smoothstep(0.02, 0.42, up)) * mix(0.16, 1.0, smoothstep(-0.55, 0.0, up)), 1.0);
}`;
const STAR_FRAGMENT = `varying vec3 shade; varying float force;
void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0 || force <= 0.002) discard; gl_FragColor = vec4(shade * force * (smoothstep(0.55, 0.0, r) + 0.25 * (1.0 - r)), 1.0); }`;

const POINT_VERTEX = `attribute float size, power; attribute vec3 tint; varying vec3 shade; varying float force; uniform float scale;
void main() { shade = tint; force = power; vec4 seen = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * seen; gl_PointSize = size * scale; }`;
type PointCloud = ReturnType<typeof pointCloud>;
/** The stars: one draw call, each with its own color, size and strength. */
function pointCloud(THREE: typeof import("three"), count: number, fragment: string) {
  const shape = new THREE.BufferGeometry();
  for (const [name, size] of [["position", 3], ["tint", 3], ["size", 1], ["power", 1]] as const) shape.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * size), size));
  const material = new THREE.ShaderMaterial({ vertexShader: POINT_VERTEX, fragmentShader: fragment, uniforms: { scale: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(shape, material); points.frustumCulled = false;
  return { shape, material, points, array: (name: string) => shape.attributes[name].array as Float32Array, dispose: () => { shape.dispose(); material.dispose(); } };
}

export async function startArrive({ host, map, towns, ground, reduced, onPick, onHover, onPlace, onLost }: Options): Promise<ArriveScene> {
  const [THREE, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, bytes] = await Promise.all([import("three"), import("three/addons/postprocessing/EffectComposer.js"), import("three/addons/postprocessing/RenderPass.js"), import("three/addons/postprocessing/UnrealBloomPass.js"), import("three/addons/postprocessing/OutputPass.js"),
    fetch(ground.href).then(response => { if (!response.ok) throw new Error("The ground file did not load."); return response.arrayBuffer(); })]);
  const grid: Grid = { x: 0, y: 0, step: ground.step, width: ground.width, height: ground.height, feet: unpackHeights(new Uint8Array(bytes), ground.width, ground.height) };
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" }), canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true"); renderer.setClearColor(0x000000); renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, 1, FAR * 2.4); camera.up.set(0, 0, 1);
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: (devicePixelRatio >= 1.5 ? 0 : 4) as number }), composer = new EffectComposer(renderer, target), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.5, 0.6), finish = new OutputPass();
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(finish);
  const cx = map.width / 2, cy = map.height / 2, perFoot = unitsPerFoot(kmPerUnit(map)), uniforms = landUniforms(), { pixel } = uniforms;

  // ---- The sky, painted behind everything from the real height and direction of the sun ----
  const skyShape = new THREE.PlaneGeometry(2, 2);
  const skyMaterial = new THREE.ShaderMaterial({ vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, depthTest: false, depthWrite: false, uniforms: {
    unproject: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() }, sun: { value: new THREE.Vector3() }, strength: { value: 1 }, sink: { value: 0.1 },
    top: { value: new THREE.Vector3() }, middle: { value: new THREE.Vector3() }, horizon: { value: new THREE.Vector3() }, below: { value: new THREE.Vector3() }, glow: { value: new THREE.Vector3() },
  } });
  const sky = new THREE.Mesh(skyShape, skyMaterial); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

  // ---- The ground, and a light with a beam at every town that has a census count ----
  const land = await groundOfLight({ THREE, map, grid, perFoot, uniforms, turns: true }); scene.add(land.solid, land.points);
  const lit = towns.filter(town => (town[5] ?? 0) > 0).sort((a, b) => b[5]! - a[5]!).map(([, , , lon, lat, people]) => { const [x, y] = drawn(map, lon, lat); return { lon, lat, people: people!, x: x - cx, y: cy - y, z: land.z(x, y), sides: people! > 20000 ? [-0.5, -0.25, 0, 0.25, 0.5] : people! > 2500 ? [-0.15, 0.15] : [0] }; });
  const people = lights(THREE, lit.length, pixel), beamAt = lit.flatMap(({ x, y, z, people: count, sides }) => sides.flatMap(side => [x + side, y, z, x + side, y, z + Math.sqrt(count) * 0.26 + 1.5]));
  const beams = threads(THREE, beamAt, beamAt.map(() => 0)); scene.add(people.points, beams.lines);
  // Each town flares as the light reaches it.
  lit.forEach((town, i) => { people.array("position").set([town.x, town.y, town.z + 1.6], i * 3); people.array("born")[i] = ((EAST - town.x) / (EAST - WEST)) * CROSS; people.array("size")[i] = 2.2 + Math.sqrt(town.people) / 42; });

  // ---- Rivers, and the gauges on them as they last reported ----
  let flowing: ReturnType<typeof threads> | null = null, reported: readonly Gauge[] = [];
  const water = lights(THREE, 400, pixel); water.points.visible = false; scene.add(water.points);
  const rivers = (value: Rivers) => {
    if (disposed || flowing) return; const at: number[] = [], tint: number[] = [];
    for (const river of value.rivers) { const strength = (river.order - 4) / 4; for (const line of river.lines) for (let i = 1; i < line.length; i++) {
      const [ax, ay] = drawn(map, ...line[i - 1]), [bx, by] = drawn(map, ...line[i]), parts = Math.max(1, Math.ceil(Math.hypot(ax - bx, ay - by) / 1.5));
      for (let j = 0; j < parts; j++) for (const share of [j / parts, (j + 1) / parts]) { const x = ax + (bx - ax) * share, y = ay + (by - ay) * share; at.push(x - cx, cy - y, land.z(x, y) + 0.7); tint.push(0.2 * strength, strength, 1.15 * strength); }
    } }
    flowing = threads(THREE, at, tint); scene.add(flowing.lines); wake();
  };
  const paintGauges = (gauges: readonly Gauge[]) => {
    if (gauges === reported) return; reported = gauges; water.points.visible = gauges.length > 0; water.points.geometry.setDrawRange(0, Math.min(400, gauges.length));
    gauges.slice(0, 400).forEach((gauge, i) => { const [x, y] = drawn(map, gauge.lon, gauge.lat); water.array("position").set([x - cx, cy - y, land.z(x, y) + 1.4], i * 3); water.array("tint").set([0.35, 1.15, 1.6], i * 3); water.array("size")[i] = gaugeLight(gauge.flow) * 0.32; });
    for (const name of ["position", "tint", "size"]) water.points.geometry.attributes[name].needsUpdate = true;
  };

  // ---- A county's border: faint under the pointer, traced by a running light when chosen ----
  const outlines = new Map<string, ReturnType<typeof outline>>();
  const outline = (fips: string) => {
    const rings = ringsOf(map.counties.find(item => item.fips === fips)!.path), walk = rings.flatMap(ring => ring.map((from, i) => [from, ring[(i + 1) % ring.length]] as const)), whole = walk.reduce((sum, [a, b]) => sum + Math.hypot(a[0] - b[0], a[1] - b[1]), 0), at: number[] = [], along: number[] = []; let gone = 0;
    for (const [a, b] of walk) { const far = Math.hypot(a[0] - b[0], a[1] - b[1]), parts = Math.max(1, Math.ceil(far / 0.5));
      for (let j = 0; j < parts; j++) for (let k = 0; k < 4; k++) for (const share of [j / parts, (j + 1) / parts]) { const x = a[0] + (b[0] - a[0]) * share, y = a[1] + (b[1] - a[1]) * share; at.push(x - cx, cy - y, land.z(x, y) + 0.4 + k * 0.14); along.push((gone + far * share) / whole); } gone += far; }
    const shape = new THREE.BufferGeometry(); shape.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); shape.setAttribute("along", new THREE.Float32BufferAttribute(along, 1));
    const material = new THREE.ShaderMaterial({ uniforms: { trace: { value: 0 }, force: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: "attribute float along; varying float where; void main() { where = along; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "varying float where; uniform float trace, force; void main() { float behind = trace - where; if (behind < 0.0) discard; gl_FragColor = vec4(vec3(1.0, 0.72, 0.34) * force * (0.5 + 6.0 * exp(-behind * 40.0) * step(trace, 1.02)), 1.0); }" });
    const line = new THREE.LineSegments(shape, material); line.frustumCulled = false; line.renderOrder = 5; line.visible = false; scene.add(line);
    const xs = rings.flat().map(p => p[0]), ys = rings.flat().map(p => p[1]), left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
    return { line, material, middle: [(left + right) / 2 - cx, cy - (top + bottom) / 2] as const, size: Math.max(right - left, bottom - top) / 88, floor: zOf(countyHeights(grid, rings).low, perFoot), dispose: () => { shape.dispose(); material.dispose(); } };
  };
  const outlined = (fips: string) => { let own = outlines.get(fips); if (!own) outlines.set(fips, own = outline(fips)); return own; };

  // ---- Stars and the moon ----
  let stars: PointCloud | null = null, catalog: NightSkyCatalog["stars"] = [], starsAsked = false;
  const askStars = () => {
    if (starsAsked) return;
    starsAsked = true;
    void import("../night-sky-catalog.json").then(file => {
      if (disposed) return;
      catalog = (file.default as unknown as NightSkyCatalog).stars;
      const made = pointCloud(THREE, catalog.length / 4, STAR_FRAGMENT); scene.add(made.points); made.points.renderOrder = -5; made.material.depthTest = false;
      for (let i = 0; i < catalog.length / 4; i++) {
        const { size, brightness } = starAppearance(catalog[i * 4 + 2]!);
        made.array("tint").set(starColor(catalog[i * 4 + 3]).map(value => value * brightness), i * 3); made.array("size")[i] = size * 1.9;
      }
      stars = made; sized = 0; resize(); lastSky = NaN; wake();
    }).catch(() => { /* The night is still a night without its stars. */ });
  };
  const moonPaint = document.createElement("canvas"); moonPaint.width = moonPaint.height = 128;
  const moonTexture = new THREE.CanvasTexture(moonPaint), moonMaterial = new THREE.SpriteMaterial({ map: moonTexture, transparent: true, depthTest: false, depthWrite: false });
  const moon = new THREE.Sprite(moonMaterial); moon.renderOrder = -4; moon.scale.setScalar(FAR * 0.034); moon.visible = false; scene.add(moon);
  const paintMoon = (fraction: number, waxing: boolean) => {
    const m = moonPaint.getContext("2d")!; m.clearRect(0, 0, 128, 128);
    const halo = m.createRadialGradient(64, 64, 26, 64, 64, 64); halo.addColorStop(0, `rgba(220, 230, 255, ${0.3 * fraction})`); halo.addColorStop(1, "rgba(220, 230, 255, 0)"); m.fillStyle = halo; m.fillRect(0, 0, 128, 128);
    m.fillStyle = "rgba(150, 165, 200, 0.2)"; m.beginPath(); m.arc(64, 64, 28, 0, 7); m.fill();
    m.fillStyle = "#f4efe0"; m.beginPath(); m.arc(64, 64, 28, waxing ? -Math.PI / 2 : Math.PI / 2, waxing ? Math.PI / 2 : Math.PI * 1.5);
    m.ellipse(64, 64, Math.abs(1 - 2 * fraction) * 28, 28, 0, waxing ? Math.PI / 2 : -Math.PI / 2, waxing ? -Math.PI / 2 : Math.PI / 2, fraction < 0.5); m.fill();
    moonTexture.needsUpdate = true;
  };

  // ---- Movement ----
  type View = readonly [at: Vec, to: Vec, wide: number, shift: number, side: number];
  let current: ArriveState | null = null, frameId = 0, last = 0, disposed = false, sized = 0, lastSky = NaN, size = { width: 1, height: 1 }, started = false, detail = 0, paced = 0, frames = 0;
  let daylight = 0, opened = reduced ? 99 : 0, chosen: string | null = null, traced = 0;
  const mix = { close: 0, glide: reduced ? 1 : 0, dark: 0 };
  const mix3 = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mixView = (a: View, b: View, t: number): View => [mix3(a[0], b[0], t), mix3(a[1], b[1], t), a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t, a[4] + (b[4] - a[4]) * t];
  const soft = (t: number) => t * t * (3 - 2 * t);
  /** The whole state, first from a step back and then from low over the land. `shift` and `side` move it out from under the words. */
  const wide = (): readonly [View, View] => {
    if (size.width < size.height * 0.8) { const k = Math.max(0.62, Math.min(1.2, (0.5 * size.height) / size.width)); return [[[120 * k, -1090 * k, 1600 * k], [0, 0, 0], 66, 0.06, 0], [[24 * k, -1010 * k, 1520 * k], [0, 0, 0], 66, 0.06, 0]]; }
    if (size.height < 560 && size.width >= 600) return [[[140, -1000, 740], [0, 0, 0], 50, 0.02, 0.25], [[24, -980, 660], [0, 0, 0], 50, 0.02, 0.25]];
    return [[[150, -830, 670], [0, 0, 0], 46, 0.17, 0], [[24, -810, 560], [0, 0, 0], 46, 0.17, 0]];
  };
  const countyView = (fips: string): View => {
    const own = outlined(fips), r = CHOSEN_VIEW, tall = size.width < size.height, low = size.height < 560 && size.width >= 600, k = own.size * (tall ? 1.6 : 1), [mx, my] = own.middle;
    return [[mx + r.x * k, my + r.y * k, own.floor + r.z * k], [mx, my, own.floor + r.look * own.size], 46, low ? 0 : 0.2, low ? 0.24 : 0];
  };
  let from: View | null = null, view: View | null = null;
  const place = () => {
    const [back, near] = wide(), whole = mixView(back, near, soft(mix.glide)); view = chosen ? mixView(from ?? whole, countyView(chosen), soft(mix.close)) : from && mix.close < 1 ? mixView(from, whole, soft(mix.close)) : whole;
    const [at, to, fov, shift, side] = view, tall = size.width < size.height; camera.fov = chosen && tall ? fov * (1 + 0.24 * soft(mix.close)) : fov; camera.aspect = size.width / size.height;
    camera.setViewOffset(size.width, size.height, -size.width * side, -size.height * shift, size.width, size.height);
    let z = at[2]; if (Math.abs(at[0]) < cx && Math.abs(at[1]) < cy) z = Math.max(z, land.z(at[0] + cx, cy - at[1]) + 5);
    camera.position.set(at[0], at[1], z); camera.lookAt(...to); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    const reach = Math.max(620, Math.hypot(at[0] - to[0], at[1] - to[1], z - to[2]) * 1.5); uniforms.reach.value = reach; for (const item of [people, beams, water, flowing]) if (item) item.material.uniforms.reach.value = Math.max(900, reach * 1.2);
    const { unproject, eye } = skyMaterial.uniforms;
    (eye.value as InstanceType<typeof THREE.Vector3>).copy(camera.position); (unproject.value as InstanceType<typeof THREE.Matrix4>).multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
  };
  const light = (ms: number) => {
    const sun = sunFrom(ms), day = Math.max(0, Math.min(1, (sun.altitude - 2) / 14)), colors = skyAt(sun.altitude), use = skyMaterial.uniforms, set = (name: string, value: readonly number[]) => (use[name].value as InstanceType<typeof THREE.Vector3>).set(value[0], value[1], value[2]);
    for (const name of ["top", "middle", "horizon", "below"] as const) set(name, colors[name]);
    set("glow", colors.sun); set("sun", sun.direction); use.strength.value = Math.max(0, Math.min(1, (sun.altitude + 14) / 12)) * (1 - 0.6 * Math.max(0, Math.min(1, sun.altitude / 40)));
    const moonAt = moonPosition(ms), toMoon = towards(moonAt.ra, moonAt.dec, ms, KANSAS_CENTRE.lon, KANSAS_CENTRE.lat), moonUp = altitudeOf(toMoon), dark = starsOut(sun.altitude), phase = moonIllumination(ms);
    // The land is lit from the side the sun is on, and from the moon's side once the moon is the brighter one. The strength is for seeing.
    const moonlit = sun.altitude < -8 && moonUp > 2, way = moonlit ? toMoon : sun.direction, across = Math.hypot(way[0], way[1]) || 1;
    daylight = day; uniforms.toLight.value = { x: way[0] / across, y: way[1] / across };
    const warm = 1 - Math.min(1, Math.abs(sun.altitude - 2) / 14); uniforms.tone.value = { x: 1.05 + 1.35 * day + 0.2 * warm, y: 1.1 + 1.35 * day - 0.12 * warm, z: 1.6 + 0.7 * day - 0.5 * warm };
    moon.visible = moonUp > 0; moon.position.set(toMoon[0], toMoon[1], toMoon[2]).multiplyScalar(FAR); moonMaterial.opacity = 0.35 + 0.65 * dark; paintMoon(phase.fraction, phase.waxing);
    if (sun.altitude < -3) askStars();
    if (stars) {
      stars.points.visible = dark > 0.01;
      if (dark > 0.01) {
        const toFixed = equatorialToEarthFixed(greenwichSiderealDegrees(ms)), toLocal = earthFixedToLocal(KANSAS_CENTRE.lon, KANSAS_CENTRE.lat), spot = stars.array("position"), power = stars.array("power");
        for (let i = 0; i < power.length; i++) {
          const [e, n, u] = transform3(toLocal, transform3(toFixed, equatorialVector(catalog[i * 4]!, catalog[i * 4 + 1]!)));
          spot[i * 3] = e * FAR; spot[i * 3 + 1] = n * FAR; spot[i * 3 + 2] = u * FAR; power[i] = dark * 1.5 * Math.max(0, Math.min(1, u * 12));
        }
        stars.shape.attributes.position.needsUpdate = stars.shape.attributes.power.needsUpdate = true;
      }
    }
    // Each town's light comes up when the sun has set at that town. By day it is low.
    const tint = people.array("tint"), rope = beams.lines.geometry.attributes.tint; let n = 0;
    lit.forEach((town, i) => { const power = 0.42 + 0.58 * lightsOn(sunFrom(ms, town.lon, town.lat).altitude); tint.set([1.5 * power, 0.98 * power, 0.42 * power], i * 3); for (let j = 0; j < town.sides.length; j++) { (rope.array as Float32Array).set([1.3 * power, 0.78 * power, 0.3 * power, 0, 0, 0], n); n += 6; } });
    people.points.geometry.attributes.tint.needsUpdate = rope.needsUpdate = true;
  };
  const point = new THREE.Vector3();
  const seen = (x: number, y: number, z: number): Spot => { point.set(x, y, z).project(camera); return { x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height, shown: point.z < 1 && Math.abs(point.x) < 0.98 && Math.abs(point.y) < 0.98 }; };
  const draw = (now: number) => {
    frameId = 0;
    if (disposed || !current) return;
    const elapsed = last ? now - last : 0, /* few frames still keep time */ seconds = Math.min(detail > 1 ? 0.4 : 0.1, elapsed / 1000); last = now;
    // A device that cannot keep up draws fewer pixels and fewer points of ground, never fewer records.
    if (elapsed > 0 && elapsed < 4000) { paced += elapsed; frames++; }
    if (frames === 8 || paced > 1200) { if (paced / frames > 34 && detail < 2) { detail++; land.share([1, 0.5, 0.25][detail]); resize(); } paced = frames = 0; }
    let moving = false; const run = (value: number, by: number) => { if (reduced) return 1; const next = Math.min(1, value + seconds / by); if (next < 1) moving = true; return next; };
    if (started) { if (opened < CROSS + 1.2) { opened += seconds; moving = true; } mix.glide = run(mix.glide, 6); }
    if (current.picked !== chosen) { from = started && !reduced ? view : null; if (chosen) outlined(chosen).line.visible = false; chosen = current.picked; mix.close = reduced ? 1 : 0; traced = 0; }
    if (chosen || from) mix.close = run(mix.close, chosen ? 2 : 1.4);
    const crossed = Math.min(1, opened / CROSS); uniforms.front.value = crossed >= 1 ? -1e4 : EAST + (WEST - EAST) * crossed; uniforms.asleep.value = 0.3; uniforms.crest.value = crossed >= 1 ? 0 : 1.5; people.material.uniforms.clock.value = opened >= CROSS + 1.2 ? 1e9 : opened || -1; beams.material.uniforms.front.value = uniforms.front.value; if (flowing) flowing.material.uniforms.front.value = uniforms.front.value;
    const wanted = chosen ? 1 : 0; if (reduced) mix.dark = wanted; else if (Math.abs(wanted - mix.dark) > 0.004) { mix.dark += (wanted - mix.dark) * (1 - Math.exp(-seconds * 2.4)); moving = true; } else mix.dark = wanted;
    uniforms.dim.value = 1 - 0.84 * mix.dark; uniforms.bright.value = 1 + (0.95 - 0.75 * daylight) * mix.dark; uniforms.own.value = chosen ? map.counties.findIndex(item => item.fips === chosen) + 1 : 0;
    people.material.uniforms.dim.value = beams.material.uniforms.dim.value = 1 - 0.6 * mix.dark; if (flowing) flowing.material.uniforms.dim.value = 1 - 0.62 * mix.dark; water.material.uniforms.dim.value = (1 - 0.6 * mix.dark) * Math.min(1, Math.max(0, opened - 2.6));
    if (chosen) { const { line, material } = outlined(chosen); if (traced < 1) traced = mix.close > 0.35 || reduced ? run(traced, 1.3) : (moving = true, 0); line.visible = true; material.uniforms.trace.value = traced * 1.05; material.uniforms.force.value = 1; }
    for (const [fips, { line, material }] of outlines) if (fips !== chosen) { line.visible = fips === current.hover; material.uniforms.trace.value = 1.05; material.uniforms.force.value = 0.7; }
    if (current.hover && current.hover !== chosen) { const { line, material } = outlined(current.hover); line.visible = true; material.uniforms.trace.value = 1.05; material.uniforms.force.value = 0.7; }
    if (lastSky !== current.ms) { light(current.ms); lastSky = current.ms; }
    if (!started) { started = true; if (!reduced) moving = true; } place(); composer.render();
    onPlace(current.names.map(({ lon, lat }) => { const [x, y] = drawn(map, lon, lat), spot = seen(x - cx, cy - y, land.z(x, y) + 3); return { ...spot, shown: spot.shown && !chosen && EAST + (WEST - EAST) * crossed < x - cx }; }));
    if (moving) wake(); else last = 0;
  };
  const wake = () => { if (!frameId && !disposed) frameId = requestAnimationFrame(draw); };
  const show = (next: ArriveState) => { current = next; paintGauges(next.gauges); wake(); };

  const ray = new THREE.Vector3();
  const countyAt = (event: MouseEvent) => {
    const box = canvas.getBoundingClientRect(); ray.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2, 0.5).unproject(camera).sub(camera.position).normalize(); const { x, y, z } = camera.position;
    for (let far = 20; far < 1600; far += 1.5) { const px = x + ray.x * far + cx, py = cy - y - ray.y * far; if (z + ray.z * far > 90) continue; const fips = land.countyAt(px, py); if (fips && z + ray.z * far <= zOf(feetAt(grid, px, py), perFoot)) return fips; }
    return null;
  };
  const move = (event: PointerEvent) => { if (event.pointerType !== "touch") { const fips = countyAt(event); canvas.style.cursor = fips ? "pointer" : ""; onHover(fips, event.clientX, event.clientY); } };
  const leave = () => onHover(null, 0, 0), click = (event: MouseEvent) => { const fips = countyAt(event); if (fips) onPick(fips); };
  // A lost graphics context leaves a blank canvas: hand back to the flat map instead.
  const lost = (event: Event) => { event.preventDefault(); if (!disposed) onLost(); };
  canvas.addEventListener("pointermove", move); canvas.addEventListener("pointerleave", leave); canvas.addEventListener("click", click); canvas.addEventListener("webglcontextlost", lost);
  const resize = () => {
    size = { width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight) };
    const ratio = Math.max(0.75, Math.min(devicePixelRatio, size.width < 700 ? 1.75 : 2) * [1, 0.72, 0.5][detail]), key = size.width * 1e5 + size.height + ratio / 10;
    if (key !== sized) { sized = key; renderer.setPixelRatio(ratio); renderer.setSize(size.width, size.height); composer.setPixelRatio(ratio); composer.setSize(size.width, size.height); pixel.value = ratio; }
    if (stars) stars.material.uniforms.scale.value = ratio * (size.width < 700 ? 0.8 : 1);
    wake();
  };
  const watcher = new ResizeObserver(resize); watcher.observe(host); host.append(canvas); resize();
  return { show, rivers, dispose: () => {
    disposed = true; cancelAnimationFrame(frameId); watcher.disconnect();
    canvas.removeEventListener("pointermove", move); canvas.removeEventListener("pointerleave", leave); canvas.removeEventListener("click", click); canvas.removeEventListener("webglcontextlost", lost);
    for (const item of [skyShape, skyMaterial, land, people, beams, water, flowing, stars, moonTexture, moonMaterial, bloom, finish, target, composer, ...outlines.values()]) item?.dispose();
    renderer.dispose(); canvas.remove();
  } };
}
