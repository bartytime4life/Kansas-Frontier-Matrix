// Every finished lab opens on its question, its picture, one sentence and at most two controls, all on a phone's first screen.
// Needs Playwright on NODE_PATH and a built site on the loopback origin.
import assert from 'node:assert/strict';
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
];
test('a phone shows the question, the picture, the sentence and the controls before any scrolling', { timeout: 90000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const context = await browser.newContext({ ...PHONE, reducedMotion: 'reduce' }); await context.route(url => url.origin !== origin.origin, route => route.abort());
  for (const { path, says, next, link } of LABS) {
    const page = await context.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(15000);
    await page.goto(new URL(path, origin).href); const picture = page.locator(PICTURE); await picture.waitFor();
    const box = await page.locator('main header').first().boundingBox(); assert.ok(box.y + box.height <= PHONE.viewport.height + 20, `${path}: the opening ends at ${Math.round(box.y + box.height)}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollHeight / innerHeight) <= 5, `${path}: at most five screens before anything is opened`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    assert.match(await picture.getAttribute('aria-valuetext'), says); await picture.focus(); await page.keyboard.press('ArrowRight'); assert.match(await picture.getAttribute('aria-valuetext'), next);
    assert.ok(await page.locator('main .kfm-lab-tools').count()); assert.equal(await page.locator('main details[open]').count(), 0);
    const linked = await context.newPage(); linked.setDefaultTimeout(15000); await linked.goto(new URL(`${path}#${link}`, origin).href); await linked.locator(`#${link}`).waitFor({ state: 'visible' });
    assert.deepEqual(errors, []); await page.close(); await linked.close();
  }
});

test('choosing a day with the keyboard keeps the picture ready for the next arrow key', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const page = await browser.newPage(PHONE); page.setDefaultTimeout(15000); await page.goto(new URL('/labs/daily-air-quality', origin).href);
  const picture = page.locator(PICTURE); await picture.waitFor(); await picture.focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => /date=\d{4}-09-07/.test(location.search)); await page.keyboard.press('ArrowRight'); assert.match(await picture.getAttribute('aria-valuetext'), /September 8:/);
});

test('a link without a day starts every part of the air lab on the highest day', { timeout: 60000 }, async t => {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const page = await browser.newPage(PHONE); page.setDefaultTimeout(15000); await page.goto(new URL('/labs/daily-air-quality?county=20173&year=2024', origin).href);
  const picture = page.locator(PICTURE); await picture.waitFor(); assert.match(await picture.getAttribute('aria-valuetext'), /April 5: 180/); assert.equal(await page.locator('#air-day input').first().inputValue(), '2024-04-05');
});
