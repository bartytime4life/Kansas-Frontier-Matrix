// The model at the front door: its small menu, place, topic and time, Back, sent links, and words typed before it is ready.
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
    // Ten things to press (the short tour is one) and the kinds of work (eight buttons, or one list on a small screen), all of them on the screen, large enough and with nothing over them.
    const press = await page.evaluate(() => [...document.querySelectorAll('main :is(a, button, input, select)')].filter(node => node.getBoundingClientRect().width).map(node => { const { left, top, right, bottom } = node.getBoundingClientRect(), hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2); return { what: node.ariaLabel || node.textContent, good: left >= 0 && right <= innerWidth + 1 && top >= 0 && bottom <= innerHeight + 1 && bottom - top >= 44 && (node === hit || node.contains(hit)) }; }));
    assert.equal(press.length, width < 360 || height < 560 || width <= 760 && height <= 640 ? 11 : 18, press.map(item => item.what).join()); assert.deepEqual(press.filter(item => !item.good), []);
    for (const other of others) assert.ok(other.left >= menu.right || other.right <= menu.left || other.top >= menu.bottom || other.bottom <= menu.top, `${other.what} is clear of the menu`);
  });
}

test('the menu opens, closes with Escape, and Back returns to the model', { timeout: 90000 }, async t => {
  const page = await visit(t, { width: 390, height: 844 });
  await page.goto(origin + '/'); await ready(page);
  await page.locator('[data-site-menu]').click(); await page.locator(PANEL).waitFor();
  await page.keyboard.press('Escape'); await page.locator(PANEL).waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => document.activeElement.hasAttribute('data-site-menu')), true, 'focus returns to the button');

  await page.locator('[data-site-menu]').click();
  await page.locator(`${PANEL} nav[aria-label=Main] a`, { hasText: 'All counties' }).click();
  await page.waitForURL('**/counties'); await page.goBack();
  await page.locator(FIELD).waitFor(); await ready(page);
  assert.equal(new URL(page.url()).pathname, '/kansas');

  await page.locator(FIELD).fill('Riley'); await page.keyboard.press('Enter');
  await page.locator('[data-card] a', { hasText: 'See the county' }).click();
  await page.waitForURL('**/counties/riley'); await page.goBack();
  await page.locator('[data-card] h2', { hasText: 'Riley County' }).waitFor(); await ready(page);
  // The card opens on what sets the county apart, with or without a temperature.
  await page.locator('[data-card]', { hasText: 'This is the youngest county in Kansas.' }).waitFor(); assert.equal(await page.locator('[data-card]', { hasText: 'No reading' }).count(), 0);

  await page.locator('[data-site-menu]').click();
  await page.locator(`${PANEL} nav[aria-label=Main] a`, { hasText: 'The map of Kansas' }).click();
  await page.waitForURL('**/kansas'); await ready(page);
  await page.locator('[data-site-menu]').click();
  await page.locator(`${PANEL} a`, { hasText: 'Expert map' }).click();
  await page.locator('.atlas-studio').waitFor({ timeout: 30000 });
  assert.equal(new URL(page.url()).search, '?map=expert'); await page.reload(); await page.locator('.atlas-studio').waitFor({ timeout: 30000 });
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
  await slow.locator('[data-card] h2', { hasText: 'Riley County' }).waitFor();
});

test('the address remembers place, topic and time, and Back takes each step again', { timeout: 90000 }, async t => {
  const page = await visit(t, { width: 1280, height: 800 }), at = () => page.evaluate(() => location.pathname + location.search), title = text => page.locator('h1', { hasText: text }).waitFor(), slider = page.locator('input[type=range]');
  await page.goto(origin + '/'); await ready(page); assert.equal(await at(), '/');
  await page.getByRole('button', { name: 'Farms' }).click(); await title('The 2025 wheat harvest'); assert.equal(await at(), '/kansas?topic=farms');
  await slider.focus(); await page.keyboard.press('Home'); await title('The 1926 wheat harvest'); await page.waitForFunction(() => location.search.endsWith('year=1926'));
  await page.locator(FIELD).fill('dodge city'); await page.keyboard.press('Enter'); await page.locator('[data-card] h2', { hasText: 'Ford County' }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Ford County', 'the card takes the focus');
  await page.getByRole('button', { name: 'Compare' }).click(); await page.keyboard.type('Finney'); await page.keyboard.press('Enter'); await page.locator('[data-second]').first().waitFor();
  const link = await at(); assert.equal(link, '/kansas?topic=farms&year=1926&place=ford&with=finney');
  await page.goBack(); await page.locator('[data-second]').first().waitFor({ state: 'detached' }); await page.goBack(); await page.locator('[data-card]').waitFor({ state: 'detached' }); await title('The 1926 wheat harvest');
  await page.goBack(); await title('This is Kansas, right now.');
  const sent = await visit(t, { width: 390, height: 844 }); await sent.goto(origin + link); await ready(sent);
  assert.deepEqual(await sent.locator('[data-card] h2').allInnerTexts(), ['Ford', 'Finney']); assert.equal(await sent.locator('h1').innerText(), 'The 1926 wheat harvest'); assert.equal(await sent.locator('input[type=range]').getAttribute('aria-valuetext'), '1926');
  await sent.keyboard.press('Escape'); await sent.locator('[data-card]').waitFor({ state: 'detached' });
});

test('with less motion and without 3D the model shows the same things', { timeout: 60000 }, async t => {
  const page = await visit(t, { width: 390, height: 844 }, { reducedMotion: 'reduce' });
  await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : get.call(this, kind, ...rest); }; });
  await page.goto(origin + '/kansas?topic=people&place=riley'); await page.locator('[data-view=flat] svg path title', { hasText: 'Riley County' }).waitFor({ state: 'attached' });
  assert.equal(await page.locator('[data-card] h2').innerText(), 'Riley County');
  // The chosen county is an outline, not a filled shape that would cover the map and take its taps, and county lines are drawn.
  assert.deepEqual(await page.evaluate(() => { const own = getComputedStyle(document.querySelector('[data-view=flat] svg path[class*=own]')), county = getComputedStyle(document.querySelector('[data-view=flat] svg path:has(title)')); return [own.fill, own.pointerEvents, county.strokeWidth]; }), ['none', 'none', '1.2px']);
  await page.getByRole('button', { name: 'Compare' }).click(); await page.locator('svg path', { has: page.locator('title', { hasText: 'Geary County' }) }).click(); await page.locator('[data-second]').first().waitFor();
});

test('a kind of work brings its own maps, pages and tables, and Back leaves it', { timeout: 90000 }, async t => {
  const page = await visit(t, { width: 1280, height: 800 }), at = () => page.evaluate(() => location.pathname + location.search), kit = page.locator('[data-kit]');
  await page.goto(origin + '/'); await ready(page);
  await page.getByRole('button', { name: 'Farmer' }).click(); await kit.locator('h2', { hasText: 'For farmers' }).waitFor(); assert.equal(await at(), '/kansas?for=farmer');
  assert.equal(await page.locator('h1').innerText(), 'The 2025 wheat harvest');
  const maps = page.getByRole('group', { name: 'Maps for farmers' }); assert.deepEqual(await maps.getByRole('button').allInnerTexts(), ['Wheat', 'Corn', 'Cattle', 'Rain', 'Drought', 'Wells']);
  const asks = page.getByRole('group', { name: 'Questions to start with' }).locator('visible=true'); await asks.getByRole('button', { name: 'Who grew the most corn in 2012?' }).click(); await page.locator('h1', { hasText: 'The 2012 corn harvest' }).waitFor(); assert.equal(await at(), '/kansas?for=farmer&topic=farms&show=corn&year=2012');
  await maps.getByRole('button', { name: 'Rain' }).click(); assert.equal(await at(), '/kansas?for=farmer&topic=weather&show=rain');
  await page.locator(FIELD).fill('sumner'); await page.keyboard.press('Enter'); await page.locator('[data-card] h2', { hasText: 'Sumner County' }).waitFor(); assert.equal(await kit.count(), 0);
  assert.equal(await page.locator('[data-card] a', { hasText: 'See the county' }).getAttribute('href'), '/counties/sumner#county-topic-farms');
  await page.keyboard.press('Escape'); await kit.waitFor(); await page.keyboard.press('Escape'); await kit.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Tools and data' }).click(); await kit.locator('a', { hasText: 'Crops' }).last().click(); await page.waitForURL('**/datasets?set=crops'); await page.goBack(); await kit.waitFor(); await ready(page);
  await page.getByRole('button', { name: 'Change work' }).click(); await page.locator('h1', { hasText: 'This is Kansas, right now.' }).waitFor(); assert.equal(await at(), '/kansas');
  await page.goBack(); await kit.waitFor();
});

test('a county keeps the tools of the chosen work, set to that county', { timeout: 60000 }, async t => {
  const page = await visit(t, { width: 390, height: 664 }), kit = page.locator('[data-kit]');
  await page.goto(origin + '/kansas?for=farmer&topic=water&show=levels&place=thomas'); await ready(page);
  await page.locator('[data-card] h2', { hasText: 'Thomas County' }).waitFor();
  assert.deepEqual(await page.locator('[data-card] [data-tools], [data-card] [data-tools] ~ button').evaluateAll(buttons => buttons.filter(button => button.scrollWidth > button.clientWidth + 1 || button.clientWidth < 60).map(button => button.textContent)), [], 'every word fits its button');
  await page.getByRole('button', { name: 'Tools for farmers here' }).click();
  await kit.locator('h2:focus', { hasText: 'For farmers in Thomas County' }).waitFor(); assert.equal(await page.locator('[data-card]').count(), 1, 'never two cards');
  assert.deepEqual(await kit.locator('a').evaluateAll(links => links.slice(0, 4).map(link => link.getAttribute('href'))), ['/farm-season?county=thomas', '/science/wheat-trade?county=thomas', '/labs/harvest-since-1866', '/datasets?set=crops&county=thomas']);
  await kit.getByRole('button', { name: 'Who grew the most corn in 2012?' }).click(); await page.locator('h1', { hasText: 'The 2012 corn harvest' }).waitFor(); await page.locator('[data-card] h2:focus', { hasText: 'Thomas County' }).waitFor();
  await page.getByRole('button', { name: 'Tools for farmers here' }).click(); await page.keyboard.press('Escape'); await page.locator('[data-card] h2:focus', { hasText: 'Thomas County' }).waitFor(); assert.equal(await kit.count(), 0);
});

test('a topic pressed before the page is ready is answered', { timeout: 60000 }, async t => {
  const page = await visit(t, { width: 390, height: 844 }); let release; const gate = new Promise(resolve => { release = resolve; });
  await page.route(url => url.pathname.endsWith('.js'), async route => { await gate; await route.continue(); }); await page.goto(origin + '/', { waitUntil: 'commit' });
  await page.getByRole('button', { name: 'Water' }).click(); assert.equal(new URL(page.url()).pathname, '/'); release();
  await page.waitForURL('**/kansas?topic=water'); await page.locator('h1', { hasText: /river|water/i }).waitFor();
});

test('on a small phone one list holds the kinds of work, and the tools open when asked for', { timeout: 60000 }, async t => {
  const page = await visit(t, { width: 320, height: 568 });
  await page.goto(origin + '/'); await ready(page);
  await page.getByLabel('Kansas for your work').locator('visible=true').selectOption('archaeologist'); await page.locator('h1', { hasText: 'The shape of the land' }).waitFor();
  assert.equal(await page.locator('[data-kit]').count(), 0); await page.getByRole('button', { name: 'Tools and data' }).click();
  await page.locator('[data-kit]', { hasText: 'left out on purpose' }).waitFor(); await page.getByRole('button', { name: 'How were the first counties drawn?' }).locator('visible=true').click(); await page.locator('h1', { hasText: 'The counties of 1855' }).waitFor(); assert.equal(await page.locator('[data-kit]').count(), 0, 'the card makes way for the answer'); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
});

test('a landscape phone can open the questions above a timeline and focus the answer', { timeout: 60000 }, async t => {
  const page = await visit(t, { width: 568, height: 320 });
  await page.goto(origin + '/kansas?for=farmer&place=sumner'); await ready(page);
  await page.getByRole('button', { name: 'Close Sumner County' }).click();
  await page.locator('h1:focus').waitFor();
  const tools = page.getByRole('button', { name: 'Tools and data' });
  await tools.click(); await page.keyboard.press('Escape');
  await page.locator('h1:focus').waitFor();
  await tools.click();
  await page.getByRole('button', { name: 'Who grew the most corn in 2012?' }).click();
  await page.locator('h1:focus', { hasText: 'The 2012 corn harvest' }).waitFor();
  assert.equal(await page.locator('[data-kit]').count(), 0);
  await page.getByRole('button', { name: 'Change work' }).click();
  await page.locator('h1:focus', { hasText: 'This is Kansas, right now.' }).waitFor();
});

test('closing a county leaves an immediate town search in control at 320x568', { timeout: 60000 }, async t => {
  const page = await visit(t, { width: 320, height: 568 });
  await page.goto(origin + '/kansas?place=sumner'); await ready(page);
  await page.getByRole('button', { name: 'Close Sumner County' }).waitFor();
  // Start the next action as soon as the card disappears, before the next animation frame.
  const keptFocus = await page.evaluate(field => new Promise(resolve => {
    const observer = new MutationObserver(() => {
      if (document.querySelector('[data-card]')) return;
      observer.disconnect();
      const input = document.querySelector(field);
      input.focus();
      requestAnimationFrame(() => resolve(document.activeElement === input));
    });
    observer.observe(document.querySelector('main'), { subtree: true, childList: true });
    document.querySelector('[data-card] button[aria-label^="Close"]').click();
  }), FIELD);
  assert.equal(keptFocus, true, 'a pending heading focus must not interrupt the search');
  await page.keyboard.type('Garden City');
  await page.getByRole('option', { name: /Finney/ }).first().waitFor();
  await page.keyboard.press('Enter');
  await page.locator('[data-card] h2:focus', { hasText: 'Finney County' }).waitFor();
});

test('the years play one by one, stop when asked, and keep the chosen county', { timeout: 90000 }, async t => {
  const page = await visit(t, { width: 1280, height: 800 }), year = () => page.locator('input[type=range]').getAttribute('aria-valuetext').then(Number);
  await page.goto(origin + '/kansas?topic=people&place=ford'); await ready(page); assert.equal(await year(), 2025);
  await page.getByRole('button', { name: 'Play the years' }).click(); assert.equal(await year(), 1860, 'from the newest year it starts at the first');
  assert.equal(await page.locator('[data-card] p[aria-live]').getAttribute('aria-live'), 'off', 'changing figures are not read aloud');
  await page.waitForFunction(() => Number(document.querySelector('input[type=range]').getAttribute('aria-valuetext')) >= 1870); assert.equal(await page.locator('[data-card] h2').innerText(), 'Ford County');
  await page.getByRole('button', { name: 'Pause the years' }).click(); const stopped = await year(); await page.waitForTimeout(3200); assert.equal(await year(), stopped);
  await page.waitForFunction(at => location.search === `?topic=people&year=${at}&place=ford`, stopped);
  await page.getByRole('button', { name: 'Play the years' }).click(); await page.waitForFunction(at => Number(document.querySelector('input[type=range]').getAttribute('aria-valuetext')) > at, stopped);
  await page.getByRole('button', { name: 'Farms' }).click(); await page.locator('h1', { hasText: 'The 2025 wheat harvest' }).waitFor(); await page.getByRole('button', { name: 'Play the years' }).waitFor();
  await page.goto(origin + '/kansas?topic=people&year=2023'); await ready(page); await page.getByRole('button', { name: 'Play the years' }).click();
  await page.waitForFunction(() => location.search === '?topic=people'); assert.equal(await year(), 2025, 'it stops at the newest year'); await page.getByRole('button', { name: 'Play the years' }).waitFor();
});

test('a drag turns the land and never chooses a county, and a press does the same', { timeout: 90000 }, async t => {
  const page = await visit(t, { width: 1280, height: 800 }), stage = page.locator('[data-held]'), held = () => stage.getAttribute('data-held');
  await page.goto(origin + '/kansas?topic=farms'); await ready(page);
  await page.mouse.move(520, 400); await page.mouse.down(); await page.mouse.move(700, 420, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(300);
  assert.equal(await held(), 'true');
  assert.equal(await page.locator('[data-card]').count(), 0); assert.equal(new URL(page.url()).search, '?topic=farms');
  const opener = page.getByRole('button', { name: 'Turn and come closer' }); await opener.click(); await page.getByRole('button', { name: 'Whole state' }).click(); assert.equal(await held(), 'false');
  for (const name of ['Turn left', 'Turn right']) await page.getByRole('button', { name }).click(); assert.equal(await held(), 'false', 'left and right undo each other');
  await page.mouse.move(1278, 400); await page.mouse.down(); await page.mouse.move(1281, 400); await page.mouse.up(); await page.mouse.move(700, 400, { steps: 4 }); assert.equal(await held(), 'false', 'a press let go outside the land is over');
  await page.getByRole('button', { name: 'Closer', exact: true }).click(); await page.locator('[data-near=true]').waitFor(); await page.getByRole('button', { name: 'Farther' }).click(); await page.locator('[data-near=false]').waitFor(); await opener.click();
  await page.mouse.move(520, 400); await page.mouse.wheel(0, -400); await page.locator('[data-near=true]').waitFor(); await page.waitForTimeout(1500);
  await page.mouse.click(520, 400); await page.locator('[data-card]').waitFor(); assert.equal(await page.locator('[data-near]').getAttribute('data-near'), 'true', 'a chosen county stays close');
});

/** The weather of a made-up hour: three radar pictures of rain and a clear one, of which one doesn't come. */
async function hour(t, missing) {
  const now = Date.now(), times = [44, 32, 20, 8].map(minutes => new Date(now - minutes * 6e4).toISOString()), asked = [], json = body => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }), open = { 'access-control-allow-origin': '*' };
  const GREEN = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgOMHwHwADXAHInah2ygAAAABJRU5ErkJggg==', 'base64');
  const CLEAR = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=', 'base64');
  const page = await visit(t, { width: 390, height: 844 }, { reducedMotion: 'reduce' });
  await page.route('**/api/noaa-radar/frames', route => route.fulfill(json({ productId: 'conus_base_reflectivity_mosaic', interpolation: false, evidenceRole: 'EXTERNAL_CONTEXT_ONLY', retrievedAt: new Date(now).toISOString(), nominalCadenceSeconds: 720, frames: times })));
  await page.route('**/api/aviation/metar', route => route.fulfill(json({ retrievedAt: new Date(now).toISOString(), records: [{ station: 'KICT', name: 'Wichita/Eisenhower Arpt, KS, US', lon: -97.43, lat: 37.65, observedAt: times[3], tempC: 10, windDirDeg: 180, windVariable: false, windKt: 20, clouds: [] }] })));
  await page.route('**/api/live-context?feed=nws-alerts', route => route.fulfill(json({ data: { type: 'FeatureCollection', features: [] }, countyAlerts: [{ id: 'a', event: 'Flood Watch', severity: 'Severe', headline: null, senderName: null, effective: null, onset: null, ends: null, expires: null, counties: ['20173'] }] })));
  await page.route('https://nowcoast.noaa.gov/**', route => { const time = new URL(route.request().url()).searchParams.get('time'), i = times.indexOf(time); asked.push(i); return route.fulfill(i === missing ? { status: 200, headers: open, contentType: 'text/xml', body: '<ServiceException/>' } : { status: 200, headers: open, contentType: 'image/png', body: i === 3 ? CLEAR : GREEN }); });
  await page.goto(origin + '/kansas?topic=weather'); await ready(page); const status = page.locator('h1 + p[role=status]');
  return { page, status, asked };
}

test('the radar of the last hour plays picture by picture, and a missing one is said to be missing', { timeout: 90000 }, async t => {
  const { page, status, asked } = await hour(t, 1);
  await status.filter({ hasText: /No rain or snow on the radar at .* In force: flood watch\./ }).waitFor(); assert.deepEqual(asked, [3], 'only the newest picture comes by itself');
  await page.getByText('The strongest is 23 mph from the south, at Wichita.').waitFor();
  await page.evaluate(() => { window.said = []; new MutationObserver(() => window.said.push(document.querySelector('h1 + p[role=status]').textContent)).observe(document.querySelector('h1 + p[role=status]'), { characterData: true, childList: true, subtree: true }); });
  await page.getByRole('button', { name: 'Play the last hour of radar' }).click(); await page.waitForFunction(() => window.said.at(-1)?.startsWith('No rain or snow'), null, { timeout: 30000 });
  const said = await page.evaluate(() => window.said.map(line => line.split(' In force')[0].replace(/\d+:\d+ [AP]M/, '*')));
  assert.deepEqual(said.filter((line, i) => line !== said[i - 1] && !line.startsWith('Getting')), ['Rain or snow over all of Kansas on the radar at *.', 'The radar picture of * didn’t come.', 'Rain or snow over all of Kansas on the radar at *.', 'No rain or snow on the radar at *.']);
  assert.deepEqual([...asked].sort(), [0, 1, 2, 3], 'each picture is asked for once');
  await page.getByRole('slider', { name: 'Time of the radar picture' }).fill('0'); await status.filter({ hasText: 'Rain or snow over all' }).waitFor();
  await page.getByRole('button', { name: 'Latest' }).click(); await status.filter({ hasText: 'No rain or snow' }).waitFor();
  await page.getByRole('button', { name: 'People', exact: true }).click(); await page.getByRole('slider', { name: 'Year' }).waitFor(); assert.equal(await page.getByRole('slider', { name: 'Time of the radar picture' }).count(), 0);
});

test('a newest radar picture that did not come is named, and Latest goes back to the last one that did', { timeout: 60000 }, async t => {
  const { page, status } = await hour(t, 3), slider = page.getByRole('slider', { name: 'Time of the radar picture' }), latest = page.getByRole('button', { name: 'Latest' });
  await status.filter({ hasText: 'Rain or snow over all' }).waitFor(); assert.equal(await slider.inputValue(), '2'); assert.equal(await latest.isDisabled(), true);
  await slider.fill('3'); await status.filter({ hasText: /^The radar picture of .* didn’t come/ }).waitFor(); assert.equal(await slider.inputValue(), '3');
  await latest.click(); await status.filter({ hasText: 'Rain or snow over all' }).waitFor(); assert.equal(await slider.inputValue(), '2');
});

test('coming closer names towns and rivers, and a chosen county fills its space and gives the state back', { timeout: 90000 }, async t => {
  const page = await visit(t, { width: 1280, height: 800 }, { reducedMotion: 'reduce' }), asked = []; page.on('request', request => { if (/\/ground\/20173-/.test(request.url())) asked.push(request.url()); });
  const named = kind => page.locator(`span[data-nearby=${kind}][data-shown]`), name = text => page.locator('span[data-nearby][data-shown]').getByText(text, { exact: true });
  await page.goto(origin + '/kansas?topic=water&place=sedgwick'); await ready(page); assert.equal(await page.locator('span[data-nearby]').count(), 0, 'no small names over the whole state'); assert.equal(asked.length, 0);
  await page.getByRole('button', { name: 'Come closer to Sedgwick County' }).click(); await name('Derby').waitFor(); await name('Arkansas River').waitFor(); assert.ok(await named('town').count() > 12); assert.equal(await page.locator('[data-card] h2').innerText(), 'Sedgwick County');
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(item => item.name.includes('/ground/20173-'))); assert.equal(asked.length, 1, 'its finer heights come once');
  const boxes = await page.evaluate(() => [...document.querySelectorAll('span[data-nearby][data-shown] b, [data-card], h1')].map(node => { const { left, top, right, bottom } = node.getBoundingClientRect(); return { what: node.textContent.slice(0, 20), left, top, right, bottom }; }));
  boxes.forEach((a, i) => { for (const b of boxes.slice(i + 1)) assert.ok(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1, `${a.what} and ${b.what}`); });
  await page.getByRole('button', { name: 'Show the whole state' }).click(); await page.waitForFunction(() => !document.querySelector('span[data-nearby][data-shown]')); await page.getByRole('button', { name: 'Come closer to Sedgwick County' }).waitFor();
  // Closing the county while it fills the view gives the whole state back too.
  await page.getByRole('button', { name: 'Come closer to Sedgwick County' }).click(); await name('Derby').waitFor(); await page.keyboard.press('Escape'); await page.locator('[data-card]').waitFor({ state: 'detached' });
  await page.waitForFunction(() => !document.querySelector('span[data-nearby][data-shown]')); await page.locator('[data-held=false]').waitFor({ state: 'attached' });
  // Without 3D the names, which were placed on the 3D land, go away with it.
  await page.goto(origin + '/kansas?topic=water&place=sedgwick'); await ready(page); await page.getByRole('button', { name: 'Come closer to Sedgwick County' }).click(); await name('Derby').waitFor();
  await page.evaluate(() => document.querySelectorAll('canvas').forEach(canvas => canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true })))); await page.locator('[data-view=flat]').waitFor(); assert.equal(await name('Derby').isVisible(), false, 'no names from the 3D land over the flat map');
});

test('the cut shows what drillers wrote down, moves with its handle and opens the Drill at the same log', { timeout: 90000 }, async t => {
  const page = await visit(t, { width: 1280, height: 800 }, { reducedMotion: 'reduce' }), asked = []; page.on('request', request => { if (request.url().includes('/data/subsurface/cuts/')) asked.push(request.url()); });
  const at = () => page.evaluate(() => location.pathname + location.search), depths = page.locator('[data-depth]'), tip = page.getByText(/feet, drilled in \d{4}\. /);
  await page.goto(origin + '/kansas?topic=ground'); await ready(page); assert.equal(asked.length, 0, 'the logs are not asked for before somebody looks');
  await page.getByRole('button', { name: 'The cut', exact: true }).click(); await page.getByRole('heading', { level: 1, name: 'What lies under Kansas' }).waitFor(); await page.getByText('One cut from west to east.').waitFor(); assert.equal(await at(), '/kansas?topic=ground&show=cut'); assert.equal(asked.length, 1);
  await page.waitForFunction(() => document.querySelectorAll('[data-depth]').length === 4 && [...document.querySelectorAll('[data-depth]')].every(node => node.style.opacity === '1')); const boxes = await depths.locator('i').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect()).map(({ left, right, top }) => ({ left, right, top }))); boxes.forEach((box, i) => { assert.ok(box.left >= 0); if (i) assert.ok(box.top > boxes[i - 1].top + 10, 'deeper is lower'); });
  const handle = page.getByRole('slider'), before = await handle.getAttribute('aria-valuetext'); await handle.focus(); await page.keyboard.press('ArrowRight'); await page.waitForFunction(was => document.querySelector('input[type=range]').getAttribute('aria-valuetext') !== was, before); await page.waitForFunction(() => location.search.includes('line=')); assert.equal(asked.length, 1, 'every line is in the one file');
  // Just under the west end's ground there is a log.
  let x = boxes[0].right + 60; const y = boxes[0].top + 26; for (let i = 0; i < 12; i++, x += 12) { await page.mouse.move(x, y); if (await tip.count()) break; } const said = Number((await tip.innerText()).match(/^[\d,]+/)[0].replace(',', '')); const kept = await at();
  await page.mouse.click(x, y); await page.waitForURL(/\/field-lab\?.*drill/); const [lon, lat] = new URL(page.url()).searchParams.get('at').split(',').map(Number); assert.ok(lon < -99 && lat > 37 && lat < 40 && said > 0); await page.goBack(); await page.waitForURL(url => url.pathname + url.search === kept); await ready(page);
  // A chosen county brings the line to itself, and its card has the way to the Drill.
  await page.goto(origin + '/kansas?topic=ground&show=cut&place=ford&line=37.66'); await ready(page); await page.locator('[data-card]').getByText('The deepest log on the line here').waitFor(); assert.match(await page.getByRole('link', { name: 'Drill here' }).getAttribute('href'), /drill/);
  // Without 3D the same cut is drawn flat, and the page never grows wider than a small phone.
  const flat = await visit(t, { width: 320, height: 568 }, { reducedMotion: 'reduce' }); await flat.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : get.call(this, kind, ...rest); }; });
  await flat.goto(origin + '/kansas?topic=ground&show=cut'); await flat.locator('[data-view=flat] svg image').waitFor(); for (const button of await flat.getByRole('group', { name: 'Ground: what to show' }).getByRole('button').all()) { const box = await button.boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= 320, await button.innerText()); }
});

test('the tornadoes of a year lie on the land, play year by year, and a county counts its own', { timeout: 90000 }, async t => {
  const page = await visit(t, { width: 1280, height: 800 }, { reducedMotion: 'reduce' }), year = () => page.locator('input[type=range]').getAttribute('aria-valuetext').then(Number);
  await page.goto(origin + '/kansas?topic=weather'); await ready(page); await page.getByRole('button', { name: 'Tornadoes', exact: true }).click();
  await page.getByRole('heading', { level: 1, name: 'The tornadoes of 2025' }).waitFor(); assert.match(page.url(), /show=tornadoes/);
  await page.goto(origin + '/kansas?topic=weather&show=tornadoes&year=2007&place=kiowa'); await ready(page); await page.getByText(/tornadoes were recorded\. The strongest was rated EF5, on May 4\./).waitFor();
  assert.match(await page.locator('[data-card]').innerText(), /Kiowa County\s+\d+\s+tornadoes/); await page.getByText('Violent (F4, F5)').waitFor(); await page.getByText(/A dot has no reported end\. Fewer were reported in early years/).waitFor();
  await page.getByRole('button', { name: 'Play the years' }).click(); await page.waitForFunction(() => Number(document.querySelector('input[type=range]').getAttribute('aria-valuetext')) >= 2009); await page.getByRole('button', { name: 'Pause the years' }).click();
  assert.equal(await page.locator('[data-card] h2').innerText(), 'Kiowa County'); await page.getByRole('heading', { level: 1, name: `The tornadoes of ${await year()}` }).waitFor();
  // Without 3D the same paths are drawn flat.
  const flat = await visit(t, { width: 390, height: 844 }); await flat.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /webgl/.test(type) ? null : get.call(this, type, ...rest); }; });
  await flat.goto(origin + '/kansas?topic=weather&show=tornadoes&year=2007'); await flat.locator('[data-view=flat]').waitFor(); await flat.waitForFunction(() => document.querySelectorAll('#arrive-land ~ path, [clip-path="url(#arrive-land)"] path').length > 100);
  assert.ok(await flat.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing scrolls sideways');
});

test('History stops at a story in its own year, names its county and links to the whole story', { timeout: 60000 }, async t => {
  const page = await visit(t, { width: 1280, height: 800 }, { reducedMotion: 'reduce' });
  await page.goto(origin + '/kansas?topic=history&year=1863'); await ready(page); await page.getByText('August 21, 1863: The Lawrence raid. Lawrence · Douglas County.').waitFor();
  assert.equal(await page.getByRole('link', { name: 'Read this story' }).getAttribute('href'), '/kansas-through-time#story-lawrence'); await page.locator('span[data-tag]').getByText('Douglas').waitFor();
  assert.equal(await page.locator('label i[style*=left]').count(), 12, 'a mark for each story on the line of years');
  await page.goto(origin + '/kansas?topic=history&year=1868'); await ready(page); await page.getByText(/counties, as the law drew them on December 31\./).waitFor(); assert.equal(await page.getByRole('link', { name: 'Read this story' }).count(), 0);
  await page.goto(origin + '/kansas-through-time#story-lawrence'); await page.locator('#story-lawrence').waitFor({ state: 'attached' });
});

test('History counts the towns of today that had a post office under their name, and more of them later', { timeout: 60000 }, async t => {
  const page = await visit(t, { width: 1280, height: 800 }, { reducedMotion: 'reduce' }), count = async year => { await page.goto(origin + '/kansas?topic=history&year=' + year); await ready(page); const words = await page.getByText(/of today’s towns had a post office under their name\./).innerText(); return Number(words.match(/(\d+) of today/)[1]); };
  const early = await count(1861), later = await count(1868); assert.ok(early > 40 && early < later, `${early} then ${later}`);
  await page.getByText('Town with a post office under its name').waitFor(); await page.getByRole('link', { name: 'Blevins and Helbock, US Post Offices' }).waitFor(); await page.getByText(/47 towns with no such office on the list are never shown\./).waitFor();
});

test('on a phone the land stands in the middle of the room between the words and the controls', { timeout: 60000 }, async t => {
  const page = await visit(t, { width: 390, height: 844 }, { reducedMotion: 'reduce' });
  for (const address of ['?topic=history', '?topic=people', '?topic=weather&show=tornadoes']) {
    await page.goto(origin + '/kansas' + address); await ready(page); await page.waitForTimeout(400);
    const { above, below } = await page.evaluate(() => { const box = selector => document.querySelector(selector).getBoundingClientRect(), land = box('[data-view] > div > [class*=frame]'), words = box('[class*=words]'), controls = box('[data-controls]'); return { above: land.top - words.bottom, below: controls.top + 30 - land.bottom }; });
    assert.ok(Math.abs(above - below) <= 4, `${address}: ${above} above, ${below} below`); assert.ok(above > -2, `${address}: the land stays clear of the words`);
  }
});

test('Show me around walks five real views, goes back, and ends at a touch of the land', { timeout: 90000 }, async t => {
  const page = await visit(t, { width: 1280, height: 800 }, { reducedMotion: 'reduce' }), tour = page.getByRole('group', { name: /^A short tour/ }), next = () => page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.goto(origin + '/kansas'); await ready(page); await page.getByRole('button', { name: 'Show me around' }).click();
  await page.getByRole('heading', { level: 1, name: /^Water in the wells/ }).waitFor(); assert.equal(await tour.getAttribute('aria-label'), 'A short tour, stop 1 of 5'); assert.ok(await page.getByRole('button', { name: 'Back', exact: true }).isDisabled());
  await page.getByRole('status').filter({ hasText: 'Press Play to watch.' }).waitFor(); await page.getByRole('button', { name: 'Play the years' }).waitFor();
  await next(); await page.getByRole('heading', { level: 1, name: 'The tornadoes of 2007' }).waitFor(); assert.match(page.url(), /show=tornadoes&year=2007/);
  await next(); await page.locator('[data-card] h2').getByText('Sedgwick County').waitFor(); await page.getByRole('button', { name: 'Show the whole state' }).waitFor();
  await page.getByRole('button', { name: 'Back', exact: true }).click(); await page.getByRole('heading', { level: 1, name: 'The tornadoes of 2007' }).waitFor(); assert.equal(await page.locator('[data-card]').count(), 0); await next();
  await next(); await page.getByRole('heading', { level: 1, name: 'What lies under Kansas' }).waitFor(); assert.equal(await page.locator('[data-card]').count(), 0, 'the county is let go');
  await next(); await page.getByRole('heading', { level: 1, name: 'Kansas weather, right now' }).waitFor(); await page.getByRole('button', { name: 'Done' }).waitFor();
  // A touch of the land ends the tour and leaves the visitor where they are.
  await page.mouse.move(640, 430); await page.mouse.down(); await page.mouse.up(); await tour.waitFor({ state: 'detached' }); await page.getByRole('heading', { level: 1, name: 'Kansas weather, right now' }).waitFor();
  // The browser's Back, or another topic, ends the tour too: its words never stand over a view it didn't choose.
  await page.goto(origin + '/kansas'); await ready(page); await page.getByRole('button', { name: 'Show me around' }).click(); await next(); await page.getByRole('heading', { level: 1, name: 'The tornadoes of 2007' }).waitFor();
  await page.goBack(); await page.getByRole('heading', { level: 1, name: /^Water in the wells/ }).waitFor(); await tour.waitFor({ state: 'detached' });
  // On a small phone the sentence and the three buttons fit, and nothing scrolls sideways.
  const small = await visit(t, { width: 320, height: 568 }, { reducedMotion: 'reduce' }); await small.goto(origin + '/kansas'); await ready(small); await small.getByRole('button', { name: 'Show me around' }).click();
  await small.getByRole('status').filter({ hasText: 'Press Play to watch.' }).waitFor(); assert.ok(await small.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const row = await small.getByRole('group', { name: /^A short tour/ }).boundingBox(); assert.ok(row.height < 60, 'the buttons stay on one row'); await small.getByRole('button', { name: 'Close the tour' }).click(); await small.getByRole('heading', { level: 1, name: /^Water in the wells/ }).waitFor();
});

test('a county page names a weather warning beside the menu, above the county name, and nothing when there is none', { timeout: 120000 }, async t => {
  const page = await visit(t, { width: 1280, height: 800 }), now = Date.now(), at = hours => new Date(now + hours * 36e5).toISOString();
  const alert = (event, severity, counties = ['20191'], ends = at(9)) => ({ id: event, event, severity, headline: null, senderName: null, effective: null, onset: at(-1), ends, expires: null, counties });
  let answer = [alert('Flood Watch', 'Moderate'), alert('Severe Thunderstorm Warning', 'Severe'), alert('Tornado Warning', 'Extreme', ['20173']), alert('High Wind Warning', 'Extreme', ['20191'], at(-0.1))];
  await page.route('**/api/live-context?feed=nws-alerts', route => answer ? route.fulfill({ json: { retrievedAt: at(0), data: { type: 'FeatureCollection', features: [] }, countyAlerts: answer } }) : route.fulfill({ status: 503, body: '' }));
  const warning = page.locator('#county-warning a'), line = page.locator('#county-arrival [role=status]');
  for (const [width, height] of [[1280, 800], [390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height }); await page.goto(origin + '/counties/sumner'); await warning.waitFor();
    assert.match(await warning.innerText(), /^Severe Thunderstorm Warning\n\+1 more, until \d/, 'the worst one in force here, and how many more');
    const { button, menu, name, sideways } = await page.evaluate(() => { const box = at => { const { left, right, top, bottom } = document.querySelector(at).getBoundingClientRect(); return { left, right, top, bottom }; };
      return { button: box('#county-warning a'), menu: box('[data-site-menu]'), name: box('#county-name'), sideways: document.documentElement.scrollWidth > innerWidth }; });
    assert.ok(button.bottom - button.top >= 44 && button.left >= menu.right && button.right <= width && button.bottom <= name.top, `${width}: clear of the menu and the name`); assert.equal(sideways, false);
  }
  await page.locator('[data-site-menu]').focus(); await page.keyboard.press('Tab'); assert.equal(await warning.evaluate(node => node === document.activeElement), true, 'the next stop after the menu');
  await page.keyboard.press('Enter'); await page.locator('details[data-today=read][open]').waitFor(); await page.getByText('Flood Watch').first().waitFor();
  answer = [alert('Tornado Warning', 'Extreme', ['20173'])]; await page.goto(origin + '/about'); await page.goto(origin + '/counties/sumner'); await line.filter({ hasText: 'No weather alert names this county.' }).waitFor({ state: 'attached' }); assert.equal(await warning.count(), 0);
  answer = null; await page.goto(origin + '/about'); await page.goto(origin + '/counties/sumner'); await line.filter({ hasText: 'Weather alerts aren’t available right now.' }).waitFor({ state: 'attached' }); assert.equal(await warning.count(), 0);
});
