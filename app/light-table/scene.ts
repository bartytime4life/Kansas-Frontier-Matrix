// The 3D Light Table: Kansas made of light. Every point of the ground is a measured height, and every other light is one
// record. Pulling lifts the ground over the visitor, who is left among the wells that hang from it and the earthquakes
// below. A chosen county rises by itself. The dark, the glow around a light and the haze far away are the only mood. It
// draws only while something moves, and draws fewer pixels and ground points, never fewer records, on a slow device.
import type { ArriveMap } from "../arrive-model";
import { countyRise, RISE_SECONDS, RISE_STILL, riseView, type CountyLabel, type CountyRise } from "../county-rise-3d";
import { cityLights, townGlow } from "../city-lights";
import { groundOfLight, landUniforms, lights, threads, type GroundOfLight, type Lights } from "../ground-of-light";
import { ringsOf, unitsPerFoot, unpackHeights, type Grid } from "../light-table-ground";
import { USUAL, type Angle } from "../light-table-address";
import { FAIR_MAGNITUDE, momentOf, LAST_YEAR, plainAt, playedAt, PLAY_SECONDS, secondsAt, storySpan, yearAt, type TableStory, type Years } from "../light-table-years";
import { drawn, kmPerUnit, LAYER_IDS, LIFT, liftOf, quakeDepth, threadLength, type Below, type LayerId, type Rivers, type Surface } from "../light-table-model";
import { yearsOfLight, type YearsOfLight } from "./years-3d";

export type GroundFiles = Readonly<{ state: GroundFile; small: GroundFile; counties: Readonly<Record<string, readonly [hash: string, x: number, y: number, width: number, height: number]>>; countyStep: number }>;
type GroundFile = Readonly<{ href: string; step: number; width: number; height: number }>;
export type Touch = Readonly<{ layer: LayerId; index: number }>;
export type TableState = Readonly<{ open: number; focus: LayerId | null; spot: Readonly<{ x: number; y: number }> | null; rise: string | null; turn: number; found: readonly Touch[]; inset: Readonly<{ top: number; right: number; bottom: number; left: number }> }>;
/** Words that stand on the model, at a place on the screen, most important first. */
export type Label = Readonly<{ id: string; kind: CountyLabel["kind"] | "city" | "story"; words: string; note?: string; x: number; y: number; shown: number }>;
export type Risen = Readonly<{ low: number; high: number; lines: number }>;
export type LightTable = Readonly<{ show: (state: TableState) => void; below: (records: Below) => void; rivers: (records: Rivers) => void; sharpen: () => Promise<void>; years: (records: Years) => void; play: (seconds: number, running: boolean) => void; stop: () => void; turn: (yaw: number, tilt: number) => void; closer: (times: number) => void; home: () => void; angle: () => Angle; look: (angle: Angle, keep: boolean) => void; dispose: () => void }>;
type Options = Readonly<{
  host: HTMLElement; map: ArriveMap; surface: Surface; ground: GroundFiles; stories: readonly TableStory[]; reduced: boolean;
  onTouch: (x: number, y: number, light: Touch | null) => void; onHover: (light: Touch | null, x: number, y: number) => void;
  onLayers: (heights: Record<LayerId, number>) => void; onPull: (by: number) => void; onPassed: (layers: number) => void; onUnder: (under: boolean) => void; onLost: () => void;
  onYear: (year: number, seconds: number, running: boolean) => void;
  onLabels: (labels: readonly Label[]) => void; onRisen: (county: Risen | null) => void;
}>;
type Vec = readonly [number, number, number];
type View = readonly [at: Vec, to: Vec, wide: number];

/** Known towns spread over the state, the ones to name first at the front. */
const CITIES = ["Wichita", "Topeka", "Kansas City", "Garden City", "Hays", "Salina", "Dodge City", "Goodland", "Pittsburg", "Liberal", "Manhattan", "Emporia"];
const CHOSEN = "varying vec3 shade; varying float hollow; uniform float dim; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float ring = smoothstep(0.62, 0.72, r) * smoothstep(0.98, 0.86, r), core = smoothstep(0.34, 0.12, r); gl_FragColor = vec4(shade * (ring + core) * dim, 1.0); }";
/** The flight of the pull: over the land, down to it, through it as it lifts, and out below with every layer in sight. */
const FLIGHT: Path = [
  [0, [[330, -300, 150], [20, 0, -6], 54]], [0.3, [[150, -230, 74], [-30, -90, 6], 62]], [0.52, [[60, -205, 30], [-100, -100, 24], 72]], [0.76, [[90, -300, 2], [-90, -120, 40], 78]], [1, [[165, -430, -22], [-28, -110, 24], 72]],
];
const mix3 = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mixView = (a: View, b: View, t: number): View => [mix3(a[0], b[0], t), mix3(a[1], b[1], t), a[2] + (b[2] - a[2]) * t];
type Path = readonly (readonly [number, View])[];
/** The flight through the years, in seconds without the stories: west over the towns, down through the ground as it lifts, among the wells, past the earthquakes, and out. */
const YEARS_FLIGHT: Path = [
  [0, [[478, 70, 32], [380, 40, 12], 58]], [3.4, [[250, -60, 46], [110, -10, 14], 60]], [9.8, [[12, -175, 40], [-130, -100, 22], 70]], [11, [[-20, -190, 8], [-150, -100, 48], 80]], [15, [[-175, -195, 2], [-325, -50, 56], 82]],
  [22, [[120, -350, -14], [-50, -150, 18], 80]], [27, [[190, -345, -30], [0, -150, 0], 74]], [30, [[250, -440, 50], [0, -110, 10], 64]], [34, [[300, -520, 190], [0, -60, 24], 58]],
];
/** The ground lifts in about two seconds as 1960 ends. */
const yearsLift = (seconds: number) => { const x = Math.max(0, Math.min(1, (seconds - 9) / 1.9)) - 1; return LIFT * (1 + 1.9 * x ** 3 + 0.9 * x * x); };
/** How fast a path moves at a stop, given its pace before and after: still where it turns back, so the view never swings past a place it came to show. */
const paceAt = (before: number, after: number) => before * after <= 0 ? 0 : (2 * before * after) / (before + after);
/** A smooth path through the stops, without corners. A steady one never goes beyond a stop. */
function flightAt(open: number, path: Path = FLIGHT, steady = false): View {
  let i = 0; while (i < path.length - 2 && open > path[i + 1][0]) i++;
  const stop = (n: number) => path[Math.max(0, Math.min(path.length - 1, n))], [ta] = stop(i), [tb] = stop(i + 1), span = tb - ta, t = Math.max(0, Math.min(1, (open - ta) / span));
  const at = (read: (view: View) => number) => { const a = read(stop(i)[1]), b = read(stop(i + 1)[1]), pace = (n: number) => (read(stop(n + 1)[1]) - read(stop(n)[1])) / (stop(n + 1)[0] - stop(n)[0]), lead = steady ? (i ? paceAt(pace(i - 1), pace(i)) * span : 0) : i ? ((b - read(stop(i - 1)[1])) / (tb - stop(i - 1)[0])) * span : 0, tail = steady ? (i + 2 < path.length ? paceAt(pace(i), pace(i + 1)) * span : 0) : i + 2 < path.length ? ((read(stop(i + 2)[1]) - a) / (stop(i + 2)[0] - ta)) * span : 0;
    return (2 * t ** 3 - 3 * t * t + 1) * a + (t ** 3 - 2 * t * t + t) * lead + (3 * t * t - 2 * t ** 3) * b + (t ** 3 - t * t) * tail; };
  const vec = (part: 0 | 1): Vec => [at(view => view[part][0]), at(view => view[part][1]), at(view => view[part][2])];
  return [vec(0), vec(1), at(view => view[2])];
}
async function readGrid(file: GroundFile, x = 0, y = 0): Promise<Grid> {
  const response = await fetch(file.href); if (!response.ok) throw new Error("The ground file did not load.");
  return { x, y, step: file.step, width: file.width, height: file.height, feet: unpackHeights(new Uint8Array(await response.arrayBuffer()), file.width, file.height) };
}

export async function startLightTable({ host, map, surface, ground, stories, reduced, onTouch, onHover, onLayers, onPull, onPassed, onUnder, onLost, onYear, onLabels, onRisen }: Options): Promise<LightTable> {
  const [THREE, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, first] = await Promise.all([import("three"), import("three/addons/postprocessing/EffectComposer.js"), import("three/addons/postprocessing/RenderPass.js"), import("three/addons/postprocessing/UnrealBloomPass.js"), import("three/addons/postprocessing/OutputPass.js"), readGrid(ground.small)]);
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" }), canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true"); renderer.setClearColor(0x000000); renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(54, 1, 1, 4000); camera.up.set(0, 0, 1);
  const cx = map.width / 2, cy = map.height / 2, perFoot = unitsPerFoot(kmPerUnit(map)), uniforms = landUniforms(), { pixel } = uniforms;
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: (devicePixelRatio >= 1.5 ? 0 : 4) as number }), composer = new EffectComposer(renderer, target), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.5, 0.6), finish = new OutputPass();
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(finish);

  // ---- Land ----
  const homes = surface.towns.map(([lon, lat, count]) => { const [x, y] = drawn(map, lon, lat); return { x, y, people: count }; });
  let land: GroundOfLight = await groundOfLight({ THREE, map, grid: first, perFoot, uniforms, glow: townGlow(first, homes) }); scene.add(land.solid, land.points);

  // ---- People: one light for every hundred people, lying on the land around their town ----
  const within = (x: number, y: number) => land.countyAt(x, y) !== null, people = cityLights({ THREE, map, homes, ground: land.z, inside: within, pixel, strength: 0.5 });
  const cities = CITIES.flatMap(title => { const town = surface.towns.find(item => item[3] === title); if (!town) return []; const [x, y] = drawn(map, town[0], town[1]); return [[title, x - cx, cy - y, land.z(x, y) + 3] as const]; });
  /** A raised county carries its own towns, so the state's copies under it go dark until it is back. */
  const homeOf = homes.map(({ x, y }) => land.countyAt(x, y)), quiet = (fips: string | null) => people.show(town => fips !== null && homeOf[town] === fips ? 0 : homes[town].people); scene.add(people.points);

  // ---- Rivers, wells and earthquakes arrive after the land is on screen ----
  let wells: Lights | null = null, quakes: Lights | null = null, hanging: ReturnType<typeof threads> | null = null, flowing: ReturnType<typeof threads> | null = null;
  let streams: { name: string; line: [number, number][] }[] = [];
  const rivers = (value: Rivers) => {
    if (disposed || flowing) return; streams = value.rivers.flatMap(river => river.lines.map(line => ({ name: river.name, line: line.map(point => drawn(map, ...point)) })));
    const at: number[] = [], tint: number[] = [];
    for (const river of value.rivers) { const strength = (river.order - 4) / 4; for (const line of river.lines) for (let i = 1; i < line.length; i++) {
      const [ax, ay] = drawn(map, ...line[i - 1]), [bx, by] = drawn(map, ...line[i]), parts = Math.max(1, Math.ceil(Math.hypot(ax - bx, ay - by) / 1.5));
      for (let j = 0; j < parts; j++) for (const share of [j / parts, (j + 1) / parts]) { const x = ax + (bx - ax) * share, y = ay + (by - ay) * share; at.push(x - cx, cy - y, land.z(x, y) + 0.7); tint.push(0.09 * strength, 0.45 * strength, 0.55 * strength); }
    } }
    flowing = threads(THREE, at, tint); scene.add(flowing.lines); wake();
  };
  const below = (value: Below) => {
    if (disposed || wells) return;
    wells = lights(THREE, value.wells.length, pixel); quakes = lights(THREE, value.quakes.length, pixel); const at: number[] = [], tint: number[] = [];
    const spots = value.wells.map(([lon, lat]) => drawn(map, lon, lat));
    value.wells.forEach(([, , feet], i) => {
      const [x, y] = spots[i], top = land.z(x, y), bottom = top - threadLength(map, feet);
      // Where many wells stand close together each is dimmer, so they stay separate threads and not one white patch.
      const crowd = spots.reduce((sum, other) => sum + (Math.hypot(other[0] - x, other[1] - y) < 9 ? 1 : 0), 0), force = Math.min(1, 2.2 / Math.sqrt(crowd));
      at.push(x - cx, cy - y, top, x - cx, cy - y, bottom); tint.push(0.02 * force, 0.06 * force, 0.09 * force, 0.12 * force, 0.5 * force, 0.8 * force);
      wells!.array("position").set([x - cx, cy - y, bottom], i * 3); wells!.array("tint").set([0.4 * force, 1.1 * force, 1.6 * force], i * 3); wells!.array("size")[i] = 1.9;
    });
    value.quakes.forEach(([lon, lat, km, magnitude], i) => {
      const [x, y] = drawn(map, lon, lat); quakes!.array("position").set([x - cx, cy - y, -quakeDepth(map, km)], i * 3); quakes!.array("tint").set([1, 0.17, 0.045], i * 3); quakes!.array("size")[i] = 0.7 + Math.max(0, magnitude) ** 1.8 * 0.3; quakes!.array("ring")[i] = km === 5 ? 1 : 0; quakes!.array("born")[i] = magnitude >= FAIR_MAGNITUDE ? momentOf(value.quakes[i]) : 1e6;
    });
    hanging = threads(THREE, at, tint); scene.add(hanging.lines, wells.points, quakes.points); wake();
  };
  /** The finer ground, for larger screens, takes the place of the first one, unless the device already struggles with that. */
  const sharpen = async () => {
    if (detail) return; const grid = await readGrid(ground.state); if (disposed || detail) return;
    const next = await groundOfLight({ THREE, map, grid, perFoot, uniforms, glow: townGlow(grid, homes) }); if (disposed) { next.dispose(); return; }
    scene.remove(land.solid, land.points); land.dispose(); land = next; land.share([1, 0.5, 0.25][detail]); scene.add(land.solid, land.points); wake();
  };

  // ---- The plumb line, and a ring around each record it found ----
  const lineShape = new THREE.CylinderGeometry(0.35, 0.35, 1, 6, 1, true); lineShape.rotateX(Math.PI / 2); lineShape.translate(0, 0, -0.5);
  const lineMaterial = new THREE.MeshBasicMaterial({ color: 0xffe2a0 }), plumb = new THREE.Mesh(lineShape, lineMaterial); plumb.visible = false; scene.add(plumb);
  const chosen = lights(THREE, LAYER_IDS.length, pixel); chosen.material.fragmentShader = CHOSEN; chosen.material.depthTest = false; chosen.points.renderOrder = 6; scene.add(chosen.points);
  const linkShape = new THREE.BufferGeometry(); linkShape.setAttribute("position", new THREE.BufferAttribute(new Float32Array(LAYER_IDS.length * 6), 3));
  const linkMaterial = new THREE.LineBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.6, depthTest: false }), links = new THREE.LineSegments(linkShape, linkMaterial); links.frustumCulled = false; links.renderOrder = 6; scene.add(links);
  const cloudOf = (layer: LayerId) => layer === "people" ? people : layer === "water" ? wells : layer === "deep" ? quakes : null;
  /** Where a record stands now, with the land as high as it is. */
  /** A town has many lights but is one record: its first light stands at the town itself. */
  const heartAt = homes.map(() => 0); people.spots.forEach(({ town, order }, i) => { if (!order) heartAt[town] = i; });
  const lightAt = ({ layer, index: record }: Touch): Vec | null => { const from = cloudOf(layer); if (!from) return null; const at = from.array("position"), index = layer === "people" ? heartAt[record] : record; return [at[index * 3], at[index * 3 + 1], at[index * 3 + 2] + (layer === "deep" ? 0 : uniforms.lift.value)]; };

  // ---- A county's rise ----
  type Rising = { fips: string; model: CountyRise | null; failed: boolean; t: number; keep: number; turn: number };
  let rising: Rising | null = null, hushed: string | null = null;
  const raise = (fips: string, turn: number) => {
    if (rising?.fips === fips) { if (rising.turn !== turn) { rising.turn = turn; rising.t = 0.6; } return; }
    settle(); const own: Rising = { fips, model: null, failed: false, t: 0, keep: 1, turn }; rising = own; const [hash, x, y, width, height] = ground.counties[fips];
    readGrid({ href: `/data/light-table/ground/${fips}-${hash}.bin`, step: ground.countyStep, width, height }, x, y).then(grid => {
      if (disposed || rising !== own) return;
      own.model = countyRise({ THREE, map, fips, grid, perFoot, pixel, towns: surface.towns.map(([lon, lat, people, name]) => [...drawn(map, lon, lat), people, name] as const), rivers: streams }); own.model.pose(0); onRisen({ low: own.model.low, high: own.model.high, lines: own.model.lines }); scene.add(own.model.group); wake();
    }).catch(() => { own.failed = true; wake(); });
  };
  const settle = () => { if (rising?.model) { scene.remove(rising.model.group); rising.model.dispose(); } rising = null; uniforms.gone.value = 0; if (hushed) { hushed = null; quiet(null); } onRisen(null); };

  // ---- The years ----
  // Each story's counties are outlined on the ground and the flight goes to look at them. The light is steady: some of these are hard history.
  const told = stories.map(story => {
    const shapes = map.counties.filter(item => story.fips.includes(item.fips)), rings = shapes.flatMap(item => ringsOf(item.path)), at: number[] = [];
    for (const ring of rings) ring.forEach((from, i) => { const to = ring[(i + 1) % ring.length], parts = Math.max(1, Math.ceil(Math.hypot(from[0] - to[0], from[1] - to[1]))), point = (j: number) => { const x = from[0] + ((to[0] - from[0]) * j) / parts, y = from[1] + ((to[1] - from[1]) * j) / parts; return [x - cx, cy - y, land.z(x, y)]; };
      for (let j = 0; j < parts; j++) for (let up = 0; up < 4; up++) { const [a, b] = [point(j), point(j + 1)]; at.push(a[0], a[1], a[2] + 0.5 + up * 0.25, b[0], b[1], b[2] + 0.5 + up * 0.25); } });
    const border = threads(THREE, at, at.map((_, i) => [0.5, 0.38, 0.2][i % 3])); border.lines.visible = false; scene.add(border.lines);
    const points = rings.flat(), xs = points.map(point => point[0]), ys = points.map(point => point[1]), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2;
    const towns = story.towns.flatMap(name => { const town = surface.towns.find(item => item[3] === name && within(...drawn(map, item[0], item[1])) && story.fips.includes(land.countyAt(...drawn(map, item[0], item[1])) ?? "")); if (!town) return []; const [tx, ty] = drawn(map, town[0], town[1]); return [[name, tx - cx, cy - ty, land.z(tx, ty) + 2] as const]; });
    return { story, border, towns, span: storySpan(story.year), at: [x - cx, cy - y, land.z(x, y)] as Vec, wide: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) };
  });
  const tellingAt = (seconds: number) => told.find(({ span }) => seconds >= span[0] && seconds < span[1]);
  const flight: Path = [...YEARS_FLIGHT.map(([at, view]) => [playedAt(at), view] as const), ...told.flatMap(({ span, at: [x, y, z], wide }): Path => {
    const up = z + yearsLift(plainAt(span[0])), far = 60 + wide * 1.5, look: Vec = [x, y, up]; return [[span[0] + 1.1, [[x + far * 0.42, y - far, up + far * 0.72], look, 52]], [span[1] - 0.5, [[x + far * 0.2, y - far * 0.98, up + far * 0.66], look, 50]]];
  })].sort((a, b) => a[0] - b[0]);
  let past: YearsOfLight | null = null, tour: { seconds: number; running: boolean; said: number } | null = null;
  const years = (value: Years) => { if (disposed || past) return; past = yearsOfLight({ THREE, map, years: value, ground: land.z, inside: within, pixel }); past.group.visible = false; scene.add(past.group); };
  // With reduced motion the view holds still through each part of the story and cuts to the next, and the year changes in whole steps.
  const PARTS = [[secondsAt(1961), secondsAt(1945)], [secondsAt(2014), secondsAt(1985)], [Infinity, secondsAt(2016)]] as const;
  const seat = (seconds: number) => { const telling = tellingAt(seconds); return !reduced ? seconds : telling ? telling.span[0] + 2 : PARTS.find(part => seconds < part[0])![1]; }, moment = (seconds: number) => reduced ? secondsAt(Math.min(LAST_YEAR, Math.floor(yearAt(seconds)) + 0.98)) : seconds;
  const play = (seconds: number, running: boolean) => { if (!past) return; if (!tour) { Object.assign(aim, kept ?? REST); kept = null; } tour = { seconds, running, said: -1 }; wake(); };
  const stop = () => { tour = null; if (past) past.group.visible = false; if (quakes) quakes.material.uniforms.clock.value = 1e9; wake(); };

  // ---- Movement ----
  let state: TableState | null = null, frameId = 0, last = 0, disposed = false, sized = 0, size = { width: 1, height: 1 }, started = false, detail = 0, paced = 0, frames = 0, passed = -1, wasUnder = false;
  const REST = USUAL, aim = { ...REST }; let kept: Angle | null = null;
  const mix = { open: 0, yaw: 0, tilt: 0, near: reduced ? 1 : 1.2, close: 0, tour: 0, drop: 0, dims: { people: 1, land: 1, water: 1, deep: 1 } as Record<LayerId, number>, inset: { top: 0, right: 0, bottom: 0, left: 0 } };
  let away: View = FLIGHT[0][1], flown: View = YEARS_FLIGHT[0][1];
  const place = () => {
    const { inset } = mix, tall = size.width < size.height, model = rising?.model;
    let view = flightAt(mix.open);
    if (model) { const r = riseView(rising!.t), k = model.size * (tall ? 1.6 : 1), [mx, my] = model.middle; away = [[mx + r.x * k, my + r.y * k, model.floor + r.z * k], [mx, my, model.floor + r.look * model.size], 46]; }
    if (tour) flown = flightAt(seat(tour.seconds), flight, true);
    if (mix.tour > 0) view = mixView(view, flown, mix.tour * mix.tour * (3 - 2 * mix.tour));
    if (mix.close > 0) view = mixView(view, away, mix.close * mix.close * (3 - 2 * mix.close));
    const [at, to, wide] = view, dx = at[0] - to[0], dy = at[1] - to[1], dz = at[2] - to[2], flat = Math.hypot(dx, dy), yaw = Math.atan2(dy, dx) - (mix.yaw * Math.PI) / 180, pitch = Math.max(-1.3, Math.min(1.45, Math.atan2(dz, flat) + (mix.tilt * Math.PI) / 180)), distance = Math.hypot(flat, dz) * mix.near;
    let z = to[2] + Math.sin(pitch) * distance; const x = to[0] + Math.cos(yaw) * Math.cos(pitch) * distance, y = to[1] + Math.sin(yaw) * Math.cos(pitch) * distance;
    // Over the land the eye never goes into a hill.
    if ((tour ? plainAt(seat(tour.seconds)) < 9 : mix.open < 0.25) && Math.abs(x) < cx && Math.abs(y) < cy) z = Math.max(z, land.z(x + cx, cy - y) + uniforms.lift.value + 5);
    camera.fov = tall ? Math.min(94, wide * 1.24) : wide; camera.aspect = size.width / size.height;
    camera.setViewOffset(size.width, size.height, -(inset.left - inset.right) / 2, -(inset.top - inset.bottom) / 2, size.width, size.height);
    camera.position.set(x, y, z); camera.lookAt(...to); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    const under = uniforms.lift.value > LIFT / 2 && z < uniforms.lift.value; if (under !== wasUnder) { wasUnder = under; onUnder(under); }
  };
  const point = new THREE.Vector3();
  const seen = (x: number, y: number, z: number): [number, number, boolean] => { point.set(x, y, z).project(camera); return [((point.x + 1) / 2) * size.width, ((1 - point.y) / 2) * size.height, point.z < 1]; };

  const DROP = 2.6;
  const draw = (now: number) => {
    frameId = 0;
    if (disposed || !state) return;
    const elapsed = last ? now - last : 0, /* few frames still keep time */ seconds = Math.min(detail > 1 ? 0.4 : 0.1, elapsed / 1000); last = now;
    if (elapsed > 0 && elapsed < 4000) { paced += elapsed; frames++; }
    if (frames === 8 || paced > 1200) { if (paced / frames > 34 && detail < 2) { detail++; land.share([1, 0.5, 0.25][detail]); resize(); } paced = frames = 0; }
    let moving = false; const jump = reduced || !started;
    const ease = (from: number, to: number, speed: number, close: number) => { if (jump && (reduced || speed !== 1.4) || Math.abs(to - from) < close) return to; moving = true; return from + (to - from) * (1 - Math.exp(-seconds * speed)); };
    const { focus, spot, open } = state;
    // The pull has weight: it follows the hand a little behind.
    mix.open = ease(mix.open, open, 3.4, 0.0008); mix.yaw = ease(mix.yaw, aim.yaw, 10, 0.03); mix.tilt = ease(mix.tilt, aim.tilt, 10, 0.03); mix.near = ease(mix.near, aim.near, mix.near > aim.near && aim.near === 1 ? 1.4 : 6, 0.001);
    for (const side of ["top", "right", "bottom", "left"] as const) mix.inset[side] = ease(mix.inset[side], state.inset[side], 5, 0.5);
    if (tour) {
      if (tour.running) { tour.seconds = Math.min(PLAY_SECONDS, tour.seconds + Math.min(0.25, elapsed / 1000)); if (tour.seconds >= PLAY_SECONDS) tour.running = false; else moving = true; }
      const year = Math.floor(yearAt(tour.seconds)); if (year !== tour.said || !tour.running) { tour.said = year; onYear(year, tour.seconds, tour.running); }
    }
    mix.tour = ease(mix.tour, tour ? 1 : 0, 2.6, 0.002);
    const lift = uniforms.lift.value = tour ? yearsLift(plainAt(seat(tour.seconds))) : liftOf(mix.open), down = tour ? Math.max(0, Math.min(1, lift / 30)) : Math.max(0, Math.min(1, (mix.open - 0.12) / 0.2));
    if (past) { past.group.visible = Boolean(tour); if (tour) past.show(moment(tour.seconds), lift, !tour.running); }
    if (quakes) quakes.material.uniforms.clock.value = tour ? yearAt(moment(tour.seconds)) : 1e9;
    const telling = tour ? tellingAt(tour.seconds) : undefined;
    for (const item of told) { const on = item === telling ? reduced || !tour!.running ? 1 : Math.min(1, (tour!.seconds - item.span[0]) / 0.9, (item.span[1] - tour!.seconds) / 0.5) : 0; item.border.lines.visible = on > 0; item.border.material.uniforms.dim.value = on; item.border.material.uniforms.lift.value = lift; }

    // The county: up while it is chosen, and back into place when it is not.
    let dark = 1; const wanted = Boolean(rising && state.rise === rising.fips && !rising.failed);
    if (rising) {
      if (wanted) { rising.keep = ease(rising.keep, 1, 7, 0.01); if (rising.model) { if (reduced) rising.t = RISE_STILL; else if (rising.t < RISE_SECONDS) { rising.t += Math.min(detail > 1 ? 1 : 0.25, elapsed / 1000); moving = true; } } }
      else rising.keep = ease(rising.keep, 0, 7, 0.01);
    }
    mix.close = ease(mix.close, wanted && rising?.model ? 1 : 0, 2.1, 0.002);
    if (rising?.model) {
      const pose = rising.model.pose(rising.t, rising.keep); dark = 1 - (1 - pose.dim) * rising.keep; uniforms.gone.value = pose.apart ? map.counties.findIndex(item => item.fips === rising!.fips) + 1 : 0;
      const still = pose.apart ? rising.fips : null; if (still !== hushed) quiet(hushed = still);
      if (wanted && spot) { const count = Math.min(LAYER_IDS.length, Math.floor(rising.t / 0.7)); if (count > passed) { passed = count; onPassed(count); } }
    } else if (rising?.failed && spot && passed < LAYER_IDS.length) { passed = LAYER_IDS.length; onPassed(passed); }
    if (rising && !wanted && rising.keep === 0) settle();

    for (const id of LAYER_IDS) mix.dims[id] = ease(mix.dims[id], focus && focus !== id ? 0.16 : 1, 7, 0.004);
    uniforms.dim.value = mix.dims.land * dark; const towns = mix.dims.people * (0.4 + 0.6 * dark);
    people.material.uniforms.lift.value = lift; people.material.uniforms.dim.value = towns; uniforms.town.value = tour ? 0 : mix.dims.people;
    if (flowing) { flowing.material.uniforms.lift.value = lift; flowing.material.uniforms.dim.value = mix.dims.land * (0.3 + 0.7 * dark); }
    for (const item of [wells, hanging]) if (item) { item.material.uniforms.lift.value = lift; item.material.uniforms.dim.value = down * mix.dims.water; }
    people.points.visible = !tour; if (wells) { wells.points.visible = hanging!.lines.visible = !tour && down > 0.001; quakes!.points.visible = down > 0.001; } if (quakes) quakes.material.uniforms.dim.value = down * mix.dims.deep;

    const dropping = spot && !rising;
    if (dropping) {
      if (jump) mix.drop = 1; else if (mix.drop < 1) { mix.drop = Math.min(1, mix.drop + seconds / DROP); moving = true; }
      const x = spot.x - cx, y = cy - spot.y, earth = land.z(spot.x, spot.y) + lift, top = earth + 60;
      const stops = LAYER_IDS.map(id => { const found = state!.found.find(item => item.layer === id), at = found && lightAt(found); return at ? at[2] : id === "deep" ? -60 : earth; });
      const share = mix.drop * stops.length, leg = Math.min(stops.length - 1, Math.floor(share)), part = Math.min(1, (share - leg) / 0.62), smooth = part * part * (3 - 2 * part), z = mix.drop >= 1 ? stops.at(-1)! : (leg ? stops[leg - 1] : top) + (stops[leg] - (leg ? stops[leg - 1] : top)) * smooth, count = mix.drop >= 1 ? stops.length : leg + (part >= 1 ? 1 : 0);
      plumb.visible = true; plumb.position.set(x, y, top); plumb.scale.set(1, 1, Math.max(0.1, top - z));
      if (count !== passed) { passed = count; onPassed(count); }
      const at = chosen.array("position"), link = linkShape.attributes.position;
      LAYER_IDS.forEach((id, i) => { const found = state!.found.find(item => item.layer === id), light = found && lightAt(found), on = Boolean(light) && i < count && (id === "people" || down > 0.5);
        const [px, py, pz] = light || [x, y, earth]; at.set([px, py, pz], i * 3); chosen.array("size")[i] = on ? 9 : 0; chosen.array("tint").set(on ? [1.3, 1.05, 0.6] : [0, 0, 0], i * 3); link.setXYZ(i * 2, on ? x : px, on ? y : py, pz); link.setXYZ(i * 2 + 1, px, py, pz); });
      chosen.points.visible = links.visible = true; for (const name of ["position", "size", "tint"]) chosen.points.geometry.attributes[name].needsUpdate = true; link.needsUpdate = true;
    } else plumb.visible = chosen.points.visible = links.visible = false;

    started = true; place(); composer.render();
    const labels: Label[] = [];
    if (rising?.model) { const { model } = rising, turned = Math.atan2(camera.position.y - model.middle[1], camera.position.x - model.middle[0]) + Math.PI / 2; for (const { at, ...label } of model.labels([Math.cos(turned), Math.sin(turned)])) { const [x, y, ahead] = seen(...at); labels.push({ ...label, x, y, shown: ahead ? label.shown : 0 }); } }
    if (telling) for (const [name, x, y, z] of telling.towns) { const [px, py, ahead] = seen(x, y, z + lift); labels.push({ id: `story-${name}`, kind: "story", words: name, x: px, y: py, shown: ahead ? 1 : 0 }); }
    // The best known towns stay named, so a visitor always knows which part of the state is on screen.
    const named = (1 - mix.close) * (spot && !rising ? 0 : 1) * mix.dims.people;
    if (named > 0.3) for (const [name, x, y, z] of cities) { if (telling?.towns.some(town => town[0] === name)) continue; const [px, py, ahead] = seen(x, y, z + lift), /* clear of a story's words */ hidden = telling && (px < mix.inset.left || py > size.height - mix.inset.bottom), far = Math.hypot(camera.position.x - x, camera.position.y - y); labels.push({ id: `city-${name}`, kind: "city", words: name, x: px, y: py, shown: ahead && !hidden ? named * Math.max(0, Math.min(1, (640 - far) / 160)) : 0 }); }
    onLabels(labels);
    const across = -Math.min(300, 120 + size.width * 0.15); onLayers({ people: seen(across, -40, lift + 64)[1], land: seen(across, -40, lift + 26)[1], water: seen(across, -40, lift - 44)[1], deep: seen(0, -90, -70)[1] });
    if (moving) wake(); else last = 0;
  };
  const wake = () => { if (!frameId && !disposed) frameId = requestAnimationFrame(draw); };
  const show = (next: TableState) => { if (next.spot !== state?.spot) { mix.drop = 0; passed = -1; } if (next.rise && (next.rise !== state?.rise || next.turn !== state?.turn)) { Object.assign(aim, kept ?? REST); kept = null; raise(next.rise, next.turn); } state = next; wake(); };

  // ---- Hands ----
  const clouds = (): [LayerId, Lights | null][] => [["people", people], ["water", wells], ["deep", quakes]];
  const local = (event: { clientX: number; clientY: number }): [number, number] => { const box = canvas.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top]; };
  const shownNow = (layer: LayerId) => layer === "people" || uniforms.lift.value > 8;
  const lightNear = (px: number, py: number, reach: number): Touch | null => {
    if (tour) return null;
    let best: Touch | null = null, least = reach * reach;
    for (const [layer, cloud] of clouds()) {
      if (!cloud || !shownNow(layer) || (state?.focus && state.focus !== layer)) continue;
      const at = cloud.array("position"), height = layer === "deep" ? 0 : uniforms.lift.value;
      for (let i = 0; i * 3 < at.length; i++) { const [x, y] = seen(at[i * 3], at[i * 3 + 1], at[i * 3 + 2] + height), far = (x - px) ** 2 + (y - py) ** 2; if (far < least && (layer !== "people" || people.array("size")[i])) { least = far; best = { layer, index: layer === "people" ? people.spots[i].town : i }; } }
    }
    return best;
  };
  const ray = new THREE.Vector3();
  /** The first place where the line of sight meets the ground, from above or from beneath. */
  const spotAt = (px: number, py: number): [number, number] | null => {
    ray.set((px / size.width) * 2 - 1, 1 - (py / size.height) * 2, 0.5).unproject(camera).sub(camera.position).normalize();
    const from = camera.position, over = (far: number) => { const x = from.x + ray.x * far + cx, y = cy - from.y - ray.y * far; return land.countyAt(x, y) ? from.z + ray.z * far - land.z(x, y) - uniforms.lift.value : NaN; };
    for (let far = 2, was = over(2); far < 1500; far += 1.5) { const now = over(far); if (was * now <= 0) return [from.x + ray.x * (far - 0.75) + cx, cy - from.y - ray.y * (far - 0.75)]; was = now; }
    return null;
  };
  const fingers = new Map<number, [number, number]>(); let moved = 0, apart = 0, pulling = false, tapped = 0;
  const gap = () => { const [a, b] = [...fingers.values()]; return [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])]; };
  const down = (event: PointerEvent) => { if (event.button) return; canvas.setPointerCapture(event.pointerId); fingers.set(event.pointerId, local(event)); if (fingers.size === 1) moved = 0; if (fingers.size === 2) { const [x, y] = gap(); pulling = y > x; apart = Math.hypot(x, y); moved = 99; } onHover(null, 0, 0); };
  const move = (event: PointerEvent) => {
    const at = local(event), was = fingers.get(event.pointerId);
    if (!was) { if (event.pointerType === "mouse") { const light = lightNear(at[0], at[1], 12); canvas.style.cursor = light || spotAt(at[0], at[1]) ? "pointer" : "grab"; onHover(light, at[0], at[1]); } return; }
    fingers.set(event.pointerId, at);
    if (fingers.size === 1) { const dx = at[0] - was[0], dy = at[1] - was[1]; moved += Math.abs(dx) + Math.abs(dy); if (moved > 6) { canvas.style.cursor = "grabbing"; turn(-dx * 0.32, dy * 0.28); } }
    else if (fingers.size === 2) { const [x, y] = gap(), now = Math.hypot(x, y); if (pulling) onPull((now - apart) / (size.height * 0.34)); else closer(now / Math.max(1, apart)); apart = now; }
  };
  const up = (event: PointerEvent) => {
    if (!fingers.delete(event.pointerId) || event.type === "pointercancel" || fingers.size) return;
    if (moved > 6) return;
    const [px, py] = local(event), now = event.timeStamp;
    if (now - tapped < 320) { tapped = 0; home(); return; }
    tapped = now; const light = lightNear(px, py, event.pointerType === "mouse" ? 12 : 20), at = light && lightAt(light);
    const spot = at ? [at[0] + cx, cy - at[1]] as [number, number] : spotAt(px, py);
    if (spot && (light || land.countyAt(spot[0], spot[1]))) onTouch(spot[0], spot[1], light);
  };
  const wheel = (event: WheelEvent) => { event.preventDefault(); closer(Math.exp(-event.deltaY * 0.0014)); };
  const leave = () => onHover(null, 0, 0), lost = (event: Event) => { event.preventDefault(); if (!disposed) onLost(); };
  const turn = (yaw: number, tilt: number) => { kept = null; aim.yaw += yaw; aim.tilt = Math.max(-70, Math.min(70, aim.tilt + tilt)); wake(); };
  const closer = (times: number) => { kept = null; aim.near = Math.max(0.25, Math.min(1.6, aim.near / times)); wake(); };
  /** Turns to an angle from a sent link. Raising a county or starting the years goes to the usual angle, so the next of those keeps this one instead. */
  const look = (angle: Angle, keep: boolean) => { Object.assign(aim, angle); kept = keep ? angle : null; wake(); };
  const home = () => { kept = null; mix.yaw = ((mix.yaw + 180) % 360 + 360) % 360 - 180; Object.assign(aim, REST); wake(); };
  canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointermove", move); canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up); canvas.addEventListener("pointerleave", leave); canvas.addEventListener("wheel", wheel, { passive: false }); canvas.addEventListener("webglcontextlost", lost);
  const resize = () => {
    size = { width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight) };
    const ratio = Math.max(0.6, Math.min(devicePixelRatio, size.width < 700 ? 1.75 : 1.5) * [1, 0.72, 0.5][detail]), key = size.width * 1e5 + size.height + ratio / 10;
    if (key !== sized) { sized = key; renderer.setPixelRatio(ratio); renderer.setSize(size.width, size.height); composer.setPixelRatio(ratio); composer.setSize(size.width, size.height); }
    pixel.value = (size.height * ratio) / (size.width < size.height ? 1250 : 720);
    wake();
  };
  const watcher = new ResizeObserver(resize); watcher.observe(host); host.append(canvas); resize();
  return { show, below, rivers, sharpen, years, play, stop, turn, closer, home, angle: () => ({ ...aim }), look,
    dispose: () => {
      disposed = true; cancelAnimationFrame(frameId); watcher.disconnect(); settle(); past?.dispose(); for (const item of told) item.border.dispose();
      for (const [name, run] of [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", up], ["pointerleave", leave], ["wheel", wheel], ["webglcontextlost", lost]] as const) canvas.removeEventListener(name, run as EventListener);
      for (const item of [land, people, wells, quakes, hanging, flowing, lineShape, lineMaterial, chosen, linkShape, linkMaterial, bloom, finish, composer, target]) item?.dispose();
      renderer.dispose(); canvas.remove();
    } };
}
