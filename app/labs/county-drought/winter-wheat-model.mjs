export const NASS_WHEAT_METRICS = Object.freeze([
  Object.freeze({ key: "yieldBuPerAcre", label: "Yield", unit: "BU / ACRE", unitLabel: "bushels per acre" }),
  Object.freeze({ key: "plantedAcres", label: "Area planted", unit: "ACRES", unitLabel: "acres" }),
  Object.freeze({ key: "harvestedAcres", label: "Area harvested", unit: "ACRES", unitLabel: "acres" }),
]);

const statuses = new Set(["reported", "suppressed", "below_half_unit", "not_available", "not_applicable", "insufficient_reports", "unreported", "missing", "invalid", "duplicate"]);
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const nonnegative = value => typeof value === "number" && Number.isFinite(value) && value >= 0;
const optionalText = value => value == null || typeof value === "string";
function sourceRecord(value) {
  return record(value) && Number.isSafeInteger(value.fileId) && Number.isSafeInteger(value.rowNumber) &&
    value.fileId >= 0 && value.rowNumber > 0 && (value.reportedText === null || typeof value.reportedText === "string") && optionalText(value.loadTime) &&
    (value.cvPct == null || typeof value.cvPct === "string" || typeof value.cvPct === "number" && Number.isFinite(value.cvPct)) &&
    statuses.has(value.status) && !["missing", "duplicate"].includes(value.status) &&
    (value.status === "reported" ? nonnegative(value.value) : value.value === null) &&
    record(value.provenance) && ["sourceId", "sourceUrl", "sha256", "retrievedAt", "modifiedAt", "fileDate"].every(key => optionalText(value.provenance[key]));
}

/** A year may only be displayed under the county and harvest year requested. */
export function validateNassWheatAnswer(answer, countyFips, year) {
  if (!record(answer) || answer.dataset !== "nass-wheat" || answer.selectedYear !== year ||
      !Array.isArray(answer.rows) || answer.rows.length !== 1 || answer.count !== 1) {
    throw new Error("The USDA response does not match this county and harvest year.");
  }
  const row = answer.rows[0];
  if (!record(row) || row.countyFips !== countyFips || row.year !== year) {
    throw new Error("The USDA response does not match this county and harvest year.");
  }
  for (const { key, unit } of NASS_WHEAT_METRICS) {
    const metric = row[key];
    if (!record(metric) || metric.unit !== unit || !statuses.has(metric.status) ||
        !(metric.reportedText === null || typeof metric.reportedText === "string") ||
        !Array.isArray(metric.records) || !metric.records.every(sourceRecord) ||
        (metric.status === "reported" ? !nonnegative(metric.value) : metric.value !== null)) {
      throw new Error("The USDA response has an incomplete measure or unexpected unit.");
    }
    const comparable = metric.status === "missing" ? metric.records.length === 0
      : metric.status === "duplicate" ? metric.records.length >= 2
      : metric.records.length === 1 && metric.records[0].status === metric.status &&
        metric.records[0].value === metric.value && metric.records[0].reportedText === metric.reportedText;
    if (!comparable) throw new Error("The USDA measure does not agree with its source records.");
  }
  return { ...row, source: answer.source, generatedAt: answer.generatedAt, cache: answer.cache };
}

export function nassWheatMetricLabel(metric) {
  if (!metric) return "Unavailable";
  if (metric.status === "reported" && nonnegative(metric.value)) {
    return metric.value.toLocaleString("en-US", { maximumFractionDigits: 10 });
  }
  return {
    suppressed: "Withheld (D)",
    below_half_unit: "Below half a rounding unit (Z)",
    not_available: "Not available (NA)",
    not_applicable: "Not applicable (X)",
    insufficient_reports: "Insufficient reports (S)",
    unreported: "Value not reported",
    missing: "No matching published record",
    invalid: "Unrecognized reported value",
    duplicate: "Multiple matching records",
  }[metric.status] ?? "Unavailable";
}

export function nassWheatSourceUrl(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "usda.gov" || url.hostname.endsWith(".usda.gov")) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

/** Query failures stay unavailable; only a validated successful reply can say missing. */
export async function loadNassWheatYear(countyFips, year, signal, reader) {
  if (!/^20\d{3}$/.test(countyFips) || !Number.isInteger(year) || year < 1900 || year > 2100) {
    throw new Error("Choose a Kansas county and harvest year.");
  }
  signal.throwIfAborted();
  const answer = await reader("nass-wheat", { county: countyFips, year: String(year) }, signal);
  signal.throwIfAborted();
  return validateNassWheatAnswer(answer, countyFips, year);
}
