import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as model from '../app/labs/earthquakes/catalog-model.mjs';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';
import { componentHarness, findNode } from './component-harness.mjs';

const manifest = PUBLIC_LAB_SNAPSHOTS['shaking-ground'];
const bytes = await readFile('public' + manifest.path);
assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.sha256);
const bundle = JSON.parse(bytes);
const query = { first: '2014', second: '2022', mag: '3', layer: '1', event: 'us7000la9a' };

async function ui(t, search = new URLSearchParams(query).toString(), resource = { state: 'ready', bundle }) {
  let url = new URL('https://kansasfrontiermatrix.com/labs/earthquakes?' + search);
  const entries = [url.href], copied = []; let deny = false;
  const h = await componentHarness('app/labs/earthquakes/EarthquakeLab.jsx', {
    'next/link': { default: 'a' }, './EpicenterMap.jsx': { default: 'epicenter-map' },
    '../../living-welcome/stories/useStoryBundle.js': { useStoryBundle: () => resource },
    '../../living-welcome/stories/story-kit.mjs': { downloadCSV() {}, KANSAS_OUTLINE_CREDIT: 'Boundary credit' },
    './catalog-model.mjs': model,
    './earthquake.module.css': { default: new Proxy({}, { get: (_, key) => String(key) }) },
  }, {
    URLSearchParams,
    window: { get location() { return url; }, history: { state: { retained: true }, pushState(state, _, href) { assert.equal(state.retained, true); url = new URL(href); entries.push(url.href); } }, dispatchEvent() {}, addEventListener() {}, removeEventListener() {} },
    navigator: { clipboard: { async writeText(href) { if (deny) throw new Error('Clipboard denied'); copied.push(href); } } },
  });
  t.after(() => h.dispose());
  return {
    render: () => h.render(h.exports.default, { initial: model.catalogSettings(Object.fromEntries(new URLSearchParams(search))) }),
    location: () => url, restore: href => { url = new URL(href); }, entries, copied, deny: () => { deny = true; },
  };
}
const map = tree => findNode(tree, node => node.type === 'epicenter-map');
const select = (tree, label) => findNode(tree, node => node.type === 'label' && node.props.children?.[0] === label).props.children[1];
const button = (tree, label) => findNode(tree, node => node.type === 'button' && node.props.children === label);

test('a shared USGS event restores its actual filtered map layer and source record', async t => {
  const view = await ui(t), tree = view.render();
  assert.equal(map(tree).props.layer, '1');
  assert.deepEqual(map(tree).props.selected, bundle.data.records.find(row => row.id === query.event));
});

test('map-layer changes clear focus, keep the comparison, and restore when history returns', async t => {
  const view = await ui(t), original = view.location().href;
  select(view.render(), 'Map layer').props.onChange({ target: { value: '0' } });
  let tree = view.render();
  assert.equal(view.location().searchParams.get('layer'), '0');
  assert.equal(view.location().searchParams.get('event'), null);
  assert.equal(view.location().searchParams.get('mag'), '3');
  assert.equal(map(tree).props.layer, '0'); assert.equal(map(tree).props.selected, null);
  view.restore(original); tree = view.render();
  assert.equal(map(tree).props.layer, '1'); assert.equal(map(tree).props.selected.id, query.event);
});

test('shared focus never highlights an unknown, hidden, outside-period or below-threshold event', async t => {
  for (const patch of [{ event: 'unknown-event' }, { layer: '0' }, { second: '2018' }, { mag: '4.1' }]) {
    const view = await ui(t, new URLSearchParams({ ...query, ...patch }).toString());
    assert.equal(map(view.render()).props.selected, null);
    assert.ok(findNode(view.render(), node => node.props?.role === 'status' && typeof node.props.children === 'string' && node.props.children.startsWith('The linked event is outside this view')));
  }
});

test('Locate saves the real event and reveals its period; clipboard refusal offers a current copyable link', async t => {
  const view = await ui(t, new URLSearchParams({ ...query, layer: '0', event: '' }).toString());
  let tree = view.render();
  const records = findNode(tree, node => typeof node.type === 'function' && node.type.name === 'Records');
  const event = bundle.data.records.find(row => row.id === query.event);
  records.props.onLocate(event, 1); tree = view.render();
  assert.equal(map(tree).props.layer, '1'); assert.equal(map(tree).props.selected.id, event.id);
  assert.equal(view.location().searchParams.get('event'), event.id);
  await button(tree, 'Copy view link').props.onClick();
  assert.equal(view.copied.length, 1); assert.equal(new URL(view.copied[0]).searchParams.get('event'), event.id);
  assert.ok(findNode(view.render(), node => node.props?.role === 'status' && node.props.children === 'View link copied.'));
  view.deny(); await button(view.render(), 'Copy view link').props.onClick();
  const fallback = findNode(view.render(), node => node.props?.['aria-label'] === 'Earthquake view link');
  assert.equal(fallback.props.readOnly, true); assert.equal(fallback.props.value, view.copied[0]);
  select(view.render(), 'Map layer').props.onChange({ target: { value: 'both' } });
  assert.equal(findNode(view.render(), node => node.props?.['aria-label'] === 'Earthquake view link'), undefined);
});

test('an unavailable snapshot cannot copy a purportedly resolved event view', async t => {
  const view = await ui(t, '', { state: 'offline', bundle: null });
  const copy = button(view.render(), 'Copy view link');
  assert.equal(copy.props.disabled, true); await copy.props.onClick(); assert.equal(view.copied.length, 0);
});
