// Draws public/arrive/<scene>-<wide|tall>.webp: the finished picture the opening view shows before its 3D map is ready.
// Each one is the first frame of the real 3D scene at a chosen moment, so the map can take over without a jump. The land is
// still dark in them: its light comes from the east when the map does.
// Needs a running build, Playwright and Pillow: node scripts/prepare-arrive-stills.mjs http://127.0.0.1:5182
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const origin = process.argv[2] ?? 'http://127.0.0.1:5182', only = process.argv[3]?.split(',');
// Moments near the equinox, when the sun rises and sets close to due east and west.
const MOMENTS = { night: '2027-03-12T05:30:00Z', dawn: '2027-03-12T12:36:00Z', morning: '2027-03-12T13:24:00Z', day: '2027-03-12T18:10:00Z', evening: '2027-03-12T23:58:00Z', dusk: '2027-03-13T00:50:00Z' };
// Every picture stays under 38 KB, so it can come first on a slow line.
const SMALLER = 'import os, sys; from PIL import Image\nimage = Image.open(sys.argv[1]).convert("RGB")\nfor quality in range(72, 20, -6):\n  image.save(sys.argv[2], quality=quality, method=6)\n  if os.path.getsize(sys.argv[2]) < 38000: break';
const SIZES = { wide: [1600, 1000, 1], tall: [390, 844, 2] };
await mkdir('public/arrive', { recursive: true });
const folder = await mkdtemp(join(tmpdir(), 'arrive-')), browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [scene, moment] of Object.entries(MOMENTS)) for (const [shape, [width, height, deviceScaleFactor]] of Object.entries(SIZES)) {
  if (only && !only.includes(scene)) continue;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor }), page = await context.newPage();
  await page.addInitScript(at => {
    Date.now = () => at;
    // Every frame carries the same time, so the scene holds its first pose while the stars load.
    const frame = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = run => frame(() => run(1));
  }, Date.parse(moment));
  await page.route('**/api/**', route => route.abort());
  await page.goto(`${origin}/arrive`);
  await page.waitForFunction(() => document.querySelector('[data-view]')?.dataset.view === '3d', null, { timeout: 40000 });
  await page.addStyleTag({ content: '[data-view] > :not(:first-child), [data-view]::before, [data-view]::after, picture { display: none !important } canvas { animation: none !important }' });
  await page.waitForTimeout(3500);
  const file = join(folder, `${scene}-${shape}.png`);
  await page.screenshot({ path: file });
  execFileSync('python3', ['-I', '-c', SMALLER, file, `public/arrive/${scene}-${shape}.webp`]);
  await context.close(); console.info(`${scene}-${shape}`);
}
await browser.close(); await rm(folder, { recursive: true });
