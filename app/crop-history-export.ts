import { CDL_PAGE } from "./cropland";
import type { CropHistoryBar } from "./crop-history";

const columns = [
  "harvest_year", "comparison_slot", "classification_status", "class_code", "reported_class",
  "source_swatch", "source", "source_url", "history_retrieved_at_utc", "spatial_scope",
];

function csvCell(value: string | number | null): string {
  if (value === null || typeof value === "number") return String(value ?? "");
  // A provider category can be text that a spreadsheet interprets as a formula.
  const safe = /^[\s\uFEFF]*[=+@-]/u.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** Download the observed year rows and provenance for one selection without exposing its coordinates. */
export function cropHistoryCsv(bars: readonly CropHistoryBar[], retrievedAt: string, yearA: number, yearB: number): string {
  const observedAt = new Date(retrievedAt).toISOString();
  const rows = bars.map(bar => [
    bar.year,
    bar.year === yearA && bar.year === yearB ? "A and B" : bar.year === yearA ? "A" : bar.year === yearB ? "B" : "",
    bar.state === "ready" ? "classified" : bar.state === "failed" ? "unavailable" : "no class",
    bar.code,
    bar.code === null ? "" : bar.label,
    bar.color,
    "USDA NASS Cropland Data Layer via CropScape",
    CDL_PAGE,
    observedAt,
    "One selected map point. Coordinates omitted.",
  ].map(csvCell).join(","));
  return [columns.join(","), ...rows, ""].join("\r\n");
}
