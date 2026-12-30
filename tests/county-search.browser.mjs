// Real, hydrated application acceptance. Run explicitly against a built loopback
// candidate; this file is deliberately outside the ordinary *.test.mjs suite.
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterceptionErrorTracker } from './browser-interception.mjs';
import { isolateBrowserNetwork } from './browser-network.mjs';

const origin = new URL(process.env.KFM_NODE_TEST_ORIGIN ?? 'http://127.0.0.1:5182');
assert.equal(origin.protocol, 'http:');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname), 'fixtures must never target a hosted service');
assert.equal(origin.pathname, '/');
assert.equal(origin.search, '');
assert.equal(origin.username + origin.password, '');
const chrome = process.env.KFM_TEST_CHROME ?? 'google-chrome';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const countyPath = '/api/live-context?feed=census-counties';
const syntheticFeature = (name, geoid, west) => ({
  type: 'Feature', id: geoid,
  properties: { name, geoid, featureId: `us-census-county-${geoid}`, vintage: '2020', population: 6376 },
  geometry: { type: 'Polygon', coordinates: [[[west, 38.5], [west + .2, 38.5], [west + .2, 38.7], [west, 38.7], [west, 38.5]]] },
});
const features = [syntheticFeature('Ellsworth', '20053', -98.5), syntheticFeature('Saline', '20169', -97.8)];
const payload = (state, rows) => ({
  feed: 'census-counties', state, retrievedAt: new Date().toISOString(), upstreamUpdatedAt: null,
  featureCount: rows.length, data: { type: 'FeatureCollection', features: rows },
  source: 'SYNTHETIC BROWSER FIXTURE ONLY', limitation: 'Invented test geometry; no evidence admission.',
  truncated: state === 'partial',
});

async function browser(t) {
  const profile = await mkdtemp(join(tmpdir(), 'kfm-county-browser-'));
  const child = spawn(chrome, [
    '--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  let stderr = '', sequence = 0, buffer = '', closed = false;
  const pending = new Map(), listeners = new Set(), checks = [];
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-12000); });
  const failPending = error => { closed = true; for (const entry of pending.values()) entry.reject(error); pending.clear(); };
  child.on('error', failPending);
  child.on('exit', code => failPending(new Error(`Chrome exited ${code}: ${stderr}`)));
  child.stdio[4].on('data', chunk => {
    buffer += chunk.toString();
    let index;
    while ((index = buffer.indexOf('\0')) >= 0) {
      const message = JSON.parse(buffer.slice(0, index)); buffer = buffer.slice(index + 1);
      if (message.id) {
        const item = pending.get(message.id); if (!item) continue;
        pending.delete(message.id);
        if (message.error) item.reject(new Error(JSON.stringify(message.error)));
        else item.resolve(message.result);
      } else for (const listener of listeners) listener(message);
    }
  });
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    if (closed) { reject(new Error(`Chrome unavailable: ${stderr}`)); return; }
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}; ${stderr}`)); }, 20000);
    pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
    child.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
  });
  t.after(async () => {
    try { for (const check of checks) await check(); } finally {
      try { await call('Browser.close'); } catch { child.kill(); }
      if (child.exitCode === null) await Promise.race([new Promise(resolve => child.once('exit', resolve)), pause(2000)]);
      if (child.exitCode === null) child.kill('SIGKILL');
      await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    }
  });
  t.diagnostic(JSON.stringify(await call('Browser.getVersion')));
  return { call, listeners, checks };
}

async function pageSession(browser, width, height) {
  const { targetId } = await browser.call('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.call('Target.attachToTarget', { targetId, flatten: true });
  let navigation = 0;
  const call = (method, params) => {
    if (method === 'Page.navigate' || method === 'Page.reload') navigation++;
    return browser.call(method, params, sessionId);
  };
  const interceptions = createInterceptionErrorTracker(), held = [];
  const { errors } = interceptions;
  browser.checks.push(() => interceptions.assertHealthy());
  let mode = 'held', fixture = payload('ready', features), httpStatus = 200;
  const fulfill = (requestId, body, responseCode = 200) => call('Fetch.fulfillRequest', {
    requestId, responseCode,
    responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Cache-Control', value: 'no-store' }],
    body: Buffer.from(JSON.stringify(body)).toString('base64'),
  });
  const listener = message => {
    if (message.sessionId !== sessionId) return;
    if (message.method === 'Network.loadingFailed') interceptions.loadingFailed(message.params);
    if (message.method === 'Network.requestWillBeSent') interceptions.requestWillBeSent(message.params);
    if (message.method === 'Page.frameNavigated') interceptions.frameNavigated(message.params);
    if (message.method === 'Page.frameNavigated' && !message.params.frame.parentId) navigation++;
    if (message.method !== 'Fetch.requestPaused') return;
    const requestNavigation = navigation;
    void (async () => {
      const { requestId, request } = message.params;
      const url = new URL(request.url);
      if (url.origin === origin.origin && url.pathname + url.search === countyPath) {
        if (mode === 'held') held.push(requestId);
        else await fulfill(requestId, fixture, httpStatus);
      } else if (url.origin === origin.origin && url.pathname.startsWith('/api/') && url.pathname !== '/api/build') {
        // No provider, AI, account, storage or release operation is called.
        await fulfill(requestId, { error: 'Synthetic browser isolation: source unavailable.' }, 503);
      } else await call('Fetch.continueRequest', { requestId });
    })().catch(error => {
      interceptions.failed(error, {
        requestNavigation, navigation, networkId: message.params.networkId,
        url: message.params.request.url,
      });
    });
  };
  browser.listeners.add(listener);
  await call('Page.enable');
  await call('Runtime.enable');
  await call('Network.enable');
  await call('Network.setCacheDisabled', { cacheDisabled: true });
  await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await isolateBrowserNetwork(call, origin);
  const evaluate = async expression => {
    await interceptions.assertHealthy();
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    await interceptions.assertHealthy();
    return result.result.value;
  };
  const wait = async (expression, label, timeout = 30000) => {
    const deadline = Date.now() + timeout; let last;
    while (Date.now() < deadline) {
      await interceptions.assertHealthy();
      last = await evaluate(`Boolean(${expression})`);
      if (last) return last;
      await pause(50);
    }
    throw new Error(`${label}: ${JSON.stringify(last)}; ${await evaluate(`JSON.stringify({query:document.querySelector('#qwen-map-panel textarea')?.value,status:document.querySelector('#global-search-results')?.innerText,active:document.activeElement?.outerHTML.slice(0,500),drawer:document.querySelector('.evidence-drawer')?.dataset.open,title:document.querySelector('.evidence-drawer h2')?.textContent})`)}`);
  };
  const key = async (key, code, windowsVirtualKeyCode, modifiers = 0) => {
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode, modifiers });
    if (key === 'Enter') await call('Input.dispatchKeyEvent', { type: 'char', key, code, windowsVirtualKeyCode, text: '\r', unmodifiedText: '\r' });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode, modifiers });
  };
  const fill = async value => {
    await evaluate('document.querySelector("#qwen-map-panel textarea").focus()');
    await key('a', 'KeyA', 65, 2);
    await key('Backspace', 'Backspace', 8);
    if (value) await call('Input.insertText', { text: value });
    await wait(`document.querySelector('#qwen-map-panel textarea').value === ${JSON.stringify(value)}`, 'input updated');
  };
  const snapshot = () => evaluate(`(() => {
    const input = document.querySelector('#qwen-map-panel textarea');
    const popup = document.querySelector('#global-search-results');
    return { query: input?.value, busy: input?.getAttribute('aria-busy'), popup: Boolean(popup),
      status: popup?.querySelector('[role=status]')?.textContent ?? '',
      rows: [...(popup?.querySelectorAll('button') ?? [])].map(row => ({ title: row.querySelector('strong')?.textContent, text: row.textContent })) };
  })()`);
  const displayTime = () => evaluate(`(() => {
    const read = label => document.querySelector('select[aria-label="' + label + '"]')?.value ?? null;
    return {year:read('Sweep year or earlier era'),month:read('Sweep month'),day:read('Sweep day')};
  })()`);
  const clickButton = async (scope, label, timeout = 30000) => {
    const deadline = Date.now() + timeout;
    let previous, point;
    while (Date.now() < deadline) {
      point = await evaluate(`(() => {
        const button = [...document.querySelectorAll(${JSON.stringify(scope)} + ' button')].find(item => item.textContent.trim() === ${JSON.stringify(label)});
        if (!button) return {ready:false,reason:'missing'};
        button.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
        const rect = button.getBoundingClientRect(), style = getComputedStyle(button);
        const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
        const hit = document.elementFromPoint(x, y);
        const moving = [];
        for (let node = button; node; node = node.parentElement) {
          if (node.getAnimations().some(animation => animation.playState === 'running' || animation.pending)) moving.push(node.className);
        }
        return {x,y,width:rect.width,height:rect.height,
          moving,ready:moving.length === 0 && !button.disabled && !button.closest('[inert]') && style.visibility === 'visible' && Number(style.opacity) > 0 &&
            rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight && button.contains(hit),
          hit:hit?.outerHTML.slice(0,300)};
      })()`);
      // Layout/entry transitions can leave the first scrolled rectangle outside
      // the viewport. Wait for ancestor motion and require two consecutive
      // visible, unobstructed positions; never focus/click through private hooks.
      if (point.ready && previous?.ready && ['x','y','width','height'].every(key => Math.abs(point[key] - previous[key]) < .5)) {
        const {x,y} = point;
        await call('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',clickCount:1,x,y});
        await call('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',clickCount:1,x,y});
        return;
      }
      previous = point;
      await pause(50);
    }
    throw new Error(`Visible stable hit target required for ${label}: ${JSON.stringify(point)}`);
  };
  const open = async (nextMode = 'held', nextFixture = payload('ready', features), status = 200) => {
    mode = nextMode; fixture = nextFixture; httpStatus = status; held.length = 0;
    await call('Page.navigate', { url: new URL('/?', origin).href });
    // The optional composer is deliberately absent until Find or Chat opens.
    await wait(`document.querySelector('.atlas-scope-control') && document.querySelector('.map-chrome-dock')`, 'application shell mounted');
    const deadline = Date.now() + 30000;
    while (!held.length && Date.now() < deadline) { await interceptions.assertHealthy(); await pause(50); }
    assert.ok(held.length, 'hydrated application started its county request');
    // New disposable profiles see the normal first-visit guide. Close it with
    // native mouse input before typing, so its autofocus cannot steal keys.
    // The lazy visual welcome replaces its text fallback (moving the close
    // control); measure only once that swap has happened.
    const settle = Date.now() + 15000;
    while (Date.now() < settle && await evaluate(`Boolean(document.querySelector('.explorer-guide') && !document.querySelector('.explorer-guide.living-welcome'))`)) await pause(100);
    const close = await evaluate(`(() => {const b=document.querySelector('.explorer-guide [aria-label="Close quick start"]'); if(!b)return null;const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    if (close) {
      await call('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',clickCount:1,...close});
      await call('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',clickCount:1,...close});
      await wait(`!document.querySelector('.explorer-guide')`, 'first-visit guide closed');
    }
    const find = await evaluate(`(() => {const r=document.querySelector('.atlas-scope-control').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await call('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',clickCount:1,...find});
    await call('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',clickCount:1,...find});
    await wait(`!document.querySelector('#qwen-map-panel').hidden && document.querySelector('#qwen-map-panel textarea') && document.activeElement === document.querySelector('#qwen-map-panel textarea')`, 'unified Find composer loaded and focused');
    // A real key must reach React before acceptance begins; no private hooks.
    await fill('hydration probe');
    await wait(`document.querySelector('#global-search-results [role=status]')`, 'search hydration');
    await fill('');
  };
  // Ask the start page's one question with real keys, while the county feed is still held.
  const start = async question => {
    mode = 'held'; held.length = 0;
    // Arrive by a link: asking for the same address twice is a reload, which keeps the start page closed.
    await call('Page.navigate', { url: 'about:blank' });
    await call('Page.navigate', { url: new URL('/?welcome=1', origin).href });
    await wait(`document.querySelector('.welcome-question input')`, 'start page question');
    const deadline = Date.now() + 30000;
    while (!held.length && Date.now() < deadline) { await interceptions.assertHealthy(); await pause(50); }
    await evaluate(`document.querySelector('.welcome-question input').focus()`);
    await call('Input.insertText', { text: question });
    await wait(`document.querySelector('.welcome-question input').value === ${JSON.stringify(question)}`, 'question typed');
    await key('Enter', 'Enter', 13);
    await wait(`!document.querySelector('.explorer-guide')`, 'start page closed');
  };
  const release = async (body, status = 200) => {
    assert.ok(held.length, 'county request was intercepted, not merely an idle UI');
    mode = 'respond'; fixture = body; httpStatus = status;
    for (const requestId of held.splice(0)) await fulfill(requestId, body, status);
  };
  return { call, evaluate, wait, key, fill, snapshot, displayTime, clickButton, open, start, release, held, errors,
    close: async () => { browser.listeners.delete(listener); await browser.call('Target.closeTarget', { targetId }); },
  };
}

for (const [width, height] of [[1366, 768], [390, 844], [375, 667]]) {
  test(`hydrated county search at ${width}x${height}`, { timeout: 240000 }, async t => {
    const b = await browser(t), p = await pageSession(b, width, height);
    t.after(async () => { try { await p.close(); } catch { /* Browser cleanup may already have closed its targets. */ } });
    const onlyTown = async message => {
      await p.wait(`document.querySelectorAll('#global-search-results button').length > 0`, message);
      assert.deepEqual((await p.snapshot()).rows, [{ title: 'Ellsworth', text: 'placeEllsworthEllsworth County · city' }], message);
    };
    await t.test('a county asked for on the start page opens by itself', async () => {
      await p.start('Saline County'); await p.release(payload('ready', features));
      await p.wait(`document.querySelector('.evidence-drawer h2')?.textContent.includes('Saline')`, 'the only match opened its record');
      assert.deepEqual(p.errors, []);
    });
    await t.test('closing the chat panel first stops the start page county from opening', async () => {
      await p.start('Saline County');
      await p.wait(`document.querySelector('[aria-label="Close AI chat"]')`, 'chat panel open while counties load');
      await p.evaluate(`document.querySelector('[aria-label="Close AI chat"]').click()`);
      await p.release(payload('ready', features));
      await new Promise(resolve => setTimeout(resolve, 6000));
      assert.equal(await p.evaluate(`Boolean(document.querySelector('.evidence-drawer h2')?.textContent.includes('Saline'))`), false, 'the late list does not reopen a dismissed search');
      assert.deepEqual(p.errors, []);
    });
    await t.test('coordinate clicks refuse an obscured control instead of bypassing it', async () => {
      await p.open();
      const scope = '#qwen-map-panel form > div:last-child';
      await p.fill('water');
      await p.wait(`document.querySelectorAll('#global-search-results button').length > 1`, 'current matches enable the Find control');
      // Prove the same target accepts native input before covering it. An empty
      // query disables Find and would make the obstruction assertion vacuous.
      await p.clickButton(scope, 'Find');
      await p.wait(`document.activeElement === document.querySelector('#global-search-results button')`, 'unobstructed Find receives native input');
      const obstruction = await p.evaluate(`(() => {
        const button = [...document.querySelectorAll(${JSON.stringify(scope)} + ' button')].find(item => item.textContent.trim() === 'Find');
        window.__countyClickAttempts = 0;
        const cover = document.createElement('div');
        cover.id = 'county-click-obstruction';
        cover.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#0001';
        cover.addEventListener('pointerdown', () => window.__countyClickAttempts++);
        document.body.append(cover);
        const rect = button.getBoundingClientRect();
        return {enabled:!button.disabled,hit:document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.id};
      })()`);
      try {
        assert.deepEqual(obstruction, {enabled:true,hit:'county-click-obstruction'}, 'the enabled target is covered at its click point');
        await assert.rejects(p.clickButton(scope, 'Find', 400), /Visible stable hit target required for Find/);
        assert.equal(await p.evaluate('window.__countyClickAttempts'), 0, 'no input is dispatched through an obstruction');
      } finally {
        await p.evaluate(`document.querySelector('#county-click-obstruction')?.remove()`);
      }
    });
    await t.test('Find and arrow keys navigate current results without changing the draft or map', async () => {
      await p.open();
      await p.fill('water');
      await p.wait(`document.querySelectorAll('#global-search-results button').length > 1`, 'multiple current source matches while counties load');
      await p.wait(`[...document.querySelectorAll('#global-search-results button strong')].some(row => row.textContent === 'River Pulse')`, 'word-prefix relevance keeps river context in the bounded water matches');
      const current = index => `document.activeElement === document.querySelectorAll('#global-search-results button')[${index}]`;
      const beforeTime = await p.displayTime();
      await p.key('Enter', 'Enter', 13);
      await p.wait(current(0), 'Find submit enters current matches');
      await p.key('ArrowDown', 'ArrowDown', 40);
      await p.wait(current(1), 'ArrowDown advances to the second match');
      await p.key('End', 'End', 35);
      await p.wait(`document.activeElement === [...document.querySelectorAll('#global-search-results button')].at(-1)`, 'End reaches the last match');
      const visible = await p.evaluate(`(() => {const r=document.activeElement.getBoundingClientRect(), b=document.activeElement.closest('[aria-label="Place and layer discovery"]').getBoundingClientRect();return r.top>=b.top-1 && r.bottom<=b.bottom+1;})()`);
      assert.equal(visible, true, 'native focus reveals the last match in its scroll region');
      await p.key('Home', 'Home', 36);
      await p.wait(current(0), 'Home returns to the first match');
      await p.key('ArrowUp', 'ArrowUp', 38);
      await p.wait(`document.activeElement === document.querySelector('#qwen-map-panel textarea')`, 'ArrowUp returns to the draft');
      assert.equal((await p.snapshot()).query, 'water');
      await p.clickButton('#qwen-map-panel form > div:last-child', 'Find');
      await p.wait(current(0), 'Find button also enters matches');
      assert.deepEqual(await p.displayTime(), beforeTime, 'focus navigation leaves the displayed date unchanged');
      assert.equal(await p.evaluate(`document.querySelector('.evidence-drawer')?.dataset.open === 'true'`), false, 'navigation does not choose a source');
    });
    await t.test('slow feed, rapid edits and current-query arrival retain usable non-county results', async () => {
      await p.open();
      await p.wait(`document.querySelector('#qwen-map-panel textarea')?.getAttribute('aria-busy') === 'false'`, 'blank search quiet');
      await p.fill('water');
      await p.wait(`document.querySelector('#global-search-results [role=status]')?.textContent === 'Loading county matches…'`, 'real pending county feed');
      assert.ok(p.held.length);
      assert.deepEqual(await p.evaluate(`(() => {const s=document.querySelector('#global-search-results [role=status]');return [s.getAttribute('aria-live'),s.getAttribute('aria-atomic')];})()`), ['polite', 'true']);
      assert.ok((await p.snapshot()).rows.length > 0, 'layer/source matches remain usable while county request is held');
      for (const query of ['Ellsworth', 'Saline', 'Ellsworth', 'Saline']) await p.fill(query);
      await p.release(payload('ready', features));
      await p.wait(`document.querySelector('#global-search-results button strong')?.textContent === 'Saline County'`, 'arrival applies to latest query');
      assert.deepEqual((await p.snapshot()).rows.map(row => row.title), ['Saline County']);
      await p.fill('Ellsworth');
      await p.wait(`document.querySelector('#global-search-results button strong')?.textContent === 'Ellsworth County'`, 'first settled query');
      // Observe actual DOM commits during debounce, not an extracted helper.
      await p.evaluate(`window.__countySearchFrames = []; window.__countySearchObserver = new MutationObserver(() => {
        window.__countySearchFrames.push({query: document.querySelector('#qwen-map-panel textarea').value,
          titles: [...document.querySelectorAll('#global-search-results button strong')].map(row => row.textContent)});
      }); window.__countySearchObserver.observe(document.querySelector('#qwen-map-panel'), {subtree:true, childList:true, attributes:true, characterData:true});`);
      await p.fill('Saline');
      await p.wait(`document.querySelector('#global-search-results button strong')?.textContent === 'Saline County'`, 'changed settled query');
      const frames = await p.evaluate('window.__countySearchObserver.disconnect(); window.__countySearchFrames');
      assert.ok(frames.some(frame => frame.query === 'Saline' && frame.titles.length === 0), 'debounce hides obsolete rows');
      assert.ok(frames.every(frame => frame.query !== 'Saline' || !frame.titles.includes('Ellsworth County')), 'no stale county presented as current');
      t.diagnostic(JSON.stringify({ width, scenario: 'rapid-query', frames }));
    });
    await t.test('completed miss, clear, whitespace, escaping and keyboard county investigation', async () => {
      await p.open();
      await p.release(payload('ready', features));
      await p.wait(`document.querySelector('#qwen-map-panel textarea')?.getAttribute('aria-busy') === 'false'`, 'ready inventory before completed-search cases');
      await p.fill('zzzzzz no county');
      await p.wait(`document.querySelector('#global-search-results [role=status]')?.textContent.startsWith('No matches for')`, 'settled completed miss');
      await p.fill('<img src=x onerror=alert(1)>');
      await p.wait(`document.querySelector('#global-search-results [role=status]')?.textContent.includes('<img src=x')`, 'escaped query text');
      assert.equal(await p.evaluate(`Boolean(document.querySelector('#global-search-results img'))`), false);
      for (const blank of ['', '   ']) { await p.fill(blank); assert.equal((await p.snapshot()).popup, false); }
      await p.fill('Ellsworth');
      await p.wait(`document.querySelector('#global-search-results button strong')?.textContent === 'Ellsworth County'`, 'county available');
      assert.match((await p.snapshot()).rows[0].text, /2020.*source context, not KFM evidence/);
      const layout = await p.evaluate(`(() => {const row=document.querySelector('#global-search-results button'), box=row.getBoundingClientRect(), body=row.closest('[aria-label="Place and layer discovery"]'), bounds=body.getBoundingClientRect(), composer=document.querySelector('#qwen-map-panel textarea').getBoundingClientRect();return {left:box.left,right:box.right,top:box.top,bottom:box.bottom,width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth+1,body:{top:bounds.top,bottom:bounds.bottom,clientHeight:body.clientHeight,scrollHeight:body.scrollHeight,scrollTop:body.scrollTop},composer:{top:composer.top,bottom:composer.bottom}};})()`);
      assert.ok(layout.left >= 0 && layout.right <= width + 1 && layout.top >= 0 && layout.bottom <= height, JSON.stringify(layout));
      assert.ok(layout.top >= layout.body.top && layout.bottom <= layout.body.bottom + 1, 'first result is visible inside its actual scroll region: '+JSON.stringify(layout));
      assert.ok(layout.composer.top >= 0 && layout.composer.bottom <= height, 'composer stays in the viewport: '+JSON.stringify(layout));
      assert.equal(layout.overflow, false, 'no horizontal overflow');
      const beforeTime = await p.displayTime();
      for (const part of ['year','month','day']) assert.match(beforeTime[part] ?? '', /^\d+$/, `actual display ${part} is observed before selection`);
      await p.key('ArrowDown', 'ArrowDown', 40);
      await p.wait(`document.activeElement?.closest('#global-search-results') && document.activeElement.textContent.includes('Ellsworth County')`, 'ArrowDown reaches explicit result');
      await p.key('Enter', 'Enter', 13);
      await p.wait(`document.querySelector('.evidence-drawer[data-open="true"] h2')?.textContent.includes('Ellsworth')`, 'county opens Evidence Drawer');
      const investigation = await p.evaluate(`(() => {const d=document.querySelector('.evidence-drawer');return {text:d.innerText,state:d.dataset.state,modal:d.getAttribute('aria-modal'),search:document.querySelector('#qwen-map-panel textarea').value};})()`);
      assert.match(investigation.text, /Census/i);
      assert.match(investigation.text, /context/i);
      assert.notEqual(investigation.state, 'ANSWER');
      assert.deepEqual(await p.displayTime(), beforeTime, 'county investigation preserves the full displayed date');
      assert.equal(investigation.search, '');
      if (width < 600) assert.equal(investigation.modal, 'true');
      await p.key('Escape', 'Escape', 27);
      await p.wait(`document.querySelector('.evidence-drawer')?.dataset.open === 'false' && document.activeElement === document.querySelector('#qwen-map-panel textarea')`, 'Escape returns search focus');
      if (width < 600) {
        await p.key('Escape', 'Escape', 27);
        await p.wait(`document.querySelector('#qwen-map-panel')?.hidden === true && document.activeElement?.matches('.atlas-scope-control')`, 'a separate Escape closes Chat and returns to Find & ask');
      }
      t.diagnostic(JSON.stringify({ width, scenario: 'investigation', layout, state: investigation.state, time: beforeTime }));
    });
    await t.test('county Create report preserves source context in preview and actual JSON/HTML downloads', async () => {
      await p.open(); await p.release(payload('ready', features));
      await p.fill('Ellsworth');
      await p.wait(`document.querySelector('#global-search-results button strong')?.textContent === 'Ellsworth County'`, 'county report result available');
      await p.key('ArrowDown', 'ArrowDown', 40); await p.key('Enter', 'Enter', 13);
      await p.wait(`document.querySelector('.evidence-drawer[data-open="true"] h2')?.textContent.includes('Ellsworth')`, 'county report drawer');
      const drawerTitle = await p.evaluate(`document.querySelector('.evidence-drawer[data-open="true"] h2').textContent.trim()`);
      assert.equal(drawerTitle, features[0].properties.name, 'drawer retains the provider name; the search label adds County');
      const beforeTime = await p.displayTime();
      assert.match(beforeTime.year ?? '', /^\d+$/, 'actual displayed map year is observed before report handoff');
      await p.clickButton('.evidence-drawer', 'Create report');
      await p.wait(`document.querySelector('.report-preview [aria-label="Selected provider source context"] h4')?.textContent === ${JSON.stringify(drawerTitle)}`, 'provider context report preview retains drawer title');
      const preview = await p.evaluate(`document.querySelector('.report-preview').innerText`);
      assert.match(preview, /EXTERNAL_CONTEXT_ONLY/); assert.match(preview, /No KFM EvidenceBundle attached/);
      assert.match(preview, /2020 Census/); assert.match(preview, /20053/); assert.match(preview, /6,376/);
      assert.match(preview, /No released KFM records included/);
      assert.match(preview, /0 KFM RECORDS/);
      assert.match(preview, /One selected provider record is included as external source context/);
      assert.doesNotMatch(preview, /widen the map/);
      assert.deepEqual(await p.displayTime(), beforeTime, 'report handoff never changes the active map date');
      assert.equal(await p.evaluate(`document.documentElement.scrollWidth > innerWidth + 1`), false, 'provider preview fits the viewport');
      if (process.env.RUNNER_TEMP) {
        const directory = join(process.env.RUNNER_TEMP, 'workspace-screenshots');
        const { data } = await p.call('Page.captureScreenshot', { format: 'jpeg', quality: 80, captureBeyondViewport: false });
        await mkdir(directory, { recursive: true });
        await writeFile(join(directory, `provider-report-${width}x${height}.jpg`), Buffer.from(data, 'base64'));
      }
      // Instrument the standard Blob API, not application state or private hooks:
      // the ordinary download controls must generate these exact artifacts.
      await p.evaluate(`(() => {
        window.__providerReportDownloads = [];
        const original = URL.createObjectURL.bind(URL);
        URL.createObjectURL = blob => { void blob.text().then(text => window.__providerReportDownloads.push({type:blob.type,text})); return original(blob); };
      })()`);
      await p.clickButton('.report-preview', 'Report data (JSON)');
      await p.wait(`window.__providerReportDownloads.some(item => item.type === 'application/json')`, 'JSON report generated');
      await p.clickButton('.report-preview', 'Download report .html');
      await p.wait(`window.__providerReportDownloads.some(item => item.type === 'text/html')`, 'HTML report generated');
      const downloads = await p.evaluate('window.__providerReportDownloads');
      const json = JSON.parse(downloads.find(item => item.type === 'application/json').text);
      assert.equal(json.scope, 'SELECTION'); assert.equal(json.selection.role, 'EXTERNAL_CONTEXT_ONLY');
      assert.equal(json.selection.evidenceBundle, null); assert.equal(json.selection.context.title, drawerTitle);
      assert.match(json.selection.context.sourceTime, /^2020 Census/);
      assert.equal(json.selection.context.attributes.find(item => item.label === 'Census edition').value, '2020');
      assert.equal(json.selection.context.attributes.find(item => item.label === 'Population count').value, '6,376');
      assert.match(json.selection.context.sourceUrl, /^https:\/\//); assert.deepEqual(json.records, []);
      assert.equal(json.summary.matchedRecords, 0);
      assert.equal(json.summary.includedRecords, 0, 'provider context does not inflate KFM totals');
      assert.ok(json.findings.some(finding => finding.startsWith('One selected provider record is included as external source context')));
      assert.equal(json.activeTime.value, Number(beforeTime.year), 'report preserves the observed map frame separately from the provider 2020 baseline');
      const html = downloads.find(item => item.type === 'text/html').text;
      for (const value of [drawerTitle, '2020 Census', '20053', '6,376', 'EXTERNAL_CONTEXT_ONLY', 'No KFM EvidenceBundle']) assert.ok(html.includes(value), `HTML keeps ${value}`);
      assert.ok(html.includes(json.selection.context.sourceUrl.replaceAll('&', '&amp;')), 'HTML keeps the escaped source URL');
      assert.ok(html.includes('MATCHED KFM RECORDS'));
      assert.ok(html.includes('One selected provider record is included as external source context'));
      assert.deepEqual(p.errors, []);
      t.diagnostic(JSON.stringify({width, scenario:'provider-context-report', title:drawerTitle, sourceTime:json.selection.context.sourceTime, activeTime:json.activeTime.label, formats:downloads.map(item=>item.type)}));
    });
    await t.test('failed county response explains coverage and preserves layer/source matches', async () => {
      await p.open(); await p.fill('Ellsworth');
      await p.wait(`document.querySelector('#global-search-results [role=status]')?.textContent === 'Loading county matches…'`, 'pending before failure');
      await p.release({ error: 'Synthetic county outage.' }, 503);
      await p.wait(`document.querySelector('#global-search-results [role=status]')?.textContent.startsWith('County search is unavailable.')`, 'outage feedback');
      // The town list ships with the site, so the town stays findable without the county feed.
      await onlyTown('the town survives the outage and no county is claimed');
      await p.fill('water');
      await p.wait(`document.querySelector('#global-search-results [role=status]')?.textContent === 'County search is unavailable. Showing available matches.'`, 'available matches on outage');
      assert.ok((await p.snapshot()).rows.length > 0);
      assert.equal((await p.snapshot()).busy, 'false');
    });
    await t.test('partial and empty responses cannot assert complete no-match', async () => {
      await p.open(); await p.fill('Ellsworth');
      await p.wait(`document.querySelector('#global-search-results [role=status]')?.textContent === 'Loading county matches…'`, 'pending before partial');
      await p.release(payload('partial', features.slice(0, 1)));
      await p.wait(`document.querySelector('#global-search-results [role=status]')?.textContent === 'County search has limited coverage.'`, 'partial coverage');
      assert.equal((await p.snapshot()).rows[0]?.title, 'Ellsworth County');
      await p.fill('Saline');
      await p.wait(`document.querySelector('#global-search-results [role=status]')?.textContent === 'County search has limited coverage.' && document.querySelectorAll('#global-search-results button').length === 0`, 'partial miss remains bounded');
      await p.open(); await p.fill('Ellsworth');
      await p.wait(`document.querySelector('#global-search-results [role=status]')?.textContent === 'Loading county matches…'`, 'pending before empty');
      await p.release(payload('empty', []));
      await p.wait(`document.querySelector('#global-search-results [role=status]')?.textContent === 'No counties are available to search.'`, 'empty inventory');
      await onlyTown('an empty county inventory leaves only the town');
      const snapshot = await p.snapshot(); assert.equal(snapshot.busy, 'false');
      assert.doesNotMatch(snapshot.status, /No matches/);
      assert.deepEqual(p.errors, []);
    });
  });
}
