// Draws public/arrive/<scene>-<wide|tall>.webp: the finished land the opening view shows before its 3D map is ready.
// Each one is the first frame of the real 3D land at a chosen moment, cut to the box on the page that both of them fill, so
// the map can take over without a jump. Everything around the land is clear, because the page itself paints the sky.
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
// Every picture stays under 60 KB, so it can come first on a slow line.
const SMALLER = 'import os, sys; from PIL import Image\nimage = Image.open(sys.argv[1]).convert("RGBA")\nfor quality in range(88, 20, -4):\n  image.save(sys.argv[2], quality=quality, alpha_quality=80, method=6)\n  if os.path.getsize(sys.argv[2]) < 59000: break';
const SIZES = { wide: [1600, 1000, 1], tall: [600, 1000, 1.7] };
await mkdir('public/arrive', { recursive: true });
const folder = await mkdtemp(join(tmpdir(), 'arrive-')), browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [scene, moment] of Object.entries(MOMENTS)) for (const [shape, [width, height, deviceScaleFactor]] of Object.entries(SIZES)) {
  if (only && !only.includes(scene)) continue;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor }), page = await context.newPage();
  await page.addInitScript(at => {
    Date.now = () => at;
    // Every frame carries the same time, so the scene holds its first pose.
    const frame = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = run => frame(() => run(1));
    // A little smaller than on the page, so the shadow at both sides is on the screen too. The drawing is the same at any size.
    addEventListener('DOMContentLoaded', () => document.head.insertAdjacentHTML('beforeend', '<style>div:has(> picture) { width: 86vw !important }</style>'));
  }, Date.parse(moment));
  await page.route('**/api/**', route => route.abort());
  await page.goto(`${origin}/arrive`);
  await page.waitForFunction(() => document.querySelector('[data-view]')?.dataset.view === '3d', null, { timeout: 40000 });
  // Only the land, on nothing.
  await page.addStyleTag({ content: 'html, body, body * { background: none !important } [data-view] > :not(:first-child), [data-view]::before, [data-view]::after, picture, canvas:first-of-type { display: none !important } canvas { animation: none !important }' });
  await page.waitForTimeout(2500);
  const file = join(folder, `${scene}-${shape}.png`), clip = await page.evaluate(() => {
    const own = getComputedStyle(document.querySelector('[data-view]')), box = document.querySelector('picture').parentElement.getBoundingClientRect(), over = own.getPropertyValue('--over') * box.width, above = own.getPropertyValue('--above') * box.height;
    return { x: box.x - over, y: box.y - above, width: box.width + over * 2, height: box.height + above * 2 };
  });
  await page.screenshot({ path: file, clip, omitBackground: true });
  execFileSync('python3', ['-I', '-c', SMALLER, file, `public/arrive/${scene}-${shape}.webp`]);
  await context.close(); console.info(`${scene}-${shape}`);
}
await browser.close(); await rm(folder, { recursive: true });
