// Kansas as one solid block of prairie, for the opening view: measured heights lit from the side the sun or moon is on,
// wheat gold in the west and bluestem green in the east, with rivers and town lights painted on the land itself, so nothing
// can stand up from it. The colors follow place and height and are not a map of what grows there.
import type { ArriveMap } from "../arrive-model";
import { cityReach, spreadLights, type Home } from "../city-lights";
import { around, countyIds, feetAt, zOf, type Grid } from "../light-table-ground";
import type { Rivers } from "../light-table-model";
import { drawn } from "../arrive-model";
import { NO_LOG } from "./cuts";
import { drawSigns } from "./signs";
import { drawTracks, type Track } from "./tornadoes";

type Three = typeof import("three");
type Point = readonly [number, number];
/** South of every place in Kansas: nothing is cut away. */
export const WHOLE = 1e5;
const pause = () => new Promise<void>(done => setTimeout(done));
const canvas = (width: number, height: number) => { const made = document.createElement("canvas"); made.width = Math.round(width); made.height = Math.round(height); return made; };

/** Heights with single-point spikes evened out, so the land reads as land. No height moves by more than its own neighbors differ. */
export function evened({ width, height, feet }: Pick<Grid, "width" | "height" | "feet">): Float32Array {
  const across = new Float32Array(feet.length), out = new Float32Array(feet.length);
  for (let i = 0; i < feet.length; i++) { const x = i % width; across[i] = (feet[x ? i - 1 : i] + 2 * feet[i] + feet[x < width - 1 ? i + 1 : i]) / 4; }
  for (let i = 0; i < feet.length; i++) out[i] = (across[i >= width ? i - width : i] + 2 * across[i] + across[i < width * (height - 1) ? i + width : i]) / 4;
  return out;
}

const COMMON = `uniform sampler2D relief, ink, glow; uniform vec2 size; uniform vec3 toLight, sun, sky; uniform float power, fill, perFoot, tall, front, asleep; uniform vec2 dusk; uniform float rivers, towns, cut;
vec3 toned(vec3 c) { c = max(c, 0.0); c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14); return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }
float awake(float x) { return mix(asleep, 1.0, smoothstep(-110.0, 110.0, x - front)); }`;
const TOP = `${COMMON} varying vec2 at; uniform sampler2D paint, before; uniform sampler2D nearRelief, nearInk; uniform vec4 nearBox; uniform float nearOn; uniform float painted, turn, radarOn, signsOn; uniform sampler2D radar, signs; uniform vec2 state; uniform sampler2D own; uniform vec4 ownBox; uniform float dim, chosen, warmth;
void main() {
  vec3 marks = texture2D(ink, at / size).rgb; if (marks.b < 0.5 || at.y > cut) discard;
  vec2 box = (at - ownBox.xy) / ownBox.zw; float mine = chosen > 0.5 && box.x > 0.0 && box.y > 0.0 && box.x < 1.0 && box.y < 1.0 ? texture2D(own, box).r : 0.0, border = chosen > 0.5 && box.x > 0.0 && box.y > 0.0 && box.x < 1.0 && box.y < 1.0 ? texture2D(own, box).g : 0.0;
  // A chosen county has its own finer heights, rivers and lights, for when it fills the view.
  vec2 spot2 = (at - nearBox.xy) / nearBox.zw; float fine = nearOn * mine * step(0.0, spot2.x) * step(0.0, spot2.y) * step(spot2.x, 1.0) * step(spot2.y, 1.0);
  vec4 land = mix(texture2D(relief, at / size), texture2D(nearRelief, spot2), fine); marks.rg = mix(marks.rg, texture2D(nearInk, spot2).rg, fine); float steep = perFoot * tall, ridge = land.z, here = land.w * steep;
  vec3 n = normalize(vec3(-land.x * steep, land.y * steep, 1.0));
  // The shadow of higher ground, found by walking toward the light.
  float shadow = 1.0, level = length(toLight.xy), climb = toLight.z / level, far = 0.9; vec2 way = vec2(toLight.x, -toLight.y) / level;
  for (int i = 0; i < 11; i++) { float over = texture2D(relief, (at + way * far) / size).w * steep - here - climb * far; shadow = min(shadow, 1.0 - smoothstep(-0.3, 1.3, over)); far *= 1.36; }
  float face = max(0.0, dot(n, toLight)), open = clamp(0.80 + 0.55 * ridge, 0.35, 1.15);
  vec3 body = mix(vec3(0.50, 0.25, 0.11), vec3(0.58, 0.385, 0.14), smoothstep(60.0, 420.0, at.x)); body = mix(body, vec3(0.17, 0.25, 0.065), smoothstep(440.0, 880.0, at.x));
  body = mix(body * 0.55, body * 1.15 + vec3(0.05, 0.03, 0.0), smoothstep(-0.6, 0.6, ridge));
  float lit = awake(at.x - 500.0); vec3 c = body * (sun * power * face * shadow * lit + sky * fill * open * mix(0.8, 1.0, lit));
  float flown = smoothstep(0.0, 0.35, rivers * 1.35 - (1.0 - at.x / 1000.0)), night = mix(dusk.x, dusk.y, at.x / 1000.0);
  c = mix(c, vec3(0.06, 0.36, 0.62) * mix(1.0, 0.55, night) * (0.75 + 0.6 * face) * 1.45, marks.r * 0.95 * flown);
  float up = smoothstep(0.0, 0.35, towns * 1.35 - (1.0 - at.x / 1000.0));
  c += (vec3(1.0, 0.44, 0.10) * texture2D(glow, at / size).r * mix(0.03, 0.42, night) * (0.35 + open * 0.6) + vec3(1.0, 0.66, 0.26) * marks.g * mix(0.45, 1.5, night)) * up;
  // A chosen county is lit as one warm shape with a broad border, and the rest goes quiet. Under a topic's colors only the rest goes quiet.
  c = c * (1.0 + 0.9 * mine * warmth) + vec3(0.30, 0.17, 0.045) * (0.45 + 0.75 * face + 0.25 * ridge) * mine * warmth;
  // A topic's colors are the legend's own: only the hills shade them, so a color reads the same at every hour.
  vec3 told = mix(texture2D(before, at / size).rgb, texture2D(paint, at / size).rgb, turn);
  told *= clamp(0.70 + 0.44 * face * mix(0.6, 1.0, shadow) + 0.12 * ridge, 0.58, 1.14); float quiet = mix(dim, 1.0, mine);
  told = mix(told, vec3(0.16, 0.50, 0.72) * (0.7 + 0.4 * face), marks.r * 0.55 * flown * step(0.01, rivers));
  vec3 done = mix(toned(c * quiet), told * mix(quiet, 1.0, 0.35), painted);
  // Alerts, and then the radar's own colors, lie on the land. The hills shade them a little, and the night doesn't.
  vec2 where = at / state; float shade = clamp(0.74 + 0.36 * face + 0.10 * ridge, 0.66, 1.08);
  vec4 sign = texture2D(signs, where) * signsOn, rain = texture2D(radar, where) * radarOn * 0.92;
  done = done * (1.0 - sign.a) + sign.rgb; done = done * (1.0 - rain.a) + rain.rgb * shade;
  // A storm warning's own line stays on top of the rain. A county's tint stays under it, so it can't change what the rain's color says.
  float edge = smoothstep(0.66, 0.9, sign.a); done = mix(done, sign.rgb / max(sign.a, 0.01), edge);
  done = mix(done, vec3(1.0, 0.86, 0.55), border * warmth * 0.9);
  gl_FragColor = vec4(done, 1.0);
}`;
const SIDE = `${COMMON} varying float depth; varying vec3 n, spot; uniform float dim, middle;
void main() {
  if (middle - spot.y > cut) discard;
  vec3 out3 = normalize(n); if (dot(out3, cameraPosition - spot) < 0.0) out3 = -out3;
  float lit = awake(spot.x), lines = (spot.z / (perFoot * tall) + 1640.0) / 500.0, wide = max(fwidth(lines), 1e-4), line = 1.0 - smoothstep(0.7, 1.7, abs(fract(lines - 0.5) - 0.5) / wide);
  vec3 body = vec3(0.44, 0.27, 0.15), c = body * (sun * power * max(0.0, dot(out3, toLight)) * 0.8 * lit + sky * fill * 0.75 * mix(0.8, 1.0, lit)) * mix(1.0, 0.42, depth * depth) * (1.0 - 0.16 * line) + body * 0.5 * smoothstep(0.03, 0.0, depth) * lit * (0.3 + 0.35 * power);
  gl_FragColor = vec4(toned(c * dim), 1.0);
}`;

type Options = { THREE: Three; map: ArriveMap; grid: Grid; edge: readonly Point[]; homes: readonly Home[]; /** Drawing units for each foot, at the stretch the county pages use. */ perFoot: number; /** Drawn small, as on a phone: fewer, larger marks. */ small: boolean };
export async function prairie({ THREE, map, grid, edge, homes, perFoot, small }: Options) {
  const { width, height, step } = grid, cx = map.width / 2, cy = map.height / 2, size = { x: width * step, y: height * step };
  const even = evened(grid); await pause(); const calm = { ...grid, feet: even as unknown as Uint16Array }, level = around(calm, Math.round(18 / step)); await pause();
  // Slope east, slope south, how far the point stands over the land around it, and its height, in one image.
  const half = THREE.DataUtils.toHalfFloat, packed = new Uint16Array(width * height * 4);
  for (let row = 0; row < height; row++) { if (row % 64 === 63) await pause(); for (let column = 0; column < width; column++) {
    const i = row * width + column, left = column ? i - 1 : i, right = column < width - 1 ? i + 1 : i, up = row ? i - width : i, down = row < height - 1 ? i + width : i;
    packed[i * 4] = half((even[right] - even[left]) / ((right - left || 1) * step)); packed[i * 4 + 1] = half((even[down] - even[up]) / (((down - up) / width || 1) * step));
    packed[i * 4 + 2] = half(Math.max(-1, Math.min(1, (even[i] - level[i]) / 110))); packed[i * 4 + 3] = half(even[i] - 1640);
  } }
  const relief = new THREE.DataTexture(packed, width, height, THREE.RGBAFormat, THREE.HalfFloatType); relief.magFilter = relief.minFilter = THREE.LinearFilter; relief.needsUpdate = true;
  await pause();

  // Rivers in red, town lights in green and the state itself in blue, all in one drawing that lies on the land.
  const wide = small ? 2048 : 4096, scale = wide / size.x, sheet = canvas(wide, size.y * scale), pen = sheet.getContext("2d")!; pen.scale(scale, scale); pen.globalCompositeOperation = "lighter"; pen.lineCap = pen.lineJoin = "round";
  const whole = new Path2D(`M${edge.map(point => point.join(" ")).join("L")}Z`); pen.fillStyle = "#00f"; pen.fill(whole);
  const ids = countyIds({ x: 0, y: 0, step: 1, width: Math.ceil(map.width) + 1, height: Math.ceil(map.height) + 1 }, map), across = Math.ceil(map.width) + 1;
  const spots = spreadLights(homes, (x, y) => x >= 0 && y >= 0 && x < map.width && y < map.height && ids[Math.round(y) * across + Math.round(x)] > 0), dot = canvas(64, 64), ring = dot.getContext("2d")!, soft = ring.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, force] of [[0, 1], [0.35, 0.45], [1, 0]] as const) soft.addColorStop(at, `rgba(0, 255, 0, ${force})`); ring.fillStyle = soft; ring.fillRect(0, 0, 64, 64);
  const large = small ? 1.7 : 1; await pause();
  for (const { town, order, x, y, force } of spots) { const reach = large * (order ? 0.75 : 1.1 + 0.42 * Math.log10(1 + homes[town].people / 200)); pen.globalAlpha = order ? 0.5 * Math.min(1, force) : 1; pen.drawImage(dot, x - reach, y - reach, reach * 2, reach * 2); }
  pen.globalAlpha = 1; await pause();
  const halo = canvas(512, (512 * size.y) / size.x), brush = halo.getContext("2d")!; brush.scale(512 / size.x, 512 / size.x); brush.fillStyle = "#000"; brush.fillRect(0, 0, size.x, size.y); brush.globalCompositeOperation = "lighter";
  for (const { x, y, people } of homes) { const reach = 5 + cityReach(people) * 2.1, force = Math.min(0.75, 0.1 + 0.09 * Math.log2(1 + people / 700)), light = brush.createRadialGradient(x, y, 0, x, y, reach); for (let i = 0; i <= 8; i++) light.addColorStop(i / 8, `rgba(255, 0, 0, ${force * (1 - i / 8) ** 2.4})`); brush.fillStyle = light; brush.fillRect(x - reach, y - reach, reach * 2, reach * 2); }
  const painted = (from: HTMLCanvasElement) => { const made = new THREE.CanvasTexture(from); made.flipY = false; made.anisotropy = 8; return made; }, ink = painted(sheet), glow = painted(halo);
  const patch = canvas(512, 512), own = painted(patch);
  // Two sheets for a topic's colors, so one year turns into the next.
  const sheets = [0, 1].map(() => { const made = canvas(small ? 1024 : 2048, ((small ? 1024 : 2048) * size.y) / size.x); return { made, pen: made.getContext("2d")!, image: painted(made) }; }); let front = 0;
  // The radar's picture and the alerts, each in the model's own box. Their colors are kept with their own strength, so an edge has no dark line.
  const clear = canvas(2, 2), laid = (from: HTMLCanvasElement) => { const made = painted(from); made.premultiplyAlpha = true; return made; }, signSheet = canvas(small ? 1536 : 3072, ((small ? 1536 : 3072) * map.height) / map.width), signs = laid(signSheet); let radar = laid(clear);
  const outlines = new Map(map.counties.map(county => [county.fips, new Path2D(county.path)]));

  const value = <T,>(first: T) => ({ value: first });
  const uniforms = { relief: value(relief), ink: value(ink), glow: value(glow), own: value(own), ownBox: value(new THREE.Vector4(0, 0, 1, 1)), size: value(new THREE.Vector2(size.x, size.y)), toLight: value(new THREE.Vector3(0.6, -0.4, 0.6)), sun: value(new THREE.Vector3()), sky: value(new THREE.Vector3()), power: value(1), fill: value(1),
    perFoot: value(perFoot), /** The share of the county pages' stretch the land has now. */ tall: value(1), /** Light has reached the land east of here; the rest is at `asleep` of it. */ front: value(-1e4), asleep: value(1), /** How much of the night has come, at the west and east edges. */ dusk: value(new THREE.Vector2()), rivers: value(1), towns: value(1), dim: value(1), chosen: value(0), /** How brightly a chosen county is lit as a shape of its own. */ warmth: value(0), floor: value(0), paint: value(sheets[0].image), before: value(sheets[1].image), painted: value(0), turn: value(1), state: value(new THREE.Vector2(map.width, map.height)), radar: value(radar), radarOn: value(0), signs: value(signs), signsOn: value(0), nearRelief: value(relief), nearInk: value(ink), nearBox: value(new THREE.Vector4(0, 0, 1, 1)), /** How much of the chosen county's finer drawing shows. */ nearOn: value(0), /** South of here the land is taken away, and 300 feet of the ground are drawn this tall on the cut. */ cut: value(WHOLE), deep: value(1), middle: value(cy) };
  let drawnRivers: Rivers | null = null, finer: readonly { dispose: () => void }[] = [];
  const stream = (on: CanvasRenderingContext2D, rivers: Rivers, width: (order: number) => number) => { on.strokeStyle = "#f00"; for (const { order, lines } of rivers.rivers) for (const line of lines) { on.lineWidth = width(order); on.beginPath(); line.forEach(([lon, lat], i) => { const [x, y] = drawn(map, lon, lat); if (i) on.lineTo(x, y); else on.moveTo(x, y); }); on.stroke(); } };
  const every = 2, columns = Math.floor((width - 1) / every), rows = Math.floor((height - 1) / every), at = new Float32Array((columns + 1) * (rows + 1) * 3), corners: number[] = [];
  const inside = (column: number, row: number) => { const x = Math.round(column * every * step), y = Math.round(row * every * step); for (let dy = -3; dy <= 3; dy += 3) for (let dx = -3; dx <= 3; dx += 3) if (ids[(y + dy) * across + x + dx] > 0) return true; return false; };
  for (let row = 0, i = 0; row <= rows; row++) for (let column = 0; column <= columns; column++, i++) { at[i * 3] = column * every * step - cx; at[i * 3 + 1] = cy - row * every * step; at[i * 3 + 2] = zOf(even[row * every * width + column * every], perFoot); if (column < columns && row < rows && (inside(column, row) || inside(column + 1, row + 1))) corners.push(i, i + columns + 1, i + columns + 2, i, i + columns + 2, i + 1); }
  const ground = new THREE.BufferGeometry(); ground.setAttribute("position", new THREE.BufferAttribute(at, 3)); ground.setIndex(corners);
  const topMaterial = new THREE.ShaderMaterial({ uniforms, vertexShader: `varying vec2 at; uniform float tall; void main() { at = vec2(position.x + ${cx.toFixed(3)}, ${cy.toFixed(3)} - position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy, position.z * tall, 1.0); }`, fragmentShader: TOP });
  const top = new THREE.Mesh(ground, topMaterial); top.frustumCulled = false;
  await pause();

  // The cut side, straight down from the state's edge.
  const heightAt = (x: number, y: number) => zOf(feetAt(calm, x, y), perFoot), walk = edge.flatMap((from, i) => { const to = edge[(i + 1) % edge.length], parts = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 2)); return Array.from({ length: parts }, (_, j): Point => [from[0] + ((to[0] - from[0]) * j) / parts, from[1] + ((to[1] - from[1]) * j) / parts]); });
  const wallAt: number[] = [], out: number[] = [], down: number[] = [], sides: number[] = [];
  walk.forEach(([x, y], i) => { const a = walk[(i + walk.length - 2) % walk.length], b = walk[(i + 2) % walk.length], far = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / far, ny = (b[0] - a[0]) / far, n = i * 2, next = ((i + 1) % walk.length) * 2; for (const foot of [0, 1]) { wallAt.push(x - cx, cy - y, heightAt(x, y)); out.push(nx, ny, 0); down.push(foot); } sides.push(n, n + 1, next + 1, n, next + 1, next); });
  const wall = new THREE.BufferGeometry(); wall.setAttribute("position", new THREE.Float32BufferAttribute(wallAt, 3)); wall.setAttribute("normal", new THREE.Float32BufferAttribute(out, 3)); wall.setAttribute("foot", new THREE.Float32BufferAttribute(down, 1)); wall.setIndex(sides);
  const sideMaterial = new THREE.ShaderMaterial({ uniforms, side: THREE.DoubleSide, vertexShader: "attribute float foot; uniform float tall, floor; varying float depth; varying vec3 n, spot; void main() { depth = foot; n = normal; spot = vec3(position.xy, mix(position.z * tall, floor, foot)); gl_Position = projectionMatrix * modelViewMatrix * vec4(spot, 1.0); }", fragmentShader: SIDE });
  const side = new THREE.Mesh(wall, sideMaterial); side.frustumCulled = false;

  // The cut through the ground: the land's own line on top, 300 feet of drillers' logs under it, and plain dark below that.
  const blankFace = canvas(2, 2); let logs = painted(blankFace), rightmost = 0, leftmost = 0; const dark = new THREE.Color(NO_LOG), faceShape = new THREE.BufferGeometry();
  const faceMaterial = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...uniforms, logs: value(logs), none: value(new THREE.Vector3(...[dark.r, dark.g, dark.b].map(part => (part <= 0.0031308 ? part * 12.92 : 1.055 * part ** (1 / 2.4) - 0.055)) as [number, number, number])) }, vertexShader: "uniform float tall, floor, deep; varying vec2 at; void main() { at = uv; float z = uv.y > 1.5 ? floor : position.z * tall - uv.y * deep; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy, z, 1.0); }", fragmentShader: "uniform sampler2D logs; uniform vec3 none; varying vec2 at; void main() { if (at.y > 1.0) { gl_FragColor = vec4(none * 0.72, 1.0); return; } vec4 log = texture2D(logs, at); gl_FragColor = vec4(none * (1.0 - log.a) + log.rgb, 1.0); }" });
  const face = new THREE.Mesh(faceShape, faceMaterial); face.frustumCulled = false; face.visible = false;
  /** Takes the land south of this line away and shows these logs on the cut, or puts the land back. */
  const cutAt = (y: number | null, picture: HTMLCanvasElement | null) => {
    face.visible = y !== null; uniforms.cut.value = y ?? WHOLE; if (y === null) return; const places: number[] = [], on: number[] = [], turns: number[] = [], inKansas = (x: number) => ids[Math.round(y) * across + x] > 0;
    leftmost = 0; while (leftmost < map.width && !inKansas(leftmost)) leftmost++; rightmost = Math.floor(map.width); while (rightmost > leftmost && !inKansas(rightmost)) rightmost--;
    for (let x = leftmost, i = 0; x <= rightmost; x++, i++) { const height = heightAt(x, y); for (const row of [0, 1, 2]) { places.push(x - cx, cy - y, height); on.push(x / map.width, row); } if (i) { const a = i * 3 - 3, b = i * 3; turns.push(a, a + 1, b + 1, a, b + 1, b, a + 1, a + 2, b + 2, a + 1, b + 2, b + 1); } }
    faceShape.setAttribute("position", new THREE.Float32BufferAttribute(places, 3)); faceShape.setAttribute("uv", new THREE.Float32BufferAttribute(on, 2)); faceShape.setIndex(turns);
    const old = logs; logs = new THREE.CanvasTexture(picture ?? blankFace); logs.flipY = false; logs.magFilter = THREE.NearestFilter; logs.minFilter = THREE.LinearFilter; logs.generateMipmaps = false; logs.premultiplyAlpha = true; faceMaterial.uniforms.logs.value = logs; old.dispose();
  };

  // The soft shadow under the block, which is what makes it look like a thing that rests somewhere.
  const under = canvas(320, 200), smudge = under.getContext("2d")!; smudge.fillStyle = "#000"; smudge.fillRect(0, 0, 320, 200); smudge.filter = "blur(9px)"; smudge.setTransform(0.24, 0, 0, 0.24, 40, 37); smudge.fillStyle = "#f00"; smudge.fill(whole);
  const shadowImage = painted(under), plane = new THREE.PlaneGeometry(320 / 0.24, 200 / 0.24), shadowMaterial = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { image: value(shadowImage), force: value(0.6) }, vertexShader: "varying vec2 at; void main() { at = vec2(uv.x, 1.0 - uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: "varying vec2 at; uniform sampler2D image; uniform float force; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, force * texture2D(image, at).r); }" }), shadow = new THREE.Mesh(plane, shadowMaterial); shadow.frustumCulled = false; shadow.renderOrder = -1;

  const lowest = zOf(680, perFoot);
  return {
    parts: [shadow, top, side, face], uniforms, cutAt, /** The first and the last place of Kansas on the line that is cut. */ ends: () => [leftmost, rightmost] as const,
    /** Height on the drawing at the present stretch. */ z: (x: number, y: number) => heightAt(x, y) * uniforms.tall.value,
    countyAt: (x: number, y: number) => x < 0 || y < 0 || x > map.width || y > map.height ? null : map.counties[ids[Math.round(y) * across + Math.round(x)] - 1]?.fips ?? null,
    /** `share` is how much of the county pages' stretch the land has, and `thick` how deep the block goes below its lowest ground. */
    stretch(share: number, thick: number) { uniforms.tall.value = share; uniforms.floor.value = lowest * share - thick; shadow.position.set((320 / 2 - 40) / 0.24 - cx, cy - (200 / 2 - 37) / 0.24, uniforms.floor.value - 14); },
    /** Where the light comes from moves the shadow the other way. */
    cast(x: number, y: number) { shadow.position.x = (320 / 2 - 40) / 0.24 - cx - x * 26; shadow.position.y = cy - (200 / 2 - 37) / 0.24 - y * 26; },
    draw(rivers: Rivers) { drawnRivers = rivers; stream(pen, rivers, order => (small ? 1.5 : 1) * Math.max(0.9, (order - 3.2) * 0.42)); ink.needsUpdate = true; },
    /** The chosen county from its own file of heights, more than four times finer, with thinner rivers and smaller lights. */
    finer(own3: Grid) {
      const { x: left, y: above, width: w, height: h, step: s } = own3, smooth = evened(own3), data = new Uint16Array(w * h * 4);
      for (let row = 0; row < h; row++) for (let column = 0; column < w; column++) {
        const i = row * w + column, west = column ? i - 1 : i, east = column < w - 1 ? i + 1 : i, north = row ? i - w : i, south = row < h - 1 ? i + w : i, over = smooth[i] - feetAt({ ...grid, feet: level as unknown as Uint16Array }, left + column * s, above + row * s);
        data[i * 4] = half((smooth[east] - smooth[west]) / ((east - west || 1) * s)); data[i * 4 + 1] = half((smooth[south] - smooth[north]) / (((south - north) / w || 1) * s)); data[i * 4 + 2] = half(Math.max(-1, Math.min(1, over / 110))); data[i * 4 + 3] = half(smooth[i] - 1640);
      }
      const heights = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType); heights.magFilter = heights.minFilter = THREE.LinearFilter; heights.needsUpdate = true;
      const k = 1400 / Math.max(w * s, h * s), fine = canvas(w * s * k, h * s * k), brush3 = fine.getContext("2d")!; brush3.setTransform(k, 0, 0, k, -left * k, -above * k); brush3.globalCompositeOperation = "lighter"; brush3.lineCap = brush3.lineJoin = "round"; if (drawnRivers) stream(brush3, drawnRivers, order => Math.max(0.5, (order - 3.6) * 0.3));
      for (const { town, order, x, y, force } of spots) if (x > left - 2 && y > above - 2 && x < left + w * s + 2 && y < above + h * s + 2) { const reach = order ? 0.32 : 0.45 + 0.15 * Math.log10(1 + homes[town].people / 200); brush3.globalAlpha = order ? 0.5 * Math.min(1, force) : 1; brush3.drawImage(dot, x - reach, y - reach, reach * 2, reach * 2); }
      const marks = painted(fine); for (const old of finer) old.dispose(); finer = [heights, marks]; uniforms.nearRelief.value = heights; uniforms.nearInk.value = marks as typeof ink; uniforms.nearBox.value.set(left, above, w * s, h * s);
    },
    /** Colors for the counties, or older borders drawn with their own shapes. */
    color(fills: Readonly<Record<string, string>>, shapes: readonly { path: string; fill: string }[] | null, blank: string) {
      front = 1 - front; const { made, pen: brush2, image } = sheets[front]; brush2.setTransform(1, 0, 0, 1, 0, 0); brush2.fillStyle = blank; brush2.fillRect(0, 0, made.width, made.height); const k = made.width / size.x; brush2.setTransform(k, 0, 0, k, 0, 0); brush2.lineJoin = "round";
      const all = shapes ? shapes.map(item => [new Path2D(item.path), item.fill] as const) : map.counties.map(county => [outlines.get(county.fips)!, fills[county.fips] ?? blank] as const);
      for (const [path, fill] of all) { brush2.fillStyle = fill; brush2.fill(path); brush2.strokeStyle = fill; brush2.lineWidth = 0.6; brush2.stroke(path); }
      brush2.strokeStyle = shapes ? "rgba(20, 24, 30, .8)" : "rgba(12, 18, 26, .42)"; brush2.lineWidth = shapes ? 1.6 : 0.8; for (const [path] of all) brush2.stroke(path);
      image.needsUpdate = true; uniforms.paint.value = image; uniforms.before.value = sheets[1 - front].image;
    },
    /** One radar picture, or none. */
    rain(image: HTMLCanvasElement | null) { if (image) { const old = radar; radar = laid(image); uniforms.radar.value = radar; old.dispose(); } },
    /** Counties an alert names are tinted; an alert with its own shape is drawn in that shape. */
    /** One year's tornado paths, on the sheet the alerts use: the two are never shown together. */
    tracks(list: readonly Track[]) { drawTracks(signSheet, map.width, list, whole); signs.needsUpdate = true; },
    signs(named: Iterable<string>, shapes: readonly string[]) { drawSigns(signSheet, map.width, [...named].map(fips => outlines.get(fips)).filter(path => path !== undefined), shapes.map(shape => new Path2D(shape)), whole); signs.needsUpdate = true; },
    choose(fips: string | null) {
      const county = fips && map.counties.find(item => item.fips === fips); uniforms.chosen.value = county ? 1 : 0; if (!county) return;
      const points = [...county.path.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)], xs = points.map(point => Number(point[1])), ys = points.map(point => Number(point[2])), left = Math.min(...xs) - 2, above = Math.min(...ys) - 2, long = Math.max(Math.max(...xs) - left, Math.max(...ys) - above) + 2, own2 = patch.getContext("2d")!;
      own2.setTransform(1, 0, 0, 1, 0, 0); own2.fillStyle = "#000"; own2.fillRect(0, 0, 512, 512); own2.setTransform(512 / long, 0, 0, 512 / long, (-left * 512) / long, (-above * 512) / long); own2.fillStyle = "#f00"; own2.fill(new Path2D(county.path)); own2.globalCompositeOperation = "lighter"; own2.strokeStyle = "#0f0"; own2.lineWidth = 1.5; own2.lineJoin = "round"; own2.stroke(new Path2D(county.path)); own2.globalCompositeOperation = "source-over"; own.needsUpdate = true; uniforms.ownBox.value.set(left, above, long, long);
    },
    dispose() { for (const item of [...finer, radar, signs, relief, ...sheets.map(sheet => sheet.image), ink, glow, own, logs, faceShape, faceMaterial, shadowImage, ground, wall, plane, topMaterial, sideMaterial, shadowMaterial]) item.dispose(); },
  };
}
export type Prairie = Awaited<ReturnType<typeof prairie>>;
