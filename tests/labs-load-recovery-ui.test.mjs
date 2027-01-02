import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { componentHarness, findNode } from './component-harness.mjs';
import { flowSettings } from '../app/labs/river-flow/flow-model.mjs';
import { seasonSettings } from '../app/labs/tornado-season/season-model.mjs';
import { catalogSettings } from '../app/labs/earthquakes/catalog-model.mjs';
import previews from '../app/labs/record-previews.json' with {type:'json'};
import { storyById } from '../app/living-welcome/stories/registry.mjs';

// Execute the actual view functions and handlers with their pure source models.
// Canvas children and imports unused by these unavailable states stay inert.
async function view(t, file, resource, extra = '') {
  const source = await readFile(file, 'utf8'), imports = {};
  for (const [, path] of source.matchAll(/^import\s+(?:[^;]+?\s+from\s+)?['"]([^'"]+)['"];?/gm)) {
    if (path === 'react') continue;
    imports[path] = path.endsWith('/useStoryBundle.js') ? { useStoryBundle: key => typeof resource === 'function' ? resource(key) : resource }
      : path.endsWith('/record-figures.jsx')?{getRecordPreview:id=>previews[id],ReportFigure:'figure'}
      : path.endsWith('.mjs') ? await import(pathToFileURL(resolve(dirname(file), path)).href)
      : { default: path === 'next/link' ? 'a' : new Proxy({}, { get: (_, key) => String(key) }) };
  }
  const h = await componentHarness(file, imports, { URLSearchParams, window: { location: new URL('https://example.org/labs') } }, extra);
  t.after(() => h.dispose()); return h;
}
const retryButton = tree => findNode(tree, node => node.type === 'button' && node.props.children === 'Try again');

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

test('the modal retries bundled snapshots and shows retained source figures, never a held archive retry', async t => {
  let calls = 0;
  const h = await view(t, 'app/living-welcome/stories/StoryLab.jsx', {}, '\nexport { WaitingPanel };');
  const draw = (story, state) => h.render(h.exports.WaitingPanel, { story, state, retry: () => calls++ });
  const button = retryButton(draw(storyById('climate-stripes'), 'offline'));
  assert.ok(button); button.props.onClick(); assert.equal(calls, 1);
  assert.equal(retryButton(draw(storyById('climate-stripes'), 'loading')).props.disabled, true);
  assert.equal(retryButton(draw(storyById('climate-stripes'), 'ready')), undefined, 'a pending visual module is not a failed snapshot');
  const held=draw(storyById('iron-horse'),'offline');assert.equal(retryButton(held),undefined);assert.ok(findNode(held,n=>n.type==='figure'&&n.props.chart?.story==='iron-horse'));assert.ok(findNode(held,n=>n.type==='a'&&n.props.href==='/labs/source-records?study=iron-horse'));
  const planned = { ...storyById('climate-stripes'), status: 'planned' };
  assert.equal(retryButton(draw(planned, 'waiting')), undefined);
});

test('County Observatory retries failed inputs while retaining ready and still-loading sources', async t => {
  // The bridge figures come with the page, so only three files can fail.
  for (const failure of ['offline', 'waiting']) {
    const ids = ['census-mosaic', 'county-conditions', 'air-and-health'], calls = [];
    const resources = Object.fromEntries(ids.map((id, index) => [id, {
      state: ['ready', failure, 'loading'][index], bundle: null, retry: () => calls.push(id),
    }]));
    const h = await view(t, 'app/labs/observatory/CountyObservatory.jsx', id => { assert.ok(ids.includes(id), `${id} is not asked for on opening`); return resources[id]; });
    const tree = h.render(h.exports.default);
    const button = findNode(tree, node => node.type === 'button' && node.props.children === 'Try again');
    assert.equal(button.props.disabled, false); button.props.onClick();
    assert.deepEqual(calls, ['county-conditions']);
  }
});
