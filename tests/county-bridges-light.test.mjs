import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';
import { buildCountyModel } from '../app/labs/county-model.mjs';
import { countyBridgeFile, OUT } from '../scripts/prepare-county-bridges.mjs';

const read = async path => JSON.parse(await readFile(path, 'utf8')), light = await read(OUT);

test('the saved bridge figures are exactly what the whole state list gives today', async () => {
  assert.deepEqual(light, JSON.parse(JSON.stringify(await countyBridgeFile())), 'run node scripts/prepare-county-bridges.mjs');
  assert.equal(light.from.sha256, PUBLIC_LAB_SNAPSHOTS['built-kansas'].sha256);
  assert.ok((await readFile(OUT)).byteLength < 60_000, 'it stays light');
});

test('Compare gives every figure for all 105 counties the same from the light file as from the whole list', async () => {
  const full = Object.fromEntries(await Promise.all(['census-mosaic', 'county-conditions', 'built-kansas', 'air-and-health'].map(async id => [id, await read(`public${PUBLIC_LAB_SNAPSHOTS[id].path}`)])));
  for (const years of [{}, { populationYear: 2021, acsYear: 2014, aqiYear: 2005 }]) {
    const a = buildCountyModel(full, { ...years, snapshots: PUBLIC_LAB_SNAPSHOTS }), b = buildCountyModel({ ...full, 'built-kansas': light }, { ...years, snapshots: PUBLIC_LAB_SNAPSHOTS });
    assert.equal(a.rows.length, 105);
    for (const part of ['rows', 'metrics', 'periods', 'diagnostics', 'selection', 'options']) assert.equal(JSON.stringify(b[part]), JSON.stringify(a[part]), part);
    const sources = model => model.sourceBindings.map(({ sourceSnapshots, ...source }) => ({ ...source, requests: undefined, listed: Array.isArray(sourceSnapshots) }));
    assert.deepEqual(sources(b), sources(a));
  }
});

test('Compare no longer asks for the whole bridge list to open, only for the full record', async () => {
  const page = await readFile('app/labs/observatory/CountyObservatory.jsx', 'utf8');
  assert.doesNotMatch(page, /useStoryBundle\('built-kansas'\)/);
  assert.equal(page.match(/loadPublicLabSnapshot\('built-kansas'\)/g).length, 1);
  assert.match(page, /const receipt = async \(\) => \{[\s\S]{0,400}loadPublicLabSnapshot\('built-kansas'\)/);
});
