// Draws public/through-time/first-<wide|tall>.webp: the finished land /kansas-through-time shows before its 3D model is
// ready. Each is the first frame of the real scene on a clear background, so the year can stand behind it.
// Needs a running build, Playwright and Pillow: node scripts/prepare-through-time-stills.mjs http://127.0.0.1:5201
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const origin = process.argv[2] ?? 'http://127.0.0.1:5201', SIZES = { wide: [1440, 900, 1], tall: [390, 844, 1.6] };
await mkdir('public/through-time', { recursive: true });
const folder = await mkdtemp(join(tmpdir(), 'through-time-')), browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [shape, [width, height, deviceScaleFactor]] of Object.entries(SIZES)) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, reducedMotion: 'reduce' });
  await page.goto(`${origin}/kansas-through-time`);
  await page.waitForSelector('[data-view="3d"] canvas', { timeout: 40000 });
  await page.waitForTimeout(1000);
  await page.addStyleTag({ content: 'html, body, main, main *:has(canvas) { background: none !important } main :not(:has(canvas)):not(canvas), body > :not(main):not(:has(main)) { visibility: hidden !important }' });
  const file = join(folder, `${shape}.png`);
  await page.screenshot({ path: file, omitBackground: true });
  execFileSync('python3', ['-I', '-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGBA").save(sys.argv[2], quality=58, method=6)', file, `public/through-time/first-${shape}.webp`]);
  await page.close(); console.info(shape);
}
await browser.close(); await rm(folder, { recursive: true });
