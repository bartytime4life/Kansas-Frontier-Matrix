import { readBoundedBytes, readBoundedText } from "./bounded-json";
import { canonicalSatelliteTime, SATELLITE_LIBRARY_MAX_TIMES, satelliteLibraryLayer, type SatelliteAvailability, type SatelliteLibraryLayer } from "./satellite-library";

export const SATELLITE_CAPABILITIES_URL = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/WMTSCapabilities.xml";
const MAX_XML_BYTES = 8 * 1024 * 1024;
const MAX_TILE_BYTES = 2 * 1024 * 1024;
const CACHE_MS = 10 * 60_000;
const REFRESH_INTERVAL_MS = 60_000;
export class SatelliteLibraryError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

/** Only positive fixed durations or calendar-month/year steps advertised by WMTS. */
function duration(value: string): { months: number; millis: number } {
  const match = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value);
  if (!match) throw new SatelliteLibraryError("Unsupported satellite catalog interval.");
  const [, y, m, d, h, min, s] = match.map(Number);
  const months = (y || 0) * 12 + (m || 0);
  const millis = ((d || 0) * 86_400 + (h || 0) * 3_600 + (min || 0) * 60 + (s || 0)) * 1_000;
  if ((!months && !millis) || months && millis || months > 120 || millis > 366 * 86_400_000) throw new SatelliteLibraryError("Unsupported satellite catalog interval.");
  return { months, millis };
}

function rangeTimes(value: string, now: number): string[] {
  const parts = value.split("/");
  const start = canonicalSatelliteTime(parts[0]);
  const end = canonicalSatelliteTime(parts[1] ?? parts[0]);
  if (!start || !end || parts.length !== 1 && parts.length !== 3 || end < start) throw new SatelliteLibraryError("Invalid satellite catalog time.");
  if (parts.length === 1) return Date.parse(start) <= now ? [start] : [];
  const { months, millis } = duration(parts[2]);
  const first = new Date(start), last = new Date(Math.min(Date.parse(end), now));
  if (last < first) return [];
  const count = months ? Math.floor(((last.getUTCFullYear() - first.getUTCFullYear()) * 12 + last.getUTCMonth() - first.getUTCMonth()) / months)
    : Math.floor((last.getTime() - first.getTime()) / millis);
  const times: string[] = [];
  for (let i = Math.max(0, count - SATELLITE_LIBRARY_MAX_TIMES); i <= count; i++) {
    let time: Date;
    if (months) {
      time = new Date(first);
      time.setUTCMonth(first.getUTCMonth() + months * i);
      // Calendar rollovers must not invent an observation on a different day.
      if (time.getUTCDate() !== first.getUTCDate()) continue;
    } else time = new Date(first.getTime() + millis * i);
    if (time <= last) times.push(time.toISOString());
  }
  return times;
}

/** Catalog times establish availability, never statewide swath or valid-pixel coverage. */
export function parseSatelliteAvailability(xml: string, layer: SatelliteLibraryLayer, checkedAt: string): SatelliteAvailability {
  const checked = canonicalSatelliteTime(checkedAt);
  if (!checked || xml.length > MAX_XML_BYTES || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw new SatelliteLibraryError("Invalid satellite capabilities.");
  const marker = `<ows:Identifier>${layer.id}</ows:Identifier>`;
  const at = xml.indexOf(marker), start = xml.lastIndexOf("<Layer", at), end = xml.indexOf("</Layer>", at);
  if (at < 0 || start < 0 || end < at) throw new SatelliteLibraryError("This satellite layer is absent from the provider catalog.");
  const block = xml.slice(start, end);
  if (!block.includes(`<TileMatrixSet>${layer.matrixSet}</TileMatrixSet>`) || !block.includes(`<Format>image/${layer.format}</Format>`)) throw new SatelliteLibraryError("Satellite projection or image format changed.");
  const dimension = [...block.matchAll(/<Dimension\b[^>]*>([\s\S]*?)<\/Dimension>/g)]
    .find(match => /<ows:Identifier>time<\/ows:Identifier>/i.test(match[1]))?.[1];
  if (!dimension) throw new SatelliteLibraryError("No dated satellite observations were advertised.");
  const values = [...dimension.matchAll(/<Value>([^<]+)<\/Value>/g)].map(match => match[1].trim());
  if (!values.length || values.length > 256) throw new SatelliteLibraryError("Unsupported satellite time catalog.");
  const defaultTime = canonicalSatelliteTime(dimension.match(/<Default>([^<]+)<\/Default>/)?.[1]);
  const cutoff = Math.min(Date.parse(checked), defaultTime ? Date.parse(defaultTime) : Infinity);
  let rejected = 0;
  const valid: string[] = [];
  for (const value of values) {
    try { valid.push(...rangeTimes(value, cutoff)); }
    catch { rejected++; }
  }
  const times = [...new Set(valid)].sort().slice(-SATELLITE_LIBRARY_MAX_TIMES);
  if (!times.length) throw new SatelliteLibraryError("No dated satellite observations are available before the checked time.");
  return { layerId: layer.id, checkedAt: checked, times, latestTime: times.at(-1)!,
    note: `Provider catalog times; Kansas coverage may be cloudy, incomplete or unavailable. A data day or composite date is not a single acquisition instant.${rejected ? ` Partial catalog: ${rejected} invalid time range(s) excluded.` : ""}`, evidenceRole: "EXTERNAL_CONTEXT_ONLY" };
}

type CapabilitiesSnapshot = { xml: string; checkedAt: string; expires: number };
let capabilities: CapabilitiesSnapshot | null = null;
let pending: Promise<CapabilitiesSnapshot> | null = null;
let lastRefreshAttempt = -Infinity;
const parsed = new Map<string, SatelliteAvailability>();

async function nasaFetch(url: string, accept: string): Promise<{ response: Response; signal: AbortSignal }> {
  const signal = AbortSignal.timeout(15_000);
  const response = await fetch(url, { cache: "no-store", redirect: "manual", signal, headers: { Accept: accept } });
  if (!response.ok || response.redirected || response.status >= 300) {
    void response.body?.cancel().catch(() => undefined);
    throw new SatelliteLibraryError("NASA satellite imagery is unavailable.");
  }
  return { response, signal };
}

export async function satelliteAvailability(layer: SatelliteLibraryLayer, refresh = false): Promise<SatelliteAvailability> {
  const now = Date.now();
  // A manual check can renew the shared catalog without creating one NASA
  // request per layer, tab or click. The returned checkedAt always belongs to
  // the actual catalog fetch, including when a recent snapshot is reused.
  const renew = refresh && capabilities && now - Date.parse(capabilities.checkedAt) >= REFRESH_INTERVAL_MS
    && now - lastRefreshAttempt >= REFRESH_INTERVAL_MS;
  if (!capabilities || capabilities.expires <= now || renew || refresh && pending) {
    if (!pending) pending = (async () => {
      if (refresh) lastRefreshAttempt = now;
      const { response, signal } = await nasaFetch(SATELLITE_CAPABILITIES_URL, "application/xml,text/xml;q=0.9");
      if (!/xml/i.test(response.headers.get("content-type") ?? "")) { void response.body?.cancel().catch(() => undefined); throw new SatelliteLibraryError("NASA did not return a satellite catalog."); }
      const xml = await readBoundedText(response, MAX_XML_BYTES, signal);
      if (!xml.includes("<Capabilities") || !xml.includes("</Capabilities>") || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw new SatelliteLibraryError("NASA did not return complete satellite capabilities.");
      const snapshot = { xml, checkedAt: new Date().toISOString(), expires: Date.now() + CACHE_MS };
      capabilities = snapshot; parsed.clear(); return snapshot;
    })().finally(() => { pending = null; });
    await pending;
  }
  const hit = parsed.get(layer.id);
  if (hit) return hit;
  const snapshot = capabilities!;
  const result = parseSatelliteAvailability(snapshot.xml, layer, snapshot.checkedAt);
  parsed.set(layer.id, result);
  return result;
}

export function satelliteAvailabilityRequest(url: string) {
  const layer = satelliteLayerRequest(url, ["layer", "refresh"]);
  const refresh = new URL(url).searchParams.get("refresh");
  if (refresh !== null && refresh !== "1") throw new SatelliteLibraryError("Invalid satellite refresh request.", 400);
  return { layer, refresh: refresh === "1" };
}

export function satelliteLayerRequest(url: string, allowed: readonly string[]): SatelliteLibraryLayer {
  const params = new URL(url).searchParams;
  if ([...params.keys()].some(key => !allowed.includes(key) || params.getAll(key).length !== 1)) throw new SatelliteLibraryError("Invalid satellite request.", 400);
  const layer = satelliteLibraryLayer(params.get("layer"));
  if (!layer) throw new SatelliteLibraryError("Choose a satellite layer from the library.", 400);
  return layer;
}

export function satelliteTileRequest(url: string) {
  const layer = satelliteLayerRequest(url, ["layer", "time", "z", "x", "y"]);
  const params = new URL(url).searchParams;
  const time = params.get("time");
  const rawCoords = ["z", "x", "y"].map(key => params.get(key) ?? "");
  if (!time || canonicalSatelliteTime(time) !== time || rawCoords.some(value => !/^\d{1,8}$/.test(value))) throw new SatelliteLibraryError("Choose an advertised satellite time and valid tile.", 400);
  const [z, x, y] = rawCoords.map(Number);
  if (z > layer.maxZoom || x >= 2 ** z || y >= 2 ** z) throw new SatelliteLibraryError("Satellite tile is outside its supported grid.", 400);
  return { layer, time, z, x, y };
}

export function satelliteProviderTileUrl(layer: SatelliteLibraryLayer, time: string, z: number, x: number, y: number): string {
  const providerTime = layer.period === "subdaily" ? time.replace(".000Z", "Z") : time.slice(0, 10);
  return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer.id}/default/${providerTime}/${layer.matrixSet}/${z}/${y}/${x}.${layer.format}`;
}

export function validateSatelliteTile(bytes: Uint8Array, layer: SatelliteLibraryLayer): void {
  if (layer.format === "png") {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 33 || ![137,80,78,71,13,10,26,10].every((v,i) => bytes[i] === v)
      || view.getUint32(8) !== 13 || String.fromCharCode(...bytes.slice(12,16)) !== "IHDR" || view.getUint32(16) !== 256 || view.getUint32(20) !== 256) throw new SatelliteLibraryError("NASA satellite tile was not a supported image.");
  } else {
    if (bytes.length < 128 || bytes[0] !== 255 || bytes[1] !== 216 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) throw new SatelliteLibraryError("NASA satellite tile was not a supported image.");
  }
}

export async function satelliteTile(request: ReturnType<typeof satelliteTileRequest>) {
  const { layer, time, z, x, y } = request;
  const available = await satelliteAvailability(layer);
  if (!available.times.includes(time)) throw new SatelliteLibraryError("This time is not in the checked satellite catalog. Refresh the dates.", 400);
  const { response, signal } = await nasaFetch(satelliteProviderTileUrl(layer, time, z, x, y), `image/${layer.format}`);
  const actualTime = canonicalSatelliteTime(response.headers.get("Layer-Time-Actual"));
  const actualLayer = response.headers.get("Layer-Identifier-Actual");
  if (actualTime !== time || !actualLayer || !(actualLayer === layer.id || actualLayer.startsWith(`${layer.id}_`))) {
    void response.body?.cancel().catch(() => undefined);
    throw new SatelliteLibraryError("Exact dated coverage is unavailable for this tile; no other observation was substituted.", 404);
  }
  if (!new RegExp(`^image/${layer.format}(?:;|$)`, "i").test(response.headers.get("content-type") ?? "")) {
    void response.body?.cancel().catch(() => undefined);
    throw new SatelliteLibraryError("NASA satellite tile was not an image.");
  }
  const bytes = await readBoundedBytes(response, MAX_TILE_BYTES, signal);
  validateSatelliteTile(bytes, layer);
  return { bytes, actualTime, actualLayer };
}

export function satelliteError(error: unknown) {
  return { status: error instanceof SatelliteLibraryError ? error.status : 502,
    message: error instanceof SatelliteLibraryError ? error.message : "Satellite source unavailable. Retry or select another advertised time; missing coverage is unknown." };
}
