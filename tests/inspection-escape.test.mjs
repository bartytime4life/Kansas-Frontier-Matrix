import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const page = await readFile('app/page.tsx', 'utf8');
const tree = ts.createSourceFile('page.tsx', page, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
let callback;
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(tree) === 'handleEscape') callback = node.initializer.getText(tree);
  ts.forEachChild(node, visit);
}
visit(tree);
assert.ok(callback, 'execute the actual page-level Escape handler');
const code = ts.transpileModule(`return (${callback});`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

function escape(overrides = {}, event = {}) {
  const calls = [];
  const context = { sourceStatusOpen: true, leftOpen: false, rightOpen: true,
    repositoryOpen: false, qwenOpen: false, mapContextOpen: false, helpOpen: false, mapUtilityOpen: false,
    workspaceDetailsRef: { current: null }, measureModeRef: { current: null }, liveDockVisible: false,
    glmFlashesEnabled: false, isCompact: false, layerPanelIsModal: false, guideOpen: false,
    closeSourceStatus: () => calls.push('source-status'), closeRightPanel: () => calls.push('evidence'),
    closeQwenCompanion: () => calls.push('chat'), closeLeftPanel: () => calls.push('layers'), ...overrides };
  const handler = new Function(...Object.keys(context), code)(...Object.values(context));
  handler({ key: 'Escape', defaultPrevented: false, target: { closest: () => null }, ...event });
  return calls;
}

test('remembered source status in closed Layers cannot consume the Evidence Drawer Escape', () => {
  assert.deepEqual(escape(), ['evidence']);
});
test('hidden source status cannot consume Chat Escape or act with no panel open', () => {
  assert.deepEqual(escape({ qwenOpen: true, rightOpen: false }), ['chat']);
  assert.deepEqual(escape({ rightOpen: false }), []);
});
test('visible source status keeps its Back-to-layers Escape behavior', () => {
  assert.deepEqual(escape({ leftOpen: true, rightOpen: false }), ['source-status']);
});
test('handled keys and a header popover keep their own Escape ownership', () => {
  assert.deepEqual(escape({}, { defaultPrevented: true }), []);
  assert.deepEqual(escape({}, { key: 'Enter' }), []);
  assert.deepEqual(escape({}, { target: { closest: () => ({}) } }), []);
});
