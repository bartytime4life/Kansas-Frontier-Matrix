import type { Feature, FeatureCollection, Point } from "geojson";
import type { OfficialContextPayload, OfficialContextSource } from "./live-context";
import type { ExpressionSpecification } from "./maplibre-seam";

/** Kansas turbines from the U.S. Wind Turbine Database (USGS, Berkeley Lab, American Clean Power).
 * Site-only external context: these reads do not acquire or release a KFM dataset. */
export const WIND_TURBINE_ID = "uswtdb-wind-turbines" as const;
export const WIND_TURBINE_LIMIT = 10_000;
/** Colour is the recorded start year, dark to light. */
export const TURBINE_ERA_STOPS = Object.freeze([
  { from: 1900, label: "2005 or earlier", color: "#3f6fb5" }, { from: 2006, label: "2006–2010", color: "#2b9aa6" },
  { from: 2011, label: "2011–2015", color: "#5fc08a" }, { from: 2016, label: "2016–2020", color: "#b9da6c" },
  { from: 2021, label: "2021 or later", color: "#f8f2a6" },
] as const);
/** Turbines with no recorded start year are hollow rings, so they never read as one of the eras. */
export const TURBINE_UNDATED_COLOR = "#d7dde0";
export const TURBINE_LAYERS = Object.freeze({ dated: "external-uswtdb-wind-turbines-dated", undated: "external-uswtdb-wind-turbines-undated" });

export const WIND_TURBINE_SOURCE: OfficialContextSource = Object.freeze({
  id: WIND_TURBINE_ID, title: "Wind turbines · U.S. Wind Turbine Database", shortTitle: "Wind turbines · by start year",
  organization: "USGS · Berkeley Lab · American Clean Power", domain: "Energy & infrastructure", kind: "OPERATIONAL_GEOJSON",
  sourceId: "external-uswtdb-wind-turbines", layerIds: Object.freeze([TURBINE_LAYERS.undated, TURBINE_LAYERS.dated]),
  interactiveLayerIds: Object.freeze([TURBINE_LAYERS.undated, TURBINE_LAYERS.dated]),
  apiPath: `/api/live-context?feed=${WIND_TURBINE_ID}`,
  endpointLabel: "energy.usgs.gov · uswtdb v1 · Kansas turbines",
  sourceUrl: "https://energy.usgs.gov/uswtdb/", serviceUrl: "https://energy.usgs.gov/uswtdb/api-doc/",
  cadence: "The database is updated about four times a year; the site keeps one copy for about a day",
  freshness: "Provider-current turbine list; start years are recorded per turbine and new projects can lag",
  defaultVisibility: false, defaultOpacity: 0.9, color: "#5fc08a",
  attribution: 'USGS, Berkeley Lab & American Clean Power · <a href="https://energy.usgs.gov/uswtdb/">U.S. Wind Turbine Database</a>',
  evidenceRole: "EXTERNAL_CONTEXT_ONLY",
  legend: "Each dot is one turbine at its recorded point. Colour is the year it began providing power; a hollow ring has no recorded year.",
  boundary: "The list covers utility-scale turbines; small home and farm turbines are left out. The database removes turbines it finds were taken down, so earlier years can be missing some, and a few that are gone may still be listed. This is not a full history. Points are not property lines, access permission, live output or aviation obstruction data. External context only.",
  fallback: "If the database cannot be read the layer stays empty. No turbine locations or absence are inferred.",
});

const FIELDS = "case_id,t_county,p_name,p_year,p_tnum,p_cap,t_manu,t_model,t_cap,t_hh,t_rd,t_ttlh,t_retrofit,t_retro_yr,t_conf_atr,t_conf_loc,t_img_date,t_img_src,xlong,ylat";
/** One fixed Kansas query. One row past the limit shows whether the list was cut short. */
export function windTurbineUrl(): string {
  const url = new URL("https://energy.usgs.gov/api/uswtdb/v1/turbines");
  url.search = new URLSearchParams({ t_state: "eq.KS", select: FIELDS, order: "case_id.asc", limit: String(WIND_TURBINE_LIMIT + 1) }).toString();
  return url.href;
}

// The API sends null for a missing value; the downloadable files use "missing" or -9999, so those are refused too.
const text = (value: unknown, limit = 100): string | null => {
  const clean = typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim() : "";
  return clean && !/^(missing|unknown|-9999|n\/a)$/i.test(clean) ? clean.slice(0, limit) : null;
};
const amount = (value: unknown, min: number, max: number): number | null => {
  const parsed = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : null;
};
const year = (value: unknown, latest: number): number | null => { const parsed = amount(value, 1900, latest); return parsed !== null && Number.isInteger(parsed) ? parsed : null; };
const CONFIDENCE: Readonly<Record<number, string>> = Object.freeze({ 1: "Low", 2: "Partial", 3: "High" });
const LOCATION_CONFIDENCE: Readonly<Record<number, string>> = Object.freeze({ 1: "Turbine not visible in imagery", 2: "Pad or parts visible in imagery", 3: "Turbine visible in imagery" });
// A project the database could not name is recorded as "unknown Harvey County".
const projectName = (value: unknown): string | null => { const name = text(value); return name?.replace(/^unknown (?=\S)/i, "Unnamed project, ") ?? null; };
/** NAIP images carry a placeholder month and day, so only their year is kept. */
const imageDate = (value: unknown, source: unknown): string | null => { const date = text(value, 20); return date && source === "NAIP" ? /\d{4}/.exec(date)?.[0] ?? null : date; };
const meters = (value: number | null) => value === null ? null : `${Math.round(value).toLocaleString("en-US")} m (${Math.round(value * 3.28084).toLocaleString("en-US")} ft)`;
const inKansas = (longitude: number, latitude: number) => longitude >= -102.06 && longitude <= -94.58 && latitude >= 36.99 && latitude <= 40.01;

export function parseWindTurbines(raw: unknown, now = new Date()): OfficialContextPayload {
  if (!Array.isArray(raw)) throw new Error("The wind turbine database returned an unexpected answer.");
  const truncated = raw.length > WIND_TURBINE_LIMIT, retrievedAt = now.toISOString(), latest = now.getUTCFullYear();
  const features: Feature<Point>[] = [], seen = new Set<number>(); let skipped = 0, undated = 0;
  for (const item of raw.slice(0, WIND_TURBINE_LIMIT)) {
    const row = item && typeof item === "object" ? item as Record<string, unknown> : {};
    const id = amount(row.case_id, 1, Number.MAX_SAFE_INTEGER), longitude = amount(row.xlong, -180, 180), latitude = amount(row.ylat, -90, 90);
    if (id === null || !Number.isInteger(id) || seen.has(id) || longitude === null || latitude === null || !inKansas(longitude, latitude)) { skipped++; continue; }
    seen.add(id);
    const startYear = year(row.p_year, latest), project = projectName(row.p_name), retrofitYear = year(row.t_retro_yr, latest);
    const capacity = amount(row.t_cap, 1, 50_000), projectMw = amount(row.p_cap, 0.001, 20_000), projectTurbines = amount(row.p_tnum, 1, 10_000);
    if (startYear === null) undated++;
    features.push({ type: "Feature", id: `uswtdb-${id}`, geometry: { type: "Point", coordinates: [longitude, latitude] }, properties: {
      featureId: `uswtdb-${id}`, name: project ?? "Wind turbine", project,
      // Left out, never guessed, when the database has no year.
      ...(startYear === null ? {} : { startYear }), started: startYear === null ? "Not recorded" : String(startYear),
      county: text(row.t_county, 60), maker: text(row.t_manu), model: text(row.t_model),
      capacity: capacity === null ? null : `${(capacity / 1000).toLocaleString("en-US", { maximumFractionDigits: 2 })} MW`,
      totalHeight: meters(amount(row.t_ttlh, 1, 400)), hubHeight: meters(amount(row.t_hh, 1, 300)), rotorDiameter: meters(amount(row.t_rd, 1, 400)),
      projectSize: [projectTurbines === null ? null : `${projectTurbines.toLocaleString("en-US")} turbine${projectTurbines === 1 ? "" : "s"}`,
        projectMw === null ? null : `${projectMw.toLocaleString("en-US", { maximumFractionDigits: 1 })} MW`].filter(Boolean).join(" · ") || null,
      retrofit: Number(row.t_retrofit) === 1 ? retrofitYear === null ? "Yes, year not recorded" : `Yes, ${retrofitYear}` : null,
      locationConfidence: LOCATION_CONFIDENCE[Number(row.t_conf_loc)] ?? null, attributeConfidence: CONFIDENCE[Number(row.t_conf_atr)] ?? null,
      imageDate: imageDate(row.t_img_date, row.t_img_src), caseId: String(id), retrievedAt, evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    } });
  }
  const partial = skipped > 0 || truncated;
  return { feed: WIND_TURBINE_ID, state: partial ? "partial" : features.length ? "ready" : "empty", retrievedAt, upstreamUpdatedAt: null, featureCount: features.length,
    data: { type: "FeatureCollection", features }, source: "U.S. Wind Turbine Database · USGS, Lawrence Berkeley National Laboratory and American Clean Power Association", truncated,
    limitation: `${features.length.toLocaleString("en-US")} Kansas turbines; ${undated.toLocaleString("en-US")} without a recorded start year.${skipped ? ` ${skipped.toLocaleString("en-US")} record${skipped === 1 ? "" : "s"} without a usable Kansas location or identifier left out.` : ""}${truncated ? " The list was cut short, so turbines are missing." : ""} ${WIND_TURBINE_SOURCE.boundary}` };
}

export type TurbineYears = Readonly<{ total: number; undated: number; first: number; last: number; perYear: readonly number[] }>;
/** Turbines started in each year from the first recorded one to the last; a year with none keeps its zero. */
export function turbineYears(data: FeatureCollection | null | undefined): TurbineYears | null {
  if (!data?.features.length) return null;
  const counts = new Map<number, number>(); let undated = 0;
  for (const { properties } of data.features) {
    const started = properties?.startYear;
    if (typeof started === "number") counts.set(started, (counts.get(started) ?? 0) + 1); else undated++;
  }
  if (!counts.size) return null;
  const first = Math.min(...counts.keys()), last = Math.max(...counts.keys());
  return { total: data.features.length, undated, first, last, perYear: Array.from({ length: last - first + 1 }, (_, index) => counts.get(first + index) ?? 0) };
}
/** `null` is every turbine, dated or not. A year holds the turbines recorded as started by its end. */
export function turbineYearReading(years: TurbineYears, selected: number | null): { headline: string; note: string } {
  const n = (value: number) => value.toLocaleString("en-US"), undated = years.undated;
  if (selected === null) return { headline: `All ${n(years.total)} turbines, started ${years.first} to ${years.last}`,
    note: undated ? `${n(undated)} ${undated === 1 ? "has" : "have"} no recorded start year and ${undated === 1 ? "is a hollow ring" : "are hollow rings"}.` : "Every turbine has a recorded start year." };
  const index = Math.max(-1, Math.min(years.perYear.length - 1, selected - years.first));
  const through = years.perYear.slice(0, index + 1).reduce((sum, value) => sum + value, 0), added = selected >= years.first && selected <= years.last ? years.perYear[index] : 0;
  return { headline: `${n(through)} of today’s ${n(years.total)} turbines had started by the end of ${selected}`,
    note: `${added ? `${n(added)} started in ${selected}.` : `None are recorded as starting in ${selected}.`}${undated ? ` ${n(undated)} with no recorded start year ${undated === 1 ? "is" : "are"} left off until you show all.` : ""}` };
}

export const turbineDatedFilter = (selected: number | null): ExpressionSpecification => selected === null ? ["has", "startYear"] : ["all", ["has", "startYear"], ["<=", ["get", "startYear"], selected]];
/** An undated turbine cannot be placed in a past year, so it shows only with all turbines. */
export const turbineUndatedFilter = (selected: number | null): ExpressionSpecification => selected === null ? ["!", ["has", "startYear"]] : ["boolean", false];
export const turbineColor = (): ExpressionSpecification =>
  ["step", ["get", "startYear"], TURBINE_ERA_STOPS[0].color, ...TURBINE_ERA_STOPS.slice(1).flatMap(stop => [stop.from, stop.color])] as unknown as ExpressionSpecification;
