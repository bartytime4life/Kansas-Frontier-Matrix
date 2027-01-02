const ORIGINS = new Set(["https://kanplan.ksdot.gov", "https://gis.blm.gov", "https://mesonet.agron.iastate.edu", "https://iem.weather.im", "https://satepsanone.nesdis.noaa.gov", "https://gibs.earthdata.nasa.gov", "https://api.gbif.org", "https://services.arcgis.com", "https://tigerweb.geo.census.gov", "https://tiles.arcgis.com", "https://data.raspberryshake.org", "https://api.waterdata.usgs.gov", "https://ngmdb.usgs.gov", "https://energy.usgs.gov", "https://www.ncei.noaa.gov", "https://elevation.nationalmap.gov", "https://unidata-nexrad-level3.s3.amazonaws.com", "https://unidata-nexrad-level2.s3.amazonaws.com", "https://earthquake.usgs.gov", "https://www.spc.noaa.gov", "https://droughtmonitor.unl.edu", "https://usdmdataservices.unl.edu", "https://www.fema.gov", "https://mapservices.weather.noaa.gov", "https://www.mrlc.gov", "https://nassgeodata.gmu.edu"]);
export async function boundedFetch(url: string, limit: number, options: { timeoutMs?: number; cache?: RequestCache; signal?: AbortSignal } = {}) {
  const parsed = new URL(url);
  if (!ORIGINS.has(parsed.origin) || parsed.username || parsed.password || parsed.hash) throw new Error("Non-allowlisted source.");
  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.throwIfAborted();
  options.signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 18_000);
  let response: Response | undefined, reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const cancelRead = () => { void reader?.cancel().catch(() => undefined); };
  try {
    // Workers implements manual/follow, but rejects redirect:"error" before I/O.
    // Manual keeps redirects inside the same fail-closed source boundary.
    response = await fetch(parsed, { signal: controller.signal, redirect: "manual", cache: options.cache, headers: { "User-Agent": "KansasFrontierMatrixExplorer/1.0" } });
    if (response.status === 204) return { bytes: new Uint8Array(), text: () => "", headers: response.headers };
    if (!response.ok) throw new Error(`Source unavailable (HTTP ${response.status}).`);
    if (!response.body) throw new Error("Source response body was missing.");
    if (Number(response.headers.get("content-length")) > limit) throw new Error("Source exceeded the response budget.");
    reader = response.body.getReader();
    controller.signal.addEventListener("abort", cancelRead, { once: true });
    const chunks: Uint8Array[] = []; let total = 0;
    while (true) {
      controller.signal.throwIfAborted();
      const { value, done } = await reader.read();
      controller.signal.throwIfAborted();
      if (done) break;
      total += value.byteLength;
      if (total > limit) throw new Error("Source exceeded the response budget.");
      chunks.push(value);
    }
    const bytes = new Uint8Array(total); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return { bytes, text: () => new TextDecoder().decode(bytes), headers: response.headers };
  } finally {
    clearTimeout(timer); options.signal?.removeEventListener("abort", abort);
    controller.signal.removeEventListener("abort", cancelRead);
    controller.abort();
    if (reader) { void reader.cancel().catch(() => undefined); reader.releaseLock(); }
    else { void response?.body?.cancel().catch(() => undefined); }
  }
}
export const jsonHeaders = { "Cache-Control": "public, max-age=120", "X-Content-Type-Options": "nosniff" };
