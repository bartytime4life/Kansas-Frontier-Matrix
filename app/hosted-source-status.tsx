"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from 'next/link';
type CaptureStatus = { state: string; configured: boolean; limitBytes: number; usedBytes: number | null; captures: number | null; lastTick: number | null; sources: { id: string; name: string; intervalMs: number; state: string; checkedAt?: number | null; retryAt?: number | null; attempts?: number; lastError?: string | null }[] };
const STATUS_LABELS: Record<string, string> = { "storage-not-configured": "Not switched on yet", "configuration-required": "Not switched on yet", "storage-unavailable": "Archive unavailable", paused: "Saving is paused", "awaiting-scheduled-tick": "Waiting for the next save" };
const HOLD_REASONS: Record<string, string> = {
  UPSTREAM_UNAVAILABLE: 'The source did not respond successfully.', UPSTREAM_TIMEOUT: 'The source response timed out.',
  CONTENT_TYPE_REJECTED: 'The source returned an unexpected file type.', RESPONSE_TOO_LARGE: 'The source response exceeded its allowed size.',
  ARCHIVE_LIMIT_REACHED: 'The archive is full.', CAPTURE_INTEGRITY_FAILED: 'The saved copy did not pass its check.',
  LEASE_LOST: 'This save was interrupted.', PIPELINE_PAUSED: 'Saving is paused.',
  STORAGE_UNAVAILABLE: 'The archive can’t be reached.',
};
const count = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const nullableCount = (value: unknown): value is number | null => value === null || count(value);
const timestamp = (value: unknown): value is number | null => value === null || count(value) && value <= 8_640_000_000_000_000;
const boundedText = (value: unknown, limit: number): value is string => typeof value === "string" && value.length > 0 && value.length <= limit && !/[\u0000-\u001f\u007f]/.test(value);
function parseCaptureStatus(value: unknown): CaptureStatus {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid archive status");
  const record = value as Record<string, unknown>;
  if (record.format !== "kfm-hosted-source-status-v1" || record.releaseState !== "unreleased"
    || typeof record.state !== "string" || !Object.hasOwn(STATUS_LABELS, record.state) || typeof record.configured !== "boolean"
    || !count(record.limitBytes) || record.limitBytes === 0 || !nullableCount(record.usedBytes) || !nullableCount(record.captures)
    || !timestamp(record.lastTick) || !Array.isArray(record.sources) || record.sources.length > 32) throw new Error("Invalid archive status");
  const ids = new Set<string>();
  const sources = record.sources.map((source: unknown) => {
    if (!source || typeof source !== "object" || Array.isArray(source)) throw new Error("Invalid archive source");
    const row = source as Record<string, unknown>;
    if (!boundedText(row.id, 80) || !/^[a-z0-9][a-z0-9-]*$/.test(row.id) || ids.has(row.id)
      || !boundedText(row.name, 160) || !count(row.intervalMs) || row.intervalMs === 0 || !boundedText(row.state, 32)
      || row.checkedAt !== undefined && !timestamp(row.checkedAt)
      || row.retryAt !== undefined && !timestamp(row.retryAt) || row.attempts !== undefined && !count(row.attempts)) throw new Error("Invalid archive source");
    ids.add(row.id);
    return { id: row.id, name: row.name, intervalMs: row.intervalMs, state: row.state,
      ...(row.checkedAt !== undefined ? { checkedAt: row.checkedAt as number | null } : {}),
      ...(row.retryAt !== undefined ? { retryAt: row.retryAt as number | null } : {}),
      ...(row.attempts !== undefined ? { attempts: row.attempts as number } : {}),
      lastError: typeof row.lastError === 'string' && Object.hasOwn(HOLD_REASONS, row.lastError) ? row.lastError : null };
  });
  // Project only the bounded public status fields; capture bodies remain private.
  return { state: record.state, configured: record.configured, limitBytes: record.limitBytes, usedBytes: record.usedBytes, captures: record.captures, lastTick: record.lastTick, sources };
}
export function HostedSourceStatus() {
  const [status, setStatus] = useState<CaptureStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const request = useRef<AbortController | null>(null);
  const refresh = useCallback(() => {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    const current = () => request.current === controller && !controller.signal.aborted;
    return fetch("/api/source-pipeline/status", { signal: controller.signal, cache: "no-store" })
      .then(response => { if (!response.ok) throw new Error("Archive status unavailable"); return response.json(); })
      .then(value => { const checked = parseCaptureStatus(value); if (current()) setStatus(checked); })
      .catch(() => { if (current()) setFailed(true); })
      .finally(() => { if (current()) { setLoading(false); request.current = null; } });
  }, []);
  // Mounted only inside the source panel; no timer or map render-loop work.
  useEffect(() => { void refresh(); return () => { request.current?.abort(); request.current = null; }; }, [refresh]);
  return <section className="hosted-source-status" aria-label="Saved copies of live sources" aria-busy={loading}>
    <header><strong>Saved copies of live sources</strong><span>{failed ? "Status unavailable" : loading ? "Checking…" : status ? STATUS_LABELS[status.state] : "Status unavailable"}</span></header>
    <p>The site can save its live sources from time to time, so old readings are not lost. A saved copy is not shown until it is checked, and it does not change the live map.</p>
    <p><Link href="/curated">See the saved copies on a map and download them</Link> · <Link href="/data-status">What is stored</Link></p>
    {failed && <p role="status">Archive status could not be verified. {status ? "Showing the last verified response; refresh to check again." : "No totals to show right now."}</p>}
    {status && <><dl><div><dt>Archive limit</dt><dd>{status.limitBytes / 1e9} GB</dd></div><div><dt>Stored</dt><dd>{status.usedBytes === null ? "Not verified" : `${(status.usedBytes / 1e9).toFixed(3)} GB`}</dd></div><div><dt>Captures</dt><dd>{status.captures ?? "Not verified"}</dd></div><div><dt>Last checked</dt><dd>{status.lastTick !== null ? new Date(status.lastTick).toISOString().replace("T", " ").slice(0, 19) + " UTC" : "Not yet recorded"}</dd></div></dl>
      <ul>{status.sources.map(source => <li key={source.id}><strong>{source.name}</strong><span>{source.state === "quarantined" ? "Saved, not checked yet" : source.state === "quarantined-invalid" ? "Saved, but the check found a problem" : source.state === "retry-held" ? "Retry held" : "Nothing saved yet"}</span>
        {source.state === 'quarantined' && <span>Source review and an approved release are still required before public display.</span>}
        {source.state === 'quarantined-invalid' && <span>The problem must be fixed before it is shown.</span>}
        {source.state === 'retry-held' && <><span>{source.lastError ? HOLD_REASONS[source.lastError] : 'The last save did not work. The reason is not known.'}</span>
          <span>{source.attempts !== undefined && source.attempts >= 3 ? 'This save failed three times. It will try again at the next set time.' : source.retryAt ? `Retry eligible after ${new Date(source.retryAt).toISOString()}; it runs only when scheduling and storage permit.` : 'A retry time has not been verified.'}</span></>}
      </li>)}</ul></>}
    <div><button type="button" disabled={loading} onClick={() => { setLoading(true); setFailed(false); void refresh(); }}>{loading ? "Checking…" : "Refresh archive status"}</button></div>
    <p className="source-archive-limitation">Only the sources listed here are saved this way.</p>
  </section>;
}
