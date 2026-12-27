// The light over Kansas at a real moment: the sky painted from the true height and direction of the sun, and the side and
// color of the light on the land. The opening view and a county's arrival both use it, so one can end on the picture the
// other begins with.
import { altitudeOf, KANSAS_CENTRE, skyAt, sunFrom, towards } from "./arrive-model";
import type { LandUniforms } from "./ground-of-light";
import { moonIllumination, moonPosition } from "./moon";

type Three = typeof import("three");
const SKY_VERTEX = `varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }`;
const SKY_FRAGMENT = `
varying vec2 at; uniform mat4 unproject; uniform vec3 eye, top, middle, horizon, below, glow, sun; uniform float strength, sink, fade;
void main() {
  vec4 far = unproject * vec4(at, 1.0, 1.0); vec3 ray = normalize(far.xyz / far.w - eye);
  // The color bands sit lower than the true horizon, so they meet the far edge of the land. The sun, moon and stars do not move with them.
  float up = ray.z + sink;
  vec3 color = up > 0.0 ? mix(mix(horizon, middle, smoothstep(0.0, 0.17, up)), top, smoothstep(0.12, 0.5, up)) : mix(horizon, below, smoothstep(0.0, 0.3, -up));
  float toward = max(dot(normalize(vec3(ray.xy, max(ray.z, 0.0) * 1.6)), normalize(vec3(sun.xy, max(sun.z, 0.0) * 1.6))), 0.0);
  color += glow * strength * (0.34 * pow(toward, 6.0) + 0.5 * pow(toward, 60.0)) * (up > 0.0 ? exp(-abs(ray.z) * 2.2) : 0.6);
  color += glow * smoothstep(0.99955, 0.9998, dot(ray, sun)) * step(0.0, ray.z) * 1.6;
  // Kept low, so the land and its lights are the brightest things on the screen and white words stay readable.
  gl_FragColor = vec4(color * mix(1.0, 0.3, smoothstep(0.02, 0.42, up)) * mix(0.16, 1.0, smoothstep(-0.55, 0.0, up)) * fade, 1.0);
}`;

export function kansasLight(THREE: Three, uniforms: LandUniforms) {
  const shape = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({ vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, depthTest: false, depthWrite: false, uniforms: {
    unproject: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() }, sun: { value: new THREE.Vector3() }, strength: { value: 1 }, sink: { value: 0.1 }, fade: { value: 1 },
    top: { value: new THREE.Vector3() }, middle: { value: new THREE.Vector3() }, horizon: { value: new THREE.Vector3() }, below: { value: new THREE.Vector3() }, glow: { value: new THREE.Vector3() },
  } });
  const mesh = new THREE.Mesh(shape, material); mesh.frustumCulled = false; mesh.renderOrder = -10;
  return {
    mesh, material,
    /** Keeps the sky behind the camera's view. Call after the camera has moved. */
    follow(camera: InstanceType<Three["PerspectiveCamera"]>) { material.uniforms.eye.value.copy(camera.position); material.uniforms.unproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); },
    /** Lights the land and the sky for this moment, and says where the sun and moon are. */
    light(ms: number) {
      const sun = sunFrom(ms), day = Math.max(0, Math.min(1, (sun.altitude - 2) / 14)), colors = skyAt(sun.altitude), use = material.uniforms, set = (name: string, value: readonly number[]) => (use[name].value as InstanceType<Three["Vector3"]>).set(value[0], value[1], value[2]);
      for (const name of ["top", "middle", "horizon", "below"] as const) set(name, colors[name]);
      set("glow", colors.sun); set("sun", sun.direction); use.strength.value = Math.max(0, Math.min(1, (sun.altitude + 14) / 12)) * (1 - 0.6 * Math.max(0, Math.min(1, sun.altitude / 40)));
      const moonAt = moonPosition(ms), toMoon = towards(moonAt.ra, moonAt.dec, ms, KANSAS_CENTRE.lon, KANSAS_CENTRE.lat), moonUp = altitudeOf(toMoon);
      // The land is lit from the side the sun is on, and from the moon's side once the moon is the brighter one. The strength is for seeing.
      const moonlit = sun.altitude < -8 && moonUp > 2, way = moonlit ? toMoon : sun.direction, across = Math.hypot(way[0], way[1]) || 1; uniforms.toLight.value = { x: way[0] / across, y: way[1] / across };
      const warm = 1 - Math.min(1, Math.abs(sun.altitude - 2) / 14); uniforms.tone.value = { x: 0.75 + 1.65 * day + 0.5 * warm, y: 0.82 + 1.63 * day + 0.12 * warm, z: 1.3 + 1.0 * day - 0.3 * warm };
      return { sun, day, toMoon, moonUp, phase: moonIllumination(ms) };
    },
    dispose() { shape.dispose(); material.dispose(); },
  };
}
