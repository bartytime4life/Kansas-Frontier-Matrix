import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { applyMapLibreDemRetry } from '../scripts/apply-maplibre-dem-retry.mjs';

const recipe = JSON.parse(await readFile('scripts/maplibre-dem-retry.patch.json', 'utf8'));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'kfm-dem-patch-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'package.json'), JSON.stringify({ version: '6.9.0' }));
  for (const file of recipe.files) {
    let original = await readFile(`node_modules/maplibre-gl/${file.path}`, 'utf8');
    // CI builds before its Node suite. Recover pristine fixture bytes from the
    // known patched package and independently require their original digest.
    if (sha256(original) === file.after) for (const change of [...file.replacements].reverse()) {
      original = change.to ? original.replace(change.to, change.from) : original + change.from;
    }
    assert.equal(sha256(original), file.before, 'fixture is the exact upstream file');
    await mkdir(dirname(join(root, file.path)), { recursive: true });
    await writeFile(join(root, file.path), original);
  }
  await writeFile(join(root, 'untouched-worker'), 'worker must remain byte-identical');
  return root;
}

test('the pinned upstream files patch to reviewed bytes and repeated builds are idempotent', async t => {
  const root = await fixture(t);
  const applied = await applyMapLibreDemRetry(root);
  assert.ok(applied.files.every(file => file.state === 'applied'));
  for (const file of recipe.files) assert.equal(sha256(await readFile(join(root, file.path))), file.after);
  const again = await applyMapLibreDemRetry(root);
  assert.ok(again.files.every(file => file.state === 'already-patched'));
  assert.equal(await readFile(join(root, 'untouched-worker'), 'utf8'), 'worker must remain byte-identical');
});

test('an unknown later bundle is rejected before changing an earlier pristine file', async t => {
  const root = await fixture(t), last = recipe.files.at(-1);
  await writeFile(join(root, last.path), 'unrecognized package bytes');
  await assert.rejects(applyMapLibreDemRetry(root), /Unrecognized MapLibre bytes/);
  for (const file of recipe.files.slice(0, -1)) assert.equal(sha256(await readFile(join(root, file.path))), file.before);
  assert.equal(await readFile(join(root, last.path), 'utf8'), 'unrecognized package bytes');
});

test('a dependency version change is held before any file is rewritten', async t => {
  const root = await fixture(t);
  await writeFile(join(root, 'package.json'), JSON.stringify({ version: '6.20.0' }));
  await assert.rejects(applyMapLibreDemRetry(root), /requires 6\.9\.0; found 6\.20\.0/);
  for (const file of recipe.files) assert.equal(sha256(await readFile(join(root, file.path))), file.before);
});

test('a build interrupted after one known file can complete the remaining patch', async t => {
  const root = await fixture(t);
  const other = await fixture(t);
  await applyMapLibreDemRetry(other);
  const first = recipe.files[0];
  await writeFile(join(root, first.path), await readFile(join(other, first.path)));
  const result = await applyMapLibreDemRetry(root);
  assert.deepEqual(result.files.map(file => file.state), ['already-patched', 'applied', 'applied']);
  for (const file of recipe.files) assert.equal(sha256(await readFile(join(root, file.path))), file.after);
});
