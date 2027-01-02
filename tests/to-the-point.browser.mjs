// The first thing a visitor came for is in view, county sections open when something leads to them, and an empty map
// and an empty page each offer a next step. Needs Playwright on NODE_PATH and a built site on the loopback origin.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const origin = new URL(process.env.KFM_NODE_TEST_ORIGIN ?? 'http://127.0.0.1:5182');
assert.ok(origin.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname), 'never aimed at a hosted site');
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, DESKTOP = { viewport: { width: 1280, height: 800 } };

async function visit(t, screen) {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {});
  t.after(() => browser.close());
  const context = await browser.newContext(screen), page = await context.newPage(), errors = [];
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  await context.route(url => url.origin !== origin.origin, route => route.abort());
  return { page, context, errors, go: (path, on = page) => on.goto(new URL(path, origin).href, { waitUntil: 'load' }) };
}
const SECTION = 'details[data-county-section]';
const openOnes = page => page.locator(`${SECTION}[open] > summary :is(h2, h3)`).evaluateAll(items => items.map(item => item.id));
const topOf = (page, id) => page.evaluate(name => Math.round(document.getElementById(name).getBoundingClientRect().top), id);

// The page's title and the first result it exists to show.
const FIRST = [
  // These open on their picture; labs-open-on-picture.browser.mjs checks the rest of the opening.
  ...['earthquakes', 'tornado-season', 'daily-air-quality', 'heat-and-rain', 'weather-twin', 'county-drought', 'drought-replay', 'river-flow', 'water-chemistry', 'soil-profile', 'sunlight-and-sky', 'terrain', 'flint-hills-fires', 'harvest-since-1866', 'harvest-history', 'pollen-core'].map(lab => [`/labs/${lab}`, 'main header [role=slider][aria-valuetext]:not(input)']),
];
for (const [name, screen] of [['phone', PHONE], ['desktop', DESKTOP]]) {
  test(`${name}: the labs show their title and their first result without scrolling`, { timeout: 90000 }, async t => {
    const { page, go } = await visit(t, screen);
    for (const [path, first] of FIRST) {
      await go(path);
      const title = await page.locator('main h1').boundingBox();
      assert.ok(title.y < 200, `${path}: title at ${title.y}`);
      const result = page.locator(first).first(); await result.waitFor();
      await page.waitForFunction(() => !document.querySelector('main [aria-busy=true]'), null, { timeout: 15000 }).catch(() => {});
      const box = await result.boundingBox();
      assert.ok(box.y < screen.viewport.height, `${path}: first result at ${Math.round(box.y)}`);
    }
  });

  test(`${name}: a county page opens the section a link leads to, and comes back as it was left`, { timeout: 90000 }, async t => {
    const { page, context, errors, go } = await visit(t, screen);
    await go('/counties/johnson');
    const screens = await page.evaluate(() => document.documentElement.scrollHeight / innerHeight);
    assert.ok(screens < 9, `${screens.toFixed(1)} screens long`);
    assert.deepEqual(await openOnes(page), []);
    await page.waitForFunction(() => Object.keys(document.querySelector('#county-everything button') ?? {}).some(key => key.startsWith('__reactProps')));
    assert.equal(await page.locator('[data-county-topic]').count(), 6);
    const tile = async id => { await page.locator(`#county-arrival a[href="#${id}"]`).first().click(); await page.waitForTimeout(400); };
    const near = async (id, label) => { const top = await topOf(page, id); assert.ok(top >= 0 && top < 140, `${label}: ${top}`); };
    // Any key ends the arrival.
    await page.keyboard.press('Escape'); await page.locator('#county-arrival[data-mode=done]').waitFor();
    // A fact on the first screen opens its topic and its section.
    await tile('county-jobs');
    assert.deepEqual(await openOnes(page), ['county-topic-people', 'county-jobs']);
    await near('county-jobs', 'the section is in view');
    await page.goBack(); await page.waitForTimeout(400);
    assert.deepEqual(await openOnes(page), [], 'Back closes what was not open yet');
    await page.goForward(); await page.waitForTimeout(400); await near('county-jobs', 'Forward');
    await page.locator('#county-topic-history').click();
    const family = page.locator('a[href^="/county-family-tree"]').first(); await family.scrollIntoViewIfNeeded();
    const spot = await page.evaluate(() => scrollY);
    await family.click(); await page.waitForURL('**/county-family-tree**');
    await page.goBack(); await page.waitForURL('**/counties/johnson**');
    await page.waitForFunction(want => Math.abs(scrollY - want) < 40, spot);
    assert.deepEqual(await openOnes(page), ['county-topic-people', 'county-jobs', 'county-topic-history'], 'opened sections are still open');
    const last = page.getByRole('navigation', { name: 'What to do next' }).getByRole('listitem');
    assert.deepEqual((await last.locator('strong').allInnerTexts()), ['Compare it', 'Print or share it', 'Back to Kansas']);
    // A link from another page.
    const other = await context.newPage(); await go('/counties/sumner#county-crops', other);
    await other.waitForFunction(() => document.getElementById('county-crops').closest('details').open && document.getElementById('county-topic-farms').closest('details').open);
    // Paper and the browser's own search reach every section; closing them again is one tap.
    await other.emulateMedia({ media: 'print' });
    assert.equal(await other.locator(`${SECTION} > div`).evaluateAll(items => items.filter(item => item.getBoundingClientRect().height < 20 && !item.closest("[data-today=closed]")).length), 0, "every section prints, and today’s readings once they were opened");
    await other.emulateMedia({ media: 'screen' });
    await other.getByRole('button', { name: 'Open every section' }).click();
    assert.equal(await other.locator(`${SECTION}:not([open])`).count(), 0);
    await other.getByRole('button', { name: 'Close every section' }).click();
    assert.equal(await other.locator(`${SECTION}[open]`).count(), 0);
    assert.deepEqual(errors, []);
  });

  test(`${name}: an empty map shows all of Kansas, one search box and a few starting maps`, { timeout: 90000 }, async t => {
    const { page, go } = await visit(t, screen);
    // The county outlines arrive, as they do for a visitor, whatever this machine can reach.
    let outlines = 0;
    await page.route('**/api/live-context?feed=census-counties', route => { outlines++; return route.fulfill({ json: {
      feed: 'census-counties', state: 'ready', featureCount: 1, retrievedAt: new Date().toISOString(),
      data: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { GEOID: '20173', NAME: 'Sedgwick' }, geometry: { type: 'Polygon', coordinates: [[[-97.8, 37.5], [-97.2, 37.5], [-97.2, 37.9], [-97.8, 37.9], [-97.8, 37.5]]] } }] },
    } }); });
    await go('/?topic=all'); await page.locator('.atlas-studio[data-startup=ready]').waitFor();
    const search = page.getByRole('button', { name: 'Find a county or place' });
    assert.equal(await search.count(), 1); assert.ok((await search.boundingBox()).width > 100, 'a box, not only a symbol');
    assert.ok(await page.locator('.map-start button').count() >= 5);
    await page.waitForFunction(() => new URLSearchParams(location.search).get('z') || document.querySelector('.maplibregl-canvas'));
    await page.waitForTimeout(3000);
    assert.ok(outlines, 'the county outlines were asked for');
    assert.deepEqual(await page.locator('.toast[data-visible=true]').allTextContents(), [], 'no notice covers the map');
    await page.locator('.map-start button', { hasText: 'Rivers' }).click();
    await page.locator('.map-topic-edit').first().waitFor({ state: 'attached' });
    if (name === 'phone') assert.ok((await page.locator('.topbar').boundingBox()).height <= 54, 'the bar gives the space back to the map');
  });
}

test('a very short window still gets a map', { timeout: 60000 }, async t => {
  const { page, errors, go } = await visit(t, { viewport: { width: 640, height: 260 } });
  await go('/?topic=all'); await page.locator('.atlas-studio[data-startup=ready]').waitFor();
  await page.locator('#map-canvas canvas').first().waitFor();
  assert.doesNotMatch(page.url(), /NaN/); assert.deepEqual(errors, []);
});

test('empty pages offer one example to tap', { timeout: 60000 }, async t => {
  const { page, go } = await visit(t, PHONE);
  await go('/today?county=sedgwick'); await page.waitForURL('**/counties/sedgwick#county-today');
  await page.locator('[data-today=read] h3', { hasText: 'Weather now' }).waitFor();
  await go('/my-places'); await page.getByRole('button', { name: 'Start with Sedgwick County' }).click();
  await page.locator('h2, h3', { hasText: 'Sedgwick County' }).first().waitFor();
  await go('/labs/source-records'); await page.getByRole('link', { name: /Try it: research papers/ }).click();
  await page.waitForURL('**/data-library?show=outside&study=research-literature*');
});

test('two counties can be compared without hunting for the second list', { timeout: 60000 }, async t => {
  const { page, go } = await visit(t, PHONE);
  await go('/labs/observatory?county=20055');
  const a = page.locator('select[aria-label="First county"]'), b = page.locator('select[aria-label="Second county"]');
  await b.waitFor();
  assert.equal(await a.inputValue(), '20055');
  assert.equal(new URL(page.url()).pathname, '/compare', 'the older address opens the joined page');
  assert.ok((await b.boundingBox()).y < 844 && Math.abs((await a.boundingBox()).y - (await b.boundingBox()).y) < 2, 'both lists are on the first screen, side by side');
  await b.selectOption('20173');
  const row = page.locator('section[aria-labelledby="two-places"] tbody tr').first();
  for (const cell of [0, 1]) { const box = await row.locator('td').nth(cell).boundingBox(); assert.ok(box.x + box.width <= 390, 'both numbers are on the screen'); }
});

test('the search leads to pages as well as figures', { timeout: 60000 }, async t => {
  const { page, go } = await visit(t, PHONE);
  await go('/knowledge?term=weather+warnings');
  await page.locator('main section', { has: page.getByRole('heading', { name: 'Pages', exact: true }) }).getByRole('link', { name: 'Counties', exact: true }).click();
  await page.waitForURL('**/counties');
});

test('a county picked by hand shows its poster at once; the arrow keys do not jump', { timeout: 60000 }, async t => {
  const { page, go } = await visit(t, DESKTOP);
  await go('/county-poster?county=riley');
  await page.waitForTimeout(1500);
  const list = page.locator('select[name=county]');
  await list.focus(); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(800);
  assert.equal(new URL(page.url()).searchParams.get('county'), 'riley');
  await list.dispatchEvent('pointerdown'); await list.selectOption('finney');
  await page.waitForURL('**/county-poster?county=finney*');
});

test('a topic, its table and one county\'s file are a few taps apart', { timeout: 60000 }, async t => {
  const { page, go } = await visit(t, PHONE);
  await go('/datasets'); await page.getByRole('navigation', { name: 'Topics' }).getByRole('link', { name: 'Farms' }).click();
  await page.locator('#data-table-title', { hasText: 'Crops' }).waitFor();
  await page.locator('#data-county').selectOption('sumner'); await page.waitForURL('**county=sumner*');
  await page.locator('#data-table-title', { hasText: 'Crops in Sumner County' }).waitFor();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download Sumner County' }).click()]);
  assert.equal(file.suggestedFilename(), 'sumner_county_crop_years.csv');
  // The county stays when the topic changes, and an older link to a dataset opens it.
  await page.getByRole('navigation', { name: 'Topics' }).getByRole('link', { name: 'People' }).click(); await page.locator('#data-table-title', { hasText: 'Population year by year in Sumner County' }).waitFor();
  await page.goBack(); await page.locator('#data-table-title', { hasText: 'Crops in Sumner County' }).waitFor();
  await go('/datasets#dataset-cattle'); await page.waitForURL('**/datasets?set=cattle');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
