import { boundedFetch } from "../../event-atlas/upstream";
import { CDL_YEARS, cdlValueProviderUrl, inCdlRegion, parseCdlValue, type CdlValue } from "../../../cropland";

export const dynamic = "force-dynamic";
const MAX_BYTES = 64 * 1024;
const CONCURRENCY = 4;
const HISTORY_TIMEOUT_MS = 30_000;
const FRESH_MS = 24 * 60 * 60 * 1000;
const KEPT_POINTS = 200;
const kept = new Map<string, { at: number; body: unknown }>();
const headers = { "Cache-Control": "public, max-age=86400, s-maxage=604800", "X-Content-Type-Options": "nosniff" };
const noStore = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

/**
 * A point's Cropland Data Layer class in every year since 2008, read from
 * CropScape a few at a time within one request deadline. Years that do not
 * finish are marked failed. Complete answers are kept a day for each point.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const rawLon = Number(params.get("lon")), rawLat = Number(params.get("lat"));
  if ([...params.keys()].some(key => key !== "lon" && key !== "lat") || params.get("lon") === null || params.get("lat") === null || !inCdlRegion(rawLon, rawLat))
    return Response.json({ state: "error", message: "Choose a point in or near Kansas." }, { status: 400, headers: noStore });
  const key = `${rawLon.toFixed(5)},${rawLat.toFixed(5)}`;
  const [lon, lat] = key.split(",").map(Number);
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < FRESH_MS) return Response.json(hit.body, { headers });

  const deadline = new AbortController();
  const signal = AbortSignal.any([request.signal, deadline.signal]);
  const { promise: interrupted, resolve: stop } = Promise.withResolvers<void>();
  const onAbort = () => stop();
  signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => deadline.abort(), HISTORY_TIMEOUT_MS);
  // Every reply has one row per year. Interrupted work is unavailable, not absent.
  const years: { year: number; state: "ready" | "none" | "failed"; crop: CdlValue | null }[] =
    CDL_YEARS.map(year => ({ year, state: "failed", crop: null }));
  let next = 0;
  const worker = async () => {
    while (!signal.aborted && next < years.length) {
      const index = next++;
      const { year } = years[index];
      try {
        const response = await boundedFetch(cdlValueProviderUrl(year, lon, lat), MAX_BYTES, { timeoutMs: 15_000, signal });
        if (signal.aborted) return;
        const crop = parseCdlValue(response.text());
        years[index] = { year, state: crop ? "ready" : "none", crop };
      } catch {
        // The year keeps its failed state. Another worker can finish independently.
      }
    }
  };
  try {
    await Promise.race([Promise.all(Array.from({ length: CONCURRENCY }, worker)), interrupted]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
  const body = { lon, lat, retrievedAt: new Date().toISOString(), years: years.reverse() };
  const complete = years.every(year => year.state !== "failed");
  // Only a complete answer is kept so a later request can retry failed years.
  if (complete) {
    if (!kept.has(key) && kept.size >= KEPT_POINTS) kept.delete(kept.keys().next().value!);
    kept.set(key, { at: Date.now(), body });
  }
  return Response.json(body, { headers: complete ? headers : noStore });
}
