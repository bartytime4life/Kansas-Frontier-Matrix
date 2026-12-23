import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';

async function compile(file, deps = {}) {
  const exports = {};
  new Function('exports', 'require', ts.transpileModule(await readFile(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(exports, name => {
    if (name in deps) return deps[name]; throw new Error(`Unexpected import ${name}`);
  }); return exports;
}
const d = await compile('app/deflock.ts');
const bounded = await compile('app/bounded-json.ts');
const reader = await compile('app/api/live-context/deflock.ts', { '../../bounded-json': bounded, '../../deflock': d });
const now = new Date('2026-10-28T18:00:00Z');
// Synthetic points: not a real camera inventory.
const node = (id, lon = -97.37123, lat = 37.67123) => ({ type: 'node', id, lon, lat, tags: { man_made: 'surveillance', 'surveillance:type': 'ALPR', operator: 'SHOULD_NOT_LEAVE_ADAPTER', image: 'https://untrusted.invalid/image', direction: '90', note: '<script>alert(1)</script>' } });
const raw = (nodes = [node(1), node(2, -97.36123)]) => ({ osm3s: { timestamp_osm_base: '2026-10-28T17:00:00Z' }, elements: [{ type: 'area', id: 3600161161 }, ...nodes] });
const settle = () => new Promise(resolve => setImmediate(resolve));
const checking = /Next provider check is running now/;

test('generalization preserves counts and stable cells while dropping exact positions, IDs and every tag', () => {
  const result = d.parseDeflock(raw(), now);
  assert.equal(result.state, 'ready'); assert.equal(result.featureCount, 1);
  const [f] = result.data.features;
  assert.equal(f.properties.reportCount, 2);
  assert.deepEqual(f.geometry.coordinates, [[[-97.4, 37.65], [-97.35, 37.65], [-97.35, 37.7], [-97.4, 37.7], [-97.4, 37.65]]]);
  assert.equal(f.properties.evidenceRole, 'EXTERNAL_CONTEXT_ONLY');
  assert.equal(f.properties.license, 'https://opendatacommons.org/licenses/odbl/1-0/');
  for (const forbidden of ['-97.37123', '37.67123', 'SHOULD_NOT_LEAVE_ADAPTER', 'untrusted.invalid', '<script>', 'direction', 'osmId']) assert.ok(!JSON.stringify(result).includes(forbidden), forbidden);
  assert.deepEqual(d.parseDeflock(raw(raw().elements.slice(1).reverse()), now).data, result.data);
  assert.notEqual(result.upstreamUpdatedAt, result.retrievedAt);
  assert.match(result.limitation, /not installation, observation or verification time/);
});

test('empty is distinct from missing area, upstream error, ambiguous source, malformed time and over-cap response', () => {
  assert.equal(d.parseDeflock(raw([]), now).state, 'empty');
  for (const bad of [null, { elements: [] }, { ...raw(), remark: 'runtime error: timed out' }, { ...raw(), elements: [] },
    raw([{ type: 'area', id: 3 }]), { ...raw(), osm3s: { timestamp_osm_base: 'tomorrow' } },
    { ...raw(), osm3s: { timestamp_osm_base: '2027-01-01T00:00:00Z' } }, raw(Array.from({ length: 5001 }, (_, i) => node(i + 1))), raw([node(1), node(1)])]) assert.throws(() => d.parseDeflock(bad, now));
});

test('invalid, non-ALPR, out-of-bounds and inactive-tagged reports are visibly withheld', () => {
  const result = d.parseDeflock(raw([node(1), node(2, -120), node(3, NaN), { ...node(4), tags: { ...node(4).tags, disused: 'yes' } },
    { ...node(5), tags: { man_made: 'surveillance', 'surveillance:type': 'camera' } }, { ...node(6), lat: '37.6' }]), now);
  assert.equal(result.state, 'partial'); assert.equal(result.data.features[0].properties.reportCount, 1);
  assert.match(result.limitation, /5 invalid, out-of-scope or inactive-tagged records withheld/);
});

const MAIN = 'https://overpass-api.de', MIRROR = 'https://overpass.openstreetmap.fr';
const quiet = () => {};

test('the one-hour cache preserves provenance, and an expired snapshot is withheld until one shared refresh succeeds', async () => {
  let time = now.getTime(), calls = 0, fail = false;
  const origins = [];
  const read = reader.createDeflockReader(async (url, options) => {
    calls++; origins.push(new URL(url).origin); assert.equal(options.redirect, 'manual');
    assert.match(new URL(url).searchParams.get('data'), /"ISO3166-2"="US-KS"/);
    assert.match(new URL(url).searchParams.get('data'), /out body 5001/);
    if (fail) throw new Error('secret provider failure');
    return Response.json(raw());
  }, () => time, quiet);
  const first = await read();
  assert.equal(first.state, 'ready', 'a cold read waits for a quick shared check');
  assert.deepEqual(origins, [MAIN]);
  assert.notEqual(first.retrievedAt, first.upstreamUpdatedAt);
  assert.match(first.source, /OpenStreetMap contributors.*ODbL.*overpass-api\.de$/);
  time += 3_599_999; assert.equal(await read(), first); assert.equal(calls, 1);
  time++; fail = true;
  const refreshes = await Promise.allSettled(Array.from({ length: 25 }, () => read()));
  for (const result of refreshes) {
    assert.equal(result.status, 'rejected', 'expired data is withheld');
    assert.match(result.reason.message, /unavailable.*about 1 minute\./);
    assert.ok(!result.reason.message.includes('secret'));
  }
  assert.equal(calls, 3, 'one shared refresh tried each provider once');
  await assert.rejects(read(), /about 1 minute\./); assert.equal(calls, 3, 'failure cooldown prevents a request storm');
  time += 60_000; fail = false;
  const recovered = await read();
  assert.notEqual(recovered.retrievedAt, first.retrievedAt);
  assert.equal(recovered.upstreamUpdatedAt, first.upstreamUpdatedAt);
  assert.equal(calls, 4);
});

test('a failing main instance falls back to the OSM France mirror, which then goes first until it fails', async () => {
  let time = now.getTime(), down = new Set([MAIN]);
  const origins = [], logged = [];
  const read = reader.createDeflockReader(async url => {
    const origin = new URL(url).origin; origins.push(origin);
    return down.has(origin) ? new Response('secret upstream page', { status: 504 }) : Response.json(raw());
  }, () => time, entry => logged.push(entry));
  const first = await read();
  assert.deepEqual(origins, [MAIN, MIRROR]);
  assert.equal(first.state, 'ready');
  assert.match(first.source, /· overpass\.openstreetmap\.fr$/);
  assert.deepEqual(logged, [{ event: 'deflock_provider_failure', provider: 'overpass-api.de', reason: 'status 504' }]);
  time += 3_600_000;
  await read();
  assert.deepEqual(origins.slice(2), [MIRROR], 'the provider that answered last goes first');
  time += 3_600_000; down = new Set([MIRROR]);
  const back = await read();
  assert.deepEqual(origins.slice(3), [MIRROR, MAIN]);
  assert.match(back.source, /· overpass-api\.de$/);
  assert.ok(!JSON.stringify(logged).includes('secret'), 'only a fixed reason class is logged');
  assert.deepEqual(reader.DEFLOCK_PROVIDERS, [`${MAIN}/api/interpreter`, `${MIRROR}/api/interpreter`]);
});

test('redirects, failed status, declared oversize, streamed oversize and malformed responses fail closed at every provider', async () => {
  for (const make of [() => new Response('', { status: 302, headers: { location: 'http://127.0.0.1/' } }), () => new Response('', { status: 429 }),
    () => new Response('{}', { headers: { 'content-length': String(2 * 1024 * 1024 + 1) } }), () => new Response(' '.repeat(2 * 1024 * 1024 + 1)),
    () => new Response('{'), () => Response.json({ elements: [] })]) {
    let calls = 0;
    const read = reader.createDeflockReader(async () => { calls++; return make(); }, () => now.getTime(), quiet);
    await assert.rejects(read(), /about 1 minute\./);
    assert.equal(calls, 2);
    await assert.rejects(read(), /about 1 minute\./);
    assert.equal(calls, 2);
  }
});

async function compileLiveContext(readDeflock) {
  return compile('app/api/live-context/route.ts', { '../../wind-turbines': {}, '../../county-alerts': {}, './kdot-bridges': { isBridgeFeed: () => false, kdotBridges: {} }, '../../wiha-public-record': await compile('app/wiha-public-record.ts'), '../../trail-place-record': await compile('app/trail-place-record.ts'),
    './civic-history':{readCivicHistory:async()=>{throw new Error('No historical fixture');}},'../../civic-history':{civicCongressForDay:day=>day>='1861-01-29'&&day<'2027-01-03'?119:null},'./civic-districts': { readCivicDistricts: async () => { throw new Error('Unexpected civic read'); } },
    './deflock': { readDeflock },
    'cloudflare:workers': { env: {} }, 'next/server': { NextResponse: Response }, '../../bounded-json': bounded,
    '../../event-atlas': { eventDay: value => /^\d{4}-\d{2}-\d{2}$/.test(value) }, '../event-atlas/upstream': {}, '../../county-baseline': {}, '../../fema-declarations': {}, '@mapbox/vector-tile': {}, pbf: {},
  });
}
const req = (query = 'feed=deflock-alpr', signal = new AbortController().signal) => ({ nextUrl: new URL(`https://kfm.invalid/api/live-context?${query}`), signal });

test('the existing route exposes only the fixed current feed, with no coordinates, arbitrary queries or historical dates', async () => {
  let calls = 0;
  const route = await compileLiveContext(async () => { calls++; return d.parseDeflock(raw(), now); });
  for (const query of ['feed=deflock-alpr&url=https://evil.invalid', 'feed=deflock-alpr&longitude=-97', 'feed=deflock-alpr&day=2026-10-01', 'feed=deflock-alpr&feed=deflock-alpr', 'feed=deflock-alpr&data=anything']) assert.equal((await route.GET(req(query))).status, 400);
  assert.equal(calls, 0);
  const response = await route.GET(req('feed=deflock-alpr'));
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await response.json()).feed, 'deflock-alpr'); assert.equal(calls, 1);
});

test('cold route reads wait at most ten seconds for one shared check, then answer 503 while it carries on', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0, providerSignal;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const route = await compileLiveContext(reader.createDeflockReader(async (_, { signal }) => {
    calls++;
    providerSignal = signal;
    await gate;
    return Response.json(raw([]));
  }, () => now.getTime(), quiet));
  assert.equal(calls, 0, 'a fresh reader stays idle without demand');
  const visitor = new AbortController();
  const requests = [route.GET(req(undefined, visitor.signal)), ...Array.from({ length: 24 }, () => route.GET(req()))];
  try {
    await settle();
    assert.equal(calls, 1);
    t.mock.timers.tick(9_999);
    assert.equal(await Promise.race([Promise.all(requests), settle().then(() => null)]), null, 'visitors wait for the check');
    t.mock.timers.tick(1);
    const responses = await Promise.race([Promise.all(requests), settle().then(() => null)]);
    assert.ok(responses, 'every response completes while the provider is held');
    assert.equal(calls, 1);
    visitor.abort();
    assert.equal(providerSignal.aborted, false, 'the provider check outlives the browser consumer');
    for (const response of responses) {
      assert.equal(response.status, 503);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal(response.headers.get('x-kfm-context-state'), 'error');
      const body = await response.json();
      assert.equal(body.state, 'error');
      assert.match(body.error, /No camera locations or absence claim can be inferred/);
      assert.match(body.error, checking);
      assert.equal(body.data, undefined);
    }
  } finally {
    release();
    await Promise.all(requests);
  }
  await settle();
  const recovered = await route.GET(req());
  assert.equal(recovered.status, 200);
  const body = await recovered.json();
  assert.equal(body.state, 'empty');
  assert.equal(body.featureCount, 0);
  assert.equal(calls, 1);
});

const modules = new Map();
async function moduleUrl(file) {
  file = path.resolve(file); if (modules.has(file)) return modules.get(file);
  let js = ts.transpileModule(await readFile(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const match of [...js.matchAll(/from ["'](\.[^"']+)["']/g)]) js = js.replace(match[0], `from ${JSON.stringify(await moduleUrl(path.resolve(path.dirname(file), match[1]) + '.ts'))}`);
  const url = `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`; modules.set(file, url); return url;
}
const context = await import(await moduleUrl('app/live-context.ts'));
const workspaces = await import(await moduleUrl('app/layer-workspaces.ts'));
const maps = await import(await moduleUrl('app/category-maps.ts'));
test('transport search finds DeFlock, starter maps leave it off, and historical frames suppress it', () => {
  assert.equal(context.defaultOfficialContextVisibility()['deflock-alpr'], false);
  assert.ok(!maps.categoryMap('transport').starters.includes('deflock-alpr'));
  assert.deepEqual(workspaces.filterOfficialSources(context.OFFICIAL_CONTEXT_SOURCES, 'transport', 'deflock').map(s => s.id), ['deflock-alpr']);
  assert.deepEqual(context.OFFICIAL_CONTEXT_TEMPORAL_SUPPORT['deflock-alpr'].supportedFrames, [context.OFFICIAL_CONTEXT_PRESENT_FRAME]);
});

test('map cells and counts restore after style replacement, respect hide/opacity and validate as MapLibre styles', async () => {
  const make = () => {
    const sources = new Map(), layers = new Map();
    const map = { getSource: id => sources.get(id), getLayer: id => layers.get(id), getStyle: () => ({ layers: [...layers.values()] }), getProjection: () => ({ type: 'mercator' }),
      addSource(id, spec) { sources.set(id, { ...spec, setData(data) { this.data = data; } }); }, addLayer(l) { layers.set(l.id, structuredClone(l)); },
      moveLayer(id) { const l = layers.get(id); layers.delete(id); layers.set(id, l); },
      getLayoutProperty: (id, key) => layers.get(id)?.layout?.[key], getPaintProperty: (id, key) => layers.get(id)?.paint?.[key],
      setLayoutProperty(id, key, v) { const l = layers.get(id); l.layout = { ...l.layout, [key]: v }; }, setPaintProperty(id, key, v) { const l = layers.get(id); l.paint = { ...l.paint, [key]: v }; } };
    return { map, sources, layers };
  };
  const vis = Object.fromEntries(context.OFFICIAL_CONTEXT_SOURCES.map(s => [s.id, false]));
  const opacity = context.defaultOfficialContextOpacity(), payload = d.parseDeflock(raw(), now);
  const h = make(); context.applyOfficialContextState(h.map, vis, opacity, {});
  assert.ok(!h.sources.has('external-deflock-alpr'), 'off creates no source');
  vis['deflock-alpr'] = true; opacity['deflock-alpr'] = 0.4;
  const { validateStyleMin } = await import('@maplibre/maplibre-gl-style-spec');
  for (const harness of [h, make()]) {
    context.applyOfficialContextState(harness.map, vis, opacity, { 'deflock-alpr': payload });
    const layers = [...harness.layers.values()].filter(l => l.source === 'external-deflock-alpr');
    assert.equal(layers.length, 3); assert.equal(layers.find(l => l.type === 'fill').paint['fill-opacity'], 0.4);
    assert.deepEqual(validateStyleMin({ version: 8, glyphs: 'https://example.invalid/{fontstack}/{range}.pbf', sources: { 'external-deflock-alpr': { type: 'geojson', data: payload.data } }, layers }).map(e => e.message), []);
    context.applyOfficialContextState(harness.map, { ...vis, 'deflock-alpr': false }, opacity, { 'deflock-alpr': payload });
    for (const l of layers) assert.equal(harness.layers.get(l.id).layout.visibility, 'none');
    context.clearOfficialContextFeed(harness.map, 'deflock-alpr'); assert.equal(harness.sources.get('external-deflock-alpr').data.features.length, 0);
  }
});

test('repeated failed checks back off up to 15 minutes, answer instantly meanwhile, and reset after success', async () => {
  let time = now.getTime(), calls = 0, fail = true;
  const read = reader.createDeflockReader(() => {
    calls++;
    if (fail && calls === 1) throw new Error('synchronous provider failure');
    if (fail) return Promise.reject(new Error('down'));
    return Promise.resolve(Response.json(raw()));
  }, () => time, quiet);
  const minutes = [1, 2, 4, 8, 15, 15];
  for (const [index, wait] of minutes.entries()) {
    await assert.rejects(read(), new RegExp(`about ${wait} minute`));
    assert.equal(calls, 2 * (index + 1), 'each check tries both providers once');
    time += wait * 60_000 - 1;
    await assert.rejects(read(), /about 1 minute\./);
    assert.equal(calls, 2 * (index + 1), 'cooldown prevents provider calls up to its boundary');
    time++;
    await settle();
    assert.equal(calls, 2 * (index + 1), 'an idle reader does not schedule a new attempt');
  }
  fail = false;
  assert.equal((await read()).feed, 'deflock-alpr');
  assert.equal(calls, 13);
  time += 3_600_000;
  fail = true;
  await assert.rejects(read(), /about 1 minute\./);
  assert.equal(calls, 15, 'success reset the backoff');
});

for (const stage of ['headers', 'body']) {
  test(`a stalled ${stage} read is aborted at 20 seconds per provider, and visitors wait at most 10`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let time = now.getTime();
    const signals = [], cancelled = [], logged = [];
    const read = reader.createDeflockReader((url, { signal }) => {
      signals.push(signal);
      if (stage === 'headers') return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
      return Promise.resolve(new Response(new ReadableStream({ cancel() { cancelled.push(new URL(url).origin); } })));
    }, () => time, entry => logged.push(entry));
    const tick = async ms => { time += ms; t.mock.timers.tick(ms); await settle(); };
    const first = assert.rejects(read(), checking);
    await settle();
    await tick(10_000);
    await first;
    assert.equal(signals.length, 1); assert.equal(signals[0].aborted, false, 'the check outlives the visitor wait');
    const second = assert.rejects(read(), checking);
    await settle();
    assert.equal(signals.length, 1, 'a later visitor joins the same check');
    await tick(9_999);
    assert.equal(signals[0].aborted, false);
    await tick(1);
    await second;
    assert.equal(signals[0].aborted, true);
    assert.equal(signals.length, 2, 'the mirror is tried next');
    await tick(20_000);
    assert.equal(signals[1].aborted, true);
    if (stage === 'body') assert.deepEqual(cancelled, [MAIN, MIRROR]);
    assert.deepEqual(logged.map(entry => [entry.provider, entry.reason]), [['overpass-api.de', 'timeout'], ['overpass.openstreetmap.fr', 'timeout']]);
    await assert.rejects(read(), /about 1 minute\./);
    time += 59_999;
    await assert.rejects(read(), /about 1 minute\./);
    assert.equal(signals.length, 2);
  });
}
