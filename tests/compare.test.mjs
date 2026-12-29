import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { COMPARE_CHOICES, compareAddress, compareChoice } from '../app/compare/compare-address.mjs';
import { friendlyAddress } from '../server/friendly-addresses.mjs';
import { componentHarness } from './component-harness.mjs';

test('each older address opens its own choice and keeps everything it carries', () => {
  assert.deepEqual(COMPARE_CHOICES.map(choice => choice.id), ['places', 'years', 'records']);
  for (const [from, to] of [
    ['/labs/observatory', '/compare?what=places'], ['/labs/observatory?view=abc&county=20055', '/compare?what=places&view=abc&county=20055'],
    ['/science/compare?year=2022&compare=2020&place=wichita', '/compare?what=years&year=2022&compare=2020&place=wichita'],
    ['/labs/signals?investigation=1', '/compare?what=records&investigation=1'],
  ]) {
    assert.equal(compareAddress(from), to);
    assert.equal(friendlyAddress(from), to, 'a link on the site and an address someone sent agree');
    assert.equal(friendlyAddress(to), null, 'no second step');
  }
  assert.equal(compareAddress('/labs/reports?a=1'), '/labs/reports?a=1');
  for (const what of [undefined, 'nothing', ['years', 'places']]) assert.equal(compareChoice(what).id, 'places');
});

test('the difference between two places is said plainly, and never when it can’t be known', async t => {
  const harness = await componentHarness('app/compare/places-table.jsx', { './compare.module.css': { default: {} } });
  t.after(() => harness.dispose());
  const { difference, figure } = harness.exports, names = ['Finney', 'Sedgwick'], income = { key: 'medianIncome', unit: 'US$' }, share = { key: 'povertyPct', unit: '%' };
  assert.equal(figure(null, income), 'No figure'); assert.equal(figure(0, share), '0%'); assert.equal(figure(63100, income), '$63,100');
  assert.equal(difference(null, 5, share, names), 'Can’t compare');
  assert.equal(difference(0, 0, share, names), 'The same');
  assert.equal(difference(10, 12.5, share, names), 'Sedgwick is 2.5 points higher');
  assert.equal(difference(70000, 60000, income, names, [1000, 1000]), 'Finney is $10,000 higher');
  // The Census way to test two survey figures: the gap against the root of the two margins squared and added (3 and 4 make 5).
  assert.equal(difference(20, 15, share, names, [3, 4]), 'Too close to tell');
  assert.equal(difference(20.1, 15, share, names, [3, 4]), 'Finney is 5.1 points higher');
  assert.equal(difference(20, 15, share, names, [3, null]), 'Finney is 5 points higher');
});

test('the three tools live on one page and nowhere else', async () => {
  const page = await readFile('app/compare/page.tsx', 'utf8'), menu = await readFile('app/site-pages.ts', 'utf8');
  for (const tool of ['CountyObservatory', 'ScienceComparison', 'SignalStudio']) assert.ok(page.includes(`<${tool} />`), tool);
  assert.equal(menu.match(/page\("\/compare"/g).length, 1);
  for (const { was } of COMPARE_CHOICES) {
    assert.ok(!menu.includes(`"${was}"`), `${was} is not a second place in the menu`);
    for (const file of ['page.tsx', 'page.jsx']) await assert.rejects(readFile(`app${was}/${file}`), undefined, `${was} is no page of its own`);
  }
});
