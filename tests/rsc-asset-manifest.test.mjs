import test from 'node:test';
import assert from 'node:assert/strict';
import {stat} from 'node:fs/promises';

const clientRoot = new URL('../dist/client/', import.meta.url);
const {default: manifest} = await import('../dist/server/ssr/__vite_rsc_assets_manifest.js');
const references = Object.values(manifest.clientReferenceDeps);
const resources = [...references, ...Object.values(manifest.serverResources)];

test('production RSC preload scripts and styles exist in the client output', async () => {
  assert.ok(references.length > 0, 'the build must contain client references');
  const scripts = new Set(resources.flatMap(resource => resource.js));
  const styles = new Set(resources.flatMap(resource => resource.css));
  assert.ok(scripts.size > 0, 'the manifest must retain JavaScript dependencies');
  assert.ok(styles.size > 0, 'the manifest must retain extracted styles');
  const missing = [];
  for (const asset of new Set([...scripts, ...styles])) {
    assert.match(asset, /^\/assets\/[^/]+\.(?:js|css)$/, 'expected a local built asset');
    try {
      assert.ok((await stat(new URL(asset.slice(1), clientRoot))).isFile(), asset);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      missing.push(asset);
    }
  }
  assert.deepEqual(missing, [], 'RSC preloads must not name JavaScript placeholders removed during CSS extraction');
});

test('record lab client references retain their extracted stylesheet', () => {
  const recordLab = references.filter(reference => reference.js.some(asset => /^\/assets\/record-lab-[^/]+\.js$/.test(asset)));
  assert.ok(recordLab.length > 0, 'the record lab must retain its client implementation');
  for (const reference of recordLab) {
    assert.ok(reference.css.some(asset => /^\/assets\/record-lab-[^/]+\.css$/.test(asset)), 'record lab styles must survive pure-CSS JavaScript removal');
  }
});
