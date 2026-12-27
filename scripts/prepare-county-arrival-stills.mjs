// Draws public/county-arrival/<slug>[-start]-<wide|tall>.webp: the finished picture a county page shows before (or without)
// its 3D, and the picture a first visit opens on. Each is a frame of the real scene, so the 3D takes over without a jump.
// Needs a running build, Playwright and Pillow: node scripts/prepare-county-arrival-stills.mjs http://127.0.0.1:5182 johnson greeley
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const origin = process.argv[2] ?? 'http://127.0.0.1:5182', SIZES = { wide: [1600, 1000, 1, 1440], tall: [390, 844, 2, 640] };
const { counties } = JSON.parse(await readFile('app/arrive/kansas.generated.json', 'utf8')), slugs = process.argv.length > 3 ? process.argv.slice(3) : counties.map(county => county.slug);
await mkdir('public/county-arrival', { recursive: true });
const folder = await mkdtemp(join(tmpdir(), 'county-arrival-')), browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const save = (png, name, width) => execFileSync('python3', ['-I', '-c', 'import sys; from PIL import Image; i = Image.open(sys.argv[1]).convert("RGB"); w = int(sys.argv[3]); i.resize((w, round(w * i.height / i.width)), Image.LANCZOS).save(sys.argv[2], quality=46, method=6)', png, `public/county-arrival/${name}.webp`, String(width)]);
for (const [shape, [width, height, deviceScaleFactor, across]] of Object.entries(SIZES)) await Promise.all(slugs.map((_, i) => i).filter(i => i < 2).map(async lane => {
  for (const slug of slugs.filter((_, i) => i % 2 === lane)) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
    // The clock only moves when it is told to, so the first frame stays on screen.
    await page.addInitScript(() => { const waiting = new Map(); let id = 1, now = 1000; performance.now = () => now; window.requestAnimationFrame = run => { waiting.set(id, run); return id++; }; window.cancelAnimationFrame = key => waiting.delete(key); window.advance = ms => { now += ms; const all = [...waiting.values()]; waiting.clear(); for (const run of all) run(now); }; });
    await page.goto(`${origin}/counties/${slug}`);
    await page.waitForFunction(() => document.querySelector('#county-arrival').dataset.mode === 'playing', null, { timeout: 40000, polling: 100 });
    await page.addStyleTag({ content: '#county-arrival > :not([role=group]), #county-arrival::after, main > header { visibility: hidden !important; opacity: 0 !important; } #county-arrival > [role=group] { opacity: 1 !important; transition: none !important; }' });
    for (const [name, steps] of [[`${slug}-start-${shape}`, 1], [`${slug}-${shape}`, 90]]) {
      // Long steps are cut short by the page itself, so the clock is walked to the end.
      await page.evaluate(count => { for (let i = 0; i < count; i++) window.advance(i ? 110 : 0); }, steps); await page.waitForTimeout(400); await page.evaluate(() => window.advance(16));
      const file = join(folder, `${name}.png`); await page.screenshot({ path: file }); save(file, name, across);
    }
    await page.close(); console.info(slug, shape);
  }
}));
await browser.close(); await rm(folder, { recursive: true });
