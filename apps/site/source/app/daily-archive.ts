import type { FeatureCollection } from "geojson";

export const DAILY_FEEDS = [
  { id: "census-counties", title: "County reference", scope: "2020 Census edition; capture date is not its observation date" },
  { id: "usgs-streamflow", title: "River observations", scope: "Latest returned discharge per gauge in the rolling 24-hour window" },
  { id: "usgs-earthquakes", title: "Earthquakes", scope: "Provider events in the rolling window described in the payload" },
  { id: "nws-alerts", title: "Weather alerts", scope: "Alerts active at capture time; alerts between captures may be missed" },
  { id: "noaa-hms-smoke", title: "Smoke analysis", scope: "Satellite-analyzed polygons overlapping the rolling 24-hour window" },
  { id: "nasa-gibs-fire-points", title: "Satellite fire detections", scope: "Provider-dated satellite detections; publication may lag capture day" },
  { id: "nifc-fire-reports", title: "Fire incident reports", scope: "Bounded Kansas working reports discovered in the last 30 days" },
  { id: "raspberry-shake-stations", title: "Seismic station metadata", scope: "Station/channel metadata, not waveform measurements" },
  { id: "fema-disaster-declarations", title: "Disaster declarations", scope: "Bounded recent declaration records on 2020 county reference geometry" },
] as const;
export type DailyFeed = typeof DAILY_FEEDS[number]["id"];
export const ARCHIVE_MAX_PAYLOAD = 16 * 1024 * 1024;
export const ARCHIVE_DEFAULT_BUDGET = 2_000_000_000;
export const ARCHIVE_ATTEMPTS = 4;
export const archiveDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
export const archiveFeed = (value: string): value is DailyFeed => DAILY_FEEDS.some(feed => feed.id === value);
export type ArchivePayload = { feed: DailyFeed; state: "ready" | "empty" | "partial"; retrievedAt: string; upstreamUpdatedAt: string | null; sourceDay?: string; featureCount: number; data: FeatureCollection; source: string; limitation: string; truncated: boolean };
export type ArchiveEntry = { id: string; day: string; feed: DailyFeed; attempt: number; status: "running" | "ready" | "empty" | "partial" | "failed"; started_at: string; finished_at: string | null; bytes: number; sha256: string | null; object_key: string | null; feature_count: number | null; source_time: string | null; source_day: string | null; message: string; review: "pending" | "reviewed" | "held"; review_note: string | null };
export type ArchiveStoredCapture = { entry: ArchiveEntry; payload: ArchivePayload; reviews: { state: ArchiveEntry["review"]; note: string; reviewed_at: string }[] };
export type ArchiveCatalog = { day: string; days: { day: string; captures: number }[]; entries: ArchiveEntry[]; storage: { used: number; budget: number; paused: boolean }; feeds: typeof DAILY_FEEDS; earliestDay: string | null; latestDay: string | null };

/** A capture is curated for display, never promoted into governed evidence. */
export function validateArchivePayload(value: unknown, feed: DailyFeed): ArchivePayload {
  const p = value as ArchivePayload;
  if (!p || p.feed !== feed || !["ready", "empty", "partial"].includes(p.state) ||
      !Number.isFinite(Date.parse(p.retrievedAt)) || (p.upstreamUpdatedAt !== null && !Number.isFinite(Date.parse(p.upstreamUpdatedAt))) ||
      typeof p.source !== "string" || !p.source || typeof p.limitation !== "string" || typeof p.truncated !== "boolean" ||
      p.data?.type !== "FeatureCollection" || !Array.isArray(p.data.features) || p.data.features.length > 10000 ||
      p.featureCount !== p.data.features.length || (p.state === "empty" && p.featureCount !== 0) || (p.state === "ready" && !p.featureCount) ||
      (p.sourceDay !== undefined && !archiveDay(p.sourceDay))) throw new Error("INVALID_CAPTURE_PAYLOAD");
  let positions = 0;
  const coordinates = (value: unknown, depth: number): void => {
    if (!Array.isArray(value) || value.length === 0 || depth > 5) throw new Error("INVALID_GEOMETRY");
    if (typeof value[0] === "number") {
      if (value.length < 2 || value.length > 3 || !value.every(v => typeof v === "number" && Number.isFinite(v)) || Math.abs(value[0]) > 180 || Math.abs(value[1]) > 90 || ++positions > 600000) throw new Error("INVALID_GEOMETRY");
    } else value.forEach(item => coordinates(item, depth + 1));
  };
  for (const feature of p.data.features) {
    if (feature?.type !== "Feature" || !feature.geometry || !["Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon"].includes(feature.geometry.type) || !feature.properties || typeof feature.properties !== "object" || Array.isArray(feature.properties)) throw new Error("INVALID_FEATURE");
    coordinates((feature.geometry as { coordinates: unknown }).coordinates, 0);
  }
  return p;
}

const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const timestamp = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value));
const nullableTimestamp = (value: unknown) => value === null || timestamp(value);
const nullableText = (value: unknown) => value === null || typeof value === "string";
const exactDay = (value: unknown) => typeof value === "string" && archiveDay(value);
const count = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;
function validEntry(value: unknown): value is ArchiveEntry {
  if (!record(value)) return false;
  const e = value as ArchiveEntry;
  return typeof e.id === "string" && e.id.length > 0 && exactDay(e.day) && archiveFeed(e.feed) &&
    count(e.attempt) && e.attempt > 0 && ["running", "ready", "empty", "partial", "failed"].includes(e.status) &&
    timestamp(e.started_at) && nullableTimestamp(e.finished_at) && count(e.bytes) &&
    nullableText(e.sha256) && nullableText(e.object_key) && (e.feature_count === null || count(e.feature_count)) &&
    nullableTimestamp(e.source_time) && (e.source_day === null || exactDay(e.source_day)) && typeof e.message === "string" &&
    ["pending", "reviewed", "held"].includes(e.review) && nullableText(e.review_note) &&
    (!["ready", "empty", "partial"].includes(e.status) || Boolean(e.sha256 && e.object_key && timestamp(e.finished_at) && count(e.feature_count)));
}

/** Validate every value consumed by the archive UI before accepting a catalog. */
export function validateArchiveCatalog(value: unknown, day: string): ArchiveCatalog {
  const c = value as ArchiveCatalog;
  if (!record(value) || c.day !== day || !exactDay(c.day) ||
      !Array.isArray(c.entries) || !c.entries.every(e => validEntry(e) && e.day === day) || new Set(c.entries.map(e => e.id)).size !== c.entries.length ||
      !Array.isArray(c.days) || !c.days.every(d => record(d) && exactDay(d.day) && count(d.captures)) || new Set(c.days.map(d => d.day)).size !== c.days.length ||
      !record(c.storage) || !count(c.storage.used) || !count(c.storage.budget) || typeof c.storage.paused !== "boolean" ||
      !Array.isArray(c.feeds) || c.feeds.length !== DAILY_FEEDS.length || !DAILY_FEEDS.every(feed => c.feeds.some(f => record(f) && f.id === feed.id && typeof f.title === "string" && typeof f.scope === "string")) ||
      !(c.earliestDay === null && c.latestDay === null || exactDay(c.earliestDay) && exactDay(c.latestDay) && c.earliestDay! <= c.latestDay!)) throw new Error("INVALID_ARCHIVE_CATALOG");
  return c;
}

/** The catalog and stored reply must identify the same immutable capture bytes. */
export function sameArchiveCapture(a: ArchiveEntry, b: ArchiveEntry): boolean {
  const fields = ["id", "day", "feed", "attempt", "started_at", "finished_at", "bytes", "sha256", "object_key", "feature_count", "source_time", "source_day", "status"] as const;
  return fields.every(field => a[field] === b[field]);
}

export function validateStoredArchiveCapture(value: unknown, expected: ArchiveEntry): ArchiveStoredCapture {
  const s = value as ArchiveStoredCapture;
  if (!record(value) || !validEntry(s.entry) || !sameArchiveCapture(s.entry, expected) ||
      !["ready", "empty", "partial"].includes(s.entry.status) || s.entry.review === "held" ||
      !Array.isArray(s.reviews) || !s.reviews.every(r => record(r) && ["pending", "reviewed", "held"].includes(r.state) && typeof r.note === "string" && timestamp(r.reviewed_at))) throw new Error("INVALID_STORED_ARCHIVE_CAPTURE");
  const payload = validateArchivePayload(s.payload, expected.feed);
  if (!timestamp(payload.retrievedAt) || !nullableTimestamp(payload.upstreamUpdatedAt) ||
      payload.featureCount !== s.entry.feature_count || payload.upstreamUpdatedAt !== s.entry.source_time || (payload.sourceDay ?? null) !== s.entry.source_day ||
      (payload.truncated ? "partial" : payload.state) !== s.entry.status) throw new Error("INVALID_STORED_ARCHIVE_CAPTURE");
  return s;
}
