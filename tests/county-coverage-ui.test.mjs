import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { componentHarness, findNode, settle } from './component-harness.mjs';
import * as model from '../app/labs/county-coverage/coverage-model.mjs';
import { coverageDescriptors } from '../app/labs/county-coverage/coverage-loader.mjs';

const manifest = JSON.parse(await readFile('app/labs/county-drought/snapshot-manifest.json', 'utf8'));
const descriptors = coverageDescriptors(manifest);
const realValues = Object.fromEntries(await Promise.all(Object.entries(descriptors).map(async ([id, descriptor]) =>
  [id, JSON.parse(await readFile('public' + descriptor.path, 'utf8'))])));
const text = node => typeof node === 'string' || typeof node === 'number' ? String(node)
  : node && typeof node === 'object' ? [node.props?.children].flat(Infinity).map(text).join('') : '';
function nodes(tree, predicate) {
  const output = [];
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (predicate(node)) output.push(node);
    for (const child of [node.props?.children].flat(Infinity)) visit(child);
  }
  visit(tree); return output;
}
async function setup(t, loader) {
  const requests = [], downloads = [];
  const harness = await componentHarness('app/labs/county-coverage/CountyCoverage.jsx', {
    'next/link': { default: 'a' },
    '../../living-welcome/stories/story-kit.mjs': { downloadCSV: (filename, rows) => downloads.push({ filename, rows }) },
    './coverage-model.mjs': model,
    './coverage-loader.mjs': { coverageDescriptors, loadCoverageSource: async (id, _manifest, options) => {
      requests.push({ id, signal: options.signal });
      return loader ? loader(id) : { state: 'ready', value: realValues[id] };
    } },
    './coverage.module.css': { default: new Proxy({}, { get: (_target, key) => String(key) }) },
  });
  t.after(() => harness.dispose());
  function expand(node) {
    if (Array.isArray(node)) return node.map(expand);
    if (!node || typeof node !== 'object') return node;
    if (typeof node.type === 'function') return expand(node.type(node.props));
    return { ...node, props: { ...node.props, children: expand(node.props?.children) } };
  }
  return { harness, requests, downloads, render: () => expand(harness.render(harness.exports.default, { droughtManifest: manifest })) };
}

test('the actual board starts not checked, counts all105 and filters without changing the full export', async t => {
  const ui = await setup(t);
  let tree = ui.render();
  assert.equal(nodes(tree, node => node.type === 'tr' && node.props['data-county']).length, 105);
  assert.equal(nodes(tree, node => node.type === 'td' && node.props['data-state'] === 'not-checked').length, 420);
  assert.equal(findNode(tree, node => node.type === 'button' && text(node).startsWith('Download')).props.disabled, true);
  ui.harness.commit(); await settle(); tree = ui.render();
  assert.equal(ui.requests.length, 4);
  assert.match(text(tree), /4 of 4 captured files checked/);
  assert.match(text(tree), /2020–2024/);
  assert.match(text(tree), /2026-11-17/);
  assert.match(text(tree), /does not show current intake or the full catalog/);
  assert.match(text(tree), /Other collections are not assessed/);
  assert.doesNotMatch(text(tree), /Dev|scientific release|publication approval/);
  const search = findNode(tree, node => node.type === 'input' && node.props.type === 'search');
  search.props.onChange({ target: { value: '20001' } }); tree = ui.render();
  assert.equal(nodes(tree, node => node.type === 'tr' && node.props['data-county']).length, 1);
  assert.match(text(tree), /Allen County/);
  const download = findNode(tree, node => node.type === 'button' && text(node).startsWith('Download'));
  download.props.onClick();
  assert.equal(ui.downloads[0].filename, 'kfm-county-coverage.csv');
  assert.equal(ui.downloads[0].rows.length, 421);
  assert.equal(ui.requests.length, 4, 'filtering and export do not read any extra files');
});

test('one unavailable file retains successful counts and its own Retry recovers without reloading other sources', async t => {
  let failAir = true;
  const ui = await setup(t, async id => {
    if (id === 'air-and-health' && failAir) throw new Error('offline');
    return { state: 'ready', value: realValues[id] };
  });
  ui.render(); ui.harness.commit(); await settle(); let tree = ui.render();
  assert.match(text(tree), /3 of 4 captured files checked/);
  assert.equal(nodes(tree, node => node.type === 'td' && node.props['data-state'] === 'unavailable').length, 105);
  assert.equal(nodes(tree, node => node.type === 'td' && node.props['data-state'] === 'present').length, 315);
  failAir = false;
  findNode(tree, node => node.type === 'button' && text(node) === 'Retry monitored air').props.onClick();
  ui.render(); ui.harness.commit(); await settle(); tree = ui.render();
  assert.match(text(tree), /4 of 4 captured files checked/);
  assert.deepEqual(ui.requests.map(request => request.id), ['census-mosaic', 'county-conditions', 'county-drought', 'air-and-health', 'air-and-health']);
  assert.equal(nodes(tree, node => node.type === 'td' && node.props['data-state'] === 'empty').length, 88);
  ui.harness.dispose();
  assert.ok(ui.requests.every(request => request.signal.aborted));
});
