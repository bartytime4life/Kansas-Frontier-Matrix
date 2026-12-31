import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';

const directory = new URL('../app/living-welcome/stories/', import.meta.url);
// Execute the complete real consumer with React hooks and real record/science
// models. Only CSS and the client-router link are adapted for server rendering.
const crossing = JSON.parse(await readFile(new URL('../app/labs/then-now/crossing.json', import.meta.url), 'utf8'));
const source = (await readFile(new URL('record-lab.jsx', directory), 'utf8'))
  .replace("import Link from 'next/link';", 'const Link = "a";')
  .replace("import gardenCityCrossing from '../../labs/then-now/crossing.json';", `const gardenCityCrossing = ${JSON.stringify(crossing)};`)
  .replace("import './record-lab.css';", '');
let javascript = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  fileName: 'record-lab.jsx',
}).outputText;
for (const name of ['react', 'react/jsx-runtime']) {
  for (const quote of ["'", '"']) javascript = javascript.replaceAll(`from ${quote}${name}${quote}`, `from ${JSON.stringify(import.meta.resolve(name))}`);
}
for (const name of ['story-kit.mjs', 'record-model.mjs', 'science-model.mjs']) javascript = javascript.replaceAll(`from './${name}'`, `from ${JSON.stringify(new URL(name, directory).href)}`);
javascript = javascript.replaceAll(/from ['"]\.\.\/\.\.\/chart-colors\.mjs['"]/g, `from ${JSON.stringify(new URL('../../chart-colors.mjs', directory).href)}`);
const { default: RecordLab } = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`);
async function snapshot(id) {
  const manifest = PUBLIC_LAB_SNAPSHOTS[id];
  const bytes = await readFile(new URL(`../public${manifest.path}`, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.sha256, 'test uses the exact public snapshot bytes');
  return { manifest, bundle: JSON.parse(bytes) };
}
const render = (bundle, mode = 'lab', controls = {}) => renderToStaticMarkup(createElement(RecordLab, { bundle, mode, controls }));
const seriesFigure = html => {
  const figure = html.match(/<figure class="record-series[^>]*>[\s\S]*?<\/figure>/)?.[0];
  assert.ok(figure, 'the full instrument composes its actual time-series view');
  return figure;
};

test('River Memory full instrument renders real monthly gauge means and labelled axes, beyond its compact preview', async () => {
  const { bundle } = await snapshot('river-memory');
  assert.match(render(bundle, 'card'), /record-series record-distribution-compact/);
  const figure = seriesFigure(render(bundle));
  assert.match(figure, /Daily mean discharge \(ft³\/s\)/);
  assert.match(figure, /MONTHLY MEAN/);
  assert.match(figure, /role="img"/);
  assert.match(figure, /monthly arithmetic means of selected reported values, 3 source groups/);
  assert.match(figure, /Missing months break the line/);
  assert.equal((figure.match(/<path /g) || []).length, 3);
  assert.doesNotMatch(figure, /NaN|Infinity/);
  // Independently derive the top axis tick from source observations, rather
  // than merely accepting any SVG or duplicating the consumer's model call.
  const groups = new Map();
  for (const row of bundle.data.records) {
    if (typeof row.discharge !== 'number' || !Number.isFinite(row.discharge)) continue;
    const key = `${row.name}:${row.date.slice(0, 7)}`;
    const values = groups.get(key) || []; values.push(row.discharge); groups.set(key, values);
  }
  const max = Math.max(1, ...[...groups.values()].map(values => values.reduce((a, b) => a + b, 0) / values.length));
  const expected = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(max);
  assert.ok(figure.includes(`>${expected}</text>`), 'top axis tick reflects the real monthly discharge extent');
});

test('Energy Shift full instrument shares the corrected annual series consumer and preserves source units and limits', async () => {
  const { bundle } = await snapshot('energy-shift');
  const figure = seriesFigure(render(bundle));
  assert.match(figure, /ANNUAL SOURCE VALUES/);
  assert.match(figure, /annual arithmetic means of selected reported values, 1 source groups/);
  assert.match(figure, /Annual energy \(billion Btu\)/);
  assert.match(figure, />1960<\/text>/);
  assert.match(figure, />2024<\/text>/);
  assert.match(figure, /do not add them together/);
  assert.equal((figure.match(/<path /g) || []).length, 1);
  assert.doesNotMatch(figure, /NaN|Infinity/);
  const path = figure.match(/<path[^>]* d="([^"]+)"/)?.[1];
  assert.equal((path.match(/[ML]/g) || []).length, 65, 'all 65 selected annual values reach the real SVG');
});
