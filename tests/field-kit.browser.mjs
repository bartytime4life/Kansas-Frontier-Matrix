// The Field Kit, used the way a visitor does: guess, go out, come back later, measure, and send a shadow to somebody else.
// Needs Playwright and a running site: NODE_PATH=$(npm root -g) node --test tests/field-kit.browser.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const origin = process.env.KFM_NODE_TEST_ORIGIN ?? 'http://127.0.0.1:5182', NOON = '2027-01-02T16:00:00Z';
async function visit(t, viewport = { width: 390, height: 844 }, options = {}) {
  const browser = await chromium.launch(process.env.KFM_TEST_CHROME ? { executablePath: process.env.KFM_TEST_CHROME } : {}); t.after(() => browser.close());
  const context = await browser.newContext({ viewport, timezoneId: 'America/Chicago', permissions: ['clipboard-read', 'clipboard-write'], ...options }), page = await context.newPage(); page.setDefaultTimeout(9000);
  const errors = [], asked = []; page.on('pageerror', error => errors.push(error.message)); page.on('request', request => asked.push(`${request.url()} ${request.postData() ?? ''}`)); t.after(() => assert.deepEqual(errors, [], 'no page errors'));
  await page.clock.install({ time: new Date(NOON) }); return { page, asked, context };
}
const button = (page, name) => page.getByRole('button', { name }), title = (page, words) => page.getByRole('heading', { level: 1, name: words }).waitFor();
const run = async (page, seconds) => { for (let i = 0; i < seconds * 8; i++) await page.clock.runFor(125); };
const live = async (page, hash = '', tool = 'shadow') => { await page.goto(`${origin}/field-lab?tool=${tool}${hash}`); await button(page, 'Go outside').waitFor(); };
const where = async (page, county, town) => { await page.getByRole('combobox').first().selectOption({ label: county }); if (town) await page.getByRole('combobox').last().selectOption({ label: town }); await button(page, 'Use this place').click(); };
/** Everything to press is on the screen (the lab is never shorter than 360 pixels, so the shortest phones scroll a little), large enough, with nothing over it, and clear of the words above. */
const laid = async (page, note) => {
  const found = await page.evaluate(() => { const head = document.querySelector('main header').getBoundingClientRect(), words = document.querySelector('main header p').getBoundingClientRect(), list = [...document.querySelectorAll('main [data-seen] :is(button, a, input, select, summary)')].filter(node => node.checkVisibility()); const foot = document.querySelector('main [data-seen] > div:last-of-type').getBoundingClientRect(); return { room: foot.top - words.bottom, sideways: document.documentElement.scrollWidth > innerWidth, head: Math.max(head.top, words.bottom), bad: list.filter(node => { const box = node.getBoundingClientRect(), hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2); return box.left < 0 || box.right > innerWidth + 0.5 || box.top < words.bottom - 1 || box.bottom + scrollY > Math.max(innerHeight, 360) + 0.5 || box.height < 39 || (box.bottom <= innerHeight && !(hit && (node.contains(hit) || hit.contains(node)))); }).map(node => `${node.textContent || node.getAttribute('aria-label')} ${JSON.stringify(node.getBoundingClientRect())}`) }; });
  assert.equal(found.sideways, false, note); assert.ok(found.room >= (/go$/.test(note) ? 0 : 90), `${note}: ${Math.round(found.room)} pixels for the picture`); assert.deepEqual(found.bad, [], note);
};

for (const [width, height] of [[390, 844], [320, 568], [568, 320], [844, 390], [768, 1024], [1280, 800]]) test(`${width}x${height}: every step of both experiments fits`, { timeout: 60000 }, async t => {
  const { page } = await visit(t, { width, height }); await live(page); await run(page, 0.3); await laid(page, 'guess'); await button(page, 'Go outside').click(); await where(page, 'Seward', 'Liberal'); await title(page, /Go out at 12:47/); await run(page, 0.3); await laid(page, 'go');
  await button(page, 'I measured it').click(); await run(page, 0.3); await laid(page, 'measure'); await button(page, 'Find my line').click(); await run(page, 4); await laid(page, 'know');
  await live(page, '', 'stars'); await run(page, 0.3); await laid(page, 'stars guess'); await button(page, 'Go outside').click(); await title(page, /Look tonight from 8:30/); await run(page, 0.3); await laid(page, 'stars go'); await button(page, 'I counted them').click(); await run(page, 0.3); await laid(page, 'stars measure'); await button(page, 'Match my sky').click(); await button(page, 'Show the answer').click(); await run(page, 0.5); await laid(page, 'stars know');
});

test('by keyboard: guess, leave, come back after closing the page, measure twice, and the line says how far off', { timeout: 60000 }, async t => {
  const { page, asked } = await visit(t, { width: 1280, height: 800 }); await live(page); const hand = page.getByRole('slider', { name: /My guess/ }); await hand.focus(); await page.keyboard.press('PageUp'); assert.equal(await hand.getAttribute('aria-valuetext'), '44.25 inches');
  await button(page, 'Go outside').focus(); await page.keyboard.press('Enter'); await where(page, 'Seward', 'Liberal'); await page.goto('about:blank'); await page.goto(`${origin}/field-lab?tool=shadow`); await title(page, /Go out at 12:47/);
  await page.context().setOffline(true); await button(page, 'I measured it').focus(); await page.keyboard.press('Enter'); await page.getByRole('spinbutton', { name: /^Shadow/ }).fill('67.5'); await button(page, 'Find my line').focus(); await page.keyboard.press('Enter'); await run(page, 4);
  await title(page, /miles? (north|south) of Liberal|Right on Liberal/); await page.getByText(/One try could be off by about/).waitFor(); await button(page, 'Measure again').click(); await button(page, 'A little longer').click(); await button(page, 'Find my line').click(); await run(page, 4); await page.getByText(/2 tries together could be off by about/).waitFor();
  assert.ok(!asked.some(item => /67\.5|2393|485/.test(item.split('/').at(-1)) && /with=|67\.5/.test(item)), 'no measurement in any request');
});
test('a sent shadow opens with a guess, is never asked of the site, and two shadows give the Earth', { timeout: 60000 }, async t => {
  const { page, asked } = await visit(t, { width: 1280, height: 800 }, { reducedMotion: 'reduce' }); await live(page); await button(page, 'I have measured it').click(); await page.getByRole('spinbutton', { name: /^Shadow/ }).fill('67.75'); await button(page, 'Find my line').click(); await where(page, 'Seward', 'Liberal'); await button(page, 'Find my line').click();
  await page.evaluate(() => { delete Navigator.prototype.share; }); await button(page, 'Measure the Earth').click(); await button(page, 'Send my shadow').click(); await page.getByText('Link copied.').first().waitFor(); const link = await page.evaluate(() => navigator.clipboard.readText()); assert.match(link, /\?tool=shadow#with=2027-01-02,\d+,39\.37,67\.75$/); assert.ok(!asked.some(item => item.includes('67.75')));
  const other = await visit(t, { width: 390, height: 844 }, { reducedMotion: 'reduce' }); await other.page.goto(link); await other.page.getByText(/A shadow came with your link, from near Liberal/).waitFor(); assert.equal(new URL(other.page.url()).hash, ''); await button(other.page, 'I have measured it').click(); await other.page.getByRole('spinbutton', { name: /^Shadow/ }).fill('76'); await button(other.page, 'Find my line').click(); await where(other.page, 'Decatur', 'Oberlin'); await button(other.page, 'Find my line').click(); await button(other.page, 'Measure the Earth').click(); await title(other.page, /2\d,\d00 miles around/); assert.ok(!other.asked.some(item => item.includes('67.75')), 'the number in a link never reaches the site');
});
test('a number in the wrong unit is asked about, never changed without a yes', { timeout: 40000 }, async t => {
  const { page } = await visit(t, { width: 390, height: 844 }, { reducedMotion: 'reduce' }); await live(page); await button(page, 'I have measured it').click(); await page.getByRole('spinbutton', { name: /^Shadow/ }).fill('172'); await button(page, 'Find my line').click(); await where(page, 'Seward', 'Liberal'); await button(page, 'Find my line').click();
  await title(page, 'Check that one again'); await page.getByText(/Was that centimeters\? We have not changed it\./).waitFor(); await button(page, 'Yes, centimeters').click(); await title(page, /of Liberal|on Liberal/);
});
test('an example says it is one, keeps nothing, and a browser that stores nothing still works', { timeout: 40000 }, async t => {
  const { page } = await visit(t, { width: 390, height: 844 }, { reducedMotion: 'reduce' }); await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; }); await live(page); await button(page, 'See an example').click(); await page.getByText('Example, not measured.').first().waitFor(); await button(page, 'Measure the Earth').click(); await title(page, /miles around/); assert.equal(await page.evaluate(() => localStorage.getItem('kfm-field-kit-v1')), null);
  await button(page, 'Back to my line').click(); await button(page, 'Measure my own').click(); await button(page, 'Go outside').click(); await where(page, 'Ellis'); await title(page, /Go out at/); await page.getByText(/keep your numbers/).waitFor();
});
test('the front screen keeps seven tools first, then the two outdoors, and paper shows only the sheet', { timeout: 40000 }, async t => {
  const { page } = await visit(t, { width: 320, height: 568 }); await page.goto(`${origin}/field-lab`); for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 568, height: 320 }, { width: 1280, height: 800 }]) { await page.setViewportSize(size); const [loom, kit] = await page.evaluate(() => [document.querySelector('[data-tool=loom]').getBoundingClientRect().bottom, document.querySelector('#kit-title').getBoundingClientRect().top]); assert.ok(kit >= loom, `${size.width}: the strip stands clear below the tools`); } await page.getByRole('heading', { name: 'Now go outside' }).waitFor(); assert.deepEqual(await page.locator('main [data-tool]').evaluateAll(list => list.map(node => node.dataset.tool)), ['drill', 'rain', 'microscope', 'seismograph', 'river', 'storms', 'loom', 'shadow', 'stars']);
  await page.locator('a[data-tool=shadow]').click(); await button(page, 'Go outside').click(); await where(page, 'Ellis', 'Hays'); await title(page, /Go out at/); await page.emulateMedia({ media: 'print' }); const seen = await page.evaluate(() => [...document.body.children].filter(node => node.checkVisibility()).map(node => node.textContent.slice(0, 60))); assert.equal(seen.length, 1); assert.match(seen[0], /The Field Lab/);
  const paper = await page.pdf({ format: 'Letter' }); assert.equal((paper.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length, 1, 'one sheet of paper');
});
test('a device in another time zone gets the evening where the town is, and a count keeps the stars it was made on', { timeout: 40000 }, async t => {
  const { page } = await visit(t, { width: 320, height: 568 }, { timezoneId: 'UTC', reducedMotion: 'reduce' }); await live(page, '', 'stars'); await button(page, 'Go outside').click(); await where(page, 'Seward', 'Liberal'); await title(page, /Look tonight from 8:30/);
  // Months later the other pattern is up. The count is still of Orion.
  await page.clock.setFixedTime(new Date('2027-08-02T16:00:00Z')); await page.reload(); await button(page, 'I counted them').click(); await laid(page, 'stars measure'); assert.equal(await page.getByRole('combobox', { name: 'Stars of' }).inputValue(), 'orion'); await page.getByRole('spinbutton', { name: 'Stars inside' }).fill('9'); await button(page, 'Match my sky').click(); await page.getByText(/Orion.s four/).first().waitFor();
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('kfm-field-kit-v1')).stars.counts.map(item => item.pattern)), ['orion']);
});
