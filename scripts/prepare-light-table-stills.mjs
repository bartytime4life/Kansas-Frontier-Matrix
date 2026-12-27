// Draws public/light-table/closed-<wide|tall>.webp: the finished picture /light-table shows before its 3D model is ready.
// Each is the first frame of the real scene, closed on the table, so the model takes over without a jump.
// Needs a running build, Playwright and Pillow: node scripts/prepare-light-table-stills.mjs http://127.0.0.1:5182
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const origin = process.argv[2] ?? 'http://127.0.0.1:5182', SIZES = { wide: [1600, 1000, 1], tall: [390, 844, 2] };
await mkdir('public/light-table', { recursive: true });
const folder = await mkdtemp(join(tmpdir(), 'light-table-')), browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [shape, [width, height, deviceScaleFactor]] of Object.entries(SIZES)) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, reducedMotion: 'reduce' });
  await page.goto(`${origin}/light-table`);
  await page.waitForFunction(() => document.querySelector('[data-view]')?.dataset.view === '3d', null, { timeout: 40000 });
  await page.addStyleTag({ content: '[data-view] > :not(:first-child), picture { display: none !important }' });
  await page.waitForTimeout(1500);
  const file = join(folder, `${shape}.png`);
  await page.screenshot({ path: file });
  execFileSync('python3', ['-I', '-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2], quality=74, method=6)', file, `public/light-table/closed-${shape}.webp`]);
  await page.close(); console.info(shape);
}
await browser.close(); await rm(folder, { recursive: true });
