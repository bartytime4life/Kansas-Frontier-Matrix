import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Execute both committed callbacks. This models CDP's next interaction racing
// a queued page frame; native Chrome still owns rendered/hit-tested acceptance.
async function initializer(path, name, kind) {
  const text = await readFile(new URL(path, import.meta.url), 'utf8');
  const ast = ts.createSourceFile(path, text, ts.ScriptTarget.ES2022, true, kind);
  const found = [];
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === name) found.push(node.initializer);
    ts.forEachChild(node, visit);
  }
  visit(ast); assert.equal(found.length, 1, 'one actual callback: ' + name);
  let value = found[0];
  if (ts.isCallExpression(value) && value.expression.getText(ast) === 'useCallback') value = value.arguments[0];
  return value.getText(ast);
}
const openSource = await initializer('../app/page.tsx', 'openSourceStatus', ts.ScriptKind.TSX);
const journeySource = await initializer('./evidence-drawer-continuity.browser.mjs', 'sourceStatus', ts.ScriptKind.JS);
function execute(text, context) {
  const compiled = ts.transpileModule(`return (${text});`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return new Function(...Object.keys(context), compiled)(...Object.values(context));
}

function harness({ immediate = false, precedingFrames = 0, backPresent = true, diverted = false } = {}) {
  let leftOpen = false, mounted = false;
  const frames = [], clicks = [], report = { focusHandoffs: [] };
  const document = { activeElement: null };
  class Element {
    constructor(label) { this.label = label; }
    focus() { document.activeElement = this; }
    closest() { return null; }
    getAttribute(name) { return name === 'aria-label' ? this.label : null; }
  }
  const map = new Element('Map'), layers = new Element('Layers'), sourceSwitch = new Element('Source status');
  const back = new Element('Back to layers'), refresh = new Element('Refresh selected sources'), elsewhere = new Element('Other control');
  document.activeElement = map;
  const panel = { querySelector(selector) {
    assert.equal(selector, '[aria-label="Back to layers"]');
    return backPresent ? back : null;
  } };
  document.querySelector = selector => {
    if (selector === '.layer-panel') return { getAttribute: () => String(!leftOpen) };
    if (selector === '#map-source-status') return mounted ? panel : null;
    if (selector === '#map-source-status [aria-label="Back to layers"]') return mounted && backPresent ? back : null;
    throw new Error('Unexpected query: ' + selector);
  };
  const sourceStatusPanelRef = { current: null };
  const noOp = () => {};
  const open = execute(openSource, {
    document, HTMLElement: Element, sourceStatusPanelRef, mapContainerRef: { current: map },
    sourceStatusReturnPendingRef: { current: false }, sourceStatusReturnRef: { current: null }, leftPanelReturnRef: { current: null },
    markExplorerNavigation: noOp, setPrimaryWorkspace: noOp, setGuideOpen: noOp, setMapUtilityOpen: noOp,
    setRightOpen: noOp, setScenePanelOpen: noOp, setLeftPanelMode: noOp, setSourceStatusScope: noOp,
    setSourceStatusOpen(value) { mounted = value; sourceStatusPanelRef.current = value ? panel : null; },
    setLeftOpen(value) { leftOpen = value; },
    window: { requestAnimationFrame(callback) {
      const frame = () => { callback(); if (diverted) elsewhere.focus(); };
      if (immediate) frame();
      else { for (let i = 0; i < precedingFrames; i++) frames.push(noOp); frames.push(frame); }
    } },
  });
  const evaluate = expression => execute(expression, { document })();
  const p = {
    async evaluate(expression) { return execute(`() => (${expression})`, { document })(); },
    async wait(expression, label) {
      // Match the real wait's predicate-first behavior. A mounted panel can
      // satisfy the old helper before the pending frame has moved focus.
      while (!evaluate(`() => Boolean(${expression})`)) {
        if (!frames.length) throw new Error('Wait cannot settle: ' + label);
        frames.shift()();
      }
    },
  };
  const sourceStatus = execute(journeySource, { p, report, async enter(selector) {
    clicks.push(selector);
    if (selector === '.map-dock-actions > button:nth-child(2)') { layers.focus(); leftOpen = true; }
    else if (selector === '.layer-source-switch > button:last-child') { sourceSwitch.focus(); open(sourceSwitch); }
    else throw new Error('Unexpected native target: ' + selector);
  } });
  return { sourceStatus, document, refresh, back, report, clicks,
    flushFrames() { while (frames.length) frames.shift()(); } };
}

for (const precedingFrames of [0, 3]) {
  test(`source-status handoff settles before the next refresh focus (${precedingFrames} preceding frames)`, async () => {
    const h = harness({ precedingFrames });
    await h.sourceStatus();
    h.refresh.focus(); h.flushFrames();
    assert.equal(h.document.activeElement, h.refresh, 'the page handoff must not steal the next native target');
    assert.equal(h.clicks.length, 2, 'do not repeat activation to hide the race');
  });
}

test('an already completed source-status handoff permits the next native interaction', async () => {
  const h = harness({ immediate: true });
  await h.sourceStatus(); h.refresh.focus(); h.flushFrames();
  assert.equal(h.document.activeElement, h.refresh);
});

for (const [name, options] of [['missing return control', { backPresent: false }], ['diverted focus', { diverted: true }]]) {
  test(`source-status journey refuses to continue with ${name}`, async () => {
    const h = harness(options);
    await assert.rejects(h.sourceStatus(), /Wait cannot settle:/);
  });
}
