// A chosen county rises: light runs around its border, the county lifts out of the state in one solid piece, and a line of
// light climbs it from its lowest ground to its highest, leaving a line at every even height. Lower ground is darker and
// higher ground brighter, on the top and down the cut sides alike, so one look shows where the county is high.
import type { ArriveMap } from "./arrive-model";
import { COUNTY_STRETCH, countyHeights, feetAt, LAND_STRETCH, lightAt, ringsOf, zOf, type Grid } from "./light-table-ground";

type Three = typeof import("three");
type Vec = readonly [number, number, number];
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (from: number, to: number, t: number) => { const x = clamp((t - from) / (to - from)); return x * x * (3 - 2 * x); };
const spring = (from: number, to: number, t: number) => { const x = clamp((t - from) / (to - from)) - 1; return 1 + 2.1 * x ** 3 + 1.1 * x * x; };
/** Seconds the whole rise takes. With reduced motion the finished county is simply shown. */
export const RISE_SECONDS = 10.5, RISE_STILL = RISE_SECONDS;

/** Where everything is, at a moment of the rise. `climb` is how far up the county the line of light has gone, 0 to 1. */
export const risePose = (t: number) => ({
  trace: t < 0.5 ? 0 : 1.05 * smooth(0.5, 1.8, t), apart: t >= 1.7, form: smooth(1.7, 3.1, t), up: t < 1.7 ? 0 : spring(1.7, 3.4, t),
  climb: 1.02 * smooth(3.2, 7.6, t), front: smooth(3.1, 3.4, t) * (1 - smooth(7.5, 8.2, t)), ends: smooth(7.5, 8.1, t), dim: 1 - 0.72 * smooth(0.8, 2.6, t),
});
/** The camera's place around the county, in county sizes from its middle. It ends a little west of south, so north is away. */
export function riseView(t: number) {
  const near = smooth(0, 3, t), angle = ((-52 - 50 * smooth(0, RISE_SECONDS, t)) * Math.PI) / 180, radius = 210 - 92 * near;
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle), z: 70 + 40 * near, look: 24 * near };
}

/** Where the camera stands when a county is only chosen: high enough to read its shape. The opening ends here. */
export const CHOSEN_VIEW = { x: 104, y: -133, z: 158, look: -6 } as const;

const RAMP = "vec3 ramp(float t) { t = clamp(t, 0.0, 1.0); return t < 0.5 ? mix(vec3(0.17, 0.055, 0.018), vec3(0.62, 0.27, 0.06), t * 2.0) : mix(vec3(0.62, 0.27, 0.06), vec3(1.0, 0.76, 0.40), t * 2.0 - 1.0); }";
const MOVE = "uniform float base, form, up, raise, thick, low, steep, settle; attribute float feet; vec3 moved(vec3 p, float over) { p.z = mix(p.z, base + thick + (feet - low) * steep + up * raise, form * settle) + over; return p; }";

export type CountyRiseOptions = { THREE: Three; map: ArriveMap; fips: string; grid: Grid; perFoot: number; pixel: { value: number }; towns: readonly (readonly [x: number, y: number, people: number, name: string])[]; rivers: readonly Readonly<{ name: string; line: readonly (readonly [x: number, y: number])[] }>[] };
export type CountyLabel = Readonly<{ id: string; kind: "town" | "river" | "height" | "end"; words: string; note?: string; at: Vec; shown: number }>;

export function countyRise({ THREE, map, fips, grid, perFoot, pixel, towns, rivers }: CountyRiseOptions) {
  const county = map.counties.find(item => item.fips === fips)!, rings = ringsOf(county.path), found = countyHeights(grid, rings), { inside, low, high, lines } = found;
  const { width, height, feet, step: cell } = grid, cx = map.width / 2, cy = map.height / 2, group = new THREE.Group();
  const xs = rings.flatMap(ring => ring.map(point => point[0])), ys = rings.flatMap(ring => ring.map(point => point[1])), left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys), size = Math.max(right - left, bottom - top) / 88;
  const tall = (perFoot * COUNTY_STRETCH) / LAND_STRETCH, thick = 7 * size, raise = 15 * size, base = zOf(low, perFoot);
  const uniforms = Object.fromEntries(Object.entries({ base, form: 0, up: 0, raise, thick, low, high, steep: tall, settle: 1, lines, reach: low, front: 0, trace: 0 }).map(([name, value]) => [name, { value }])); uniforms.pixel = pixel;
  const made: { dispose: () => void }[] = [], keep = <T extends { dispose: () => void }>(item: T) => { made.push(item); return item; };
  const shape = (parts: Record<string, [number[], number]>) => { const own = keep(new THREE.BufferGeometry()); for (const [name, [values, count]] of Object.entries(parts)) own.setAttribute(name, new THREE.Float32BufferAttribute(values, count)); return own; };
  const glowing = (vertexShader: string, fragmentShader: string) => keep(new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader, fragmentShader }));
  const add = (item: InstanceType<Three["Object3D"]>, order: number) => { item.frustumCulled = false; item.renderOrder = order; group.add(item); return item; };

  // ---- The solid county: every measured height on top, and cut sides that carry the same height lines down ----
  const at: number[] = [], heights: number[] = [], lit: number[] = [], corners: number[] = [], place = new Map<number, number>();
  const nearest = (x: number, y: number) => { let best = Infinity, bx = x, by = y; for (const ring of rings) for (let i = 0; i < ring.length; i++) { const [ax, ay] = ring[i], [ex, ey] = ring[(i + 1) % ring.length], dx = ex - ax, dy = ey - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)), far = (ax + dx * t - x) ** 2 + (ay + dy * t - y) ** 2; if (far < best) { best = far; bx = ax + dx * t; by = ay + dy * t; } } return [bx, by] as const; };
  const corner = (e: number) => {
    let n = place.get(e); if (n !== undefined) return n;
    // A point just outside the county is moved onto its border, so the edge is the real border and not a staircase.
    let x = grid.x + (e % width) * cell, y = grid.y + Math.floor(e / width) * cell, value: number = feet[e]; if (!inside[e]) { [x, y] = nearest(x, y); value = feetAt(grid, x, y); }
    n = at.length / 3; place.set(e, n); at.push(x - cx, cy - y, zOf(value, perFoot)); heights.push(value); lit.push(lightAt(grid, e % width, Math.floor(e / width), tall)); return n;
  };
  for (let row = 1; row < height; row++) for (let i = 1; i < width; i++) { const e = row * width + i; if (inside[e] || inside[e - 1] || inside[e - width] || inside[e - width - 1]) { const a = corner(e - width - 1), b = corner(e - 1), c = corner(e), d = corner(e - width); corners.push(a, b, c, a, c, d); } }
  const walk = rings.flatMap(ring => ring.map((from, i) => [from, ring[(i + 1) % ring.length]] as const)), whole = walk.reduce((sum, [a, b]) => sum + Math.hypot(a[0] - b[0], a[1] - b[1]), 0), edge: number[] = [], edgeFeet: number[] = [], along: number[] = []; let gone = 0;
  for (const [a, b] of walk) {
    const far = Math.hypot(a[0] - b[0], a[1] - b[1]), parts = Math.max(1, Math.ceil(far / cell)), point = (j: number) => { const x = a[0] + ((b[0] - a[0]) * j) / parts, y = a[1] + ((b[1] - a[1]) * j) / parts; return [x - cx, cy - y, feetAt(grid, x, y)] as const; };
    for (let j = 0; j < parts; j++) { const p = point(j), q = point(j + 1), n = at.length / 3;
      for (const [x, y, value] of [p, q]) { const foot = low - thick / tall; at.push(x, y, zOf(value, perFoot), x, y, zOf(low, perFoot) - 2); heights.push(value, foot); lit.push(-1, -1); } corners.push(n, n + 1, n + 3, n, n + 3, n + 2);
      for (let i = 0; i < 3; i++) { edge.push(p[0], p[1], zOf(p[2], perFoot) + 0.3 + i * 0.12, q[0], q[1], zOf(q[2], perFoot) + 0.3 + i * 0.12); edgeFeet.push(p[2], q[2]); along.push((gone + (far * j) / parts) / whole, (gone + (far * (j + 1)) / parts) / whole); } }
    gone += far;
  }
  const land = shape({ position: [at, 3], feet: [heights, 1], lit: [lit, 1] }); land.setIndex(corners);
  const solid = add(new THREE.Mesh(land, keep(new THREE.ShaderMaterial({ uniforms, side: THREE.DoubleSide,
    vertexShader: `${MOVE} attribute float lit; varying float level, light; void main() { level = feet; light = lit; gl_Position = projectionMatrix * modelViewMatrix * vec4(moved(position, 0.0), 1.0); }`,
    fragmentShader: `uniform float low, high, lines, reach, front; varying float level, light; ${RAMP}
void main() { float t = (level - low) / max(1.0, high - low), wide = max(fwidth(level / lines), 1e-5), line = (1.0 - smoothstep(0.7, 1.7, abs(fract(level / lines - 0.5) - 0.5) / wide)) * (1.0 - smoothstep(0.22, 0.5, wide)), side = step(light, -0.5);
  float done = smoothstep(reach + 0.012 * (high - low), reach - 0.012 * (high - low), level), near = exp(-abs(level - reach) / (high - low) * 46.0) * front;
  vec3 top = ramp(t) * (0.20 + 1.35 * max(light, 0.0)), wall = ramp(t) * 0.26 * smoothstep(low - 0.35 * (high - low), low, level) + vec3(0.012, 0.005, 0.002);
  vec3 shade = mix(top, wall, side) * mix(0.10, 0.44, done) + vec3(1.0, 0.74, 0.36) * line * mix(0.02, mix(0.17, 0.24, side), done) * step(low, level) + vec3(1.1, 0.70, 0.30) * near;
  gl_FragColor = vec4(shade, 1.0); }` }))), 0);

  // ---- The border: traced first where the county stands, then carried up with it ----
  const rim = add(new THREE.LineSegments(shape({ position: [edge, 3], feet: [edgeFeet, 1], along: [along, 1] }), glowing(`${MOVE} attribute float along; varying float where; void main() { where = along; gl_Position = projectionMatrix * modelViewMatrix * vec4(moved(position, 0.08), 1.0); }`, "varying float where; uniform float trace; void main() { float behind = trace - where; if (behind < 0.0) discard; gl_FragColor = vec4(vec3(1.0, 0.72, 0.34) * (0.22 + 6.0 * exp(-behind * 40.0) * step(trace, 1.02)), 1.0); }")), 5);
  // The place it left stays outlined, so the piece and the gap read as the same county.
  const mark = add(new THREE.LineSegments(shape({ position: [edge, 3] }), glowing("void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", "uniform float form, settle; void main() { gl_FragColor = vec4(vec3(1.0, 0.55, 0.18) * 0.22 * form * settle, 1.0); }")), 5);

  // ---- Its rivers and towns, from the same records as the state's ----
  const within = (x: number, y: number) => Boolean(inside[Math.round((y - grid.y) / cell) * width + Math.round((x - grid.x) / cell)]) && x >= left && x <= right && y >= top && y <= bottom;
  const wet: number[] = [], wetFeet: number[] = [], reaches: { name: string; path: (readonly [number, number])[] }[] = [];
  for (const { name, line } of rivers) { let reach = reaches.find(item => item.name === name); for (let i = 1; i < line.length; i++) { const [ax, ay] = line[i - 1], [bx, by] = line[i]; if (Math.max(ax, bx) < left || Math.min(ax, bx) > right || Math.max(ay, by) < top || Math.min(ay, by) > bottom) continue;
    const parts = Math.max(1, Math.ceil(Math.hypot(ax - bx, ay - by) / 0.3)), point = (j: number) => [ax + ((bx - ax) * j) / parts, ay + ((by - ay) * j) / parts] as const;
    for (let j = 0; j < parts; j++) { const p = point(j), q = point(j + 1); if (!within(...p) || !within(...q)) continue; if (!reach) reaches.push(reach = { name, path: [] }); reach.path.push(p); for (const off of [-0.1, 0, 0.1]) for (const [x, y] of [p, q]) { const value = feetAt(grid, x, y); wet.push(x - cx + off, cy - y + off, zOf(value, perFoot) + 0.4); wetFeet.push(value); } } } }
  const blue = add(new THREE.LineSegments(shape({ position: [wet, 3], feet: [wetFeet, 1] }), glowing(`${MOVE} uniform float reach; varying float on; void main() { on = smoothstep(feet - 1.0, feet + 8.0, reach); gl_Position = projectionMatrix * modelViewMatrix * vec4(moved(position, 0.45 * form), 1.0); }`, "varying float on; void main() { gl_FragColor = vec4(vec3(0.06, 0.62, 0.85) * on, 1.0); }")), 5);
  const own = towns.filter(([x, y]) => within(x, y)).map(([x, y, people, name]) => ({ x, y, people, name, feet: feetAt(grid, x, y), tall: 3 * size + Math.sqrt(people) * 0.07 })).sort((a, b) => b.people - a.people);
  const beam: number[] = [], beamFeet: number[] = [], fade: number[] = [];
  for (const town of own) for (const off of town.people > 2500 ? [-0.12, 0, 0.12] : [0]) { const z = zOf(town.feet, perFoot); beam.push(town.x - cx + off, cy - town.y, z, town.x - cx + off, cy - town.y, z + 0.001); beamFeet.push(town.feet, town.feet); fade.push(0, town.tall); }
  const beams = add(new THREE.LineSegments(shape({ position: [beam, 3], feet: [beamFeet, 1], tip: [fade, 1] }), glowing(`${MOVE} uniform float reach; attribute float tip; varying float on; void main() { on = smoothstep(feet - 1.0, feet + 8.0, reach) * (tip > 0.0 ? 0.0 : 1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(moved(position, tip * smoothstep(feet - 1.0, feet + 30.0, reach)), 1.0); }`, "varying float on; void main() { gl_FragColor = vec4(vec3(1.5, 1.05, 0.55) * on, 1.0); }")), 5);
  const dots = add(new THREE.Points(shape({ position: [own.flatMap(town => [town.x - cx, cy - town.y, zOf(town.feet, perFoot)]), 3], feet: [own.map(town => town.feet), 1], big: [own.map(town => 1.3 + Math.sqrt(town.people) / 110), 1] }), glowing(`${MOVE} uniform float reach, pixel; attribute float big; varying float on; void main() { on = smoothstep(feet - 1.0, feet + 8.0, reach); vec4 view = modelViewMatrix * vec4(moved(position, 0.5), 1.0); gl_Position = projectionMatrix * view; gl_PointSize = clamp(big * 900.0 * pixel / -view.z, 5.0 * pixel, 34.0 * pixel); }`, "varying float on; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; gl_FragColor = vec4(vec3(1.4, 1.05, 0.6) * (pow(1.0 - r, 3.0) * 0.7 + smoothstep(0.4, 0.1, r)) * on, 1.0); }")), 6);
  const parts = [solid, mark, blue, beams, dots], middle = [(left + right) / 2 - cx, cy - (top + bottom) / 2] as const;

  let pose = risePose(0), settle = 1;
  const spot = (x: number, y: number, value: number, over = 0): Vec => { const from = zOf(value, perFoot); return [x - cx, cy - y, from + (base + thick + (value - low) * tall + pose.up * raise - from) * pose.form * settle + over]; };
  const plain = (value: number) => `${(Math.round(value / 10) * 10).toLocaleString("en-US")} feet`;
  return {
    group, low, high, lines, middle, floor: base, size,
    /** Sets the moment, and how much of the rise is left while it settles back. */
    pose(t: number, kept = 1) {
      pose = risePose(t); settle = kept; const reach = low + (high - low) * pose.climb; for (const [name, value] of Object.entries({ form: pose.form, up: pose.up, settle, reach, front: pose.front * settle, trace: pose.trace })) uniforms[name].value = value;
      for (const item of parts) item.visible = pose.apart; rim.visible = true; return pose;
    },
    /** The words that stand on the county now. `side` is the direction of the screen's right, where the height is read. */
    labels(side: readonly [number, number]): CountyLabel[] {
      const reach = Math.min(high, low + (high - low) * pose.climb), edgeAt = rings.flat().reduce((best, point) => (point[0] - cx) * side[0] + (cy - point[1]) * side[1] > (best[0] - cx) * side[0] + (cy - best[1]) * side[1] ? point : best), reached = (value: number) => settle * smooth(value - 1, value + 20, reach + 21 * pose.ends) * smooth(0, 0.2, pose.climb);
      return [
        { id: "height", kind: "height", words: plain(reach), at: spot(edgeAt[0], edgeAt[1], reach), shown: pose.front * settle },
        { id: "high", kind: "end", words: "Highest ground", note: `about ${plain(high)}`, at: spot(found.highAt[0], found.highAt[1], high), shown: pose.ends * settle },
        { id: "low", kind: "end", words: "Lowest ground", note: `about ${plain(low)}`, at: spot(found.lowAt[0], found.lowAt[1], low), shown: pose.ends * settle },
        ...own.slice(0, 4).map((town): CountyLabel => ({ id: `town-${town.name}`, kind: "town", words: town.name, at: spot(town.x, town.y, town.feet, 1.6 * size), shown: reached(town.feet) })),
        ...reaches.sort((a, b) => b.path.length - a.path.length).slice(0, 2).filter(item => item.path.length > 24).map((item): CountyLabel => { const [x, y] = item.path[Math.floor(item.path.length * 0.35)], value = feetAt(grid, x, y); return { id: `river-${item.name}`, kind: "river", words: item.name, at: spot(x, y, value, 0.5), shown: reached(value) }; }),
      ];
    },
    dispose: () => { for (const item of made) item.dispose(); },
  };
}
export type CountyRise = ReturnType<typeof countyRise>;
