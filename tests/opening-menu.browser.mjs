// The opening's small menu, its Back, and words sent before the page is ready.
// Needs Playwright, like tests/site-menu.browser.mjs: NODE_PATH=$(npm root -g) node --test tests/opening-menu.browser.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const origin = process.env.KFM_NODE_TEST_ORIGIN ?? 'http://127.0.0.1:5182';
const PANEL = '[data-site-panel]', FIELD = 'input[name=term][role=combobox]';

async function visit(t, viewport, options = {}) {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {});
  t.after(() => browser.close());
  const page = await (await browser.newContext({ viewport, ...options })).newPage();
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, [], 'no page errors'));
  return page;
}
const ready = page => page.locator('[data-view]:not([data-view=still])').waitFor({ timeout: 30000 });

for (const [width, height] of [[390, 844], [375, 667], [320, 568], [568, 320], [844, 390], [768, 1024], [1280, 800]]) {
  test(`${width}x${height}: the menu button covers neither Kansas nor the words`, { timeout: 60000 }, async t => {
    const page = await visit(t, { width, height });
    await page.goto(origin + '/'); await ready(page);
    const { menu, others, sideways } = await page.evaluate(() => {
      const box = node => { const { left, top, right, bottom } = node.getBoundingClientRect(); return { left, top, right, bottom }; };
      const words = [...document.querySelectorAll('main h1, main p, main label, main form input')].filter(node => node.getBoundingClientRect().width);
      return { menu: box(document.querySelector('[data-site-menu]')), sideways: document.documentElement.scrollWidth > innerWidth,
        others: [document.querySelector('[class*="_frame_"]'), ...words].map(node => ({ what: node.textContent.slice(0, 30) || node.tagName, ...box(node) })) };
    });
    assert.ok(menu.bottom - menu.top >= 44 && menu.left >= 0 && menu.top >= 0, 'a full touch target on the screen');
    assert.equal(sideways, false);
    const clear = await page.evaluate(() => document.querySelector('main form input').getBoundingClientRect().bottom <= document.querySelector('[class*="_note_"]').getBoundingClientRect().top || document.querySelector('main form input').getBoundingClientRect().right <= document.querySelector('[class*="_note_"]').getBoundingClientRect().left);
    assert.ok(clear, 'the note is clear of the search box');
    assert.ok(await page.evaluate(() => { const button = document.querySelector('main form button'), box = button.getBoundingClientRect(); return button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)); }), 'nothing lies over the search arrow');
    for (const other of others) assert.ok(other.left >= menu.right || other.right <= menu.left || other.top >= menu.bottom || other.bottom <= menu.top, `${other.what} is clear of the menu`);
  });
}

test('the menu opens, closes with Escape, and Back returns to the opening', { timeout: 90000 }, async t => {
  const page = await visit(t, { width: 390, height: 844 });
  await page.goto(origin + '/'); await ready(page);
  await page.locator('[data-site-menu]').click(); await page.locator(PANEL).waitFor();
  await page.keyboard.press('Escape'); await page.locator(PANEL).waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => document.activeElement.hasAttribute('data-site-menu')), true, 'focus returns to the button');

  await page.locator('[data-site-menu]').click();
  await page.locator(`${PANEL} nav[aria-label=Main] a`, { hasText: 'Counties' }).click();
  await page.waitForURL('**/counties'); await page.goBack();
  await page.locator(FIELD).waitFor(); await ready(page);
  assert.equal(new URL(page.url()).pathname, '/');

  await page.locator(FIELD).fill('Riley'); await page.keyboard.press('Enter');
  await page.locator('a', { hasText: 'Go to Riley County' }).click();
  await page.waitForURL('**/counties/riley'); await page.goBack();
  await page.locator(FIELD).waitFor(); await ready(page);

  await page.locator('[data-site-menu]').click();
  await page.locator(`${PANEL} nav[aria-label=Main] a`, { hasText: /^Map$/ }).click();
  await page.locator('.atlas-studio').waitFor({ timeout: 30000 });
  assert.equal(new URL(page.url()).pathname, '/', 'Map opens the map itself');
});

test('a place typed before the page is ready is never lost', { timeout: 90000 }, async t => {
  const plain = await visit(t, { width: 390, height: 844 }, { javaScriptEnabled: false });
  await plain.goto(origin + '/'); await plain.locator(FIELD).fill('Wichita'); await plain.keyboard.press('Enter');
  await plain.waitForURL('**/knowledge?term=Wichita');

  const slow = await visit(t, { width: 390, height: 844 });
  await slow.route('**/assets/*.js', async route => { await new Promise(resolve => setTimeout(resolve, 1500)); await route.continue().catch(() => {}); });
  await slow.goto(origin + '/', { waitUntil: 'commit' });
  await slow.locator(FIELD).fill('Riley'); await ready(slow);
  assert.equal(await slow.locator(FIELD).inputValue(), 'Riley');
  await slow.locator(FIELD).press('Enter');
  await slow.locator('a', { hasText: 'Go to Riley County' }).waitFor();
});
