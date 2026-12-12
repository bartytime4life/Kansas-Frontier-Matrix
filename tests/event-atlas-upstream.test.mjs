import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setImmediate } from 'node:timers/promises';
import ts from 'typescript';

const source = await readFile(new URL('../app/api/event-atlas/upstream.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { boundedFetch } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
const url = 'https://earthquake.usgs.gov/synthetic-test';
function provider({ status = 200, headers, chunk, neverCancel = false } = {}) {
  let canceled = false;
  const response = new Response(new ReadableStream({
    pull(controller) { if (chunk) controller.enqueue(chunk); },
    cancel() { canceled = true; if (neverCancel) return new Promise(() => {}); },
  }), { status, headers });
  return { response, get canceled() { return canceled; } };
}

test('provider HTTP errors, redirects and declared overflow cancel unread bodies', { timeout: 2000 }, async t => {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  for (const fixture of [provider({ status: 503 }), provider({ status: 302 }), provider({ headers: { 'content-length': '9' }, neverCancel: true })]) {
    let signal;
    globalThis.fetch = async (_url, init) => { assert.equal(init.redirect, 'manual'); signal = init.signal; return fixture.response; };
    await assert.rejects(boundedFetch(url, 8));
    assert.equal(fixture.canceled, true); assert.equal(signal.aborted, true);
    assert.equal(fixture.response.body.locked, false);
  }
});

test('chunked provider overflow is canceled without retaining a stream lock', async t => {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  const fixture = provider({ chunk: new Uint8Array(9) });
  globalThis.fetch = async () => fixture.response;
  await assert.rejects(boundedFetch(url, 8), /response budget/);
  assert.equal(fixture.canceled, true); assert.equal(fixture.response.body.locked, false);
});

test('provider body deadlines and caller cancellation also cover a stalled stream', { timeout: 2000 }, async t => {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  const timed = provider({ neverCancel: true }); globalThis.fetch = async () => timed.response;
  await assert.rejects(boundedFetch(url, 8, { timeoutMs: 20 }), { name: 'AbortError' });
  assert.equal(timed.canceled, true); assert.equal(timed.response.body.locked, false);
  const aborted = provider(), controller = new AbortController(); globalThis.fetch = async () => aborted.response;
  const pending = boundedFetch(url, 8, { signal: controller.signal });
  await setImmediate(); controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(aborted.canceled, true); assert.equal(aborted.response.body.locked, false);
});

test('successful bounded bytes and empty provider responses retain their semantics', async t => {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  const response = new Response('é', { headers: { 'x-source-test': 'preserved' } });
  globalThis.fetch = async () => response;
  const result = await boundedFetch(url, 2);
  assert.equal(result.bytes.length, 2); assert.equal(result.text(), 'é');
  assert.equal(result.headers.get('x-source-test'), 'preserved'); assert.equal(response.body.locked, false);
  globalThis.fetch = async () => new Response(null, { status: 204 });
  assert.equal((await boundedFetch(url, 2)).bytes.length, 0);
});

test('untrusted destinations and already canceled requests make no provider call', async t => {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => assert.fail('must not fetch');
  for (const target of ['https://example.invalid/', 'https://name:secret@earthquake.usgs.gov/', url + '#fragment']) {
    await assert.rejects(boundedFetch(target, 8), /Non-allowlisted/);
  }
  await assert.rejects(boundedFetch(url, 8, { signal: AbortSignal.abort() }), { name: 'AbortError' });
});
