// Uses the built site the way a visitor does: the menu, every choice in it, a list, an item, Back and Reload, on a
// desktop, on a phone and with the keyboard only. Needs Playwright on NODE_PATH and a site on the loopback origin.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const origin = new URL(process.env.KFM_NODE_TEST_ORIGIN ?? 'http://127.0.0.1:5182');
assert.equal(origin.protocol, 'http:');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname), 'never aimed at a hosted site');
const SCREENS = { desktop: { viewport: { width: 1280, height: 800 } }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } };
const CHOICES = [['Map', '/kansas'], ['Counties', '/counties'], ['Stories', '/all-pages'], ['Labs', '/science'], ['Data', '/datasets']];
const PLACES = 17, EVERYTHING = 'Everything on the site';
const MENU = '[data-site-menu]:visible', PANEL = '[data-site-panel]';

async function visit(t, screen, extra = {}) {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {});
  t.after(() => browser.close());
  const page = await (await browser.newContext({ ...SCREENS[screen], ...extra })).newPage(), errors = [];
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  // Nothing outside this site is asked for.
  await page.route(url => url.origin !== origin.origin, route => route.abort());
  const go = async path => { await page.goto(new URL(path, origin).href, { waitUntil: 'load' }); await page.waitForFunction(() => document.documentElement.scrollHeight > 0); };
  const at = () => new URL(page.url()).pathname;
  // The menu answers once the page's script has run; before that it is a plain link to everything on the site.
  const openMenu = async (how = () => page.locator(MENU).click()) => {
    await page.waitForFunction(() => { const link = document.querySelector('[data-site-menu]'); return link && Object.keys(link).some(key => key.startsWith('__reactProps')); });
    await how(); await page.locator(PANEL).waitFor();
  };
  return { page, errors, go, at, openMenu };
}
const scrolled = page => page.evaluate(() => Math.round(document.scrollingElement.scrollTop));
const near = async (page, spot, label) => {
  await page.waitForFunction(want => Math.abs(document.scrollingElement.scrollTop - want) < 40, spot, { timeout: 6000 }).catch(() => {});
  const now = await scrolled(page);
  assert.ok(Math.abs(now - spot) < 40, `${label}: left at ${spot}, returned to ${now}`);
};

for (const screen of Object.keys(SCREENS)) {
  test(`${screen}: the menu opens on every kind of page and each choice leads where it says`, { timeout: 120000 }, async t => {
    const { page, errors, go, openMenu } = await visit(t, screen);
    for (const path of ['/about', '/labs/river-flow', '/counties/sumner', '/journey', '/nowhere-at-all']) {
      await go(path);
      assert.equal(await page.locator(MENU).count(), 1, `${path} has one menu button`);
      const box = await page.locator(MENU).boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= SCREENS[screen].viewport.width && box.height >= 36, `${path} shows it whole`);
      await openMenu();
      assert.deepEqual(await page.locator(`${PANEL} h2`).allTextContents(), CHOICES.map(([name]) => name), path);
      assert.equal(await page.locator(`${PANEL} nav a`).count(), PLACES, path);
      assert.equal(await page.locator(`${PANEL} a`, { hasText: EVERYTHING }).count(), 1, path);
      assert.deepEqual(await page.locator(`${PANEL} li a`).evaluateAll(links => links.filter(link => link.scrollWidth > link.clientWidth + 1 || link.getBoundingClientRect().right > link.closest('ul').getBoundingClientRect().right + 1).map(link => link.textContent)), [], `${path}: every name fits its column`);
      await page.locator(`${PANEL} button`, { hasText: 'Close' }).click();
      await page.locator(PANEL).waitFor({ state: 'detached' });
    }
    const places = [['Map', 'The map of Kansas', '/kansas'], ['Counties', 'All counties', '/counties'], ['Counties', 'Compare', '/compare'], ['Stories', 'The Light Table', '/light-table'], ['Labs', 'Labs', '/science'], ['Data', 'Data', '/datasets'], [null, EVERYTHING, '/all-pages']];
    for (const [word, name, href] of places) {
      await go('/about'); await openMenu();
      const place = page.locator(word ? `${PANEL} nav > div` : PANEL, word ? { has: page.locator('h2', { hasText: word }) } : {}).getByRole('link', { name, exact: true });
      await place.click();
      await page.waitForURL(url => url.pathname === href);
      await page.locator(PANEL).waitFor({ state: 'detached' });
    }
    if (screen === 'desktop') for (const [name, href] of CHOICES) {
      await go('/about');
      await page.locator('[data-site-header] nav a', { hasText: name }).click();
      await page.waitForURL(url => url.pathname === href);
      if (!['Map', 'Stories'].includes(name)) assert.match(await page.title(), new RegExp(`^${name} · `), 'the page is called what the menu calls it');
    }
    await go('/knowledge?term=wheat');
    assert.equal(await page.locator('[data-site-header] nav [aria-current]').count(), 0, 'search belongs to no word');
    assert.deepEqual(errors, []);
  });

  test(`${screen}: Back and Reload return to the same spot in a list`, { timeout: 120000 }, async t => {
    const { page, go, at } = await visit(t, screen);
    for (const [list, item] of [['/counties', '/counties/wichita'], ['/science?show=charts', '/labs/drought-replay'], ['/all-pages', '/about']]) {
      await go(list);
      const link = page.locator(`main a[href="${item}"]`).first();
      await link.scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
      const spot = await scrolled(page);
      await link.click(); await page.waitForURL(url => url.pathname === item);
      await page.waitForFunction(() => document.scrollingElement.scrollTop < 5);
      await page.goBack(); await page.waitForURL(url => url.pathname + url.search === list);
      await near(page, spot, `${list}, Back`);
      await page.reload(); await near(page, spot, `${list}, Reload`);
      assert.equal(at() + new URL(page.url()).search, list);
    }
  });

  test(`${screen}: the year and the filters are in the address, without a Back step for each`, { timeout: 120000 }, async t => {
    const { page, go } = await visit(t, screen);
    const steps = () => page.evaluate(() => history.length);
    await go('/labs/black-gold');
    await page.locator('main summary', { hasText: 'Change what you see' }).click();
    const slider = page.locator('main input[type=range]').first(), before = await steps();
    await slider.focus();
    for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowLeft');
    await page.locator('main select[aria-label=County]').selectOption('20051');
    await page.waitForURL(url => url.searchParams.get('county') === '20051' && url.searchParams.has('year'));
    assert.equal(await steps(), before);
    const place = await slider.inputValue();
    await page.reload();
    await page.waitForFunction(() => document.querySelector('main select[aria-label=County]')?.value === '20051');
    assert.equal(await page.locator('main input[type=range]').first().inputValue(), place);
    await go('/knowledge?term=wheat');
    assert.equal(await page.locator('main input[type=search]').first().inputValue(), 'wheat', 'a sent search opens on its results');
  });
}

test('keyboard only: open the menu, move through it, leave it, search and follow a choice', { timeout: 90000 }, async t => {
  const { page, go, at, openMenu } = await visit(t, 'desktop', { reducedMotion: 'reduce' });
  await go('/about');
  const focusMenu = async () => { for (let i = 0; i < 20; i++) { await page.keyboard.press('Tab'); if (await page.evaluate(() => document.activeElement.hasAttribute('data-site-menu'))) return i; } assert.fail('Tab reaches the menu button'); };
  await focusMenu();
  for (const key of ['Enter', 'Space']) {
    await openMenu(() => page.keyboard.press(key));
    assert.ok(await page.evaluate(() => document.querySelector('[data-site-panel]').contains(document.activeElement)), 'focus moves into the list');
    await page.keyboard.press('Escape');
    await page.locator(PANEL).waitFor({ state: 'detached' });
    assert.ok(await page.evaluate(() => document.activeElement.hasAttribute('data-site-menu')), 'and back to the button');
  }
  await openMenu(() => page.keyboard.press('Enter'));
  for (let i = 0; i < 12 && !await page.evaluate(() => document.activeElement.textContent === 'All counties'); i++) await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.waitForURL(url => url.pathname === '/counties');
  // Tab carries on into the new page from here, so start its bar afresh.
  await page.reload(); await focusMenu(); await openMenu(() => page.keyboard.press('Enter'));
  await page.locator('#site-menu-search').focus(); await page.keyboard.type('wheat'); await page.keyboard.press('Enter');
  await page.waitForURL(url => url.pathname === '/knowledge' && url.searchParams.get('term') === 'wheat');
  assert.equal(at(), '/knowledge');
});

test('without scripts the menu is a plain link to everything on the site, and a mistyped address still finds its page', { timeout: 60000 }, async t => {
  const { page, at } = await visit(t, 'phone', { javaScriptEnabled: false });
  await page.goto(new URL('/about', origin).href);
  await page.locator(MENU).click(); await page.waitForURL(url => url.pathname === '/all-pages');
  await page.goto(new URL('/counties/Johnson%20County', origin).href);
  assert.equal(at(), '/counties/johnson');
  const reply = await page.goto(new URL('/nowhere-at-all', origin).href);
  assert.equal(reply.status(), 404);
  assert.equal(await page.locator('main form input[name=term]').count(), 1, 'the not-found page has a search box');
});

for (const [width, height] of [[390, 844], [375, 667], [360, 780], [320, 740], [568, 320]]) {
  test(`${width}x${height}: the menu works on the full-screen pages and every bar fits`, { timeout: 90000 }, async t => {
    const { page, go, openMenu } = await visit(t, 'phone', { viewport: { width, height } });
    const boxes = selector => page.locator(selector).evaluateAll(items => items.map(item => item.getBoundingClientRect()).filter(box => box.width > 0).map(box => ({ left: box.left, right: box.right, middle: box.top + box.height / 2 })).sort((a, b) => a.left - b.left));
    // The map's search box has a row of its own on an upright phone, so only neighbors on one row are compared.
    const fits = (bar, label) => bar.forEach((box, index) => {
      const before = bar.slice(0, index).findLast(other => Math.abs(other.middle - box.middle) < 20);
      assert.ok(box.left >= 0 && box.right <= width + .5 && (!before || box.left >= before.right - .5), `${label}: ${JSON.stringify(bar)}`);
    });
    // The Light Table lets touches through to its picture, but not through the open menu.
    await go('/light-table'); await openMenu();
    await page.locator(`${PANEL} button`, { hasText: 'Close' }).click();
    await page.locator(PANEL).waitFor({ state: 'detached' });
    // Escape closes the menu and leaves the welcome behind it open.
    await go('/?welcome=1'); await page.locator('.living-welcome').waitFor(); await openMenu();
    await page.keyboard.press('Escape'); await page.locator(PANEL).waitFor({ state: 'detached' });
    assert.equal(await page.locator('.living-welcome').count(), 1, 'the welcome stays open');
    await go('/field-lab?tool=drill'); await page.locator('nav[aria-label="Field Lab"] button').first().waitFor();
    fits(await boxes('nav[aria-label="Field Lab"] a, nav[aria-label="Field Lab"] button'), 'Field Lab bar');
    await go('/?topic=all'); await page.locator('.atlas-studio[data-startup=ready]').waitFor();
    fits(await boxes('.topbar [data-site-menu], .topbar .welcome-header-find, .topbar .qwen-header-entry, .topbar .map-chrome-dock, .topbar .guide-trigger, .topbar .header-overflow-menu > summary'), 'map bar');
  });
}

test('everything on the site is one list that a word shortens, and the word stays in the address', { timeout: 60000 }, async t => {
  const { page, errors, go } = await visit(t, 'phone');
  await go('/all-pages'); const links = page.locator('main section li a'), all = await links.count();
  assert.ok(all > 60);
  await page.locator('#find-a-page').fill('drought');
  await page.locator('main [role=status]', { hasText: /^\d+ pages/ }).waitFor();
  const few = await links.count(); assert.ok(few > 0 && few < 10);
  await page.waitForURL(url => url.searchParams.get('find') === 'drought');
  await page.reload(); await page.waitForFunction(want => document.querySelectorAll('main section li a').length === want, few);
  await page.locator('#find-a-page').fill('zzzz'); await page.getByText('No page is called that.').waitFor();
  assert.deepEqual(errors, []);
});

test('addresses of the joined pages still lead to the same thing', { timeout: 60000 }, async t => {
  const { page, go } = await visit(t, 'phone'), at = () => { const url = new URL(page.url()); return url.pathname + url.search + url.hash; };
  await go('/today?county=riley'); assert.equal(at(), '/counties/riley#county-today');
  await page.locator('[data-today=read]').waitFor(); assert.ok((await page.locator('#county-today').boundingBox()).y < 400, 'opened on today');
  await go('/explore'); assert.equal(at(), '/all-pages#guides');
  await go('/topics#groundwater'); await page.waitForURL('**/kansas?topic=water');
});
