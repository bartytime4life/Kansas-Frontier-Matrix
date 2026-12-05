import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { componentHarness, findNode } from './component-harness.mjs';
import { flowSettings } from '../app/labs/river-flow/flow-model.mjs';
import { seasonSettings } from '../app/labs/tornado-season/season-model.mjs';
import { catalogSettings } from '../app/labs/earthquakes/catalog-model.mjs';
import { storyById } from '../app/living-welcome/stories/registry.mjs';

// Execute the actual view functions and handlers with their pure source models.
// Canvas children and imports unused by these unavailable states stay inert.
async function view(t, file, resource, extra = '') {
  const source = await readFile(file, 'utf8'), imports = {};
  for (const [, path] of source.matchAll(/^import\s+(?:[^;]+?\s+from\s+)?['"]([^'"]+)['"];?/gm)) {
    if (path === 'react') continue;
    imports[path] = path.endsWith('/useStoryBundle.js') ? { useStoryBundle: key => typeof resource === 'function' ? resource(key) : resource }
      : path.endsWith('.mjs') ? await import(pathToFileURL(resolve(dirname(file), path)).href)
      : { default: path === 'next/link' ? 'a' : new Proxy({}, { get: (_, key) => String(key) }) };
  }
  const h = await componentHarness(file, imports, { URLSearchParams, window: { location: new URL('https://example.org/labs') } }, extra);
  t.after(() => h.dispose()); return h;
}
const retryButton = tree => findNode(tree, node => node.type === 'button' && node.props.children === 'Retry snapshot');

for (const [file, initial] of [
  ['app/labs/river-flow/RiverFlow.jsx', flowSettings({})],
  ['app/labs/tornado-season/TornadoSeason.jsx', seasonSettings({})],
  ['app/labs/earthquakes/EarthquakeLab.jsx', catalogSettings({})],
]) test(`${file}: Retry uses the mounted resource and remains disabled while loading`, async t => {
  let calls = 0;
  const resource = { state: 'offline', bundle: null, retry() { calls++; } };
  const h = await view(t, file, resource);
  for (const state of ['offline', 'waiting', 'loading']) {
    resource.state = state;
    const button = retryButton(h.render(h.exports.default, { initial }));
    assert.ok(button); assert.equal(button.props.type, 'button');
    assert.equal(button.props.disabled, state === 'loading');
    if (!button.props.disabled) button.props.onClick();
  }
  assert.equal(calls, 2, 'retry does not reload the page or discard settings');
});

test('the modal offers Retry only for an implemented story, never a planned release', async t => {
  let calls = 0;
  const h = await view(t, 'app/living-welcome/stories/StoryLab.jsx', {}, '\nexport { WaitingPanel };');
  const draw = (story, state) => h.render(h.exports.WaitingPanel, { story, state, retry: () => calls++ });
  const button = retryButton(draw(storyById('iron-horse'), 'offline'));
  assert.ok(button); button.props.onClick(); assert.equal(calls, 1);
  assert.equal(retryButton(draw(storyById('iron-horse'), 'loading')).props.disabled, true);
  assert.equal(retryButton(draw(storyById('iron-horse'), 'ready')), undefined, 'a pending visual module is not a failed snapshot');
  const planned = { ...storyById('iron-horse'), status: 'planned' };
  assert.equal(retryButton(draw(planned, 'waiting')), undefined);
});

test('County Observatory retries failed inputs while retaining ready and still-loading sources', async t => {
  const ids = ['census-mosaic', 'county-conditions', 'built-kansas', 'air-and-health'], calls = [];
  const resources = Object.fromEntries(ids.map((id, index) => [id, {
    state: ['ready', 'offline', 'waiting', 'loading'][index], bundle: null, retry: () => calls.push(id),
  }]));
  const h = await view(t, 'app/labs/observatory/CountyObservatory.jsx', id => resources[id]);
  const tree = h.render(h.exports.default);
  const button = findNode(tree, node => node.type === 'button' && node.props.children === 'Retry public sources');
  assert.equal(button.props.disabled, false); button.props.onClick();
  assert.deepEqual(calls, ['county-conditions', 'built-kansas']);
});
