import { canonicalSatelliteTime, satelliteLibraryLayer } from "../satellite-library";

export type SatelliteCamera = Readonly<{ longitude: number; latitude: number; zoom: number; bearing: number; pitch: number }>;
export type SatelliteViewState = Readonly<{ camera: SatelliteCamera | null; opacity: number }>;
const LATITUDE_LIMIT = 85.051129;
const wrap = (value: number) => ((value + 180) % 360 + 360) % 360 - 180;
const rounded = (value: number, places: number) => Number(value.toFixed(places));
const validOpacity = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100 && value % 5 === 0;

/** Native cameras can use a neighboring world copy. Normalize that copy and
 * insignificant floating-point motion without inventing new map precision. */
export function serializeSatelliteCamera(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const camera = value as Partial<SatelliteCamera>;
  if (![camera.longitude, camera.latitude, camera.zoom, camera.bearing, camera.pitch].every(n => typeof n === "number" && Number.isFinite(n))
    || Math.abs(camera.latitude!) > LATITUDE_LIMIT || camera.zoom! < 2 || camera.zoom! > 17 || camera.pitch! < 0 || camera.pitch! > 60) return null;
  return [rounded(wrap(camera.longitude!), 6), rounded(camera.latitude!, 6), rounded(camera.zoom!, 4), rounded(wrap(camera.bearing!), 2), rounded(camera.pitch!, 2)].join(",");
}

function parseCamera(value: string | null): SatelliteCamera | null {
  if (!value || value.length > 112) return null;
  const parts = value.split(",");
  if (parts.length !== 5 || parts.some(part => !/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(part))) return null;
  const [longitude, latitude, zoom, bearing, pitch] = parts.map(Number);
  if (Math.abs(longitude) > 180 || Math.abs(bearing) > 180) return null;
  const serialized = serializeSatelliteCamera({ longitude, latitude, zoom, bearing, pitch });
  if (!serialized) return null;
  const [lng, lat, z, b, p] = serialized.split(",").map(Number);
  return { longitude: lng, latitude: lat, zoom: z, bearing: b, pitch: p };
}

/** Invalid or duplicate view fields fall back independently. Layer/time remain
 * subject to their own allowlist and provider availability verification. */
export function readSatelliteView(search: string | URLSearchParams): SatelliteViewState {
  const params = new URLSearchParams(search);
  const rawOpacity = params.get("opacity");
  const opacity = rawOpacity !== null && /^(?:0|[1-9]\d{0,2})$/.test(rawOpacity) ? Number(rawOpacity) : null;
  return { camera: params.getAll("view").length === 1 ? parseCamera(params.get("view")) : null,
    opacity: params.getAll("opacity").length === 1 && validOpacity(opacity) ? opacity : 90 };
}

/** Return a copy so updating camera/opacity cannot mutate a pending selection. */
export function setSatelliteViewParams(params: URLSearchParams, state: SatelliteViewState): URLSearchParams {
  const updated = new URLSearchParams(params);
  const camera = serializeSatelliteCamera(state.camera);
  if (camera) updated.set("view", camera); else updated.delete("view");
  if (validOpacity(state.opacity) && state.opacity !== 90) updated.set("opacity", String(state.opacity)); else updated.delete("opacity");
  return updated;
}

/** Build a share URL from the verified selection, not by copying arbitrary
 * query strings, fragments or credentials from the address bar. */
export function satelliteShareUrl(pageUrl: string, layerId: string, time: string, state: SatelliteViewState): string {
  const page = new URL(pageUrl);
  if (!["https:", "http:"].includes(page.protocol) || page.username || page.password
    || !satelliteLibraryLayer(layerId) || canonicalSatelliteTime(time) !== time) throw new Error("Choose a verified satellite layer and date before copying a view.");
  const url = new URL("/satellites", page.origin);
  const params = new URLSearchParams({ layer: layerId, time });
  url.search = setSatelliteViewParams(params, state).toString();
  return url.toString();
}
