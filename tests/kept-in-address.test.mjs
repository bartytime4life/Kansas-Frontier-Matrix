import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const kept = {};
new Function('exports', 'require', ts.transpileModule(await readFile('app/kept-in-address.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText)(kept, () => ({}));

test('a value joins the address, a plain one leaves it, and everything else stays', () => {
  const at = 'https://kfm.test/labs/black-gold?ref=a&year=1990#map';
  assert.equal(kept.addressWith(at, [['year', '2001'], ['county', '20173']]), '/labs/black-gold?ref=a&year=2001&county=20173#map');
  assert.equal(kept.addressWith(at, [['year', null]]), '/labs/black-gold?ref=a#map');
  assert.equal(kept.addressWith(at, [['year', '']]), '/labs/black-gold?ref=a#map');
  assert.equal(kept.addressWith('https://kfm.test/labs', [['find', 'corn & wheat']]), '/labs?find=corn+%26+wheat');
});

test('an address with a value the page does not have falls back to the page as it opens', () => {
  const year = kept.wholeNumber(1866, 2025);
  assert.deepEqual(['1866', '2025', '1865', '2026', '19x0', '', '-1900', '1e3', '99999999999'].map(year), [1866, 2025, ...Array(7).fill(undefined)]);
  assert.equal(kept.oneOf(['oil', 'gas'])('gas'), 'gas');
  assert.equal(kept.oneOf(['oil', 'gas'])('__proto__'), undefined);
  assert.equal(kept.anyText(5)('wheat fields'), 'wheat');
  assert.deepEqual(['1', '3', '0', 'x'].map(kept.pageNumber), [0, 2, undefined, undefined]);
});

test('values are written in place: a moved slider leaves no trail of Back steps', async () => {
  const text = await readFile('app/kept-in-address.ts', 'utf8');
  assert.match(text, /history\.replaceState\(window\.history\.state, "", next\)/);
  assert.doesNotMatch(text, /pushState/);
});
