import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const page = await readFile(process.env.KFM_PAGE_PATH ?? 'app/page.tsx', 'utf8');
const source = ts.createSourceFile('page.tsx', page, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let initializer, mapEntry, toolEntry;
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'closeExplorerGuide') initializer = node.initializer.getText(source);
  if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'runWelcomeMaps') mapEntry = node.initializer.getText(source);
  if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'revealCategoryTool') toolEntry = node.initializer.getText(source);
  ts.forEachChild(node, visit);
}
visit(source);
assert.ok(initializer);
const compiled = ts.transpileModule(`const close = ${initializer};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

function fixture() {
  const callbacks = [], calls = [];
  let shown = true;
  const body = {}, card = { closest: () => true };
  const document = { body, activeElement: card, querySelector(selector) {
    if (selector === '.living-welcome') return shown ? card : null;
    return { focus() { assert.equal(shown, false, 'header must no longer be inert'); calls.push('focus'); } };
  } };
  const close = new Function('document', 'window', 'setGuideOpen', 'setWelcomeSourcesOpen', 'writeExplorerGuideDismissed', 'categoryToolFocusRequestRef', compiled + '\nreturn close;')(
    document, { requestAnimationFrame: fn => callbacks.push(fn) }, value => calls.push(['guide', value]),
    value => calls.push(['sources', value]), value => calls.push(['remember', value]), { current: 0 },
  );
  return { document, close, calls, callbacks, commit() { shown = false; document.activeElement = body; } };
}

test('welcome dismissal restores keyboard focus after the header becomes interactive', () => {
  const f = fixture();
  f.close(true);
  assert.deepEqual(f.calls, [['guide', false], ['sources', false], ['remember', true]]);
  f.commit(); f.callbacks.shift()();
  assert.equal(f.calls.at(-1), 'focus');
});

test('deferred welcome focus preserves a destination action and an immediately reopened guide', () => {
  const f = fixture();
  f.close(false); f.commit();
  f.document.activeElement = { closest: () => null };
  f.callbacks.shift()();
  assert.ok(!f.calls.includes('focus'));
  const reopened = fixture(); reopened.close(false); reopened.callbacks.shift()();
  assert.ok(!reopened.calls.includes('focus'));
});

// Exercise map entry together with dismissal: they used to queue independent
// handoffs, and the unconditional second frame could overwrite a newer choice.
function mapEntryFixture(nested) {
  const frames = [], focused = [], state = { shown: true };
  const body = {}, origin = { closest: () => nested ? null : origin };
  const document = { body, activeElement: origin,
    querySelector(selector) {
      if (selector === '.living-welcome') return state.shown ? origin : null;
      if (selector === '.category-map-dock') return { querySelector: () => tool };
      return guide;
    },
    querySelectorAll() { return [edit]; },
  };
  const control = name => ({ name, closest: () => null, getClientRects: () => [{}], scrollIntoView() {},
    focus(options) { assert.equal(state.shown, false); assert.deepEqual(options, { preventScroll: true }); focused.push(name); document.activeElement = this; },
  });
  const guide = control('guide-trigger'), edit = control('map-topic-edit');
  const tool = control('farm-summary'), capability = control('Layers capability');
  const context = { document, window: { requestAnimationFrame(fn) { frames.push(fn); } },
    normalizeCategoryTopics: topics => topics, OFFICIAL_CONTEXT_PRESENT_FRAME: 2026,
    setGuideOpen: value => { state.shown = value; },
    HTMLElement: Object, categoryMap: () => ({ tools: ['farm-planning'] }),
    categoryToolFocusRequestRef: { current: 0 }, categoryDockReturnRef: { current: null },
    leftPanelRef: { current: { contains: element => element === capability } }, leftPanelReturnRef: { current: guide },
  };
  for (const name of ['openCategoryMap', 'setPrimaryWorkspace', 'setLeftOpen', 'setRightOpen', 'setTimelineOpen',
    'setCategoryDockHidden', 'setInstrumentOpen', 'setLayerCatalogView', 'setPlaying', 'setTemporalMode',
    'commitTemporalFrame', 'dismissMapUtilityWithoutFocus', 'setWelcomeSourcesOpen', 'writeExplorerGuideDismissed',
    'markExplorerNavigation', 'setCategoryToolsOnCurrentMap', 'setUndergroundOpen', 'setOfficialWorkspace', 'setCategoryDockTopic']) context[name] = () => {};
  context.setCategoryDockHidden = value => { state.dockHidden = value; };
  context.openCategoryMap = (topic, topics) => { state.opened = [topic, Array.from(topics)]; state.dockHidden = false; };
  const load = code => new Function(...Object.keys(context), ts.transpileModule(`return (${code});`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText)(...Object.values(context));
  assert.ok(mapEntry, 'execute the actual welcome map entry');
  assert.ok(toolEntry, 'execute the actual category tool entry');
  const open = load(mapEntry), close = load(initializer), reveal = load(toolEntry);
  return { body, document, focused, guide, edit, control, state, tool,
    enter(topics = ['sky']) { open(topics); close(false); document.activeElement = body; },
    openTool() { document.activeElement = capability; reveal('agriculture', 'farm-planning'); document.activeElement = body; },
    nextFrame() { frames.shift()?.(); },
    flush() { while (frames.length) frames.shift()(); },
  };
}

test('welcome map entry focuses Edit topics after card or nested-notes dismissal', () => {
  for (const nested of [false, true]) {
    const h = mapEntryFixture(nested); h.enter();
    assert.deepEqual(h.focused, [], 'the mounted welcome still owns focus until commit');
    h.flush();
    assert.equal(h.document.activeElement, h.edit, 'the intended map-entry destination wins over dismissal fallback');
  }
});

for (const name of ['Layers', 'Chart location', 'guide-trigger']) {
  test(`pending welcome map entry preserves newer ${name} focus`, () => {
    for (const nested of [false, true]) {
      const h = mapEntryFixture(nested); h.enter();
      const newer = name === 'guide-trigger' ? h.guide : h.control(name);
      newer.focus({ preventScroll: true });
      h.flush();
      assert.equal(h.document.activeElement, newer, 'a delayed map handoff must not redirect the next key to Edit topics');
      assert.deepEqual(h.focused, [name]);
    }
  });
}

test('a keyboard choice between queued entry frames is not overwritten by remaining callbacks', () => {
  for (const nested of [false, true]) {
    const h = mapEntryFixture(nested); h.enter(); h.nextFrame();
    const newer = h.control('Chart location'); newer.focus({ preventScroll: true });
    h.flush();
    assert.equal(h.document.activeElement, newer);
  }
});

test('a newer tool owns focus when its Layers capability unmounts before welcome handoffs run', () => {
  for (const nested of [false, true]) {
    const h = mapEntryFixture(nested); h.enter(['agriculture']); h.openTool(); h.flush();
    assert.equal(h.document.activeElement, h.tool, 'temporary body focus during tool commit does not revive older welcome navigation');
    assert.deepEqual(h.focused, ['farm-summary']);
  }
});

test('a deliberate focus move after tool navigation survives all older handoffs', () => {
  const h = mapEntryFixture(false); h.enter(['agriculture']); h.openTool();
  const chosen = h.control('visitor-chosen-control'); chosen.focus({ preventScroll: true }); h.flush();
  assert.equal(h.document.activeElement, chosen);
  assert.deepEqual(h.focused, ['visitor-chosen-control']);
});


test('the actual welcome handoff preserves visible Terrain layer controls and the other categories map-first behavior',()=>{
 for(const topics of [['terrain'],['terrain','water'],['water','terrain'],['sky']]){
  const h=mapEntryFixture(false);h.enter(topics);
  assert.deepEqual(h.state.opened,[topics[0],topics]);
  assert.equal(h.state.dockHidden,topics[0]!=='terrain','only a primary Terrain entry retains its opened layer dock');
  assert.equal(h.state.shown,false,'the welcome is dismissed before using the map controls');
  h.flush();assert.equal(h.document.activeElement,h.edit,'entry retains the existing safe keyboard handoff');
 }
});
