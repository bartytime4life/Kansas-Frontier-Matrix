// The county arrival in a real browser, against a built site on this machine. Like the other *.browser.mjs files it is
// run on its own: KFM_NODE_TEST_ORIGIN=http://127.0.0.1:5182 node --test tests/county-arrival.browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const origin = new URL(process.env.KFM_NODE_TEST_ORIGIN ?? 'http://127.0.0.1:5182');
assert.ok(origin.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname), 'only a site on this machine');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function open(t, { width = 1200, height = 800, flat = false, reduced = false } = {}) {
  const profile = await mkdtemp(join(tmpdir(), 'kfm-arrival-'));
  const child = spawn(process.env.KFM_TEST_CHROME ?? 'google-chrome', ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`, '--no-first-run', '--disable-background-networking', '--disable-dev-shm-usage', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), ...(flat ? ['--disable-gpu', '--disable-3d-apis'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  t.after(async () => { child.kill(); await new Promise(done => child.exitCode !== null || child.signalCode ? done() : child.once('exit', done)); await rm(profile, { recursive: true, force: true, maxRetries: 4 }); });
  const waiting = new Map(); let id = 0, rest = '';
  child.stdio[4].on('data', chunk => { rest += chunk; for (let end; (end = rest.indexOf('\0')) >= 0;) { const message = JSON.parse(rest.slice(0, end)); rest = rest.slice(end + 1); waiting.get(message.id)?.(message); waiting.delete(message.id); } });
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { waiting.set(++id, message => message.error ? reject(new Error(message.error.message)) : resolve(message.result)); child.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' }), { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true }), send = (method, params) => call(method, params, sessionId);
  await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
  if (reduced) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__errors=[];addEventListener("error",e=>__errors.push(e.message));addEventListener("unhandledrejection",e=>__errors.push(String(e.reason)))' });
  const read = async expression => { const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text); return result.value; };
  const until = async (expression, words, ms = 40_000) => { for (const end = Date.now() + ms; Date.now() < end; await pause(60)) if (await read(expression).catch(() => false)) return; assert.fail(`${words}: ${await read('JSON.stringify(document.querySelector("#county-arrival")?.dataset)+__errors')}`); };
  const key = async (name, code = name) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: name, code, windowsVirtualKeyCode: { Escape: 27, ArrowLeft: 37, Tab: 9, Enter: 13 }[name], ...(name === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) }); };
  return { read, until, key, go: async path => { await send('Page.navigate', { url: new URL(path, origin).href }); await until('document.readyState==="complete"&&Boolean(document.querySelector("#county-arrival"))', 'the page opens'); } };
}
const mode = 'document.querySelector("#county-arrival").dataset.mode', button = words => `[...document.querySelectorAll("#county-arrival button")].find(item=>item.textContent.startsWith(${JSON.stringify(words)}))`;

test('a first visit plays, any key finishes it, and a second visit is still', { timeout: 150_000 }, async t => {
  const page = await open(t); await page.go('/counties/haskell');
  await page.until(`${mode}==="playing"`, 'the arrival plays');
  assert.ok(await page.read('document.querySelector("#county-arrival h1").innerText.includes("Haskell")&&document.body.innerText.includes("More cattle live here")'));
  await page.key('Escape'); await page.until(`${mode}==="done"`, 'a key finishes it', 5000);
  await page.read(`${button('See the line-up')}.click()`); await page.until(`${mode}==="lineup"`, 'the line-up comes back');
  await page.read(`${button('Back to Haskell')}.click()`); await page.until(`${mode}==="done"`, 'and leaves again');
  await page.go('/counties/haskell'); await pause(700); assert.equal(await page.read(mode), 'done'); assert.equal(await page.read('Boolean(document.querySelector("#county-arrival canvas"))'), false);
  await page.read(`${button('Play again')}.click()`); await page.until(`${mode}==="waiting"`, 'a replay loads', 5000); await page.key('Escape'); assert.equal(await page.read(mode), 'done');
  for (let i = 0; i < 40; i++) { await pause(150); assert.equal(await page.read(mode), 'done', 'a replay skipped while it loads stays skipped'); }
  assert.deepEqual(await page.read('__errors'), []);
});

test('an address that points to a section goes straight there', { timeout: 60_000 }, async t => {
  const page = await open(t); await page.go('/counties/haskell#county-farms'); await pause(900);
  assert.equal(await page.read(mode), 'done'); assert.ok(await page.read('Math.abs(document.querySelector("#county-farms").getBoundingClientRect().top)<200'));
});

for (const [words, options] of [['less motion', { reduced: true }], ['no 3D', { flat: true }], ['less motion on a phone', { reduced: true, width: 390, height: 844 }]]) test(`with ${words} the finished picture stands, and the fact has a still version`, { timeout: 90_000 }, async t => {
  const page = await open(t, options);
  for (const [slug, open, label] of [['haskell', 'See the line-up', 'Haskell County: 395,000'], ['coffey', 'See every year', 'one bar a year'], ['wichita', 'See the count', 'one dot for each person'], ['wabaunsee', 'See every shape', 'drawn in 1855']]) {
    await page.go(`/counties/${slug}`); await page.until(`${mode}==="done"`, `${slug} settles`); await pause(200);
    await page.read(`${button(open)}.click()`); await page.until('document.querySelector("#county-arrival").dataset.flat==="true"', `${slug} still version`);
    assert.ok((await page.read('[...document.querySelectorAll("#county-arrival [role=img]")].filter(item=>item.checkVisibility()).map(item=>item.ariaLabel).join(" | ")')).includes(label), slug);
    assert.equal(await page.read('document.documentElement.scrollWidth>innerWidth'), false, `${slug} fits`);
  }
  assert.deepEqual(await page.read('__errors'), []);
});
