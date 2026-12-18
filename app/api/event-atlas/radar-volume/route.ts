import samples from "../../../observatory/storm-samples.json";
import { boundedFetch } from "../upstream";

export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "private, no-store, no-transform",
  "X-Content-Type-Options": "nosniff",
  "X-KFM-Evidence-Role": "EXTERNAL_CONTEXT_ONLY",
};
const unavailable = (status: number) => new Response(null, { status, headers });
let active = 0;

// The client supplies only an identity. Never forward coordinates, an event ID or a caller's URL.
export async function GET(request: Request) {
  if (request.method !== "GET") return unavailable(405);
  const params = new URL(request.url).searchParams;
  const row = samples.find(s => s.sha === params.get("sha"));
  if (params.size !== 1 || !row || !/^https:\/\/unidata-nexrad-level2\.s3\.amazonaws\.com\/\d{4}\/\d{2}\/\d{2}\/(KICT|KDDC|KGLD|KTWX)\/\1\d{8}_\d{6}_V06(?:\.gz)?$/.test(row.url)
      || !Number.isSafeInteger(row.bytes) || row.bytes < 1 || row.bytes > 20 * 1024 * 1024) return unavailable(404);
  if (active >= 2) return unavailable(503);
  active++;
  try {
    const { bytes } = await boundedFetch(row.url, row.bytes, {
      signal: request.signal, timeoutMs: 45000, cache: "no-store",
    });
    if (bytes.length !== row.bytes) return unavailable(502);
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    if (Array.from(hash, b => b.toString(16).padStart(2, "0")).join("") !== row.sha) return unavailable(502);
    request.signal.throwIfAborted();
    return new Response(bytes, { headers: { ...headers, "Content-Type": "application/octet-stream" } });
  } catch {
    return unavailable(502);
  } finally {
    active--;
  }
}
