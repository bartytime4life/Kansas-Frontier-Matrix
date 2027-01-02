// Every finished lab opens on its question, its picture, one sentence and at most two controls, all on a phone's first screen.
// Needs Playwright on NODE_PATH and a built site on the loopback origin.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const origin = new URL(process.env.KFM_NODE_TEST_ORIGIN ?? 'http://127.0.0.1:5182');
assert.ok(origin.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname), 'never aimed at a hosted site');
const PHONE = { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true }, PICTURE = 'main header [role=slider][aria-valuetext]:not(input)';
const LABS = [
  { path: '/labs/earthquakes', says: /2015: 706 earthquakes/, next: /2016: 294 earthquakes/, link: 'depth-chart' },
  { path: '/labs/tornado-season', says: /May: 627 tornadoes, 2008–2025/, next: /June: 212 tornadoes/, link: 'track-chart' },
  { path: '/labs/daily-air-quality', says: /September 6: 157, Unhealthy/, next: /September 7: 132/, link: 'air-day' },
  { path: '/labs/heat-and-rain', says: /August 8, 2025: 77°F to 102°F/, next: /August 9, 2025: 75.9°F to 99°F/, link: 'corn-heat-heading' },
  { path: '/labs/weather-twin', says: /1921: number 1 of 131/, next: /1922: number 50 of 131/ },
  { path: '/labs/county-drought', says: /Jul 26, 2022: Finney 100% · Riley 0%/, next: /Aug 2, 2022: Finney 100%/, link: 'winter-wheat-replay' },
  { path: '/labs/drought-replay', says: /August 7: 100% in exceptional drought/, next: /August 14: 100%/ },
  { path: '/labs/river-flow', says: /Jun 1, 2022: Kansas 51,100 · Arkansas 3,870/, next: /Jun 2, 2022: Kansas 25,200/, link: 'evidence-title' },
  { path: '/labs/water-chemistry', says: /March 18, 2020: 1.71 mg a liter/, next: /April 21, 2020: too little to measure/, link: 'water-records' },
  { path: '/labs/soil-profile', says: /Sep 24, 2025: 36% at 2 in, 10% at 40 in/, next: /Sep 25, 2025/, link: 'soil-evidence' },
  { path: '/labs/sunlight-and-sky', says: /May 16, 2025: Dodge City 8.5 · Topeka 7.7/, next: /May 17, 2025/, link: 'sunlight-day' },
  { path: '/labs/terrain', says: /3 miles from the Colorado line: 3,841 feet/, next: /7 miles from the Colorado line: 3,785 feet/, link: 'terrain-sources' },
  { path: '/labs/flint-hills-fires', says: /Chase County: 41% burns in an average spring/, next: /Wabaunsee County: 26%/, link: 'fire-years' },
  { path: '/labs/harvest-since-1866', says: /1917: wheat 3.7 · corn 9.2/, next: /1918: wheat/, link: 'crop-table' },
  { path: '/labs/harvest-history', says: /2003: 480 million bushels/, next: /2004: 314.5 million bushels/, link: 'harvest-record' },
  { path: '/labs/pollen-core', says: /45 feet down, about 27,300 years old: 40%/, next: /27,300 years old: 35%/, link: 'pollen-chronology' },
  { path: '/labs/black-gold', says: /Ellis County, 2025: 2.0 million barrels/, next: /, 2025: 1/, link: 'oil-gas-table' },
  { path: '/labs/paper-towns', says: /Douglas County: 9 towns/, next: /Doniphan County: 8 towns/, link: 'paper-town-list' },
  { path: '/labs/treaty-lands', says: /May 10, 1854: Shawnee/, next: /May 17, 1854: Iowa/, link: 'treaty-date' },
  { path: '/labs/kansas-in-congress', says: /1898: 7 Populists, 3 Republicans/, next: /1899: /, link: 'congress-people' },
  { path: '/labs/ghost-towns', says: /Bloomington: 1855 to 1858/, next: /1855/, link: 'postal-records' },
  { path: '/labs/post-offices', says: /^Butler County, 1890: \d+ open$/, next: / County, 1890: \d+ open$/, link: 'post-office-list', at: `${PICTURE}[aria-label^=County]` },
  { path: '/labs/where-from-1875', says: /Leavenworth County, 1875: Missouri/, next: /County, 1875: /, link: 'origins-table' },
  { path: '/labs/newspaper-pulse', says: /January 2, 1890, page 1: /, next: /January 2, 1890, page 2: /, link: 'pulse-source-pages' },
  { path: '/labs/then-now', at: 'main header input[type=range][aria-valuetext]', says: /50 percent shows 2021/, next: /51 percent shows 2021/, link: 'source-title' },
  { path: '/farm-season', says: /2026: water 195 feet down/, next: /2026: water 195 feet down/, link: 'pumping' },
  { path: '/farm-season?county=allen', says: /1996: water 14 feet down/, next: /1997: not measured/, link: 'references' },
  { path: '/science/wheat-trade?county=thomas', says: /2025: 38.7 bushels an acre/, next: /2025: 38.7/, link: 'grain-bids' },
  { path: '/civic', says: /Johnson County: 636,906 people/, next: /Sedgwick County: /, link: 'sources' },
  { path: '/civic?county=finney', says: /Finney County: 37,505 people/, next: / County: /, link: 'compass' },
  { path: '/latest', says: /^[A-Z][a-z]+ \d+, \d{4}: /, next: /^[A-Z][a-z]+ \d+, \d{4}: /, link: 'road-events' },
  { path: '/field-notes', says: /^Line 1 of \d+$/, next: /^Line 2 of \d+$/, link: 'how-to' },
  { path: '/explore/historic-places', says: /^Sedgwick County: 121 listed places$/, next: /^Shawnee County: \d+ listed places$/, link: 'county-places' },
  { path: '/explore/historic-places?county=thomas', says: /^Thomas County: 4 listed places$/, next: / County: \d+ listed places?$/, link: 'sources' },
  { path: '/explore/frontier-trails', says: /^6 trails, each where the Park Service draws it$/, next: /^Santa Fe Trail: 21 counties$/, link: 'trail-counties' },
  { path: '/explore/frontier-trails?trail=chisholm', says: /^Chisholm Trail: 12 counties$/, next: /^Western Trail: 9 counties$/, link: 'sources' },
  { path: '/sanborn', at: 'main header input[type=range][aria-valuetext]', says: /^50% of the 1920 map$/, next: /^51% of the 1920 map$/, link: 'sources', below: 40 }, // Its tall sheet is shown whole, so the button for other years sits just below the first screen.
  { path: '/explore/kansas-bridges', says: /^Sedgwick County: 1,347 bridges$/, next: /^\w+ County: [\d,]+ bridges$/, link: 'bridge-figures' },
  { path: '/explore/kansas-bridges?county=wallace', says: /^Wallace County: \d+ bridges$/, next: / County: \d+ bridges$/, link: 'sources' },
  { path: '/explore/hunting-and-wildlife-areas', says: /^Marshall County: 144 walk-in tracts, 2 areas$/, next: /^Hamilton County: 117 walk-in tracts/, link: 'before-you-go' },
  { path: '/explore/hunting-and-wildlife-areas?county=riley', says: /^Riley County: 8 walk-in tracts, 2 areas$/, next: / County: /, link: 'wildlife-areas' },
  { path: '/explore/drought-and-water', says: / County: (severe|extreme|exceptional|moderate) drought on /, next: / County: /, link: 'dry-levels' },
  { path: '/history/people-events', says: /^All years: 1,883 of 2,279 entries give a year$/, next: /^Before 1800: 6 people, 22 events, 1 topic$/, link: 'research-sources' },
  { path: '/history/people-events?years=1860', says: /^1860 to 1869: 67 people, 30 events, 16 topics$/, next: /^1870 to 1879: 65 people/, link: 'about-entries' },
  { path: '/labs/county-coverage', says: /air quality: \d+ of 26 years/, next: /air quality: \d+ of 26 years/, link: 'county-coverage-table' },
];
test('a phone shows the question, the picture, the sentence and the controls before any scrolling', { timeout: 180000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const context = await browser.newContext({ ...PHONE, reducedMotion: 'reduce' }); await context.route(url => url.origin !== origin.origin, route => route.abort());
  await context.route('**/api/drought-monitor', route => route.fulfill({ status: 503, json: {} })); // So the saved week stays, whatever the weather.
  for (const { path, says, next, link, at, below = 0 } of LABS) {
    const page = await context.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(15000);
    await page.goto(new URL(path, origin).href); const picture = page.locator(at ?? PICTURE); await picture.waitFor();
    assert.ok(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.querySelector('main header').scrollWidth) <= innerWidth), `${path} is wider than a phone`);
    const box = await page.locator('main header').first().boundingBox(); assert.ok(box.y + box.height <= PHONE.viewport.height + 20 + below, `${path}: the opening ends at ${Math.round(box.y + box.height)}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollHeight / innerHeight) <= 5, `${path}: at most five screens before anything is opened`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    assert.match(await picture.getAttribute('aria-valuetext'), says); await picture.focus(); await page.keyboard.press('ArrowRight'); assert.match(await picture.getAttribute('aria-valuetext'), next);
    assert.ok(await page.locator('main .kfm-lab-tools').count()); assert.equal(await page.locator('main details[open]').count(), 0);
    if (link) { const linked = await context.newPage(); linked.setDefaultTimeout(15000); await linked.goto(new URL(`${path}#${link}`, origin).href); await linked.locator(`#${link}`).waitFor({ state: 'visible' }); await linked.close(); }
    assert.deepEqual(errors, []); await page.close();
  }
});

test('a line of the field notes is typed, kept on this device, and found again after a reload', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const page = await (await browser.newContext(PHONE)).newPage(); page.setDefaultTimeout(15000);
  await page.goto(new URL('/field-notes', origin).href); const picture = page.locator(PICTURE), box = page.getByLabel('What the dashed line says');
  await page.waitForFunction(() => !document.querySelector('main header form input').disabled);
  await box.fill('Second Standard Parallel'); await page.getByRole('button', { name: 'Save line' }).click();
  await page.waitForFunction(() => /^Line 2 of/.test(document.querySelector('main header [role=slider]').getAttribute('aria-valuetext')));
  assert.equal(await box.inputValue(), ''); assert.match(await page.locator('main header [role=status]').innerText(), /^1 of \d+ lines done/);
  await page.getByRole('button', { name: 'Previous line' }).click(); assert.equal(await box.inputValue(), 'Second Standard Parallel'); assert.match(await picture.getAttribute('aria-valuetext'), /, typed$/);
  const first = await page.locator('main header image').getAttribute('href');
  await page.reload(); await page.waitForFunction(() => /^Line 2 of/.test(document.querySelector('main header [role=slider]').getAttribute('aria-valuetext')));
  assert.equal(await page.locator('main header image').getAttribute('href'), first);
  await page.getByRole('button', { name: 'Another page' }).click(); await page.waitForFunction(was => document.querySelector('main header image').getAttribute('href') !== was, first);
  await page.getByText('Your pages, and sending them in').click(); await page.getByRole('button', { name: /1 of \d+ lines/ }).click();
  assert.equal(await page.locator('main header image').getAttribute('href'), first);
});

test('Latest Kansas numbers shows live figures, and saved ones with their date when the feed is down', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const saved = JSON.parse(await readFile('app/latest/saved.generated.json', 'utf8')), context = await browser.newContext(PHONE); let down = true;
  await context.route('**/api/local-data/kansas-latest*', route => {
    if (down) return route.fulfill({ status: 503, json: {} });
    const id = new URL(route.request().url()).searchParams.get('product'), { history, ...list } = saved, product = list.rows.find(row => row.id === id);
    return route.fulfill({ json: id ? { dataset: list.dataset, total: 0, product, rows: [], history: history[id] ?? [] } : list });
  });
  const page = await context.newPage(); page.setDefaultTimeout(15000); await page.goto(new URL('/latest', origin).href);
  await page.getByText('The newest numbers could not be loaded. These were saved').waitFor(); await page.locator(PICTURE).waitFor();
  down = false; await page.getByRole('button', { name: 'Try again' }).click(); await page.getByText('Last worked out').waitFor(); await page.locator(PICTURE).waitFor();
  const before = await page.locator('main header [role=status]').innerText(); await page.getByLabel('Figure').selectOption({ label: 'Road events under way' });
  assert.match(await page.locator('main header [role=status]').innerText(), /^The number of road events under way /); assert.notEqual(before, '');
  await page.locator('summary', { hasText: 'Rail crossings by county' }).click(); await page.locator('#rail-crossings').getByText('Rail crossing records').waitFor();
});

test('choosing a day with the keyboard keeps the picture ready for the next arrow key', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const page = await browser.newPage(PHONE); page.setDefaultTimeout(15000); await page.goto(new URL('/labs/daily-air-quality', origin).href);
  const picture = page.locator(PICTURE); await picture.waitFor(); await picture.focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => /date=\d{4}-09-07/.test(location.search)); await page.keyboard.press('ArrowRight'); assert.match(await picture.getAttribute('aria-valuetext'), /September 8:/);
});

test('a link without a day starts every part of a lab on the same day', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const page = await browser.newPage(PHONE); page.setDefaultTimeout(15000); await page.goto(new URL('/labs/daily-air-quality?county=20173&year=2024', origin).href);
  const picture = page.locator(PICTURE); await picture.waitFor(); assert.match(await picture.getAttribute('aria-valuetext'), /April 5: 180/); assert.equal(await page.locator('#air-day input').first().inputValue(), '2024-04-05');
  await page.goto(new URL('/labs/heat-and-rain?view=rain&year=2024', origin).href); await picture.waitFor(); assert.match(await picture.getAttribute('aria-valuetext'), /November 2, 2024: 3.13 in/); assert.equal(await page.locator('#climate-day').inputValue(), '2024-11-02');
  await page.locator('main header label', { hasText: /^Year/ }).locator('select').selectOption('2025'); await page.waitForFunction(() => document.querySelector('#climate-day')?.value.startsWith('2025-')); assert.match(await picture.getAttribute('aria-valuetext'), /, 2025: [1-9]/, 'another year starts on its own wettest day');
  await page.goto(new URL('/labs/county-drought', origin).href); await picture.waitFor(); assert.match(await picture.getAttribute('aria-valuetext'), /Jul 26, 2022/); assert.equal(await page.locator('#drought-assessment').inputValue(), '2022-07-26');
  await page.goto(new URL('/labs/sunlight-and-sky?year=2024', origin).href); await picture.waitFor(); const bright = await picture.getAttribute('aria-valuetext'); assert.match(bright, /, 2024: Dodge City 8/); assert.match(await page.locator('#sunlight-day input').inputValue(), /^2024-/);
  await page.goto(new URL('/labs/soil-profile?station=53974&year=2024', origin).href); await picture.waitFor(); assert.match(await picture.getAttribute('aria-valuetext'), /, 2024: \d+% at 2 in, \d+% at 8 in/); const wettest = await page.locator('#soil-inspection-date').inputValue(); assert.match(wettest, /^2024-/);
  await page.locator('main header label', { hasText: /^Year/ }).locator('select').selectOption('2023'); await page.waitForFunction(() => document.querySelector('#soil-inspection-date')?.value.startsWith('2023-')); assert.doesNotMatch(page.url(), /date=|depth=/);
});

test('a chosen day stays when the mouse leaves, and a nitrate bar opens its samples', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); page.setDefaultTimeout(15000); const picture = page.locator(PICTURE), said = () => picture.getAttribute('aria-valuetext');
  for (const path of ['/labs/river-flow', '/labs/terrain', '/labs/earthquakes']) {
    await page.goto(new URL(path, origin).href); await picture.waitFor(); const first = await said(), box = await picture.boundingBox(), y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * .3, y); assert.notEqual(await said(), first); await page.mouse.move(5, 5); await page.waitForFunction(([from, text]) => document.querySelector(from).getAttribute('aria-valuetext') === text, [PICTURE, first]);
    await page.mouse.click(box.x + box.width * .3, y); const chosen = await said(); assert.notEqual(chosen, first); await page.mouse.move(5, 5); await page.waitForTimeout(100); assert.equal(await said(), chosen, path);
  }
  await page.goto(new URL('/labs/water-chemistry', origin).href); await picture.waitFor(); await page.locator('#water-comparison').evaluate(part => { part.closest('details').open = true; });
  await page.locator('#water-comparison [role=button], #water-comparison button').first().click(); await page.locator('#water-records').waitFor({ state: 'visible' }); assert.match(await page.locator('#water-records [role=status]').innerText(), /milligrams a liter/);
});

test('Fort Larned opens on its photograph, and a link to a building shows that building', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const page = await browser.newPage(PHONE); page.setDefaultTimeout(15000); await page.goto(new URL('/labs/fort-larned', origin).href); const photo = page.locator('main header img'); await photo.waitFor(); assert.match(await photo.getAttribute('src'), /barracks/);
  const box = await page.locator('main header').first().boundingBox(); assert.ok(box.y + box.height <= PHONE.viewport.height + 20, `the opening ends at ${Math.round(box.y + box.height)}`); assert.ok(await page.evaluate(() => document.documentElement.scrollHeight / innerHeight) <= 5);
  await page.getByRole('button', { name: 'Old commissary' }).click(); assert.match(await photo.getAttribute('src'), /commissary/);
  await page.goto(new URL('/labs/fort-larned#quarters', origin).href); await page.reload(); await page.locator('#quarters').waitFor({ state: 'visible' }); await page.waitForFunction(() => /quarters/.test(document.querySelector('main header img').src));
});

test('the month charts of the weather twin stand clear of the words around them', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const page = await browser.newPage(PHONE); page.setDefaultTimeout(15000); await page.goto(new URL('/labs/weather-twin', origin).href); await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.querySelectorAll('main details').forEach(part => { part.open = true; }));
  await page.waitForFunction(() => { const charts = [...document.querySelectorAll('main details svg[role=img]')]; return charts.length === 2 && charts.every(chart => chart.parentElement.getBoundingClientRect().height > 150); });
});

test('the arrow keys cross the missing mud in both directions', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const page = await browser.newPage(PHONE); page.setDefaultTimeout(15000); await page.goto(new URL('/labs/pollen-core', origin).href);
  const picture = page.locator(PICTURE); await picture.waitFor(); await picture.focus(); const now = async () => Number(await picture.getAttribute('aria-valuenow'));
  const last = Number(await picture.getAttribute('aria-valuemax')); await page.keyboard.press('Home');
  for (let i = 0; i < last && await now() < last; i += 1) await page.keyboard.press('ArrowRight'); assert.equal(await now(), last);
  for (let i = 0; i < last && await now() > 1; i += 1) await page.keyboard.press('ArrowLeft'); assert.equal(await now(), 1);
});

test('the slider handle of the two photographs sits on the line between them', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const page = await browser.newPage(PHONE); page.setDefaultTimeout(15000); await page.goto(new URL('/labs/then-now', origin).href);
  const slider = page.locator('main header input[type=range]'); await slider.waitFor(); const track = await slider.boundingBox(), stage = await slider.locator('..').boundingBox();
  assert.ok(Math.abs((track.x + track.width / 2) - (stage.x + stage.width / 2)) < 2, 'the track is centered on the picture'); assert.ok(track.width > stage.width + 30);
});

test('a picture beside its words leaves room for them on a narrow computer screen', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 900 } }); page.setDefaultTimeout(15000);
  for (const path of ['/labs/then-now', '/labs/fort-larned', '/labs/flint-hills-fires']) {
    await page.goto(new URL(path, origin).href); await page.locator('main header h1').waitFor();
    const edge = await page.evaluate(() => Math.max(...[...document.querySelectorAll('main header *')].filter(node => node.checkVisibility() && !node.matches('input[type=range]')).map(node => node.getBoundingClientRect().right)));
    const heading = await page.locator('main header h1').boundingBox();
    const frame = await page.locator('main header h1 + div > div').first().boundingBox();
    assert.ok(frame.x + frame.width + 40 <= heading.x, `${path} needs room between the picture and heading`);
    assert.ok(edge <= 900, `${path} reaches ${Math.round(edge)}`);
  }
});

test('a year when one member is listed under two parties counts that person once', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const page = await browser.newPage(PHONE); page.setDefaultTimeout(15000);
  for (const year of [1887, 1889]) {
    await page.goto(new URL(`/labs/kansas-in-congress?year=${year}`, origin).href);
    await page.getByText(new RegExp(`${year}, 10 people served: .*One is counted under two parties`)).waitFor();
  }
});

test('a recorded zero, an absent county figure and a small gas reading stay distinct', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const page = await browser.newPage(PHONE); page.setDefaultTimeout(15000);
  for (const [query, value, summary] of [
    ['year=2001&county=20021', '0 barrels', /recorded 0 barrels\.$/],
    ['year=2025&county=20209', 'none listed', /no oil is listed/],
    ['year=2025&county=20035&product=gas', '3,611 thousand cubic feet', /3,611 thousand cubic feet/],
  ]) {
    await page.goto(new URL(`/labs/black-gold?${query}`, origin).href);
    await page.locator('main header [role=status]').filter({ hasText: summary }).waitFor();
    assert.ok((await page.locator(PICTURE).getAttribute('aria-valuetext')).endsWith(`: ${value}`));
  }
});

test('selecting a post office with no recorded closing year preserves the dotted line', async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const page = await browser.newPage(PHONE); page.setDefaultTimeout(15000);
  await page.goto(new URL('/labs/ghost-towns', origin).href);
  await page.getByRole('combobox', { name: 'Post office', exact: true }).selectOption('145407');
  const line = page.locator('main header b[data-here][data-open]');
  assert.match(await line.evaluate(el => getComputedStyle(el).backgroundImage), /repeating-linear-gradient/);
});

test('the county family tree opens on its map, and the map, the list and the old links all choose a county', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const page = await (await browser.newContext(PHONE)).newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(15000);
  await page.goto(new URL('/county-family-tree', origin).href);
  const box = await page.locator('main header').first().boundingBox(); assert.ok(box.y + box.height <= PHONE.viewport.height + 20, `the opening ends at ${Math.round(box.y + box.height)}`);
  const names = () => page.locator('main header svg text').evaluateAll(all => all.filter(text => text.checkVisibility()).map(text => { const { left, right, top, bottom } = text.getBoundingClientRect(); return { left, right, top, bottom }; }));
  const apart = list => list.every((a, i) => list.every((b, j) => i === j || a.right <= b.left || b.right <= a.left || a.bottom <= b.top + 3 || b.bottom <= a.top + 3));
  assert.ok(apart(await names()), 'no two names run together');
  await page.locator('main header svg a[aria-label="Marion County"]').click(); await page.waitForURL('**/county-family-tree?county=marion'); await page.getByText(/^Marion County was created/).first().waitFor();
  assert.ok((await names()).length >= 2); assert.ok(apart(await names())); assert.ok(await page.evaluate(() => scrollY) < 5, 'the map stays in view');
  await page.locator('main header select[name=county]').selectOption('kiowa-1867'); await page.getByRole('button', { name: 'Show tree' }).click(); await page.waitForURL('**county=kiowa-1867**');
  // A dissolved county is a see-through outline, so today's counties and its relatives show beneath it.
  await page.waitForFunction(() => { const last = [...document.querySelectorAll('main header svg > path')].at(-1); return last && /^rgba/.test(getComputedStyle(last).fill) && getComputedStyle(last).strokeWidth === '2.5px'; });
  await page.goto(new URL('/county-family-tree?county=harvey#family-name', origin).href); await page.locator('#family-name').waitFor({ state: 'visible' });
  assert.deepEqual(errors, []);
});

test('the drought page shows its saved week with a date, and the newest one when it arrives', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const saved = JSON.parse(await readFile('app/explore/drought-and-water/saved.generated.json', 'utf8')), page = await (await browser.newContext(PHONE)).newPage(); page.setDefaultTimeout(15000); let down = true;
  const all = [[[-103, 36.5], [-94, 36.5], [-94, 40.5], [-103, 40.5], [-103, 36.5]]], newest = { ...saved, date: '20350102', kansas: [100, 100, 100, 100, 0], data: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { dm: 3 }, geometry: { type: 'Polygon', coordinates: all } }] } };
  await page.route('**/api/drought-monitor', route => down ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: newest }));
  await page.goto(new URL('/explore/drought-and-water?county=riley', origin).href); await page.getByText('The newest map did not load.').waitFor();
  const words = page.locator('main header [role=status]'); assert.match(await words.innerText(), /20\d\d\. Riley County: /);
  down = false; await page.getByRole('button', { name: 'Try again' }).click(); await page.getByText('Jan 2, 2035.').waitFor();
  assert.match(await words.innerText(), /Riley County: Drought covers all of the county\. The worst is extreme drought/); assert.equal(await page.getByText('The newest map did not load.').count(), 0);
});

test('a tap picks the trail under it, and where trails share a path each tap goes on to the next', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const page = await (await browser.newContext(PHONE)).newPage(); page.setDefaultTimeout(15000); await page.goto(new URL('/explore/frontier-trails', origin).href);
  const list = page.getByLabel('Trail', { exact: true }).or(page.locator('main header select')).first(), map = page.locator('main header svg[viewBox="0 0 1000 522"]');
  const tap = async (x, y) => { const at = await map.evaluate((svg, [x, y]) => { const point = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()); return [point.x, point.y]; }, [x, y]); await page.touchscreen.tap(...at); await page.waitForTimeout(150); return list.inputValue(); };
  assert.equal(await tap(528, 430), 'chisholm'); assert.equal(await tap(528, 430), 'chisholm');
  const first = await tap(695, 23), second = await tap(695, 23), third = await tap(695, 23); assert.deepEqual([first, second, third].sort(), ['california', 'oregon', 'pony-express']);
  assert.equal(await tap(100, 60), '');
});

test('choosing years on the line of people and events fills the list, and a sent search opens it', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const context = await browser.newContext({ ...PHONE, reducedMotion: 'reduce' }); await context.route(url => url.origin !== origin.origin, route => route.abort());
  const page = await context.newPage(); page.setDefaultTimeout(15000); await page.goto(new URL('/history/people-events', origin).href);
  const line = page.locator(PICTURE); await line.focus(); await page.keyboard.press('End'); assert.match(await line.getAttribute('aria-valuetext'), /^2020 to 2029: /);
  await page.getByRole('button', { name: 'See these 30 entries' }).click(); await page.getByText('30 matching entries').waitFor(); assert.match(page.url(), /years=2020/);
  assert.equal(await page.locator('#history-research-years').inputValue(), '2020');
  await page.goto(new URL('/history/people-events?find=Exodusters', origin).href); await page.locator('#history-research-query').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#history-research-query').inputValue(), 'Exodusters');
});

test('on a phone the two map tools show their map first, with nothing off the side', { timeout: 90000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const context = await browser.newContext({ ...PHONE, reducedMotion: 'reduce' }); await context.route(url => url.origin !== origin.origin, route => route.abort());
  await context.route('**/api/**', route => route.fulfill({ status: 503, json: { message: 'The satellite source is not answering.' } }));
  for (const [path, frame, least] of [['/observatory', '.event-map-panel', 350], ['/satellites', '[aria-label$="satellite map over Kansas"]', 290]]) {
    const page = await context.newPage(); page.setDefaultTimeout(15000); await page.goto(new URL(path, origin).href);
    const box = await page.locator(frame).boundingBox(); assert.ok(box.y < 170 && box.height >= least && box.y + box.height <= PHONE.viewport.height, `${path}: the map is ${JSON.stringify(box)}`);
    const inside = () => page.evaluate(() => [...document.querySelectorAll('main :is(button, input, select, a)')].filter(item => { const at = item.getBoundingClientRect(); return at.width && at.right > innerWidth + 1; }).map(item => item.textContent));
    assert.deepEqual(await inside(), []);
    if (path === '/observatory') for (const [opens, shown] of [['dates', '.event-query'], ['more', '#event-lanes-toggle']]) {
      assert.equal(await page.locator(shown).isVisible(), false); await page.locator(`[data-opens=${opens}]`).click(); await page.locator(shown).waitFor({ state: 'visible' }); assert.deepEqual(await inside(), []);
    } else { await page.getByText('The satellite source is not answering.').waitFor(); assert.ok(await page.getByRole('button', { name: 'Check dates again' }).isVisible()); }
    await page.close();
  }
});

test('the years of the post offices play, stop, and follow a finger, a mouse and the arrow keys', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  for (const options of [PHONE, { viewport: { width: 1280, height: 900 } }]) {
    const page = await browser.newPage(options); page.setDefaultTimeout(15000); await page.goto(new URL('/labs/post-offices', origin).href);
    const years = page.getByRole('slider', { name: 'Year' }), now = async () => Number(await years.getAttribute('aria-valuenow')), reach = year => page.waitForFunction(least => { const at = Number(document.querySelector('main header [role=slider][aria-label=Year]').getAttribute('aria-valuenow')); return at >= least && at < 1889; }, year);
    await years.waitFor(); assert.equal(await now(), 1890);
    await page.getByRole('button', { name: 'Play the years' }).click(); await reach(1853); await page.getByRole('button', { name: 'Pause' }).click(); const held = await now(); await page.waitForTimeout(400); assert.equal(await now(), held);
    const box = await years.boundingBox(), middle = [box.x + box.width / 2, box.y + 10]; await (options.hasTouch ? page.touchscreen.tap(...middle) : page.mouse.click(...middle)); assert.ok(Math.abs(await now() - 1925) <= 1);
    const from = await now(); await years.press('ArrowRight'); assert.equal(await now(), from + 1); assert.match(await page.locator('main header').innerText(), new RegExp(`In ${from + 1}, [\\d,]+ post offices were open`));
    await page.locator('main header select').selectOption('20015'); assert.match(await page.locator('main header').innerText(), /Butler County had \d+ post offices? open/); await page.waitForURL(/county=20015/); await page.close();
  }
  const still = await browser.newPage({ reducedMotion: 'reduce' }); await still.goto(new URL('/labs/post-offices?year=1861', origin).href); await still.getByRole('button', { name: 'Play the years' }).click();
  const years = still.getByRole('slider', { name: 'Year' }); await still.waitForTimeout(1000); assert.equal(await years.getAttribute('aria-valuenow'), '1861'); await still.waitForFunction(() => document.querySelector('main header [aria-label=Year]').getAttribute('aria-valuenow') === '1870');
});
