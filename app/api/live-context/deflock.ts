import { readBoundedJson } from "../../bounded-json";
import { parseDeflock, DEFLOCK_MAX_RECORDS } from "../../deflock";
import type { OfficialContextPayload } from "../../live-context";

// Fixed statewide query: no client coordinates, arbitrary query, provider URL or OSM user data.
export const DEFLOCK_QUERY = `[out:json][timeout:20][maxsize:8388608];area["ISO3166-2"="US-KS"]["admin_level"="4"]->.ks;.ks out ids;node(area.ks)["man_made"="surveillance"]["surveillance:type"="ALPR"];out body ${DEFLOCK_MAX_RECORDS + 1};`;
// Fixed public Overpass instances, tried in order. The main instance has
// gone unreachable for hours at a time, so one OSM community mirror stands
// behind it. Both serve the same OSM database; every response still passes
// the same strict parser, and the payload names the instance that answered.
export const DEFLOCK_PROVIDERS = Object.freeze([
  "https://overpass-api.de/api/interpreter",
  "https://overpass.openstreetmap.fr/api/interpreter",
]);
const providerUrl = (base: string) => `${base}?${new URLSearchParams({ data: DEFLOCK_QUERY })}`;
export const DEFLOCK_CACHE_MS = 60 * 60_000;
// Each provider gets its own deadline; a whole check stays well under a minute.
export const DEFLOCK_PROVIDER_DEADLINE_MS = 20_000;
// A visitor waits this long for a shared check, then gets the "running now"
// answer while the check carries on. It stays under the browser's 15 s budget.
export const DEFLOCK_VISITOR_WAIT_MS = 10_000;
// Each consecutive failed check (every provider failed) doubles the wait
// before the next attempt, up to 15 minutes. Any success resets it.
const FAILURE_COOLDOWN_MS = 60_000;
const MAX_FAILURE_COOLDOWN_MS = 15 * 60_000;
export const deflockCooldownMs = (failures: number) => Math.min(MAX_FAILURE_COOLDOWN_MS, FAILURE_COOLDOWN_MS * 2 ** Math.max(0, failures - 1));
const errorMessage = (waitMs: number) => `DeFlock / OpenStreetMap reports are unavailable. No camera locations or absence claim can be inferred. Next provider check in about ${Math.max(1, Math.ceil(waitMs / 60_000))} minute${Math.ceil(waitMs / 60_000) > 1 ? "s" : ""}.`;
const recheckMessage = "DeFlock / OpenStreetMap reports are unavailable. No camera locations or absence claim can be inferred. Next provider check is running now; try again in about a minute.";

class ProviderFailure extends Error {}
type FailureLog = (entry: { event: "deflock_provider_failure"; provider: string; reason: string }) => void;
const logFailure: FailureLog = entry => console.warn(JSON.stringify(entry));

/** One bounded shared check per process; cache only the generalized public projection. */
export function createDeflockReader(fetcher: typeof fetch = fetch, clock: () => number = Date.now, log: FailureLog = logFailure) {
  let cached: { at: number; payload: OfficialContextPayload } | null = null;
  let inFlight: Promise<OfficialContextPayload> | null = null;
  let retryAt = 0, failures = 0, preferred = 0;

  async function readProvider(base: string): Promise<OfficialContextPayload> {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), DEFLOCK_PROVIDER_DEADLINE_MS);
    try {
      const response = await fetcher(providerUrl(base), { signal: controller.signal, redirect: "manual", cache: "no-store",
        headers: { Accept: "application/json", "User-Agent": "KansasFrontierMatrix/1.0 (https://kansasfrontiermatrix.com)" } });
      if (!response.ok) {
        void response.body?.cancel().catch(() => undefined);
        throw new ProviderFailure(`status ${response.status}`);
      }
      let raw: unknown;
      try { raw = await readBoundedJson(response, 2 * 1024 * 1024, controller.signal); }
      catch (error) { if (controller.signal.aborted) throw error; throw new ProviderFailure("unreadable response"); }
      let payload: OfficialContextPayload;
      try { payload = parseDeflock(raw, new Date(clock())); } catch { throw new ProviderFailure("invalid response"); }
      return { ...payload, source: `${payload.source} · ${new URL(base).host}` };
    } catch (error) {
      // Only a fixed reason class is logged: never a provider body or message.
      log({ event: "deflock_provider_failure", provider: new URL(base).host,
        reason: error instanceof ProviderFailure ? error.message : controller.signal.aborted ? "timeout" : "network" });
      throw error;
    } finally { clearTimeout(timer); }
  }

  async function check(): Promise<OfficialContextPayload> {
    // Start with the provider that last answered, so a dead main instance
    // costs one failed request per outage instead of one per refresh.
    for (let step = 0; step < DEFLOCK_PROVIDERS.length; step++) {
      const index = (preferred + step) % DEFLOCK_PROVIDERS.length;
      try {
        const payload = await readProvider(DEFLOCK_PROVIDERS[index]);
        cached = { at: clock(), payload }; retryAt = 0; failures = 0; preferred = index;
        return payload;
      } catch { /* logged; try the next provider */ }
    }
    cached = null; failures++;
    const wait = deflockCooldownMs(failures); retryAt = clock() + wait;
    throw new Error(errorMessage(wait));
  }

  return async function readDeflock(): Promise<OfficialContextPayload> {
    const now = clock();
    if (cached && now >= cached.at && now - cached.at < DEFLOCK_CACHE_MS) return cached.payload;
    // Expired data is withheld: cold, expired and recovery reads all join one shared check.
    if (!inFlight) {
      if (now < retryAt) throw new Error(errorMessage(retryAt - now));
      // Reserve the shared slot before calling a fetcher that could throw synchronously.
      const attempt = Promise.resolve().then(check).finally(() => { inFlight = null; });
      void attempt.catch(() => {});
      inFlight = attempt;
    }
    // A visitor waits a bounded time for the shared check; the check itself
    // never depends on the visitor and keeps running after the wait ends.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([inFlight, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(recheckMessage)), DEFLOCK_VISITOR_WAIT_MS); })]);
    } finally { clearTimeout(timer); }
  };
}
export const readDeflock = createDeflockReader();
