// Looks at the pages that share one look (app/look.css) on a phone and a desktop: the same background and headings, no
// tiny text, room to tap, and Ask KFM in the bar. Needs Playwright on NODE_PATH and a site on the loopback origin.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const origin = new URL(process.env.KFM_NODE_TEST_ORIGIN ?? 'http://127.0.0.1:5182');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname), 'never aimed at a hosted site');
const SCREENS = { desktop: { viewport: { width: 1280, height: 800 } }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, 'small phone': { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true } };
/** Every page but the full-screen ones, which keep their own look, and the poster page, whose small print is a picture of a poster. */
const PAGES = [
  '/counties/sedgwick', '/topics', '/explore', '/explore/drought-and-water', '/explore/frontier-trails', '/explore/historic-places',
  '/explore/hunting-and-wildlife-areas', '/explore/kansas-bridges', '/satellites', '/terrain', '/counties', '/today', '/my-places', '/records',
  '/county-family-tree', '/compare', '/labs/county-coverage', '/labs/treaty-lands', '/labs/kansas-in-congress', '/field-notes',
  '/labs/black-gold', '/labs/ghost-towns', '/labs/paper-towns', '/labs/where-from-1875', '/labs/newspaper-pulse', '/labs/fort-larned',
  '/labs/then-now', '/history/people-events', '/history/prentis-1909', '/civic', '/kansas-guess', '/older-map', '/sanborn', '/science', '/science?show=all',
  '/labs/heat-and-rain', '/labs/weather-twin', '/labs/tornado-season', '/labs/county-drought', '/labs/drought-replay', '/labs/river-flow',
  '/labs/water-chemistry', '/labs/soil-profile', '/labs/daily-air-quality', '/labs/sunlight-and-sky', '/labs/earthquakes', '/labs/terrain',
  '/labs/pollen-core', '/labs/flint-hills-fires', '/labs/harvest-since-1866', '/labs/harvest-history', '/farm-season', '/science/wheat-trade',
  '/science?show=charts', '/science?show=sources', '/compare?what=years', '/compare?what=records', '/labs/reports', '/labs/notebook', '/datasets', '/knowledge', '/latest',
  '/data-library', '/data-library?show=close', '/data-library?show=outside', '/data-library?show=outside&study=shifting-lines', '/datasets?set=crops&county=sumner', '/earth-engine', '/about', '/observatory/sources', '/acquisition', '/science/services',
  '/privacy', '/curated', '/all-pages', '/nope'
];

/** Measured in the page: the look's root, text and things to tap that are too small, and anything wider than the screen. */
function measure(phone) {
  const root = document.querySelector('.kfm-look'), title = root.querySelector('h1'), small = [], short = [];
  const turned = matrix => matrix ? Math.hypot(matrix.c, matrix.d) : 1; // A label on its side counts at its own height.
  const seen = element => element.checkVisibility() && element.getBoundingClientRect().width > 1 && getComputedStyle(element).clipPath === 'none';
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const element = walk.currentNode.parentElement;
    if (!walk.currentNode.data.trim() || element.closest('script, style, title, .maplibregl-map') || !seen(element)) continue;
    const scale = element.closest('svg') ? turned(element.getScreenCTM?.()) : 1, size = parseFloat(getComputedStyle(element).fontSize) * scale;
    if (size < 11.9) small.push(`${size.toFixed(1)} ${walk.currentNode.data.trim().slice(0, 40)}`);
  }
  if (phone) for (const element of root.querySelectorAll('a[href], button, select, input:not([type=hidden]), summary')) {
    // A link inside a sentence, a county on a drawn map and the map's own controls are read or drawn, not laid out as buttons.
    if (!seen(element) || element.closest('svg, .maplibregl-map') || (element.tagName === 'A' && getComputedStyle(element).display === 'inline')) continue;
    const box = (element.matches('[type=checkbox], [type=radio]') ? element.closest('label') : element).getBoundingClientRect();
    if (box.height < 43.5) short.push(`${Math.round(box.height)} ${element.textContent.trim().slice(0, 40)}`);
  }
  return { background: getComputedStyle(root).backgroundColor, font: title && getComputedStyle(title).fontFamily, size: title && getComputedStyle(title).fontSize,
    weight: title && getComputedStyle(title).fontWeight, wide: document.documentElement.scrollWidth - innerWidth, small, short };
}

for (const [screen, options] of Object.entries(SCREENS)) test(`${screen}: the pages share one look`, { timeout: 300000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {});
  t.after(() => browser.close());
  const context = await browser.newContext(options), titles = new Set(), faults = [];
  const waiting = [...PAGES];
  await Promise.all(Array.from({ length: 4 }, async () => { for (let path; (path = waiting.shift());) {
    const page = await context.newPage();
    await page.route(url => url.origin !== origin.origin, route => route.abort());
    await page.goto(new URL(path, origin).href, { waitUntil: 'load' });
    await page.waitForFunction(() => !document.querySelector('.kfm-look [aria-busy="true"]'), null, { timeout: 20000 });
    await page.waitForTimeout(1200); // Some charts fit themselves to the screen once the page is running.
    const found = await page.evaluate(measure, screen !== 'desktop');
    assert.equal(found.background, 'rgb(16, 25, 35)', path);
    if (found.size) titles.add(`${found.font} ${found.size} ${found.weight}`); // A county page's name is in its picture.
    faults.push(...found.small.map(text => `${path}: text under 12 pixels, ${text}`), ...found.short.map(text => `${path}: too short to tap, ${text}`));
    if (found.wide > 0) faults.push(`${path}: ${found.wide} pixels wider than the screen`);
    await page.close();
  } }));
  assert.deepEqual(faults, []);
  assert.equal(titles.size, 1, [...titles].join(' / '));
});

for (const [screen, options] of Object.entries(SCREENS)) test(`${screen}: Ask KFM is in the bar and nothing floats over the page`, { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {});
  t.after(() => browser.close());
  const page = await (await browser.newContext(options)).newPage();
  await page.route(url => url.origin !== origin.origin, route => route.abort());
  for (const path of ['/about', '/civic', '/labs/harvest-history']) {
    await page.goto(new URL(path, origin).href, { waitUntil: 'load' });
    const ask = page.locator('[data-site-header] a[href="/assistant"]');
    assert.ok(await ask.isVisible(), path);
    const { right, height } = await ask.evaluate(element => { const box = document.querySelector('[data-site-menu]').getBoundingClientRect(); return { right: box.right, height: element.getBoundingClientRect().height }; });
    assert.ok(right <= options.viewport.width && height >= 44, `${path}: the bar fits`);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.checkVisibility() && getComputedStyle(b).position === 'fixed').length), 0, path);
  }
  await page.goto(new URL('/about', origin).href, { waitUntil: 'load' });
  await page.waitForFunction(() => Object.keys(document.querySelector('[data-site-menu]')).some(key => key.startsWith('__reactProps')));
  await page.waitForTimeout(500);
  await page.locator('[data-site-header] a[href="/assistant"]').click();
  await page.locator('dialog[open]').waitFor();
  assert.equal(new URL(page.url()).pathname, '/about', 'help opens on the page');
});

test('tablet: the whole bar fits, Menu included', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {});
  t.after(() => browser.close());
  for (const width of [761, 768, 820, 901, 1024]) {
    const page = await browser.newPage({ viewport: { width, height: 1024 } });
    await page.route(url => url.origin !== origin.origin, route => route.abort());
    await page.goto(new URL('/about', origin).href, { waitUntil: 'load' });
    assert.ok(await page.locator('[data-site-menu]').evaluate(element => element.getBoundingClientRect().right) <= width, `${width}: Menu is on the screen`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${width}: nothing sticks out`);
    await page.close();
  }
});

test('paper: pages with their own print layout come out in dark ink', { timeout: 90000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {});
  t.after(() => browser.close());
  for (const path of ['/compare?what=records', '/compare', '/labs/notebook', '/compare?what=years']) {
    const page = await browser.newPage({ viewport: { width: 800, height: 1000 } });
    await page.route(url => url.origin !== origin.origin, route => route.abort());
    await page.goto(new URL(path, origin).href, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    await page.emulateMedia({ media: 'print' });
    const read = await page.evaluate(() => [...document.querySelectorAll('.kfm-look :is(h1, h2, h3, p, th, td, dt)')].filter(e => e.checkVisibility() && e.textContent.trim())
      .map(e => ({ text: e.textContent.trim().slice(0, 40), light: Math.max(...getComputedStyle(e).color.match(/[\d.]+/g).slice(0, 3).map(Number)) })));
    assert.ok(read.length > 3, `${path}: something prints`);
    assert.deepEqual(read.filter(item => item.light > 140), [], `${path}: no pale text on white paper`);
    await page.close();
  }
});
