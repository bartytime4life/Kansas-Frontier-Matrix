import { browserJsonRequest } from "./browser-json-request";
import type { DatasetSearchEntry } from "./dataset-search";

export type DatasetSearchResult = { total: number; results: DatasetSearchEntry[] } | { invalid: true };

const text = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 2000;
const web = (value: unknown) => text(value) && value.startsWith("https://");
function entry(value: unknown): value is DatasetSearchEntry {
  const row = value as DatasetSearchEntry | null;
  return !!row && [row.id, row.kind, row.title, row.summary, row.place, row.release, row.dataset].every(text) &&
    (row.years === null || text(row.years)) && /^\/counties(?:\/[a-z-]+)?(?:#[a-z-]+)?$/.test(row.href) &&
    Array.isArray(row.sources) && row.sources.length > 0 && row.sources.every(source => text(source.title) && text(source.publisher) && web(source.url)) &&
    Array.isArray(row.files) && row.files.length > 0 && row.files.every(file => /^\/data\/[a-z0-9_./-]+$/.test(file.href) && /^sha256:[a-f0-9]{64}$/.test(file.sha256));
}

export async function readDatasetSearch(term: string, offset: number, signal: AbortSignal): Promise<DatasetSearchResult> {
  const { response, body } = await browserJsonRequest(`/api/knowledge-search?${new URLSearchParams({ term, offset: String(offset) })}`, { signal, maxBytes: 256 * 1024 });
  const result = body as { code?: unknown; total?: unknown; offset?: unknown; results?: unknown } | null;
  if (response.status === 400 && result?.code === "INPUT_INVALID") return { invalid: true };
  if (!response.ok || !result || !Number.isSafeInteger(result.total) || result.offset !== offset || !Array.isArray(result.results) || !result.results.every(entry) ||
      result.code !== (result.total ? "APPROVED_DATASETS" : "NO_MATCH")) throw new Error("Invalid search response");
  return { total: result.total as number, results: result.results };
}
