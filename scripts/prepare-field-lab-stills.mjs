// Draws public/field-lab/<tool>.webp, the finished pictures on the Field Lab's front screen, from the instruments themselves:
// a real log near Scott City on its way down, 76 harvests under their January to December rain, the next four at work, a finished weave,
// and the two experiments done outdoors.
// Needs a running site, Playwright and Pillow: node scripts/prepare-field-lab-stills.mjs http://127.0.0.1:5182 [tool]
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const origin = process.argv[2] ?? 'http://127.0.0.1:5182', only = process.argv[3];
await mkdir('public/field-lab', { recursive: true });
const folder = await mkdtemp(join(tmpdir(), 'field-lab-')), browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
// The pictures carry no words: the front screen writes its own.
const open = async (search, size = 800) => { const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 2 }); await page.addInitScript(() => { const pen = CanvasRenderingContext2D.prototype, round = pen.roundRect; pen.fillText = () => undefined; pen.roundRect = function (...box) { if (box[4] !== 5) round.apply(this, box); }; }); await page.clock.install(); await page.goto(`${origin}/field-lab${search}`); return page; };
const until = async (page, seen) => { for (let i = 0; i < 600; i++) { await page.clock.runFor(100); if (await seen()) return; await new Promise(done => setTimeout(done, 40)); } throw new Error('The instrument never got there.'); };
const press = (page, name) => page.getByRole('button', { name }).click(), waitFor = (page, name) => until(page, () => page.getByRole('button', { name }).count());
const take = async (page, name, clip) => {
  await page.addStyleTag({ content: 'nav, header, [data-phase] > :not(:first-of-type), :is([data-ran], [data-seen]) > :not(canvas), footer { visibility: hidden !important }' });
  const file = join(folder, `${name}.png`); await page.screenshot({ path: file, clip });
  for (const [suffix, size, quality] of [['', 1000, 60], ['-small', 640, 52]]) execFileSync('python3', ['-I', '-c', 'import sys; from PIL import Image; n = int(sys.argv[3]); Image.open(sys.argv[1]).convert("RGB").resize((n, n * int(sys.argv[6]) // int(sys.argv[5])), Image.LANCZOS).save(sys.argv[2], quality=int(sys.argv[4]), method=6)', file, `public/field-lab/${name}${suffix}.webp`, String(size), String(quality), String(Math.round(clip?.width ?? 1)), String(Math.round(clip?.height ?? 1))]);
  await page.close(); console.info(name);
};
const TOOLS = {
  async drill() {
    const page = await open('?tool=drill&at=-100.9413,38.4530'); await until(page, () => page.locator('[data-phase=guess]').count());
    await page.getByRole('button', { name: 'Clay', exact: true }).first().click(); await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 100)));
    const hold = page.getByRole('button', { name: /Hold/ }); await hold.focus(); await page.keyboard.press('Enter');
    await until(page, async () => Number(await page.locator('h1 span').first().textContent()) >= 116); // Closer in, with the bit high enough to stand clear of the words.
    await take(page, 'drill', { x: 90, y: 180, width: 620, height: 620 });
  },
  async rain() { const page = await open('?tool=rain'); await waitFor(page, 'Let it rain'); await page.clock.runFor(1500); await press(page, 'Let it rain'); for (let i = 0; i < 90; i++) await page.clock.runFor(50); await take(page, 'rain'); },
  async microscope() { const page = await open('?tool=microscope&depth=1540&deal=1', 1000); await waitFor(page, 'Hold to count'); for (let i = 0; i < 24; i++) await page.locator('[data-seen] > button').dispatchEvent('click'); await page.clock.runFor(2500); await take(page, 'microscope', await lensBox(page)); },
  async seismograph() { const page = await open('?tool=seismograph', 800); await waitFor(page, 'Shake the sieve'); await page.clock.runFor(600); await press(page, 'Shake the sieve'); for (let i = 0; i < 27; i++) await page.clock.runFor(50); await take(page, 'seismograph', { x: 110, y: 385, width: 415, height: 415 }); },
  async river() { const page = await open('?tool=river', 900); await waitFor(page, 'Let the water in'); await press(page, 'Let the water in'); await waitFor(page, /near you/); await page.clock.runFor(200); await take(page, 'river', { x: 24, y: 128, width: 620, height: 620 }); },
  async storms() { const page = await open('?tool=storms', 900); await waitFor(page, 'Count them'); await press(page, 'Count them'); await waitFor(page, /Leave out/); await page.clock.runFor(900); await take(page, 'storms', { x: 330, y: 70, width: 560, height: 560 }); },
  async shadow() { const page = await open('?tool=shadow', 800); await waitFor(page, 'Go outside'); const hand = page.getByRole('slider'); await hand.focus(); for (let i = 0; i < 6; i++) await page.keyboard.press('PageUp'); await page.addStyleTag({ content: '[role=slider] { outline: 0 !important }' }); await page.clock.runFor(200); await take(page, 'shadow', { x: 0, y: 150, width: 470, height: 470 }); },
  async stars() { const page = await open('?tool=stars', 900); await waitFor(page, 'Go outside'); const hand = page.getByRole('slider'); await hand.focus(); for (let i = 0; i < 6; i++) await page.keyboard.press('PageUp'); await page.addStyleTag({ content: '[role=slider] { outline: 0 !important }' }); await page.clock.runFor(2500); await take(page, 'stars', { x: 215, y: 150, width: 470, height: 470 }); },
  async loom() { const page = await open('?tool=loom', 1100); await page.getByRole('button', { name: 'One up, one down' }).click(); await press(page, 'Weave it'); await waitFor(page, 'Could it be luck?'); await page.addStyleTag({ content: '[role=slider] { outline: 0 !important }' }); await page.clock.runFor(200); const box = await page.getByRole('slider').boundingBox(), wide = box.width + 60; await take(page, 'loom', { x: box.x - 30, y: box.y + box.height / 2 - wide / 4, width: wide, height: wide / 2 }); },
};
async function lensBox(page) { const box = await page.locator('[data-seen] > button').boundingBox(), more = box.width * 0.13; return { x: box.x - more, y: box.y - more, width: box.width + more * 2, height: box.height + more * 2 }; }
for (const [name, draw] of Object.entries(TOOLS)) if (!only || only.split(',').includes(name)) await draw();
await browser.close(); await rm(folder, { recursive: true });
