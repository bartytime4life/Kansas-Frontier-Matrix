import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { bridgeLegacy, createEngine } from '../app/labs/newspaper-pulse/cohort-v2.mjs';

test('every legacy word/page membership survives the bridge, not only starter words', () => {
  const bytes = readFileSync(new URL('../app/labs/newspaper-pulse/reflector-cohort.json', import.meta.url));
  const snapshotSha256 = createHash('sha256').update(bytes).digest('hex');
  assert.equal(snapshotSha256, 'e7fd8db60fcae4b299fed36285c3ae9f5eb3e14ed8101f65685870a7683e2479');
  const old = JSON.parse(bytes);
  const { corpus, policies } = bridgeLegacy(old, { snapshotSha256, sourceRevision: '75378d253f7676a0a5a470aa0ab7ab4fac402d0f' });
  const engine = createEngine(corpus, policies);
  const oldIds = old.issues.flatMap(i => i.pages.map(p => `${old.lccn}/${i.date}/ed-${i.edition}/seq-${p.number}`));
  let memberships = 0;
  for (const [word, mask] of Object.entries(old.index)) {
    const expected = [];
    let remaining = BigInt(mask);
    for (let ordinal = 0; ordinal < oldIds.length; ordinal++) {
      if (remaining % 2n === 1n) expected.push(oldIds[ordinal]);
      remaining /= 2n;
    }
    assert.equal(remaining, 0n);
    assert.deepEqual(engine.lookup(word), expected.sort(), word);
    memberships += expected.length;
  }
  assert.equal(Object.keys(old.index).length, 20812);
  assert.equal(memberships, 42678);
  assert.equal(engine.coverage.postings, memberships);
  assert.deepEqual(corpus.issues.map(i => i.inventorySha256), old.issues.map(i => i.inventorySha256));
  assert.deepEqual(new Set(corpus.pages.map(p => p.ocrSha256)), new Set(old.issues.flatMap(i => i.pages.map(p => p.ocrSha256))));
});
