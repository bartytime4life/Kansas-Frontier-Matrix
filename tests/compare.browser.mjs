// The Compare page for a visitor: three choices, two picks that stay in the address, older links, and closed parts that open.
// Needs Playwright on NODE_PATH and a built site on the loopback origin.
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
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(error.message));
  await context.route(url => url.origin !== origin.origin, route => route.abort());
  return { page, errors, go: path => page.goto(new URL(path, origin).href, { waitUntil: 'load' }) };
}
const address = page => { const url = new URL(page.url()); return url.pathname + url.search; };

for (const [name, screen] of [['phone', PHONE], ['desktop', DESKTOP]]) test(`${name}: each choice shows its picks, then its answer, and nothing sticks out`, { timeout: 90000 }, async t => {
  const { page, errors, go } = await visit(t, screen);
  for (const [what, first, answer] of [['places', 'First county', '#two-places'], ['years', 'First year', '#comparison-results'], ['records', 'First record', '#two-records']]) {
    await go(`/compare?what=${what}`);
    assert.equal(await page.getByRole('navigation', { name: 'What to compare' }).locator('[aria-current=page]').getAttribute('href'), `/compare?what=${what}`);
    await page.getByLabel(first).waitFor(); await page.locator(answer).waitFor();
    assert.ok((await page.getByLabel(first).boundingBox()).y < screen.viewport.height, `${what}: the first pick is on the first screen`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${what}: nothing sticks out`);
    const small = await page.locator('main :is(button, select, summary)').evaluateAll(items => items.filter(e => e.checkVisibility() && e.getBoundingClientRect().height < 43.5).map(e => e.textContent.trim().slice(0, 40)));
    assert.deepEqual(small, [], `${what}: no tiny buttons`);
  }
  assert.deepEqual(errors, []);
});

test('two places: the picks stay in the address, choosing the same county swaps them, and reload keeps both', { timeout: 60000 }, async t => {
  const { page, go } = await visit(t, DESKTOP);
  await go('/labs/observatory?county=20055');
  const a = page.getByLabel('First county'), b = page.getByLabel('Second county'); await b.waitFor();
  assert.equal(address(page), '/compare?what=places&county=20055'); assert.equal(await a.inputValue(), '20055');
  await b.selectOption('20177'); assert.equal(address(page), '/compare?what=places&county=20055&with=20177');
  await a.selectOption('20177'); assert.deepEqual([await a.inputValue(), await b.inputValue()], ['20177', '20055']);
  await page.reload(); await b.waitFor(); assert.deepEqual([await a.inputValue(), await b.inputValue()], ['20177', '20055']);
  await page.getByRole('heading', { name: 'Shawnee and Finney' }).waitFor();
});

test('older links open the part they were sent for', { timeout: 60000 }, async t => {
  const { page, go } = await visit(t, DESKTOP);
  await go('/labs/observatory?county=20055#population-balance');
  await page.locator('#population[open] #population-balance article').first().waitFor();
  await go('/labs/signals?preset=soil'); await page.locator('#two-records').waitFor();
  assert.equal(address(page), '/compare?what=records&preset=soil');
  await go('/science/compare?year=2022&compare=2020'); await page.locator('#comparison-results').waitFor();
  assert.deepEqual([await page.getByLabel('First year').inputValue(), await page.getByLabel('Second year').inputValue()], ['2022', '2020']);
});

test('the keyboard reaches the picks before the closed parts, opens one, and Back returns to the last choice', { timeout: 60000 }, async t => {
  const { page, go } = await visit(t, DESKTOP);
  await go('/compare'); await page.locator('#two-places').waitFor();
  const seen = [];
  await page.getByRole('navigation', { name: 'What to compare' }).getByRole('link').first().focus();
  for (let i = 0; i < 60 && !seen.at(-1)?.startsWith('SUMMARY Why the number'); i++) { await page.keyboard.press('Tab'); seen.push(await page.evaluate(() => `${document.activeElement.tagName} ${(document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent).trim().slice(0, 40)}`)); }
  assert.ok(seen.indexOf('SELECT First county') < seen.indexOf('SELECT Second county') && seen.indexOf('SELECT Second county') < seen.length - 1, seen.join(' | '));
  await page.keyboard.press('Enter'); await page.locator('details[open] #population-balance').waitFor();
  await page.getByRole('link', { name: 'Two records' }).click(); await page.locator('#two-records').waitFor();
  await page.goBack(); await page.locator('#two-places').waitFor();
});

test('phone: with a wide typeface the bar shortens its word, so the page still fits the screen', { timeout: 60000 }, async t => {
  const { page, go } = await visit(t, PHONE);
  for (const what of ['places', 'years', 'records']) {
    await go(`/compare?what=${what}`); await page.getByLabel(/^First/).first().waitFor();
    await page.addStyleTag({ content: '* { font-family: "DejaVu Sans", Verdana, sans-serif !important; }' });
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.ok(await page.locator('[data-site-menu]').evaluate(menu => menu.getBoundingClientRect().right) <= 390, `${what}: Menu is on the screen`);
    assert.equal(await page.evaluate(() => innerWidth), 390, `${what}: the phone does not zoom out to fit`);
  }
});

test('a saved comparison survives Reload whole, and a new pick starts a new one', { timeout: 60000 }, async t => {
  const { page, go } = await visit(t, DESKTOP);
  await go('/compare?what=places&county=20055&with=20177'); await page.locator('#two-places').waitFor();
  await page.locator('summary', { hasText: 'Change the years' }).click();
  await page.getByLabel('People counted in').selectOption('2021');
  await page.locator('summary', { hasText: 'Save this on your device' }).click();
  await page.getByRole('button', { name: 'Save investigation +' }).click();
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem('kfm-science-notebook-v1')).entries[0].id);
  await go(`/labs/observatory?investigation=${id}`);
  const people = page.locator('[data-measure=population]');
  for (const step of ['opened', 'reloaded']) {
    await people.getByText('July 1, 2021').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('investigation'), id, step);
    assert.equal(await page.getByLabel('First county').inputValue(), '20055', step);
    if (step === 'opened') await page.reload();
  }
  await page.getByLabel('First county').selectOption('20001');
  assert.equal(address(page), '/compare?what=places&county=20001&with=20177');
});

test('a record that never changes is not blamed on too few years', { timeout: 60000 }, async t => {
  const { page, go } = await visit(t, DESKTOP);
  await go('/compare?what=records&a=energy:SEDS.GETCB.KS.A&b=tornado:count&from=1960&to=1980');
  await page.getByText('Over 21 years, at least one of the two never changed').waitFor();
});
