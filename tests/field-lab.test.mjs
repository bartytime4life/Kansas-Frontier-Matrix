import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const load = async path => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } }).outputText)(exports, name => assert.fail(name)); return exports; };
const model = await load('app/field-lab/rain-model.ts'), file = JSON.parse(await readFile('app/field-lab/rain.generated.json', 'utf8'));
const near = (a, b, by) => assert.ok(Math.abs(a - b) <= by, `${a} is not within ${by} of ${b}`);

// A second, separate calculation: ordinary least squares on [1, year, year squared], solved by elimination, then ranks and sums from scratch.
function second(values) {
  const rows = values.map((_, i) => [1, (i - 40) / 10, ((i - 40) / 10) ** 2]), m = [0, 1, 2].map(a => [...[0, 1, 2].map(b => rows.reduce((s, r) => s + r[a] * r[b], 0)), rows.reduce((s, r, i) => s + r[a] * values[i], 0)]);
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) if (k !== i) { const f = m[k][i] / m[i][i]; for (let j = 0; j < 4; j++) m[k][j] -= f * m[i][j]; }
  const c = m.map((r, i) => r[3] / r[i]); return values.map((v, i) => v - rows[i].reduce((s, x, k) => s + x * c[k], 0));
}
const correlation = (a, b) => { const n = a.length, s = (x, y) => x.reduce((t, v, i) => t + v * y[i], 0), one = a.map(() => 1); return (n * s(a, b) - s(a, one) * s(b, one)) / Math.sqrt((n * s(a, a) - s(a, one) ** 2) * (n * s(b, b) - s(b, one) ** 2)); };
const rainFor = ([from, to]) => file.yields.wheat.map((_, year) => file.rain.slice(year * 12 + from, year * 12 + to + 1).reduce((a, b) => a + b, 0));

test('the file holds 76 harvests and the eighteen months behind each one', () => {
  assert.equal(file.last - file.first + 1, 76); assert.equal(file.rainFrom, `${file.first - 1}-07`); assert.equal(file.rain.length, 75 * 12 + 18);
  for (const list of [file.rain, file.yields.wheat, file.yields.corn]) assert.ok(list.every(Number.isFinite)); for (const crop of model.CROPS) assert.equal(file.yields[crop].length, 76);
});
test('every window matches a second calculation, for both crops', () => {
  assert.equal(model.ALL_WINDOWS.length, 171);
  for (const crop of model.CROPS) { const harvest = second(file.yields[crop]); for (const window of model.ALL_WINDOWS) near(model.study(file, crop, window).match, correlation(second(rainFor(window)), harvest), 1e-9); }
});
test('the published findings hold', () => {
  const match = (crop, window) => model.study(file, crop, window).match, best = crop => model.ALL_WINDOWS.reduce((a, b) => match(crop, b) > match(crop, a) ? b : a);
  near(match('wheat', model.CALENDAR_YEAR), 0.22, 0.005); near(match('wheat', [2, 10]), 0.57, 0.005); near(match('wheat', [3, 9]), 0.66, 0.005); assert.deepEqual([...best('wheat')], [3, 9]); assert.ok(best('corn')[0] >= 11, 'corn answers to summer rain');
  near(model.study(file, 'wheat', [2, 10]).gap, 7, 0.6);
});
test('trying more windows raises the line luck can reach', () => {
  const one = model.luckLine(model.shuffles(file, 'wheat', [model.CALENDAR_YEAR], 2000)), all = model.luckLine(model.shuffles(file, 'wheat', model.ALL_WINDOWS, 2000)); near(one, 0.225, 0.02); near(all, 0.37, 0.02);
});
test('the words name the months and the year they fall in', () => {
  assert.equal(model.windowWords([2, 10]), 'the September before to May'); assert.equal(model.windowWords([6, 17]), 'January to December'); assert.equal(model.windowWords([0, 3]), 'July to October of the year before'); assert.equal(model.windowWords([12, 12]), 'July');
});
test('a driller who writes "no odor" is still sure of the ground', async () => {
  const source = await readFile('app/field-lab/drill-model.ts', 'utf8'), exports = {}; new Function('exports', 'require', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } }).outputText)(exports, () => ({}));
  assert.deepEqual(exports.namedGrounds('silty clay, brown, dry, soft, no odor'), ['clay']); assert.deepEqual(exports.namedGrounds('sand, no petroleum odor'), ['sand']); assert.deepEqual(exports.namedGrounds('no sand'), []); assert.deepEqual(exports.namedGrounds('possible shale'), []);
});
