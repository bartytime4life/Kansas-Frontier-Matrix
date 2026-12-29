// Draws public/arrive/<scene>-<wide|tall>.avif and .webp: the finished land the opening view shows before its 3D map is ready.
// Each one is the first frame of the real 3D land at a chosen moment, cut to the box on the page that both of them fill, so
// the map can take over without a jump. Everything around the land is clear, because the page itself paints the sky.
// Needs a running build, Playwright and sharp: node scripts/prepare-arrive-stills.mjs http://127.0.0.1:5182
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const need = createRequire(import.meta.url), { chromium } = need('playwright'), sharp = need('sharp');
const origin = process.argv[2] ?? 'http://127.0.0.1:5182', only = process.argv[3]?.split(',');
// Moments near the equinox, when the sun rises and sets close to due east and west.
const MOMENTS = { night: '2027-03-12T05:30:00Z', dawn: '2027-03-12T12:36:00Z', morning: '2027-03-12T13:24:00Z', day: '2027-03-12T18:10:00Z', evening: '2027-03-12T23:58:00Z', dusk: '2027-03-13T00:50:00Z' };
// The picture comes first on a slow line, so it is small: an AVIF for nearly everyone, and a WebP under 60 KB for older browsers.
const smaller = async (picture, file, most) => {
  for (const [kind, first, limit, options] of [['avif', 46, most, { effort: 4 }], ['webp', 88, 59_000, { alphaQuality: 80, effort: 6 }]]) for (let quality = first; quality > 14; quality -= 4) {
    const bytes = await sharp(picture)[kind]({ quality, ...options }).toBuffer(); if (bytes.length > limit && quality > 18) continue;
    await writeFile(`${file}.${kind}`, bytes); console.info(file, kind, quality, bytes.length); break;
  }
};
const MOST = { wide: 24000, tall: 12000 };
const SIZES = { wide: [1600, 1000, 1], tall: [600, 1000, 1.7] };
await mkdir('public/arrive', { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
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
  await page.goto(`${origin}/kansas`);
  await page.waitForFunction(() => document.querySelector('[data-view]')?.dataset.view === '3d', null, { timeout: 40000 });
  // Only the land, on nothing.
  await page.addStyleTag({ content: 'html, body, body * { background: none !important } [data-view] > :not(:first-child), [data-view]::before, [data-view]::after, picture, canvas:first-of-type { display: none !important } canvas { animation: none !important }' });
  await page.waitForTimeout(2500);
  const clip = await page.evaluate(() => {
    const own = getComputedStyle(document.querySelector('[data-view]')), box = document.querySelector('picture').parentElement.getBoundingClientRect(), over = own.getPropertyValue('--over') * box.width, above = own.getPropertyValue('--above') * box.height;
    return { x: box.x - over, y: box.y - above, width: box.width + over * 2, height: box.height + above * 2 };
  });
  const picture = await page.screenshot({ clip, omitBackground: true });
  await smaller(picture, `public/arrive/${scene}-${shape}`, MOST[shape]);
  await context.close();
}
await browser.close();
