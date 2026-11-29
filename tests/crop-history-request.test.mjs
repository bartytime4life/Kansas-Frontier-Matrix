import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function compile(path, rewrite = source => source) {
  const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(rewrite(source), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`;
}

const upstream = await compile("app/api/event-atlas/upstream.ts");
const cropland = await compile("app/cropland.ts");
const { CDL_YEARS, cdlValueProviderUrl } = await import(cropland);
const { GET } = await import(await compile("app/api/cropland/history/route.ts", source => source
  .replace('from "../../event-atlas/upstream"', `from "${upstream}"`)
  .replace('from "../../../cropland"', `from "${cropland}"`)));

const origin = "https://kfm.test/api/cropland/history";
const corn = () => new Response('{value: 1, category: "Corn", color: "#FFD300"}');
const waitForAbort = signal => new Promise((_, reject) => {
  if (signal.aborted) reject(signal.reason);
  else signal.addEventListener("abort", () => reject(signal.reason), { once: true });
});

function mockFetch(t, fetcher) {
  const original = globalThis.fetch;
  globalThis.fetch = fetcher;
  t.after(() => { globalThis.fetch = original; });
}

test("one complete history samples, echoes, and caches the same rounded point", async t => {
  const providerCalls = [];
  mockFetch(t, async url => {
    providerCalls.push(String(url));
    return corn();
  });

  const first = await GET(new Request(`${origin}?lon=-100.123454&lat=38.654324`));
  const body = await first.json();
  assert.equal(body.lon, -100.12345);
  assert.equal(body.lat, 38.65432);
  assert.deepEqual(providerCalls, CDL_YEARS.map(year => cdlValueProviderUrl(year, body.lon, body.lat)));
  assert.match(first.headers.get("cache-control"), /^public\b/);
  const samePoint = await GET(new Request(`${origin}?lon=-100.123451&lat=38.654321`));
  assert.deepEqual(await samePoint.json(), body);
  assert.equal(providerCalls.length, CDL_YEARS.length, "a complete result is reused");
});

test("the aggregate deadline ends the queued history and retains a qualified completed year", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const pending = [];
  const until = async predicate => {
    for (let n = 0; n < 100 && !predicate(); n++) await Promise.resolve();
    assert.ok(predicate(), "expected the provider wave to start");
  };
  mockFetch(t, async (url, { signal }) => {
    const year = Number(new URL(url).searchParams.get("year"));
    pending.push({ year, signal });
    if (year === CDL_YEARS[8]) return new Promise(() => {});
    return year === CDL_YEARS[0] ? corn() : waitForAbort(signal);
  });

  const request = GET(new Request(`${origin}?lon=-101.34567&lat=39.12345`));
  await until(() => pending.length === 5);
  assert.equal(pending.filter(({ year, signal }) => year !== CDL_YEARS[0] && !signal.aborted).length, 4);
  t.mock.timers.tick(15_000);
  await until(() => pending.length === 9);
  assert.ok(pending.slice(1, 5).every(({ signal }) => signal.aborted), "per-provider cap is retained");
  t.mock.timers.tick(15_000);

  const response = await request;
  assert.equal(response.headers.get("cache-control"), "no-store");
  const { years } = await response.json();
  assert.deepEqual(years.map(({ year }) => year), [...CDL_YEARS].reverse());
  assert.equal(years.at(-1).state, "ready");
  assert.ok(years.slice(0, -1).every(({ state, crop }) => state === "failed" && crop === null));
  assert.equal(pending.length, 9, "the aggregate deadline prevents a later wave");
  assert.ok(pending.slice(1).every(({ signal }) => signal.aborted));

  let retries = 0;
  globalThis.fetch = async () => { retries++; return corn(); };
  const retry = await GET(new Request(`${origin}?lon=-101.34567&lat=39.12345`));
  assert.equal(retries, CDL_YEARS.length, "an interrupted reply was not retained");
  assert.match(retry.headers.get("cache-control"), /^public\b/);
});

test("an abort on the Web Request stops in-flight reads and skips unstarted years", async t => {
  const controller = new AbortController();
  const pending = [];
  mockFetch(t, async (_url, { signal }) => {
    pending.push(signal);
    return waitForAbort(signal);
  });

  const request = GET(new Request(`${origin}?lon=-97.12345&lat=38.34567`, { signal: controller.signal }));
  assert.equal(pending.length, 4);
  controller.abort();
  const response = await request;
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(pending.length, 4);
  assert.ok(pending.every(signal => signal.aborted));
  const { years } = await response.json();
  assert.deepEqual(years, [...CDL_YEARS].reverse().map(year => ({ year, state: "failed", crop: null })));
});
