import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/measure-layer-lifecycle.mjs', import.meta.url));
const app = new URL('../app/', import.meta.url);
const pin = async name => createHash('sha256').update(await readFile(new URL(name, app))).digest('hex');
const page = await pin('page.tsx');
const runtime = await pin('map-runtime.ts');
function measure(...pins) {
  // Run outside the project root to check that current sources stay anchored to the script.
  const result = spawnSync(process.execPath, [script, fileURLToPath(app), ...pins],
    { cwd: new URL('./', import.meta.url), encoding: 'utf8', timeout: 30_000 });
  if (result.error) throw result.error;
  return result;
}

test('lifecycle benchmark requires matching pins for both baseline files', () => {
  for (const [pins, reason] of [
    [[], /Usage:/],
    [[page, 'incomplete'], /Usage:/],
    [[runtime, runtime], /SHA-256 mismatch for page\.tsx/],
    [[page, page], /SHA-256 mismatch for map-runtime\.ts/],
  ]) {
    const result = measure(...pins);
    assert.equal(result.status, 1);
    assert.match(result.stderr, reason);
    assert.equal(result.stdout, '');
  }
});

test('identical reviewed lifecycle sources yield the same synthetic counts', () => {
  const result = measure(page, runtime);
  assert.equal(result.status, 0, result.stderr);
  const { before, after, baselineSha256 } = JSON.parse(result.stdout);
  assert.deepEqual(baselineSha256, { 'page.tsx': page, 'map-runtime.ts': runtime });
  for (const sample of [before, after]) {
    assert.equal(sample.dateReads.requests, 2);
    assert.equal(sample.dateReads.finalState, 'empty');
    assert.equal(sample.registry.totalMutations, 200);
  }
});
