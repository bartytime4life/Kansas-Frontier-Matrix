// Draws public/field-lab/<drill|rain>.webp, the finished pictures on the Field Lab's front screen, from the instruments
// themselves: a real log near Scott City on its way down, and 76 harvests under their January to December rain.
// Needs a running site, Playwright and Pillow: node scripts/prepare-field-lab-stills.mjs http://127.0.0.1:5182
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const origin = process.argv[2] ?? 'http://127.0.0.1:5182', only = process.argv[3];
await mkdir('public/field-lab', { recursive: true });
const folder = await mkdtemp(join(tmpdir(), 'field-lab-')), browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const open = async search => { const page = await browser.newPage({ viewport: { width: 800, height: 800 }, deviceScaleFactor: 2 }); await page.clock.install(); await page.goto(`${origin}/field-lab${search}`); return page; };
const until = async (page, seen) => { for (let i = 0; i < 600; i++) { await page.clock.runFor(100); if (await seen()) return; await new Promise(done => setTimeout(done, 40)); } throw new Error('The instrument never got there.'); };
const take = async (page, name, clip) => {
  await page.addStyleTag({ content: 'nav, header, [data-phase] > :not(:first-of-type), [data-ran] > :not(canvas), footer { visibility: hidden !important }' });
  const file = join(folder, `${name}.png`); await page.screenshot({ path: file, clip });
  for (const [suffix, size, quality] of [['', 1200, 62], ['-small', 640, 58]]) execFileSync('python3', ['-I', '-c', 'import sys; from PIL import Image; n = int(sys.argv[3]); Image.open(sys.argv[1]).convert("RGB").resize((n, n), Image.LANCZOS).save(sys.argv[2], quality=int(sys.argv[4]), method=6)', file, `public/field-lab/${name}${suffix}.webp`, String(size), String(quality)]);
  await page.close(); console.info(name);
};
if (only !== 'rain') {
  const page = await open('?tool=drill&at=-100.9413,38.4530'); await until(page, () => page.locator('[data-phase=guess]').count());
  await page.getByRole('button', { name: 'Clay', exact: true }).first().click(); await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 100)));
  const hold = page.getByRole('button', { name: /Hold/ }); await hold.focus(); await page.keyboard.press('Enter');
  await until(page, async () => Number(await page.locator('h1 span').first().textContent()) >= 116); // Closer in, with the bit high enough to stand clear of the words.
  await take(page, 'drill', { x: 90, y: 180, width: 620, height: 620 });
}
if (only !== 'drill') {
  const page = await open('?tool=rain'); await until(page, () => page.getByRole('button', { name: 'Let it rain' }).count()); await page.clock.runFor(1500);
  await page.getByRole('button', { name: 'Let it rain' }).click(); for (let i = 0; i < 90; i++) await page.clock.runFor(50); await take(page, 'rain');
}
await browser.close(); await rm(folder, { recursive: true });
