import test from 'node:test';
import assert from 'node:assert/strict';
import { modelUrl } from '../scripts/lib/typescript-model.mjs';
import { componentHarness, findNode, settle } from './component-harness.mjs';

const collections = await import(await modelUrl('app/recovered-collections.ts'));
const browser = await import(await modelUrl('app/data-library/collection-browser.ts'));
const text = node => node == null || typeof node === 'boolean' ? '' : typeof node !== 'object'
  ? String(node) : [node.props?.children].flat(Infinity).map(text).join(' ').replace(/\s+/g, ' ');

async function fixture(t) {
  const calls = [], timers = new Map(); let timerId = 0;
  const window=new EventTarget();
  const h = await componentHarness('app/data-library/library.tsx', {
    'next/link': { default: 'a' }, '../recovered-collections': collections,
    '../archive-layer-data': { rowLabel: () => 'Synthetic record', textValue: String,
      fetchArchive: (dataset, query, signal) => new Promise(resolve => calls.push({ dataset, query, signal, resolve })) },
    './search': { default: 'archive-search' }, './freshness': {
      fetchCatalogFreshness: async () => null, freshnessLine: () => '', loadedThrough: () => null },
    './library.module.css': { default: {} }, './collection-browser.module.css': { default: {} },
    '../collection-metadata-panel': { default: 'collection-metadata' }, '../collection-metadata': { labUrl: () => '/data-lab' },
    './collection-browser': browser, './scroll-boundary': { bindCollectionScrollBoundary() {} },
  }, {
    window, URLSearchParams, location: { search: '', hash: '' }, history: { state: null, replaceState() {} },
    setTimeout(fn, ms) { const id = ++timerId; timers.set(id, { fn, ms }); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  t.after(() => h.dispose());
  const render = () => { const tree = h.render(h.exports.default, {}); h.commit(); return tree; };
  const button = label => findNode(render(), n => n.type === 'button' && text(n).trim() === label);
  const choose = collection => findNode(render(), n => n.type === 'button' &&
    findNode(n, child => child.type === 'strong' && child.props.children === collection.title)).props.onClick();
  render(); await settle(); choose(collections.RECOVERED_COLLECTIONS[0]); button('Read the records').props.onClick(); render();
  return { h, calls, render, button, choose, timers };
}

for (const retirement of ['cancel', 'timeout', 'collection change', 'unmount']) {
  test(`library ${retirement} prevents a late record page from replacing the current view`, async t => {
    const f = await fixture(t); assert.equal(f.calls.length, 1);
    if (retirement === 'cancel') f.button('Cancel read').props.onClick();
    if (retirement === 'timeout') {
      const timer = [...f.timers.values()].find(value => value.ms === 25000);
      assert.ok(timer); timer.fn();
    }
    if (retirement === 'collection change') f.choose(collections.RECOVERED_COLLECTIONS[1]);
    if (retirement === 'unmount') f.h.dispose();
    assert.equal(f.calls[0].signal.aborted, true);
    const expected = text(f.render());
    f.calls[0].resolve({ count: 0, rows: [], hasMore: false, nextCursor: null,
      source: { provider: 'Synthetic test' }, retrievedAt: '2026-12-01T00:00:00Z' });
    await settle();
    assert.equal(text(f.render()), expected, 'retired success cannot alter the status, collection or records');
    assert.equal([...f.timers.values()].some(value => value.ms === 25000), false);
  });
}
