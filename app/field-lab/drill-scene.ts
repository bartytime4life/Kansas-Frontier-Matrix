// The 3D Drill. First Kansas as measured ground, gold where drillers left logs, with the ring standing over the chosen
// spot. Then the hole: the ring cuts down through one log and leaves a solid column. Then the column stands on the table.
// It draws only while something moves, and draws fewer pixels on a slow device, never fewer feet.
import type { ArriveMap } from "../arrive-model";
import { groundOfLight, landUniforms } from "../ground-of-light";
import { unitsPerFoot, unpackHeights } from "../light-table-ground";
import { kmPerUnit } from "../light-table-model";
import { dugRoom, dust, drillRing, groundColumn, groundShelf, type DugRoom, type GroundColumn } from "./drill-column";
import { radiusOf, windowOf } from "./drill-size";
import { LONG_VIEW } from "./deep-model";
import { feetAfter, GROUNDS, layerAt, planRun, type DrillLog, type Run } from "./drill-model";

export type Inset = Readonly<{ top: number; right: number; bottom: number; left: number }>;
/** Where things are on the screen, in pixels, for the words that stand beside them. */
export type Spot = Readonly<{ x: number; top: number; bottom: number; half: number }>;
export type Layout = Readonly<{ stage: "map" | "hole" | "table" | "deep"; feet: number; ring: Spot | null; ground: number; /** Screen height of a depth in the newest hole. */ yOf: (feet: number) => number; now: Spot | null; beside: Spot | null; names: readonly Readonly<{ name: string; x: number; y: number }>[]; settled: boolean }>;
export type DrillScene = Readonly<{
  aim: (spot: Readonly<{ x: number; y: number }> | null) => void; /** Flies down to the spot, then stands the ring on the ground above this log. */ descend: (log: DrillLog) => Promise<void>; hold: (on: boolean) => void; /** One whole layer in a single step, for less motion. */ step: () => void;
  /** Stands the column up: beside the guess, beside the hole before it, or alone. */ table: (beside: "guess" | "last" | "alone") => void; choose: (layer: number | null) => void; map: () => void;
  /** Pulls back until thousands of feet fit, with the finished well as a stub beside the new hole. */ deepen: (log: DrillLog) => Promise<void>; /** Keeps the visitor's guess in the last picture. */ mark: (feet: number) => void; inset: (inset: Inset) => void; dispose: () => void;
}>;
type Options = Readonly<{ host: HTMLElement; map: ArriveMap; ground: Readonly<{ href: string; step: number; width: number; height: number }>; spots: string; cities: readonly (readonly [name: string, x: number, y: number])[]; reduced: boolean;
  onPick: (x: number, y: number) => void; onFeet: (feet: number, layer: number, done: boolean) => void; onLayout: (layout: Layout) => void; onLost: () => void }>;

const clamp = (value: number) => Math.min(1, Math.max(0, value)), smooth = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x); }, mix = (a: number, b: number, t: number) => a + (b - a) * t;
const HOLE_LENS = 30, LIFT_SECONDS = 2.8, DIVE_SECONDS = 1.5, PULL_SECONDS = 2.6;

export async function startDrill({ host, map, ground, spots, cities, reduced, onPick, onFeet, onLayout, onLost }: Options): Promise<DrillScene> {
  const bytes = async (href: string) => { const response = await fetch(href); if (!response.ok) throw new Error(href); return new Uint8Array(await response.arrayBuffer()); };
  const [THREE, heights, wells] = await Promise.all([import("three"), bytes(ground.href), bytes(spots)]);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }), canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true"); renderer.setClearColor(0x050403); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;

  // ---- Kansas ----
  const land = new THREE.Scene(), high = new THREE.PerspectiveCamera(34, 1, 1, 12000); high.up.set(0, 0, 1);
  const grid = { x: 0, y: 0, step: ground.step, width: ground.width, height: ground.height, feet: unpackHeights(heights, ground.width, ground.height) }, uniforms = landUniforms(), cx = map.width / 2, cy = map.height / 2;
  // One log is a faint gold; a crowd of them is bright.
  const glow = Uint8Array.from(wells, count => count ? Math.min(236, 26 + 46 * Math.log2(1 + count)) : 0);
  const made = await groundOfLight({ THREE, map, grid, perFoot: unitsPerFoot(kmPerUnit(map)), uniforms, glow }); land.add(made.solid, made.points); uniforms.reach.value = 1e5; uniforms.town.value = 1;
  const marker = drillRing(THREE); marker.group.rotation.x = Math.PI / 2; land.add(marker.group); marker.group.visible = false;

  // ---- The hole and the table ----
  const hole = new THREE.Scene(), eye = new THREE.PerspectiveCamera(HOLE_LENS, 1, 0.1, 6000), shelf = groundShelf(THREE), ring = drillRing(THREE), chips = dust(THREE, 340);
  for (const [scene, from] of [[hole, [-0.62, 0.5, 0.72]], [land, [-0.5, -0.8, 0.9]]] as const) { const key = new THREE.DirectionalLight(0xfff1dc, 4.6), rim = new THREE.DirectionalLight(0xffbe7a, 3), sky = new THREE.HemisphereLight(0xcfdcec, 0x4a3a2c, 2.1); key.position.set(from[0], from[1], from[2]); rim.position.set(0.9, 0.2, -0.4); scene.add(key, rim, sky); }
  hole.add(ring.group, chips.points);
  const pool = { shown: { value: 1 }, cut: { value: 0 } }, floorShape = new THREE.PlaneGeometry(1, 1); floorShape.rotateX(-Math.PI / 2);
  const floor = new THREE.Mesh(floorShape, new THREE.ShaderMaterial({ uniforms: pool, transparent: true, depthWrite: false, vertexShader: "varying vec2 at; void main() { at = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: "varying vec2 at; uniform float shown, cut; void main() { if (at.y < cut) discard; float r = length(at); float light = exp(-r * r * 9.0); gl_FragColor = vec4(vec3(0.115, 0.078, 0.045) * light + vec3(0.016, 0.013, 0.010), shown * smoothstep(1.0, 0.35, r));\n#include <colorspace_fragment>\n}" })); floor.renderOrder = -1; hole.add(floor);
  // Where the ground was, drawn as a chalk ring around the hole.
  const rimLine = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 128 }, (_, i) => new THREE.Vector3(Math.cos((i / 64) * Math.PI), 0, Math.sin((i / 64) * Math.PI)))), new THREE.LineBasicMaterial({ color: 0xf1e8d4, transparent: true, opacity: 0.55 })); hole.add(rimLine);

  // The long view's earth: dim below the ground line and darker the deeper it goes, so the empty part still reads as underground.
  const earthShape = new THREE.PlaneGeometry(1, 1), earth = new THREE.Mesh(earthShape, new THREE.ShaderMaterial({ uniforms: { shown: { value: 0 } }, transparent: true, depthWrite: false, vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: "varying vec2 at; uniform float shown; void main() { float down = 1.0 - at.y; vec3 color = mix(vec3(0.028, 0.0175, 0.0095), vec3(0.0055, 0.0042, 0.0032), pow(down, 0.55)); gl_FragColor = vec4(color + vec3(0.10, 0.066, 0.034) * smoothstep(0.0035, 0.0, down), shown);\n#include <colorspace_fragment>\n}" })); earth.renderOrder = -2; earth.visible = false; hole.add(earth);

  let stage: Layout["stage"] = "map", aimed: { x: number; y: number } | null = null, markerAt = { x: 0, y: 0, z: 0 }, dive = 0, diving: (() => void) | null = null, held = false;
  let now: GroundColumn | null = null, last: GroundColumn | null = null, run: Run = { seconds: 1, stops: [[0, 0]] }, ran = 0, target = 0, feet = 0, lift = 0, beside: "guess" | "last" | "alone" = "guess", side = 0, spin = 0, yaw = 0, veil = 0, chosen = -1, inset: Inset = { top: 80, right: 20, bottom: 120, left: 20 };
  let room: DugRoom | null = null, far: GroundColumn | null = null, pull = 0, pulled: (() => void) | null = null, long = LONG_VIEW, guessed = 0, from = { seen: 60, x: 0, y: 0, r: 1 };
  let width = 1, height = 1, ratio = Math.min(2, devicePixelRatio || 1), slow = 0, frame = 0, before = 0, awake = 0, disposed = false, power = 0, gap = 3.4;

  // ---- Cameras ----
  const free = () => ({ x: (inset.left + width - inset.right) / 2, y: (inset.top + height - inset.bottom) / 2, wide: Math.max(80, width - inset.left - inset.right), tall: Math.max(80, height - inset.top - inset.bottom) });
  const shift = (camera: typeof high) => { const spot = free(); camera.aspect = width / height; camera.setViewOffset(width, height, width / 2 - spot.x, height / 2 - spot.y, width, height); };
  const lookAtLand = () => {
    const spot = free(), half = Math.tan((high.fov * Math.PI) / 360), far = Math.max((map.width * 1.2) / 2 / half / (spot.wide / height), (map.height * 0.86) / 2 / half / (spot.tall / height)), tilt = ((spot.wide < spot.tall ? 72 : 54) * Math.PI) / 180, t = smooth(dive), near = 34;
    const x = mix(0, markerAt.x, smooth(dive * 1.5)), y = mix(4, markerAt.y, smooth(dive * 1.5)), away = Math.exp(mix(Math.log(far), Math.log(near), t));
    shift(high); high.near = Math.max(1, away * 0.05); high.position.set(x, y - Math.cos(tilt) * away, markerAt.z * t + Math.sin(tilt) * away); high.lookAt(x, y, markerAt.z * t); high.updateProjectionMatrix();
    // Points of ground crowd together from far away and are drawn fainter there; a small screen gets some of that light back.
    uniforms.dim.value = Math.min(3, 2.1 * (far / 1700) ** 2) * (1 - smooth((dive - 0.72) / 0.28));
  };
  const radius = () => Math.max(now ? radiusOf(now.log.depth) : 1, last && stage === "table" ? radiusOf(last.log.depth) * side : 0);
  const lookDown = () => {
    earth.visible = false; if (!now) return; const spot = free(), half = Math.tan((HOLE_LENS * Math.PI) / 360), rise = smooth(lift), r = radius(), view = windowOf(now.log.depth);
    const tallest = Math.max(now.log.depth, (last?.log.depth ?? 0) * side), tight = Math.max(tallest * 1.1, (r * 5.6 * spot.tall) / spot.wide), alone = beside === "alone" && room !== null; gap = alone ? 0 : Math.max(3.4, (106 * tight) / (spot.tall * r)); const dug = room ? room.bottom - room.top : 0, table = alone ? Math.max(dug * 1.75, r * 4.2, (Math.max(r * 7.6, dug * 1.7) * spot.tall) / spot.wide) : Math.max(tight, ((gap + 2.2) * r * spot.tall) / spot.wide), snug = Math.max(view, (r * 3 * spot.tall) / spot.wide), seen = Math.exp(mix(Math.log(snug), Math.log(table), rise)), away = (seen * height) / spot.tall / 2 / half, pitch = mix(0.17, 0.07, rise);
    const bottom = -feet, begun = smooth(ran / 1.3), y = mix(bottom + snug * mix(-0.29, 0.2, begun), alone ? bottom + table * 0.27 : tallest * 0.49, rise), x = mix(0, -r * gap / 2, rise), quake = held && !reduced && now.log.layers.length ? (now.log.layers[layerAt(now.log.layers, feet)].hard - 1) * 0.0016 * view * power : 0;
    shift(eye); eye.near = away * 0.05; eye.far = away * 6; eye.position.set(x + Math.sin(ran * 83) * quake, y + Math.sin(pitch) * away + Math.cos(ran * 97) * quake, Math.cos(pitch) * away); eye.lookAt(x, y, 0); eye.updateProjectionMatrix();
    const stood = alone ? 0 : rise * now.log.depth; now.group.position.y = stood; now.group.position.x = 0; from = { seen, x, y, r }; now.set({ radius: r, spin: spin + yaw, reach: feet + 0.0001, fresh: (1 - rise) * (0.4 + 0.6 * power), chosen, shade: 1 });
    if (last) { const shown = side * smooth((lift - 0.35) / 0.65); last.group.visible = shown > 0.01; last.group.position.set(-r * gap, last.log.depth, 0); last.set({ radius: r, spin: yaw, reach: 1e9, fresh: 0, chosen: -1, shade: shown }); }
    if (room) { room.set(r, smooth((feet - room.top) / Math.min(2, (room.bottom - room.top) * 0.4))); }
    ring.group.scale.setScalar(r); ring.group.position.y = bottom + stood + (alone ? 1 : -1) * smooth((lift - 0.1) / 0.5) * view * 1.6; ring.group.visible = lift < 0.6; ring.turning.rotation.y = -ran * 3.4 - spin;
    // While drilling, the ground is cut away in front of the hole, so what is below is simply dark.
    pool.cut.value = lift > 0.5 ? -1 : 0; const surface = Math.max(1 - smooth(feet / (view * 0.6)), smooth((lift - 0.55) / 0.45)); pool.shown.value = surface; floor.visible = surface > 0.01 && !alone; floor.scale.setScalar(Math.max(r * 26, tallest * rise * 2.4)); floor.position.x = x * rise;
    rimLine.scale.setScalar(r * 1.75); rimLine.visible = lift < 0.3; (rimLine.material as { opacity: number }).opacity = 0.55 * (1 - lift * 3.3);
  };
  /** The long view: both holes start at the same ground, at one scale. */
  const longRadius = () => { const spot = free(); return Math.min(long * 0.036, (long * spot.wide) / spot.tall / 9); };
  const lookLong = () => {
    if (!now || !far) return; const spot = free(), half = Math.tan((HOLE_LENS * Math.PI) / 360), t = smooth(pull), last2 = longRadius(), r = Math.exp(mix(Math.log(from.r), Math.log(last2), t)), seen = Math.exp(mix(Math.log(from.seen), Math.log(long * 1.06), t)), away = (seen * height) / spot.tall / 2 / half, pitch = mix(0.07, 0.05, t), aside = r * 4.2;
    const x = mix(from.x, -aside / 2, t), y = mix(from.y, -long * 0.49, t); shift(eye); eye.near = away * 0.05; eye.far = away * 6; eye.position.set(x, y + Math.sin(pitch) * away, Math.cos(pitch) * away); eye.lookAt(x, y, 0); eye.updateProjectionMatrix();
    now.group.position.set(-aside * t, now.log.depth * (1 - t), 0); now.set({ radius: r, spin: spin + yaw, reach: 1e9, fresh: 0, chosen: -1, shade: 1 }); if (last) last.group.visible = false;
    far.group.visible = feet > 0; far.set({ radius: r, spin: ran * 0.12 + yaw, reach: feet + 0.001, fresh: 0.5 * power, chosen, shade: 1 });
    ring.group.scale.setScalar(r); ring.group.position.set(0, -feet, 0); ring.group.visible = t > 0.6 && feet < far.log.depth; ring.turning.rotation.y = -ran * 3.4;
    floor.visible = false; earth.visible = true; earth.material.uniforms.shown.value = t; earth.scale.set(seen * 8, seen * 1.6, 1); earth.position.set(x, -seen * 0.8, -r * 2.2); rimLine.visible = false; if (room) room.group.visible = false;
  };
  const project = (camera: typeof high, x: number, y: number, z: number) => { const at = new THREE.Vector3(x, y, z).project(camera); return { x: ((at.x + 1) / 2) * width, y: ((1 - at.y) / 2) * height, front: at.z < 1 }; };
  const spotOf = (x: number, high: number, low: number, r = radius()): Spot => { const a = project(eye, x, high, 0), b = project(eye, x, low, 0), edge = project(eye, x + r, low, 0); return { x: b.x, top: a.y, bottom: b.y, half: edge.x - b.x }; };
  const tell = (settled: boolean) => {
    if (stage === "map" || !now) { onLayout({ stage, feet, ring: null, ground: 0, yOf: () => 0, now: null, beside: null, settled, names: dive > 0 ? [] : [...cities.map(([name, x, y]) => ({ name, ...project(high, x - cx, cy - y, made.z(x, y) + 2) })), ...(aimed ? [{ name: "", ...project(high, markerAt.x, markerAt.y, markerAt.z + 60) }] : [])] }); return; }
    if (stage === "deep" && far) { const r = longRadius(); onLayout({ stage, feet, ground: project(eye, 0, 0, 0).y, yOf: depth => project(eye, 0, -depth, 0).y, ring: spotOf(0, -feet + r * 0.5, -feet, r), now: spotOf(0, 0, -far.log.depth, r), beside: spotOf(-r * 4.2, 0, -now.log.depth, r), names: [], settled: settled || pull >= 1 }); return; }
    const top = now.group.position.y, r = radius(), log = now.log;
    onLayout({ stage, feet, ground: project(eye, 0, 0, r * 1.3).y, yOf: depth => project(eye, 0, top - depth, r).y, ring: spotOf(0, top - feet + r * 0.5, top - feet), now: spotOf(0, top, top - log.depth), beside: spotOf(-r * gap, side > 0.5 && last ? last.log.depth : log.depth, 0), names: [], settled });
  };

  // ---- The clock ----
  const wake = (seconds = 0.5) => { awake = Math.max(awake, seconds); if (!frame && !disposed) { before = 0; frame = requestAnimationFrame(tick); } };
  const tick = (time: number) => {
    frame = 0; if (disposed) return; const passed = before ? Math.min(0.1, (time - before) / 1000) : 1 / 60; if (before && !reduced) { slow = slow * 0.9 + (time - before) * 0.1; if (slow > 48 && ratio > 0.75) { ratio = Math.max(0.75, ratio * 0.8); slow = 20; size(); } } before = time; awake -= passed;
    let moving = awake > 0; const ease = (from: number, to: number, speed: number) => { const next = Math.abs(to - from) < 0.002 ? to : from + (to - from) * (1 - Math.exp(-speed * passed)); if (next !== to) moving = true; return next; };
    if (stage === "map") {
      if (aimed) { const x = aimed.x - cx, y = cy - aimed.y, z = made.z(aimed.x, aimed.y), quick = reduced ? 1e9 : 9; markerAt = { x: ease(markerAt.x, x, quick), y: ease(markerAt.y, y, quick), z: ease(markerAt.z, z, quick) }; marker.group.position.set(markerAt.x, markerAt.y, markerAt.z + 5 * (1 - smooth(dive * 2))); marker.group.scale.setScalar(mix(11, 3.4, smooth(dive * 1.3))); }
      marker.group.visible = Boolean(aimed);
      if (diving) { dive = reduced ? 1 : Math.min(1, dive + passed / DIVE_SECONDS); moving = true; marker.turning.rotation.y -= passed * 2.4; if (dive >= 1) { const arrived = diving; diving = null; stage = "hole"; dive = 0; veil = reduced ? 1 : 0; arrived(); } }
      if (stage === "map") lookAtLand(); veil = 1;
    }
    if (stage === "deep" && now && far) {
      power = ease(power, held ? 1 : 0, held ? 9 : 5); if (pull < 1) { pull = reduced ? 1 : Math.min(1, pull + passed / PULL_SECONDS); moving = true; if (pull >= 1) { pulled?.(); pulled = null; } }
      const all = far.log.depth, done = feet >= all - 1e-6;
      if (!done && (held || ran < target)) {
        ran = held ? ran + passed * power : target; feet = Math.min(all, feetAfter(run, ran)); moving = true; const at = layerAt(far.log.layers, Math.max(0, feet - 1e-6)), ended = feet >= all - 1e-6; if (!reduced) chips.burst(Math.sin(ran * 999) > 0.2 ? 1 : 0, longRadius(), -feet, far.log.layers[at].color, 0.7);
        if (ended) { feet = all; held = false; } onFeet(feet, at, ended);
      }
      long = ease(long, done ? Math.max(all, guessed, 400) * 1.08 : Math.max(LONG_VIEW, feet * 1.06), reduced ? 1e9 : 3); if (chips.step(passed, longRadius())) moving = true; lookLong(); if (held) moving = true;
    } else if (stage !== "map" && now) {
      power = ease(power, held ? 1 : 0, held ? 9 : 5); veil = ease(veil, 1, 5); side = ease(side, stage === "table" && beside === "last" && last ? 1 : 0, reduced ? 1e9 : 5); spin += passed * power * 0.16;
      if (stage === "hole" && feet < now.log.depth && (held || ran < target)) {
        ran = held ? ran + passed * power : target; feet = Math.min(now.log.depth, feetAfter(run, ran)); moving = true; const at = layerAt(now.log.layers, Math.max(0, feet - 1e-6)), layer = now.log.layers[at], done = feet >= now.log.depth - 1e-6;
        if (!reduced && layer.words !== null && !layer.hollow) { const share = 90 * passed; chips.burst(Math.floor(share) + (Math.sin(ran * 999) * 0.5 + 0.5 < share % 1 ? 1 : 0), radiusOf(now.log.depth), -feet, layer.color, 0.55 + 0.25 * layer.hard); }
        if (done) { feet = now.log.depth; held = false; } onFeet(feet, at, done);
      }
      if (stage === "table") { lift = reduced ? 1 : Math.min(1, lift + passed / LIFT_SECONDS); if (lift < 1) moving = true; }
      if (chips.step(passed, radiusOf(now.log.depth))) moving = true; if (lift > 0.3) chips.clear(); lookDown(); if (held) moving = true;
    }
    renderer.toneMappingExposure = 1.05 * (stage === "map" ? 1 : veil); renderer.render(stage === "map" ? land : hole, stage === "map" ? high : eye); tell(!moving);
    if (moving) frame = requestAnimationFrame(tick); else before = 0;
  };
  const size = () => { width = Math.max(1, host.clientWidth); height = Math.max(1, host.clientHeight); renderer.setPixelRatio(ratio); renderer.setSize(width, height, false); uniforms.pixel.value = (ratio * height) / 900; chips.uniforms.pixels.value = (height * ratio) / 2 / Math.tan((HOLE_LENS * Math.PI) / 360); };
  const watch = new ResizeObserver(() => { size(); wake(); });

  // ---- The visitor's hands ----
  const ray = new THREE.Raycaster(), flat = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit = new THREE.Vector3(); let grab: { x: number; yaw: number; id: number } | null = null;
  const under = (event: PointerEvent) => { const box = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2), high); flat.constant = 0; for (let i = 0; i < 4; i++) { if (!ray.ray.intersectPlane(flat, hit)) return null; const x = hit.x + cx, y = cy - hit.y; if (made.countyAt(x, y) === null) { if (i) return null; continue; } flat.constant = -made.z(x, y); } const x = hit.x + cx, y = cy - hit.y; return made.countyAt(x, y) === null ? null : { x, y }; };
  const down = (event: PointerEvent) => { grab = { x: event.clientX, yaw, id: event.pointerId }; }, drag = (event: PointerEvent) => { if ((stage === "table" || stage === "deep") && grab?.id === event.pointerId) { yaw = grab.yaw - (event.clientX - grab.x) / width; wake(); } else if (stage === "map" && !diving) canvas.style.cursor = under(event) ? "crosshair" : "default"; };
  const up = (event: PointerEvent) => { if (grab && stage === "map" && !diving && Math.abs(event.clientX - grab.x) < 12) { const spot = under(event); if (spot) onPick(spot.x, spot.y); } grab = null; }, lose = (event: Event) => { event.preventDefault(); onLost(); };
  canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointermove", drag); canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", () => { grab = null; }); canvas.addEventListener("webglcontextlost", lose);
  size(); lookAtLand(); host.appendChild(canvas); watch.observe(host); wake();

  const shut = () => { if (far) { hole.remove(far.group); far.dispose(); far = null; } pull = 0; pulled = null; long = LONG_VIEW; guessed = 0; ring.group.position.x = 0; };
  // Coal, salt or gypsum may be new to this hole. A material has to be painted before its layer is built, or it comes out blank.
  let asked = 0; const paintFor = (log: DrillLog) => shelf.paint([...new Set(["clay" as const, ...log.layers.flatMap(layer => layer.second ? [layer.ground, layer.second] : [layer.ground])])].filter(ground => GROUNDS.includes(ground)));
  return {
    aim(spot) { if (!aimed && spot) markerAt = { x: spot.x - cx, y: cy - spot.y, z: made.z(spot.x, spot.y) + 40 }; aimed = spot; wake(); },
    async descend(log) {
      const turn = ++asked; await paintFor(log); if (disposed || turn !== asked) return;
      const arrive = () => { shut(); if (room) { hole.remove(room.group); room.dispose(); } room = dugRoom(THREE, log); if (room) { room.group.visible = false; hole.add(room.group); } if (now) { if (last) { hole.remove(last.group); last.dispose(); } last = now; last.group.visible = false; } now = groundColumn(THREE, shelf, log); hole.add(now.group); run = planRun(log); ran = target = feet = lift = side = yaw = power = 0; held = false; chosen = -1; chips.clear(); };
      if (stage !== "map") { arrive(); stage = "hole"; veil = 0; wake(); return; }
      await new Promise<void>(done => { diving = () => { arrive(); done(); }; wake(); });
    },
    hold(on) { if (stage === "hole" || (stage === "deep" && pull >= 1)) { held = on; wake(); } },
    step() { if ((stage !== "hole" && stage !== "deep") || !now) return; const next = run.stops.find(([, depth]) => depth > feet + 1e-6); if (next) { target = next[0]; wake(); } },
    table(what) { if (!now) return; beside = what; if (stage !== "table") { stage = "table"; held = false; lift = 0; } wake(); },
    choose(layer) { chosen = layer ?? -1; wake(); },
    async deepen(log) {
      const turn = ++asked; await paintFor(log); if (disposed || turn !== asked) return;
      shut(); far = groundColumn(THREE, shelf, log); far.group.visible = false; hole.add(far.group); run = planRun(log); ran = target = feet = yaw = power = 0; chosen = -1; held = false; stage = "deep"; chips.clear();
      return new Promise<void>(done => { pulled = done; wake(); });
    },
    mark(next) { guessed = next; wake(); },
    map() { asked++; shut(); stage = "map"; dive = 0; diving = null; held = false; aimed = null; wake(); },
    inset(next) { inset = next; wake(); },
    dispose() {
      disposed = true; cancelAnimationFrame(frame); watch.disconnect(); for (const item of [made, marker, ring, chips, shelf, now, last, far, room]) item?.dispose(); floorShape.dispose(); earthShape.dispose(); earth.material.dispose(); (floor.material as { dispose: () => void }).dispose(); rimLine.geometry.dispose(); (rimLine.material as { dispose: () => void }).dispose(); renderer.dispose(); canvas.remove();
    },
  };
}
