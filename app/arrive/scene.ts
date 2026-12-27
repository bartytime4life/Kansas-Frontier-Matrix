// The 3D Kansas behind the opening view. The sun, moon and stars stand where they really are over Kansas at the moment
// shown, and light a ground made of measured elevation. At night each town is a light sized by its people, and each
// switches on when the sun has set at that town. It draws only while something is moving.
import { altitudeOf, drawn, KANSAS_CENTRE, lightsOn, paletteAt, starsOut, gaugeLight, sunFrom, towards, townLight, type ArriveMap, type Gauge, type Reading, type Town } from "../arrive-model";
import { readGround } from "../journey/scene";
import { pathRings } from "../kansas-through-time/skyline-3d";
import { moonIllumination, moonPosition } from "../moon";
import { equatorialVector, equatorialToEarthFixed, earthFixedToLocal, greenwichSiderealDegrees, starAppearance, starColor, transform3, type NightSkyCatalog } from "../night-sky";

type Three = typeof import("three");
export type ArriveState = Readonly<{ ms: number; picked: string | null; readings: readonly Reading[]; rivers: readonly Gauge[]; leaving: boolean }>;
export type ArriveScene = Readonly<{ show: (state: ArriveState) => void; dispose: () => void }>;
export type Spot = Readonly<{ x: number; y: number; shown: boolean }>;
type Options = Readonly<{
  host: HTMLElement; map: ArriveMap; towns: readonly Town[]; groundHref: string; reduced: boolean; settled?: boolean;
  onPick: (fips: string) => void; onHover: (fips: string | null, x: number, y: number) => void;
  onPlace: (readings: readonly Spot[], picked: Spot | null) => void; onLost: () => void;
}>;

/** Scene units the ground rises across the state, about 40 times its true height, as on the journey. */
const RELIEF = 62, BASE = -34, FAR = 5200, GOLD = 0xffd98a;
/** Low ground in the east to high ground in the west: creek green, bluestem, wheat, limestone. */
const LAND: readonly (readonly [number, number, number])[] = [[58, 92, 62], [98, 118, 66], [158, 134, 76], [196, 160, 94], [226, 204, 156]];
const landColor = (share: number) => {
  const at = Math.max(0, Math.min(LAND.length - 1.001, share * (LAND.length - 1))), i = Math.floor(at);
  return LAND[i].map((value, channel) => value + (LAND[i + 1][channel] - value) * (at - i));
};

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
  gl_FragColor = vec4(color, 1.0);
}`;
const POINT_VERTEX = `attribute float size, power; attribute vec3 tint; varying vec3 shade; varying float force; uniform float scale;
void main() { shade = tint; force = power; vec4 seen = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * seen; gl_PointSize = size * scale; }`;
const LIGHT_FRAGMENT = `varying vec3 shade; varying float force;
void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0 || force <= 0.002) discard; float glow = pow(1.0 - r, 2.6) * 0.75 + smoothstep(0.34, 0.0, r); gl_FragColor = vec4(shade * glow * force, 1.0); }`;
const RIVER_FRAGMENT = `varying vec3 shade; varying float force;
void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; gl_FragColor = vec4(shade, force * (0.9 * smoothstep(0.62, 0.42, r) + 0.28 * (1.0 - r))); }`;
const STAR_FRAGMENT = `varying vec3 shade; varying float force;
void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0 || force <= 0.002) discard; gl_FragColor = vec4(shade * force * (smoothstep(0.55, 0.0, r) + 0.25 * (1.0 - r)), 1.0); }`;

export async function startArrive({ host, map, towns, groundHref, reduced, settled = false, onPick, onHover, onPlace, onLost }: Options): Promise<ArriveScene> {
  const [THREE, ground] = await Promise.all([import("three") as Promise<Three>, fetch(groundHref).then(response => { if (!response.ok) throw new Error("The ground file did not load."); return response.json(); }).then(readGround)]);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  const canvas = renderer.domElement; canvas.setAttribute("aria-hidden", "true");
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(44, 1, 20, FAR * 2.4);
  camera.up.set(0, 0, 1);
  const cx = map.width / 2, cy = map.height / 2, small = host.clientWidth < 700;

  // ---- The sky, painted behind everything from the real height and direction of the sun ----
  const skyShape = new THREE.PlaneGeometry(2, 2);
  const skyMaterial = new THREE.ShaderMaterial({ vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, depthTest: false, depthWrite: false, uniforms: {
    unproject: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() }, sun: { value: new THREE.Vector3() }, strength: { value: 1 }, sink: { value: 0 },
    top: { value: new THREE.Vector3() }, middle: { value: new THREE.Vector3() }, horizon: { value: new THREE.Vector3() }, below: { value: new THREE.Vector3() }, glow: { value: new THREE.Vector3() },
  } });
  const sky = new THREE.Mesh(skyShape, skyMaterial); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  skyMaterial.toneMapped = false;

  // ---- The ground ----
  const PAINT = small ? 1.8 : 2.6, paint = document.createElement("canvas"), base = document.createElement("canvas");
  paint.width = base.width = Math.round(map.width * PAINT); paint.height = base.height = Math.round(map.height * PAINT);
  const pen = paint.getContext("2d")!, basePen = base.getContext("2d")!, tile = document.createElement("canvas"); tile.width = ground.width; tile.height = ground.height;
  const tilePen = tile.getContext("2d")!, image = tilePen.createImageData(ground.width, ground.height), span = ground.high - ground.low;
  ground.feet.forEach((feet, i) => { const [r, g, b] = landColor((feet - ground.low) / span); image.data.set([r, g, b, 255], i * 4); });
  tilePen.putImageData(image, 0, 0);
  const whole = new Path2D(map.counties.map(county => county.path).join("")), shapes = new Map(map.counties.map(county => [county.fips, new Path2D(county.path)]));
  basePen.scale(PAINT, PAINT); basePen.imageSmoothingQuality = "high";
  basePen.save(); basePen.clip(whole, "nonzero"); basePen.drawImage(tile, 0, 0, ground.width * ground.step, ground.height * ground.step); basePen.restore();
  basePen.globalCompositeOperation = "destination-over"; basePen.strokeStyle = "#8d8157"; basePen.lineWidth = 1.8; basePen.stroke(whole);
  basePen.globalCompositeOperation = "source-over"; basePen.strokeStyle = "rgba(255, 248, 226, 0.2)"; basePen.lineWidth = 0.7; basePen.stroke(whole);
  const texture = new THREE.CanvasTexture(paint); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const glowPaint = document.createElement("canvas"); glowPaint.width = Math.round(map.width * 1.2); glowPaint.height = Math.round(map.height * 1.2);
  const glowPen = glowPaint.getContext("2d")!, glowTexture = new THREE.CanvasTexture(glowPaint); glowTexture.colorSpace = THREE.SRGBColorSpace;
  let painted: string | null | undefined;
  const repaint = (picked: string | null) => {
    if (picked === painted) return;
    painted = picked;
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, paint.width, paint.height); pen.drawImage(base, 0, 0);
    glowPen.setTransform(1, 0, 0, 1, 0, 0); glowPen.fillStyle = "#000"; glowPen.fillRect(0, 0, glowPaint.width, glowPaint.height);
    const own = picked && shapes.get(picked);
    if (own) {
      pen.setTransform(PAINT, 0, 0, PAINT, 0, 0); glowPen.setTransform(1.2, 0, 0, 1.2, 0, 0);
      pen.fillStyle = "rgba(255, 217, 138, 0.42)"; pen.fill(own); pen.strokeStyle = "#ffe9b8"; pen.lineWidth = 3; pen.lineJoin = "round"; pen.stroke(own);
      // The county also gives off its own light, so it still stands out at night.
      glowPen.fillStyle = "#6f5524"; glowPen.fill(own); glowPen.strokeStyle = "#ffd98a"; glowPen.lineWidth = 3; glowPen.stroke(own);
    }
    texture.needsUpdate = glowTexture.needsUpdate = true;
  };
  const rise = (feet: number) => ((feet - ground.low) / span) * RELIEF;
  const groundAt = (x: number, y: number) => rise(ground.feet[Math.max(0, Math.min(ground.height - 1, Math.round(y / ground.step))) * ground.width + Math.max(0, Math.min(ground.width - 1, Math.round(x / ground.step)))]);
  const landShape = new THREE.PlaneGeometry((ground.width - 1) * ground.step, (ground.height - 1) * ground.step, ground.width - 1, ground.height - 1), spots = landShape.attributes.position, uv = landShape.attributes.uv;
  for (let i = 0; i < spots.count; i++) {
    const x = (i % ground.width) * ground.step, y = Math.floor(i / ground.width) * ground.step;
    spots.setXYZ(i, x - cx, cy - y, rise(ground.feet[i])); uv.setXY(i, x / map.width, 1 - y / map.height);
  }
  landShape.computeVertexNormals();
  const landMaterial = new THREE.MeshStandardMaterial({ map: texture, emissive: 0xffffff, emissiveMap: glowTexture, roughness: 1, alphaTest: 0.5 });
  const land = new THREE.Mesh(landShape, landMaterial); land.castShadow = land.receiveShadow = true; scene.add(land);

  // The cut edge of the slab, in limestone and shale bands. It is only a stand for the map.
  const wall: number[] = [];
  // An edge is on the outside of the state when one side of it is not Kansas.
  const inside = (x: number, y: number) => [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, 2], [2, -2], [-2, -2]].every(([dx, dy]) => tilePen.isPointInPath(whole, x + dx, y + dy));
  for (const county of map.counties) for (const ring of pathRings(county.path)) for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length], steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 6));
    for (let k = 0; k < steps; k++) {
      if (inside((ax + bx) / 2, (ay + by) / 2)) break;
      const x0 = ax + ((bx - ax) * k) / steps, y0 = ay + ((by - ay) * k) / steps, x1 = ax + ((bx - ax) * (k + 1)) / steps, y1 = ay + ((by - ay) * (k + 1)) / steps;
      const h0 = groundAt(x0, y0) - 0.8, h1 = groundAt(x1, y1) - 0.8;
      wall.push(x0 - cx, cy - y0, BASE, x1 - cx, cy - y1, BASE, x1 - cx, cy - y1, h1, x0 - cx, cy - y0, BASE, x1 - cx, cy - y1, h1, x0 - cx, cy - y0, h0);
    }
  }
  const wallShape = new THREE.BufferGeometry(); wallShape.setAttribute("position", new THREE.Float32BufferAttribute(wall, 3)); wallShape.computeVertexNormals();
  const wallMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide });
  wallMaterial.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying float depthAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\ndepthAt = position.z;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float depthAt;").replace("#include <color_fragment>",
      "#include <color_fragment>\nfloat band = 0.5 + 0.5 * sin(depthAt * 0.34 + 1.4 * sin(depthAt * 0.13)); diffuseColor.rgb = mix(vec3(0.40, 0.29, 0.20), vec3(0.80, 0.71, 0.55), smoothstep(0.32, 0.5, band)) * mix(0.45, 1.0, smoothstep(-34.0, 10.0, depthAt));");
  };
  const walls = new THREE.Mesh(wallShape, wallMaterial); scene.add(walls);

  // ---- Light ----
  const skylight = new THREE.HemisphereLight(0xdfeaff, 0x6a5a48, 1), sunlight = new THREE.DirectionalLight(0xffffff, 1);
  sunlight.castShadow = true; sunlight.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048); sunlight.shadow.bias = -0.0012; sunlight.shadow.normalBias = 1.6;
  Object.assign(sunlight.shadow.camera, { left: -620, right: 620, top: 480, bottom: -480, near: 100, far: 2600 });
  scene.add(skylight, sunlight, sunlight.target);

  // ---- Town lights ----
  const lit = towns.filter(town => (town[5] ?? 0) > 0).sort((a, b) => b[5]! - a[5]!).map(([, , , lon, lat, people]) => ({ lon, lat, people: people! }));
  const cloud = (count: number, fragment: string) => {
    const shape = new THREE.BufferGeometry();
    for (const [name, size] of [["position", 3], ["tint", 3], ["size", 1], ["power", 1]] as const) shape.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * size), size));
    const material = new THREE.ShaderMaterial({ vertexShader: POINT_VERTEX, fragmentShader: fragment, uniforms: { scale: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const points = new THREE.Points(shape, material); points.frustumCulled = false; scene.add(points);
    return { shape, material, points, array: (name: string) => shape.attributes[name].array as Float32Array };
  };
  const lights = cloud(lit.length, LIGHT_FRAGMENT);
  lit.forEach((town, i) => {
    const [x, y] = drawn(map, town.lon, town.lat);
    lights.array("position").set([x - cx, cy - y, groundAt(x, y) + 2.2], i * 3); lights.array("tint").set([1.25, 0.95, 0.5], i * 3); lights.array("size")[i] = townLight(town.people);
  });

  // ---- River gauges, as they last reported ----
  const water = cloud(400, RIVER_FRAGMENT); water.points.visible = false; water.material.blending = THREE.NormalBlending;
  let flowing: readonly Gauge[] = [];
  const paintRivers = (rivers: readonly Gauge[]) => {
    if (rivers === flowing) return;
    flowing = rivers; water.points.visible = rivers.length > 0; water.shape.setDrawRange(0, Math.min(400, rivers.length));
    rivers.slice(0, 400).forEach((gauge, i) => {
      const [x, y] = drawn(map, gauge.lon, gauge.lat);
      water.array("position").set([x - cx, cy - y, groundAt(x, y) + 2.4], i * 3); water.array("tint").set([0.16, 0.52, 0.96], i * 3); water.array("size")[i] = gaugeLight(gauge.flow); water.array("power")[i] = 1;
    });
    for (const name of ["position", "tint", "size", "power"]) water.shape.attributes[name].needsUpdate = true;
  };

  // ---- Stars and the moon ----
  let stars: ReturnType<typeof cloud> | null = null, catalog: NightSkyCatalog["stars"] = [], starsAsked = false;
  const askStars = () => {
    if (starsAsked) return;
    starsAsked = true;
    void import("../night-sky-catalog.json").then(file => {
      if (disposed) return;
      catalog = (file.default as unknown as NightSkyCatalog).stars;
      const made = cloud(catalog.length / 4, STAR_FRAGMENT); made.points.renderOrder = -5; made.material.depthTest = false;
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

  // ---- The chosen county's beam ----
  const beamShape = new THREE.CylinderGeometry(1.1, 1.1, 1, 10, 1, true); beamShape.rotateX(Math.PI / 2); beamShape.translate(0, 0, 0.5);
  const beamMaterial = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
  const beam = new THREE.Mesh(beamShape, beamMaterial); beam.visible = false; scene.add(beam);

  // ---- Movement ----
  let current: ArriveState | null = null, frameId = 0, last = 0, disposed = false, sized = 0, lastSky = NaN, size = { width: 1, height: 1 }, begun = 0;
  const mix = { near: settled || reduced ? 1 : 1.1, turn: 0, tilt: 0, x: 0, y: 0, z: 0, beam: 0, power: settled || reduced ? 1 : 0 };
  let started = false, detail = 0, paced = 0, frames = 0;
  const byFips = new Map(map.counties.map(county => [county.fips, county]));
  const shot = () => {
    if (size.width < size.height * 0.8) return { fov: 58, tilt: 50, turn: -27, lift: 0.1, side: 0, fit: 0.92, sink: 0.54 };
    // A phone on its side: the words stand on the left, so the land moves right.
    if (size.height < 560 && size.width >= 600) return { fov: 42, tilt: 30, turn: 0, lift: 0.04, side: 0.22, fit: 0.56, sink: 0.24 };
    return { fov: 42, tilt: 23, turn: 0, lift: 0.18, side: 0, fit: 0.9, sink: 0.12 };
  };
  const goal = () => {
    const { picked, leaving, ms } = current!, own = picked ? byFips.get(picked)!.label : null, sun = sunFrom(ms), low = Math.max(0, 1 - Math.abs(sun.altitude) / 24);
    // Turn a little toward the low sun, so sunrise and sunset stay in view.
    const pull = own ? (leaving ? 1 : 0.6) : 0;
    return { near: leaving ? 0.2 : own ? 0.62 : 1, turn: (sun.morning ? 1 : -1) * low * 8 + shot().turn, tilt: shot().tilt + (leaving ? 24 : own ? 5 : 0), x: own ? (own[0] - cx) * pull : 0, y: own ? (cy - own[1]) * pull : 0, z: own ? 18 : 0, beam: own ? 1 : 0, power: 1 };
  };
  const place = () => {
    const { fov, lift, side, fit, sink } = shot(); skyMaterial.uniforms.sink.value = sink;
    camera.fov = fov; camera.aspect = size.width / size.height; camera.setViewOffset(size.width, size.height, -size.width * side, -size.height * lift, size.width, size.height);
    const half = Math.tan((fov * Math.PI) / 360), distance = (500 / (half * camera.aspect * fit) + 180) * mix.near, turn = (mix.turn * Math.PI) / 180, tilt = (mix.tilt * Math.PI) / 180;
    camera.position.set(mix.x - Math.sin(turn) * Math.cos(tilt) * distance, mix.y - Math.cos(turn) * Math.cos(tilt) * distance, mix.z + Math.sin(tilt) * distance);
    camera.lookAt(mix.x, mix.y, mix.z); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    const { unproject, eye } = skyMaterial.uniforms;
    (eye.value as InstanceType<Three["Vector3"]>).copy(camera.position); (unproject.value as InstanceType<Three["Matrix4"]>).multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
  };
  const light = (ms: number) => {
    const sun = sunFrom(ms), colors = paletteAt(sun.altitude), use = skyMaterial.uniforms, set = (name: string, value: readonly number[]) => (use[name].value as InstanceType<Three["Vector3"]>).set(value[0], value[1], value[2]);
    for (const name of ["top", "middle", "horizon", "below"] as const) set(name, colors[name]);
    set("glow", colors.sun); set("sun", sun.direction); use.strength.value = Math.max(0, Math.min(1, (sun.altitude + 14) / 12)) * (1 - 0.6 * Math.max(0, Math.min(1, sun.altitude / 40)));
    const moonAt = moonPosition(ms), toMoon = towards(moonAt.ra, moonAt.dec, ms, KANSAS_CENTRE.lon, KANSAS_CENTRE.lat), moonUp = altitudeOf(toMoon), dark = starsOut(sun.altitude), phase = moonIllumination(ms);
    // Moonlight takes over from the sun once it is dark, as strong as the lit part of the moon.
    const moonlit = colors.sunlight < 0.02 && moonUp > 2, from = moonlit ? toMoon : sun.direction, height = Math.max(from[2], 0.045);
    sunlight.position.set(from[0], from[1], height).normalize().multiplyScalar(1300);
    sunlight.color.setRGB(...(colors.sun as [number, number, number])); sunlight.intensity = moonlit ? 0.75 * phase.fraction * dark : colors.sunlight;
    skylight.intensity = colors.skylight * (0.9 + 0.35 * Math.max(0, 1 - Math.abs(sun.altitude - 5) / 9)); skylight.color.setRGB(...(colors.middle.map(value => 0.45 + value * 0.55) as [number, number, number]));
    renderer.shadowMap.needsUpdate = true;
    moon.visible = moonUp > 0; moon.position.set(toMoon[0], toMoon[1], toMoon[2]).multiplyScalar(FAR); moonMaterial.opacity = 0.35 + 0.65 * dark; paintMoon(phase.fraction, phase.waxing);
    if (sun.altitude < -3) askStars();
    if (stars) {
      stars.points.visible = dark > 0.01;
      if (dark > 0.01) {
        const toFixed = equatorialToEarthFixed(greenwichSiderealDegrees(ms)), toLocal = earthFixedToLocal(KANSAS_CENTRE.lon, KANSAS_CENTRE.lat), spot = stars.array("position"), power = stars.array("power");
        for (let i = 0; i < power.length; i++) {
          const [e, n, u] = transform3(toLocal, transform3(toFixed, equatorialVector(catalog[i * 4]!, catalog[i * 4 + 1]!)));
          spot[i * 3] = e * FAR; spot[i * 3 + 1] = n * FAR; spot[i * 3 + 2] = u * FAR; power[i] = dark * 2.4 * Math.max(0, Math.min(1, u * 12));
        }
        stars.shape.attributes.position.needsUpdate = stars.shape.attributes.power.needsUpdate = true;
      }
    }
  };
  const power = (ms: number) => {
    const values = lights.array("power"); let any = false;
    lit.forEach((town, i) => {
      // On arrival the big towns come first and the rest follow in a second or two.
      const turnOn = Math.max(0, Math.min(1, mix.power * 1.7 - (i / lit.length) * 0.7));
      values[i] = lightsOn(sunFrom(ms, town.lon, town.lat).altitude) * turnOn; any ||= values[i] > 0.01;
    });
    lights.points.visible = any; lights.shape.attributes.power.needsUpdate = true;
  };
  const point = new THREE.Vector3();
  const seen = (x: number, y: number, z: number): Spot => { point.set(x, y, z).project(camera); return { x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height, shown: point.z < 1 && Math.abs(point.x) < 1 && Math.abs(point.y) < 1 }; };
  const draw = (now: number) => {
    frameId = 0;
    if (disposed || !current) return;
    if (!begun) begun = now;
    const elapsed = last ? now - last : 0, seconds = Math.min(0.1, elapsed / 1000); last = now;
    // A device that cannot keep up draws fewer pixels, and one that still cannot goes straight to the finished view.
    if (elapsed > 0 && elapsed < 1000) { paced += elapsed; frames++; }
    if (frames === 8) { if (paced / frames > 34 && detail < 3) { detail++; resize(); } paced = frames = 0; }
    const wanted = goal(), jump = reduced || detail === 3 || (settled && !started); let moving = false;
    if (!started) { mix.turn = wanted.turn - (settled || reduced ? 0 : 5); mix.tilt = wanted.tilt + (settled || reduced ? 0 : 3); }
    for (const key of Object.keys(mix) as (keyof typeof mix)[]) {
      const gap = wanted[key] - mix[key], close = key === "x" || key === "y" || key === "z" || key === "tilt" || key === "turn" ? 0.02 : 0.0015;
      if (jump || Math.abs(gap) < close) mix[key] = wanted[key]; else { mix[key] += gap * (1 - Math.exp(-seconds * (key === "power" ? 1.1 : current.leaving ? 3.4 : started && current.picked ? 3 : 1.5))); moving = true; }
    }
    const skyChanged = lastSky !== current.ms;
    if (skyChanged) { light(current.ms); lastSky = current.ms; }
    if (skyChanged || mix.power < 1 || !started) power(current.ms);
    const own = current.picked ? byFips.get(current.picked)!.label : null;
    beam.visible = Boolean(own);
    if (own) { beam.position.set(own[0] - cx, cy - own[1], groundAt(own[0], own[1])); beam.scale.set(1, 1, 1 + 110 * mix.beam); }
    started = true; place(); renderer.render(scene, camera);
    onPlace(current.readings.map(reading => { const [x, y] = drawn(map, reading.lon, reading.lat); return seen(x - cx, cy - y, groundAt(x, y) + 4); }), own ? seen(own[0] - cx, cy - own[1], groundAt(own[0], own[1]) + 110) : null);
    if (moving) wake(); else last = 0;
  };
  const wake = () => { if (!frameId && !disposed) frameId = requestAnimationFrame(draw); };
  const show = (next: ArriveState) => { current = next; repaint(next.picked); paintRivers(next.rivers); wake(); };

  const caster = new THREE.Raycaster(), pointer = new THREE.Vector2();
  const countyAt = (event: MouseEvent) => {
    const box = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2); caster.setFromCamera(pointer, camera);
    const hit = caster.intersectObject(land, false)[0]?.point;
    return hit ? map.counties.find(county => tilePen.isPointInPath(shapes.get(county.fips)!, hit.x + cx, cy - hit.y))?.fips ?? null : null;
  };
  const move = (event: PointerEvent) => { if (event.pointerType !== "touch") { const fips = countyAt(event); canvas.style.cursor = fips ? "pointer" : ""; onHover(fips, event.clientX, event.clientY); } };
  const leave = () => onHover(null, 0, 0), click = (event: MouseEvent) => { const fips = countyAt(event); if (fips) onPick(fips); };
  // A lost graphics context leaves a blank canvas: hand back to the flat map instead.
  const lost = (event: Event) => { event.preventDefault(); if (!disposed) onLost(); };
  canvas.addEventListener("pointermove", move); canvas.addEventListener("pointerleave", leave); canvas.addEventListener("click", click); canvas.addEventListener("webglcontextlost", lost);
  const resize = () => {
    size = { width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight) };
    const ratio = Math.max(0.75, Math.min(devicePixelRatio, size.width < 700 ? 1.75 : 2) * [1, 0.72, 0.5, 0.5][detail]), key = size.width * 1e5 + size.height + ratio / 10;
    if (key !== sized) { sized = key; renderer.setPixelRatio(ratio); renderer.setSize(size.width, size.height); }
    // Lights shrink with the map, so towns on a phone do not run together.
    lights.material.uniforms.scale.value = ratio * Math.max(0.5, Math.min(1.5, size.width / 1200)); water.material.uniforms.scale.value = lights.material.uniforms.scale.value * 0.8; if (stars) stars.material.uniforms.scale.value = ratio * (size.width < 700 ? 0.8 : 1);
    wake();
  };
  const watcher = new ResizeObserver(resize); watcher.observe(host); host.append(canvas); resize();
  return { show, dispose: () => {
    disposed = true; cancelAnimationFrame(frameId); watcher.disconnect();
    canvas.removeEventListener("pointermove", move); canvas.removeEventListener("pointerleave", leave); canvas.removeEventListener("click", click); canvas.removeEventListener("webglcontextlost", lost);
    for (const item of [skyShape, skyMaterial, landShape, landMaterial, texture, glowTexture, wallShape, wallMaterial, lights.shape, lights.material, water.shape, water.material, stars?.shape, stars?.material, moonTexture, moonMaterial, beamShape, beamMaterial]) item?.dispose();
    sunlight.shadow.map?.dispose(); renderer.dispose(); canvas.remove();
  } };
}
