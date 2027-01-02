import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import * as lab from '../app/field-lab/lab-state.mjs';
import { kitTowns } from '../scripts/prepare-field-kit.mjs';

const json = async path => JSON.parse(await readFile(path, 'utf8')), cache = new Map();
async function deep(path) {
  if (cache.has(path)) return cache.get(path); const exports = {}, modules = {}; cache.set(path, exports);
  const code = ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true } }).outputText;
  for (const [, name] of code.matchAll(/require\("(\.[^"]+)"\)/g)) { const at = new URL(name, new URL(path, 'file:///')).pathname.slice(1); modules[name] = at.endsWith('.mjs') ? await import(`../${at}`) : at.endsWith('.json') ? { __esModule: true, default: await json(at) } : await deep(`${at}.ts`); }
  new Function('exports', 'require', code)(exports, name => modules[name] ?? assert.fail(name)); return exports;
}
const shadow = await deep('app/field-lab/shadow-model.ts'), stars = await deep('app/field-lab/stars-model.ts'), store = await deep('app/field-lab/kit-store.ts'), facts = await deep('app/field-lab/kit-facts.ts'), sky = await deep('app/night-sky.ts');
const near = (a, b, by, note = '') => assert.ok(Math.abs(a - b) <= by, `${note} ${a} is not within ${by} of ${b}`), RAD = Math.PI / 180;
const town = name => store.TOWNS.find(item => item.name === name), LIBERAL = town('Liberal'), OBERLIN = town('Oberlin');

test('every town is where its source puts it, in the county that holds it', async () => {
  const file = await json('app/field-lab/kit.generated.json'), sources = await json('app/field-lab/sources.generated.json'); assert.deepEqual(file.towns, await kitTowns()); assert.equal(file.towns.length, 738);
  for (const [name, fips] of [['Liberal', '20175'], ['Oberlin', '20039'], ['Wichita', '20173'], ['Garden City', '20055'], ['Goodland', '20181']]) assert.equal(town(name).county, fips);
  const print = value => createHash('sha256').update(value).digest('hex'); assert.equal(sources.shadow, print(JSON.stringify(file.towns))); assert.equal(sources.stars, print(await readFile('app/night-sky-catalog.json')));
});

// A second, separate calculation: watch the sun cross the sky minute by minute with the night sky's own equations, and keep the shortest shadow.
function shortest(date, lon, lat, stick) {
  let high = -90, when = 0; const noon = Date.parse(`${date}T12:00:00Z`) - lon * 240_000;
  for (let ms = noon - 30 * 60_000; ms <= noon + 30 * 60_000; ms += 20_000) { const { ra, dec } = sky.sunEquatorial(ms), { altitude } = sky.horizontalPosition(ra, dec, ms, lon, lat); if (altitude > high) { high = altitude; when = ms; } }
  const bend = 1.02 / 60 / Math.tan((high + 10.3 / (high + 5.11)) * RAD); return { shadow: stick / Math.tan((high + bend) * RAD), when };
}
test('shadows match a second calculation every month, at the south edge, the middle and the north edge of Kansas', () => {
  for (let month = 1; month <= 12; month++) for (const [lat, lon] of [[36.993, -101.9], [38.5, -98.4], [40.003, -94.7]]) {
    const date = `2027-${String(month).padStart(2, '0')}-15`, second = shortest(date, lon, lat, 39.37), mine = shadow.shadowAt(lat, lon, date, 39.37);
    near(mine, second.shadow, 0.05, date); near(shadow.solarNoon(date, lon), second.when, 75_000, date); near(shadow.latitudeFrom({ date, stick: 39.37, shadow: second.shadow }, lon), lat, 0.04, date);
  }
  near(shadow.shadowAt(38.5, -98.4, '2027-01-02', 39.37), 71.9, 0.3); near(shadow.shadowAt(37, -98.4, '2027-06-21', 39.37), 9.5, 0.15);
});
test('a longer stick or a different day gives the same place', () => {
  for (const [date, stick] of [['2027-01-02', 39.37], ['2027-01-09', 60], ['2027-06-21', 12], ['2027-10-15', 96]]) near(shadow.latitudeFrom({ date, stick, shadow: shadow.shadowAt(38.2, -99, date, stick) }, -99), 38.2, 1e-6);
});
test('the band is honest: winter is kinder than June, more tries narrow it, and tries that disagree widen it', () => {
  const lonOf = () => -100.9, at = (date, extra = 0) => ({ date, stick: 39.37, shadow: shadow.shadowAt(37.04, -100.9, date, 39.37) + extra, town: LIBERAL.id }), january = at('2027-01-02'), june = at('2027-06-21');
  near(shadow.slack(january) * shadow.milesPerDegree(38), 19.5, 1.5); assert.ok(shadow.slack(june) > shadow.slack(january) * 2.5); near(shadow.softEdge(39.37, january.shadow), 1.5, 0.15);
  const one = shadow.together([january], lonOf), three = shadow.together([january, january, january], lonOf), apart = shadow.together([at('2027-01-02', -5), january, at('2027-01-02', 5)], lonOf); near(three.off, one.off / Math.sqrt(3), 1e-9); assert.ok(apart.off > three.off * 2); near(one.lat, 37.04, 1e-6);
  near(shadow.milesPerDegree(38.5), 68.98, 0.02);
});
test('two shadows give the size of the Earth, and two places too close together give nothing', () => {
  const lonOf = id => store.townOf(id).lon, read = (place, date, slip = 0) => shadow.together([{ date, stick: 39.37, shadow: shadow.shadowAt(place.lat, place.lon, date, 39.37) + slip, town: place.id }], lonOf);
  const right = shadow.earthFrom(read(LIBERAL, '2027-01-02'), read(OBERLIN, '2027-01-02'), LIBERAL.lat, OBERLIN.lat); near(right.around, shadow.AROUND, 60); near(right.miles, 192, 2); assert.ok(right.low < 22_500 && right.high > 28_000);
  // Different days work too, because the sun's own movement between them is taken out. So does asking the other way around.
  near(shadow.earthFrom(read(OBERLIN, '2027-01-20'), read(LIBERAL, '2027-01-02'), OBERLIN.lat, LIBERAL.lat).around, right.around, 1); near(shadow.earthFrom(read(LIBERAL, '2027-01-02', 0.25), read(OBERLIN, '2027-01-02', -0.25), LIBERAL.lat, OBERLIN.lat).around, 26_400, 400);
  const close = shadow.earthFrom(read(LIBERAL, '2027-01-02'), read(town('Sublette'), '2027-01-02'), LIBERAL.lat, town('Sublette').lat); assert.equal(close.around, null);
});
test('the numbers in a sent link are read back exactly, stay out of the address the site sees, and nothing odd gets in', () => {
  const item = { date: '2027-01-02', stick: 39.37, shadow: 68.25, town: LIBERAL.id }, mark = shadow.sendMark(item), knows = id => !!store.townOf(id); assert.deepEqual(shadow.readMark(mark, knows), item); assert.equal(mark[0], '#');
  for (const bad of ['', '#with=', '#with=2027-01-02,1,39.37,68', `#with=2027-99-99,${LIBERAL.id},39.37,68`, `#with=2027-01-02,${LIBERAL.id},0,68`, `#with=2027-01-02,${LIBERAL.id},39.37,1e9`, '#with=<script>']) assert.equal(shadow.readMark(bad, knows), null, bad);
  for (const tool of ['shadow', 'stars']) { assert.equal(lab.labSearch({ tool }), `?tool=${tool}`); assert.deepEqual(lab.readLab(`?tool=${tool}`), { tool, state: { tool } }); assert.throws(() => lab.validateLabState({ tool, shadow: 60 })); }
});
test('what is kept on the device survives a round trip, and damage is dropped', () => {
  const item = { date: '2027-01-02', stick: 39.37, shadow: 68.25, town: LIBERAL.id }, kit = { ...store.EMPTY, town: LIBERAL.id, shadow: { guess: 50, out: true, tries: [item], other: null }, stars: { guess: 12, out: false, pattern: 'triangle', counts: [{ date: '2027-01-02', pattern: 'orion', seen: 9 }] } };
  assert.deepEqual(store.parseKit(JSON.stringify(kit)), kit); for (const bad of [null, '', '{', '[]', '{"v":2}', '"x"']) assert.deepEqual(store.parseKit(bad), store.EMPTY);
  assert.deepEqual(store.parseKit(JSON.stringify({ ...kit, town: 'nowhere', shadow: { tries: [item, { ...item, shadow: -4 }, { ...item, town: '0' }, 7] } })), { ...kit, town: null, shadow: { guess: null, out: false, tries: [item], other: null } });
});

const all = stars.starsOf(await json('app/night-sky-catalog.json'));
test('the stars inside each pattern match a second way of asking, and the answer key holds', () => {
  const key = id => { const list = stars.insideOf(id, all); return [3, 4, 4.5, 5, 5.5].map(mag => list.filter(star => star.mag <= mag).length); };
  assert.deepEqual(key('orion'), [4, 8, 11, 22, 29]); assert.deepEqual(key('triangle'), [2, 6, 13, 27, 47]);
  for (const id of ['orion', 'triangle']) {
    // On a flat picture of this kind, straight lines between stars stay straight, so a plain crossing test works.
    const middle = stars.middleOf(id), corners = stars.PATTERNS[id].corners.map(([, ra, dec]) => stars.flat(middle, ra, dec)), holds = ([x, y]) => corners.reduce((odd, [ax, ay], i) => { const [bx, by] = corners.at(i - 1); return ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !odd : odd; }, false);
    const second = all.filter(star => { const at = stars.flat(middle, star.ra, star.dec); return at && holds(at) && !corners.some(corner => Math.hypot(corner[0] - at[0], corner[1] - at[1]) < 0.1); }), mine = stars.insideOf(id, all); assert.ok(second.length >= mine.length && second.length <= mine.length + 2, `${id} ${second.length} ${mine.length}`);
    for (const star of mine) assert.ok(holds(stars.flat(middle, star.ra, star.dec)));
  }
});
test('a count names the faintest star in view, and more stars than the list holds is said, not capped', () => {
  const orion = stars.insideOf('orion', all), ten = stars.limitOf(orion, 10); assert.ok(ten.from <= ten.to && ten.from > 3.5 && ten.to < 5); assert.equal(stars.limitOf(orion, 29).beyond, true); assert.equal(stars.limitOf(orion, 40).beyond, true); assert.equal(stars.limitOf(orion, 0).beyond, false);
  for (let n = 1; n < orion.length; n++) assert.equal(orion.filter(star => star.mag <= stars.limitOf(orion, n).from).length >= n, true); assert.equal(stars.middleCount([9, 12, 10].map(seen => ({ seen }))), 10);
});
test('the evening it offers is dark, moonless and has the pattern high, all year', () => {
  for (let month = 0; month < 12; month++) {
    const noon = Date.UTC(2027, month, 3, 18), found = stars.nextEvening(noon, noon, -98.4, 38.5); assert.ok(found, `month ${month + 1}`); const { ra, dec } = sky.sunEquatorial(found.from);
    assert.ok(sky.horizontalPosition(ra, dec, found.from, -98.4, 38.5).altitude <= -15); assert.ok(sky.horizontalPosition(...stars.middleOf(found.pattern), found.best, -98.4, 38.5).altitude >= 32); if (month < 2) assert.equal(found.pattern, 'orion'); if (month > 5 && month < 10) assert.equal(found.pattern, 'triangle');
  }
});
test('every fact fits in under 20 words, and the table says it was measured at home', () => {
  const words = text => text.split(/\s+/).length;
  for (const place of [LIBERAL, town('Kansas City'), store.TOWNS.reduce((a, b) => b.name.length > a.name.length ? b : a)]) for (const slip of [0, 9, -20]) { const tries = [{ date: '2027-01-02', stick: 39.37, shadow: shadow.shadowAt(place.lat, place.lon, '2027-01-02', 39.37) + slip, town: place.id }], read = shadow.together(tries, id => store.townOf(id).lon); const fact = facts.shadowFact(read, place, tries.length, false); assert.ok(words(fact.sentence) < 20, fact.sentence); assert.match(facts.shadowTable(tries, read, false), /measured at home/); assert.match(facts.shadowTable(tries, read, true), /example, calculated and not measured/); assert.doesNotMatch(facts.shadowTable(tries, read, true), /by a visitor/); }
  const orion = stars.insideOf('orion', all); for (const seen of [0, 1, 12, 29, 44]) assert.ok(words(facts.starFact(orion, 'orion', seen, false).sentence) < 20); assert.equal(facts.starTable(orion, 'orion', [{ date: '2027-01-02', pattern: 'orion', seen: 9 }], 9, false).trim().split('\r\n').length, 30); assert.match(facts.starTable(orion, 'orion', [], 8, true), /an example, not measured/);
});
