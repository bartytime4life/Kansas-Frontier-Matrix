// Records the moving pictures in docs/gallery/motion/ from the public website.
//
//   node tools/docs/motion/record.mjs FOLDER [name ...]
//
// It takes over the page's own clock and moves it one frame at a time, so a slow computer still gets every frame.
// Needs Playwright with Chromium. Then run encode.py on the same folder.
import { mkdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const [folder, ...only] = process.argv.slice(2);
if (!folder) { console.error('Usage: node tools/docs/motion/record.mjs FOLDER [name ...]'); process.exit(2); }
const SITE = process.env.KFM_SITE ?? 'https://kansasfrontiermatrix.com', FPS = 15, SIZE = { width: 1280, height: 720 };
const ease = (t, from, to) => { const x = Math.min(1, Math.max(0, (t - from) / (to - from))); return x * x * (3 - 2 * x); };

// Runs inside the page. `held` keeps the clock still from the start, for pages that begin to move as soon as they load.
function clock(held) {
  const real = { frame: requestAnimationFrame.bind(window), drop: cancelAnimationFrame.bind(window), now: performance.now.bind(performance), date: Date.now.bind(Date), later: setTimeout.bind(window), clear: clearTimeout.bind(window) };
  let on = held, started = false, time = held ? 100 : 0, from = time, day = real.date(), id = 1e6;
  const frames = new Map(), timers = new Map();
  window.requestAnimationFrame = run => { if (!on) return real.frame(run); frames.set(++id, run); return id; };
  window.cancelAnimationFrame = key => { frames.delete(key); if (key < 1e6) real.drop(key); };
  performance.now = () => on ? time : real.now();
  Date.now = () => on ? day + time - from : real.date();
  window.setTimeout = (run, ms = 0, ...rest) => { if (!on || (held && !started) || ms < 30 || typeof run !== 'function') return real.later(run, ms, ...rest); timers.set(++id, [time + ms, () => run(...rest)]); return id; };
  window.clearTimeout = key => { timers.delete(key); if (!(key > 1e6)) real.clear(key); };
  window.kfmHold = () => { time = from = real.now(); day = real.date(); on = true; };
  window.kfmStep = (ms, parts) => {
    started = true;
    for (let part = 0; part < parts; part++) {
      time += ms / parts;
      for (const [key, [at, run]] of [...timers]) if (at <= time) { timers.delete(key); run(); }
      const now = [...frames.values()]; frames.clear(); for (const run of now) run(time);
    }
    for (const animation of document.getAnimations()) {
      if (animation.playState === 'running') animation.pause();
      if (animation.playState !== 'paused') continue;
      const end = Number(animation.effect?.getComputedTiming().endTime ?? 0), next = Number(animation.currentTime ?? 0) + ms;
      if (Number.isFinite(end) && next >= end) animation.finish(); else animation.currentTime = next;
    }
  };
}
const arrow = () => {
  const node = document.createElement('div');
  node.innerHTML = '<svg width="34" height="34" viewBox="0 0 24 24"><path d="M5 2.5v16l4.2-3.9 2.7 6.2 2.9-1.3-2.7-6 5.7-.4z" fill="#fff" stroke="#111" stroke-width="1.3"/></svg>';
  node.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none;filter:drop-shadow(0 2px 3px #0008)';
  document.body.append(node);
  addEventListener('pointermove', event => { node.style.transform = `translate(${event.clientX - 7}px,${event.clientY - 3}px)`; }, true);
};

// Each one says what a visitor's hands do at each moment. `t` is in seconds.
const FILMS = {
  'through-time': { path: 'kansas-through-time', seconds: 9, arrow: true, async begin(page) {
    const rail = await page.locator('input[type=range][aria-label=Year]').boundingBox(), y = rail.y + rail.height / 2;
    const at = year => rail.x + 23 + (rail.width - 46) * (year - 1855) / 170;
    let hand = 'free'; await page.mouse.move(at(2012) - 120, y - 90);
    return async t => {
      if (t < 1) { const near = 1 - ease(t, 0.3, 0.9); await page.mouse.move(at(2012) - 120 * near, y - 90 * near); return; }
      if (hand === 'free') { hand = 'held'; await page.mouse.down(); }
      if (t < 6.4) await page.mouse.move(at(2012 - 100 * ease(t, 1.1, 6.1)), y); else if (hand === 'held') { hand = 'done'; await page.mouse.up(); }
    };
  } },
  'light-table': { path: 'light-table', seconds: 9, arrow: true, async begin(page) {
    const knob = await page.locator('[role=slider][aria-label="Pull Kansas apart"]').boundingBox(), x = knob.x + 34, y = knob.y + 34;
    let hand = 'free'; await page.mouse.move(x - 160, y + 60);
    return async t => {
      if (t < 1) { const near = 1 - ease(t, 0.2, 0.9); await page.mouse.move(x - 160 * near, y + 60 * near); return; }
      if (hand === 'free') { hand = 'held'; await page.mouse.down(); }
      if (t < 5.6) await page.mouse.move(x, y - 330 * ease(t, 1.1, 5.3)); else if (hand === 'held') { hand = 'done'; await page.mouse.up(); }
    };
  } },
  opening: { path: 'arrive', seconds: 9.4, held: true, async begin(page) {
    const town = 'Manhattan'; let typed = 0, sent = false;
    return async t => {
      if (t >= 4.2 && !typed) await page.focus('input[role=combobox]');
      if (typed < town.length && t >= 4.5 + typed * 0.13) await page.keyboard.type(town[typed++]);
      if (!sent && t > 6) { sent = true; await page.keyboard.press('Enter'); }
    };
  } },
  'county-arrival': { path: 'counties/haskell', seconds: 9.6, held: true, begin: async () => async () => {} },
  journey: { path: 'journey?county=ford', seconds: 9, async prepare(page) {
    await page.evaluate(() => scrollTo({ top: document.querySelector('[data-chapter="split"]').getBoundingClientRect().top + scrollY - 300, behavior: 'instant' }));
    await page.waitForTimeout(3000);
  }, async begin(page) {
    const [top, tall] = await page.evaluate(() => { const box = document.querySelector('[data-chapter="split"]').getBoundingClientRect(); return [box.top + scrollY, box.height]; });
    return t => page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), top - 72 + (tall - 650) * Math.min(1, Math.max(0, (t - 0.6) / 7)));
  } },
};

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [name, film] of Object.entries(FILMS)) {
  if (only.length && !only.includes(name)) continue;
  const context = await browser.newContext({ viewport: SIZE, timezoneId: 'America/Chicago', locale: 'en-US' }), page = await context.newPage(), out = join(folder, name);
  await rm(out, { recursive: true, force: true }); await mkdir(out, { recursive: true });
  await page.addInitScript(clock, Boolean(film.held));
  await page.goto(`${SITE}/${film.path}`, { waitUntil: 'load' });
  await page.waitForTimeout(14000); // the 3D model, its ground and the live readings
  await film.prepare?.(page);
  if (!film.held) await page.evaluate(() => window.kfmHold());
  if (film.arrow) await page.evaluate(arrow);
  const act = await film.begin(page), count = Math.round(film.seconds * FPS);
  for (let i = 0; i < count; i++) {
    await act(i / FPS); await page.evaluate(ms => window.kfmStep(ms, 2), 1000 / FPS);
    await page.screenshot({ path: join(out, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 95 });
  }
  await context.close(); console.info(`${name}: ${count} frames`);
}
await browser.close();
