// Reads the rows of a released table on the server: one page of it for the Data page, or one county's rows to download.
// The files are the ones people download, so what the page shows and what they take home are the same figures.
import { readFileSync } from "node:fs";
import { COUNTY_PAGES } from "./county-pages";
import { DATASET_GROUPS } from "./dataset-downloads";
import type { Column, TableView } from "./data-tables";

export const PAGE_ROWS = 25;
export const NO_VALUE = "–";
type Loaded = { head: string[]; header: string; /** The file's own lines, in its own order. */ lines: string[]; /** Line numbers, newest first where the table has a date. */ order: number[]; byCounty: Map<string, number[]> | null };

/** The values of one line. The files quote a value that holds a comma. */
export function cells(line: string): string[] {
  if (!line.includes('"')) return line.split(",");
  const out: string[] = []; let value = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const mark = line[i];
    if (quoted) { if (mark !== '"') value += mark; else if (line[i + 1] === '"') { value += '"'; i++; } else quoted = false; }
    else if (mark === '"') quoted = true;
    else if (mark === ",") { out.push(value); value = ""; }
    else value += mark;
  }
  out.push(value);
  return out;
}

export const tableFile = (view: TableView) => {
  const file = DATASET_GROUPS.flatMap(group => group.datasets).find(set => set.id === view.set)?.files.find(item => item.name === `${view.file}.csv`);
  if (!file) throw new Error(`No released table ${view.set}/${view.file}`);
  return file;
};

// The few tables asked for last stay in memory. The largest is 4 MB.
const kept = new Map<string, Loaded>(), KEEP = 6;
function load(view: TableView): Loaded {
  const { href } = tableFile(view), known = kept.get(href);
  if (known) { kept.delete(href); kept.set(href, known); return known; }
  const [header, ...lines] = readFileSync(`${process.cwd()}/public${href}`, "utf8").trim().split(/\r?\n/), head = header.split(",");
  const time = view.newest ? head.indexOf(view.newest) : -1, fips = Math.max(head.indexOf("county_fips"), head.indexOf("fips"));
  const order = lines.map((_, i) => i), byCounty = fips < 0 ? null : new Map<string, number[]>();
  const keys = time < 0 && !byCounty ? [] : lines.map(line => { const row = cells(line); return [time < 0 ? "" : row[time], fips < 0 ? "" : row[fips]]; });
  if (time >= 0) order.sort((a, b) => (keys[a][0] < keys[b][0] ? 1 : keys[a][0] > keys[b][0] ? -1 : a - b));
  if (byCounty) for (const i of order) { const list = byCounty.get(keys[i][1]); if (list) list.push(i); else byCounty.set(keys[i][1], [i]); }
  const loaded = { head, header, lines, order, byCounty };
  kept.set(href, loaded);
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return loaded;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
let industries: Map<string, string> | null = null;
function industry(code: string, sectors: TableView) {
  industries ??= new Map(load(sectors).lines.map(line => cells(line) as [string, string]));
  return code === "total" ? "All industries" : industries.get(code) ?? code;
}
const NAMES: Record<string, string> = { yes: "Yes", no: "No", under_65: "Under 65", under_19: "Under 19", all_incomes: "All incomes" };
const readable = (text: string) => NAMES[text] ?? (text.charAt(0).toUpperCase() + text.slice(1)).replace(/_/g, " ");
/** A value as people read it. The digits after the point stay as published. A blank is never zero. */
export function shown(value: string | undefined, kind: Column[2], sectors?: TableView): string {
  if (value === undefined || value === "") return NO_VALUE;
  if (kind === "month") return MONTHS[Number(value) - 1] ?? value;
  if (kind === "decade") return `${value}s`;
  if (kind === "industry" && sectors) return industry(value, sectors);
  if (kind === "name") return readable(value);
  if (kind === "date") { const [, y, m, d] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(value) ?? []; return y ? `${MONTHS[Number(m) - 1].slice(0, 3)} ${Number(d)}, ${y}` : value; }
  if (kind === "capitals") return value.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, before, letter) => before + letter.toUpperCase());
  if (!["number", "dollars", "percent"].includes(kind) || !/^-?\d+(\.\d+)?$/.test(value)) return value;
  const digits = value.split(".")[1]?.length ?? 0, text = Math.abs(Number(value)).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${Number(value) < 0 ? "−" : ""}${kind === "dollars" ? "$" : ""}${text}${kind === "percent" ? "%" : ""}`;
}

export type TablePage = { columns: readonly Column[]; rows: string[][]; total: number; page: number; pages: number; blanks: boolean; hasCounties: boolean; more: number };
export function tablePage(view: TableView, { fips, page, sectors }: { fips?: string | null; page: number; sectors?: TableView }): TablePage {
  const { head, lines, order, byCounty } = load(view), one = Boolean(fips && byCounty);
  // One county's rows don't need its name on every line.
  const columns = one ? view.columns.filter(([name]) => name !== "county") : view.columns, list = fips && byCounty ? byCounty.get(fips) ?? [] : order;
  const pages = Math.max(1, Math.ceil(list.length / PAGE_ROWS)), at = Math.min(Math.max(1, page), pages), places = columns.map(([name, , kind]) => [head.indexOf(name), kind] as const);
  const rows = list.slice((at - 1) * PAGE_ROWS, at * PAGE_ROWS).map(i => { const row = cells(lines[i]); return places.map(([index, kind]) => shown(row[index], kind, sectors)); });
  return { columns, rows, total: list.length, page: at, pages, blanks: rows.some(row => row.includes(NO_VALUE)), hasCounties: Boolean(byCounty), more: head.length - view.columns.length };
}

/** One county's lines as the file has them, with its header, or null when the table has no counties. */
export function countyCsv(view: TableView, slug: string): string | null {
  const county = COUNTY_PAGES.find(item => item.slug === slug), { header, lines, byCounty } = load(view);
  if (!county || !byCounty) return null;
  return [header, ...[...byCounty.get(county.fips) ?? []].sort((a, b) => a - b).map(i => lines[i])].join("\n") + "\n";
}
