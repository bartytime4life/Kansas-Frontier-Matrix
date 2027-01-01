import { readBoundedJson } from "./bounded-json";

export const HISTORY_RESEARCH_MAX_BYTES = 3 * 1024 * 1024;
export const HISTORY_RESEARCH_PAGE_SIZE = 30;
export const HISTORY_RESEARCH_PATH = "/history/people-events.json";
export const HISTORY_RESEARCH_KINDS = ["person", "event", "topic", "organization", "fictional"] as const;
export type HistoryResearchKind = typeof HISTORY_RESEARCH_KINDS[number];
export type HistoryResearchSource = {
  id: string; title: string; publisher: string; url: string;
  access: "readable" | "partial" | "blocked"; accessNote: string; coverage: string;
  rights: string; recordCount: number; completeness: string; checkedAt: string;
};
export type HistoryResearchRecord = {
  id: string; sourceId: string; kind: HistoryResearchKind; title: string; category: string;
  date: string | null; place: string | null; relation: string; sourceUrl: string;
  targetUrl: string; reviewNote: string; themes: string[];
};
export type HistoryResearchCatalog = {
  schemaVersion: 1; checkedAt: string; scope: string; attribution: string;
  lifecycle: { sourceAdmission: "NOT_ADMITTED"; review: "PENDING"; mapActivation: "NONE" };
  sources: HistoryResearchSource[]; records: HistoryResearchRecord[];
};

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown, maximum = 6000): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= maximum;
const identifier = (value: unknown): value is string => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,199}$/.test(value);
const optionalText = (value: unknown): value is string | null => value === null || text(value, 1000);

/** Links are navigation only. No provider content is fetched or embedded by this browser. */
export function historyResearchUrl(value: unknown): value is string {
  if (!text(value, 4096) || /[\s\\\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password
      && (!url.port || url.port === "80" || url.port === "443")
      && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host) && !/^\d+(?:\.\d+){3}$/.test(host)
      && !/(?:^|\.)(?:localhost|local|internal|test|invalid|example)$/.test(host);
  } catch { return false; }
}

/** Reject the whole catalogue on a broken reference rather than silently losing attribution. */
export function parseHistoryResearchCatalog(value: unknown): HistoryResearchCatalog | null {
  if (!object(value) || value.schemaVersion !== 1 || !text(value.checkedAt, 100)
    || !text(value.scope) || !text(value.attribution) || !object(value.lifecycle)
    || value.lifecycle.sourceAdmission !== "NOT_ADMITTED" || value.lifecycle.review !== "PENDING" || value.lifecycle.mapActivation !== "NONE"
    || !Array.isArray(value.sources) || !value.sources.length || value.sources.length > 100
    || !Array.isArray(value.records) || value.records.length > 10000) return null;
  const sources: HistoryResearchSource[] = [];
  const sourceIds = new Set<string>();
  for (const source of value.sources) {
    if (!object(source) || !identifier(source.id) || sourceIds.has(source.id) || !text(source.title, 1000)
      || !text(source.publisher, 1000) || !historyResearchUrl(source.url)
      || (source.access !== "readable" && source.access !== "partial" && source.access !== "blocked") || !text(source.accessNote)
      || !text(source.coverage) || !text(source.rights) || !text(source.completeness) || !text(source.checkedAt, 100)
      || !Number.isSafeInteger(source.recordCount) || (source.recordCount as number) < 0) return null;
    sourceIds.add(source.id);
    sources.push(source as HistoryResearchSource);
  }
  const recordIds = new Set<string>();
  const counts = new Map<string, number>();
  const records: HistoryResearchRecord[] = [];
  for (const record of value.records) {
    if (!object(record) || !identifier(record.id) || recordIds.has(record.id) || !identifier(record.sourceId)
      || !sourceIds.has(record.sourceId) || !HISTORY_RESEARCH_KINDS.includes(record.kind as HistoryResearchKind)
      || !text(record.title, 1000) || !text(record.category, 1000) || !optionalText(record.date) || !optionalText(record.place)
      || !text(record.relation) || !historyResearchUrl(record.sourceUrl) || !historyResearchUrl(record.targetUrl)
      || !text(record.reviewNote) || !Array.isArray(record.themes) || record.themes.length > 40
      || !record.themes.every(theme => text(theme, 300))) return null;
    recordIds.add(record.id);
    counts.set(record.sourceId, (counts.get(record.sourceId) ?? 0) + 1);
    records.push(record as HistoryResearchRecord);
  }
  if (sources.some(source => source.recordCount !== (counts.get(source.id) ?? 0))) return null;
  return { schemaVersion: 1, checkedAt: value.checkedAt, scope: value.scope, attribution: value.attribution,
    lifecycle: { sourceAdmission: "NOT_ADMITTED", review: "PENDING", mapActivation: "NONE" }, sources, records };
}

export async function readHistoryResearchCatalog(response: Response, signal?: AbortSignal): Promise<HistoryResearchCatalog> {
  if (!response.ok) throw new Error("The research catalogue is unavailable. Try loading it again.");
  const catalog = parseHistoryResearchCatalog(await readBoundedJson(response, HISTORY_RESEARCH_MAX_BYTES, signal));
  if (!catalog) throw new Error("The research catalogue could not be validated. No entries have been displayed.");
  return catalog;
}

export async function loadHistoryResearchCatalog(signal: AbortSignal): Promise<HistoryResearchCatalog> {
  const response = await fetch(HISTORY_RESEARCH_PATH, { signal, mode: "same-origin", credentials: "same-origin", redirect: "error" });
  return readHistoryResearchCatalog(response, signal);
}

/**
 * Source tiers order what readers see first: archives and oral history, then published history
 * and journalism, then popular lists. A source not named here is treated as a popular list.
 */
export const HISTORY_SOURCE_TIERS = ["archive", "published", "popular"] as const;
export type HistorySourceTier = typeof HISTORY_SOURCE_TIERS[number];
export const HISTORY_SOURCE_TIER_LABELS: Record<HistorySourceTier, string> = {
  archive: "Archive & oral history", published: "Published history & journalism", popular: "Popular list",
};
const SOURCE_TIER: Record<string, HistorySourceTier> = {
  kshistory: "archive", ksohp: "archive",
  reflector: "published", history: "published", ebsco: "published", kansashistory: "published",
  ffa: "published", travelks: "published", indigenous: "published",
};
export const historySourceTier = (sourceId: string): HistorySourceTier => SOURCE_TIER[sourceId] ?? "popular";
/** Hidden until a reader asks for them: Ranker's crowd-ranked list and fictional characters. */
export const HISTORY_HIDDEN_BY_DEFAULT = { sources: ["ranker"], kinds: ["fictional"] } as const;
export const hiddenByDefault = (record: HistoryResearchRecord) =>
  (HISTORY_HIDDEN_BY_DEFAULT.sources as readonly string[]).includes(record.sourceId) || (HISTORY_HIDDEN_BY_DEFAULT.kinds as readonly string[]).includes(record.kind);

/**
 * Perspective facets describe how a source was written; they never hide or reorder an entry.
 * Rules mirror data/registry/heritage/source_perspectives.yaml in the governance repository.
 */
export const HISTORY_PERSPECTIVES = {
  settler_booster: {
    label: "Settler or booster account",
    note: "Written by or for settlers in the period of settlement, often to promote a town, county or the state. It usually leaves out or misrepresents Native nations, and counts and claims can be inflated. Check facts against other records before relying on them.",
  },
} as const;
export type HistoryPerspective = keyof typeof HISTORY_PERSPECTIVES;
const BOOSTER_URL_PREFIXES = ["kancoll.org/books/cutler/", "kancoll.org/books/blackmar/", "kancoll.org/books/connelley/"];
const BOOSTER_TITLES = ["history of the state of kansas", "andreas' history of the state of kansas", "kansas: a cyclopedia of state history",
  "standard history of kansas and kansans", "portrait and biographical record", "portrait and biographical album", "biographical history of", "biographical and historical"];
const urlKey = (value: string) => { try { const url = new URL(value); return url.hostname.toLowerCase().replace(/^www\./, "") + (url.pathname.endsWith("/") ? url.pathname : `${url.pathname}/`); } catch { return ""; } };
export function historyPerspective(record: Pick<HistoryResearchRecord, "title" | "sourceUrl" | "targetUrl">): HistoryPerspective | null {
  const keys = [record.targetUrl, record.sourceUrl].map(urlKey);
  const title = record.title.toLowerCase();
  if (keys.some(key => BOOSTER_URL_PREFIXES.some(prefix => key.startsWith(prefix))) || BOOSTER_TITLES.some(text => title.includes(text))) return "settler_booster";
  return null;
}

/** Sort sources by tier, keeping the catalogue's order within a tier. */
export function sourcesByTier(catalog: HistoryResearchCatalog): HistoryResearchSource[] {
  const rank = (source: HistoryResearchSource) => HISTORY_SOURCE_TIERS.indexOf(historySourceTier(source.id));
  return catalog.sources.map((source, index) => ({ source, index }))
    .sort((a, b) => rank(a.source) - rank(b.source) || a.index - b.index).map(item => item.source);
}

/**
 * Archive entries come first. Ranker and fictional entries stay out unless `includeHidden` is set
 * or the reader picks Ranker or the fictional kind directly. Picking any other source or kind keeps them hidden.
 */
export function filterHistoryResearch(catalog: HistoryResearchCatalog, query: string, sourceId: string, kind: string, includeHidden = false): HistoryResearchRecord[] {
  const words = query.toLocaleLowerCase("en-US").trim().split(/\s+/).filter(Boolean);
  const sources = new Map(catalog.sources.map(source => [source.id, `${source.title} ${source.publisher}`]));
  const rank = (record: HistoryResearchRecord) => HISTORY_SOURCE_TIERS.indexOf(historySourceTier(record.sourceId));
  return catalog.records.map((record, index) => ({ record, index })).filter(({ record }) => (sourceId === "all" || record.sourceId === sourceId)
    && (kind === "all" || record.kind === kind)
    && (includeHidden || !hiddenByDefault(record) || (HISTORY_HIDDEN_BY_DEFAULT.sources as readonly string[]).includes(sourceId) || (HISTORY_HIDDEN_BY_DEFAULT.kinds as readonly string[]).includes(kind))
    && words.every(word => `${record.title} ${record.category} ${record.date ?? ""} ${record.place ?? ""} ${record.relation} ${record.reviewNote} ${record.themes.join(" ")} ${sources.get(record.sourceId)}`.toLocaleLowerCase("en-US").includes(word)))
    .sort((a, b) => rank(a.record) - rank(b.record) || a.index - b.index).map(item => item.record);
}

export function historyResearchKnowledgeLink(title: string): string {
  return `/knowledge?term=${encodeURIComponent(title.slice(0, 80))}`;
}

/** The years an entry can be filed under: 'before' for anything earlier than 1800, the first year of a ten-year group, or 'none'. */
export const HISTORY_FIRST_GROUP = 1800;
/**
 * The first whole year written in an entry's own date, with years before the common era below zero. A date that opens with an
 * unknown year, such as "18??-1890" or "??-1851", stays unknown, and so does one in words, such as "19th Century".
 */
export function firstStatedYear(date: string | null): number | null {
  if (!date || /^[^\d?]*\d{0,3}\?\?/.test(date)) return null;
  const era = /(\d[\d,]*)[^\d]*(?:[\d,]+\s*)?\bBCE?\b|(\d+)\s*-\s*AD\b/.exec(date);
  if (era) return -Number((era[1] ?? era[2]).replaceAll(",", ""));
  const common = /\bAD\s*(\d+)|(\d+)\s*(?:-\s*\d+\s*)?\bAD\b/.exec(date);
  if (common) return Number(common[1] ?? common[2]);
  const found = /(?<!\d)(?:1\d|20)\d\d(?!\d)/.exec(date) ?? /(?<!\d)\d{3}(?!\d)/.exec(date);
  return found ? Number(found[0]) : null;
}
export function historyYears(record: Pick<HistoryResearchRecord, "date">): string {
  const year = firstStatedYear(record.date);
  return year === null ? "none" : year < HISTORY_FIRST_GROUP ? "before" : String(Math.floor(year / 10) * 10);
}
export interface HistoryYearGroup { id: string; people: number; events: number; topics: number }
/** What the page's opening picture counts: the entries the list shows by itself, so Ranker and fictional ones are left out. */
export function countHistoryYears(records: readonly HistoryResearchRecord[]): { entries: number; dated: number; groups: HistoryYearGroup[] } {
  const shown = records.filter(record => !hiddenByDefault(record)), groups = new Map<string, HistoryYearGroup>();
  const blank = (id: string): HistoryYearGroup => ({ id, people: 0, events: 0, topics: 0 });
  const years = shown.map(historyYears), tens = years.map(Number).filter(Number.isFinite);
  if (years.includes("before")) groups.set("before", blank("before"));
  // Ten years with no entry keep their empty place on the line.
  for (let ten = HISTORY_FIRST_GROUP; ten <= Math.max(...tens); ten += 10) groups.set(String(ten), blank(String(ten)));
  shown.forEach((record, index) => { const group = groups.get(years[index]); if (group) group[record.kind === "person" ? "people" : record.kind === "event" ? "events" : "topics"]++; });
  return { entries: shown.length, dated: years.filter(year => year !== "none").length, groups: [...groups.values()] };
}
export const historyYearsLabel = (id: string) => id === "all" ? "All years" : id === "none" ? "No year given" : id === "before" ? `Before ${HISTORY_FIRST_GROUP}` : `${id} to ${Number(id) + 9}`;
