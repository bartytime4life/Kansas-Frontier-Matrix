import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = await readFile(new URL('../app/page.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('page.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const finishMessage = 'Screen measurement finished locally; it is not survey or evidence';

function nodesMatching(predicate, root = ast) {
  const matches = [];
  const visit = node => {
    if (predicate(node)) matches.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return matches;
}

function variable(name) {
  const matches = nodesMatching(node => ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name);
  assert.equal(matches.length, 1, `actual Explorer source declares exactly one ${name}`);
  return matches[0];
}

function isHookCall(node, name) {
  return ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === name;
}

function notificationCode() {
  const timer = variable('toastTimeoutRef'), announce = variable('announce');
  assert.ok(isHookCall(timer.initializer, 'useRef'), 'expiry handle belongs to the actual component ref');
  assert.ok(isHookCall(announce.initializer, 'useCallback'), 'execute the actual announcement callback');
  const effects = nodesMatching(node => isHookCall(node, 'useEffect') && nodesMatching(child => ts.isIdentifier(child) && child.text === 'toastTimeoutRef', node.arguments[0]).length > 0);
  assert.equal(effects.length, 1, 'actual Explorer has one toast-ref lifecycle cleanup effect');
  assert.ok(ts.isArrayLiteralExpression(effects[0].arguments[1]) && effects[0].arguments[1].elements.length === 0, 'toast cleanup follows the mounted component lifetime');
  // Execute only these complete, unchanged source nodes. Hooks, state dispatch
  // and the browser clock are adapted; no announcement/expiry logic is copied.
  return ts.transpileModule([
    `const ${timer.getText(ast)};`,
    `${effects[0].getText(ast)};`,
    `const ${announce.getText(ast)};`,
    'globalThis.notification = { announce, toastTimeoutRef };',
  ].join('\n'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
}

function fakeClock() {
  let now = 0, nextId = 1;
  const pending = new Map();
  return {
    get now() { return now; },
    get pendingCount() { return pending.size; },
    window: {
      setTimeout(callback, delay) {
        const id = nextId++;
        pending.set(id, { at: now + delay, callback });
        return id;
      },
      clearTimeout(id) { pending.delete(id); },
    },
    advanceTo(target) {
      assert.ok(target >= now, 'the fake browser clock only advances');
      while (true) {
        const next = [...pending.entries()].filter(([, timer]) => timer.at <= target).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!next) break;
        const [id, timer] = next;
        pending.delete(id);
        now = timer.at;
        timer.callback();
      }
      now = target;
    },
  };
}

function instance(clock) {
  let toast = '', mounted = true;
  const cleanups = [], writes = [];
  const context = {
    window: clock.window,
    useRef: initial => ({ current: initial }),
    useCallback: callback => callback,
    useEffect(effect) {
      const cleanup = effect();
      assert.equal(typeof cleanup, 'function', 'actual toast effect supplies an unmount cleanup');
      cleanups.push(cleanup);
    },
    setToast(value) {
      toast = typeof value === 'function' ? value(toast) : value;
      writes.push({ at: clock.now, value: toast });
    },
  };
  vm.runInNewContext(notificationCode(), context);
  return {
    announce: context.notification.announce,
    get toast() { return toast; },
    writes,
    unmount() {
      if (!mounted) return;
      mounted = false;
      for (const cleanup of cleanups.toReversed()) cleanup();
    },
  };
}

test('new Finish announcement retains its full lifetime across older Start and point-denial deadlines', () => {
  const clock = fakeClock(), view = instance(clock);
  view.announce('Add two different line points, then finish the profile.');
  clock.advanceTo(2500);
  view.announce('That is the last line point. Move the map or choose a different point before adding another.');
  clock.advanceTo(3500);
  view.announce(finishMessage);
  assert.equal(view.toast, finishMessage);
  assert.equal(clock.pendingCount, 1, 'only the newest announcement owns an expiry');
  clock.advanceTo(3600);
  assert.equal(view.toast, finishMessage, 'the older Start deadline cannot clear Finish');
  clock.advanceTo(6100);
  assert.equal(view.toast, finishMessage, 'the older point-denial deadline cannot clear Finish');
  clock.advanceTo(7099);
  assert.equal(view.toast, finishMessage, 'Finish remains until its own full 3600ms expires');
  clock.advanceTo(7100);
  assert.equal(view.toast, '');
  assert.equal(clock.pendingCount, 0);
});

test('repeating an identical announcement renews its lifetime rather than accepting the older expiry', () => {
  const clock = fakeClock(), view = instance(clock);
  view.announce(finishMessage);
  clock.advanceTo(3500);
  view.announce(finishMessage);
  assert.equal(clock.pendingCount, 1);
  clock.advanceTo(3600);
  assert.equal(view.toast, finishMessage, 'message equality cannot make an older timer current again');
  clock.advanceTo(7099);
  assert.equal(view.toast, finishMessage);
  clock.advanceTo(7100);
  assert.equal(view.toast, '');
  assert.equal(clock.pendingCount, 0);
});

test('unmount cancels only its own pending expiry and cannot clear another fresh Explorer instance', () => {
  const clock = fakeClock(), oldView = instance(clock);
  oldView.announce('Earlier Explorer notice');
  clock.advanceTo(1000);
  const freshView = instance(clock);
  freshView.announce(finishMessage);
  assert.equal(clock.pendingCount, 2, 'independent mounted instances have independent handles');
  const oldWrites = oldView.writes.slice();
  oldView.unmount();
  assert.equal(clock.pendingCount, 1, 'unmount cancels the old instance only');
  assert.deepEqual(oldView.writes, oldWrites, 'cleanup does not dispatch state into the unmounted view');
  clock.advanceTo(3600);
  assert.equal(freshView.toast, finishMessage, 'old instance expiry cannot affect the fresh notice');
  assert.deepEqual(oldView.writes, oldWrites, 'cancelled old expiry never runs after unmount');
  clock.advanceTo(4599);
  assert.equal(freshView.toast, finishMessage);
  clock.advanceTo(4600);
  assert.equal(freshView.toast, '');
  freshView.announce('Fresh pending notice');
  const freshWrites = freshView.writes.slice();
  freshView.unmount();
  assert.equal(clock.pendingCount, 0);
  clock.advanceTo(10000);
  assert.deepEqual(freshView.writes, freshWrites, 'all unmounted handles are cancelled without a delayed state update');
});
