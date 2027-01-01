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

/** One figure, day by day, over the last week. `days` has every date between the first and the last; a date with no figure is null. */
export type Trend = Readonly<{ id: string; label: string; noun: string; note: string; days: readonly string[]; values: readonly (number | null)[]; first: number; last: number }>;
const NOUNS: Readonly<Record<string, string>> = {
  "Heat detections in the file": "heat spots seen from space in a week",
  "Road events under way": "road events under way", "With all lanes closed": "road events with all lanes closed",
  "Still to start": "road events still to start", "Smoke areas drawn over Kansas": "smoke areas drawn over Kansas",
};
const DAY = 86_400_000, isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text);

/** The figures checked every hour, from the one that moved most to the one that moved least. A change from 1 to 2 is not a big one, so small numbers count as ten. */
export function trends(products: readonly ProductSummary[], history: Readonly<Record<string, LatestTable["history"]>>): Trend[] {
  const moved = ({ first, last }: Trend) => Math.abs(last - first) / Math.max(10, first, last);
  return products.flatMap(product => {
    const kept = (history[product.id] ?? []).filter(item => isDay(item.period));
    return [...new Set(kept.map(item => item.label))].flatMap(label => {
      const found = new Map(kept.filter(item => item.label === label).map(item => [item.period, item.value])), dates = [...found.keys()].sort();
      if (dates.length < 3) return [];
      const end = Date.parse(dates.at(-1)!), days: string[] = [];
      for (let at = Math.max(Date.parse(dates[0]), end - 7 * DAY); at <= end; at += DAY) days.push(new Date(at).toISOString().slice(0, 10));
      const from = days.find(day => found.has(day))!;
      return [{ id: `${product.id}:${label}`, label, noun: NOUNS[label] ?? label.toLowerCase(), note: product.findings.find(item => item.label === label)?.note ?? "", days: days.slice(days.indexOf(from)), values: days.slice(days.indexOf(from)).map(day => found.get(day) ?? null), first: found.get(from)!, last: found.get(dates.at(-1)!)! }];
    });
  }).sort((a, b) => moved(b) - moved(a));
}
