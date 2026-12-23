/** Display calculations only. Coordinates are longitude, latitude in degrees. */
type Position = readonly [number, number];
const rad = Math.PI / 180;
const earthKm = 6371.0088;
function position(p: Position) {
  return Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
}

export function displacement(a: Position, b: Position) {
  if (!position(a) || !position(b)) return null;
  const lat = a[1] * rad, end = b[1] * rad, d = (b[0] - a[0]) * rad;
  const h = Math.sin((end - lat) / 2) ** 2 + Math.cos(lat) * Math.cos(end) * Math.sin(d / 2) ** 2;
  const km = 2 * earthKm * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
  const heading = Math.atan2(Math.sin(d) * Math.cos(end),
    Math.cos(lat) * Math.sin(end) - Math.sin(lat) * Math.cos(end) * Math.cos(d)) / rad;
  return { km, bearing: km < 0.001 || h >= 1 - 1e-14 ? null : (heading + 360) % 360 };
}

/** Match the straight Mercator segment in tornadoCollection. Never infer a time or a speed. */
export function trackPoint(a: Position, b: Position | null, fraction: number): [number, number] | null {
  if (!b || !Number.isFinite(fraction) || fraction < 0 || fraction > 1 ||
      Math.max(Math.abs(a[1]), Math.abs(b[1])) > 85 || Math.abs(a[0] - b[0]) >= 180 ||
      displacement(a, b)?.bearing == null) return null;
  const y = (latitude: number) => Math.asinh(Math.tan(latitude * rad));
  return [a[0] + (b[0] - a[0]) * fraction, Math.atan(Math.sinh(y(a[1]) + (y(b[1]) - y(a[1])) * fraction)) / rad];
}

type EventPoint = { id: string; time: string; longitude: number; latitude: number; magnitude: number; depthKilometers: number | null };
/** Search the loaded catalog only. A time–distance window does not establish a sequence or a cause. */
export function nearbyEvents(selected: EventPoint, events: readonly EventPoint[]) {
  const start = Date.parse(selected.time);
  if (!Number.isFinite(start) || !position([selected.longitude, selected.latitude])) return null;
  const neighbors = [];
  for (const event of events) {
    const hours = (Date.parse(event.time) - start) / 3600000;
    if (event.id === selected.id || !Number.isFinite(hours) || Math.abs(hours) > 168) continue;
    const vector = displacement([selected.longitude, selected.latitude], [event.longitude, event.latitude]);
    if (!vector || vector.km > 50) continue;
    neighbors.push({ event, hours, ...vector });
  }
  return neighbors.sort((a,b) => a.km - b.km || Math.abs(a.hours) - Math.abs(b.hours) || a.event.id.localeCompare(b.event.id));
}

/** Censored values such as <1 and >9 must never become exact heights. */
export function rotationColumn(base: unknown, depth: unknown) {
  const exact = (v: unknown) => typeof v === "string" && /^\d{1,2}$/.test(v) ? Number(v) : NaN;
  const z = exact(base), thickness = exact(depth);
  if (!Number.isFinite(z + thickness) || thickness <= 0) return null;
  return { bottom: z * 0.3048, top: (z + thickness) * 0.3048 };
}

/** Ten-minute distance equivalent for visual scale, never a forecast. */
export function motionArrow(bearing: unknown, mph: unknown) {
  if (typeof bearing !== "number" || typeof mph !== "number" || !Number.isFinite(bearing) || !Number.isFinite(mph)
      || bearing < 0 || bearing > 360 || mph <= 0) return null;
  const km = mph * 1.609344 / 6;
  return { east: Math.sin(bearing * rad) * km, north: Math.cos(bearing * rad) * km };
}

/** Orthographic camera around a local origin. Positive z points upward. */
export function projectScene(east: number, north: number, height: number, yaw: number, elevation: number, gain: number) {
  const a = yaw * rad, b = elevation * rad;
  const side = east * Math.cos(a) - north * Math.sin(a);
  const away = north * Math.cos(a) + east * Math.sin(a);
  return { x: side, y: -away * Math.sin(b) - height * gain * Math.cos(b),
    depth: away * Math.cos(b) - height * gain * Math.sin(b) };
}
