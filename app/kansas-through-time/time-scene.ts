// The solid Kansas on /kansas-through-time: every county the law had drawn in the chosen year, cut from the ground and
// standing at its own figure. All of it is one mesh; a small table of heights and colors moves it, so changing the year
// costs the same on a phone as holding still. Heights spring to each new year. The still, settled height is the figure.
import { readGround } from "../journey/scene";
import { pathRings } from "./skyline-3d";

type Three = typeof import("three");
export type TimeShape = { id: string; fips: string | null; path: string };
export type Tone = readonly [number, number, number];
/** What one shape shows: scene height, color, how much light it gives off (0 to 1); null when it is not on the map that year. */
export type Standing = { z: number; tone: Tone; glow: number } | null;
export type TimeState = {
  standing: (shape: TimeShape) => Standing;
  /** Height of the "usual" line for measures compared with a normal; 0 when there is none. */
  usual: number;
  /** Scene height of each line on the cut sides, counted from the usual line; 0 for none. */
  rung: number;
  /** The visitor's county, which gets a beam of light, and counties in a story, which only get a bright outline. */
  picked: string | null; marked: readonly string[];
  /** 0 at the first year and 1 at the last: the state turns slightly as time passes. */
  along: number;
};
export type Spot = { x: number; y: number; shown: boolean };
export type TimeScene = {
  show: (state: TimeState, jump?: boolean) => void;
  /** Where a county's top is on the screen. */
  spot: (fips: string) => Spot;
  /** Advance and draw one frame now; used for still pictures. */
  step: (seconds: number) => void;
  dispose: () => void;
};
type Options = { host: HTMLElement; shapes: readonly TimeShape[]; labels: ReadonlyMap<string, readonly [number, number]>; width: number; height: number; groundHref: string; reduced: boolean;
  /** Screen height to leave free above and below the state, for the words and the year control. */
  clear: (width: number, height: number) => { top: number; bottom: number };
  manual?: boolean; onDraw?: () => void; onTap?: (fips: string | null) => void; onHover?: (fips: string | null) => void; onLost?: () => void };

const HEAD = `precision highp float; precision highp sampler2D;
uniform sampler2D table; uniform float mirror;
attribute vec4 part; // shape, 0 foot or 1 top, side normal
varying vec3 spot, tone; varying float top, glow, facing, own; varying vec2 side;
void read() { int i = int(part.x + 0.5); vec4 a = texelFetch(table, ivec2(i, 0), 0), b = texelFetch(table, ivec2(i, 1), 0); top = a.x; glow = a.y; own = a.w; facing = a.z; tone = b.rgb; side = part.zw; }`;
const SOLID_VERTEX = `${HEAD}
void main() { read(); spot = vec3(position.xy, part.y * top); vec3 at = spot; at.z *= mirror; if (facing < 0.01) at = vec3(0.0, 0.0, -9999.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0); }`;
const SOLID_FRAGMENT = `precision highp float;
uniform sampler2D ground; uniform vec2 size, texel; uniform float mirror, usual, rung, lined;
varying vec3 spot, tone; varying float top, glow, facing, own; varying vec2 side;
float feet(vec2 uv) { return texture2D(ground, uv).r; }
void main() {
  vec3 color;
  if (length(side) < 0.5) {
    vec2 uv = vec2(spot.x / size.x + 0.5, 0.5 - spot.y / size.y);
    float dx = feet(uv + vec2(texel.x, 0.0)) - feet(uv - vec2(texel.x, 0.0)), dy = feet(uv + vec2(0.0, texel.y)) - feet(uv - vec2(0.0, texel.y));
    vec3 n = normalize(vec3(-dx * 26.0, dy * 26.0, 1.0));
    float light = max(0.0, dot(n, normalize(vec3(-0.72, 0.42, 0.55))));
    color = tone * (0.30 + 1.25 * light * light + 0.14 * glow) + mix(vec3(1.0, 0.86, 0.6), tone, 0.6) * pow(light, 10.0) * (0.10 + 0.30 * glow);
  } else {
    float lit = 0.55 + 0.45 * max(0.0, dot(normalize(side), normalize(vec2(-0.55, -0.83)))), under = top - spot.z;
    vec3 earth = mix(vec3(0.085, 0.052, 0.034), vec3(0.17, 0.11, 0.07), 0.5 + 0.5 * sin(spot.z * 0.5 + 1.7 * sin(spot.z * 0.19)));
    color = earth * lit * (0.35 + 0.65 * smoothstep(0.0, 60.0, spot.z));
    color += tone * lit * (0.75 * exp(-under / 13.0) + 0.30 * exp(-under / 46.0));
    if (rung > 0.0) { float at = (spot.z - usual) / rung, wide = fwidth(at), near = abs(fract(at - 0.5) - 0.5); color += tone * lit * 0.55 * lined * (1.0 - smoothstep(wide * 0.6, wide * 1.6, near)) * smoothstep(0.55, 0.12, wide); }
    if (usual > 0.0) { float wide = fwidth(spot.z), near = abs(spot.z - usual); color = mix(color, vec3(1.0, 0.86, 0.55), 1.0 - smoothstep(wide * 0.8, wide * 1.9, near)); }
    float wide = fwidth(spot.z); color = mix(color, tone * 1.15 + 0.16, (1.0 - smoothstep(wide * 0.7, wide * 2.0, under)) * 0.85);
  }
  color = mix(color, color * 1.25 + vec3(0.13, 0.09, 0.03), own);
  if (mirror < 0.0) { float fade = 0.34 * exp(-spot.z / 26.0); gl_FragColor = vec4(color * fade, fade); }
  else gl_FragColor = vec4(color, 1.0);
}`;
const LIGHT_VERTEX = `${HEAD} uniform float reach; varying float up;
void main() { read(); up = part.y; float tall = (own > 0.75 ? 95.0 : reach * glow); spot = vec3(position.xy, top + up * tall); if (facing < 0.01 || tall < 1.0) spot.z = -9999.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(spot, 1.0); }`;
const LIGHT_FRAGMENT = `precision highp float; varying float up, glow, own; varying vec3 tone;
void main() { float fade = pow(1.0 - up, 2.4); vec3 color = own > 0.75 ? vec3(1.0, 0.82, 0.46) * 0.55 : (tone * 0.9 + 0.08) * glow * 0.34; gl_FragColor = vec4(color * fade, 0.0); }`;
const EDGE_VERTEX = `${HEAD}
void main() { read(); spot = vec3(position.xy, top + 0.25); if (facing < 0.01) spot.z = -9999.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(spot, 1.0); }`;
const EDGE_FRAGMENT = `precision highp float; varying float glow, own; varying vec3 tone;
void main() { gl_FragColor = vec4(own > 0.25 ? vec3(1.0, 0.92, 0.7) : tone * 0.35 + vec3(0.10, 0.08, 0.05) + glow * 0.30 * (tone + 0.2), 0.0); }`;

export async function startTimeScene({ host, shapes, labels, width, height, groundHref, reduced, clear, manual, onDraw, onTap, onHover, onLost }: Options): Promise<TimeScene> {
  const [THREE, ground] = await Promise.all([import("three") as Promise<Three>, fetch(groundHref).then(response => { if (!response.ok) throw new Error("The ground file did not load."); return response.json(); }).then(readGround)]);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance", preserveDrawingBuffer: Boolean(manual) });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the shaders already work in screen colors
  renderer.setClearColor(0, 0);
  const canvas = renderer.domElement; canvas.setAttribute("aria-hidden", "true");
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 10, 8000); camera.up.set(0, 0, 1);
  const cx = width / 2, cy = height / 2, headroom = 110;

  // ---- One mesh for every shape in the boundary atlas ----
  const solid = { at: [] as number[], part: [] as number[] }, light = { at: [] as number[], part: [] as number[] }, edge = { at: [] as number[], part: [] as number[] };
  const add = (into: typeof solid, x: number, y: number, ...part: [number, number, number, number]) => { into.at.push(x, y, 0); into.part.push(...part); };
  const outlines = shapes.map(shape => pathRings(shape.path).filter(ring => ring.length >= 3).map(ring => {
    const points = ring.map(([x, y]) => new THREE.Vector2(x - cx, cy - y));
    if (points[0].equals(points.at(-1)!)) points.pop();
    return THREE.ShapeUtils.isClockWise(points) ? points.reverse() : points;
  }).filter(points => points.length >= 3));
  outlines.forEach((rings, i) => { for (const ring of rings) {
    for (const face of THREE.ShapeUtils.triangulateShape(ring, [])) for (const corner of face) add(solid, ring[corner].x, ring[corner].y, i, 1, 0, 0);
    ring.forEach((a, k) => {
      const b = ring[(k + 1) % ring.length], long = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = (b.y - a.y) / long, ny = (a.x - b.x) / long;
      for (const into of [solid, light]) for (const [p, up] of [[a, 0], [b, 0], [b, 1], [a, 0], [b, 1], [a, 1]] as const) add(into, p.x, p.y, i, up, nx, ny);
      add(edge, a.x, a.y, i, 1, 0, 0); add(edge, b.x, b.y, i, 1, 0, 0);
    });
  } });
  const geometry = ({ at, part }: typeof solid) => { const made = new THREE.BufferGeometry(); made.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); made.setAttribute("part", new THREE.Float32BufferAttribute(part, 4)); return made; };
  const count = shapes.length, cells = new Float32Array(count * 8), table = new THREE.DataTexture(cells, count, 2, THREE.RGBAFormat, THREE.FloatType);
  const half = new Uint16Array(ground.feet.length); ground.feet.forEach((feet, i) => { half[i] = THREE.DataUtils.toHalfFloat((feet - ground.low) / (ground.high - ground.low)); });
  const groundTexture = new THREE.DataTexture(half, ground.width, ground.height, THREE.RedFormat, THREE.HalfFloatType);
  groundTexture.minFilter = groundTexture.magFilter = THREE.LinearFilter; groundTexture.needsUpdate = true;
  const shared = { table: { value: table }, ground: { value: groundTexture }, size: { value: new THREE.Vector2(width, height) }, texel: { value: new THREE.Vector2(1 / ground.width, 1 / ground.height) }, usual: { value: 0 }, rung: { value: 0 }, lined: { value: 1 }, reach: { value: 90 } };
  const glowing = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation } as const;
  const material = (vertexShader: string, fragmentShader: string, mirror: number, rest: object = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...shared, mirror: { value: mirror } }, ...rest });
  const solidShape = geometry(solid), lightShape = geometry(light), edgeShape = geometry(edge);
  const parts = [
    new THREE.Mesh(solidShape, material(SOLID_VERTEX, SOLID_FRAGMENT, -1, { side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor })),
    new THREE.Mesh(solidShape, material(SOLID_VERTEX, SOLID_FRAGMENT, 1, { side: THREE.DoubleSide })),
    new THREE.LineSegments(edgeShape, material(EDGE_VERTEX, EDGE_FRAGMENT, 1, glowing)),
    new THREE.Mesh(lightShape, material(LIGHT_VERTEX, LIGHT_FRAGMENT, 1, glowing)),
  ];
  parts.forEach((part, i) => { part.frustumCulled = false; part.renderOrder = i; scene.add(part); });

  // ---- Springs: height, color and light all chase the year under the finger ----
  const now = shapes.map(() => ({ z: 0, speed: 0, tone: [0.2, 0.15, 0.1] as number[], glow: 0, on: 0 })), goal: Standing[] = shapes.map(() => null);
  const view = { along: 0.5, usual: 0, rung: 0 };
  let state: TimeState | null = null, box = { width: 1, height: 1 }, frame = 0, last = 0, disposed = false, slow = 0, ratio = 1;
  // The four corners of the state and the room its counties need above them, kept inside the free part of the screen.
  const corners = [-cx, cx].flatMap(x => [-cy, cy].flatMap(y => [0, headroom].map(z => new THREE.Vector3(x, y, z)))), corner = new THREE.Vector3();
  const place = () => {
    const tall = box.height > box.width, turn = ((tall ? -40 : -9) + (view.along - 0.5) * (tall ? 18 : 26)) * Math.PI / 180, tilt = (tall ? 40 : 30) * Math.PI / 180;
    const { top, bottom } = clear(box.width, box.height), room = Math.max(80, box.height - top - bottom);
    camera.aspect = box.width / box.height; camera.clearViewOffset(); camera.updateProjectionMatrix();
    let distance = 2400, x0 = 0, x1 = 0, y0 = 0, y1 = 0;
    for (let round = 0; round < 4; round++) {
      camera.position.set(Math.sin(turn) * Math.cos(tilt) * distance, -Math.cos(turn) * Math.cos(tilt) * distance, Math.sin(tilt) * distance); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
      x0 = y0 = Infinity; x1 = y1 = -Infinity;
      for (const at of corners) { corner.copy(at).project(camera); const x = ((corner.x + 1) / 2) * box.width, y = ((1 - corner.y) / 2) * box.height; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      distance *= Math.max((x1 - x0) / (box.width * (tall ? 1.12 : 0.97)), (y1 - y0) / room);
    }
    camera.setViewOffset(box.width, box.height, (x0 + x1) / 2 - box.width / 2, (y0 + y1) / 2 - (top + room / 2), box.width, box.height);
    camera.updateProjectionMatrix();
  };
  const advance = (seconds: number, jump: boolean) => {
    if (!state) return false;
    let moving = false;
    const ease = jump ? 1 : 1 - Math.exp(-seconds * 13), steps = Math.max(1, Math.ceil(seconds / 0.008)), dt = seconds / steps;
    const usual = state.usual;
    view.usual += (usual - view.usual) * ease; view.rung = state.rung; view.along += (state.along - view.along) * (jump ? 1 : 1 - Math.exp(-seconds * 5));
    if (Math.abs(state.along - view.along) > 0.0005 || Math.abs(usual - view.usual) > 0.05) moving = true;
    for (let i = 0; i < count; i++) {
      const want = goal[i], is = now[i];
      if (!want) { is.on = 0; is.speed = 0; } else {
        is.on = 1;
        if (jump) { is.z = want.z; is.speed = 0; } else for (let k = 0; k < steps; k++) { is.speed += ((want.z - is.z) * 330 - is.speed * 25) * dt; is.z += is.speed * dt; }
        for (let c = 0; c < 3; c++) is.tone[c] += (want.tone[c] - is.tone[c]) * ease;
        is.glow += (want.glow - is.glow) * ease;
        if (Math.abs(want.z - is.z) > 0.05 || Math.abs(is.speed) > 0.5 || Math.abs(want.glow - is.glow) > 0.005) moving = true; else { is.z = want.z; is.speed = 0; }
      }
      cells.set([Math.max(0.5, is.z), is.glow, is.on, shapes[i].fips === null ? 0 : shapes[i].fips === state.picked ? 1 : state.marked.includes(shapes[i].fips!) ? 0.5 : 0], i * 4);
      cells.set(is.tone, (count + i) * 4);
    }
    table.needsUpdate = true; shared.usual.value = view.usual > 1 ? view.usual : 0; shared.rung.value = view.rung;
    return moving;
  };
  const draw = () => { place(); renderer.render(scene, camera); onDraw?.(); };
  const tick = (time: number) => {
    frame = 0;
    if (disposed) return;
    const gap = (time - last) / 1000; last = time;
    const moving = advance(Math.min(0.05, gap || 0.016), reduced); draw();
    // Fewer pixels, never fewer counties, when a phone cannot keep up.
    if (moving && gap < 0.5) { slow = slow * 0.9 + gap * 0.1; if (slow > 0.03 && ratio > 1) { ratio = Math.max(1, ratio - 0.25); slow = 0.016; resize(); } }
    if (moving) wake();
  };
  const wake = () => { if (!manual && !frame && !disposed) { frame = requestAnimationFrame(time => { if (time - last > 200) last = time - 16; tick(time); }); } };
  const resize = () => { box = { width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight) }; renderer.setPixelRatio(ratio); renderer.setSize(box.width, box.height); wake(); };
  ratio = manual ? devicePixelRatio : Math.min(devicePixelRatio, 2);

  // ---- Reading the county under a finger ----
  const caster = new THREE.Raycaster(), pointer = new THREE.Vector2(), meet = new THREE.Vector3(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const within = (ring: { x: number; y: number }[], x: number, y: number) => { let odd = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i].y > y) !== (ring[j].y > y) && x < ((ring[j].x - ring[i].x) * (y - ring[i].y)) / (ring[j].y - ring[i].y) + ring[i].x) odd = !odd; return odd; };
  const countyAt = (event: MouseEvent) => {
    const area = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - area.left) / area.width) * 2 - 1, 1 - ((event.clientY - area.top) / area.height) * 2); caster.setFromCamera(pointer, camera);
    // Walk down the line of sight: the first shape whose top is above it there is the one being looked at.
    for (let z = 260; z >= 0; z -= 3) {
      plane.constant = -z; if (!caster.ray.intersectPlane(plane, meet)) continue;
      const i = shapes.findIndex((shape, k) => now[k].on && now[k].z >= z && outlines[k].some(ring => within(ring, meet.x, meet.y)));
      if (i >= 0) return shapes[i].fips;
    }
    return null;
  };
  const tap = (event: MouseEvent) => onTap?.(countyAt(event)), hover = (event: PointerEvent) => { if (event.pointerType === "mouse" && !event.buttons) onHover?.(countyAt(event)); }, leave = () => onHover?.(null);
  const lost = (event: Event) => { event.preventDefault(); if (!disposed) onLost?.(); };
  canvas.addEventListener("webglcontextlost", lost); canvas.addEventListener("click", tap); canvas.addEventListener("pointermove", hover); canvas.addEventListener("pointerleave", leave);
  const watcher = new ResizeObserver(resize); watcher.observe(host); host.append(canvas); resize();

  const point = new THREE.Vector3();
  return {
    show: (next, jump) => {
      const first = !state; state = next;
      const before = new Map<string, number>(); shapes.forEach((shape, i) => { if (shape.fips && goal[i]) before.set(shape.fips, now[i].z); });
      shapes.forEach((shape, i) => {
        const want = next.standing(shape);
        // A county redrawn by the law keeps its height; one drawn for the first time grows from the table.
        if (want && !goal[i]) { now[i].z = (shape.fips && before.get(shape.fips)) || 1; now[i].speed = 0; now[i].tone = [...want.tone]; }
        goal[i] = want;
      });
      if (first || jump) { advance(0.016, true); if (!manual) draw(); }
      wake();
    },
    spot: fips => {
      const i = shapes.findIndex((shape, k) => shape.fips === fips && now[k].on), at = labels.get(fips);
      if (i < 0 || !at) return { x: 0, y: 0, shown: false };
      point.set(at[0] - cx, cy - at[1], now[i].z).project(camera);
      return { x: ((point.x + 1) / 2) * box.width, y: ((1 - point.y) / 2) * box.height, shown: point.z < 1 };
    },
    step: seconds => { advance(seconds, false); draw(); },
    dispose: () => {
      disposed = true; cancelAnimationFrame(frame); watcher.disconnect();
      canvas.removeEventListener("webglcontextlost", lost); canvas.removeEventListener("click", tap); canvas.removeEventListener("pointermove", hover); canvas.removeEventListener("pointerleave", leave);
      for (const part of parts) (part.material as { dispose: () => void }).dispose();
      for (const item of [solidShape, lightShape, edgeShape, table, groundTexture]) item.dispose();
      renderer.dispose(); canvas.remove();
    },
  };
}
