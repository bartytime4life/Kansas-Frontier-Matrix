import test from 'node:test';
import assert from 'node:assert/strict';
import { waitForTopDocument } from './browser-top-document.mjs';

const href = 'http://127.0.0.1:5182/labs/river-flow';
function rig() {
  const listeners = new Set(), calls = [];
  const send = (method, params, sessionId = 'expected') => {
    for (const listener of listeners) listener({ method, params, sessionId });
  };
  const frame = (url = href, loaderId = 'new', extras = {}) =>
    send('Page.frameNavigated', { frame: { id: 'root', loaderId, url, ...extras } });
  const loaded = (loaderId = 'new', frameId = 'root', sessionId) =>
    send('Page.lifecycleEvent', { frameId, loaderId, name: 'DOMContentLoaded' }, sessionId);
  const wait = (action, timeoutMs = 1000) => waitForTopDocument({
    listeners, sessionId: 'expected', href, action, timeoutMs,
    call: async (method, params) => { calls.push({ method, params }); },
  });
  return { listeners, calls, send, frame, loaded, wait };
}

test('native document wait requires the expected top frame and its own loader', async () => {
  const r = rig();
  let finished = false;
  let actionFinished;
  const started = new Promise(resolve => { actionFinished = resolve; });
  const result = r.wait(() => {
    r.loaded('old');
    r.frame('http://127.0.0.1:5182/labs', 'old');
    r.frame(href, 'iframe', { id: 'child', parentId: 'root' });
    r.loaded('iframe', 'child');
    r.frame();
    r.loaded('new', 'root', 'other-session');
    r.loaded('old');
    actionFinished();
  }).then(frame => { finished = true; return frame; });
  await started;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(finished, false);
  r.loaded();
  assert.deepEqual(await result, { id: 'root', loaderId: 'new', url: href });
  assert.deepEqual(r.calls, [{ method: 'Page.setLifecycleEventsEnabled', params: { enabled: true } }]);
  assert.equal(r.listeners.size, 0);
});

test('a lifecycle event can arrive before its matching frame navigation', async () => {
  const r = rig();
  const frame = await r.wait(() => { r.loaded(); r.frame(); });
  assert.equal(frame.url, href);
  assert.equal(r.listeners.size, 0);
});

test('an old loader or unexpected destination cannot satisfy navigation', async () => {
  const r = rig();
  await assert.rejects(r.wait(() => {
    r.frame();
    r.frame('http://127.0.0.1:5182/labs', 'another');
    r.loaded();
    r.loaded('another');
  }, 20), /Expected top-level document did not reach DOMContentLoaded/);
  assert.equal(r.listeners.size, 0);
});

test('native input errors are surfaced even if a document reached readiness', async () => {
  const r = rig();
  await assert.rejects(r.wait(() => {
    r.frame(); r.loaded(); throw new Error('Native click failed');
  }), /Native click failed/);
  assert.equal(r.listeners.size, 0);
});
