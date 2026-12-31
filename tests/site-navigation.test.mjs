import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';

const pages = {};
new Function('exports', ts.transpileModule(await readFile('app/site-pages.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText)(pages);
const { SITE_PAGES, SITE_SECTIONS, FOOTER_PAGES, FRAMED_PAGES, FULL_SCREEN_PAGES, QUIET_PAGES, SITE_CHOICES, sitePlace, hasOwnMenu } = pages;
const hrefs = SITE_PAGES.map(page => page.href);

async function routes(folder = 'app', path = '') {
  const found = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (entry.isDirectory() && !entry.name.startsWith('[') && entry.name !== 'api') found.push(...await routes(`${folder}/${entry.name}`, `${path}/${entry.name}`));
    else if (/^page\.(tsx|jsx)$/.test(entry.name)) found.push([path || '/', await readFile(`${folder}/${entry.name}`, 'utf8')]);
  }
  return found;
}
// The directory itself, a record page that needs an id from a search result, and two operator status
// pages that the sitemap also leaves out. QUIET_PAGES work but have nothing to show yet.
const UNLISTED = [...QUIET_PAGES.map(page => page.href), '/all-pages', '/knowledge/record', '/data-status', '/pipelines'];

test('every page on the site is listed once in the list of everything, and every listed page exists', async () => {
  // The expert map is the page at "/", which a bare "/" no longer opens (server/opening-view.mjs).
  const real = (await routes()).map(([path, text]) => [path === '/' ? '/?map=expert' : path, text]).filter(([path, text]) => !UNLISTED.includes(path) && !/\bredirect\(/.test(text)).map(([path]) => path);
  assert.ok(real.length > 50);
  assert.deepEqual([...hrefs].sort(), real.sort(), 'app/site-pages.ts matches the pages in app/');
  assert.equal(new Set(hrefs).size, hrefs.length);
  assert.equal(new Set(SITE_PAGES.map(page => page.title)).size, hrefs.length, 'no two links share a name');
  assert.equal(new Set(SITE_SECTIONS.map(section => section.id)).size, SITE_SECTIONS.length);
});

test('every sitemap page is listed too', async () => {
  const text = (await readFile('app/crawler-discovery.ts', 'utf8')).match(/PUBLIC_PAGES = Object\.freeze\(\[([\s\S]*?)\]\)/)[1];
  for (const [, path] of text.matchAll(/"(\/[^"]+)"/g)) assert.ok(UNLISTED.includes(path) || hrefs.includes(path), path);
});

test('the footer is on every page: from the layout, or placed inside a page that scrolls in its own frame', async () => {
  const layout = await readFile('app/layout.tsx', 'utf8');
  assert.match(layout, /<SkipLink \/><SiteHeader \/>\{children\}<FooterSlot><SiteFooter \/><\/FooterSlot>/);
  for (const path of FRAMED_PAGES) {
    const files = (await readdir(`app${path}`)).filter(name => /\.(tsx|jsx)$/.test(name));
    const text = (await Promise.all(files.map(name => readFile(`app${path}/${name}`, 'utf8')))).join('\n');
    // The Data library has two frames: its list of collections, and the one around its other parts.
    assert.equal(text.split(/<SiteFooter ?\/>/).length, path === '/data-library' ? 3 : 2, `${path} places the footer once in each frame`);
  }
  assert.deepEqual(FULL_SCREEN_PAGES, ['/', '/kansas', '/field-lab', '/light-table', '/observatory']);
});

test('every page has an end: at most three next steps that fit it, then one short row', async () => {
  const steps = {};
  new Function('exports', 'require', ts.transpileModule(await readFile('app/next-steps.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText)(steps, () => pages);
  for (const path of hrefs) {
    const next = steps.nextSteps(path).map(page => page.href);
    if (steps.ENDS_ITSELF.includes(path)) { assert.equal(next.length, 0, `${path} ends itself`); continue; }
    assert.ok(next.length >= 1 && next.length <= 3, `${path} has one to three next steps`);
    assert.equal(new Set(next).size, next.length, path);
    assert.ok(!next.includes(path), `${path} does not send a visitor to itself`);
  }
  for (const path of steps.ENDS_ITSELF) assert.ok(hrefs.includes(path), path);
  assert.deepEqual(steps.nextSteps('/nowhere'), []);
  assert.deepEqual(steps.nextSteps(null), steps.nextSteps('/'));
  assert.ok(FOOTER_PAGES.length <= 6, 'one short row');
  for (const page of FOOTER_PAGES) assert.ok(hrefs.includes(page.href) || page.href === '/all-pages', page.href);
});

test('every page has the shared menu: the bar from the layout, or the small button where a picture fills the screen', async () => {
  assert.deepEqual(SITE_CHOICES.map(choice => choice.title), ['Map', 'Counties', 'Stories', 'Labs', 'Data']);
  const own = ['/', '/kansas', '/observatory', '/field-lab', '/light-table', '/journey', '/kansas-through-time', '/counties/sumner'];
  for (const path of own) assert.equal(hasOwnMenu(path), true, path);
  for (const path of ['/counties', '/labs', '/labs/river-flow', '/about', '/knowledge/record', '/nowhere']) assert.equal(hasOwnMenu(path), false, path);
  for (const file of ['page.tsx', 'arrive/model.tsx', 'observatory/workspace.tsx', 'field-lab/field-lab.tsx', 'light-table/light-table.tsx', 'journey/journey.tsx', 'kansas-through-time/time-stage.tsx', 'counties/county-page.tsx', 'living-welcome/welcome.jsx'])
    assert.equal((await readFile(`app/${file}`, 'utf8')).split(/<SiteMenu small ?\/>/).length, 2, `${file} places the small menu once`);
  assert.match(await readFile('app/not-found.tsx', 'utf8'), /"\/all-pages"/);
});

test('the menu marks the choice a page belongs to', () => {
  for (const [path, choice, title] of [['/', 'Map', undefined], ['/kansas', 'Map', 'Map'], ['/counties', 'Counties', 'Counties'], ['/counties/sumner', 'Counties', undefined], ['/labs/river-flow', 'Labs', 'River flow'], ['/datasets', 'Data', 'Data'], ['/journey', 'Stories', undefined], ['/labs/river-flow/', 'Labs', 'River flow']]) {
    const place = sitePlace(path);
    assert.equal(place.choice?.title, choice, path);
    if (title) assert.equal(place.page?.title, title, path);
  }
  assert.equal(sitePlace('/nowhere').choice, null);
  for (const path of ['/knowledge', '/knowledge/record']) assert.equal(sitePlace(path).choice, null, 'search belongs to no word');
});

test("search finds pages by what they are called and what they do", async () => {
  const { pagesFor } = await import("../app/site-pages.ts");
  const first = term => pagesFor(term)[0]?.href;
  for (const [term, href] of [["posters", "/county-poster"], ["compare counties", "/compare"], ["weather warnings", "/counties"], ["download", "/datasets"], ["Surveyor's notes", "/field-notes"]]) assert.equal(first(term), href, term);
  for (const term of ["", "the", "tornado 1991", "zzzz"]) assert.deepEqual(pagesFor(term), [], term);
  assert.ok(pagesFor("kansas").length <= 4);
});

test('the menu is short: five words, at most five places each, and one link to everything', async () => {
  const { MENU, EVERYTHING } = pages, places = MENU.flatMap(({ places }) => places);
  assert.deepEqual(MENU.map(({ choice }) => choice), SITE_CHOICES.map(({ id }) => id));
  assert.ok(MENU.every(({ places }) => places.length >= 1 && places.length <= 5) && places.length <= 25);
  for (const { href } of places) assert.ok(hrefs.includes(href), href);
  assert.equal(new Set(places.map(({ href }) => href)).size, places.length);
  assert.equal(EVERYTHING.title, 'Everything on the site');
  const menu = await readFile('app/site-menu.tsx', 'utf8');
  assert.match(menu, /<Link href=\{EVERYTHING\.href\}/);
  assert.doesNotMatch(menu, /\.sections/, 'the menu never lists every page again');
});

test('an older link to a subject opens the topic that holds it', async () => {
  const source = ts.transpileModule((await readFile('app/arrive/model-address.ts', 'utf8')).replace(/^import .*$/gm, ''), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, model = {};
  new Function('exports', source)(model);
  assert.equal(model.subjectAddress('#groundwater'), '?topic=water'); assert.equal(model.subjectAddress('#agriculture'), '?topic=farms');
  for (const hash of ['', '#', '#topic-group-1', '#constructor']) assert.equal(model.subjectAddress(hash), null, hash);
});
