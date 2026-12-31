// One driller's log as a solid column of ground, and the steel ring that cuts it. Each layer keeps its real depth; its
// grain, shine and roughness are drawn from the material, and its color from the driller's own words.
import type { DrillLog } from "./drill-model";
import { groundIndex, groundTile, TILE } from "./ground-texture";
import { GROUNDS, type Ground } from "./drill-model";

type Three = typeof import("three");
type Uniform = { value: unknown };

/** The material tiles on the graphics card. Each one is painted the first time a log needs it. */
export function groundShelf(THREE: Three) {
  const data = new Uint8Array(TILE * TILE * 4 * GROUNDS.length), texture = new THREE.DataArrayTexture(data, TILE, TILE, GROUNDS.length), painted = new Set<Ground>();
  Object.assign(texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4 });
  return {
    texture,
    async paint(grounds: readonly Ground[]) {
      let fresh = false;
      for (const ground of grounds) if (!painted.has(ground)) { painted.add(ground); data.set(groundTile(ground), groundIndex(ground) * TILE * TILE * 4); fresh = true; await new Promise(done => setTimeout(done)); }
      if (fresh) texture.needsUpdate = true;
    },
    dispose: () => texture.dispose(),
  };
}
export type Shelf = ReturnType<typeof groundShelf>;

const SHARED = `precision highp sampler2DArray; uniform sampler2DArray tiles; uniform sampler2D layers, where; uniform float total, radius, spin; uniform int count;
const float TURNS = 3.0; const float PI = 3.14159265;
vec2 tileAt(float turn, float feet) { return vec2(turn * TURNS, feet * TURNS / (2.0 * PI * radius)); }
/** The feet, nudged a little so a contact between two layers looks like ground and not like a ruled line. */
float nudged(float turn, float feet) { return clamp(feet + (textureLod(tiles, vec3(turn, feet / (radius * 9.0), 1.0), 3.0).a - 0.5) * min(radius, total * 0.25) * 0.13, 0.0, total * 0.99999); }
int layerOf(float feet) { return clamp(int(texelFetch(where, ivec2(int(feet / total * 2048.0), 0), 0).r + 0.5), 0, count - 1); }
`;
const VERTEX = `${SHARED} uniform float cap; out float turn; out float feet; out vec3 face; out vec3 spot;
void main() { turn = uv.x + spin; feet = (1.0 - uv.y) * total; int at = layerOf(nudged(turn, feet)); vec4 row = texelFetch(layers, ivec2(0, at), 0);
  float rough = row.z, bump = row.x < -1.5 ? 0.0 : row.x < -0.5 ? -0.1 : (textureLod(tiles, vec3(tileAt(turn, feet), row.x), 2.0).g - 0.35) * rough; face = vec3(position.x, 0.0, position.z);
  vec3 p = vec3(position.x * radius * (1.0 + bump), -feet, position.z * radius * (1.0 + bump));
  if (cap > 0.5) { p = vec3(position.x * radius, -feet, position.z * radius); face = vec3(0.0, 1.0, 0.0); }
  vec4 world = modelMatrix * vec4(p, 1.0); spot = world.xyz; gl_Position = projectionMatrix * viewMatrix * world; }`;
const FRAGMENT = `${SHARED} uniform float cap, reach, fresh, chosen, shade; in float turn; in float feet; in vec3 face; in vec3 spot; out vec4 color;
#define gl_FragColor color
void main() {
  if (feet > reach) discard;
  float d = cap > 0.5 ? 0.0 : nudged(turn, feet); int at = layerOf(d); vec4 row = texelFetch(layers, ivec2(0, at), 0), first = texelFetch(layers, ivec2(1, at), 0), other = texelFetch(layers, ivec2(2, at), 0);
  vec2 place = cap > 0.5 ? spot.xz / radius * 0.55 : tileAt(turn, feet); vec2 dx = dFdx(place), dy = dFdy(place);
  vec3 up = cap > 0.5 ? vec3(0.0, 1.0, 0.0) : normalize(face), side = normalize(cross(vec3(0.0, 1.0, 0.0), up + vec3(1e-4, 0.0, 0.0))), down = cap > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, -1.0, 0.0);
  if (row.x < -2.5) discard;
  // Plain rock: lit like the rest, with no grain, because nobody wrote down what it is.
  if (row.x < -1.5) { vec3 key0 = normalize(vec3(-0.62, 0.5, 0.72)); float lit0 = max(0.0, dot(up, key0)), rim0 = pow(1.0 - max(0.0, dot(up, normalize(cameraPosition - spot))), 2.5), line = cap > 0.5 || first.a < 0.5 ? 1.0 : smoothstep(0.0, radius * 0.07, d - first.a);
    // A name with no recorded end fades into plain rock, because nobody wrote down where it stops.
    vec3 own0 = row.w > 0.5 ? mix(first.rgb, vec3(0.107, 0.101, 0.095), smoothstep(0.012, 0.075, (d - first.a) / total)) : first.rgb; vec3 plain = own0 * (vec3(1.0, 0.93, 0.82) * lit0 * 1.5 + vec3(0.16, 0.17, 0.2) + vec3(1.0, 0.72, 0.42) * rim0 * 0.5) * mix(0.4, 1.0, line); plain *= 1.0 + 0.7 * fresh * exp(-(reach - feet) / (radius * 0.5)); if (chosen > -0.5) plain *= abs(chosen - float(at)) < 0.5 ? 1.25 : 0.4; color = vec4(plain * shade, 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
    return; }
  if (row.x < -0.5) { float dash = step(0.5, fract(place.y * 5.0)); color = vec4(vec3(0.012, 0.011, 0.010) * (1.0 + dash), 1.0); 
#include <colorspace_fragment>
    return; }
  vec4 own = textureGrad(tiles, vec3(place, row.x), dx, dy); vec3 base = first.rgb; float kind = row.x;
  if (row.y > -0.5) { float patchy = textureGrad(tiles, vec3(place * vec2(1.0, 1.7), row.x), dx, dy).a; if (patchy > 0.53) { kind = row.y; own = textureGrad(tiles, vec3(place, row.y), dx, dy); base = other.rgb; } }
  float step1 = 1.6 / ${TILE.toFixed(1)}; vec2 slope = vec2(textureGrad(tiles, vec3(place + vec2(step1, 0.0), kind), dx, dy).g - own.g, textureGrad(tiles, vec3(place + vec2(0.0, step1), kind), dx, dy).g - own.g);
  vec3 normal = normalize(up - (side * slope.x + down * slope.y) * 3.4), eye = normalize(cameraPosition - spot), key = normalize(vec3(-0.62, 0.5, 0.72)), back = normalize(vec3(0.85, 0.12, -0.5));
  float light = max(0.0, dot(normal, key)), edge = pow(1.0 - max(0.0, dot(up, eye)), 2.5) * max(0.0, dot(normal, back) * 0.7 + 0.3), shine = pow(max(0.0, dot(normal, normalize(key + eye))), 34.0) * own.b;
  // A thin shadow where one layer meets the next.
  float gap = cap > 0.5 ? 1.0 : smoothstep(0.0, radius * 0.035, min(d - first.a, other.a - d));
  vec3 lit = base * (0.28 + own.r * 1.35) * (vec3(1.0, 0.93, 0.82) * light * 2.05 + vec3(0.13, 0.15, 0.19) + vec3(1.0, 0.72, 0.42) * edge * 1.7) + vec3(1.0, 0.94, 0.85) * shine * 1.1;
  lit *= mix(0.42, 1.0, gap) * (0.55 + 0.45 * smoothstep(0.05, 0.4, own.g + 0.15));
  lit *= 1.0 + 0.7 * fresh * exp(-(reach - feet) / (radius * 0.5));
  if (chosen > -0.5) lit *= abs(chosen - float(at)) < 0.5 ? 1.25 : 0.32;
  color = vec4(lit * shade, 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;
const ROUGH: Record<Ground, number> = { soil: 0.16, clay: 0.05, sand: 0.05, silt: 0.04, gravel: 0.2, sandstone: 0.08, shale: 0.12, limestone: 0.09, gypsum: 0.1, coal: 0.12, unclear: 0.08 };

export function groundColumn(THREE: Three, shelf: Shelf, log: DrillLog) {
  const { layers, depth } = log, rows = new Float32Array(layers.length * 3 * 4), linear = (color: readonly [number, number, number]) => new THREE.Color().setRGB(...color, THREE.SRGBColorSpace).toArray();
  layers.forEach((layer, i) => {
    rows.set([layer.hollow ? -3 : layer.bare ? -2 : layer.words === null ? -1 : groundIndex(layer.ground), layer.second ? groundIndex(layer.second) : -1, ROUGH[layer.ground], layer.open ? 1 : 0, ...linear(layer.color), layer.top, ...linear(layer.secondColor), layer.bottom], i * 12);
  });
  const where = new Float32Array(2048); for (let i = 0, at = 0; i < 2048; i++) { while (at < layers.length - 1 && ((i + 0.5) / 2048) * depth >= layers[at].bottom) at++; where[i] = at; }
  const table = (data: Float32Array, width: number, height: number, format: typeof THREE.RGBAFormat | typeof THREE.RedFormat) => { const made = new THREE.DataTexture(data, width, height, format, THREE.FloatType); made.needsUpdate = true; return made; };
  const layerTable = table(rows, 3, layers.length, THREE.RGBAFormat), whereTable = table(where, 2048, 1, THREE.RedFormat);
  const uniforms: Record<string, Uniform> = { tiles: { value: shelf.texture }, layers: { value: layerTable }, where: { value: whereTable }, total: { value: depth }, count: { value: layers.length }, radius: { value: 1 }, spin: { value: 0 }, reach: { value: 0 }, fresh: { value: 1 }, chosen: { value: -1 }, shade: { value: 1 } };
  const material = (cap: number) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...uniforms, cap: { value: cap } }, vertexShader: VERTEX, fragmentShader: FRAGMENT });
  const side = new THREE.CylinderGeometry(1, 1, 1, 96, Math.min(420, Math.max(120, layers.length * 14)), true), top = new THREE.CircleGeometry(1, 64); top.rotateX(-Math.PI / 2);
  // The cap sits at the top of the hole, so all of it reads as zero feet.
  const flat = top.attributes.uv; for (let i = 0; i < flat.count; i++) flat.setXY(i, 0, 1);
  const materials = [material(0), material(1)], group = new THREE.Group(); [side, top].forEach((shape, i) => { const mesh = new THREE.Mesh(shape, materials[i]); mesh.frustumCulled = false; group.add(mesh); });
  return {
    group, log, set: (values: Partial<Record<"radius" | "spin" | "reach" | "fresh" | "chosen" | "shade", number>>) => { for (const [name, value] of Object.entries(values)) uniforms[name].value = value; },
    dispose: () => { side.dispose(); top.dispose(); layerTable.dispose(); whereTable.dispose(); for (const item of materials) item.dispose(); },
  };
}
export type GroundColumn = ReturnType<typeof groundColumn>;

/** The cutting ring: a steel band with teeth, hung from three thin rods. Its inside edge is just wider than the column. */
export function drillRing(THREE: Three) {
  const profile = [[1.09, 0.02], [1.09, 0.5], [1.13, 0.56], [1.24, 0.56], [1.29, 0.5], [1.29, 0.1], [1.25, 0.02], [1.09, 0.02]].map(([x, y]) => new THREE.Vector2(x, y));
  const band = new THREE.LatheGeometry(profile, 96), steel = new THREE.MeshStandardMaterial({ color: 0xaab2b8, metalness: 0.55, roughness: 0.34, flatShading: false }), dark = new THREE.MeshStandardMaterial({ color: 0x5b6167, metalness: 0.5, roughness: 0.5 }), brass = new THREE.MeshStandardMaterial({ color: 0xd8a24a, metalness: 0.5, roughness: 0.36 });
  const group = new THREE.Group(), turning = new THREE.Group(); group.add(turning); turning.add(new THREE.Mesh(band, steel));
  const tooth = new THREE.BoxGeometry(0.2, 0.17, 0.13), groove = new THREE.BoxGeometry(0.02, 0.36, 0.05), rod = new THREE.CylinderGeometry(0.022, 0.022, 40, 8), collar = new THREE.CylinderGeometry(0.055, 0.055, 0.22, 12);
  for (let i = 0; i < 18; i++) { const angle = (i / 18) * Math.PI * 2, add = (shape: InstanceType<Three["BoxGeometry"]>, metal: typeof steel, far: number, y: number, lean = 0) => { const mesh = new THREE.Mesh(shape, metal); mesh.position.set(Math.cos(angle) * far, y, Math.sin(angle) * far); mesh.rotation.set(0, -angle, lean); turning.add(mesh); }; add(tooth, brass, 1.19, -0.04, 0.12); add(groove, dark, 1.285, 0.29); }
  for (let i = 0; i < 3; i++) { const angle = (i / 3) * Math.PI * 2 + 0.4; for (const [shape, y] of [[rod, 20.5], [collar, 0.62]] as const) { const mesh = new THREE.Mesh(shape, steel); mesh.position.set(Math.cos(angle) * 1.19, y, Math.sin(angle) * 1.19); mesh.frustumCulled = false; turning.add(mesh); } }
  return { group, turning, dispose: () => { for (const item of [band, tooth, groove, rod, collar, steel, dark, brass]) item.dispose(); } };
}

/** Chips and dust thrown out by the ring, in the color of the layer being cut. */
export function dust(THREE: Three, many: number) {
  const at = new Float32Array(many * 3), tint = new Float32Array(many * 3), size = new Float32Array(many), haze = new Float32Array(many), fly = new Float32Array(many * 3), age = new Float32Array(many).fill(9), life = new Float32Array(many).fill(1), full = new Float32Array(many), shape = new THREE.BufferGeometry();
  for (const [name, data, count] of [["position", at, 3], ["tint", tint, 3], ["size", size, 1], ["haze", haze, 1]] as const) shape.setAttribute(name, new THREE.BufferAttribute(data, count));
  const uniforms = { pixels: { value: 1 } }, material = new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false,
    vertexShader: "attribute vec3 tint; attribute float size, haze; uniform float pixels; varying vec3 shade; varying float soft; void main() { vec4 view = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * view; gl_PointSize = max(0.0, size) * pixels / -view.z; shade = tint; soft = haze; }",
    fragmentShader: "varying vec3 shade; varying float soft; void main() { vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0; if (r > 1.0) discard; float a = soft > 0.0 ? pow(1.0 - r, 2.0) * soft : smoothstep(1.0, 0.8, abs(p.x) * 2.6 + abs(p.y) * 2.1); gl_FragColor = vec4(shade * (soft > 0.0 ? 0.9 : 1.15 - p.y * 0.8), a);\n#include <colorspace_fragment>\n}" });
  const points = new THREE.Points(shape, material); points.frustumCulled = false; points.renderOrder = 4; let next = 0, seed = 7; const roll = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  return {
    points, uniforms,
    /** Throws out some more, from a ring of this radius at this height. */
    burst(count: number, radius: number, y: number, color: readonly [number, number, number], force: number) {
      for (let k = 0; k < count; k++) {
        const i = next; next = (next + 1) % many; const angle = roll() * Math.PI * 2, cloud = roll() < 0.3, out = (0.5 + roll()) * radius * (cloud ? 0.7 : 1.7) * force, tone = 0.55 + roll() * 0.7;
        at.set([Math.cos(angle) * radius * 1.3, y + roll() * radius * 0.1, Math.sin(angle) * radius * 1.3], i * 3); fly.set([Math.cos(angle) * out, (cloud ? 0.5 : 1.1 + roll() * 1.6) * radius * force, Math.sin(angle) * out], i * 3);
        tint.set(color.map(part => part * tone), i * 3); full[i] = radius * (cloud ? 0.7 + roll() * 0.7 : 0.035 + roll() ** 3 * 0.13); haze[i] = cloud ? 0.1 + 0.1 * roll() : 0; age[i] = 0; life[i] = cloud ? 1.3 + roll() * 0.8 : 0.7 + roll() * 0.6;
      }
    },
    /** Moves everything on. False when nothing is left in the air. */
    step(seconds: number, radius: number) {
      let alive = false;
      for (let i = 0; i < many; i++) {
        if (age[i] >= life[i]) { size[i] = 0; continue; } alive = true; age[i] += seconds; const cloud = haze[i] > 0, t = age[i] / life[i];
        if (!cloud) fly[i * 3 + 1] -= 6.5 * radius * seconds; else for (let k = 0; k < 3; k++) fly[i * 3 + k] *= Math.exp(-1.6 * seconds);
        for (let k = 0; k < 3; k++) at[i * 3 + k] += fly[i * 3 + k] * seconds; size[i] = full[i] * (cloud ? (0.5 + t) * Math.max(0, 1 - t) ** 0.7 : t > 0.75 ? (1 - t) * 4 : 1);
      }
      for (const name of ["position", "tint", "size", "haze"]) shape.attributes[name].needsUpdate = true; return alive;
    },
    clear() { age.fill(9); size.fill(0); shape.attributes.size.needsUpdate = true; },
    dispose: () => { shape.dispose(); material.dispose(); },
  };
}

/** A room miners dug: solid ground cut open behind the column, with a dark room under it, pillars, and a floor that comes
 * toward you. The height is the recorded one. The width and the pillars are only a picture of how such mines are cut. */
export function dugRoom(THREE: Three, log: DrillLog) {
  const layer = log.layers.find(item => item.hollow); if (!layer) return null;
  const tall = layer.bottom - layer.top, group = new THREE.Group(), shapes: InstanceType<Three["BoxGeometry"]>[] = [], above = log.layers[log.layers.indexOf(layer) - 1] ?? layer, tone = (color: readonly [number, number, number], much: number) => new THREE.Color().setRGB(...color, THREE.SRGBColorSpace).multiplyScalar(much), skin = (color: InstanceType<Three["Color"]>) => new THREE.MeshStandardMaterial({ color, map: grain, roughness: 1, transparent: true });
  // The same hewn grain on every face, only so that light has something to fall on. It names no rock.
  const cell = groundTile("silt"), speck = new Uint8Array(cell.length); for (let i = 0; i < cell.length; i += 4) { const light = Math.min(255, 70 + cell[i] * 0.45 + cell[i + 1] * 0.55); speck.set([light, light, light, 255], i); }
  const grain = new THREE.DataTexture(speck, TILE, TILE); Object.assign(grain, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
  const roof = skin(tone(above.color, 0.15)), rock = skin(tone(layer.color, 0.42)), ground = skin(tone(layer.color, 0.22)), wall = skin(tone(layer.color, 0.14)), skins = [roof, rock, ground, wall], lamp = new THREE.PointLight(0xffb866, 0, 0, 1.6);
  let laid = 0; const add = (x: number, y: number, z: number, wide: number, high: number, deep: number, own: typeof rock) => {
    const box = new THREE.BoxGeometry(wide, high, deep), uv = box.attributes.uv, size = laid * 2.4; for (let i = 0; i < 24; i++) { const face = i >> 2, across = face < 2 ? deep : wide, along = face === 2 || face === 3 ? deep : high; uv.setXY(i, (uv.getX(i) * across) / size, (uv.getY(i) * along) / size); }
    shapes.push(box); const mesh = new THREE.Mesh(box, own); mesh.position.set(x, y, z); group.add(mesh);
  };
  /** Set out in feet, once the width of the column is known. */
  const lay = (radius: number) => {
    group.clear(); for (const shape of shapes.splice(0)) shape.dispose(); const half = Math.max(radius * 3.6, tall * 0.8), front = -radius * 1.45, long = Math.max(radius * 3, tall * 0.9), body = Math.max(radius * 2.1, tall * 0.35), slab = Math.max(radius * 0.35, tall * 0.05), middle = -(layer.top + layer.bottom) / 2;
    add(0, -layer.top + body / 2, front - long / 2, half * 2, body, long, roof); add(0, -layer.bottom - slab / 2, front - long / 2 + radius * 1.5, half * 2, slab, long + radius * 3, ground); add(0, middle, front - long, half * 2, tall, slab, wall);
    for (const [x, z] of [[-0.86, 0.1], [0.86, 0.1], [-0.47, 0.5], [0.47, 0.5]]) add(x * half, middle, front - long * z - half * 0.06, half * 0.2, tall, half * 0.16, rock);
    lamp.position.set(-half * 0.18, -layer.bottom + tall * 0.6, front - long * 0.3); group.add(lamp);
  };
  return { group, top: layer.top, bottom: layer.bottom,
    set(radius: number, shown: number) { if (Math.abs(radius - laid) > radius * 0.001) { laid = radius; lay(radius); } group.visible = shown > 0.01; for (const own of skins) own.opacity = shown; lamp.intensity = shown * 26 * Math.max(radius, tall * 0.5) ** 1.6; },
    dispose() { grain.dispose(); for (const shape of shapes) shape.dispose(); for (const own of skins) own.dispose(); } };
}
export type DugRoom = NonNullable<ReturnType<typeof dugRoom>>;
