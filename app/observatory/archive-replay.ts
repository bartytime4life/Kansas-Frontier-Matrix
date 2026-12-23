import { overlaps, readKansas, type RadarSite, type WindowUTC } from "./kansas-volume.ts";

export type Sample = {
  sha: string; url: string; start: string; elapsed: number;
  bytes: number; sweeps: number; gates: number;
};

export function eligibleScans(rows: Sample[], site: string, review?: WindowUTC) {
  if (!review) return [];
  return rows.filter(row => {
    const first = Date.parse(row.start);
    return row.url.includes("/" + site + "/") && overlaps(review, site, first, first + row.elapsed);
  }).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

export class ArchiveMissing extends Error {}

export async function retrieveScan(row: Sample, station: RadarSite, review: WindowUTC, signal: AbortSignal,
  progress: (value: string) => void) {
  if (!eligibleScans([row], station.site, review).length) throw Error("Outside selection");
  const timeout = AbortSignal.timeout(60000);
  const transfer = AbortSignal.any([signal, timeout]);
  const response = await fetch("/api/event-atlas/radar-volume?sha=" + row.sha, {
    signal: transfer, redirect: "error", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
  });
  if (response.status !== 200 || !response.body || response.headers.get("content-type")?.split(";")[0] !== "application/octet-stream") {
    await response.body?.cancel();
    if (response.status === 404) throw new ArchiveMissing();
    throw Error("Archive unavailable");
  }
  const reader = response.body.getReader();
  const bytes = new Uint8Array(row.bytes);
  let used = 0, percent = -1;
  try {
    for (;;) {
      const {value, done} = await reader.read();
      transfer.throwIfAborted();
      if (done) break;
      bytes.set(value, used);
      used += value.length;
      const next = Math.floor(used / row.bytes * 100);
      if (next !== percent) progress("Receiving " + station.site + " · " + (percent = next) + "%");
    }
  } finally {
    await reader.cancel();
  }
  if (used !== row.bytes) throw Error("Incomplete transfer");
  progress("Checking SHA-256 and decoding " + station.site + "…");
  const result = await readKansas(new Blob([bytes]), station, review, signal, [row], row.sha);
  signal.throwIfAborted();
  if (result.fingerprint !== row.sha || result.start !== Date.parse(row.start) || result.elapsed !== row.elapsed ||
      result.elevations.length !== row.sweeps || result.gates.length !== row.gates * 6) throw Error("Unexpected radar measurements");
  return result;
}
