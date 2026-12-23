export const NOAA_SATELLITE_SOURCE_URL = "https://www.nesdis.noaa.gov/imagery/satellite-maps/earth-real-time";
export const NOAA_SATELLITE_SERVICE_URL = "https://satellitemaps.nesdis.noaa.gov/arcgis/rest/services/ABIGC_Last_24hr/ImageServer";
export const NOAA_SATELLITE_VISIBLE_URL = "https://nowcoast.noaa.gov/geoserver/observations/satellite/ows";
export const NOAA_SATELLITE_VISIBLE_CAPABILITIES_URL = `${NOAA_SATELLITE_VISIBLE_URL}?service=WMS&version=1.3.0&request=GetCapabilities`;
export const NOAA_SATELLITE_VISIBLE_LAYER = "goes_visible_imagery";
export const NOAA_SATELLITE_FRAMES_PATH = "/api/noaa-satellite/frames";
export const NOAA_SATELLITE_MAX_FRAMES = 160;
export const NOAA_SATELLITE_FRESH_AGE_MS = 90 * 60 * 1000;

export const NOAA_SATELLITE_PRODUCTS = Object.freeze({
  geocolor: Object.freeze({ label: "GeoColor", serviceUrl: NOAA_SATELLITE_SERVICE_URL, description: "GOES East visible and infrared cloud context, by day and night." }),
  infrared: Object.freeze({ label: "Infrared", serviceUrl: "https://satellitemaps.nesdis.noaa.gov/arcgis/rest/services/ABI13_Last_24hr/ImageServer", description: "GOES East Band 13: infrared temperature differences, by day and night." }),
  "water-vapor": Object.freeze({ label: "Water vapor", serviceUrl: "https://satellitemaps.nesdis.noaa.gov/arcgis/rest/services/ABI10_Last_24hr/ImageServer", description: "GOES East Band 10: atmospheric moisture patterns, not surface humidity." }),
  "true-color": Object.freeze({ label: "True color", serviceUrl: "https://gis.nnvl.noaa.gov/arcgis/rest/services/TRUE/TRUE_current/ImageServer", description: "NOAA daily visible-light composite from the official map cache. Its image date is unavailable; this is not a live scan." }),
});
export type NoaaSatelliteProduct = keyof typeof NOAA_SATELLITE_PRODUCTS;
export const isNoaaSatelliteProduct = (value: unknown): value is NoaaSatelliteProduct => typeof value === "string" && Object.hasOwn(NOAA_SATELLITE_PRODUCTS, value);
export const noaaSatelliteFramesPath = (product: NoaaSatelliteProduct) => product === "geocolor" ? NOAA_SATELLITE_FRAMES_PATH : `${NOAA_SATELLITE_FRAMES_PATH}?product=${product}`;
export const noaaSatelliteProductLabel = (product: NoaaSatelliteProduct | "visible") => product === "visible" ? "GOES visible fallback" : NOAA_SATELLITE_PRODUCTS[product].label;

export type NoaaSatelliteFrame = Readonly<
  | { kind: Exclude<NoaaSatelliteProduct, "true-color">; objectId: number; observedAt: string; validThrough: string }
  | { kind: "true-color"; observedAt: null; validThrough: null; checkedAt: string }
  | { kind: "visible"; observedAt: string; validThrough: null }
>;
export type NoaaSatelliteManifest = Readonly<{
  kind: `noaa-goes-${NoaaSatelliteProduct | "visible"}-frames`;
  product: NoaaSatelliteProduct | "visible";
  source: string;
  retrievedAt: string;
  frames: readonly NoaaSatelliteFrame[];
  frameCount: number;
  freshness: "current" | "delayed" | "unknown";
  latestAgeSeconds: number | null;
  partial: boolean;
  limitation: string;
  evidenceRole: "EXTERNAL_CONTEXT_ONLY";
}>;

const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const timestamp = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value));

/** Accept only dated catalog frames from the fixed NOAA ImageServer contract. */
export const buildNoaaSatelliteManifest = (payload: unknown, retrievedAt: string, product: NoaaSatelliteProduct = "geocolor"): NoaaSatelliteManifest => {
  if (product === "true-color") return buildNoaaTrueColorManifest(payload, retrievedAt);
  if (!isNoaaSatelliteProduct(product) || !record(payload) || !Array.isArray(payload.features) || !timestamp(retrievedAt)) throw new Error("NOAA satellite catalog response was invalid.");
  const now = Date.parse(retrievedAt);
  const frames: Extract<NoaaSatelliteFrame, { objectId: number }>[] = [];
  let rejected = 0;
  for (const feature of payload.features) {
    const attributes = record(feature) && record(feature.attributes) ? feature.attributes : null;
    const objectId = attributes?.objectid;
    const name = attributes?.name;
    const start = attributes?.start_time;
    const end = attributes?.end_time;
    const names = { geocolor: /^ABIGC\.10-minute\.\d{8}_\d{4}\.color$/, infrared: /^ABI13\.10-minute\.\d{8}_\d{4}$/, "water-vapor": /^ABI10\.10-minute\.\d{8}_\d{4}$/ };

    if (!Number.isSafeInteger(objectId) || (objectId as number) <= 0 || typeof start !== "number" || typeof end !== "number"
      || !Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > 20 * 60 * 1000
      || start < now - 25 * 60 * 60 * 1000 || start > now + 5 * 60 * 1000
      || typeof name !== "string" || !names[product].test(name)) { rejected += 1; continue; }
    frames.push({ kind: product, objectId: objectId as number, observedAt: new Date(start).toISOString(), validThrough: new Date(end).toISOString() });
  }
  frames.sort((left, right) => Date.parse(left.observedAt) - Date.parse(right.observedAt));
  const unique = frames.filter((frame, index) => index === 0 || frame.observedAt !== frames[index - 1].observedAt);
  if (!unique.length) throw new Error("NOAA returned no dated satellite frames in the checked window.");
  if (unique.length > NOAA_SATELLITE_MAX_FRAMES) throw new Error("NOAA satellite frame count exceeded the supported window.");
  const latest = unique.at(-1)!;
  const latestAgeSeconds = Math.max(0, Math.round((now - Date.parse(latest.validThrough!)) / 1000));
  return Object.freeze({
    kind: `noaa-goes-${product}-frames`, product, source: NOAA_SATELLITE_PRODUCTS[product].serviceUrl, retrievedAt,
    frames: Object.freeze(unique.map((frame) => Object.freeze(frame))), frameCount: unique.length,
    freshness: latestAgeSeconds * 1000 <= NOAA_SATELLITE_FRESH_AGE_MS ? "current" : "delayed",
    latestAgeSeconds, partial: rejected > 0 || payload.exceededTransferLimit === true,
    limitation: `${NOAA_SATELLITE_PRODUCTS[product].description} Each image is locked to one catalog raster ID and its provider start/end times in the rolling 24-hour archive. External imagery is informational context, not a fire or smoke finding, forecast, warning, surface measurement, or KFM EvidenceBundle.`,
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
  });
};

/** NOAA's own map uses cached true-color tiles; its raw raster catalog date does not date that cache. */
export const buildNoaaTrueColorManifest = (payload: unknown, retrievedAt: string): NoaaSatelliteManifest => {
  if (!timestamp(retrievedAt) || !record(payload) || payload.name !== "TRUE/TRUE_current" || !record(payload.tileInfo)
    || payload.tileInfo.rows !== 256 || payload.tileInfo.cols !== 256 || !record(payload.tileInfo.spatialReference)
    || ![3857, 102100].includes(Number(payload.tileInfo.spatialReference.latestWkid ?? payload.tileInfo.spatialReference.wkid))) throw new Error("NOAA true-color tile service was unavailable.");
  return Object.freeze({
    kind: "noaa-goes-true-color-frames", product: "true-color", source: NOAA_SATELLITE_PRODUCTS["true-color"].serviceUrl,
    retrievedAt, frames: Object.freeze([Object.freeze({ kind: "true-color", observedAt: null, validThrough: null, checkedAt: retrievedAt })]),
    frameCount: 1, freshness: "unknown", latestAgeSeconds: null, partial: false,
    limitation: "NOAA daily true-color composite from the same cached tile service used by Earth in Real-Time. The cache advertises no observation date or exact scan time. Catalog raster dates do not verify cached-image dates. The checked time records service retrieval only; imagery is not claimed live, dated, or available for historical playback. Informational visual context, not a forecast, warning, surface measurement, fire or smoke finding, or KFM EvidenceBundle.",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
  });
};

/** Use NOAA's separately dated GOES visible WMS only while GeoColor is unavailable. */
export const buildNoaaVisibleManifest = (xml: string, retrievedAt: string): NoaaSatelliteManifest => {
  if (!timestamp(retrievedAt) || !xml.includes("WMS_Capabilities")) throw new Error("NOAA visible capabilities response was invalid.");
  const marker = `<Name>${NOAA_SATELLITE_VISIBLE_LAYER}</Name>`;
  const start = xml.indexOf(marker);
  const end = xml.indexOf("</Layer>", start);
  if (start < 0 || end < 0) throw new Error("NOAA visible imagery was absent from the fixed WMS service.");
  const dimension = xml.slice(start, end).match(/<Dimension\b[^>]*\bname=["']time["'][^>]*>([\s\S]*?)<\/Dimension>/i);
  if (!dimension) throw new Error("NOAA visible imagery had no dated frames.");
  const raw = dimension[1].split(",").map((value) => value.trim()).filter(Boolean);
  if (raw.length > 1000 || raw.some((value) => value.includes("/") || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) || !Number.isFinite(Date.parse(value)))) {
    throw new Error("NOAA visible imagery times did not match the fixed WMS contract.");
  }
  const now = Date.parse(retrievedAt);
  const times = [...new Set(raw.map((value) => new Date(Date.parse(value)).toISOString()))]
    .filter((value) => Date.parse(value) >= now - 25 * 60 * 60 * 1000 && Date.parse(value) <= now + 5 * 60 * 1000)
    .sort()
    .slice(-NOAA_SATELLITE_MAX_FRAMES);
  if (!times.length) throw new Error("NOAA visible imagery had no recent dated frames.");
  const frames = Object.freeze(times.map((observedAt): NoaaSatelliteFrame => Object.freeze({ kind: "visible", observedAt, validThrough: null })));
  const latestAgeSeconds = Math.max(0, Math.round((now - Date.parse(times.at(-1)!)) / 1000));
  return Object.freeze({
    kind: "noaa-goes-visible-frames", product: "visible", source: NOAA_SATELLITE_VISIBLE_CAPABILITIES_URL, retrievedAt,
    frames, frameCount: frames.length,
    freshness: latestAgeSeconds * 1000 <= NOAA_SATELLITE_FRESH_AGE_MS ? "current" : "delayed",
    latestAgeSeconds, partial: false,
    limitation: "NOAA NESDIS GeoColor is unavailable. This fallback is NOAA nowCOAST GOES East/West visible Band 2 imagery, not GeoColor. Visible imagery is daylight-dependent and its exact selected observation time is shown. It is external visual context, not fire or smoke confirmation, a forecast, warning, or KFM EvidenceBundle.",
    evidenceRole: "EXTERNAL_CONTEXT_ONLY",
  });
};

export const isNoaaSatelliteManifest = (value: unknown): value is NoaaSatelliteManifest => {
  if (!record(value)
    || (!isNoaaSatelliteProduct(value.product) && value.product !== "visible")
    || value.kind !== `noaa-goes-${value.product}-frames`
    || value.source !== (value.product === "visible" ? NOAA_SATELLITE_VISIBLE_CAPABILITIES_URL : NOAA_SATELLITE_PRODUCTS[value.product as NoaaSatelliteProduct]?.serviceUrl)
    || !timestamp(value.retrievedAt) || !Array.isArray(value.frames) || value.frames.length < 1 || value.frames.length > NOAA_SATELLITE_MAX_FRAMES
    || value.frameCount !== value.frames.length || !["current", "delayed", "unknown"].includes(String(value.freshness))
    || (value.product === "true-color" ? value.latestAgeSeconds !== null || value.freshness !== "unknown" : typeof value.latestAgeSeconds !== "number" || !Number.isFinite(value.latestAgeSeconds) || value.latestAgeSeconds < 0 || value.freshness === "unknown")
    || typeof value.partial !== "boolean" || typeof value.limitation !== "string" || value.evidenceRole !== "EXTERNAL_CONTEXT_ONLY") return false;
  let previous = -Infinity;
  for (const frame of value.frames) {
    if (!record(frame) || frame.kind !== value.product) return false;
    if (value.product === "true-color") {
      if (value.frames.length !== 1 || frame.observedAt !== null || frame.validThrough !== null || frame.checkedAt !== value.retrievedAt || "objectId" in frame) return false;
      continue;
    }
    if (!timestamp(frame.observedAt)) return false;
    const start = Date.parse(frame.observedAt);
    if (start <= previous) return false;
    if (value.product !== "visible") {
      if (!Number.isSafeInteger(frame.objectId) || (frame.objectId as number) <= 0 || !timestamp(frame.validThrough) || Date.parse(frame.validThrough) <= start
        || Date.parse(frame.validThrough) - start > 20 * 60 * 1000) return false;
    } else if (frame.validThrough !== null || "objectId" in frame) return false;
    previous = start;
  }
  return true;
};

/**
 * ArcGIS raster ID locks one exact catalog image, avoiding ambiguous default mosaics.
 * On screens of 1.5× or more each tile is asked for at 512 pixels: the imagery
 * carries no symbols or labels, so it only gains detail.
 */
export const noaaSatelliteTileUrl = (frame: NoaaSatelliteFrame, pixelRatio = 1): string => {
  const pixels = pixelRatio >= 1.5 ? 512 : 256;
  if (frame.kind === "true-color") {
    if (!timestamp(frame.checkedAt) || frame.observedAt !== null || frame.validThrough !== null) throw new Error("Choose the checked NOAA true-color cache.");
    return `${NOAA_SATELLITE_PRODUCTS["true-color"].serviceUrl}/tile/{z}/{y}/{x}?checked=${encodeURIComponent(frame.checkedAt)}`;
  }
  if (frame.kind === "visible") {
    if (!timestamp(frame.observedAt) || frame.validThrough !== null) throw new Error("Choose a checked NOAA visible frame.");
    return `${NOAA_SATELLITE_VISIBLE_URL}?service=WMS&version=1.3.0&request=GetMap&layers=${NOAA_SATELLITE_VISIBLE_LAYER}&styles=&bbox={bbox-epsg-3857}&width=${pixels}&height=${pixels}&crs=EPSG:3857&format=image/png&transparent=true&time=${encodeURIComponent(frame.observedAt)}`;
  }
  if (!isNoaaSatelliteProduct(frame.kind) || !Number.isSafeInteger(frame.objectId) || frame.objectId <= 0 || !timestamp(frame.observedAt) || !timestamp(frame.validThrough) || Date.parse(frame.validThrough) <= Date.parse(frame.observedAt)) throw new Error("Choose a checked NOAA satellite frame.");
  const mosaicRule = encodeURIComponent(JSON.stringify({ mosaicMethod: "esriMosaicLockRaster", lockRasterIds: [frame.objectId] }));
  return `${NOAA_SATELLITE_PRODUCTS[frame.kind].serviceUrl}/exportImage?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=${pixels}%2C${pixels}&format=png32&transparent=true&mosaicRule=${mosaicRule}&f=image`;
};

/** Cached true color has no advertised image time; checkedAt is retrieval only. */
export const noaaSatelliteObservationLabel = (frame: NoaaSatelliteFrame): string => frame.kind === "true-color"
  ? "Daily composite · image date unavailable"
  : new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short" }).format(new Date(frame.observedAt));
