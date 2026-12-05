import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness, findNode } from './component-harness.mjs';
import { cardStill, tourPicture, CARD_STILL_NOTE, CARD_STILL_SIZE } from '../app/living-welcome/card-stills.mjs';
import { capabilityPreviews } from '../app/living-welcome/capability-catalog.mjs';
import { MAP_DEMOS } from '../app/living-welcome/map-demos.mjs';
import { bindPlayback } from '../app/living-welcome/motion-playback.mjs';

const workspaces = {};
new Function('exports', ts.transpileModule(await readFile('app/layer-workspaces.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(workspaces);
const TOPIC_IDS = workspaces.TOPIC_STRUCTURE.map(topic => topic.id);
const manifest = JSON.parse(await readFile('app/living-welcome/card-stills.json', 'utf8'));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const every = (node, predicate, found = []) => {
 if (!node || typeof node !== 'object') return found;
 if (predicate(node)) found.push(node);
 for (const child of [node.props?.children].flat(Infinity)) every(child, predicate, found);
 return found;
};

test('every welcome card has a saved picture whose bytes match its manifest entry', async () => {
 assert.equal(manifest.kind, 'WELCOME_CARD_STILL');
 assert.equal(manifest.authority, 'NONE', 'a picture admits no data');
 assert.equal(manifest.live, false, 'a picture is never a current observation');
 assert.match(manifest.note, /not a current observation/i);
 assert.deepEqual(Object.keys(manifest.stills).sort(), [...TOPIC_IDS].sort(), 'one picture for each card and none for anything else');
 const expected = new Set();
 let total = 0;
 for (const [topic, entry] of Object.entries(manifest.stills)) {
  assert.equal(entry.src, `/welcome/cards/${topic}.webp`);
  assert.equal(entry.small.src, `/welcome/cards/${topic}-160.webp`);
  assert.ok(Number.isFinite(Date.parse(entry.capturedAt)), `${topic}: the picture is dated`);
  assert.ok(entry.map && entry.credit, `${topic}: the picture names its map and its basemap credit`);
  for (const file of [entry, entry.small]) {
   const bytes = await readFile(`public${file.src}`);
   assert.equal(bytes.length, file.bytes, `${file.src}: size matches the manifest`);
   assert.equal(sha256(bytes), file.sha256, `${file.src}: SHA-256 matches the manifest`);
   assert.equal(bytes.subarray(0, 4).toString('latin1') + bytes.subarray(8, 12).toString('latin1'), 'RIFFWEBP', `${file.src}: is a WebP image`);
   expected.add(file.src.split('/').at(-1)); total += bytes.length;
  }
  assert.ok(entry.bytes <= 120_000 && entry.small.bytes <= 12_000, `${topic}: pictures stay small enough for a card`);
 }
 const tours = Object.values(MAP_DEMOS).flat();
 assert.deepEqual(Object.keys(manifest.tours).sort(), tours.map(tour => tour.id).sort(), 'one tile picture for each recorded tour');
 for (const tour of tours) {
  const entry = manifest.tours[tour.id];
  assert.equal(entry.source, tour.poster, `${tour.id}: the tile is cut from that tour's own poster`);
  assert.equal(sha256(await readFile(`public${tour.poster}`)), entry.sourceSha256, `${tour.id}: the poster is the one the tile was cut from`);
  const bytes = await readFile(`public${entry.src}`);
  assert.equal(bytes.length, entry.bytes); assert.equal(sha256(bytes), entry.sha256);
  expected.add(entry.src.split('/').at(-1)); total += bytes.length;
 }
 assert.deepEqual((await readdir('public/welcome/cards')).sort(), [...expected].sort(), 'the folder holds exactly the manifest\'s files');
 assert.ok(total < 900_000, `all card pictures together stay under 900 kB (${total})`);
});

test('the picture helpers return dated pictures and nothing for an unknown card', () => {
 const weather = cardStill('weather');
 assert.equal(weather.src, '/welcome/cards/weather.webp');
 assert.equal(weather.small, '/welcome/cards/weather-160.webp');
 assert.equal(weather.srcSet, '/welcome/cards/weather-160.webp 160w, /welcome/cards/weather.webp 640w');
 assert.match(weather.capturedOn, /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/);
 assert.deepEqual({ width: weather.width, height: weather.height }, { ...CARD_STILL_SIZE });
 assert.deepEqual(CARD_STILL_SIZE, { width: 640, height: 360 });
 assert.equal(CARD_STILL_NOTE, manifest.note);
 for (const unknown of ['nope', 'constructor', '__proto__', 'toString']) { assert.equal(cardStill(unknown), null); assert.equal(tourPicture(unknown), null); }
 for (const topic of TOPIC_IDS) for (const tour of capabilityPreviews(topic)) assert.match(tourPicture(tour.id).src, /^\/welcome\/cards\/tour-[a-z]+-\d\.webp$/);
});

async function showcase(props) {
 const h = await componentHarness('app/living-welcome/FocusShowcase.jsx', { './CapabilityPreview.jsx': { CapabilityPreview: 'capability-preview' }, './card-stills.mjs': { cardStill, tourPicture } });
 const render = () => { const tree = h.render(h.exports.FocusShowcase, props); h.commit(); return tree; };
 return { h, render };
}
const tiles = tree => every(tree, node => node.props?.className === 'focus-tour-tile');
const heading = { type: 'h2', props: { children: 'Water & watersheds' } };

test('the chosen-map picture opens the live preview and requests no tour until a tile is pressed', async () => {
 const calls = [], tours = capabilityPreviews('water');
 const { h, render } = await showcase({ title: 'Water & watersheds', still: cardStill('water'), tours, paused: false, onPreview: () => calls.push('preview'), children: heading });
 try {
  let tree = render();
  assert.equal(tree.props['data-playing'], false);
  assert.equal(findNode(tree, node => node.type === 'capability-preview'), undefined, 'no tour player is mounted for a chosen card');
  assert.equal(findNode(tree, node => node.type === 'video'), undefined);
  const open = findNode(tree, node => node.props?.className === 'focus-hero-open');
  assert.equal(open.props['aria-label'], 'Open the full-screen live preview of Water & watersheds');
  assert.match(open.props.title, /^Sample view saved [A-Z][a-z]{2} \d{1,2}, \d{4}: River network/);
  const picture = findNode(open, node => node.type === 'img');
  assert.equal(picture.props.src, '/welcome/cards/water.webp'); assert.equal(picture.props.alt, '');
  assert.match(findNode(tree, node => node.props?.className === 'focus-hero-date').props.children.join(''), /^Sample view · [A-Z][a-z]{2} \d{1,2}, \d{4}$/, 'the picture is labelled as a dated sample');
  assert.equal(findNode(findNode(tree, node => node.props?.className === 'focus-hero'), node => node.type === 'h2'), heading, 'the heading sits on the picture');
  open.props.onClick(); assert.deepEqual(calls, ['preview']);
  assert.deepEqual(tiles(tree).map(tile => [tile.props['data-tour'], tile.props['aria-pressed']]), tours.map(tour => [tour.id, false]));
  assert.deepEqual(tiles(tree).map(tile => findNode(tile, node => node.type === 'img').props.src), tours.map(tour => `/welcome/cards/tour-${tour.id}.webp`));
  assert.ok(tiles(tree).every(tile => findNode(tile, node => node.type === 'img').props.loading === 'lazy'));

  tiles(tree)[1].props.onClick(); tree = render();
  assert.equal(tree.props['data-playing'], true);
  const player = findNode(tree, node => node.type === 'capability-preview');
  assert.equal(player.props.demo.id, tours[1].id); assert.equal(player.props.autoPlay, true); assert.equal(player.props.paused, false);
  assert.equal(findNode(tree, node => node.props?.className === 'focus-hero-open'), undefined, 'the tour takes the picture frame');
  assert.equal(findNode(tree, node => node.type === 'h2'), heading, 'the heading moves under the tour');
  assert.deepEqual(tiles(tree).map(tile => tile.props['aria-pressed']), [false, true]);

  tiles(tree)[0].props.onClick(); tree = render();
  assert.equal(findNode(tree, node => node.type === 'capability-preview').props.demo.id, tours[0].id, 'another tile switches the tour');
  findNode(tree, node => node.props?.className === 'focus-hero-close').props.onClick(); tree = render();
  assert.equal(tree.props['data-playing'], false); assert.ok(findNode(tree, node => node.props?.className === 'focus-hero-open'), 'closing returns the picture');
  tiles(tree)[0].props.onClick(); tree = render(); tiles(tree)[0].props.onClick(); tree = render();
  assert.equal(tree.props['data-playing'], false, 'pressing the playing tile again stops it');
 } finally { h.dispose(); }
});

test('a card without recorded tours shows its picture alone, and a missing picture leaves the frame', async () => {
 assert.deepEqual(capabilityPreviews('aviation'), []);
 const { h, render } = await showcase({ title: 'Aviation & airspace', still: cardStill('aviation'), tours: [], onPreview() {} });
 try {
  const tree = render();
  assert.equal(findNode(tree, node => node.props?.className === 'focus-tours'), undefined);
  assert.equal(findNode(tree, node => node.type === 'img').props.src, '/welcome/cards/aviation.webp');
 } finally { h.dispose(); }
 const bare = await showcase({ title: 'Kansas', still: null, tours: [], onPreview() {} });
 try {
  const tree = bare.render();
  assert.equal(findNode(tree, node => node.type === 'img'), undefined);
  assert.equal(findNode(tree, node => node.props?.className === 'focus-hero-date'), undefined, 'no date without a picture');
  assert.ok(findNode(tree, node => node.props?.className === 'focus-hero-open'), 'the frame still opens the live preview');
 } finally { bare.h.dispose(); }
});

test('the three meters report the record and the preview layers without inventing either', async () => {
 const h = await componentHarness('app/living-welcome/FocusShowcase.jsx', { './CapabilityPreview.jsx': { CapabilityPreview: 'capability-preview' }, './card-stills.mjs': { cardStill, tourPicture } });
 const facts = props => h.render(h.exports.FocusFacts, props);
 const cells = tree => every(tree, node => node.type === 'div');
 const number = cell => [findNode(cell, node => node.type === 'strong').props.children].flat(Infinity).map(part => typeof part === 'object' ? [part.props.children].flat().join('') : part).join('');
 const fill = cell => findNode(cell, node => node.props?.className === 'focus-meter').props.style['--fill'];
 try {
  const layers = [{ id: 'a', label: 'Radar', state: 'dated-frame' }, { id: 'b', label: 'Alerts', state: 'records' }, { id: 'c', label: 'Gauges', state: 'loading' }, { id: 'd', label: 'Fires', state: 'empty' }, { id: 'e', label: 'Smoke', state: 'unavailable' }, { id: 'f', label: 'Off', state: 'hidden' }];
  let tree = facts({ record: { total: 10, mapped: 4 }, most: 40, layers, scene: '2D map' });
  const [collections, mapped, drawn] = cells(tree);
  assert.equal(number(collections), '10'); assert.equal(fill(collections), .25, 'scaled against the fullest topic');
  assert.equal(number(mapped), '4'); assert.equal(fill(mapped), .4, 'the share of this topic\'s collections with geometry');
  assert.equal(number(drawn), '2 / 5', 'hidden layers are not counted and only drawn layers count as drawn');
  assert.deepEqual(every(drawn, node => node.type === 'i').map(dot => dot.props['data-tone']), ['on', 'on', 'wait', 'none', 'off']);
  assert.equal(drawn.props.title, 'Radar: drawn · Alerts: drawn · Gauges: loading · Fires: nothing to draw at this view · Smoke: unavailable');

  tree = facts({ record: { total: 0, mapped: 0 }, most: 40, layers: [], scene: '3D terrain' });
  assert.equal(fill(cells(tree)[1]), 0, 'no division by an empty record');
  assert.equal(number(cells(tree)[2]), '3D terrain', 'a map with no starter layers names its view instead of a count');
  tree = facts({ record: { total: 50, mapped: 60 }, most: 40, layers: null, scene: '2D map' });
  assert.equal(fill(cells(tree)[0]), 1); assert.equal(fill(cells(tree)[1]), 1, 'meters never overrun');
  assert.equal(number(cells(tree)[2]), '…', 'layers are not reported before the preview map is ready');
  assert.equal(cells(facts({ record: null, layers: null, scene: 'Globe' })).length, 1, 'no record, no record meters');
 } finally { h.dispose(); }
});

test('a tour starts on mount only for a pressed tile, and never while motion is paused', async () => {
 const listeners = new Map(), document = { hidden: false, addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name) };
 const demo = capabilityPreviews('weather')[0];
 const mount = async props => {
  const bound = [];
  const h = await componentHarness('app/living-welcome/CapabilityPreview.jsx', { './motion-playback.mjs': { bindPlayback: (video, options) => { bound.push(options); return bindPlayback(video, options); } } }, { document });
  const video = { addEventListener() {}, removeEventListener() {}, play: () => new Promise(() => {}), pause() {}, removeAttribute() {}, load() {}, currentTime: 0 };
  const tree = h.render(h.exports.CapabilityPreview, props), node = findNode(tree, n => n.type === 'video');
  if (node) node.props.ref.current = video;
  h.commit();
  return { h, tree, bound };
 };
 const pressed = await mount({ demo, paused: false, autoPlay: true });
 assert.ok(findNode(pressed.tree, node => node.type === 'video'), 'the pressed tour mounts its player');
 assert.equal(pressed.tree.props['data-moving'], true);
 assert.deepEqual(pressed.bound.map(options => [options.src, options.paused]), [[demo.src, false]]);
 pressed.h.dispose();
 const held = await mount({ demo, paused: true, autoPlay: true });
 assert.equal(findNode(held.tree, node => node.type === 'video'), undefined, 'paused motion keeps the captured still');
 assert.equal(findNode(held.tree, node => node.type === 'img').props.src, demo.poster);
 assert.equal(findNode(held.tree, node => node.props?.className === 'capability-preview-play').props.disabled, true);
 assert.deepEqual(held.bound, []);
 held.h.dispose();
 const plain = await mount({ demo, paused: false });
 assert.equal(findNode(plain.tree, node => node.type === 'video'), undefined, 'without a press nothing is requested');
 assert.deepEqual(plain.bound, []);
 plain.h.dispose();
});
