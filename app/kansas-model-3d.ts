// The solid model of Kansas shared by the opening view and the Light Table: the measured ground as one mesh, painted
// with the county lines, standing on a cut edge of limestone and shale bands. The page that uses it brings the light.
import type { ArriveMap } from "./arrive-model";
import type { readGround } from "./journey/scene";
import { pathRings } from "./kansas-through-time/skyline-3d";

type Three = typeof import("three");
type Ground = ReturnType<typeof readGround>;
/** Scene units the ground rises across the state, about 40 times its true height, as on the journey. */
export const RELIEF = 62;
export const BASE = -34;

/** Low ground in the east to high ground in the west: creek green, bluestem, wheat, limestone. */
const LAND: readonly (readonly [number, number, number])[] = [[58, 92, 62], [98, 118, 66], [158, 134, 76], [196, 160, 94], [226, 204, 156]];
export const landColor = (share: number) => {
  const at = Math.max(0, Math.min(LAND.length - 1.001, share * (LAND.length - 1))), i = Math.floor(at);
  return LAND[i].map((value, channel) => value + (LAND[i + 1][channel] - value) * (at - i));
};

export function kansasModel({ THREE, map, ground, sharp, anisotropy }: { THREE: Three; map: ArriveMap; ground: Ground; sharp: boolean; anisotropy: number }) {
  const cx = map.width / 2, cy = map.height / 2;
  const PAINT = sharp ? 2.6 : 1.8, paint = document.createElement("canvas"), base = document.createElement("canvas");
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
  const texture = new THREE.CanvasTexture(paint); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = Math.min(8, anisotropy);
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
  const land = new THREE.Mesh(landShape, landMaterial); land.castShadow = land.receiveShadow = true;

  // The cut edge of the slab, in limestone and shale bands. It is only a stand for the map.
  const wall: number[] = [], edge: (readonly [number, number, number])[] = [];
  // An edge is on the outside of the state when the ground on one side of it is not Kansas. Looking straight across the
  // edge steps over the slivers that simplified county outlines leave between them.
  const inside = (ax: number, ay: number, bx: number, by: number) => {
    const long = Math.hypot(bx - ax, by - ay) || 1, nx = ((ay - by) / long) * 3, ny = ((bx - ax) / long) * 3, x = (ax + bx) / 2, y = (ay + by) / 2;
    return tilePen.isPointInPath(whole, x + nx, y + ny) && tilePen.isPointInPath(whole, x - nx, y - ny);
  };
  for (const county of map.counties) for (const ring of pathRings(county.path)) for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length], steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 6));
    for (let k = 0; k < steps; k++) {
      if (inside(ax, ay, bx, by)) break;
      const x0 = ax + ((bx - ax) * k) / steps, y0 = ay + ((by - ay) * k) / steps, x1 = ax + ((bx - ax) * (k + 1)) / steps, y1 = ay + ((by - ay) * (k + 1)) / steps;
      const h0 = groundAt(x0, y0) - 0.8, h1 = groundAt(x1, y1) - 0.8;
      edge.push([x0 - cx, cy - y0, h0], [x1 - cx, cy - y1, h1]);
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
  const walls = new THREE.Mesh(wallShape, wallMaterial);
  return {
    land, walls, shapes, groundAt, repaint,
    /** The state line as pairs of points at ground height. */
    edge,
    /** The county under a point on the drawing, or null outside Kansas. */
    countyAt: (x: number, y: number) => map.counties.find(county => tilePen.isPointInPath(shapes.get(county.fips)!, x, y))?.fips ?? null,
    countyIs: (fips: string, x: number, y: number) => tilePen.isPointInPath(shapes.get(fips)!, x, y),
    dispose: () => { for (const item of [landShape, landMaterial, texture, glowTexture, wallShape, wallMaterial]) item.dispose(); },
  };
}

const POINT_VERTEX = `attribute float size, power; attribute vec3 tint; varying vec3 shade; varying float force; uniform float scale;
void main() { shade = tint; force = power; vec4 seen = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * seen; gl_PointSize = size * scale; }`;
/** A town light: a bright middle with soft falloff. */
export const LIGHT_FRAGMENT = `varying vec3 shade; varying float force;
void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0 || force <= 0.002) discard; float glow = pow(1.0 - r, 2.6) * 0.75 + smoothstep(0.34, 0.0, r); gl_FragColor = vec4(shade * glow * force, 1.0); }`;
export type PointCloud = ReturnType<typeof pointCloud>;
/** Round lights, one per record, each with its own place, color, size and brightness. */
export function pointCloud(THREE: Three, count: number, fragment: string) {
  const shape = new THREE.BufferGeometry();
  for (const [name, size] of [["position", 3], ["tint", 3], ["size", 1], ["power", 1]] as const) shape.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * size), size));
  const material = new THREE.ShaderMaterial({ vertexShader: POINT_VERTEX, fragmentShader: fragment, uniforms: { scale: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(shape, material); points.frustumCulled = false;
  return { shape, material, points, array: (name: string) => shape.attributes[name].array as Float32Array, dispose: () => { shape.dispose(); material.dispose(); } };
}
