// Draws public/share/<name>-<wide|tall>-<16 characters of its own SHA-256>.jpg, the pictures that a sent link shows and the
// share buttons save, and lists them in app/share-pictures.generated.json. The words come from app/county-poster.ts and
// app/county-arrival.generated.json; the land is the last frame of each county's own arrival.
// Needs a running build, Playwright and Pillow. Every county, the journey, the two games and the main pages:
//   node scripts/prepare-share-pictures.mjs http://127.0.0.1:5182
// Only some of them: add names, such as johnson greeley journey kansas-guess older-map
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const { chromium } = createRequire(import.meta.url)('playwright'), json = async path => JSON.parse(await readFile(path, 'utf8'));
const load = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(exports, name => modules[name]); return exports; };
const poster = await load('app/county-poster.ts', { './climate-scales': await load('app/climate-scales.ts') }), game = await load('app/older-map.ts');
const { counties } = await json('app/county-facts.generated.json'), { facts } = await json('app/county-arrival.generated.json'), map = await json('app/kansas-county-map.generated.json'), pairs = await json('app/older-map-pairs.json');
const LIST = 'app/share-pictures.generated.json', FOLDER = 'public/share', LANES = 3, origin = process.argv[2] ?? 'http://127.0.0.1:5182';
const names = process.argv.length > 3 ? process.argv.slice(3) : [...counties.map(county => county.slug), 'journey', 'kansas-guess', 'older-map', ...Object.keys(poster.PAGE_CARDS)];
/** The page size each picture is taken at, and where on it the land may stand: the rest is for the words. The tall one is cut closer. */
const VIEW = { wide: { viewport: { width: 1600, height: 840 }, deviceScaleFactor: 1, css: '' }, tall: { viewport: { width: 540, height: 675 }, deviceScaleFactor: 2.5, clip: { x: 54, y: 101, width: 432, height: 540 }, css: '#county-arrival [data-end] { position: fixed !important; top: 262px !important; height: 10px !important; } #county-arrival > div:last-child { bottom: 0 !important; height: 64px !important; overflow: hidden !important; }' } };
const type = { webp: 'image/webp', png: 'image/png' }, inline = (bytes, kind) => `data:${type[kind]};base64,${bytes.toString('base64')}`;

await mkdir(FOLDER, { recursive: true });
const folder = await mkdtemp(join(tmpdir(), 'share-pictures-')), list = await json(LIST).catch(() => ({})), browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const clock = () => { const waiting = new Map(); let id = 1, now = 1000; performance.now = () => now; window.requestAnimationFrame = run => { waiting.set(id, run); return id++; }; window.cancelAnimationFrame = key => waiting.delete(key); window.advance = ms => { now += ms; const all = [...waiting.values()]; waiting.clear(); for (const run of all) run(now); }; };

async function land(slug, { viewport, deviceScaleFactor, clip, css }) {
  const page = await browser.newPage({ viewport, deviceScaleFactor }), top = '#county-arrival';
  // The clock only moves when it is told to, so every picture is taken at the same one.
  await page.addInitScript(clock); await page.goto(`${origin}/counties/${slug}`);
  await page.addStyleTag({ content: `${css} ${top} > :not([role=group]), ${top}::after, main > header { visibility: hidden !important; opacity: 0 !important; } ${top} > [role=group] { opacity: 1 !important; transition: none !important; }` });
  await page.waitForFunction(() => document.querySelector('#county-arrival').dataset.mode === 'playing', null, { timeout: 40000, polling: 50 });
  // Any key goes straight to the finished frame, so only that one is drawn.
  await page.evaluate(() => { window.dispatchEvent(new Event('keydown')); });
  await page.waitForFunction(() => document.querySelector('#county-arrival').dataset.mode === 'done', null, { polling: 50 }); await page.waitForTimeout(200);
  await page.evaluate(() => { window.advance(16); window.advance(16); }); await page.waitForTimeout(200);
  const shot = await page.screenshot({ clip }); await page.close(); return inline(shot, 'png');
}

/** The journey's map in 1930, the year most counties were near their fullest, without any page words. */
async function journey({ viewport, deviceScaleFactor }, size) {
  const page = await browser.newPage({ viewport, deviceScaleFactor }); await page.goto(`${origin}/journey`);
  await page.waitForFunction(() => document.querySelector('[data-view="3d"]'), null, { timeout: 60000 });
  await page.evaluate(() => { const box = document.querySelector('[data-chapter="rush"]').getBoundingClientRect(); scrollTo({ top: box.top + scrollY - innerHeight * 0.1 + (box.height - innerHeight * 1.1), behavior: 'instant' }); });
  await page.waitForFunction(() => /1930/.test(document.querySelector('[data-view="3d"]').innerText), null, { timeout: 30000 }); await page.waitForTimeout(9000);
  await page.addStyleTag({ content: `body * { visibility: hidden !important; } [data-view="3d"], [data-view="3d"] canvas { visibility: visible !important; }${size === 'tall' ? ' [data-view="3d"] canvas { transform: translateY(33%); }' : ''}` });
  const shot = await page.screenshot(); await page.close(); return inline(shot, 'png');
}

/** A main page's own 3D view: where it is, the screen it is taken at, and where that screen lies on the picture (left, top, width). */
const PAGES = {
  kansas: { path: '/kansas', sky: 'linear-gradient(#0b1638, #1d3c72 62%, #0a1118 88%)', wide: [[1200, 630], [440, 100, 794]], tall: [[1080, 1350], [0, 110, 1080]] },
  'light-table': { path: '/light-table', sky: '#000', wide: [[1200, 630], [310, 178, 900]], tall: [[1080, 1350], [0, 110, 1080]] },
  'kansas-through-time': { path: '/kansas-through-time', sky: '#0d0805', says: '2012', wide: [[1200, 630], [283, 50, 1104]], tall: [[1080, 1350], [-115, -40, 1350]] },
};
async function view(name, size) {
  const { path, sky, says, [size]: [[width, height], [left, top, across]] } = PAGES[name], { width: wide, height: high } = poster.SHARE_SIZES.find(item => item.id === size);
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1.5, reducedMotion: 'reduce' });
  // The same clear winter night every time, and no live reading, which would be old by the time anyone saw the picture.
  await page.addInitScript(() => { Date.now = () => Date.UTC(2027, 0, 2, 4, 50); }); await page.route('**/api/**', route => route.abort());
  await page.goto(`${origin}${path}`); await page.waitForSelector('main canvas', { timeout: 60000 }); await page.waitForTimeout(16000);
  if (says && !(await page.evaluate(() => document.querySelector('main').innerText)).includes(says)) throw new Error(`${path} no longer opens on ${says}: change its card in app/county-poster.ts`);
  await page.addStyleTag({ content: 'body * { visibility: hidden !important; } main canvas { visibility: visible !important; } html, body, body * { background: transparent !important; }' });
  const shot = inline(await page.screenshot({ omitBackground: true, timeout: 90000 }), 'png');
  await page.setViewportSize({ width: wide, height: high });
  await page.setContent(`<body style="margin:0;overflow:hidden;background:${sky}"><img src="${shot}" style="position:absolute;left:${left}px;top:${top}px;width:${across}px;mask-image:linear-gradient(transparent,#000 14%)">`);
  const photo = await page.screenshot(); await page.close(); return inline(photo, 'png');
}

async function card(name, size) {
  if (PAGES[name]) return poster.PAGE_CARDS[name](await view(name, size));
  if (name === 'journey') return poster.journeyCard(await journey(VIEW[size], size));
  if (name === 'kansas-guess') return poster.guessCard(map);
  if (name === 'older-map') { const pair = pairs[0], maps = game.sides(pair); return poster.olderMapCard(...await Promise.all(['A', 'B'].map(async side => inline(await readFile(`public${game.picture(pair, maps[side])}`), 'webp')))); }
  const { fips } = counties.find(county => county.slug === name); return poster.countyCard(facts[fips], await land(name, VIEW[size]));
}

const jobs = names.flatMap(name => ['wide', 'tall'].map(size => ({ name, size })));
await Promise.all(Array.from({ length: LANES }, async () => {
  const sheet = await browser.newPage();
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const { name, size } = job, { width, height } = poster.SHARE_SIZES.find(item => item.id === size), made = await card(name, size), drawn = poster.shareSvg(made, size), file = join(folder, `${name}-${size}`);
    // The drawing without its photo, as a short check inside the file: tests/share-pictures.test.mjs uses it to find old pictures.
    const bare = name === 'older-map' ? poster.olderMapCard('a', 'b') : made.photo ? { ...made, photo: 'photo' } : made, check = createHash('sha256').update(poster.shareSvg(bare, size)).digest('hex').slice(0, 16);
    await sheet.setViewportSize({ width, height }); await sheet.setContent(`<style>body{margin:0}svg{display:block}</style>${drawn}`);
    await sheet.screenshot({ path: `${file}.png` });
    execFileSync('python3', ['-I', '-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2], quality=74, optimize=True, progressive=True, comment=sys.argv[3])', `${file}.png`, `${file}.jpg`, `drawing ${check}`]);
    const bytes = await readFile(`${file}.jpg`), named = `${name}-${size}-${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}.jpg`;
    for (const old of await readdir(FOLDER)) if (old.startsWith(`${name}-${size}-`) && old !== named) await rm(join(FOLDER, old));
    await writeFile(join(FOLDER, named), bytes); list[name] = { ...list[name], [size]: named }; console.info(named, bytes.length);
  }
}));
await browser.close(); await rm(folder, { recursive: true });
await writeFile(LIST, `${JSON.stringify(Object.fromEntries(Object.keys(list).sort().map(name => [name, { tall: list[name].tall, wide: list[name].wide }])), null, 1)}\n`);
