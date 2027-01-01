import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const code = ts.transpileModule(await readFile('app/arrive/role-links.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText.replace('"../field-lab/lab-state.mjs"', JSON.stringify(new URL('../app/field-lab/lab-state.mjs', import.meta.url).href));
const { withCounty } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const thomas = { fips: '20193', slug: 'thomas', middle: { lon: -101.0554, lat: 39.351 } };

test('a page that can use the county opens on it, in the words that page reads', () => {
  for (const [href, there] of [['/farm-season', '/farm-season?county=thomas'], ['/explore/historic-places', '/explore/historic-places?county=thomas'], ['/datasets?set=crops', '/datasets?set=crops&county=thomas'], ['/compare', '/compare?what=places&county=20193'], ['/labs/black-gold', '/labs/black-gold?county=20193'],
    ['/field-lab?tool=drill', '/field-lab?tool=drill&at=-101.0554,39.351'], ['/?ctx=kdot-roads,fema-flood-zones&c=-98.3,38.5&z=6.4', '/?ctx=kdot-roads,fema-flood-zones&c=-101.055,39.351&z=8.5']]) assert.equal(withCounty(href, thomas), there);
});

test('a page about all of Kansas, or a link before a county is chosen, stays as it was', () => {
  for (const href of ['/labs/harvest-since-1866', '/latest', '/field-notes', '/field-lab']) assert.equal(withCounty(href, thomas), href);
  assert.equal(withCounty('/farm-season', null), '/farm-season');
  assert.equal(withCounty('/field-lab?tool=drill', { ...thomas, middle: null }), '/field-lab?tool=drill');
});
