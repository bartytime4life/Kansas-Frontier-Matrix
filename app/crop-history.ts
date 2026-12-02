import { CDL_FIRST_YEAR, CDL_LATEST_YEAR, CDL_MAIN_CLASSES, CDL_YEARS, validCdlValue, type CdlValue } from "./cropland";
import type { MapKey } from "./map-keys";

/**
 * The classified cell at a point for each USDA Cropland Data Layer year,
 * grouped into crop families for the pattern summary.
 * The pattern describes what was recorded. It is not agronomic advice, and the
 * CDL's classification is less certain for minor crops and in small fields.
 */

export const CROP_HISTORY_API_PATH = (lon: number, lat: number) => `/api/cropland/history?lon=${lon.toFixed(5)}&lat=${lat.toFixed(5)}`;
/** Fewer classified years than this and no pattern is read. */
export const MIN_YEARS_FOR_PATTERN = 5;

export type CropFamily = "corn" | "sorghum" | "soybeans" | "sunflower" | "wheat" | "double-crop" | "hay" | "fallow" | "grass" | "other";
/** Each family with its label and its colour: the CDL's own class colour where the class is a main crop on the map. */
export const CROP_FAMILIES: Readonly<Record<CropFamily, Readonly<{ label: string; color: string }>>> = Object.freeze({
  corn: { label: "corn", color: "#ffd400" },
  sorghum: { label: "sorghum", color: "#ff9e0f" },
  soybeans: { label: "soybeans", color: "#267300" },
  sunflower: { label: "sunflower", color: "#ffff00" },
  wheat: { label: "winter wheat", color: "#a87000" },
  "double-crop": { label: "double-crop wheat and soybeans", color: "#737300" },
  hay: { label: "alfalfa or hay", color: "#ffa8e3" },
  fallow: { label: "fallow", color: "#bfbf7a" },
  grass: { label: "grassland or pasture", color: "#e9ffbe" },
  other: { label: "other classes", color: "#8a8a8a" },
});
const CODE_FAMILY: Readonly<Record<number, CropFamily>> = Object.freeze({ 1: "corn", 4: "sorghum", 5: "soybeans", 6: "sunflower", 24: "wheat", 26: "double-crop", 36: "hay", 61: "fallow", 176: "grass" });
// USDA NASS CDL class 81 explicitly represents Clouds/No Data.
const CLOUDS_NO_DATA_CODE = 81;
/** A crop family for a CDL class code. Codes not named here are other classes (forest, water, development and the rest). */
export const familyOf = (code: number): CropFamily => CODE_FAMILY[code] ?? "other";
// The families' colours must agree with the map's own legend where they overlap.
for (const entry of CDL_MAIN_CLASSES) {
  const family = familyOf(entry.value);
  if (family !== "other" && CROP_FAMILIES[family].color !== entry.color) throw new Error(`Crop family colour for ${entry.name} differs from the map.`);
}

export type CropHistoryYear = Readonly<{ year: number; state: "ready" | "none" | "failed"; crop: CdlValue | null }>;
export type CropHistory = Readonly<{ lon: number; lat: number; retrievedAt: string; years: readonly CropHistoryYear[] }>;

export function validCropHistory(value: unknown, lon: number, lat: number): value is CropHistory {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<CropHistory>;
  const years = v.years;
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || v.lon !== lon || v.lat !== lat
    || typeof v.retrievedAt !== "string" || !Number.isFinite(Date.parse(v.retrievedAt))
    || !Array.isArray(years) || years.length !== CDL_YEARS.length) return false;
  // The route emits one row in ascending order for every year, even when CropScape did not answer.
  return CDL_YEARS.every((_, index) => {
    const row = years[index];
    return row?.year === CDL_FIRST_YEAR + index && (row.state === "ready"
      ? validCdlValue(row.crop)
      : (row.state === "none" || row.state === "failed") && row.crop === null);
  });
}

export type RotationPattern = Readonly<{
  label: string;
  detail: string;
  /** Years with a classified crop, the basis of the pattern. */
  classified: number;
  /** Years CropScape did not answer for. */
  failed: number;
  counts: Readonly<Partial<Record<CropFamily, number>>>;
  changes: number;
}>;

const pct = (n: number, d: number) => `${Math.round(n / d * 100)}%`;
const FAMILY_NAMES = Object.keys(CROP_FAMILIES) as CropFamily[];

/**
 * The pattern of a field's classified years, in four readings:
 * - corn-dominant, when corn is at least 80% of classified years;
 * - grassland or pasture, when grass is at least 80%;
 * - corn–soybean rotation, when both appear at least 25% of the time and at least 60% of their back-to-back years alternate;
 * - otherwise the dominant family, when it is at least 60%, or mixed cropping.
 */
export function rotationPattern(years: readonly CropHistoryYear[]): RotationPattern {
  const classifiedYears = years.filter((y): y is CropHistoryYear & { crop: CdlValue } =>
    y.state === "ready" && y.crop !== null && y.crop.value !== CLOUDS_NO_DATA_CODE)
    .sort((a, b) => a.year - b.year);
  const failed = years.filter(y => y.state === "failed").length;
  const families = classifiedYears.map(y => familyOf(y.crop.value));
  const counts: Partial<Record<CropFamily, number>> = {};
  for (const f of families) counts[f] = (counts[f] ?? 0) + 1;
  const n = families.length;
  const countOf = (f: CropFamily) => counts[f] ?? 0;
  // An unclassified or missing year breaks the run of adjacent calendar years.
  let changes = 0, cornSoyPairs = 0, cornSoyAlternating = 0;
  for (let i = 1; i < n; i++) {
    if (classifiedYears[i].year !== classifiedYears[i - 1].year + 1) continue;
    const a = families[i - 1], b = families[i];
    if (a !== b) changes++;
    if ((a === "corn" || a === "soybeans") && (b === "corn" || b === "soybeans")) {
      cornSoyPairs++;
      if (a !== b) cornSoyAlternating++;
    }
  }
  const summary = FAMILY_NAMES.filter(f => countOf(f) > 0).map(f => `${CROP_FAMILIES[f].label} ${countOf(f)}`).join(", ");
  const base = `${n} classified years${failed ? `, ${failed} unanswered` : ""}${summary ? ` · ${summary}` : ""} · ${changes} crop-family change${changes === 1 ? "" : "s"} between adjacent years`;
  const common = { classified: n, failed, counts, changes };
  if (n < MIN_YEARS_FOR_PATTERN) return { ...common, label: "Too few years to read a pattern", detail: base };
  const dominant = FAMILY_NAMES.reduce((a, b) => countOf(b) > countOf(a) ? b : a, "other" as CropFamily);
  if (countOf("corn") / n >= 0.8) return { ...common, label: "Corn-dominant", detail: `Corn in ${pct(countOf("corn"), n)} of classified years · ${base}` };
  if (countOf("grass") / n >= 0.8) return { ...common, label: "Grassland or pasture", detail: `Grass in ${pct(countOf("grass"), n)} of classified years · ${base}` };
  if (countOf("corn") / n >= 0.25 && countOf("soybeans") / n >= 0.25 && cornSoyPairs >= 3 && cornSoyAlternating / cornSoyPairs >= 0.6)
    return { ...common, label: "Corn–soybean rotation", detail: `${cornSoyAlternating} of ${cornSoyPairs} adjacent pairs of corn or soybean years alternate · ${base}` };
  if (countOf(dominant) / n >= 0.6) return { ...common, label: `Mostly ${CROP_FAMILIES[dominant].label}`, detail: `${CROP_FAMILIES[dominant].label} in ${pct(countOf(dominant), n)} of classified years · ${base}` };
  return { ...common, label: "Mixed cropping", detail: base };
}

export type CropHistoryBar = Readonly<{
  year: number;
  family: CropFamily | null;
  state: CropHistoryYear["state"];
  label: string;
  code: number | null;
  color: string | null;
}>;

/** One timeline entry per CDL year, with the original category and class code when supplied. */
export function historyBars(history: CropHistory): readonly CropHistoryBar[] {
  return history.years.map(y => {
    const crop = y.state === "ready" ? y.crop : null;
    const noData = crop?.value === CLOUDS_NO_DATA_CODE;
    const family = crop && !noData ? familyOf(crop.value) : null;
    const label = crop ? `${crop.category} (${crop.value})` : y.state === "failed" ? "not answered" : "no class here";
    return { year: y.year, family, state: noData ? "none" : y.state, label, code: crop?.value ?? null, color: noData ? null : crop?.color ?? null };
  });
}

export type CropYearComparison = Readonly<{
  state: "same" | "changed" | "same-year" | "unavailable";
  earlier: CropHistoryBar | null;
  later: CropHistoryBar | null;
}>;

const classifiedBar = (bar: CropHistoryBar | null | undefined): bar is CropHistoryBar & { code: number } =>
  bar?.state === "ready" && bar.code !== null;

/** Compare exact CDL classes from a single point history, including the status of each selected year. */
export function compareCropYears(bars: ReturnType<typeof historyBars>, earlier: number, later: number): CropYearComparison {
  const a = bars.find(bar => bar.year === earlier) ?? null;
  const b = bars.find(bar => bar.year === later) ?? null;
  const pair = { earlier: a, later: b };
  if (!classifiedBar(a) || !classifiedBar(b)) return { ...pair, state: "unavailable" };
  if (earlier === later) return { ...pair, state: "same-year" };
  return { ...pair, state: a.code === b.code ? "same" : "changed" };
}

export type CropHistoryCoverage = Readonly<{
  classified: number;
  noClass: number;
  failed: number;
  comparableAdjacentPairs: number;
  changedExactCodePairs: number;
}>;

/** Count only supported calendar-year pairs from the selected point. */
export function cropHistoryCoverage(bars: ReturnType<typeof historyBars>): CropHistoryCoverage {
  const byYear = new Map(bars.map(bar => [bar.year, bar]));
  let classified = 0, noClass = 0, failed = 0, comparableAdjacentPairs = 0, changedExactCodePairs = 0;
  for (const bar of byYear.values()) {
    if (bar.state === "failed") failed++;
    else if (classifiedBar(bar)) {
      classified++;
      const previous = byYear.get(bar.year - 1);
      if (!classifiedBar(previous)) continue;
      comparableAdjacentPairs++;
      if (previous.code !== bar.code) changedExactCodePairs++;
    } else noClass++;
  }
  return { classified, noClass, failed, comparableAdjacentPairs, changedExactCodePairs };
}

/** The point's line: where it is and the pattern read from its years. */
export function cropHistoryReading(history: CropHistory, pattern: RotationPattern): string {
  const coordinate = `${Math.abs(history.lat).toFixed(3)}°${history.lat >= 0 ? "N" : "S"}, ${Math.abs(history.lon).toFixed(3)}°${history.lon >= 0 ? "E" : "W"}`;
  return `${pattern.label} at ${coordinate} · ${CDL_FIRST_YEAR}–${CDL_LATEST_YEAR} · ${pattern.detail}`;
}

export function cropHistoryKey(): MapKey {
  return Object.freeze({
    id: "crop-history",
    title: `Crop history at a point · ${CDL_FIRST_YEAR}–${CDL_LATEST_YEAR}`,
    items: Object.freeze(FAMILY_NAMES.filter(f => f !== "other").map(f => Object.freeze({ label: CROP_FAMILIES[f].label, color: CROP_FAMILIES[f].color, shape: "area" as const }))),
    note: "USDA NASS Cropland Data Layer classes for the mapped cell at one point each year. The pattern describes those classes. Smaller fields and minor crops can be harder to classify.",
  });
}
