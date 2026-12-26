// Reads the PC's summaries from /api/local-data/kansas-latest and words them for the page.
export type Value = string | number | boolean | null;
export type Finding = Readonly<{ label: string; value: Value; unit: string; note: string }>;
export type Product = Readonly<{
  id: string; title: string; topic: string; provider: string; url: string | null; cadence: string; note: string;
  columns: readonly { key: string; label: string }[]; period: string; retrievedAt: string | null; rowCount: number; stale: boolean;
}>;
export type ProductSummary = Product & Readonly<{ findings: readonly Finding[] }>;
export type LatestList = Readonly<{ builtAt: string; rows: readonly ProductSummary[]; cache?: { state: string; at: string } }>;
export type LatestTable = Readonly<{
  total: number; product: Product; rows: readonly Record<string, Value>[]; history: readonly { label: string; period: string; value: number }[];
}>;

export const LATEST_API = "/api/local-data/kansas-latest";

const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const words = (value: Record<string, unknown>, keys: readonly string[]) => keys.every(key => typeof value[key] === "string");
const simple = (value: unknown): value is Value => value === null || ["string", "number", "boolean"].includes(typeof value);
const isProduct = (value: unknown): value is Product => record(value) && words(value, ["id", "title", "topic", "provider", "cadence", "note", "period"])
  && (value.url === null || (typeof value.url === "string" && value.url.startsWith("https://"))) && (value.retrievedAt === null || typeof value.retrievedAt === "string")
  && Array.isArray(value.columns) && value.columns.every(column => record(column) && words(column, ["key", "label"])) && Number.isSafeInteger(value.rowCount) && typeof value.stale === "boolean";
const isFinding = (value: unknown): value is Finding => record(value) && words(value, ["label", "unit", "note"]) && simple(value.value);

export const isLatestList = (value: unknown): value is LatestList => record(value) && value.dataset === "kansas-latest" && typeof value.builtAt === "string"
  && Array.isArray(value.rows) && value.rows.every(row => isProduct(row) && record(row) && Array.isArray((row as Record<string, unknown>).findings) && ((row as Record<string, unknown>).findings as unknown[]).every(isFinding));
export const isLatestTable = (value: unknown): value is LatestTable => record(value) && value.dataset === "kansas-latest" && isProduct(value.product) && Number.isSafeInteger(value.total)
  && Array.isArray(value.rows) && value.rows.every(row => record(row) && Object.values(row).every(simple))
  && Array.isArray(value.history) && value.history.every(item => record(item) && words(item, ["label", "period"]) && typeof item.value === "number");

/** Commas start at 10,000, so a year is never written 2,026. */
export function showValue(value: Value): string {
  if (value === null || value === "") return "–";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return Math.abs(value) >= 10_000 ? value.toLocaleString("en-US") : String(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? showDate(value) : value;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "June", "July", "Aug", "Sept", "Oct", "Nov", "Dec"];
/** Dates inside a sentence, such as "2026-12-19 to 2026-12-25", in words. */
export const showDate = (text: string) => text.replace(/\b(\d{4})-(\d{2})(?:-(\d{2}))?\b/g, (whole, year, month, day) => {
  const name = MONTHS[Number(month) - 1];
  return name ? (day ? `${name} ${Number(day)}, ${year}` : `${name} ${year}`) : whole;
});
export const showTime = (iso: string) => {
  const at = new Date(iso);
  return Number.isFinite(at.getTime()) ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" }).format(at) + " Central" : "an unknown time";
};

export function byTopic(products: readonly ProductSummary[]): [string, ProductSummary[]][] {
  const groups = new Map<string, ProductSummary[]>();
  for (const product of products) groups.set(product.topic, [...(groups.get(product.topic) ?? []), product]);
  return [...groups];
}

/** Earlier headline numbers, newest first, once there are at least two dates to compare. */
export function pastValues(history: LatestTable["history"]) {
  const labels = [...new Set(history.map(item => item.label))], periods = [...new Set(history.map(item => item.period))].sort().reverse().slice(0, 12);
  if (periods.length < 2) return null;
  return { labels, rows: periods.map(period => ({ period, values: labels.map(label => history.find(item => item.label === label && item.period === period)?.value ?? null) })) };
}
