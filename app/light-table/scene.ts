// The 3D Light Table. Kansas rests closed on a dark table; opening it lifts the layers apart from the top down. Every
// light is one record. The table, the dark and the soft edge of a light are the only mood. It draws only while something
// is moving, and draws fewer pixels, never fewer records, when a device cannot keep up.
import type { ArriveMap } from "../arrive-model";
import { townLight } from "../arrive-model";
import { readGround } from "../journey/scene";
import { BASE, kansasModel, LIGHT_FRAGMENT, pointCloud } from "../kansas-model-3d";
import { drawn, heightOf, LAYER_IDS, lifted, quakeDepth, threadLength, type Below, type LayerId, type Surface } from "../light-table-model";

type Three = typeof import("three");
export type Touch = Readonly<{ layer: LayerId; index: number }>;
export type TableState = Readonly<{ open: number; focus: LayerId | null; spot: Readonly<{ x: number; y: number }> | null; county: string | null; found: readonly Touch[]; inset: Readonly<{ top: number; right: number; bottom: number; left: number }> }>;
export type LightTable = Readonly<{ show: (state: TableState) => void; below: (records: Below) => void; turn: (yaw: number, tilt: number) => void; closer: (times: number) => void; home: () => void; feetAt: (x: number, y: number) => number; countyAt: (x: number, y: number) => string | null; dispose: () => void }>;
type Options = Readonly<{
  host: HTMLElement; map: ArriveMap; surface: Surface; groundHref: string; reduced: boolean;
  onTouch: (x: number, y: number, light: Touch | null) => void; onHover: (light: Touch | null, x: number, y: number) => void;
  onLayers: (heights: Record<LayerId, number>) => void; onPull: (by: number) => void; onPassed: (layers: number) => void; onUnder: (under: boolean) => void; onLost: () => void;
}>;

const LINE = "#7d7463";
const TABLE = `varying vec2 at; uniform float alpha; void main() { float far = length(at * vec2(1.0, 1.5)) / 1000.0; vec3 glow = vec3(0.150, 0.132, 0.104) * exp(-far * far * 2.6) + vec3(0.012); gl_FragColor = vec4(glow, alpha * (1.0 - smoothstep(1.2, 2.1, far))); }`;
const dimmed = (fragment: string) => fragment.replace("void main() {", "uniform float dim;\nvoid main() {").replace(/gl_FragColor = vec4\(shade/, "gl_FragColor = vec4(shade * dim");
/** A well or an earthquake is a round light that keeps its color where many overlap. An earthquake listed at exactly 5 km is a ring, because that depth is often assigned. */
const RECORD = `varying vec3 shade; varying float force; uniform float dim;
void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; bool ring = force < 0.0; float a = ring ? smoothstep(0.38, 0.6, r) * smoothstep(1.0, 0.8, r) : pow(1.0 - r, 2.0) * 0.6 + smoothstep(0.5, 0.1, r) * 0.6; gl_FragColor = vec4(shade * (0.75 + 0.5 * smoothstep(0.5, 0.0, r)), min(1.0, a * 1.3) * abs(force) * dim); }`;
const CHOSEN = `varying vec3 shade; varying float force; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float ring = smoothstep(0.62, 0.72, r) * smoothstep(0.98, 0.86, r), core = smoothstep(0.34, 0.12, r); gl_FragColor = vec4(shade * (ring + core) * force, 1.0); }`;

export async function startLightTable({ host, map, surface, groundHref, reduced, onTouch, onHover, onLayers, onPull, onPassed, onUnder, onLost }: Options): Promise<LightTable> {
  const [THREE, ground] = await Promise.all([import("three") as Promise<Three>, fetch(groundHref).then(response => { if (!response.ok) throw new Error("The ground file did not load."); return response.json(); }).then(readGround)]);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }), canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true"); renderer.setClearColor(0x0b0a09);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, 1, 20, 9000); camera.up.set(0, 0, 1);
  const cx = map.width / 2, cy = map.height / 2, small = host.clientWidth < 700;
  const layers = Object.fromEntries(LAYER_IDS.map(id => [id, new THREE.Group()])) as Record<LayerId, InstanceType<Three["Group"]>>;
  for (const id of LAYER_IDS) scene.add(layers[id]);

  // ---- The table ----
  const tableShape = new THREE.PlaneGeometry(4400, 4400);
  const tableMaterial = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { alpha: { value: 1 } }, vertexShader: "varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: TABLE });
  const table = new THREE.Mesh(tableShape, tableMaterial); table.position.z = BASE - 1; table.renderOrder = -5; scene.add(table);

  // ---- Land: the solid state, lit low from the northwest ----
  const model = kansasModel({ THREE, map, ground, sharp: !small, anisotropy: renderer.capabilities.getMaxAnisotropy() }), { land, walls, groundAt } = model;
  const lift = new Float32Array(land.geometry.attributes.position.count), landHeights = Float32Array.from(lift, (_, i) => land.geometry.attributes.position.getZ(i));
  layers.land.add(land, walls);
  const key = new THREE.DirectionalLight(0xffe9c6, 3.1); key.position.set(-900, 520, 330); key.castShadow = true; key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048); key.shadow.bias = -0.0012; key.shadow.normalBias = 1.6;
  Object.assign(key.shadow.camera, { left: -620, right: 620, top: 480, bottom: -480, near: 100, far: 2600 });
  layers.land.add(key, key.target, new THREE.HemisphereLight(0xcfd8e6, 0x4a3b2c, 0.55));

  // ---- Matte lines: each layer's own copy of the state line, and the corners that show the layers still line up ----
  const lineMaterials = Object.fromEntries(LAYER_IDS.map(id => [id, new THREE.LineBasicMaterial({ color: LINE, transparent: true, opacity: 0, depthWrite: false })])) as Record<LayerId, InstanceType<Three["LineBasicMaterial"]>>;
  const edgeShape = new THREE.BufferGeometry(); edgeShape.setAttribute("position", new THREE.Float32BufferAttribute(model.edge.flatMap(([x, y, z]) => [x, y, z + 1]), 3));
  for (const id of ["people", "water", "deep"] as const) { const line = new THREE.LineSegments(edgeShape, lineMaterials[id]); if (id === "deep") line.scale.z = 0.001; layers[id].add(line); }
  const far = (score: (x: number, y: number) => number) => model.edge.reduce((best, point) => score(point[0], point[1]) > score(best[0], best[1]) ? point : best);
  const corners = [far((x, y) => -x + y), far((x, y) => -x - y), far((x, y) => x - y), far((x, y) => x * 0.6 + y)];
  const cornerShape = new THREE.BufferGeometry(); cornerShape.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(corners.length * 6), 3));
  const cornerMaterial = new THREE.LineBasicMaterial({ color: LINE, transparent: true, opacity: 0, depthWrite: false }), cornerLines = new THREE.LineSegments(cornerShape, cornerMaterial); cornerLines.frustumCulled = false; scene.add(cornerLines);

  // ---- People: wheat gold, sized by the census ----
  type Lights = ReturnType<typeof pointCloud>;
  const lights = (count: number, fragment: string): Lights => { const made = pointCloud(THREE, count, fragment); made.material.uniforms.dim = { value: 1 }; return made; };
  const people = lights(surface.towns.length, dimmed(LIGHT_FRAGMENT)), townAt = surface.towns.map(([lon, lat]) => drawn(map, lon, lat));
  surface.towns.forEach(([, , count], i) => {
    const [x, y] = townAt[i]; people.array("position").set([x - cx, cy - y, groundAt(x, y) + 2.4], i * 3); people.array("tint").set([1.25, 0.93, 0.48], i * 3); people.array("size")[i] = townLight(count); people.array("power")[i] = 1;
  });
  layers.people.add(people.points);

  // ---- Water and Deep arrive after the model is on screen ----
  let records: Below | null = null, wells: Lights | null = null, quakes: Lights | null = null, threads: InstanceType<Three["LineSegments"]> | null = null;
  const threadMaterial = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { dim: { value: 1 } },
    vertexShader: "attribute float along; varying float down; void main() { down = along; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying float down; uniform float dim; void main() { gl_FragColor = vec4(mix(vec3(0.05, 0.13, 0.20), vec3(0.16, 0.50, 0.78), down * down) * dim, 1.0); }" });
  const below = (value: Below) => {
    if (disposed || records) return;
    records = value;
    wells = lights(value.wells.length, RECORD); wells.material.blending = THREE.NormalBlending; quakes = lights(value.quakes.length, RECORD); quakes.material.blending = THREE.NormalBlending;
    const line = new Float32Array(value.wells.length * 6), along = new Float32Array(value.wells.length * 2);
    value.wells.forEach(([lon, lat, feet], i) => {
      const [x, y] = drawn(map, lon, lat), top = groundAt(x, y), bottom = top - threadLength(map, feet);
      line.set([x - cx, cy - y, top, x - cx, cy - y, bottom], i * 6); along.set([0, 1], i * 2);
      wells!.array("position").set([x - cx, cy - y, bottom], i * 3); wells!.array("tint").set([0.36, 0.72, 0.98], i * 3); wells!.array("size")[i] = 5.5; wells!.array("power")[i] = 0.8;
    });
    value.quakes.forEach(([lon, lat, km, magnitude], i) => {
      const [x, y] = drawn(map, lon, lat);
      quakes!.array("position").set([x - cx, cy - y, -quakeDepth(map, km)], i * 3); quakes!.array("tint").set([0.93, 0.31, 0.18], i * 3); quakes!.array("size")[i] = 3.2 + Math.max(0, magnitude) ** 1.7 * 1.05; quakes!.array("power")[i] = (km === 5 ? -1 : 1) * Math.min(0.9, 0.22 + magnitude * 0.13);
    });
    const shape = new THREE.BufferGeometry(); shape.setAttribute("position", new THREE.BufferAttribute(line, 3)); shape.setAttribute("along", new THREE.BufferAttribute(along, 1));
    threads = new THREE.LineSegments(shape, threadMaterial); layers.water.add(threads, wells.points); layers.deep.add(quakes.points); sized = 0; resize();
  };

  // ---- The plumb line, and a ring around each record it found ----
  const lineShape = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true); lineShape.rotateX(Math.PI / 2); lineShape.translate(0, 0, -0.5);
  const lineMaterial = new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.92 });
  const plumb = new THREE.Mesh(lineShape, lineMaterial);
  const bobShape = new THREE.LatheGeometry([[0, -17], [5.5, -4], [5.5, 1.5], [2, 4], [1.2, 8], [0, 8]].map(([r, z]) => new THREE.Vector2(r, z)), 20); bobShape.rotateX(Math.PI / 2);
  const bobMaterial = new THREE.MeshBasicMaterial({ color: 0xffd27a }), bob = new THREE.Mesh(bobShape, bobMaterial); plumb.visible = bob.visible = false; scene.add(plumb, bob);
  const chosen = pointCloud(THREE, LAYER_IDS.length, CHOSEN); chosen.material.depthTest = false; chosen.points.renderOrder = 5; scene.add(chosen.points);
  const linkShape = new THREE.BufferGeometry(); linkShape.setAttribute("position", new THREE.BufferAttribute(new Float32Array(LAYER_IDS.length * 6), 3));
  const linkMaterial = new THREE.LineBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.6, depthTest: false }), links = new THREE.LineSegments(linkShape, linkMaterial); links.frustumCulled = false; links.renderOrder = 5; scene.add(links);
  const lightAt = ({ layer, index }: Touch): readonly [number, number, number] | null => { const from = layer === "people" ? people : layer === "water" ? wells : layer === "deep" ? quakes : null; if (!from) return null; const at = from.array("position"); return [at[index * 3], at[index * 3 + 1], at[index * 3 + 2]]; };

  // ---- Movement ----
  let state: TableState | null = null, frameId = 0, last = 0, disposed = false, sized = 0, size = { width: 1, height: 1 }, started = false, detail = 0, paced = 0, frames = 0, passed = -1, wasUnder = false;
  const REST = { yaw: 0, tilt: 0, near: 1 }, aim = { ...REST };
  const mix = { open: 0, yaw: 0, tilt: 0, near: 1, focus: 0, focusZ: 0, drop: 0, rise: 0, dims: { people: 1, land: 1, water: 1, deep: 1 } as Record<LayerId, number>, inset: { top: 0, right: 0, bottom: 0, left: 0 } };
  const phone = () => size.width < size.height * 0.8, spread = () => phone() ? 1.55 : 1;
  const tiltNow = () => { const open = lifted("water", mix.open); return (phone() ? 40 : 30) - open * (phone() ? 24 : 16) + mix.tilt; };
  const place = () => {
    const { inset } = mix, wide = Math.max(120, size.width - inset.left - inset.right), tall = Math.max(120, size.height - inset.top - inset.bottom);
    const yaw = ((mix.yaw + (phone() ? -16 : -11)) * Math.PI) / 180, tilt = (Math.max(-60, Math.min(84, tiltNow())) * Math.PI) / 180, half = Math.tan((camera.fov * Math.PI) / 360);
    const stack = heightOf("people", mix.open, spread()), across = Math.abs(Math.cos(yaw)) * 1000 + Math.abs(Math.sin(yaw)) * 522, up = (stack + 90) * Math.cos(tilt) + (Math.abs(Math.cos(yaw)) * 522 + Math.abs(Math.sin(yaw)) * 1000) * Math.abs(Math.sin(tilt));
    // Far enough back that the whole stack stands inside the free part of the screen.
    const distance = Math.max((across * 0.51 * size.height) / (half * wide), (up * 0.49 * size.height) / (half * tall)) * mix.near + 230;
    const middle = (stack + BASE) / 2, z = middle + (mix.focusZ - middle) * mix.focus;
    camera.aspect = size.width / size.height;
    camera.setViewOffset(size.width, size.height, -(inset.left - inset.right) / 2, -(inset.top - inset.bottom) / 2, size.width, size.height);
    camera.position.set(-Math.sin(yaw) * Math.cos(tilt) * distance, -Math.cos(yaw) * Math.cos(tilt) * distance, z + Math.sin(tilt) * distance);
    camera.lookAt(0, 0, z); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    // Under the table the wood would hide everything, so it clears as the eye goes below it.
    tableMaterial.uniforms.alpha.value = Math.max(0, Math.min(1, (camera.position.z - BASE) / 140));
    const under = camera.position.z < BASE - 60; if (under !== wasUnder) { wasUnder = under; onUnder(under); }
  };
  const point = new THREE.Vector3();
  const seen = (x: number, y: number, z: number): [number, number, boolean] => { point.set(x, y, z).project(camera); return [((point.x + 1) / 2) * size.width, ((1 - point.y) / 2) * size.height, point.z < 1]; };

  let raised: string | null | undefined;
  const raise = (county: string | null) => {
    if (county === raised) return;
    raised = county; model.repaint(county);
    // With no county chosen the last one settles back down, so its ground keeps its place in the list until it has.
    if (!county) return;
    lift.fill(0); mix.rise = 0;
    for (let i = 0; i < lift.length; i++) { const x = land.geometry.attributes.position.getX(i) + cx, y = cy - land.geometry.attributes.position.getY(i); if (model.countyIs(county, x, y)) lift[i] = 7; }
  };
  const DROP = 2.6;
  const draw = (now: number) => {
    frameId = 0;
    if (disposed || !state) return;
    const elapsed = last ? now - last : 0, seconds = Math.min(0.1, elapsed / 1000); last = now;
    if (elapsed > 0 && elapsed < 1000) { paced += elapsed; frames++; }
    if (frames === 8) { if (paced / frames > 34 && detail < 2) { detail++; resize(); } paced = frames = 0; }
    let moving = false; const jump = reduced || !started;
    const ease = (from: number, to: number, speed: number, close: number) => { if (jump || Math.abs(to - from) < close) return to; moving = true; return from + (to - from) * (1 - Math.exp(-seconds * speed)); };
    const { focus, spot, open } = state, wasOpen = mix.open;
    // The pull has weight: it follows the hand a little behind.
    mix.open = ease(mix.open, open, 5.2, 0.0008); mix.yaw = ease(mix.yaw, aim.yaw, 10, 0.03); mix.tilt = ease(mix.tilt, aim.tilt, 10, 0.03); mix.near = ease(mix.near, aim.near * (focus ? 0.84 : 1), 6, 0.001);
    mix.focus = ease(mix.focus, focus ? 0.4 : 0, 5, 0.002); if (focus) mix.focusZ = ease(mix.focus < 0.02 ? heightOf(focus, mix.open, spread()) : mix.focusZ, heightOf(focus, mix.open, spread()) - (focus === "water" ? 40 : focus === "deep" ? 60 : -30), 6, 0.3);
    for (const side of ["top", "right", "bottom", "left"] as const) mix.inset[side] = ease(mix.inset[side], state.inset[side], 7, 0.5);
    mix.rise = ease(mix.rise, raised ? 1 : 0, 6, 0.01);
    if (raised || lift.some(Boolean)) { const at = land.geometry.attributes.position; for (let i = 0; i < lift.length; i++) at.setZ(i, landHeights[i] + lift[i] * mix.rise); if (!mix.rise && !raised) lift.fill(0); at.needsUpdate = true; renderer.shadowMap.needsUpdate = true; }
    for (const id of LAYER_IDS) {
      const height = heightOf(id, mix.open, spread()), away = lifted(id, mix.open);
      layers[id].position.z = height; mix.dims[id] = ease(mix.dims[id], focus && focus !== id ? 0.22 : 1, 7, 0.004);
      if (id === "water" || id === "deep") layers[id].visible = away > 0.01;
      const dim = mix.dims[id] * (id === "water" || id === "deep" ? away : 1);
      lineMaterials[id].opacity = 0.75 * away * Math.max(0.35, mix.dims[id]);
      if (id === "people") people.material.uniforms.dim.value = dim; if (id === "deep" && quakes) quakes.material.uniforms.dim.value = dim;
      if (id === "water") { threadMaterial.uniforms.dim.value = dim; if (wells) wells.material.uniforms.dim.value = dim; }
      if (id === "land") { (land.material as InstanceType<Three["MeshStandardMaterial"]>).color.setScalar(0.25 + 0.75 * dim); (walls.material as InstanceType<Three["MeshStandardMaterial"]>).color.setScalar(0.25 + 0.75 * dim); }
    }
    const corner = cornerShape.attributes.position; corners.forEach(([x, y, z], i) => { corner.setXYZ(i * 2, x, y, z + heightOf("people", mix.open, spread())); corner.setXYZ(i * 2 + 1, x, y, heightOf("deep", mix.open, spread())); }); corner.needsUpdate = true;
    cornerMaterial.opacity = 0.4 * lifted("deep", mix.open); cornerLines.visible = cornerMaterial.opacity > 0.01;

    if (spot) {
      if (jump) mix.drop = 1; else if (mix.drop < 1) { mix.drop = Math.min(1, mix.drop + seconds / DROP); moving = true; }
      const x = spot.x - cx, y = cy - spot.y, earth = groundAt(spot.x, spot.y), top = heightOf("people", mix.open, spread()) + earth + 46;
      const stops = LAYER_IDS.map(id => { const found = state!.found.find(item => item.layer === id), at = found && lightAt(found); return heightOf(id, mix.open, spread()) + (at ? at[2] : id === "deep" ? 0 : earth); });
      // A short rest at each layer on the way down.
      const share = mix.drop * stops.length, leg = Math.min(stops.length - 1, Math.floor(share)), part = Math.min(1, (share - leg) / 0.62), smooth = part * part * (3 - 2 * part), z = mix.drop >= 1 ? stops.at(-1)! : (leg ? stops[leg - 1] : top) + (stops[leg] - (leg ? stops[leg - 1] : top)) * smooth, count = mix.drop >= 1 ? stops.length : leg + (part >= 1 ? 1 : 0);
      plumb.visible = bob.visible = true; const thin = Math.max(0.55, mix.near); plumb.position.set(x, y, top); plumb.scale.set(thin, thin, Math.max(1, top - z)); bob.position.set(x, y, z);
      if (count !== passed) { passed = count; onPassed(count); }
      const at = chosen.array("position"), link = linkShape.attributes.position;
      LAYER_IDS.forEach((id, i) => { const found = state!.found.find(item => item.layer === id), light = found && lightAt(found), on = Boolean(light) && i < count && (id === "people" || lifted(id, mix.open) > 0.3); chosen.array("power")[i] = on ? 1 : 0; chosen.array("size")[i] = 26; chosen.array("tint").set([1, 0.85, 0.5], i * 3);
        const height = heightOf(id, mix.open, spread()), px = light ? light[0] : x, py = light ? light[1] : y, pz = height + (light ? light[2] : 0); at.set([px, py, pz], i * 3); link.setXYZ(i * 2, on ? x : px, on ? y : py, pz); link.setXYZ(i * 2 + 1, px, py, pz); });
      chosen.points.visible = links.visible = true; for (const name of ["position", "power", "size", "tint"]) chosen.shape.attributes[name].needsUpdate = true; link.needsUpdate = true;
    } else { plumb.visible = bob.visible = chosen.points.visible = links.visible = false; }
    if (!started || Math.abs(wasOpen - mix.open) > 0) renderer.shadowMap.needsUpdate = true;
    started = true; place(); renderer.render(scene, camera);
    onLayers(Object.fromEntries(LAYER_IDS.map(id => { const [ax, ay, az] = corners[1]; const height = heightOf(id, mix.open, spread()); return [id, seen(ax, ay, height + (id === "deep" ? -40 : id === "water" ? az - 40 : az))[1]]; })) as Record<LayerId, number>);
    if (moving) wake(); else last = 0;
  };
  const wake = () => { if (!frameId && !disposed) frameId = requestAnimationFrame(draw); };
  const show = (next: TableState) => { if (next.spot !== state?.spot) { mix.drop = 0; passed = -1; } state = next; raise(next.county); wake(); };

  // ---- Hands ----
  const clouds = (): [LayerId, Lights | null][] => [["people", people], ["water", wells], ["deep", quakes]];
  const local = (event: { clientX: number; clientY: number }): [number, number] => { const box = canvas.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top]; };
  const lightNear = (px: number, py: number, reach: number): Touch | null => {
    let best: Touch | null = null, least = reach * reach;
    for (const [layer, cloud] of clouds()) {
      if (!cloud || !layers[layer].visible || (state?.focus && state.focus !== layer)) continue;
      const at = cloud.array("position"), height = layers[layer].position.z;
      for (let i = 0; i * 3 < at.length; i++) { const [x, y] = seen(at[i * 3], at[i * 3 + 1], at[i * 3 + 2] + height), far = (x - px) ** 2 + (y - py) ** 2; if (far < least) { least = far; best = { layer, index: i }; } }
    }
    return best;
  };
  const caster = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1)), hit = new THREE.Vector3();
  const spotAt = (px: number, py: number): [number, number] | null => {
    ndc.set((px / size.width) * 2 - 1, 1 - (py / size.height) * 2); caster.setFromCamera(ndc, camera);
    const on = caster.intersectObject(land, false)[0]?.point; if (on) return [on.x + cx, cy - on.y];
    // Otherwise the first floating layer under the finger that is inside Kansas.
    for (const id of LAYER_IDS) { plane.constant = -layers[id].position.z - 20; if (layers[id].visible && caster.ray.intersectPlane(plane, hit) && model.countyAt(hit.x + cx, cy - hit.y)) return [hit.x + cx, cy - hit.y]; }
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
    if (spot && (light || model.countyAt(spot[0], spot[1]))) onTouch(spot[0], spot[1], light);
  };
  const wheel = (event: WheelEvent) => { event.preventDefault(); closer(Math.exp(-event.deltaY * 0.0014)); };
  const leave = () => onHover(null, 0, 0), lost = (event: Event) => { event.preventDefault(); if (!disposed) onLost(); };
  const turn = (yaw: number, tilt: number) => { aim.yaw += yaw; aim.tilt = Math.max(-75, Math.min(60, aim.tilt + tilt)); wake(); };
  const closer = (times: number) => { aim.near = Math.max(0.35, Math.min(1.5, aim.near / times)); wake(); };
  const home = () => { mix.yaw = ((mix.yaw + 180) % 360 + 360) % 360 - 180; Object.assign(aim, REST); wake(); };
  canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointermove", move); canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up); canvas.addEventListener("pointerleave", leave); canvas.addEventListener("wheel", wheel, { passive: false }); canvas.addEventListener("webglcontextlost", lost);
  const resize = () => {
    size = { width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight) };
    const ratio = Math.max(0.75, Math.min(devicePixelRatio, size.width < 700 ? 1.75 : 2) * [1, 0.72, 0.5][detail]), key = size.width * 1e5 + size.height + ratio / 10;
    if (key !== sized) { sized = key; renderer.setPixelRatio(ratio); renderer.setSize(size.width, size.height); }
    const scale = ratio * Math.max(0.55, Math.min(1.4, size.width / 1200));
    for (const cloud of [people, wells, quakes]) if (cloud) cloud.material.uniforms.scale.value = scale; chosen.material.uniforms.scale.value = ratio;
    wake();
  };
  const watcher = new ResizeObserver(resize); watcher.observe(host); host.append(canvas); resize();
  return { show, below, turn, closer, home, countyAt: model.countyAt,
    feetAt: (x, y) => ground.feet[Math.max(0, Math.min(ground.height - 1, Math.round(y / ground.step))) * ground.width + Math.max(0, Math.min(ground.width - 1, Math.round(x / ground.step)))],
    dispose: () => {
      disposed = true; cancelAnimationFrame(frameId); watcher.disconnect();
      for (const [name, run] of [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", up], ["pointerleave", leave], ["wheel", wheel], ["webglcontextlost", lost]] as const) canvas.removeEventListener(name, run as EventListener);
      for (const item of [model, tableShape, tableMaterial, edgeShape, cornerShape, cornerMaterial, ...Object.values(lineMaterials), people, wells, quakes, threads?.geometry, threadMaterial, lineShape, lineMaterial, bobShape, bobMaterial, chosen, linkShape, linkMaterial]) item?.dispose();
      key.shadow.map?.dispose(); renderer.dispose(); canvas.remove();
    } };
}
