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
 assert.match(weather.capturedTime, /^\d{1,2}:\d{2} [AP]M C[SD]T$/, 'the capture clock is Central time, zone named');
 // A picture saved while one of its sources did not answer is flagged, never passed off as complete.
 for (const topic of TOPIC_IDS) assert.equal(cardStill(topic).partial, /· unavailable(?: ·|$)/.test(manifest.stills[topic].layers ?? ''), topic);
 assert.equal(cardStill('terrain').key, manifest.stills.terrain.key);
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
  assert.match(open.props.title, /^Sample view saved [A-Z][a-z]{2} \d{1,2}, \d{4} at \d{1,2}:\d{2} [AP]M C[SD]T: River network/);
  const picture = findNode(open, node => node.type === 'img');
  assert.equal(picture.props.src, '/welcome/cards/water.webp'); assert.equal(picture.props.alt, '');
  assert.match(findNode(tree, node => node.props?.className === 'focus-hero-date').props.children.join(''), /^Sample · [A-Z][a-z]{2} \d{1,2}, \d{4} · \d{1,2}:\d{2} [AP]M C[SD]T$/, 'the picture is labelled as a sample with its date and clock');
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

test('a picture saved while a source was unavailable says so on its frame', async () => {
 const still = { ...cardStill('water'), partial: true };
 const { h, render } = await showcase({ title: 'Water & watersheds', still, tours: [], onPreview() {}, children: heading });
 try {
  const date = findNode(render(), node => node.props?.className === 'focus-hero-date');
  assert.equal(date.props['data-partial'], true);
  assert.match(date.props.children.join(''), /^Sample · [A-Z][a-z]{2} \d{1,2}, \d{4} · source missing$/);
 } finally { h.dispose(); }
});

test('the glance reports the record and each preview layer in its own words, inventing neither', async () => {
 const h = await componentHarness('app/living-welcome/FocusShowcase.jsx', { './CapabilityPreview.jsx': { CapabilityPreview: 'capability-preview' }, './card-stills.mjs': { cardStill, tourPicture } });
 const facts = props => h.render(h.exports.FocusFacts, props);
 const text = node => [node?.props?.children].flat(Infinity).map(part => part && typeof part === 'object' ? text(part) : typeof part === 'boolean' || part == null ? '' : part).join('');
 const part = (tree, name) => findNode(tree, node => node.props?.className === name);
 const rows = tree => every(tree, node => node.type === 'li').map(row => [row.props['data-tone'], text(findNode(row, node => node.type === 'span')), text(findNode(row, node => node.type === 'b'))]);
 const reading = layer => ({ ...h.exports.layerReading(layer) });
 try {
  // Each state reads as the stage caption words it; a count is the number the provider returned.
  assert.deepEqual(reading({ state: 'dated-frame', observedAt: '2026-12-05T16:12:00Z', product: 'radar' }), { tone: 'on', value: 'scan 10:12 AM CST' });
  assert.deepEqual(reading({ state: 'dated-frame', observedAt: '2026-07-04T18:30:00Z', product: 'geocolor' }), { tone: 'on', value: 'GeoColor 1:30 PM CDT' });
  assert.deepEqual(reading({ state: 'map-layer', observedAt: null, product: 'true-color' }), { tone: 'on', value: 'image date unavailable' });
  assert.deepEqual(reading({ state: 'dated-frame', observedAt: '2026-12-05T16:12:00Z', product: 'visible' }), { tone: 'on', value: 'visible-band 10:12 AM CST' });
  assert.deepEqual(reading({ state: 'calculated', observedAt: '2026-12-05T06:21:00Z', product: 'calculated' }), { tone: 'on', value: 'calculated for 12:21 AM CST' }, 'a calculated layer is showing, not empty');
  assert.deepEqual(reading({ state: 'records', count: 1 }), { tone: 'on', value: '1 record returned' });
  assert.deepEqual(reading({ state: 'records', count: 3526 }), { tone: 'on', value: '3,526 records returned' });
  assert.deepEqual(reading({ state: 'records' }), { tone: 'on', value: 'on the map' }, 'no count is made up');
  assert.deepEqual(reading({ state: 'map-layer', product: 'classification' }), { tone: 'on', value: 'on the map' });
  assert.deepEqual(reading({ state: 'loading', count: 5 }), { tone: 'wait', value: 'loading…' });
  assert.deepEqual(reading({ state: 'empty', count: 0 }), { tone: 'none', value: 'no records returned' });
  assert.deepEqual(reading({ state: 'zoom-in' }), { tone: 'none', value: 'closer zoom needed' });
  assert.deepEqual(reading({ state: 'unavailable', observedAt: '2026-12-05T16:12:00Z' }), { tone: 'off', value: 'unavailable' }, 'a failed layer never shows a clock');
  assert.deepEqual(reading({ state: 'something-new' }), { tone: 'none', value: 'something-new' }, 'an unknown state is named, not dressed up');

  const layers = [{ id: 'a', label: 'Radar', state: 'dated-frame', observedAt: '2026-12-05T16:12:00Z', product: 'radar' }, { id: 'b', label: 'Alerts', state: 'records', count: 7 }, { id: 'c', label: 'Gauges', state: 'loading' }, { id: 'd', label: 'Fires', state: 'empty', count: 0 }, { id: 'e', label: 'Smoke', state: 'unavailable' }, { id: 'f', label: 'Off', state: 'hidden' }];
  let tree = facts({ record: { total: 10, mapped: 4 }, most: 40, layers, state: 'ready', scene: '2D map' });
  assert.equal(tree.props.className, 'focus-glance');
  assert.equal(text(findNode(part(tree, 'focus-record'), node => node.type === 'p')), 'In the catalogue10 collections4 with geometry');
  assert.deepEqual({ ...part(tree, 'focus-ticks').props.style }, { '--slots': 40, '--total': .25, '--mapped': .1 }, 'one mark per collection, on the fullest topic\'s scale');
  assert.equal(part(tree, 'focus-ticks').props['aria-hidden'], 'true');
  assert.equal(part(tree, 'focus-now').props['data-state'], 'layers');
  assert.deepEqual({ ...part(tree, 'focus-now').props.style }, { '--rows': 5 });
  assert.equal(text(findNode(part(tree, 'focus-now'), node => node.type === 'p')), 'On the map now2 of 5 showing', 'hidden layers are not counted; only showing layers count');
  assert.deepEqual(every(tree, node => node.type === 'li').map(row => row.props.title).slice(0, 2), ['Radar: scan 10:12 AM CST', 'Alerts: 7 records returned'], 'a shortened label keeps its full reading');
  assert.deepEqual(rows(tree), [['on', 'Radar', 'scan 10:12 AM CST'], ['on', 'Alerts', '7 records returned'], ['wait', 'Gauges', 'loading…'], ['none', 'Fires', 'no records returned'], ['off', 'Smoke', 'unavailable']]);

  // A topic with nothing filed under it shows no record line rather than a row of zeroes.
  tree = facts({ record: { total: 0, mapped: 0 }, most: 40, layers: [], state: 'ready', scene: '3D terrain' });
  assert.equal(part(tree, 'focus-record'), undefined);
  assert.equal(part(tree, 'focus-now').props['data-state'], 'view');
  assert.equal(text(part(tree, 'focus-now')), 'View3D terrain', 'a map with no starter layers names its view instead of a count');
  // Marks never overrun the scale, and never show more mapped than filed.
  tree = facts({ record: { total: 50, mapped: 60 }, most: 40, layers: null, scene: '2D map' });
  assert.deepEqual({ ...part(tree, 'focus-ticks').props.style }, { '--slots': 50, '--total': 1, '--mapped': 1 });
  assert.equal(text(findNode(part(tree, 'focus-record'), node => node.type === 'p')), 'In the catalogue50 collections50 with geometry');
  assert.equal(text(facts({ record: { total: 1, mapped: 0 }, most: 40, layers: null }).props.children[0]), 'In the catalogue1 collection');
  // Nothing is reported before the preview map answers, and a failed map is said plainly.
  assert.equal(part(tree, 'focus-now').props['data-state'], 'waiting');
  assert.equal(text(part(tree, 'focus-now')), 'On the map nowreading the map…');
  // While the map is read, each declared layer holds a row that reports nothing; the room never changes.
  tree = facts({ record: null, layers: null, state: 'loading', expect: 3, scene: '2D map' });
  const held = every(tree, node => node.type === 'li');
  assert.equal(held.length, 3); assert.ok(held.every(row => row.props['data-pending'] === '' && row.props['data-tone'] === 'wait' && text(row) === 'loading…'));
  assert.equal(findNode(tree, node => node.type === 'ul').props['aria-hidden'], 'true', 'placeholders are not announced as layers');
  assert.deepEqual({ ...part(tree, 'focus-now').props.style }, { '--rows': 3 });
  assert.deepEqual({ ...part(facts({ record: null, layers: layers.slice(0, 2), state: 'ready', expect: 3 }), 'focus-now').props.style }, { '--rows': 3 }, 'the held room is kept when fewer layers report');
  tree = facts({ record: null, layers: null, state: 'unavailable', expect: 3 });
  assert.equal(every(tree, node => node.type === 'li').length, 0, 'a failed map shows no placeholder rows');
  assert.deepEqual({ ...part(tree, 'focus-now').props.style }, { '--rows': 3 });
  assert.equal(rows(facts({ record: null, layers, state: 'loading' })).length, 0, 'layers from a map that is not ready are not shown');
  tree = facts({ record: null, layers: null, state: 'unavailable', scene: 'Globe' });
  assert.equal(part(tree, 'focus-now').props['data-state'], 'unavailable');
  assert.equal(text(part(tree, 'focus-now')), 'On the map nowmap preview unavailable');
  assert.equal(part(tree, 'focus-record'), undefined, 'no record, no record line');

  // The airspace preview reports its edition; one that is not current is not shown as current.
  const plane = (aviation, extra = []) => rows(facts({ record: null, layers: extra, aviation, state: 'ready', scene: '3D map' }));
  assert.deepEqual(plane({ state: 'ready', edition: { state: 'CURRENT' }, cycle: '2026-11-26', volumes: 61 }), [['on', 'FAA airspace', 'current edition · NASR 2026-11-26']]);
  assert.deepEqual(plane({ state: 'ready', edition: { state: 'EXPIRED' }, cycle: '2026-10-01', volumes: 61 }), [['aged', 'FAA airspace', 'expired edition · NASR 2026-10-01']]);
  const count = aviation => text(findNode(part(facts({ record: null, layers: [], aviation, state: 'ready' }), 'focus-now'), node => node.type === 'p'));
  assert.equal(count({ state: 'ready', edition: { state: 'EXPIRED' }, cycle: '2026-10-01' }), 'On the map now1 of 1 showing', 'an aged edition is drawn, so it counts, but it is marked');
  assert.equal(count({ state: 'unavailable' }), 'On the map now0 of 1 showing');
  assert.deepEqual(plane({ state: 'loading' }), [['wait', 'FAA airspace', 'loading…']]);
  assert.deepEqual(plane({ state: 'unavailable' }), [['off', 'FAA airspace', 'unavailable']]);
  assert.deepEqual(plane({ state: 'hidden' }), []);
  assert.deepEqual(plane(null, [layers[1]]), [['on', 'Alerts', '7 records returned']]);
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
