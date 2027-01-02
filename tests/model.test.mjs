// The model at the front door: its address, its figures and what its card says. Pages in a browser: tests/opening-menu.browser.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import ts from 'typescript';

const native = createRequire(import.meta.url), cache = new Map();
async function load(path) {
  if (cache.has(path)) return cache.get(path);
  if (path.endsWith('.json')) return { __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) };
  const modules = {}, exports = {};
  cache.set(path, exports);
  const code = ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true } }).outputText;
  for (const [, name] of code.matchAll(/require\("([^"]+)"\)/g)) {
    if (!name.startsWith('.')) { modules[name] = native(name); continue; }
    const file = new URL(name, new URL(path, 'file:///')).pathname.slice(1);
    modules[name] = await load(/\.(json|mjs|ts)$/.test(file) ? file : `${file}.ts`);
  }
  new Function('exports', 'require', code)(exports, name => modules[name] ?? assert.fail(name));
  return exports;
}
const { fromAddress, toAddress, START } = await load('app/arrive/model-address.ts');
const { TOPICS, LOOKS, stepOf, isLive } = await load('app/arrive/topics.ts');
const { figures, borders, gaugeNames } = await load('app/arrive/figures.ts');
const { ROLES, roleTables } = await load('app/arrive/roles.ts');
const { DATASET_GROUPS } = await load('app/dataset-downloads.ts');
const { SITE_PAGES } = await load('app/site-pages.ts');
const { OFFICIAL_CONTEXT_SOURCES } = await load('app/live-context.ts');
const { answerFor, standoutFor, standoutPair, against, yearsRedrawn, historyYears } = await load('app/arrive/answers.ts');
const { droughtMap, smokeMap } = await load('app/arrive/live.ts');
const { paceOf, QUICKEST } = await load('app/arrive/pace.ts');
const { turnedEye, zoomedAt, keptIn, stepped, isStraight, STRAIGHT, NEAREST, filling } = await load('app/arrive/hold.ts');
const { nearNames, apart, townsFrom } = await load('app/arrive/near-names.ts');
const weather = await load('app/arrive/weather.ts');
const { noaaRadarPictureUrl } = await load('app/noaa-radar.ts');
const { echoes, strengthOf } = await load('app/arrive/radar-colors.ts');
const { COUNTY_PAGES } = await load('app/county-pages.ts');
const { tables, edition } = figures(), fipsOf = slug => COUNTY_PAGES.find(item => item.slug === slug).fips;
const kansas = JSON.parse(await readFile('app/arrive/kansas.generated.json', 'utf8'));
const facts = change => ({ topic: null, shown: 'now', table: null, at: 0, live: null, liveDay: null, stale: false, waiting: false, near: null, warnings: [], alertsKnown: true, flow: null, gauges: null, feet: 1500, eras: [], ...change });

test('an address says exactly what is shown, and nothing it does not know', () => {
  for (const address of ['', '?topic=farms', '?topic=farms&show=corn&year=1988&place=finney&with=ford', '?topic=weather', '?topic=water&show=drought&place=riley', '?place=sumner', '?topic=history&year=1868', '?for=farmer', '?for=farmer&place=sumner', '?for=farmer&year=1990', '?for=scientist&topic=water&show=levels', '?for=historian&topic=farms'])
    assert.equal(toAddress(fromAddress(address, COUNTY_PAGES), COUNTY_PAGES), address);
  assert.equal(toAddress(START, COUNTY_PAGES), '');
  for (const [address, tidy] of [['?topic=nope&place=nowhere', ''], ['?for=nobody', ''], ['?for=farmer&topic=farms', '?for=farmer'], ['?for=__proto__', ''], ['?topic=farms&show=people', '?topic=farms'], ['?year=1990', ''], ['?topic=farms&year=0', '?topic=farms'], ['?with=ford', ''], ['?place=ford&with=ford', '?place=ford'], ['?topic=farms&show=__proto__&year=1e9', '?topic=farms']])
    assert.equal(toAddress(fromAddress(address, COUNTY_PAGES), COUNTY_PAGES), tidy, address);
});

test('six topics, a short choice in each, and every choice has its words and its record', () => {
  assert.deepEqual(TOPICS.map(topic => topic.label), ['Weather', 'Water', 'Farms', 'People', 'Ground', 'History']);
  for (const { options, label } of TOPICS) { assert.ok(options.length <= (label === 'Ground' || label === 'Weather' ? 5 : 4), label); for (const id of options) if (id !== 'now' && id !== 'borders' && id !== 'cut') { assert.ok(LOOKS[id], id); assert.equal(Boolean(tables[id]), !isLive(id), id); } }
  assert.match(edition, /^[0-9a-f]{12}$/);
});

test('every table has all 105 counties, only years with figures, and never a zero for a missing one', () => {
  for (const [id, { years, by, state }] of Object.entries(tables)) {
    assert.equal(Object.keys(by).length, 105, id); assert.ok(years.every((year, i) => !i || year > years[i - 1]), id);
    for (const [fips, row] of Object.entries(by)) { assert.equal(row.length, years.length, `${id} ${fips}`); assert.ok(row.every(value => value === null || Number.isFinite(value)), `${id} ${fips}`); }
    years.forEach((year, i) => assert.ok(Object.values(by).some(row => row[i] !== null), `${id} ${year}`)); if (state) assert.equal(state.length, years.length);
    for (const row of Object.values(by)) for (const value of row) if (value !== null) assert.ok(stepOf(LOOKS[id], value) >= 0, `${id} ${value} has a color`);
  }
  assert.equal(tables.warmth.years[0], 1895); assert.equal(tables.flow.years[0], 1896); assert.equal(tables.wheat.years[0], 1926); assert.equal(tables.cattle.years[0], 1975); assert.equal(tables.people.years[0], 1860); assert.equal(tables.quakes.years[0], 1981);
  assert.ok(Object.values(tables.homes.by).some(row => row.every(value => value === null)), 'a county with no permit office has no figure, not zero');
});

test('wells and mines counts the Drill\'s own holes, says what has no date, and keeps people out of old mines', () => {
  const { years, by, state } = tables.deep, at = years.length - 1, holes = fips => answerFor(fips, facts({ topic: 'ground', shown: 'deep', table: tables.deep }));
  assert.equal(years[0], 1900); assert.ok(state[at] > 330_000 && state[at] < 435_713); assert.equal(state[at], Object.values(by).reduce((sum, row) => sum + row[at], 0));
  const { source, counties } = native('../app/arrive/deep-wells.generated.json');
  const undated = Object.values(counties).reduce((sum, row) => sum + row.undated, 0);
  assert.equal(Object.keys(counties).length, 105);
  assert.equal(state[0], 136, 'the first cumulative point includes 63 earlier holes');
  assert.equal(source.earlier, 63);
  assert.equal(state[at], 339766);
  assert.equal(state[at] + undated + source.thisYear + source.outside, source.holes);
  for (const row of Object.values(by)) assert.ok(row.every((value, i) => !i || value >= row[i - 1]), 'a hole stays drilled');
  const crawford = holes(fipsOf('crawford')).text;
  assert.match(crawford, /by year-end, 1900\./);
  assert.match(crawford, /no date\. Maps copied in 2026 show about 265 old coal mines and \d+ pits\. Old mines are dangerous\. Stay out\./);
  assert.doesNotMatch(holes(fipsOf('barton')).text, /coal/); assert.doesNotMatch(JSON.stringify(tables.deep), /lease|operator|compan/i);
});

test('the card answers with one figure, its date and its source', () => {
  const sumner = fipsOf('sumner'), at = tables.wheat.years.indexOf(1990), wheat = answerFor(sumner, facts({ topic: 'farms', shown: 'wheat', table: tables.wheat, at }));
  assert.equal(`${wheat.lead} ${wheat.unit}`, '15.3 million bushels'); assert.match(wheat.text, /1990\. That is the most of any county\. About 1 in every 31 bushels of Kansas wheat\./); assert.match(wheat.source, /Agricultural Statistics/);
  const none = Object.entries(tables.homes.by).find(([, row]) => row.every(value => value === null))[0], missing = answerFor(none, facts({ topic: 'people', shown: 'homes', table: tables.homes }));
  assert.equal(missing.lead, 'No figure'); assert.equal(missing.value, null); assert.match(missing.text, /does not mean zero/);
  const butler = answerFor(fipsOf('butler'), facts({ topic: 'history', shown: 'borders', eras: borders() })); assert.equal(butler.lead, '1855'); assert.doesNotMatch(butler.text, /land of|belong|empty|tribe/i);
  const barton = answerFor(fipsOf('barton'), facts({ topic: 'water', shown: 'levels', table: tables.levels, at: tables.levels.years.length - 1 }));
  assert.equal(barton.lead, 'No figure'); assert.match(barton.text, /three wells that have been measured since the 1960s, and this county has fewer\. Its last figure is for 2015\.$/, 'Barton has 23 wells read in 2026, so the reason is the old record');
  assert.equal(answerFor(sumner, facts({ topic: 'ground' })).lead, '1,500');
  assert.equal(answerFor(sumner, facts({ topic: 'water', gauges: [], flow: { type: 'FeatureCollection', features: [] } })).lead, 'No gauge');
  assert.match(answerFor(sumner, facts({ topic: 'weather', warnings: ['Winter Storm Warning'] })).text, /In force: Winter Storm Warning/);
  assert.equal(answerFor(sumner, facts({ topic: 'weather', alertsKnown: false })).text.includes('No weather alert'), false, 'silence is not an all-clear');
  assert.equal(answerFor(sumner, facts({ topic: 'water', shown: 'drought' })).lead, 'No answer');
  assert.equal(answerFor(sumner, facts({ waiting: true })).value, null);
});

test('before a topic is chosen the card opens on the fact that sets the county apart, then on now', async () => {
  const list = JSON.parse(await readFile('app/county-arrival.generated.json', 'utf8')).facts, now = { topic: null, shown: 'now' }, near = { degrees: 41, place: 'Manhattan', observedAt: '2027-01-02T04:52:00Z' };
  for (const [fips, fact] of Object.entries(list)) {
    const said = standoutFor(fact, 'x', facts(now)); assert.equal(said.lead, fact.show, fips); assert.equal(said.text, fact.sentence); assert.ok(said.source.startsWith(fact.source.label)); assert.doesNotMatch(said.lead + said.also, /No reading|undefined/);
    if (fact.kind === 'rank' && fact.year) assert.ok(said.source.endsWith(String(fact.year)), 'a ranking names its year');
  }
  const riley = list['20161'], open = standoutFor(riley, 'riley', facts({ ...now, near, warnings: ['Dense Fog Advisory'] }));
  assert.match(open.also, /^In force: Dense Fog Advisory\. Now 41° at the Manhattan airport, /, 'an alert comes first'); assert.match(open.href, /^\/counties\/riley/);
  assert.match(standoutFor(riley, 'riley', facts({ ...now, near, stale: true })).also, /^At the last report 41°/); assert.equal(standoutFor(riley, 'riley', facts({ ...now, waiting: true })).also, '');
});

test('two counties with no temperature keep every alert in force in either of them', async () => {
  const list = JSON.parse(await readFile('app/county-arrival.generated.json', 'utf8')).facts, side = (fips, name, warnings) => ({ name, warnings, answer: standoutFor(list[fips], name, facts({ topic: null, shown: 'now', warnings })) });
  const [one, two] = standoutPair(side('20161', 'Riley County', ['Dense Fog Advisory']), side('20057', 'Ford County', ['High Wind Warning']));
  assert.equal(one.also, 'In force in Riley County: Dense Fog Advisory. In force in Ford County: High Wind Warning.'); assert.match(two.text, /^Riley County: .+ Ford County: ./); assert.match(one.source, /; /);
  assert.equal(standoutPair(side('20161', 'Riley County', []), side('20057', 'Ford County', []))[0].also, '');
});

test('two counties are compared only where a ratio means something', () => {
  const side = (name, value) => ({ name, answer: { value } });
  assert.equal(against(side('A County', 10), side('B County', 25), 'wheat'), 'B County’s figure is 2.5 times A County’s.');
  assert.equal(against(side('A County', 10), side('B County', 10), 'wheat'), 'The two are the same.');
  assert.equal(against(side('A County', 0), side('B County', 10), 'homes'), null); assert.equal(against(side('A County', null), side('B County', 10), 'homes'), null);
  for (const id of ['warmth', 'levels', 'flow']) assert.equal(against(side('A County', 1), side('B County', 2), id), null, id);
});

test('a county takes the driest level over half its land, and no drawing means no smoke drawn', () => {
  const square = (geoid, west) => ({ type: 'Feature', properties: { geoid, name: geoid }, geometry: { type: 'Polygon', coordinates: [[[west, 38], [west + 1, 38], [west + 1, 39], [west, 39], [west, 38]]] } });
  const over = (properties, west, east) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [[[west, 37.5], [east, 37.5], [east, 39.5], [west, 39.5], [west, 37.5]]] } });
  const outlines = { type: 'FeatureCollection', features: [square('20001', -98), square('20003', -96)] }, set = (...features) => ({ type: 'FeatureCollection', features });
  assert.deepEqual(droughtMap({ data: set(over({ dm: 0 }, -99, -97), over({ dm: 1 }, -99, -97.3), over({ dm: 2 }, -99, -97.7)) }, outlines).values, { 20001: 1, 20003: -1 });
  assert.deepEqual(smokeMap(set(), outlines).values, { 20001: -1, 20003: -1 });
  assert.equal(smokeMap(set(over({ density: 'Medium' }, -96.2, -95.9)), outlines).values['20003'], 2);
});

test('gauges and older borders travel separately and stay small', () => {
  assert.equal(Object.keys(gaugeNames()).length, 105); assert.ok(borders().length > 105);
  assert.ok(borders().every(era => era.start && era.end && era.path && !('kind' in era)));
});

test('the history years are exactly the ones whose last day shows new county lines', () => {
  const eras = borders(), drawn = year => JSON.stringify(eras.filter(era => era.start <= `${year}-12-31` && era.end >= `${year}-12-31`).map(era => era.path).sort());
  const changed = []; for (let year = 1856; year <= 2000; year++) if (drawn(year) !== drawn(year - 1)) changed.push(year);
  assert.deepEqual(yearsRedrawn(eras, 2026), [1855, ...changed, 2026]);
  assert.ok(changed.includes(1978), 'Riley and Geary changed in April 1978');
});

test('the warmth sentence fits a cold year as well as a warm one', () => {
  assert.doesNotMatch(LOOKS.warmth.most, /above|below/);
});

test('each kind of work offers only maps, pages, layers and tables the site has', () => {
  const TABLES = figures().tables, tables = roleTables(DATASET_GROUPS).map(item => item.id), pages = SITE_PAGES.map(item => item.href), layers = OFFICIAL_CONTEXT_SOURCES.map(item => item.id);
  assert.equal(new Set(ROLES.map(role => role.id)).size, ROLES.length);
  for (const { id, views, asks, open, data, county } of ROLES) {
    assert.ok(asks.length === 2 || asks.length === 3, id);
    for (const { words, topic, shown, year } of asks) { assert.match(words, /\?$/); assert.ok(TOPICS.find(item => item.id === topic).options.includes(shown), `${id} ${words}`); if (year !== null) assert.ok((shown === 'borders' ? yearsRedrawn(borders(), 2026) : TABLES[shown].years).includes(year), `${id} ${words}`); }
    assert.ok(views.length >= 3 && views.length <= 6, id); assert.equal(open.length, 3, id); assert.ok(TOPICS.some(topic => topic.id === county), id);
    for (const { topic, shown } of views) assert.ok(TOPICS.find(item => item.id === topic).options.includes(shown), `${id} ${topic} ${shown}`);
    for (const set of data) assert.ok(tables.includes(set), `${id} ${set}`);
    for (const { href } of open) { const url = new URL(href, 'http://x'); if (url.pathname === '/') { for (const layer of url.searchParams.get('ctx').split(',')) assert.ok(layers.includes(layer), `${id} ${layer}`); } else assert.ok(pages.includes(url.pathname), `${id} ${href}`); }
  }
});

test('the years play slowly enough for everybody, and a long gap lasts longer than one year', () => {
  for (const [id, { years }] of Object.entries(tables)) for (const calm of [false, true]) years.slice(1).forEach((_, at) => { const wait = paceOf(years, at, calm); assert.ok(wait >= QUICKEST && wait <= 2700, `${id} ${years[at]}`); });
  assert.ok(QUICKEST >= 1000 / 3, 'never more than three changes a second');
  const { years } = tables.people; assert.equal(paceOf(years, 0, false), 3 * paceOf(years, years.length - 2, false)); assert.equal(paceOf(years, years.length - 2, true), 900);
});

test('the land turns, comes closer around the pointer, and never leaves the screen', () => {
  const eye = [0, -1090, 708], far = Math.hypot(...eye), near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is ${b}`);
  assert.equal(turnedEye(eye, STRAIGHT), eye, 'untouched, it is exactly the finished picture');
  for (const turn of [1, 3, -2]) for (const tilt of [-3, 0, 3]) { const [x, y, z] = turnedEye(eye, { ...STRAIGHT, turn, tilt }); near(Math.hypot(x, y, z), far); assert.ok(z > far * 0.29 && z < far, 'above the ground, and not straight over it'); }
  const closer = zoomedAt(STRAIGHT, 2, 100, -40); assert.deepEqual([closer.near, closer.x, closer.y], [2, -100, 40]); near((100 - closer.x) / closer.near, 100);
  assert.equal(zoomedAt(STRAIGHT, 99, 0, 0).near, NEAREST); assert.deepEqual(keptIn({ ...STRAIGHT, x: 300, y: 90 }, eye, 900, 260), STRAIGHT); for (const near of [1.5, 3, 5]) { const far = keptIn({ ...STRAIGHT, near, x: 1e5, y: -1e5 }, eye, 900, 260); assert.ok(far.x < (900 * near) / 2 && -far.y < (260 * near) / 2, 'the middle of the space always shows land'); }
  assert.ok(isStraight(stepped(stepped(STRAIGHT, 'left'), 'right'))); assert.ok(isStraight(stepped(stepped(STRAIGHT, 'closer'), 'farther'))); assert.equal(stepped(closer, 'whole'), STRAIGHT); assert.ok(isStraight({ ...STRAIGHT, turn: Math.PI * 2 }), 'once around is back where it was');
});

test('the radar shows only pictures that were taken, and says when they are old', () => {
  const now = Date.parse('2027-06-01T20:00:00.000Z'), ago = minutes => new Date(now - minutes * 6e4).toISOString(), frames = [90, 61, 40, 24, 8, 4].map(ago);
  assert.deepEqual([...weather.lastHour(frames, now)], frames.slice(1), 'the hour before the newest one');
  assert.deepEqual([...weather.lastHour([ago(90), ago(61)], now)], [], 'an hour old is not now'); assert.deepEqual([...weather.lastHour([], now)], []);
  for (const calm of [false, true]) for (let at = 0; at < 5; at++) assert.ok(weather.radarPace(frames, at, calm) >= QUICKEST);
  assert.ok(weather.radarPace(frames, 2, false) > weather.radarPace(frames, 4, false), 'a gap lasts longer');
  assert.equal(weather.radarWords({ rain: 0, any: 0 }, ago(4), now), 'No rain or snow on the radar at 2:56 PM.');
  assert.match(weather.radarWords({ rain: 0.24, any: 0.3 }, ago(4), now), /^Rain or snow over about 24% of Kansas on the radar/); assert.match(weather.radarWords({ rain: 0.24, any: 0.3 }, ago(40), now), /at 2:20 PM\. Nothing newer has come in\.$/);
  const box = weather.radarBox(kansas), url = new URL(noaaRadarPictureUrl(ago(4), box, 1024, 535));
  assert.ok(Math.abs(box.west + 102.1) < 0.05 && Math.abs(box.north - 40.04) < 0.05 && Math.abs(box.south - 36.95) < 0.05 && Math.abs(box.east + 94.55) < 0.05); assert.equal(url.searchParams.get('time'), ago(4)); assert.throws(() => noaaRadarPictureUrl('now', box, 10, 10));
  const dots = new Uint8ClampedArray(40000), paint = (from, to, color) => { for (let i = from; i < to; i++) dots.set(color, i * 4); };
  assert.deepEqual({ ...echoes(dots, 10000) }, { rain: 0, any: 0 }); paint(0, 1, [0, 255, 0, 255]); assert.equal(echoes(dots, 10000).rain, 0, 'one point is noise');
  paint(0, 500, [29, 206, 206, 255]); assert.deepEqual({ ...echoes(dots, 10000) }, { rain: 0, any: 0.05 }); assert.match(weather.radarWords({ rain: 0, any: 0.05 }, ago(4), now), /^Faint echoes over about 5% of Kansas on the radar at 2:56 PM, perhaps light snow\.$/); paint(0, 1000, [0, 200, 0, 255]); assert.equal(echoes(dots, 10000).rain, 0.1); paint(0, 1000, [119, 119, 119, 102]); assert.equal(echoes(dots, 10000).any, 0, 'the faintest gray is not counted');
  assert.deepEqual([[1, 160, 246], [0, 179, 243], [255, 0, 0], [74, 163, 163]].map(color => strengthOf(...color)), [15, 14, 55, 8]);
});

test('the wind points where it is going, and an alert keeps its own shape', () => {
  const record = change => ({ station: 'KICT', name: 'Wichita/Eisenhower Arpt, KS, US', lon: -97.43, lat: 37.65, windKt: 10, windDirDeg: 180, windVariable: false, ...change });
  const south = weather.windOf(record({})); assert.equal(weather.windWords(south), '12 mph from the south'); const tip = weather.windArrow(south, 1).at(-1); assert.ok(tip[1] < -8 && Math.abs(tip[0]) < 0.01, 'a south wind blows north, up the page');
  const west = weather.windArrow({ from: 270, mph: 30 }, 1).at(-1); assert.ok(west[0] > tip[1] * -1 && Math.abs(west[1]) < 0.01, 'a west wind blows east, and a stronger one is longer');
  assert.equal(weather.windWords(weather.windOf(record({ windKt: 0, windDirDeg: 0 }))), 'calm'); assert.equal(weather.windWords(weather.windOf(record({ windKt: 4, windVariable: true, windDirDeg: null }))), '5 mph');
  const winds = weather.windsNow([record({ station: 'KAAA', lon: -97.4 }), record({}), record({ station: 'KXXX', windKt: null, lon: -99 }), record({ station: 'KMCI', lon: -94.3, lat: 39.3 })], ['KICT'], 0.6); assert.deepEqual(winds.map(wind => wind.station), ['KICT'], 'known airports first, none without a reading and none outside Kansas');
  const alert = (id, counties) => ({ id, event: 'Tornado Warning', counties }), square = { type: 'Polygon', coordinates: [[[-97.5, 37.5], [-97, 37.5], [-97, 38], [-97.5, 37.5]]] };
  const shown = weather.warningsNow(kansas, [alert('a', ['20173', '20015']), alert('b', ['20055'])], [{ type: 'Feature', id: 'a-geometry', geometry: square }, { type: 'Feature', id: 'b-KSZ061', geometry: square }], ['20001', '20055']);
  assert.equal(shown.shapes.length, 1); assert.deepEqual([...shown.named], ['20055'], 'the storm path, not its counties'); assert.equal(weather.warningsNow(kansas, [alert('c', ['20000'])], [], ['20001', '20055']).named.size, 2);
  assert.match(answerFor('20173', facts({ topic: 'weather', wind: '12 mph from the south', near: { place: 'Wichita', degrees: 40, observedAt: '2027-06-01T20:00:00.000Z' } })).text, /Wind 12 mph from the south\./);
});

test('close up, large towns are named first, then rivers, then small towns, and no name covers another', async () => {
  const towns = JSON.parse(await readFile('app/kansas-place-search.generated.json', 'utf8')), records = JSON.parse(await readFile('app/light-table/records.generated.json', 'utf8')), { rivers } = JSON.parse(await readFile(`public${records.hrefs.rivers}`, 'utf8'));
  const room = { left: 0, top: 100, right: 1280, bottom: 600 }, card = { left: 900, top: 80, right: 1280, bottom: 430 }, ask = (scale, change = {}) => nearNames({ towns, rivers, said: new Set(), scale, room, taken: [card], most: 60, kept: new Map(), where: (lon, lat) => { const x = 450 + (lon + 97.4) * 132 * scale, y = 350 - (lat - 37.7) * 169 * scale; return { x, y, shown: x > 0 && x < 1280 && y > 0 && y < 700 }; }, ...change });
  const people = new Map(towns.map(town => [`${town[0]}-${town[2]}`, town[5]])), box = item => ({ left: item.x - item.name.length * 3, right: item.x + item.name.length * 3, top: item.y - (item.kind === 'town' ? 20 : 8), bottom: item.y + 3 });
  for (const scale of [1.2, 2, 3, 6]) {
    const names = ask(scale); assert.ok(names.length > 4, `${scale}`); assert.equal(new Set(names.map(item => item.id)).size, names.length);
    names.forEach((item, i) => { assert.ok(apart(box(item), card), `${item.name} is clear of the card`); for (const other of names.slice(i + 1)) assert.ok(apart(box(item), box(other)), `${item.name} and ${other.name}`); if (item.kind === 'town') assert.ok(people.get(item.id) >= townsFrom(scale)); });
    const last = names.findLastIndex(item => item.kind === 'river'); if (last > 0) assert.ok(names.slice(last + 1).every(item => people.get(item.id) < 2500), 'small towns come after the rivers');
  }
  assert.ok(ask(6).some(item => item.name === 'Arkansas River') && ask(6).some(item => item.name === 'Wichita')); assert.ok(!ask(6, { said: new Set(['Wichita']) }).some(item => item.name === 'Wichita'), 'a town already named is not named twice'); assert.equal(ask(6, { most: 5 }).length, 5);
  assert.ok(!ask(1.2).some(item => people.get(item.id) < 10000)); assert.equal(filling({ width: 40, height: 30 }, { width: 840, height: 300 }), 8.4); assert.equal(filling({ width: 4, height: 3 }, { width: 840, height: 300 }), 14, 'never closer than its drawing can bear'); assert.equal(keptIn({ ...STRAIGHT, near: 9 }, [0, -1, 1], 100, 100, 8).near, 8);
});

test('a cut through the ground is real logs only: one for each two miles, the deepest, with its gaps left open', async () => {
  const { readLine, validCuts, lineLatitude, lineAt, stepAt, madeOf, logWords, waterWords, stretchOf, STEPS, SHOWN_FEET, GAP, UNCLEAR, KINDS, FIRST_LINE } = await load('app/arrive/cuts.ts'), { drawn } = await load('app/arrive-model.ts'), { kmPerUnit } = await load('app/light-table-model.ts');
  const { gunzipSync } = await import('node:zlib'), { createHash } = await import('node:crypto'), map = JSON.parse(await readFile('app/arrive/kansas.generated.json', 'utf8')), about = JSON.parse(await readFile('app/arrive/cuts.generated.json', 'utf8')), bytes = await readFile('public/data/subsurface/cuts/cuts.json.gz');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), about.sha256); assert.ok(bytes.length < 260_000, 'the one file stays small');
  const cuts = JSON.parse(gunzipSync(bytes)); assert.ok(validCuts(cuts)); assert.ok(!validCuts({ lines: [] })); assert.ok(!validCuts(null));
  const all = cuts.lines.map((_, line) => readLine(cuts, line)); assert.deepEqual(all.map(row => row.length), about.perLine); assert.ok(about.perLine.every(many => many > STEPS * 0.75), 'every line is mostly logged');
  all.forEach((logs, line) => {
    assert.equal(lineAt(lineLatitude(line)), line); assert.equal(new Set(logs.map(log => log.step)).size, logs.length, 'never two logs on one step');
    for (const log of logs) {
      assert.ok(Math.abs(log.lat - lineLatitude(line)) * 69 <= 2.01, `${line} ${log.step} is within two miles of the line`); assert.equal(stepAt(drawn(map, log.lon, log.lat)[0]), log.step);
      let foot = 0; for (const [top, bottom, kind] of log.layers) { assert.equal(top, foot); assert.ok(bottom > top && bottom <= SHOWN_FEET); assert.ok(kind === GAP || KINDS[kind]); foot = bottom; } assert.ok(foot <= log.depth || foot === SHOWN_FEET, 'nothing is drawn below the log');
    }
  });
  // The same wells in the Drill's own file: each packed log is there, and no deeper one stands on its step.
  const tile = JSON.parse(await readFile('public/data/subsurface/manifest.json', 'utf8')).tiles[40], wells = JSON.parse(gunzipSync(await readFile(`public/data/subsurface/${tile.id}.json.gz`))).filter(row => row.kind === 'well' && row.intervals.length && row.coordinates[1] >= 37 && row.coordinates[1] < 40); let met = 0;
  for (const { coordinates: [lon, lat], intervals } of wells) { const log = all[lineAt(lat)].find(item => item.step === stepAt(drawn(map, lon, lat)[0])); assert.ok(log); const deep = Math.max(...intervals.map(item => item.bottom)); assert.ok(deep <= log.depth + 1); if (Math.round(deep) === log.depth) met++; } assert.ok(wells.length > 50 && met > 0);
  const log = { depth: 210, year: 1985, water: 82, layers: [[0, 40, 0], [40, 60, GAP], [60, 210, 3]] }; assert.equal(madeOf(log), 'mostly shale'); assert.equal(madeOf({ layers: [[0, 15, 1], [15, 300, UNCLEAR]] }), 'some sand and gravel, the rest unclear', 'a little of one thing is never "mostly"'); assert.equal(madeOf({ layers: [[0, 200, 1], [200, 300, UNCLEAR]] }), 'mostly sand and gravel'); assert.equal(madeOf({ layers: [[0, 50, 0], [50, 100, 1]] }), 'clay, silt and soil, then sand and gravel'); assert.equal(madeOf({ layers: [[0, 9, 5]] }), null);
  assert.equal(logWords(log), '210 feet, drilled in 1985'); assert.equal(logWords({ ...log, year: null }), '210 feet'); assert.equal(waterWords(log), 'Water stood 82 feet down when the well was made.'); assert.equal(waterWords({ water: null }), '');
  const { CUT_FRAMES } = await load('app/arrive/frame.ts'); for (const { deep } of Object.values(CUT_FRAMES)) assert.ok(stretchOf(deep, kmPerUnit(map)) > 1000, 'the page says more than 1,000 times');
  const facts = { topic: 'ground', shown: 'cut', table: null, at: 0, live: null, liveDay: null, stale: false, waiting: false, near: null, warnings: [], alertsKnown: false, flow: null, gauges: null, feet: 1300, eras: [] };
  assert.equal(answerFor('20057', { ...facts, log }).text, 'The deepest log on the line here, from 1985: mostly shale. Water stood 82 feet down when the well was made.'); assert.equal(answerFor('20057', { ...facts, log: null }).lead, 'No log');
  for (const address of ['?topic=ground&show=cut', '?topic=ground&show=cut&line=37.66', '?topic=ground&show=cut&line=39.97&place=ford']) assert.equal(toAddress(fromAddress(address, COUNTY_PAGES), COUNTY_PAGES), address);
  for (const address of ['?topic=ground&show=cut&line=50', '?topic=ground&show=cut&line=x', `?topic=ground&show=cut&line=${lineLatitude(FIRST_LINE)}`]) assert.equal(toAddress(fromAddress(address, COUNTY_PAGES), COUNTY_PAGES), '?topic=ground&show=cut'); assert.equal(toAddress(fromAddress('?topic=ground&line=38', COUNTY_PAGES), COUNTY_PAGES), '?topic=ground');
});

test('a town of today gets a year only from a post office of its own name in its own county', async () => {
  const { readFileSync } = await import('node:fs'), posts = JSON.parse(readFileSync('app/arrive/town-posts.generated.json', 'utf8')), towns = JSON.parse(readFileSync('app/kansas-place-search.generated.json', 'utf8')), known = new Set(towns.filter(([, kind]) => kind === 'city' || kind === 'CDP').map(([name, , county]) => `${name}|${county}`));
  assert.equal(posts.towns, towns.filter(([, kind]) => kind === 'city' || kind === 'CDP').length); assert.ok(Object.keys(posts.years).length > 650 && Object.keys(posts.years).length < posts.towns);
  for (const [key, year] of Object.entries(posts.years)) { assert.ok(known.has(key), `${key} is a town of today`); assert.ok(Number.isInteger(year) && year >= 1828 && year <= 2021, `${key} has a year`); }
  assert.equal(posts.years['Topeka|Shawnee'], 1855); assert.equal(posts.years['Nicodemus|Graham'], 1877); assert.equal(posts.years['Leavenworth|Leavenworth'], 1871, 'the year of the office of that name, not of the town');
  assert.equal(Object.keys(posts.years).length, 695); assert.equal(posts.years['Jetmore|Hodgeman'], 1880, 'a county misprinted in the list is set right'); assert.equal(posts.years['Greensburg|Kiowa'], 1885);
  assert.equal(posts.years['Fort Atkinson|Ford'], undefined, 'an old fort is not a town of today'); assert.equal(posts.years['Leawood|Johnson'], undefined, 'no office of that name, so no year');
  // A dot must be drawn on the 3D land too: a canvas strokes nothing for a line with no length.
  const drawing = readFileSync('app/arrive/tornadoes.ts', 'utf8'); assert.match(drawing, /x1 === x2 && y1 === y2\) \{ pen\.arc\(/);
});
test('tornado paths are the recorded ones: each counted once, a missing end stays a dot, and the strongest is named', async () => {
  const { strongest, yearWords, isTracks, dayWords, TRACK_KINDS, trackKind } = await load('app/arrive/tornadoes.ts'), { tables } = figures(), table = tables.tornadoes, { readFileSync, readdirSync } = await import('node:fs');
  const source = JSON.parse(readFileSync(`public/labs-data/${readdirSync('public/labs-data').find(name => name.startsWith('tornado-tracks-'))}`, 'utf8')).data.records;
  assert.ok(isTracks(table.paths)); assert.deepEqual([table.years[0], table.years.at(-1)], [1950, 2025]);
  // Every record is there once, in its own year, and the state's figure is that count.
  table.years.forEach((year, i) => { const own = source.filter(row => row.year === year); assert.equal(table.paths[year].length, own.length, String(year)); assert.equal(table.state[i], own.length); assert.equal(table.paths[year].filter(track => track[0] === track[2] && track[1] === track[3]).length >= own.filter(row => !row.geometry).length, true, 'no end is made up'); });
  assert.equal(Object.values(table.paths).flat().filter(track => track[0] === track[2] && track[1] === track[3]).length >= source.filter(row => !row.geometry).length, true);
  // A county's figure is never more than the year's count, and a path that crosses two counties is counted in both.
  table.years.forEach((_, i) => { for (const row of Object.values(table.by)) assert.ok(row[i] <= table.state[i]); }); assert.ok(table.years.some((_, i) => Object.values(table.by).reduce((sum, row) => sum + row[i], 0) > table.state[i]));
  // Greensburg, May 4, 2007: the only EF5 of its year, in Kiowa County.
  const top = strongest(table.paths[2007]); assert.deepEqual([top.rating, top.count, top.first[5]], [5, 1, 504]); assert.ok(table.by['20097'][table.years.indexOf(2007)] >= 1);
  assert.equal(yearWords(2007, table.paths[2007]), `${table.paths[2007].length} tornadoes were recorded. The strongest was rated EF5, on May 4.`); assert.match(yearWords(1991, table.paths[1991]), /rated F5, on April 26\.$/);
  assert.equal(yearWords(2000, []), 'No tornado was recorded.'); assert.equal(yearWords(2000, [[1, 1, 1, 1, -1, 601, 0]]), '1 tornado was recorded. None was rated.'); assert.equal(dayWords(1231), 'December 31');
  assert.deepEqual([-1, 0, 1, 2, 3, 4, 5].map(trackKind).map(kind => TRACK_KINDS[kind][1]), ['Not rated', 'Weak (F0, F1)', 'Weak (F0, F1)', 'Strong (F2, F3)', 'Strong (F2, F3)', 'Violent (F4, F5)', 'Violent (F4, F5)']);
});

test('History stops at every year the lines changed and at every story, each in the year it happened', async () => {
  const { historyStories } = await load('app/arrive/figures.ts'), { KANSAS_STORIES } = await load('app/kansas-stories.ts'), stories = historyStories(), eras = borders(), years = historyYears(eras, stories, 2027);
  assert.equal(stories.length, KANSAS_STORIES.length); assert.deepEqual(years, [...years].sort((a, b) => a - b)); assert.equal(new Set(years).size, years.length); assert.equal(years.at(-1), 2027); assert.equal(years[0], 1855);
  for (const year of yearsRedrawn(eras, 2027)) assert.ok(years.includes(year)); for (const story of stories) { assert.ok(years.includes(story.year), story.id); assert.ok(story.when.includes(String(story.year)) || /\d{4}–\d{4}/.test(story.when), `${story.id} stands in a year its date names`); assert.ok(story.fips.every(fips => COUNTY_PAGES.some(item => item.fips === fips))); }
  // A story's map on /kansas-through-time may stand at a later census; here it stands where it happened.
  const at = id => stories.find(story => story.id === id).year; assert.deepEqual([at('bleeding-kansas'), at('nicodemus'), at('greensburg'), at('dust-bowl')], [1856, 1877, 2007, 1935]);
  assert.ok(JSON.stringify(stories).length < 3000, 'only a line of each story travels with the model');
});

test('the tour has five stops, each a view the address can name, and says nothing longer than two short sentences', async () => {
  const { TOUR, TOUR_COUNTY } = await load('app/arrive/tour.ts');
  assert.equal(TOUR.length, 5); assert.ok(COUNTY_PAGES.some(item => item.fips === TOUR_COUNTY)); assert.equal(TOUR.filter(stop => stop.county).length, 1);
  for (const { say, to } of TOUR) {
    const topic = TOPICS.find(item => item.id === to.topic); assert.ok(topic.options.includes(to.shown), say); assert.ok(say.length <= 90 && say.split('. ').length <= 2, say);
    const address = toAddress({ ...START, ...to }, COUNTY_PAGES); assert.deepEqual(fromAddress(address, COUNTY_PAGES), { ...START, ...to }, 'a sent link opens the same stop');
    if (to.year !== null) assert.ok(tables[to.shown].years.includes(to.year));
  }
});
