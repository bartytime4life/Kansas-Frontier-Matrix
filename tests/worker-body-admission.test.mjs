import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { setImmediate } from 'node:timers/promises';
import { createHomeRelay, RELAY_LIMITS } from '../server/home-relay.mjs';
import { REQUEST_BODY_LIMITS } from '../server/request-body-budget.mjs';
import { handlePipeline } from '../server/pipeline-handler.mjs';
import { signRequest as signWorker } from '../scripts/home-inference/signature.mjs';
import { signRequest as signPipeline } from '../server/pipeline-auth.mjs';

const origin = 'https://kansasfrontiermatrix.com', workerSecret = randomBytes(32);
const makeRelay = options => createHomeRelay({ keyId: 'gateway-test', secret: randomBytes(32),
  worker: { keyId: 'worker-test', secret: workerSecret }, diagnostic: () => {}, ...options });
const workerRequest = (body, { path = '/api/home-worker/v1/status', headers = {}, signal } = {}) => new Request(origin + path,
  { method: 'POST', body, headers, signal, duplex: 'half' });
const signedStatus = () => {
  const path = '/api/home-worker/v1/status', body = '{}';
  return workerRequest(body, { headers: signWorker({ keyId: 'worker-test', secret: workerSecret, method: 'POST', path, body }) });
};
function streamRequest({ headers, signal, neverCancel = false } = {}) {
  let controller, canceled = false, reads = 0;
  const body = new ReadableStream({ start(value) { controller = value; }, pull() { reads++; },
    cancel() { canceled = true; if (neverCancel) return new Promise(() => {}); },
  }, { highWaterMark: 0 });
  return { request: workerRequest(body, { headers, signal }), close: () => controller.close(),
    get canceled() { return canceled; }, get reads() { return reads; } };
}

test('both relays and the pipeline share body admission while signatures and replays stay enforced', async () => {
  const a = makeRelay(), b = makeRelay({ workerPrefix: '/api/local-data-worker/v1' });
  const streams = Array.from({ length: REQUEST_BODY_LIMITS.readers }, () => streamRequest());
  const held = streams.map((item, i) => i % 2
    ? b.handler(new Request(origin + '/api/local-data-worker/v1/status', item.request))
    : a.handler(item.request));
  try {
    const extra = streamRequest(), refused = await a.handler(extra.request);
    assert.equal(refused.status, 503); assert.equal(refused.headers.get('retry-after'), '2');
    assert.deepEqual(await refused.json(), { reasonCode: 'REQUEST_BODY_BUSY' });
    assert.equal(extra.reads, 0); assert.equal(extra.canceled, true);
    const blocked = await handlePipeline(new Request(origin + '/api/pipeline/v1/heartbeat', { method: 'POST', body: '{}' }),
      { store: {}, environment: { KFM_PIPELINE_ENABLED: 'true', KFM_RUNTIME_ROLE: 'published' } });
    assert.equal(blocked.status, 503); assert.equal(blocked.headers.get('retry-after'), '2');
    assert.deepEqual(await blocked.json(), { error: 'REQUEST_BODY_BUSY' });
  } finally { streams.forEach(item => item.close()); await Promise.all(held); }
  assert.equal((await a.handler(signedStatus())).status, 200);
  const signed = signedStatus(), replay = signed.clone();
  assert.equal((await a.handler(signed)).status, 200);
  assert.equal((await a.handler(replay)).status, 401);
  const secret = randomBytes(32).toString('hex'), body = '{"state":"idle"}', path = '/api/pipeline/v1/heartbeat';
  const headers = signPipeline({ secret, method: 'POST', path, body });
  let claimed = false;
  const store = { async claimNonce() { if (claimed) return false; claimed = true; return true; }, async heartbeat() { return { received: true }; } };
  const options = { store, environment: { KFM_PIPELINE_ENABLED: 'true', KFM_RUNTIME_ROLE: 'published', KFM_PIPELINE_WORKER_SECRET: secret } };
  const send = () => handlePipeline(new Request(origin + path, { method: 'POST', headers, body }), options);
  assert.equal((await send()).status, 200); assert.equal((await send()).status, 401);
});

test('declared and actual oversized worker bodies are canceled and do not retain admission', async () => {
  const relay = makeRelay({ limits: { ...RELAY_LIMITS, requestBytes: 64 } });
  const declared = streamRequest({ headers: { 'content-length': '65' } });
  assert.equal((await relay.handler(declared.request)).status, 413);
  assert.equal(declared.reads, 0); assert.equal(declared.canceled, true);
  let canceled = false;
  const oversized = workerRequest(new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(65)); }, cancel() { canceled = true; },
  }));
  assert.equal((await relay.handler(oversized)).status, 413);
  assert.equal(canceled, true); assert.equal(oversized.body.locked, false);
  assert.equal((await relay.handler(workerRequest('{}', { headers: { 'content-length': '3' } }))).status, 400);
  assert.equal((await relay.handler(signedStatus())).status, 200);
});

test('timeouts release every body slot without waiting for stream cancellation', { timeout: 2000 }, async () => {
  const relay = makeRelay({ limits: { ...RELAY_LIMITS, bodyMs: 20 } });
  const items = Array.from({ length: REQUEST_BODY_LIMITS.readers }, () => streamRequest({ neverCancel: true }));
  const responses = await Promise.all(items.map(item => relay.handler(item.request)));
  assert.ok(responses.every(response => response.status === 400));
  assert.ok(items.every(item => item.canceled && !item.request.body.locked));
  assert.equal((await relay.handler(signedStatus())).status, 200);
});

test('disconnecting a worker upload releases its reader immediately', { timeout: 2000 }, async () => {
  const relay = makeRelay(), abort = new AbortController(), item = streamRequest({ signal: abort.signal });
  const pending = relay.handler(item.request);
  await setImmediate(); abort.abort();
  assert.equal((await pending).status, 400); assert.equal(item.canceled, true);
  assert.equal(item.request.body.locked, false);
  assert.equal((await relay.handler(signedStatus())).status, 200);
});

test('pipeline overflow and disconnects cancel body reads before any signature or store operation', { timeout: 2000 }, async () => {
  const environment = { KFM_PIPELINE_ENABLED: 'true', KFM_RUNTIME_ROLE: 'published' };
  const send = request => handlePipeline(request, { store: {}, environment });
  let canceled = false;
  const oversized = new Request(origin + '/api/pipeline/v1/heartbeat', { method: 'POST', duplex: 'half',
    body: new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array(65537)); },
      cancel() { canceled = true; return new Promise(() => {}); } }) });
  const overflow = await send(oversized);
  assert.equal(overflow.status, 413); assert.deepEqual(await overflow.json(), { error: 'BYTE_LIMIT' });
  assert.equal(canceled, true); assert.equal(oversized.body.locked, false);
  const abort = new AbortController(), stalled = streamRequest({ signal: abort.signal });
  const request = new Request(origin + '/api/pipeline/v1/heartbeat', stalled.request);
  const pending = send(request); await setImmediate(); abort.abort();
  const response = await pending;
  assert.equal(response.status, 400); assert.deepEqual(await response.json(), { error: 'BODY_ABORTED' });
  assert.equal(stalled.canceled, true); assert.equal(request.body.locked, false);
});
