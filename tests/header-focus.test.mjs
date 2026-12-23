import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const page = await readFile("app/page.tsx", "utf8");
const ast = ts.createSourceFile("page.tsx", page, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
let callback;
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(ast) === "closeHeaderOverflow") callback = node.initializer.arguments[0].getText(ast);
  ts.forEachChild(node, visit);
}
visit(ast);
assert.ok(callback, "execute the page's actual menu-close callback");
const code = ts.transpileModule(`const close = ${callback}; return close;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

function harness() {
  const body = {}, action = {}, shareAction = {}, heading = {}, dialogControl = {}, canvas = {};
  const document = { body, activeElement: action }, timers = [];
  const focusCalls = [];
  const summary = { focus(options) { assert.deepEqual(options, { preventScroll: true }); focusCalls.push('summary'); document.activeElement = summary; } };
  const menu = { open: true, isConnected: true, removeAttribute(name) { assert.equal(name, "open"); this.open = false; }, querySelector(selector) { assert.equal(selector, "summary"); return summary; }, contains(element) { return element === action || element === shareAction || element === summary; } };
  action.closest = selector => { assert.equal(selector, "details"); return menu; };
  shareAction.closest = action.closest;
  const close = new Function("document", "window", "headerOverflowReturnRef", code)(document, { setTimeout(fn, delay) { assert.equal(delay, 0); timers.push(fn); } }, {current:0});
  return { body, action, shareAction, heading, dialogControl, canvas, document, summary, menu, close, focusCalls, flushNext() { timers.shift()?.(); }, flush() { timers.splice(0).forEach(fn => fn()); } };
}

test("a delayed Reports close cannot steal the newly focused Share action after More reopens", () => {
  const h = harness(); h.close(h.action);
  h.menu.open = true; h.document.activeElement = h.shareAction; h.flush();
  assert.equal(h.document.activeElement, h.shareAction, "native Enter must still reach the selected Share action");
  assert.deepEqual(h.focusCalls, []);
});

test("an earlier close cannot move focus to More while the reopened menu is waiting for focus", () => {
  const h = harness(); h.close(h.action);
  h.menu.open = true; h.document.activeElement = h.body; h.flush();
  assert.equal(h.document.activeElement, h.body); assert.deepEqual(h.focusCalls, []);
});

test("a newer panel handoff cancels the older header focus return even before its target mounts", () => {
  const h = harness(); h.close(h.action);
  h.menu.open = true; h.document.activeElement = h.shareAction; h.close(h.shareAction, false);
  h.document.activeElement = h.body; h.flush();
  assert.equal(h.document.activeElement, h.body); assert.deepEqual(h.focusCalls, []);
  h.document.activeElement = h.dialogControl; assert.equal(h.document.activeElement, h.dialogControl);
});

test("only the latest header close may restore focus after two rapid actions", () => {
  const h = harness(); h.close(h.action);
  h.menu.open = true; h.document.activeElement = h.shareAction; h.close(h.shareAction);
  h.document.activeElement = h.body; h.flushNext();
  assert.equal(h.document.activeElement, h.body); assert.deepEqual(h.focusCalls, []);
  h.flush(); assert.equal(h.document.activeElement, h.summary); assert.deepEqual(h.focusCalls, ['summary']);
});

test("closing More preserves a workspace heading that takes focus before the menu timer", () => {
  const h = harness(); h.close(h.action); assert.equal(h.menu.open, false);
  h.document.activeElement = h.heading; h.flush();
  assert.equal(h.document.activeElement, h.heading);
});

test("closing Map preserves a compact dialog's initial control and a map handoff", () => {
  for (const target of ["dialogControl", "canvas"]) {
    const h = harness(); h.close(h.action); h.document.activeElement = h[target]; h.flush();
    assert.equal(h.document.activeElement, h[target]);
  }
});

test("an action that leaves focus in the closed menu or on body still returns to its summary", () => {
  for (const target of ["action", "body"]) {
    const h = harness(); h.close(h.action); h.document.activeElement = h[target]; h.flush();
    assert.equal(h.document.activeElement, h.summary);
  }
});

test("a later user focus move is not overridden by delayed menu cleanup", () => {
  const h = harness(); h.close(h.action); const chosen = {}; h.document.activeElement = chosen; h.flush();
  assert.equal(h.document.activeElement, chosen);
});


test("panel actions explicitly leave focus restoration to the destination", () => {
  const h = harness(); h.close(h.action, false); assert.equal(h.menu.open, false);
  h.document.activeElement = h.body; h.flush(); assert.equal(h.document.activeElement, h.body);
});

test("opening Chat dismisses the welcome and focuses the requested composer without changing evidence", () => {
  let openCallback;
  function find(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === "openQwenCompanion") openCallback = node.initializer.arguments[0].getText(ast);
    ts.forEachChild(node, find);
  }
  find(ast);
  const code = ts.transpileModule(`return ${openCallback};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const compact of [false, true]) {
    const state = {}, timers = [], trigger = {}, composer = {}, close = {};
    const context = { qwenReturnRef:{current:null}, document:{activeElement:trigger}, HTMLElement:class {}, isCompact:compact,
      globalSearchInputRef:{current:{focus:()=>{state.focus=composer;}}}, qwenPanelRef:{current:{querySelector:()=>({focus:()=>{state.focus=close;}})}},
      setPrimaryWorkspace:value=>{state.workspace=value;}, setGuideOpen:value=>{state.guide=value;}, setWelcomeSourcesOpen:value=>{state.sources=value;},
      setQwenOpen:value=>{state.chat=value;}, setChatLayoutSuspended(){}, setHelpOpen(){}, dismissMapUtilityWithoutFocus(){},
      setLeftOpen(){}, setRightOpen(){}, setTimelineOpen(){}, window:{setTimeout:fn=>timers.push(fn)},
    };
    const open = new Function(...Object.keys(context), code)(...Object.values(context));
    open(trigger,"composer"); timers.splice(0).forEach(fn=>fn());
    assert.deepEqual(state,{workspace:"map",guide:false,sources:false,chat:true,focus:composer});
    assert.equal(context.qwenReturnRef.current,trigger,"close can return to the same header trigger");
  }
});
