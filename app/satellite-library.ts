import catalog from "./satellite-library-catalog.json";

export type SatelliteLibraryLayer = Readonly<{
  id: string; title: string; group: string; sampling: string; cadence: string;
  description: string; limitation: string; sourceUrl: string; metadataUrl: string;
  colorMapUrl: string | null; legendUrl: string | null; format: "png" | "jpeg";
  matrixSet: string; maxZoom: number; period: "subdaily" | "daily" | "composite" | "monthly" | "annual";
  archive: boolean; attribution: string;
}>;
export type SatelliteDiscoverySource = Readonly<{
  id: string; title: string; description: string; sampling: string; access: string;
  sourceUrl: string; documentationUrl: string; limitation: string; status: string;
}>;
/** Curated provider identifiers, not URLs supplied by a visitor. */
export const SATELLITE_LIBRARY_LAYERS: readonly SatelliteLibraryLayer[] = Object.freeze(catalog.layers.map(layer => Object.freeze(layer as SatelliteLibraryLayer)));
export const SATELLITE_DISCOVERY_SOURCES: readonly SatelliteDiscoverySource[] = Object.freeze(catalog.sources.map(source => Object.freeze(source)));
export const SATELLITE_LIBRARY_CHECKED_DATE = catalog.checkedDate;
export const SATELLITE_LIBRARY_MAX_TIMES = 64;
export const satelliteLibraryLayer = (id: unknown): SatelliteLibraryLayer | undefined => typeof id === "string" ? SATELLITE_LIBRARY_LAYERS.find(layer => layer.id === id) : undefined;

export type SatelliteAvailability = Readonly<{
  layerId: string; checkedAt: string; times: readonly string[]; latestTime: string;
  note: string; evidenceRole: "EXTERNAL_CONTEXT_ONLY";
}>;
export const canonicalSatelliteTime = (value: unknown): string | null => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z)?$/.test(value)) return null;
  const millis = Date.parse(value);
  if (!Number.isFinite(millis)) return null;
  const canonical = new Date(millis).toISOString();
  return canonical.slice(0, value.length === 10 ? 10 : 19) === value.slice(0, 19) ? canonical : null;
};
export const isSatelliteAvailability = (value: unknown, layerId: string): value is SatelliteAvailability => {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<SatelliteAvailability>;
  const checked = canonicalSatelliteTime(v.checkedAt);
  return v.layerId === layerId && Boolean(satelliteLibraryLayer(layerId)) && checked !== null && v.checkedAt === checked
    && Array.isArray(v.times) && v.times.length > 0 && v.times.length <= SATELLITE_LIBRARY_MAX_TIMES
    && v.times.every((time, index) => canonicalSatelliteTime(time) === time && time <= checked && (!index || time > v.times![index - 1]))
    && v.latestTime === v.times.at(-1) && typeof v.note === "string" && v.evidenceRole === "EXTERNAL_CONTEXT_ONLY";
};
export const satelliteAvailabilityPath = (layerId: string, refresh = false) => `/api/satellite-library/availability?layer=${encodeURIComponent(layerId)}${refresh ? "&refresh=1" : ""}`;
export const satelliteTilePath = (layerId: string, time: string): string => {
  if (!satelliteLibraryLayer(layerId) || canonicalSatelliteTime(time) !== time) throw new Error("Choose a catalog layer and its advertised UTC time.");
  return `/api/satellite-library/tile?layer=${encodeURIComponent(layerId)}&time=${encodeURIComponent(time)}&z={z}&x={x}&y={y}`;
};
/** Prefer a completed UTC data day; this is not a claim about Kansas coverage. */
export const satelliteDefaultTime = (layer: SatelliteLibraryLayer, times: readonly string[], now = Date.now()): string | null => {
  if (!times.length) return null;
  const today = new Date(now).toISOString().slice(0, 10);
  return layer.period === "subdaily" ? times.at(-1)! : [...times].reverse().find(time => time.slice(0, 10) < today) ?? times.at(-1)!;
};
const plainDay = (time: string) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" }).format(new Date(`${time.slice(0, 10)}T00:00:00Z`));
export const satelliteTimeLabel = (layer: SatelliteLibraryLayer, time: string) => layer.period === "subdaily"
  ? `${plainDay(time)}, ${time.slice(11, 16)} UTC`
  : `${plainDay(time)} · ${layer.period === "composite" ? "composite date" : layer.period === "annual" ? "annual period" : layer.period === "monthly" ? "monthly period" : "UTC day"}`;
