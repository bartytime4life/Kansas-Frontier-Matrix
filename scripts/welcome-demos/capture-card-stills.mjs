// Capture one still of each welcome card's own map preview, and small card
// pictures of the existing recorded tours.
//
// Local development tooling. It starts the built site on loopback, opens the
// real welcome page in headless Chrome, presses each card's own Preview action
// and saves the map exactly as the production renderer drew it, without the
// welcome controls. Nothing is drawn, composed or retouched here. A card whose
// map did not report ready, whose own layers were still loading or unavailable,
// or whose picture came back empty, is skipped and keeps its previous still.
//
//   npm run build && node scripts/welcome-demos/capture-card-stills.mjs [topic ...]
//   node scripts/welcome-demos/capture-card-stills.mjs --derive-only
//
// Outputs: public/welcome/cards/*.webp and app/living-welcome/card-stills.json.
// A still is a dated sample of provider context, not a current observation.
// Tour pictures are reductions of the published tour posters and add no capture.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAP_DEMOS } from '../../app/living-welcome/map-demos.mjs';

const chrome = process.env.KFM_TEST_CHROME ?? 'google-chrome';
const port = Number(process.env.KFM_CARD_STILL_PORT ?? 5193);
const args = process.argv.slice(2), deriveOnly = args.includes('--derive-only'), only = args.filter(value => !value.startsWith('--'));
const WIDTH = 1280, HEIGHT = 720, SCALE = 0.5, QUALITY = 78;
// The row picture is shown about 64 CSS pixels wide; 160 covers dense screens.
const SMALL = { width: 160, height: 90 };
// Tour posters carry their title and source bands; the card picture uses the clear middle of the map.
const TOUR = { width: 128, height: 88, crop: { x: 327, y: 144, width: 626, height: 432 } };
// Part of the stage to keep, as fractions of its 16:9 frame. A steeply pitched 3D view draws its
// foreground from the deepest elevation tiles, and one that fails upstream leaves a flat gap there;
// the terrain picture keeps the upper middle of the same view, where the relief is always drawn.
const FRAME = { terrain: { x: 0.18, y: 0.03, size: 0.58 } };
// An empty or single-colour frame compresses to almost nothing.
const MIN_STILL_BYTES = 5000;
const manifestPath = 'app/living-welcome/card-stills.json', outDir = 'public/welcome/cards';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

async function waitFor(check, label, timeout = 60_000) {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${label}`);
    await sleep(250);
  }
}

const server = deriveOnly ? null : spawn(process.execPath, ['server/start.mjs'], { env: { ...process.env, NODE_ENV: 'production', PORT: String(port) }, stdio: 'ignore' });
const profile = await mkdtemp(join(tmpdir(), 'kfm-card-stills-'));
const browser = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--window-size=${WIDTH},${HEIGHT + 200}`, 'about:blank'], { stdio: 'ignore' });
let socket;
try {
  const debugPort = await waitFor(async () => (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0], 'Chrome exposes its loopback debugging port');
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json();
  socket = new WebSocket(webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let next = 0; const pending = new Map(), requests = new Map(); let lastNetwork = Date.now();
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Network.requestWillBeSent') { requests.set(message.params.requestId, Date.now()); lastNetwork = Date.now(); return; }
    if (message.method === 'Network.loadingFinished' || message.method === 'Network.loadingFailed') { requests.delete(message.params.requestId); lastNetwork = Date.now(); return; }
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    if (message.error) entry.reject(new Error(message.error.message)); else entry.resolve(message.result);
  });
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++next; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params, sessionId })); });
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
  const page = (method, params) => call(method, params, sessionId);
  const evaluate = async expression => {
    const { result, exceptionDetails } = await page('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  // Tiles and feeds have stopped arriving. A request open longer than 20 s is a stream, not a tile.
  const networkQuiet = (quietMs, timeout) => waitFor(async () => {
    const now = Date.now();
    return now - lastNetwork >= quietMs && [...requests.values()].every(started => now - started > 20_000);
  }, 'map requests settle', timeout).catch(() => false);
  // Reduce a picture in the browser's own decoder; returns WebP bytes.
  const reduce = async (bytes, mime, crop, size) => Buffer.from(await evaluate(`(async()=>{const image=new Image();image.src='data:${mime};base64,${bytes.toString('base64')}';await image.decode();
    const canvas=document.createElement('canvas');canvas.width=${size.width};canvas.height=${size.height};const context=canvas.getContext('2d');context.imageSmoothingQuality='high';
    const crop=${JSON.stringify(crop)}||{x:0,y:0,width:image.naturalWidth,height:image.naturalHeight};
    context.drawImage(image,crop.x,crop.y,crop.width,crop.height,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/webp',${QUALITY / 100}).split(',')[1];})()`), 'base64');

  const manifest = JSON.parse(await readFile(manifestPath, 'utf8').catch(() => '{}'));
  Object.assign(manifest, { kind: 'WELCOME_CARD_STILL', authority: 'NONE', live: false, width: WIDTH * SCALE, height: HEIGHT * SCALE, small: SMALL,
    note: 'Each still is the card’s own welcome map preview as the production renderer drew it at the recorded time. Sample provider context only; not a current observation or a KFM release.' });
  manifest.stills ??= {}; manifest.tours ??= {};
  await mkdir(outDir, { recursive: true });

  if (!deriveOnly) {
    const origin = `http://127.0.0.1:${port}/`;
    await waitFor(async () => (await fetch(origin)).ok, 'the built site answers on loopback');
    await page('Page.enable'); await page('Network.enable');
    await page('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT + 120, deviceScaleFactor: 1, mobile: false });
    await page('Page.navigate', { url: origin });
    await waitFor(() => evaluate(`document.querySelector('.living-welcome')?.dataset.layout==='atlas' && document.querySelectorAll('.living-welcome .topic-preview').length`), 'the desktop welcome is ready');
    const topics = await evaluate(`Array.from(document.querySelectorAll('.living-welcome .topic-preview'),node=>[...node.classList].find(name=>name.startsWith('topic-preview-')).slice(14))`);
    // The stage alone: its caption text is recorded in the manifest instead of being painted into the picture.
    await evaluate(`(()=>{const style=document.createElement('style');style.dataset.cardStills='';style.textContent='.living-welcome .welcome-wash,.living-welcome .welcome-heading-row,.living-welcome .welcome-discovery-layout,.living-welcome .welcome-layer-demo,.living-welcome .welcome-scene-deck,.living-welcome .welcome-category-rail,.living-welcome .domain-stage-caption,.living-welcome .welcome-focus,.living-welcome .story-launcher{visibility:hidden!important}.living-welcome .domain-stage-map canvas{filter:none!important}.site-root>:not(.living-welcome){opacity:0!important}';document.head.append(style);})()`);
    for (const topic of topics) {
      if (only.length && !only.includes(topic)) continue;
      // The card's own Preview action stays in the document while another preview fills the window.
      await evaluate(`document.querySelector('.living-welcome .topic-preview-${topic}').click()`);
      try {
        await waitFor(() => evaluate(`(()=>{const stage=document.querySelector('.domain-stage'),state=document.querySelector('.welcome-layer-demo-state');return document.querySelector('.living-welcome').dataset.fullscreen==='true'&&stage?.dataset.topic===${JSON.stringify(topic)}&&stage.dataset.state==='ready'&&state?.dataset.attention==='false';})()`), `${topic} preview is ready`, 45_000);
      } catch (error) { console.warn(`skipped ${topic}: ${error.message}`); continue; }
      let saved = false;
      for (let attempt = 0; attempt < 4 && !saved; attempt++) {
        await sleep(4000); await networkQuiet(2500, 50_000); await sleep(2500);
        const info = await evaluate(`(()=>{const stage=document.querySelector('.domain-stage'),r=stage.querySelector('.domain-stage-map').getBoundingClientRect(),text=selector=>stage.querySelector(selector)?.textContent?.trim()||null;return {x:r.left,y:r.top,width:r.width,height:r.height,state:stage.dataset.state,name:text('.domain-stage-caption strong'),key:text('.domain-stage-map-key'),layers:text('.domain-stage-data'),credit:text('.domain-stage-credit')};})()`);
        if (info.state !== 'ready') { console.warn(`skipped ${topic}: map became ${info.state}`); break; }
        // A picture taken before the card's own layers arrived would show a map the card does not open.
        if (/· (?:loading|unavailable)(?: ·|$)/.test(info.layers ?? '')) { console.warn(`${topic}: layers not complete (${info.layers}), attempt ${attempt + 1}`); await sleep(6000); continue; }
        const height = Math.min(info.height, info.width * HEIGHT / WIDTH);
        const frame = FRAME[topic] ?? { x: 0, y: 0, size: 1 };
        const { data } = await page('Page.captureScreenshot', { format: 'webp', quality: QUALITY, clip: { x: info.x + info.width * frame.x, y: info.y + (info.height - height) / 2 + height * frame.y, width: info.width * frame.size, height: height * frame.size, scale: (WIDTH * SCALE) / (info.width * frame.size) } });
        const bytes = Buffer.from(data, 'base64');
        if (bytes.length < MIN_STILL_BYTES) { console.warn(`${topic}: empty frame (${bytes.length} bytes), attempt ${attempt + 1}`); continue; }
        await writeFile(join(outDir, `${topic}.webp`), bytes);
        manifest.stills[topic] = { src: `/welcome/cards/${topic}.webp`, capturedAt: new Date().toISOString(), map: info.name, key: info.key, layers: info.layers?.replace(/^Preview layers:\s*/, '') ?? null, credit: info.credit, ...(FRAME[topic] && { frame: FRAME[topic] }), bytes: bytes.length, sha256: sha256(bytes) };
        console.log(`${topic}: ${info.name} · ${bytes.length} bytes`); saved = true;
      }
      if (!saved) console.warn(`skipped ${topic}: no complete frame; any previous still is kept`);
    }
    // Card order first; a still whose topic has no card on the page now is kept, not silently dropped.
    manifest.stills = Object.fromEntries([...topics.filter(topic => manifest.stills[topic]), ...Object.keys(manifest.stills).filter(topic => !topics.includes(topic))].map(topic => [topic, manifest.stills[topic]]));
    await page('Network.disable'); await page('Page.navigate', { url: 'about:blank' }); await sleep(500);
  }

  // Row pictures: a reduction of each still, and the clear middle of each published tour poster.
  for (const [topic, still] of Object.entries(manifest.stills)) {
    const small = await reduce(await readFile(join('public', still.src)), 'image/webp', null, SMALL);
    await writeFile(join(outDir, `${topic}-${SMALL.width}.webp`), small);
    still.small = { src: `/welcome/cards/${topic}-${SMALL.width}.webp`, bytes: small.length, sha256: sha256(small) };
  }
  manifest.tours = {};
  for (const demo of Object.values(MAP_DEMOS).flat()) {
    const poster = await readFile(join('public', demo.poster)), picture = await reduce(poster, 'image/jpeg', TOUR.crop, TOUR);
    await writeFile(join(outDir, `tour-${demo.id}.webp`), picture);
    manifest.tours[demo.id] = { src: `/welcome/cards/tour-${demo.id}.webp`, width: TOUR.width, height: TOUR.height, source: demo.poster, sourceSha256: sha256(poster), bytes: picture.length, sha256: sha256(picture) };
  }
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 1)}\n`);
  console.log(`${Object.keys(manifest.stills).length} card stills, ${Object.keys(manifest.tours).length} tour pictures`);
} finally {
  socket?.close(); browser.kill('SIGTERM'); server?.kill('SIGTERM');
  await sleep(400); await rm(profile, { recursive: true, force: true }).catch(() => {});
}
