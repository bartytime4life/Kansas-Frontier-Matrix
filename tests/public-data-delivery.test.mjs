import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { compressPublicData } from '../scripts/compress-public-data.mjs';
import { installPublicDelivery } from '../server/browser-headers.mjs';

test('large data files gain a Brotli copy that decodes to the same bytes, and nothing else changes', async t => {
  const root = await mkdtemp(join(tmpdir(), 'kfm-data-delivery-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const table = JSON.stringify(Array.from({ length: 400 }, (_, index) => ({ county: 'Ford', year: 1900 + index % 120 })));
  const files = { 'data/table.json': table, 'data/small.json': '{}', 'data/photo.png': table, 'data/source.json.gz': table, 'assets/chunk-12345678.json': table, '.vite/manifest.json': table };
  for (const [name, text] of Object.entries(files)) { await mkdir(join(root, name, '..'), { recursive: true }); await writeFile(join(root, name), text); }
  const result = await compressPublicData(root);
  assert.equal(result.files, 1); assert.ok(result.brotliBytes < result.originalBytes / 5);
  assert.equal(brotliDecompressSync(await readFile(join(root, 'data/table.json.br'))).toString(), table);
  assert.deepEqual((await readdir(join(root, 'data'))).sort(), ['photo.png', 'small.json', 'source.json.gz', 'table.json', 'table.json.br']);
  for (const [name, text] of Object.entries(files)) assert.equal(await readFile(join(root, name), 'utf8'), text, `${name} is unchanged`);
  assert.deepEqual(await compressPublicData(root), result, 'a second build gives the same result');
});

test('only data files named by their own digest may be kept by the browser', async t => {
  const server = createServer((request, response) => {
    const status = request.url.startsWith('/missing') ? 404 : request.headers['if-none-match'] ? 304 : 200;
    response.writeHead(status, { 'Cache-Control': 'no-transform' }); response.end();
  });
  installPublicDelivery(server);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => server.close());
  const cache = async (path, init) => (await fetch(`http://127.0.0.1:${server.address().port}${path}`, init)).headers.get('cache-control');
  const kept = 'public, max-age=31536000, immutable, no-transform';
  assert.equal(await cache('/labs-data/river-memory-62dc90d74ff6a574.json'), kept);
  assert.equal(await cache('/labs-data/river-memory-62dc90d74ff6a574.json', { headers: { 'If-None-Match': 'x' } }), kept);
  assert.equal(await cache('/labs-data/river-memory-62dc90d74ff6a574.json', { method: 'POST' }), 'no-transform');
  for (const path of ['/missing/table-62dc90d74ff6a574.json', '/history/people-events.json', '/data/v1/table.csv', '/api/table-62dc90d74ff6a574.json', '/counties'])
    assert.equal(await cache(path), 'no-transform', path);
});

test('every shipped file with a digest in its name matches that digest', async () => {
  const names = execFileSync('git', ['ls-files', 'public'], { encoding: 'utf8' }).split('\n').filter(name => /-[0-9a-f]{16}\.(?:json|geojson|csv|bin)$/.test(name));
  assert.ok(names.length > 10);
  for (const name of names) assert.ok(createHash('sha256').update(await readFile(name)).digest('hex').startsWith(name.match(/-([0-9a-f]{16})\./)[1]), name);
});
