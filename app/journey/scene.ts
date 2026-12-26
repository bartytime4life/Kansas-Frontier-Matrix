// The 3D map behind /journey: the ground from USGS elevation with treaty areas and county lines painted on it, and one
// column per county that rises or hangs with the chapter's figures. The sky, dust and lightning only set the mood; every
// height and color comes from a Frame (app/journey-model.ts). It draws only while something is moving.
import type { Frame, JourneyData, Look, Shot } from "../journey-model";
import { pathRings } from "../kansas-through-time/skyline-3d";

type Three = typeof import("three");
export type SceneState = { look: Look; frame: Frame; progress: number; picked: string | null; chapter: string };
export type Journey3D = { show: (state: SceneState) => void; dispose: () => void };
type Options = { host: HTMLElement; data: JourneyData; reduced: boolean; onPick: (fips: string) => void; onHover: (fips: string | null, x: number, y: number) => void; onLabel: (x: number, y: number, shown: boolean) => void };

/** Scene units the ground rises across the state, about 40 times its true height at this scale. */
const RELIEF = 62, GOLD = "#ffd98a", PAINT = 2.4;

type Ground = { step: number; width: number; height: number; feet: Uint16Array; low: number; high: number };
export function readGround(value: { format: string; step: number; width: number; height: number; feet: string }): Ground {
  const bytes = Uint8Array.from(atob(value.feet), letter => letter.charCodeAt(0));
  if (value.format !== "kfm-journey-ground-v1" || bytes.length !== value.width * value.height * 2) throw new Error("Unexpected ground file.");
  const view = new DataView(bytes.buffer), feet = Uint16Array.from({ length: value.width * value.height }, (_, i) => view.getUint16(i * 2, true));
  return { step: value.step, width: value.width, height: value.height, feet, low: feet.reduce((a, b) => Math.min(a, b)), high: feet.reduce((a, b) => Math.max(a, b)) };
}

const LAND: [number, number, number][] = [[24, 66, 66], [52, 99, 80], [118, 128, 80], [184, 150, 92], [226, 190, 132]];
function landColor(share: number) {
  const at = Math.min(LAND.length - 1.001, Math.max(0, share * (LAND.length - 1))), i = Math.floor(at), mix = at - i;
  return LAND[i].map((value, channel) => value + (LAND[i + 1][channel] - value) * mix);
}

export async function startJourney({ host, data, reduced, onPick, onHover, onLabel }: Options): Promise<Journey3D> {
  const [THREE, ground] = await Promise.all([import("three") as Promise<Three>, fetch(data.groundHref).then(response => { if (!response.ok) throw new Error("The ground file did not load."); return response.json(); }).then(readGround)]);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0, 0);
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 5, 6000);
  camera.up.set(0, 0, 1);
  const cx = data.width / 2, cy = data.height / 2;
  const sky = new THREE.HemisphereLight(0xe4edff, 0x4a4540, 1.5), sun = new THREE.DirectionalLight(0xffe2b4, 2.6);
  sun.position.set(-700, 250, 520); scene.add(sky, sun);

  // ---- The ground, with everything flat painted on its surface so it follows the hills ----
  const paint = document.createElement("canvas"), base = document.createElement("canvas");
  paint.width = base.width = Math.round(data.width * PAINT); paint.height = base.height = Math.round(data.height * PAINT);
  const pen = paint.getContext("2d")!, basePen = base.getContext("2d")!;
  const small = document.createElement("canvas"); small.width = ground.width; small.height = ground.height;
  const smallPen = small.getContext("2d")!, image = smallPen.createImageData(ground.width, ground.height);
  ground.feet.forEach((feet, i) => { const [r, g, b] = landColor((feet - ground.low) / (ground.high - ground.low)); image.data.set([r, g, b, 255], i * 4); });
  smallPen.putImageData(image, 0, 0);
  const state = new Path2D(data.counties.map(county => county.path).join(""));
  const shapes = new Map(data.counties.map(county => [county.fips, new Path2D(county.path)]));
  const eras = data.eras.map(era => ({ ...era, shape: new Path2D(era.path) })), treaties = data.treaties.map(area => ({ ...area, shape: new Path2D(area.path) }));
  basePen.scale(PAINT, PAINT); basePen.imageSmoothingQuality = "high";
  basePen.save(); basePen.clip(state, "nonzero"); basePen.drawImage(small, 0, 0, (ground.width) * ground.step, (ground.height) * ground.step); basePen.restore();
  // Hairline gaps between neighbouring counties' rounded outlines are filled with their own ground color.
  basePen.globalCompositeOperation = "destination-over"; basePen.strokeStyle = "#5d6b4c"; basePen.lineWidth = 1.6; basePen.stroke(state);
  const texture = new THREE.CanvasTexture(paint);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  let painted = "";
  const repaint = (frame: Frame, picked: string | null) => {
    const key = `${frame.treatyDate ?? ""}|${frame.lines ?? ""}|${picked ?? ""}`;
    if (key === painted) return;
    painted = key;
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, paint.width, paint.height); pen.drawImage(base, 0, 0); pen.scale(PAINT, PAINT);
    pen.save(); pen.clip(state, "nonzero"); pen.lineJoin = "round";
    if (frame.treatyDate) for (const area of treaties) {
      const now = area.dates.includes(frame.treatyDate);
      if (!now && area.dates[0] > frame.treatyDate) continue;
      if (now) { pen.fillStyle = "rgba(255, 205, 96, 0.72)"; pen.fill(area.shape); }
      pen.strokeStyle = now ? "#fff3d0" : "rgba(255, 224, 160, 0.38)"; pen.lineWidth = now ? 2.2 : 1; pen.stroke(area.shape);
    }
    if (frame.lines) {
      pen.strokeStyle = "rgba(255, 246, 224, 0.82)"; pen.lineWidth = 1.5;
      for (const era of eras) if (era.start <= frame.lines && era.end >= frame.lines) pen.stroke(era.shape);
    }
    const own = picked && shapes.get(picked);
    if (own) { pen.fillStyle = "rgba(255, 217, 138, 0.3)"; pen.fill(own); pen.strokeStyle = GOLD; pen.lineWidth = 3; pen.stroke(own); }
    pen.restore();
    texture.needsUpdate = true;
  };
  const landWidth = (ground.width - 1) * ground.step, landHeight = (ground.height - 1) * ground.step;
  const landShape = new THREE.PlaneGeometry(landWidth, landHeight, ground.width - 1, ground.height - 1), spots = landShape.attributes.position, uv = landShape.attributes.uv;
  const rise = (feet: number) => ((feet - ground.low) / (ground.high - ground.low)) * RELIEF;
  for (let i = 0; i < spots.count; i++) {
    const x = (i % ground.width) * ground.step, y = Math.floor(i / ground.width) * ground.step;
    spots.setXYZ(i, x - cx, cy - y, rise(ground.feet[i])); uv.setXY(i, x / data.width, 1 - y / data.height);
  }
  landShape.computeVertexNormals();
  const landMaterial = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.95, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide });
  const land = new THREE.Mesh(landShape, landMaterial); scene.add(land);
  const groundAt = (x: number, y: number) => rise(ground.feet[Math.min(ground.height - 1, Math.round(y / ground.step)) * ground.width + Math.min(ground.width - 1, Math.round(x / ground.step))]);

  // ---- One column per county ----
  const columnMaterialEdges = new THREE.LineBasicMaterial({ color: 0x050a10, transparent: true, opacity: 0.5 });
  const columns = data.counties.map(county => {
    const outline = pathRings(county.path).filter(ring => ring.length >= 3).map(ring => new THREE.Shape(ring.map(([x, y]) => new THREE.Vector2(x - cx, cy - y))));
    const shape = new THREE.ExtrudeGeometry(outline, { depth: 1, bevelEnabled: false });
    const material = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05, transparent: true });
    const mesh = new THREE.Mesh(shape, material), edgeShape = new THREE.EdgesGeometry(shape, 30);
    mesh.add(new THREE.LineSegments(edgeShape, columnMaterialEdges));
    mesh.userData.fips = county.fips; mesh.visible = false; scene.add(mesh);
    return { fips: county.fips, mesh, material, edgeShape, height: 1, target: 1, color: new THREE.Color("#26323f") };
  });
  const byFips = new Map(columns.map(column => [column.fips, column])), byCounty = new Map(data.counties.map(county => [county.fips, county]));

  // ---- The visitor's county: a gold outline and a beam of light ----
  const beamShape = new THREE.CylinderGeometry(1.3, 1.3, 1, 10, 1, true); beamShape.rotateX(Math.PI / 2); beamShape.translate(0, 0, 0.5);
  const beamMaterial = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  const beam = new THREE.Mesh(beamShape, beamMaterial); beam.visible = false; scene.add(beam);
  const ownMaterial = new THREE.LineBasicMaterial({ color: GOLD, transparent: true }), own = new THREE.LineSegments(new THREE.BufferGeometry(), ownMaterial); own.visible = false; scene.add(own);

  // ---- Dust: mood only ----
  const count = 1800, dustSpots = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { dustSpots[i * 3] = (Math.random() - 0.5) * 1500; dustSpots[i * 3 + 1] = (Math.random() - 0.5) * 900; dustSpots[i * 3 + 2] = Math.random() ** 1.7 * 260; }
  const dot = document.createElement("canvas"); dot.width = dot.height = 64;
  const dotPen = dot.getContext("2d")!, fade = dotPen.createRadialGradient(32, 32, 0, 32, 32, 32); fade.addColorStop(0, "rgba(255,255,255,.55)"); fade.addColorStop(1, "rgba(255,255,255,0)"); dotPen.fillStyle = fade; dotPen.fillRect(0, 0, 64, 64);
  const dustShape = new THREE.BufferGeometry(); dustShape.setAttribute("position", new THREE.BufferAttribute(dustSpots, 3));
  const dotTexture = new THREE.CanvasTexture(dot), dustMaterial = new THREE.PointsMaterial({ map: dotTexture, color: 0xd29a5c, size: 34, transparent: true, opacity: 0, depthWrite: false });
  const dust = new THREE.Points(dustShape, dustMaterial); dust.visible = false; dust.frustumCulled = false; scene.add(dust);

  // ---- Movement ----
  let current: SceneState | null = null, frameId = 0, last = 0, disposed = false, size = { width: 1, height: 1 }, nextFlash = 0, flash = 0;
  const mix = { ground: 1, turn: 0, tilt: 40, near: 1, x: 0, y: 0, z: 0, dust: 0 };
  let started = false;
  const goal = () => {
    const { look, progress, picked } = current!, blend = (key: keyof Shot) => look.shot[key] + (look.end[key] - look.shot[key]) * progress;
    const place = picked ? byCounty.get(picked)!.label : null;
    // Lean a little toward the visitor's county without losing the rest of the state.
    return { ground: look.mode === "ground" ? 1 : 0, turn: blend("turn"), tilt: blend("tilt"), near: blend("near"), x: place ? (place[0] - cx) * 0.07 : 0, y: place ? (cy - place[1]) * 0.07 : 0, z: current!.chapter === "wells" ? -60 * progress : look.mode === "ground" ? 20 : 30, dust: current!.chapter === "dust" && !reduced ? 1 : 0 };
  };
  const point = new THREE.Vector3();
  const place = () => {
    const wide = size.width >= 900, phone = size.width < 700;
    // Keep the story card clear: the map sits right of it on a wide screen and above it on a phone.
    const shiftX = wide ? -size.width * 0.165 : 0, shiftY = phone ? size.height * 0.17 : wide ? 0 : size.height * 0.15;
    camera.aspect = size.width / size.height; camera.setViewOffset(size.width, size.height, shiftX, shiftY, size.width, size.height);
    const half = Math.tan((camera.fov * Math.PI) / 360), fit = 560 / (half * camera.aspect * (wide ? 0.59 : 0.9)), tall = 330 / (half * (phone ? 0.52 : 0.85));
    const distance = Math.max(fit, tall) * mix.near, turn = (mix.turn * Math.PI) / 180, tilt = (mix.tilt * Math.PI) / 180;
    camera.position.set(mix.x + Math.sin(turn) * Math.cos(tilt) * distance, mix.y - Math.cos(turn) * Math.cos(tilt) * distance, mix.z + Math.sin(tilt) * distance);
    camera.lookAt(mix.x, mix.y, mix.z);
    camera.updateProjectionMatrix();
  };
  const draw = (now: number) => {
    frameId = 0;
    if (disposed || !current) return;
    const seconds = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    const jump = reduced || !started, ease = (rate: number) => jump ? 1 : 1 - Math.exp(-seconds * rate);
    const wanted = goal(); let moving = false;
    for (const key of Object.keys(mix) as (keyof typeof mix)[]) {
      const gap = wanted[key] - mix[key], small = key === "ground" || key === "near" || key === "dust" ? 0.002 : 0.05;
      if (Math.abs(gap) < small) mix[key] = wanted[key]; else { mix[key] += gap * ease(key === "ground" ? 3.4 : 2.4); moving = true; }
    }
    land.visible = mix.ground > 0.01; land.scale.z = Math.max(0.001, mix.ground); landMaterial.opacity = mix.ground;
    const shown = 1 - mix.ground;
    for (const column of columns) {
      const gap = column.target - column.height;
      if (Math.abs(gap) < 0.05) column.height = column.target; else { column.height += gap * ease(5); moving = true; }
      if (!column.material.color.equals(column.color)) { column.material.color.lerp(column.color, ease(6)); if (Math.abs(column.material.color.r - column.color.r) + Math.abs(column.material.color.g - column.color.g) + Math.abs(column.material.color.b - column.color.b) < 0.01) column.material.color.copy(column.color); moving = true; }
      column.mesh.visible = shown > 0.02; column.material.opacity = Math.min(1, shown * 1.4);
      const tall = column.height * shown; column.mesh.scale.z = Math.abs(tall) < 0.4 ? 0.4 : tall;
    }
    columnMaterialEdges.opacity = 0.5 * shown;
    const mine = current.picked ? byFips.get(current.picked) : undefined;
    beam.visible = own.visible = Boolean(mine);
    if (mine) {
      const [x, y] = byCounty.get(mine.fips)!.label, top = Math.max(0, mine.mesh.scale.z) * shown + groundAt(x, y) * mix.ground;
      beam.position.set(x - cx, cy - y, top); beam.scale.set(1, 1, 90);
      own.visible = shown > 0.02; own.scale.z = mine.mesh.scale.z; ownMaterial.opacity = shown;
    }
    dust.visible = mix.dust > 0.01; dustMaterial.opacity = mix.dust * 0.34;
    if (dust.visible) {
      for (let i = 0; i < count; i++) { let y = dustSpots[i * 3 + 1] - seconds * (70 + (i % 7) * 16); if (y < -450) y = 450; dustSpots[i * 3 + 1] = y; }
      dustShape.attributes.position.needsUpdate = true; moving = true;
    }
    if (current.chapter === "storms" && !reduced) {
      // One soft glow every few seconds, never a strobe.
      if (now > nextFlash) { flash = 1; nextFlash = now + 3500 + Math.random() * 3500; }
      flash *= Math.exp(-seconds * 3.2); moving = true;
    } else flash = 0;
    // Low light from behind shows the shape of the land; columns are lit from the front so their colors read true.
    const lit = mix.ground;
    sky.intensity = 1.9 - 0.4 * lit + flash * 0.9; sun.intensity = 1.35 + 1.25 * lit + flash * 0.9;
    sun.position.set(-700 + 250 * (1 - lit), 250 - 950 * (1 - lit), 520 + 130 * (1 - lit));
    started = true;
    place(); renderer.render(scene, camera);
    if (mine) {
      point.copy(beam.position); point.z += 90; point.project(camera);
      onLabel(((point.x + 1) / 2) * size.width, ((1 - point.y) / 2) * size.height, point.z < 1);
    } else onLabel(0, 0, false);
    if (moving) wake();
  };
  const wake = () => { if (!frameId && !disposed) frameId = requestAnimationFrame(draw); };

  let outlined: string | null = null;
  const show = (next: SceneState) => {
    current = next;
    for (const column of columns) { column.target = next.frame.heights[column.fips]; column.color.set(next.frame.colors[column.fips]); }
    if (next.look.mode === "ground") repaint(next.frame, next.picked);
    if (next.picked !== outlined) { outlined = next.picked; if (outlined) own.geometry = byFips.get(outlined)!.edgeShape; }
    wake();
  };

  const caster = new THREE.Raycaster(), pointer = new THREE.Vector2();
  const countyAt = (event: PointerEvent | MouseEvent) => {
    const box = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
    caster.setFromCamera(pointer, camera);
    if (mix.ground > 0.5) {
      // The hills stand well above the hidden columns, so in the ground chapters the hit is read off the land itself.
      const spot = caster.intersectObject(land, false)[0]?.point;
      return spot ? data.counties.find(county => smallPen.isPointInPath(shapes.get(county.fips)!, spot.x + cx, cy - spot.y))?.fips ?? null : null;
    }
    const hit = caster.intersectObjects(columns.map(column => column.mesh), false)[0];
    return hit ? hit.object.userData.fips as string : null;
  };
  const move = (event: PointerEvent) => { if (event.pointerType !== "touch") { const fips = countyAt(event); canvas.style.cursor = fips ? "pointer" : ""; onHover(fips, event.clientX, event.clientY); } };
  const leave = () => onHover(null, 0, 0);
  const click = (event: MouseEvent) => { const fips = countyAt(event); if (fips) onPick(fips); };
  canvas.addEventListener("pointermove", move); canvas.addEventListener("pointerleave", leave); canvas.addEventListener("click", click);

  const resize = () => {
    size = { width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight) };
    renderer.setPixelRatio(Math.min(devicePixelRatio, size.width < 700 ? 1.75 : 2)); renderer.setSize(size.width, size.height); wake();
  };
  const watcher = new ResizeObserver(resize); watcher.observe(host); host.append(canvas); resize();

  return { show, dispose: () => {
    disposed = true; cancelAnimationFrame(frameId); watcher.disconnect();
    canvas.removeEventListener("pointermove", move); canvas.removeEventListener("pointerleave", leave); canvas.removeEventListener("click", click);
    for (const column of columns) { column.mesh.geometry.dispose(); column.edgeShape.dispose(); column.material.dispose(); }
    for (const item of [landShape, landMaterial, texture, beamShape, beamMaterial, ownMaterial, columnMaterialEdges, dustShape, dustMaterial, dotTexture]) item.dispose();
    renderer.dispose(); canvas.remove();
  } };
}
