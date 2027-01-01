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
    modules[name] = /\.mjs$/.test(file) ? await import(new URL(`../${file}`, import.meta.url)) : await load(/\.json$/.test(file) ? file : `${file}.ts`);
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
    const steps = { nations: data.treatyDates.length, lines: 36, rush: 8, dust: 11, flood: 5, wells: 66, storms: 8, split: 46 };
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
  assert.ok(wells.heights['20055'] < -100); assert.equal(wells.values['20055'], 'down 113 feet');
  const split = model.frameAt(data, 'split', 1);
  for (const county of data.counties) if (county.people[1] < county.people[0] * 0.98) assert.ok(split.heights[county.fips] < 0, county.name);
});

test('the story figures match the tables they come from', () => {
  const text = Object.fromEntries(model.chapters(data).map(story => [story.id, story.text]));
  assert.match(text.rush, /103,116 people in 1860 and 1,880,999 in 1930\..*68 of the 105/);
  assert.match(text.split, /26% after 1980, to about 2,977,000 people\. But 77 of the 105/);
  assert.match(text.wells, /Haskell County the middle well fell about 173 feet/);
  assert.match(text.ground, /Montgomery County averages about 830 feet.*Greeley County, on the Colorado line, averages about 3,670/);
  // "By 1953 the rivers were low again": most gauged counties ran under their usual year.
  const share = year => data.counties.map(county => county.rivers?.[year - model.FLOOD[0]] ?? null).filter(value => value !== null).sort((a, b) => a - b);
  assert.ok(share(1953)[share(1953).length >> 1] < 60); assert.ok(share(1951)[share(1951).length >> 1] > 300);
});

test('every county gets a readable sentence in each chapter that speaks about one county', () => {
  for (const county of data.counties) for (const id of model.CHAPTER_IDS) {
    const line = model.yourCounty(data, county, id);
    if (id === 'nations' || id === 'now' || id === 'yours') { assert.equal(line, null, 'the treaty chapter makes no claim about a single county'); continue; }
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

const now = await load('app/journey-now.ts'), NOW = Date.parse('2026-12-26T07:31:00Z');
const metar = (name, lon, lat, tempC) => ({ station: 'KGCK', name, lon, lat, tempC, observedAt: '2026-12-26T07:15:00.000Z', windDirDeg: 180, windVariable: false, windKt: 10, gustKt: null, weather: null, clouds: [{ cover: 'CLR' }], ceilingCover: null });
const weather = { retrievedAt: '2026-12-26T07:31:00.000Z', records: [metar('Garden City Rgnl, KS, US', ...finney.center, 0), metar('Alva Muni, OK, US', -98.67, 36.77, -20)] };
const flowing = (value, more = {}) => ({ retrievedAt: '2026-12-26T07:31:00.000Z', data: { type: 'FeatureCollection', features: finney.gauges.map(([site]) => ({ type: 'Feature', geometry: null, properties: { monitoringLocationId: `USGS-${site}`, value, observedAt: '2026-12-26T06:45:00Z', ...more } })) } });
const ready = data => ({ data, failed: false }), down = { data: null, failed: true }, waiting = { data: null, failed: false };
const NBSP = /\u202f|\u00a0/g;

test('the live chapter shows the nearest station, then the largest gauge, each with its own time', () => {
  const live = { weather: ready(weather), rivers: ready(flowing(400)) };
  assert.ok(finney.gauges.length);
  const first = now.nowFrame(data, 0.2, live, finney.fips, NOW), second = now.nowFrame(data, 0.7, live, finney.fips, NOW);
  assert.equal(first.values['20055'], '32°F'); assert.equal(first.when.replace(NBSP, ' '), '1:31 AM CST');
  assert.equal(second.values['20055'], '400 cubic feet per second');
  const far = data.counties.find(county => county.name === 'Doniphan County');
  assert.equal(first.colors[far.fips], model.NO_DATA); assert.equal(first.values[far.fips], 'no station near enough');
  for (const frame of [first, second]) for (const { fips } of data.counties) assert.ok(Number.isFinite(frame.heights[fips]) && frame.heights[fips] >= 0 && frame.heights[fips] < 420);
  const words = now.nowWords(data, finney, live, NOW);
  assert.match(words.weather.replace(NBSP, ' '), /^32°F, clear sky\. Wind from the south at 12 mph\. Read at 1:15 AM CST at Garden City Rgnl, less than a mile from the middle of Finney County\.$/);
  assert.match(words.rivers.replace(NBSP, ' '), /: 400 cubic feet per second, read at 12:45 AM CST\.$/);
  assert.match(now.nowWords(data, null, live, NOW).weather, /^1 Kansas airport station has reported/, 'stations across the state line are not counted as Kansas');
});

test('a live source that is down, slow or missing a figure never looks like a reading', () => {
  for (const [source, unit, words] of [[down, /source did not answer/, /did not answer, so nothing is shown/], [waiting, /^Reading/, /^Reading the/]]) {
    const live = { weather: source, rivers: source };
    for (const t of [0.2, 0.7]) {
      const frame = now.nowFrame(data, t, live, null, NOW);
      assert.match(frame.unit, unit); assert.equal(frame.when, '');
      assert.deepEqual(new Set(Object.values(frame.colors)), new Set([model.NO_DATA])); assert.deepEqual(new Set(Object.values(frame.values)), new Set(['']));
    }
    for (const text of Object.values(now.nowWords(data, finney, live, NOW))) assert.match(text, words);
  }
  const iced = { weather: ready({ ...weather, records: [] }), rivers: ready(flowing(null, { qualifier: 'ICE' })) };
  assert.equal(now.nowFrame(data, 0.7, iced, null, NOW).values['20055'], 'no flow reading');
  assert.match(now.nowWords(data, finney, iced, NOW).rivers, /No river gauge in Finney County has a flow reading right now/);
  assert.match(now.nowWords(data, finney, iced, NOW).weather, /No airport station near Finney County/);
  assert.match(now.nowWords(data, finney, { weather: { data: weather, failed: true }, rivers: down }, NOW).weather, /^32°F.*latest refresh failed/);
});
