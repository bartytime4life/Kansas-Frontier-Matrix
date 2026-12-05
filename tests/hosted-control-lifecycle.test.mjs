import assert from 'node:assert/strict';
import test from 'node:test';
import * as aviation from '../app/aviation-session.mjs';
import { componentHarness, findNode, settle } from './component-harness.mjs';

const text = node => node == null || typeof node === 'boolean' ? '' : typeof node !== 'object' ? String(node)
  : [node.props?.children].flat(Infinity).map(text).join(' ').replace(/\s+/g, ' ');
const button = (tree, label) => findNode(tree, node => node.type === 'button' && text(node) === label);

test('aviation context changes retire the old read and never revive its busy state or answer', async t => {
  const calls = [];
  const h = await componentHarness('app/aviation-control.tsx', { './aviation-session.mjs': aviation }, {
    URLSearchParams, fetch: (url, options) => new Promise(resolve => calls.push({ url, options, resolve })),
  });
  t.after(() => h.dispose());
  let props = { contextKey: 'first' };
  const draw = (commit = true) => { const tree = h.render(h.exports.AviationControl, props); if (commit) h.commit(); return tree; };
  let tree = draw();
  findNode(tree, node => node.type === 'input').props.onChange({ target: { value: 'SALINE' } });
  findNode(tree, node => node.type === 'select').props.onChange({ target: { value: '2026-10-01' } });
  button(draw(), 'Check availability').props.onClick();
  assert.equal(button(draw(), 'Check availability').props.disabled, true);
  props = { contextKey: 'second' }; tree = draw(false);
  assert.equal(button(tree, 'Check availability').props.disabled, false, 'the new context renders settled before passive cleanup');
  assert.match(text(tree), /Map context changed/);
  assert.equal(findNode(tree, node => node.type === 'input').props.value, 'SALINE');
  assert.equal(findNode(tree, node => node.type === 'select').props.value, '2026-10-01');
  h.commit(); assert.equal(calls[0].options.signal.aborted, true);
  button(draw(), 'Check availability').props.onClick();
  calls[0].resolve({ json: async () => ({ envelope: { reason_code: 'AVIATION_RELEASE_PROFILE_REQUIRED' } }) });
  await settle();
  assert.equal(button(draw(), 'Check availability').props.disabled, true, 'retired completion cannot settle the replacement read');
  props = { contextKey: 'first' }; tree = draw();
  assert.equal(button(tree, 'Check availability').props.disabled, false, 'returning to the same context starts a new session');
  assert.match(text(tree), /Map context changed/);
  assert.equal(calls[1].options.signal.aborted, true);
  calls[1].resolve({ json: async () => ({}) }); await settle();
  assert.match(text(draw()), /Map context changed/);
});

test('closing aviation controls cancels the read and ordinary retry still settles as held', async t => {
  const calls = [];
  const h = await componentHarness('app/aviation-control.tsx', { './aviation-session.mjs': aviation }, {
    URLSearchParams, fetch: (url, options) => new Promise(resolve => calls.push({ url, options, resolve })),
  });
  t.after(() => h.dispose());
  const draw = () => { const tree = h.render(h.exports.AviationControl, { contextKey: 'same' }); h.commit(); return tree; };
  button(draw(), 'Check availability').props.onClick();
  draw().props.onToggle({ currentTarget: { open: false } });
  assert.equal(calls[0].options.signal.aborted, true);
  calls[0].resolve({ json: async () => ({}) }); await settle();
  assert.match(text(draw()), /Selection changed/);
  button(draw(), 'Check availability').props.onClick();
  calls[1].resolve({ json: async () => ({ envelope: { reason_code: 'AVIATION_RELEASE_PROFILE_REQUIRED' } }) });
  await settle(); assert.match(text(draw()), /No reviewed FAA aviation release/);
  assert.equal(button(draw(), 'Check availability').props.disabled, false);
});

async function geologyFixture(t) {
  const sources = new Map(), layers = new Map(), listeners = new Map(), workers = [];
  let west = -99.6;
  const map = {
    getCenter: () => ({ lng: west + 0.1, lat: 38.8 }),
    getBounds: () => ({ getWest: () => west, getEast: () => west + 0.2, getSouth: () => 38.7, getNorth: () => 38.9 }),
    getCanvas: () => ({ clientWidth: 1000, clientHeight: 700 }),
    project: ([x, y]) => ({ x, y }), unproject: ([lng, lat]) => ({ lng, lat }),
    isStyleLoaded: () => true, getZoom: () => 10,
    on: (kind, fn) => { const group = listeners.get(kind) ?? new Set(); group.add(fn); listeners.set(kind, group); },
    off: (kind, fn) => listeners.get(kind)?.delete(fn),
    getLayer: id => layers.get(id), addLayer: layer => layers.set(layer.id, layer), removeLayer: id => layers.delete(id),
    getSource: id => sources.get(id),
    addSource(id, source) { sources.set(id, { data: source.data, setData(data) { this.data = data; } }); },
    removeSource: id => sources.delete(id),
  };
  const h = await componentHarness('app/geology-point-explorer.tsx', {
    './bounded-json': { readBoundedJson: r => r.json() },
    './subsurface-workers': { startSubsurfaceWorker: () => {
      const worker = { requests: [], terminated: 0, postMessage(value) { this.requests.push(value); }, terminate() { this.terminated++; } };
      workers.push(worker); return worker;
    } },
    './underground-resources-model': { MINE_OPERATIONS: ['surface', 'underground', 'solution', 'unspecified'], RESOURCE_SOURCES: {} },
    './geology-resource-grid': { geologyResourceCells: () => [], layoutResourceGroups: groups => groups },
    './geology-layer-controls': { GeologyLayerControls: () => null },
    './geology-point-explorer.module.css': { default: new Proxy({}, { get: (_, key) => String(key) }) },
  }, { URLSearchParams, queueMicrotask, fetch: () => assert.fail('hidden resource layers must not request provider data') });
  t.after(() => h.dispose());
  const props = { map, enabled: true, redacted: false, monitoringVisible: false, pickingEnabled: () => true,
    visibility: { well: true, core: false, oilgas: false, minerals: false }, onVisibility() {},
    mineVisibility: { surface: true, underground: true, solution: true, unspecified: true }, onMineVisibility() {},
    earthquakeMode: 'off', onEarthquakeMode() {}, onUnderground() {}, dockOpen: false };
  const draw = () => { const tree = h.render(h.exports.default, props); h.commit(); return tree; };
  draw(); draw(); await settle(); draw();
  const ids = () => [...sources.values()].flatMap(source => source.data.features.map(feature => feature.properties.id));
  const reply = (worker, data) => worker.onmessage({ data: { id: worker.requests.at(-1).id, kind: 'geology-points', ...data } });
  const move = value => { west = value; for (const fn of listeners.get('moveend') ?? []) fn(); };
  return { h, props, draw, workers, ids, reply, move };
}
const well = { id: 'wwc5-one', kind: 'well', tileId: 'fixture', county: 'Saline', coordinates: [-99.5, 38.8] };

test('a failed replacement geology query cannot relabel hidden well points as enabled core results', async t => {
  const f = await geologyFixture(t), worker = f.workers[0];
  f.reply(worker, { total: 1, wells: 1, cores: 0, points: [well], clusters: [] }); f.draw();
  assert.deepEqual(f.ids(), ['wwc5-one']);
  f.props.visibility = { ...f.props.visibility, well: false, core: true }; f.draw();
  assert.deepEqual(f.ids(), []);
  f.reply(worker, { error: 'fixture unavailable' }); const tree = f.draw();
  assert.deepEqual(f.ids(), [], 'the failed new kind cannot reuse the prior kind\'s marks');
  assert.match(text(tree), /Well and core locations are unavailable/);
  assert.doesNotMatch(text(tree), /Updating this view/);
});

test('retired geology worker callbacks cannot poison a new worker or prevent later viewport requests', async t => {
  const f = await geologyFixture(t), retired = f.workers[0];
  const oldError = retired.onerror, oldMessage = retired.onmessage, oldRequest = retired.requests.at(-1);
  f.props.redacted = true; assert.equal(f.draw(), null); assert.ok(retired.terminated);
  f.props.redacted = false; f.draw(); await settle(); f.draw();
  const current = f.workers[1]; assert.ok(current.requests.length);
  oldError();
  oldMessage({ data: { ...oldRequest, total: 1, wells: 1, cores: 0, points: [well], clusters: [] } });
  f.draw(); assert.deepEqual(f.ids(), []);
  const before = current.requests.length; f.move(-99.3); f.draw();
  assert.equal(current.requests.length, before + 1, 'a retired failure cannot disable the active worker');
  f.reply(current, { total: 0, wells: 0, cores: 0, points: [], clusters: [] }); await settle();
  const tree = f.draw(); assert.doesNotMatch(text(tree), /Well and core locations are unavailable/);
});

test('same-kind geology refresh retains visible marks but remains pending through an A-B-A viewport change', async t => {
  const f = await geologyFixture(t), worker = f.workers[0];
  f.reply(worker, { total: 1, wells: 1, cores: 0, points: [well], clusters: [] }); await settle(); f.draw();
  f.move(-99.3); f.draw(); f.move(-99.6); const pending = f.draw();
  assert.deepEqual(f.ids(), ['wwc5-one']);
  assert.match(text(pending), /Updating this view/);
  assert.equal(f.workers.length, 1, 'panning reuses the current worker');
  f.reply(worker, { error: 'fixture unavailable' }); await settle(); const failed = f.draw();
  assert.deepEqual(f.ids(), ['wwc5-one'], 'same-kind last-good marks remain available with an explicit failure');
  assert.match(text(failed), /Well and core locations are unavailable/);
});

test('leaving the supported Kansas viewport does not display a query that cannot run', async t => {
  const f = await geologyFixture(t), worker = f.workers[0];
  f.reply(worker, { total: 1, wells: 1, cores: 0, points: [well], clusters: [] }); await settle(); f.draw();
  const before = worker.requests.length; f.move(-104.6); const outside = f.draw();
  assert.equal(worker.requests.length, before, 'no query is issued outside Kansas');
  assert.doesNotMatch(text(outside), /Updating this view|Updating geology points|Checking this view/, 'an unsupported viewport has no pending read');
  f.move(-99.6); f.draw(); const returned = f.draw();
  assert.equal(worker.requests.length, before + 1);
  assert.match(text(returned), /Updating this view/);
});
