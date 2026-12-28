// Looks at the pages that share one look (app/look.css) on a phone and a desktop: the same background and headings, no
// tiny text, room to tap, and Ask KFM in the bar. Needs Playwright on NODE_PATH and a site on the loopback origin.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const origin = new URL(process.env.KFM_NODE_TEST_ORIGIN ?? 'http://127.0.0.1:5182');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname), 'never aimed at a hosted site');
const SCREENS = { desktop: { viewport: { width: 1280, height: 800 } }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, 'small phone': { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true } };
const PAGES = ['/labs/harvest-history', '/counties/sedgwick', '/data-library', '/satellites', '/science', '/about', '/privacy'];

/** Measured in the page: the look's root, text and things to tap that are too small, and anything wider than the screen. */
function measure(phone) {
  const root = document.querySelector('.kfm-look'), title = root.querySelector('h1'), small = [], short = [];
  const seen = element => element.checkVisibility() && element.getBoundingClientRect().width > 1 && getComputedStyle(element).clipPath === 'none';
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const element = walk.currentNode.parentElement;
    if (!walk.currentNode.data.trim() || element.closest('script, style, title, .maplibregl-map') || !seen(element)) continue;
    const scale = element.closest('svg') ? Math.abs(element.getScreenCTM?.()?.d ?? 1) : 1, size = parseFloat(getComputedStyle(element).fontSize) * scale;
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

for (const [screen, options] of Object.entries(SCREENS)) test(`${screen}: the pages share one look`, { timeout: 120000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {});
  t.after(() => browser.close());
  const context = await browser.newContext(options), titles = new Set(), faults = [];
  for (const path of PAGES) {
    const page = await context.newPage();
    await page.route(url => url.origin !== origin.origin, route => route.abort());
    await page.goto(new URL(path, origin).href, { waitUntil: 'load' });
    await page.waitForFunction(() => !document.querySelector('.kfm-look [aria-busy="true"]'), null, { timeout: 20000 });
    const found = await page.evaluate(measure, screen !== 'desktop');
    assert.equal(found.background, 'rgb(16, 25, 35)', path);
    if (found.size) titles.add(`${found.font} ${found.size} ${found.weight}`); // A county page's name is in its picture.
    faults.push(...found.small.map(text => `${path}: text under 12 pixels, ${text}`), ...found.short.map(text => `${path}: too short to tap, ${text}`));
    if (found.wide > 0) faults.push(`${path}: ${found.wide} pixels wider than the screen`);
    await page.close();
  }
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
