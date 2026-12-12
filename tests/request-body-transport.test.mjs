import test from 'node:test';
import assert from 'node:assert/strict';
import { Agent, createServer, request as httpRequest } from 'node:http';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { nodeToWebRequest, sendWebResponse } from 'vinext/server/prod-server';
import { installPublicDelivery } from '../server/browser-headers.mjs';
import { createHomeRelay, RELAY_LIMITS } from '../server/home-relay.mjs';
import { handlePipeline } from '../server/pipeline-handler.mjs';
import { REQUEST_BODY_LIMITS } from '../server/request-body-budget.mjs';

test('unfinished Node uploads receive rejection JSON before their connection closes', { timeout: 5000 }, async t => {
  const relay = bodyMs => createHomeRelay({ keyId: 'test', secret: randomBytes(32),
    worker: { keyId: 'worker', secret: randomBytes(32) }, diagnostic: () => {},
    limits: { ...RELAY_LIMITS, requestBytes: 64, bodyMs } });
  const worker = relay(2000), shortWorker = relay(30);
  let admitted = 0, ready;
  const entered = new Promise(resolve => { ready = resolve; });
  const server = createServer(async (request, response) => {
    const input = nodeToWebRequest(request);
    const canonical = new Request('https://kansasfrontiermatrix.com' + request.url, input);
    const output = request.url.startsWith('/api/pipeline/')
      ? handlePipeline(canonical, { store: {}, environment: { KFM_PIPELINE_ENABLED: 'true', KFM_RUNTIME_ROLE: 'published' } })
      : (request.headers['x-short-timeout'] ? shortWorker : worker).handler(canonical);
    if (request.headers['x-held-upload'] && ++admitted === REQUEST_BODY_LIMITS.readers) ready();
    await sendWebResponse(await output, request, response, false);
  });
  installPublicDelivery(server);
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const agent = new Agent({ keepAlive: true });
  t.after(() => agent.destroy());
  const clients = [];
  t.after(() => clients.forEach(client => client.destroy()));
  const upload = (path, headers = {}, bytes = 'x') => {
    let resolve, reject;
    const result = new Promise((yes, no) => { resolve = yes; reject = no; });
    const client = httpRequest({ host: '127.0.0.1', port: server.address().port, path, method: 'POST', agent, headers }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('error', reject);
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers,
        body: JSON.parse(Buffer.concat(chunks).toString()) }));
    });
    client.on('error', reject); clients.push(client);
    client.write(bytes); // Deliberately leave the upload unfinished.
    return { client, result };
  };
  const held = Array.from({ length: REQUEST_BODY_LIMITS.readers }, () => upload('/api/home-worker/v1/status',
    { 'content-length': '64', 'x-held-upload': '1' }));
  // Observe every held result before cleanup can reject a disconnected client.
  const finished = Promise.allSettled(held.map(item => item.result));
  await entered;
  for (const [path, field] of [['/api/home-worker/v1/status', 'reasonCode'], ['/api/pipeline/v1/heartbeat', 'error']]) {
    const busy = await upload(path, { 'content-length': '64' }).result;
    assert.equal(busy.status, 503); assert.equal(busy.headers['retry-after'], '2');
    assert.equal(busy.headers.connection, 'close'); assert.equal(busy.body[field], 'REQUEST_BODY_BUSY');
  }
  held.forEach(item => item.client.end('x'.repeat(63))); await finished;
  for (const headers of [{ 'content-length': '65' }, {}]) {
    const large = await upload('/api/home-worker/v1/status', headers, 'x'.repeat(65)).result;
    assert.equal(large.status, 413); assert.equal(large.body.reasonCode, 'REQUEST_TOO_LARGE');
    assert.equal(large.headers.connection, 'close');
  }
  const timeout = await upload('/api/home-worker/v1/status', { 'content-length': '64', 'x-short-timeout': '1' }).result;
  assert.equal(timeout.status, 400); assert.equal(timeout.body.reasonCode, 'INVALID_REQUEST');
  const pipeline = await upload('/api/pipeline/v1/heartbeat', {}, 'x'.repeat(65537)).result;
  assert.equal(pipeline.status, 413); assert.equal(pipeline.body.error, 'BYTE_LIMIT');
});
