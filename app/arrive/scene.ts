// The 3D Kansas of the opening view: one solid block of land on the page's own sky. It starts as exactly the finished
// picture that was on screen before it. Then light crosses the land from the east, the rivers and towns follow, and it is
// still. The light comes from the side the sun or moon is really on. Choosing a county flies down to it and traces its
// border, and ends at the place its own page starts from. It draws only while something is moving.
import { altitudeOf, drawn, gaugeLight, KANSAS_CENTRE, lightsOn, openingSky, sunFrom, towards, type ArriveMap, type Gauge, type Town } from "../arrive-model";
import { countyHeights, LAND_STRETCH, ringsOf, unitsPerFoot, unpackHeights, zOf, type Grid } from "../light-table-ground";
import { kmPerUnit, type Rivers } from "../light-table-model";
import { filling, NEAREST, held as heldAt, isStraight, keptIn, settled, STRAIGHT, turnedEye, zoomedAt, type Held, type Step, stepped } from "./hold";
import { moonPosition } from "../moon";
import edgePoints from "./edge.generated.json";
import { CUT_FRAMES, FRAMES, OPENING_STRETCH, seenFrom, type FrameShape, type Vec } from "./frame";
import { prairie, WHOLE } from "./prairie";
import { skyCanvas } from "./sky";
import { windArrow, type Warnings, type Wind } from "./weather";
import type { Track } from "./tornadoes";

/** A name that stands on the land, with its temperature when one was measured. */
export type Named = Readonly<{ id: string; lon: number; lat: number }>;
export type Tracks = Readonly<{ key: string; list: readonly Track[] }>;
export type ArriveState = Readonly<{ ms: number; picked: string | null; /** A second county, being compared. */ other: string | null; hover: string | null; /** Counties outlined without being pointed at: the places of a story. */ marked?: readonly string[]; names: readonly Named[]; gauges: readonly Gauge[]; /** What the land shows: nothing but itself, or a topic's colors. */ paint: Paint | null; /** The weather now: the radar's picture, the wind and the alerts. */ weather: Weather | null; /** One year's tornado paths. */ tracks: Tracks | null; /** The cut through the ground: where it lies on the drawing, and its logs as a picture (null while they load). */ cut: Cut | null; rivers: boolean; lights: boolean; /** The card covers the right side, or the foot on a phone. */ card: boolean }>;
export type Cut = Readonly<{ y: number; picture: HTMLCanvasElement | null }>;
export type Weather = Readonly<{ rain: HTMLCanvasElement | null; winds: readonly Wind[]; warnings: Warnings }>;
export type Paint = Readonly<{ key: string; fills: Readonly<Record<string, string>>; shapes: readonly { path: string; fill: string }[] | null; blank: string }>;
const NONE: readonly string[] = [];
export type ArriveScene = Readonly<{ show: (state: ArriveState) => void; rivers: (records: Rivers) => void; /** What is on screen now, as an image address. */ picture: () => string; /** A turn or a move asked for with a button. */ hold: (step: Step) => void; /** The chosen county fills its space, or the whole state comes back. */ fill: (on: boolean) => void; dispose: () => void }>;
export type Spot = Readonly<{ x: number; y: number; shown: boolean }>;
/** For names that only appear close up: where a place stands on the screen, and how many pixels one unit of the drawing takes. */
export type Near = Readonly<{ near: number; scale: number; ready: boolean; where: (lon: number, lat: number) => Spot; /** The west edge of the cut at the ground and at 100, 200 and 300 feet down, while the cut can be seen. */ depths: readonly Spot[] | null }>;
export type FinerFile = GroundFile & Readonly<{ x: number; y: number }>;
type GroundFile = Readonly<{ href: string; step: number; width: number; height: number }>;
type Options = Readonly<{
  host: HTMLElement; /** The box on the page the state fills. */ frame: HTMLElement; map: ArriveMap; towns: readonly Town[]; ground: GroundFile; reduced: boolean;
  /** A place on the cut, in the drawing's units from the west, was pointed at or tapped. */ onCut: (place: number | null, x: number, y: number, tapped: boolean) => void;
  onPick: (fips: string) => void; onHover: (fips: string | null, x: number, y: number) => void; onPlace: (names: readonly Spot[], near: Near) => void; /** Where a county's own finer heights are. */ finer: (fips: string) => Promise<FinerFile>; onLost: () => void;
  /** The space on the page that nothing else uses, from the corner of the host. The cut fills it. */ space: () => Readonly<{ left: number; top: number; right: number; bottom: number }>;
  /** The land was turned or brought closer, or is back as it was. */ onHold: (now: { moved: boolean; close: boolean; full: boolean }) => void; /** The page belongs to another site, whose own scrolling comes first. */ embedded: boolean;
}>;

/** The one movement, in seconds from the start: light over the land, then the rivers, then the towns, then names and readings. */
export const BEATS = { light: [0, 2], rivers: [1.2, 2.5], towns: [2, 3.2], names: 3.1, end: 4 } as const;
/** How much of its light the land has before the movement: enough for the first picture to be worth looking at alone. */
const ASLEEP = 0.64, EAST = 640, WEST = -640, FLY = OPENING_STRETCH / LAND_STRETCH;
const clamp = (value: number) => Math.min(1, Math.max(0, value)), soft = (t: number) => t * t * (3 - 2 * t), during = (t: number, [from, to]: readonly [number, number]) => soft(clamp((t - from) / (to - from)));

export async function startArrive({ host, frame, map, towns, ground, reduced, onCut, onPick, onHover, onPlace, onLost, onHold, embedded, finer, space }: Options): Promise<ArriveScene> {
  const [THREE, bytes] = await Promise.all([import("three"), fetch(ground.href).then(response => { if (!response.ok) throw new Error("The ground file did not load."); return response.arrayBuffer(); })]);
  const grid: Grid = { x: 0, y: 0, step: ground.step, width: ground.width, height: ground.height, feet: unpackHeights(new Uint8Array(bytes), ground.width, ground.height) };
  // The page's own sky shows through wherever there is no land.
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" }), canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true"); renderer.setClearColor(0x000000, 0); renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 1, 6000); camera.up.set(0, 0, 1);
  const cx = map.width / 2, cy = map.height / 2, perFoot = unitsPerFoot(kmPerUnit(map)), pixel = { value: 1 }, edge = edgePoints as unknown as readonly (readonly [number, number])[];
  const shapeNow = (): FrameShape => host.clientWidth < host.clientHeight * 0.8 ? "tall" : "wide"; let shape = shapeNow();

  const homes = towns.filter(town => (town[5] ?? 0) > 0).map(([, , , lon, lat, count]) => { const [x, y] = drawn(map, lon, lat); return { x, y, people: count! }; });
  const land = await prairie({ THREE, map, grid, edge, homes, perFoot, small: Math.min(host.clientWidth, host.clientHeight) < 700 }), { uniforms } = land; scene.add(...land.parts); land.stretch(FLY, FRAMES[shape].thick);
  const tall = uniforms.tall;

  // ---- River gauges as they last reported ----
  let watered = false, reported: readonly Gauge[] = [];
  const rivers = (value: Rivers) => { if (disposed || watered) return; watered = true; land.draw(value); if (!reduced) riversFrom = Math.max(BEATS.rivers[0], opened); wake(); };
  const MOST = 400, dots = new THREE.BufferGeometry(); dots.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MOST * 3), 3)); dots.setAttribute("size", new THREE.BufferAttribute(new Float32Array(MOST), 1));
  const dotMaterial = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { tall, pixel, force: { value: 0 } }, vertexShader: "attribute float size; uniform float tall, pixel; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy, position.z * tall + 1.2, 1.0); gl_PointSize = size * pixel; }",
    fragmentShader: "uniform float force; void main() { float r = length(gl_PointCoord - 0.5) * 2.0, whole = smoothstep(1.0, 0.8, r); if (whole <= 0.0) discard; gl_FragColor = vec4(mix(vec3(0.80, 0.95, 1.0), vec3(0.05, 0.27, 0.46), smoothstep(0.52, 0.66, r)), whole * force); }" });
  const gaugeDots = new THREE.Points(dots, dotMaterial); gaugeDots.frustumCulled = false; gaugeDots.renderOrder = 3; gaugeDots.visible = false; scene.add(gaugeDots);
  const paintGauges = (gauges: readonly Gauge[]) => {
    if (gauges === reported) return; reported = gauges; gaugeDots.visible = gauges.length > 0; dots.setDrawRange(0, Math.min(MOST, gauges.length)); const at = dots.attributes.position.array as Float32Array, size = dots.attributes.size.array as Float32Array;
    gauges.slice(0, MOST).forEach((gauge, i) => { const [x, y] = drawn(map, gauge.lon, gauge.lat); at.set([x - cx, cy - y, land.z(x, y) / tall.value], i * 3); size[i] = (2 + gaugeLight(gauge.flow) * 0.42) * Math.max(0.6, Math.min(1, frame.clientWidth / 900)); }); dots.attributes.position.needsUpdate = dots.attributes.size.needsUpdate = true;
  };

  // ---- The wind at the airports: arrows that lie on the land and turn with it ----
  const MOST_WINDS = 60, CORNERS = 9, blown = new THREE.BufferGeometry(); for (const name of ["position", "tone"]) blown.setAttribute(name, new THREE.BufferAttribute(new Float32Array(MOST_WINDS * CORNERS * 2 * (name === "tone" ? 1 : 3)), name === "tone" ? 1 : 3));
  const windMaterial = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, uniforms: { tall, force: { value: 0 } }, vertexShader: "attribute float tone; uniform float tall; varying float light; void main() { light = tone; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy, position.z * tall + 2.0, 1.0); }", fragmentShader: "varying float light; uniform float force; void main() { gl_FragColor = vec4(mix(vec3(0.04, 0.08, 0.15), vec3(1.0), light), force * mix(0.72, 1.0, light)); }" });
  const arrows = new THREE.Mesh(blown, windMaterial); arrows.frustumCulled = false; arrows.renderOrder = 4; arrows.visible = false; scene.add(arrows); let winds: readonly Wind[] | null = null, signed: Warnings | Tracks | null = null, rained: HTMLCanvasElement | null = null;
  const paintWinds = (list: readonly Wind[]) => {
    if (list === winds) return; winds = list; const at: number[] = [], tone: number[] = [], scale = shape === "tall" ? 3 : 1.6;
    for (const light of [0, 1]) for (const wind of list.slice(0, MOST_WINDS)) { const [x, y] = drawn(map, wind.lon, wind.lat); for (const [dx, dy] of windArrow(wind, scale, light ? 0 : 1)) { at.push(x + dx - cx, cy - y - dy, land.z(x, y) / tall.value); tone.push(light); } }
    (blown.attributes.position.array as Float32Array).set(at); (blown.attributes.tone.array as Float32Array).set(tone); blown.setDrawRange(0, tone.length); blown.attributes.position.needsUpdate = blown.attributes.tone.needsUpdate = true;
  };

  // ---- A county's border: faint under the pointer, traced by a running light when chosen ----
  const outlines = new Map<string, ReturnType<typeof outline>>();
  const outline = (fips: string) => {
    const rings = ringsOf(map.counties.find(item => item.fips === fips)!.path), walk = rings.flatMap(ring => ring.map((from, i) => [from, ring[(i + 1) % ring.length]] as const)), whole = walk.reduce((sum, [a, b]) => sum + Math.hypot(a[0] - b[0], a[1] - b[1]), 0), at: number[] = [], along: number[] = []; let gone = 0;
    for (const [a, b] of walk) { const far = Math.hypot(a[0] - b[0], a[1] - b[1]), parts = Math.max(1, Math.ceil(far / 0.5));
      for (let j = 0; j < parts; j++) for (let k = 0; k < 4; k++) for (const share of [j / parts, (j + 1) / parts]) { const x = a[0] + (b[0] - a[0]) * share, y = a[1] + (b[1] - a[1]) * share; at.push(x - cx, cy - y, land.z(x, y) / tall.value + 0.4 + k * 0.14); along.push((gone + far * share) / whole); } gone += far; }
    const shape = new THREE.BufferGeometry(); shape.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); shape.setAttribute("along", new THREE.Float32BufferAttribute(along, 1));
    const material = new THREE.ShaderMaterial({ uniforms: { trace: { value: 0 }, force: { value: 1 }, tint: { value: new THREE.Vector3(1, 0.9, 0.66) }, tall, cut: uniforms.cut }, transparent: true, depthWrite: false, vertexShader: `attribute float along; uniform float tall; varying float where, south; void main() { where = along; south = ${cy.toFixed(3)} - position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy, position.z * tall, 1.0); }`,
      fragmentShader: "varying float where, south; uniform float trace, force, cut; uniform vec3 tint; void main() { if (south > cut) discard; float behind = trace - where; if (behind < 0.0) discard; float spark = exp(-behind * 40.0) * step(trace, 1.02); gl_FragColor = vec4(mix(tint, vec3(1.0), spark), force); }" });
    const line = new THREE.LineSegments(shape, material); line.frustumCulled = false; line.renderOrder = 5; line.visible = false; scene.add(line);
    const xs = rings.flat().map(p => p[0]), ys = rings.flat().map(p => p[1]), left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
    return { line, material, corners: rings.flat(), middle: [(left + right) / 2 - cx, cy - (top + bottom) / 2] as const, size: Math.max(right - left, bottom - top) / 88, floor: zOf(countyHeights(grid, rings).low, perFoot), dispose: () => { shape.dispose(); material.dispose(); } };
  };
  const outlined = (fips: string) => { let own = outlines.get(fips); if (!own) outlines.set(fips, own = outline(fips)); return own; };

  const sky = skyCanvas(host, () => { lastSky = NaN; wake(); });

  // ---- Movement ----
  type View = readonly [at: Vec, to: Vec, wide: number, shift: number, side: number];
  let current: ArriveState | null = null, frameId = 0, last = 0, disposed = false, sized = 0, lastSky = NaN, stood = NaN, size = { width: 1, height: 1 }, started = false, detail = 0, paced = 0, frames = 0;
  let opened = reduced ? 99 : 0, riversFrom: number = BEATS.rivers[0], chosen: string | null = null, traced = 0, whole: View | null = null, line = 0, beside = "";
  const mix = { cut: 0, close: 0, dark: 0, paint: 0, turn: 1, rivers: 1, lights: 1, weather: 0, tracks: 0 }; let painted = "", paintedAt = 0, fade = 0.35;
  const mix3 = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mixView = (a: View, b: View, t: number): View => [mix3(a[0], b[0], t), mix3(a[1], b[1], t), a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t, a[4] + (b[4] - a[4]) * t];
  // ---- What a visitor's hand has done to the land: turned, tilted, brought closer, moved ----
  let hand: Held = STRAIGHT, aim: Held = STRAIGHT, touching = false, straight = true, close = false, full = false, filled = 0, box = { x: 0, y: 0, width: 1, /** The state itself as it is turned now, before it is brought closer. */ wide: 1, tall: 1 };
  /** Where the eye stands before the land is turned: lower down while the ground is cut. */
  const eye = (): Vec => mix3(FRAMES[shape].at, CUT_FRAMES[shape].at, mix.cut), stretched = () => { land.stretch(FLY, FRAMES[shape].thick + (CUT_FRAMES[shape].thick - FRAMES[shape].thick) * mix.cut); uniforms.deep.value = CUT_FRAMES[shape].deep * mix.cut; };
  /** How much taller than its usual box a turned state may stand, and still be clear of the words and the controls. */
  const TALLER = { wide: 1.28, tall: 1.25 } as const;
  const reach = (next: Held, now = false) => { aim = keptIn(next, eye(), box.wide, box.tall, most()); if (now || reduced) hand = aim; whole = null; tell(); wake(); };
  const most = () => Math.max(NEAREST, chosen ? filled : 0);
  const tell = () => { const is = isStraight(aim), nearer = aim.near > 1.15, fills = Boolean(chosen) && aim.near > filled * 0.8; if (is !== straight || nearer !== close || fills !== full) { straight = is; close = nearer; full = fills; host.dataset.held = String(!is); onHold({ moved: !is, close, full }); } };
  /** Brought closer already, a newly chosen county comes to the middle of the land's own space. */
  const centre = (fips: string, near = hand.near) => { hand = aim = middleOf(fips, near); whole = null; };
  /** How the land is held when this county stands in the middle, this much closer. It also finds how close the county must come to fill its space. */
  const middleOf = (fips: string, near: number | null): Held => {
    const before = hand; hand = { ...aim, near: 1, x: 0, y: 0 }; stand(countyView(fips)); const own = outlined(fips), [mx, my] = own.middle, at = seen(mx, my, land.z(mx + cx, cy - my)), corners = own.corners.map(([x, y]) => seen(x - cx, cy - y, land.z(x, y))), xs = corners.map(spot => spot.x), ys = corners.map(spot => spot.y);
    filled = filling({ width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }, { width: box.width, height: (box.width / FRAMES[shape].ratio) * TALLER[shape] }); const by = near ?? filled;
    hand = before; return keptIn({ ...aim, near: by, x: (box.x - at.x) * by, y: (box.y - at.y) * by }, eye(), box.wide, box.tall, Math.max(NEAREST, filled));
  };
  const fill = (on: boolean) => { if (!chosen) return; reach(on ? middleOf(chosen, null) : STRAIGHT); };
  // The chosen county's finer heights come when it is brought closer, and only then.
  let fetched = "", finest = ""; const sharpen = () => {
    if (!chosen || aim.near < 2.5 || !watered || fetched === chosen) return; const fips = fetched = chosen;
    void finer(fips).then(async file => { const response = await fetch(file.href); if (!response.ok) throw new Error("The county's ground did not load."); const own = new Uint8Array(await response.arrayBuffer()); if (disposed || chosen !== fips) return; land.finer({ ...file, feet: unpackHeights(own, file.width, file.height) }); finest = fips; wake(); })
      .catch(() => { /* The land stays as it was, a little softer. */ });
  };
  /** The whole state, fitted to its box on the page. `shift` and `side` move it there from the middle of the screen, as shares of the screen. */
  const fitIn = (straight: Vec, middleX: number, middleY: number, usual: number): View => {
    // The cut is deeper than the land alone, so it takes the free space instead of the usual box.
    const free = mix.cut ? space() : null, blend = (a: number, b: number) => a + (b - a) * mix.cut, x = free ? blend(middleX, (free.left + free.right) / 2) : middleX, y = free ? blend(middleY, (free.top + free.bottom) / 2) : middleY, width = free ? blend(usual, free.right - free.left) : usual, high = (usual / FRAMES[shape].ratio) * TALLER[shape];
    const at = turnedEye(straight, hand), own = seenFrom(at, edge.flatMap(([ex, north]): Vec[] => { /* Land that is cut away takes no room. */ const ey = Math.min(north, uniforms.cut.value); return [[ex - cx, cy - ey, land.z(ex, ey)], [ex - cx, cy - ey, uniforms.floor.value]]; })), room = free ? blend(high, free.bottom - free.top) : high;
    // Turned, the state is narrower and deeper, so it is fitted by its height as well. Closer is the same picture, larger.
    const fitted = Math.max((own.right - own.left) / Math.max(1, width), (own.high - own.low) / Math.max(1, room)), slope = fitted / hand.near;
    // Turned by a button, a state moved far to one side may now be narrower, so it is kept in reach here as well.
    box = { x, y, width, wide: (own.right - own.left) / fitted, tall: (own.high - own.low) / fitted }; const moved = keptIn(hand, straight, box.wide, box.tall, most());
    const middle = [(own.left + own.right) / 2 / slope, (own.low + own.high) / 2 / slope];
    return [at, [0, 0, 0], (2 * Math.atan((size.height * slope) / 2) * 180) / Math.PI, (y + moved.y + middle[1] - size.height / 2) / size.height, (x + moved.x - middle[0] - size.width / 2) / size.width];
  };
  const fit = (): View => { const box = frame.getBoundingClientRect(), around = host.getBoundingClientRect(); return fitIn(eye(), box.left - around.left + box.width / 2, box.top - around.top + box.height / 2, box.width); };
  /** One county chosen, or a card without one: the whole state stays in sight beside the card and turns a little toward the county. */
  const countyView = (fips: string | null): View => {
    const mx = fips ? outlined(fips).middle[0] : 0, upright = size.width < size.height, phone = upright && size.width <= 760, short = size.height < 560 && size.width >= 540, at = eye(), turn = (-mx / cx) * 0.18, from: Vec = [-Math.sin(turn) * at[1], Math.cos(turn) * at[1], at[2]], card = upright ? 0 : short ? 324 : 392;
    // Held sideways, a phone has the card on the left. A tablet held upright has room for the land under the card.
    return fitIn(from, (size.width + (short ? card : -card)) / 2, size.height * (phone ? 0.325 : upright ? 0.62 : short ? 0.42 : 0.5), size.width - card - (phone ? 16 : 48));
  };
  let from: View | null = null, view: View | null = null;
  const place = () => {
    whole ??= fit(); const near = soft(mix.close); view = beside ? mixView(from ?? whole, countyView(chosen), near) : from && mix.close < 1 ? mixView(from, whole, near) : whole;
    // On the way down the land grows to the height the county pages draw it at, so the two meet.
    if (tall.value !== FLY) stretched();
    stand(view);
  };
  const stand = ([at, to, fov, shift, side]: View) => {
    camera.fov = fov; camera.aspect = size.width / size.height;
    camera.setViewOffset(size.width, size.height, -size.width * side, -size.height * shift, size.width, size.height);
    let z = at[2]; if (Math.abs(at[0]) < cx && Math.abs(at[1]) < cy) z = Math.max(z, land.z(at[0] + cx, cy - at[1]) + 5);
    camera.position.set(at[0], at[1], z); camera.lookAt(...to); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  };
  const light = (ms: number) => {
    const sun = sunFrom(ms), hour = openingSky(sun.altitude, sun.morning), moonAt = moonPosition(ms), toMoon = towards(moonAt.ra, moonAt.dec, ms, KANSAS_CENTRE.lon, KANSAS_CENTRE.lat);
    // From the side the sun is on, and from the moon's side once the moon is the brighter one. For seeing, the light never falls lower than about 29 degrees.
    const flat = (way: readonly number[]) => { const long = Math.hypot(way[0], way[1]) || 1; return [way[0] / long, way[1] / long]; }, byMoon = altitudeOf(toMoon) > 2 ? soft(clamp((-sun.altitude - 5) / 5)) : 0, [a, b] = flat(sun.direction), [c, d] = flat(toMoon), x = a + (c - a) * byMoon, y = b + (d - b) * byMoon;
    const way = uniforms.toLight.value.set(x, y, Math.max(0.55, Math.tan(Math.max(0, sun.altitude) / 57.3) * Math.hypot(x, y))).normalize(); land.cast(way.x, way.y);
    uniforms.sun.value.fromArray(hour.sun.map(value => value ** 2.2)); uniforms.sky.value.fromArray(hour.sky.map(value => value ** 2.2)); uniforms.power.value = hour.power; uniforms.fill.value = hour.fill;
    // Each town's light comes up when the sun has set there, in the east first. By day it is low.
    uniforms.dusk.value.set(lightsOn(sunFrom(ms, -102, 38.5).altitude), lightsOn(sunFrom(ms, -94.6, 38.5).altitude));
    sky.draw(ms, size.width, size.height, line, Math.min(1.5, devicePixelRatio));
  };
  const point = new THREE.Vector3();
  const seen = (x: number, y: number, z: number): Spot => { point.set(x, y, z).project(camera); return { x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height, shown: point.z < 1 && Math.abs(point.x) < 0.98 && Math.abs(point.y) < 0.98 }; };
  /** The cut faces south, so it is only there for an eye that stands south of it. */
  const facing = () => uniforms.cut.value < WHOLE && camera.position.y < cy - uniforms.cut.value;
  const depths = () => { if (!facing() || mix.cut < 0.97) return null; const y = uniforms.cut.value, [x] = land.ends(); return [0, 1, 2, 3].map(part => seen(x - cx, cy - y, land.z(x, y) - (part / 3) * uniforms.deep.value)); };
  const draw = (now: number) => {
    frameId = 0;
    if (disposed || !current) return;
    const elapsed = last ? now - last : 0, /* few frames still keep time */ seconds = Math.min(detail > 1 ? 0.4 : 0.1, elapsed / 1000); last = now;
    // A device that cannot keep up draws fewer pixels, never fewer records.
    if (elapsed > 0 && elapsed < 4000 && !("__film" in window)) { paced += elapsed; frames++; }
    if (frames === 8 || paced > 1200) { if (paced / frames > 34 && detail < 2) { detail++; resize(); } paced = frames = 0; }
    let moving = false; const run = (value: number, by: number) => { if (reduced) return 1; const next = Math.min(1, value + seconds / by); if (next < 1) moving = true; return next; };
    if (started && opened < BEATS.end + riversFrom - BEATS.rivers[0]) { opened += seconds; moving = true; }
    const next = current.picked ?? (current.card ? "card" : ""); if (next !== beside) { beside = next; from = started && !reduced ? view : null; if (chosen) outlined(chosen).line.visible = false; chosen = current.picked; uniforms.nearOn.value = 0; if (chosen) { land.choose(chosen); const held = aim.near; if (held > 1.02) centre(chosen, held); else middleOf(chosen, 1); } else if (full) { /* A county that filled the view gives the state back when it is closed. */ reach(STRAIGHT); } else if (aim.near > NEAREST) aim = zoomedAt(aim, NEAREST / aim.near, 0, 0); tell(); fetched = finest = ""; mix.close = reduced ? 1 : 0; traced = 0; }
    if (beside || from) mix.close = run(mix.close, beside ? 2 : 1.4);
    if (hand !== aim) { hand = touching ? aim : heldAt(hand, aim, 1 - Math.exp(-seconds * 9)); whole = null; if (settled(hand, aim)) hand = aim = { ...aim, turn: Math.atan2(Math.sin(aim.turn), Math.cos(aim.turn)) }; else moving = true; }
    // Light, then rivers as soon as their file is here, then towns, then names. A chosen county doesn't wait for any of it.
    uniforms.front.value = opened >= BEATS.light[1] ? -1e4 : EAST + (WEST - EAST) * during(opened, BEATS.light); uniforms.asleep.value = ASLEEP; uniforms.rivers.value = watered ? during(opened - riversFrom, [0, BEATS.rivers[1] - BEATS.rivers[0]]) : 0; uniforms.towns.value = during(opened, BEATS.towns);
    const wanted = chosen ? 1 : 0; if (reduced) mix.dark = wanted; else if (Math.abs(wanted - mix.dark) > 0.004) { mix.dark += (wanted - mix.dark) * (1 - Math.exp(-seconds * 2.4)); moving = true; } else mix.dark = wanted;
    if (current.paint && current.paint.key !== painted) { painted = current.paint.key; land.color(current.paint.fills, current.paint.shapes, current.paint.blank); mix.turn = mix.paint > 0.02 && !reduced ? 0 : 1; /* While the years play, one is whole before the next begins. */ fade = Math.min(0.35, Math.max(0.1, (now - paintedAt) / 1000 * 0.8)); paintedAt = now; }
    mix.turn = run(mix.turn, fade); const to = (key: "paint" | "rivers" | "lights" | "weather" | "cut" | "tracks", want: number) => { if (reduced || Math.abs(want - mix[key]) < 0.004) mix[key] = want; else { mix[key] += (want - mix[key]) * (1 - Math.exp(-seconds * 4)); moving = true; } }; to("paint", current.paint ? 1 : 0); to("rivers", current.rivers ? 1 : 0); to("lights", current.lights ? 1 : 0); to("weather", current.weather ? 1 : 0); to("tracks", current.tracks ? 1 : 0); const before = mix.cut; to("cut", current.cut ? 1 : 0); if (before !== mix.cut) { stretched(); whole = null; }
    uniforms.radarOn.value = rained && (current.weather?.rain || !current.weather) ? mix.weather : 0; uniforms.signsOn.value = Math.max(mix.weather, mix.tracks); windMaterial.uniforms.force.value = mix.weather; arrows.visible = mix.weather > 0.01;
    uniforms.painted.value = mix.paint; uniforms.turn.value = mix.turn; uniforms.rivers.value *= mix.rivers; uniforms.towns.value *= mix.lights;
    const plain = 1 - Math.max(mix.paint, mix.weather); uniforms.dim.value = 1 - (0.28 + 0.24 * plain) * mix.dark; uniforms.warmth.value = (mix.dark * plain) / Math.max(1, hand.near * 1.4 - 0.4); dotMaterial.uniforms.force.value = clamp((opened - BEATS.names) / 0.6);
    if (chosen) { const { line, material } = outlined(chosen); if (traced < 1) traced = mix.close > 0.35 || reduced ? run(traced, 1.3) : (moving = true, 0); line.visible = true; material.uniforms.trace.value = traced * 1.05; material.uniforms.force.value = 1; material.uniforms.tint.value.set(1, 0.9, 0.66); }
    if (current.other) outlined(current.other);
    const marked = current.marked ?? NONE; for (const fips of marked) if (fips !== chosen) outlined(fips);
    for (const [fips, { line, material }] of outlines) if (fips !== chosen) { const second = fips === current.other; line.visible = second || fips === current.hover || marked.includes(fips); material.uniforms.trace.value = 1.05; material.uniforms.force.value = second ? 1 : 0.7; material.uniforms.tint.value.set(...second ? [0.56, 0.86, 1] as const : [1, 0.9, 0.66] as const); }
    if (current.hover && current.hover !== chosen) { const { line, material } = outlined(current.hover); line.visible = true; material.uniforms.trace.value = 1.05; material.uniforms.force.value = 0.7; }
    sharpen(); const sharp = chosen && finest === chosen ? 1 : 0; if (reduced || Math.abs(sharp - uniforms.nearOn.value) < 0.01) uniforms.nearOn.value = sharp; else { uniforms.nearOn.value += (sharp - uniforms.nearOn.value) * (1 - Math.exp(-seconds * 5)); moving = true; }
    if (lastSky !== current.ms) { light(current.ms); lastSky = current.ms; }
    if (!started) { started = true; if (!reduced) moving = true; } place(); renderer.render(scene, camera);
    onPlace(current.names.map(({ lon, lat }) => { const [x, y] = drawn(map, lon, lat), spot = seen(x - cx, cy - y, land.z(x, y) + 3); return { ...spot, shown: spot.shown && y <= uniforms.cut.value + 6 && (!beside || mix.close > 0.96) && opened >= BEATS.names }; }), { near: hand.near, scale: (box.width / map.width) * hand.near, ready: opened >= BEATS.names, where: (lon, lat) => { const [x, y] = drawn(map, lon, lat), spot = seen(x - cx, cy - y, land.z(x, y)); return y <= uniforms.cut.value ? spot : { ...spot, shown: false }; }, depths: depths() });
    if (moving) wake(); else last = 0;
  };
  const wake = () => { if (!frameId && !disposed) frameId = requestAnimationFrame(draw); };
  // On a phone the land sits between the words above and the choices below, so its place changes when they do. It glides there.
  const settle = () => { const top = frame.offsetTop; if (top === stood) return; const first = Number.isNaN(stood); stood = top; if (first) return; whole = null; if (!beside) { from = started && !reduced ? view : null; mix.close = 0; } };
  let lined: number | null = null, logged: HTMLCanvasElement | null = null;
  const show = (next: ArriveState) => { current = next; settle();
    const line = next.cut?.y ?? null; if (line !== lined || next.cut && next.cut.picture !== logged) { lined = line; logged = next.cut?.picture ?? null; land.cutAt(line, logged); if (!started && line !== null) { mix.cut = 1; stretched(); } whole = null; } paintGauges(next.gauges); if (next.weather) { const { rain, winds: blowing, warnings } = next.weather; if (rain !== rained) { rained = rain; land.rain(rain); } paintWinds(blowing); if (warnings !== signed) { signed = warnings; land.signs(warnings.named, warnings.shapes); } } else if (next.tracks && next.tracks !== signed) { signed = next.tracks; land.tracks(next.tracks.list); } wake(); };

  const ray = new THREE.Vector3();
  const aimed = (event: MouseEvent) => { const box = canvas.getBoundingClientRect(); ray.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2, 0.5).unproject(camera).sub(camera.position).normalize(); };
  /** Where on the cut a visitor points, in the drawing's units from the west. */
  const cutUnder = (event: MouseEvent): number | null => {
    if (!facing()) return null; aimed(event); if (ray.y < 1e-4) return null; const line = uniforms.cut.value, far = (cy - line - camera.position.y) / ray.y, x = camera.position.x + ray.x * far + cx, z = camera.position.z + ray.z * far, [west, east] = land.ends();
    return x >= west && x <= east && z <= land.z(x, line) && z >= land.z(x, line) - uniforms.deep.value ? x : null;
  };
  const countyAt = (event: MouseEvent) => {
    aimed(event); const { x, y, z } = camera.position;
    // Walk only the stretch where the look can meet the land, however far back the camera stands.
    if (ray.z > -0.02) return null; const from = Math.max(20, (90 - z) / ray.z), until = (zOf(600, perFoot) * tall.value - z) / ray.z;
    for (let far = from; far < until; far += 1.5) { const px = x + ray.x * far + cx, py = cy - y - ray.y * far; const fips = py > uniforms.cut.value ? null : land.countyAt(px, py); if (fips && z + ray.z * far <= land.z(px, py)) return fips; }
    return null;
  };
  // One finger or the mouse turns the land. Once it is closer, the same drag moves it, and two fingers still turn it.
  const fingers = new Map<number, { x: number; y: number }>(); let pressed = { x: 0, y: 0 }, dragged = false;
  const inBox = (x: number, y: number) => { const around = canvas.getBoundingClientRect(); return [x - around.left - box.x, y - around.top - box.y] as const; };
  const down = (event: PointerEvent) => { if (event.button || embedded && event.pointerType === "touch") return; if (!fingers.size) { pressed = { x: event.clientX, y: event.clientY }; dragged = false; } else dragged = true; fingers.set(event.pointerId, { x: event.clientX, y: event.clientY }); /* A press let go outside the land still ends. */ try { canvas.setPointerCapture(event.pointerId); } catch { /* the pointer has gone */ } };
  const drag = (event: PointerEvent) => {
    const was = fingers.get(event.pointerId); if (!was) return; const here = { x: event.clientX, y: event.clientY };
    if (!dragged && Math.hypot(here.x - pressed.x, here.y - pressed.y) < (event.pointerType === "mouse" ? 4 : 9)) return;
    if (!dragged || !touching) { dragged = touching = true; canvas.style.cursor = "grabbing"; leave(); }
    const other = [...fingers].find(([id]) => id !== event.pointerId)?.[1]; fingers.set(event.pointerId, here);
    if (other) {
      const long = (at: { x: number; y: number }) => Math.max(20, Math.hypot(at.x - other.x, at.y - other.y)), way = (at: { x: number; y: number }) => Math.atan2(at.y - other.y, at.x - other.x), twist = way(here) - way(was), [x, y] = inBox((here.x + other.x) / 2, (here.y + other.y) / 2), closer = zoomedAt(aim, long(here) / long(was), x, y, most());
      reach({ ...closer, x: closer.x + (here.x - was.x) / 2, y: closer.y + (here.y - was.y) / 2, turn: closer.turn + Math.atan2(Math.sin(twist), Math.cos(twist)) }, true);
    } else if (aim.near > 1.05) reach({ ...aim, x: aim.x + here.x - was.x, y: aim.y + here.y - was.y }, true);
    else reach({ ...aim, turn: aim.turn - ((here.x - was.x) / Math.max(320, box.width)) * 2.6, tilt: aim.tilt + (here.y - was.y) * 0.004 }, true);
  };
  const up = (event: PointerEvent) => { if (!fingers.delete(event.pointerId)) return; if (!fingers.size) { touching = false; canvas.style.cursor = ""; } };
  const wheel = (event: WheelEvent) => {
    if (embedded) return; const closer = Math.exp(-event.deltaY * (event.deltaMode ? 16 : 1) * (event.ctrlKey ? 0.01 : 0.0016)), [x, y] = inBox(event.clientX, event.clientY);
    // Farther than the whole state there is nothing, so the page may have the wheel back.
    if (closer < 1 && aim.near <= 1 && !event.ctrlKey) return; event.preventDefault(); onHover(null, 0, 0); reach(zoomedAt(aim, closer, x, y, most()));
  };
  const hold = (step: Step) => reach(stepped(aim, step, most()));
  const move = (event: PointerEvent) => { if (event.pointerType === "mouse" && !event.buttons && fingers.size) up(event); if (fingers.size) { drag(event); return; } if (event.pointerType !== "touch") { const on = cutUnder(event), fips = on === null ? countyAt(event) : null; if (uniforms.cut.value < WHOLE) onCut(on, event.clientX, event.clientY, false); if (on !== null) { canvas.style.cursor = "pointer"; onHover(null, 0, 0); return; } canvas.style.cursor = fips ? "pointer" : "grab"; onHover(fips, event.clientX, event.clientY); } };
  const leave = () => { onHover(null, 0, 0); onCut(null, 0, 0, false); }, click = (event: MouseEvent) => { if (dragged) { dragged = false; return; } const on = cutUnder(event); if (on !== null) { onCut(on, event.clientX, event.clientY, true); return; } const fips = countyAt(event); /* The chosen county, tapped again, comes closer. */ if (fips && fips === chosen && !full) fill(true); else if (fips) onPick(fips); };
  // A lost graphics context leaves a blank canvas: hand back to the flat map instead.
  const lost = (event: Event) => { event.preventDefault(); if (!disposed) onLost(); };
  if (!embedded) canvas.style.touchAction = "none"; canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up); canvas.addEventListener("lostpointercapture", up); canvas.addEventListener("wheel", wheel, { passive: false });
  canvas.addEventListener("pointermove", move); canvas.addEventListener("pointerleave", leave); canvas.addEventListener("click", click); canvas.addEventListener("webglcontextlost", lost);
  const resize = () => {
    size = { width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight) }; line = size.height * (parseFloat(getComputedStyle(host).getPropertyValue("--line")) || 52) / 100;
    const ratio = Math.max(0.75, Math.min(devicePixelRatio, 2) * [1, 0.72, 0.5][detail]), key = size.width * 1e5 + size.height + ratio / 10;
    if (key !== sized) { sized = key; renderer.setPixelRatio(ratio); renderer.setSize(size.width, size.height); pixel.value = ratio; if (shape !== shapeNow()) { shape = shapeNow(); winds = null; if (current?.weather) paintWinds(current.weather.winds); reach(STRAIGHT, true); stretched(); } whole = null; lastSky = NaN; stood = frame.offsetTop; }
    wake();
  };
  const watcher = new ResizeObserver(resize); watcher.observe(host); host.append(canvas); resize();
  // The page's sky, then the land, as one picture. The land is drawn again first, because a browser may clear the canvas as soon as it has been shown.
  const picture = () => {
    renderer.render(scene, camera); const flat = document.createElement("canvas"); flat.width = canvas.width; flat.height = canvas.height; const pen = flat.getContext("2d")!, hour = current ? sunFrom(current.ms) : null, { top, middle, horizon, floor } = openingSky(hour?.altitude ?? 30, hour?.morning ?? true), fade = pen.createLinearGradient(0, 0, 0, flat.height), at = line / size.height;
    for (const [stop, color] of [[0, top], [at * 0.76, middle], [at, horizon], [Math.min(1, at + 0.2), floor], [1, floor.map(part => part * 0.72)]] as const) fade.addColorStop(stop, `rgb(${color.map(part => Math.round(part * 255)).join(" ")})`);
    pen.fillStyle = fade; pen.fillRect(0, 0, flat.width, flat.height); pen.drawImage(canvas, 0, 0); return flat.toDataURL("image/jpeg", 0.86);
  };
  return { show, rivers, picture, hold, fill, dispose: () => {
    disposed = true; cancelAnimationFrame(frameId); watcher.disconnect();
    canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointerup", up); canvas.removeEventListener("pointercancel", up); canvas.removeEventListener("lostpointercapture", up); canvas.removeEventListener("wheel", wheel);
    canvas.removeEventListener("pointermove", move); canvas.removeEventListener("pointerleave", leave); canvas.removeEventListener("click", click); canvas.removeEventListener("webglcontextlost", lost);
    for (const item of [sky, land, dots, dotMaterial, blown, windMaterial, ...outlines.values()]) item.dispose();
    renderer.dispose(); canvas.remove();
  } };
}
