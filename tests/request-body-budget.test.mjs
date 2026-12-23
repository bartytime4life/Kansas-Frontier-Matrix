import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequestBodyBudget, readRequestBody } from '../server/request-body-budget.mjs';

const request = body => new Request('https://site.test/upload', { method: 'POST', body, duplex: 'half' });

test('aggregate byte admission refuses a body before reading and releases capacity after failure', async () => {
  const budget = createRequestBodyBudget({ readers: 3, bytes: 10 });
  let release, canceled = false, pulled = 0, read = false;
  const held = budget.run(request('first'), 6, () => new Promise(resolve => { release = resolve; }));
  const excess = request(new ReadableStream({
    pull() { pulled++; }, cancel() { canceled = true; },
  }, { highWaterMark: 0 }));
  await assert.rejects(budget.run(excess, 5, () => { read = true; }), { code: 'REQUEST_BODY_BUSY' });
  assert.equal(read, false); assert.equal(pulled, 0); assert.equal(canceled, true);
  release('complete'); assert.equal(await held, 'complete');
  await assert.rejects(budget.run(request('bad'), 10, async () => { throw Error('broken read'); }), /broken read/);
  assert.equal(await budget.run(request('next'), 10, async () => 'recovered'), 'recovered');
});

test('reader admission remains bounded even when bodies are small', async () => {
  const budget = createRequestBodyBudget({ readers: 1, bytes: 100 });
  let release;
  const held = budget.run(request('x'), 1, () => new Promise(resolve => { release = resolve; }));
  await assert.rejects(budget.run(request('y'), 1, () => assert.fail('must not start')), { code: 'REQUEST_BODY_BUSY' });
  release(); await held;
  assert.equal(await budget.run(request('z'), 1, async () => 'ready'), 'ready');
});

test('the transport reader times out without waiting on source cancellation and keeps exact bytes', { timeout: 2000 }, async () => {
  let canceled = false;
  const stalled = request(new ReadableStream({ cancel() { canceled = true; return new Promise(() => {}); } }));
  await assert.rejects(readRequestBody(stalled, { maximum: 64, timeoutMs: 20 }), { code: 'BODY_TIMEOUT' });
  assert.equal(canceled, true); assert.equal(stalled.body.locked, false);
  assert.deepEqual(await readRequestBody(request('é'), { maximum: 2, timeoutMs: 100 }), Buffer.from('é'));
});
