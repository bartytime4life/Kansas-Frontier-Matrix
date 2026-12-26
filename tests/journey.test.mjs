import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const json = async path => ({ __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) });
/** Loads a TypeScript module and the app modules it imports, without a build. */
const cache = new Map();
async function load(path) {
  if (cache.has(path)) return cache.get(path);
  if (path.endsWith('.json')) return json(path);
  const source = await readFile(path, 'utf8'), modules = {}, exports = {};
  cache.set(path, exports);
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true } }).outputText;
  for (const [, name] of code.matchAll(/require\("(\.[^"]+)"\)/g)) {
    const file = new URL(name, new URL(path, 'file:///')).pathname.slice(1);
    modules[name] = await load(/\.json$/.test(file) ? file : `${file}.ts`);
  }
  new Function('exports', 'require', code)(exports, name => modules[name] ?? assert.fail(name));
  return exports;
}
const model = await load('app/journey-model.ts'), { journeyData } = await load('app/journey-data.ts');
const data = JSON.parse(JSON.stringify(journeyData()));
const ground = (await json('app/journey/ground.generated.json')).default;
const finney = data.counties.find(county => county.fips === '20055');

test('every chapter draws every county at every step, up to the released years', () => {
  for (const id of model.CHAPTER_IDS) {
    const keys = new Set();
    for (let t = 0; t <= 1; t += 1 / 120) {
      const frame = model.frameAt(data, id, t);
      if (keys.has(frame.key)) continue;
      keys.add(frame.key);
      assert.equal(Object.keys(frame.heights).length, 105, id);
      for (const { fips } of data.counties) {
        assert.ok(Number.isFinite(frame.heights[fips]) && Math.abs(frame.heights[fips]) < 420, `${id} ${fips} ${frame.heights[fips]}`);
        assert.match(frame.colors[fips], /^#[0-9a-f]{6}$/, id);
        assert.doesNotMatch(frame.values[fips], /NaN|undefined|null/, id);
      }
    }
    const steps = { nations: data.treatyDates.length, lines: 36, rush: 8, dust: 11, flood: 5, wells: 55, storms: 8, split: 46 };
    assert.equal(keys.size, steps[id] ?? 1, id);
  }
  assert.equal(model.frameAt(data, 'split', 1).when, String(data.growthYears[1]));
  assert.equal(model.frameAt(data, 'storms', 1).when, `2020 to ${data.stormLast}`, 'an unfinished decade is not called a whole one');
});

test('a county without a figure is gray and says so, and falling wells hang below the ground', () => {
  const first = model.frameAt(data, 'rush', 0);
  assert.equal(finney.census[0], null);
  assert.equal(first.colors['20055'], model.NO_DATA); assert.equal(first.values['20055'], 'no count');
  const wells = model.frameAt(data, 'wells', 1);
  assert.ok(wells.heights['20055'] < -100); assert.equal(wells.values['20055'], 'down 90 feet');
  const split = model.frameAt(data, 'split', 1);
  for (const county of data.counties) if (county.people[1] < county.people[0] * 0.98) assert.ok(split.heights[county.fips] < 0, county.name);
});

test('the story figures match the tables they come from', () => {
  const text = Object.fromEntries(model.chapters(data).map(story => [story.id, story.text]));
  assert.match(text.rush, /103,116 people in 1860 and 1,880,999 in 1930\..*68 of the 105/);
  assert.match(text.split, /26% after 1980, to about 2,977,000 people\. But 77 of the 105/);
  assert.match(text.wells, /Stanton County the middle well fell about 146 feet/);
  assert.match(text.ground, /Montgomery County averages about 830 feet.*Greeley County, on the Colorado line, averages about 3,670/);
  // "By 1953 the rivers were low again": most gauged counties ran under their usual year.
  const share = year => data.counties.map(county => county.rivers?.[year - model.FLOOD[0]] ?? null).filter(value => value !== null).sort((a, b) => a - b);
  assert.ok(share(1953)[share(1953).length >> 1] < 60); assert.ok(share(1951)[share(1951).length >> 1] > 300);
});

test('every county gets a readable sentence in each chapter that speaks about one county', () => {
  for (const county of data.counties) for (const id of model.CHAPTER_IDS) {
    const line = model.yourCounty(data, county, id);
    if (id === 'nations' || id === 'yours') { assert.equal(line, null, 'the treaty chapter makes no claim about a single county'); continue; }
    assert.match(line, /\.$/, `${county.name} ${id}`); assert.doesNotMatch(line, /NaN|undefined|null|Infinity|\b1 (feet|people|records)\b/, `${county.name} ${id}: ${line}`);
    assert.ok(line.includes(county.name));
  }
  assert.equal(model.yourCounty(data, finney, 'lines'), 'Finney County was created in 1883. Its lines have moved 3 times since.');
  assert.match(model.yourCounty(data, finney, 'rush'), /first counted in 1880, with 568 people\. Its highest count was 40,523, in 2000\. In 2020 it was 38,470\./);
});

test('the ground file is named by its own bytes and covers the statewide drawing', async () => {
  const bytes = await readFile(`public${ground.href}`), grid = JSON.parse(bytes);
  assert.equal(ground.href, `/data/terrain/kansas-journey-ground-${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}.json`);
  const raw = Buffer.from(grid.feet, 'base64'), feet = Array.from({ length: raw.length / 2 }, (_, i) => raw.readUInt16LE(i * 2));
  assert.equal(feet.length, grid.width * grid.height);
  assert.ok((grid.width - 1) * grid.step >= data.width - grid.step && (grid.height - 1) * grid.step >= data.height - grid.step);
  // Kansas runs from 679 feet to 4,039 feet; averaging over about 1.5 miles trims the summit a little.
  assert.ok(Math.min(...feet) > 600 && Math.max(...feet) < 4400);
  assert.equal(Object.keys(ground.counties).length, 105);
});

test('the treaty layer leaves out the area whose dates belong to another nation', () => {
  assert.equal(data.treaties.length, 46);
  assert.ok(data.treaties.every(area => area.nations.length && area.dates.length));
});

test('drought classes and the worst year come from the unrounded index', () => {
  const county = name => data.counties.find(item => item.name === name);
  assert.equal(county('Barton County').drought[7], -3.96);
  assert.equal(model.frameAt(data, 'dust', 7.5 / 11).values[county('Barton County').fips], 'severe drought');
  assert.match(model.yourCounty(data, county('Graham County'), 'dust'), /was 1937:/);
});
