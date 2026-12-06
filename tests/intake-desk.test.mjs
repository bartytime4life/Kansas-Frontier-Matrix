import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { componentHarness } from './component-harness.mjs';

const compile = async path => ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const url = value => `data:text/javascript;base64,${Buffer.from(value).toString('base64')}`;
test('hosted download routes redirect to source status and advertise no visitor-PC intake service', async t => {
  const features = await import(url(await compile('app/site-features.ts')));
  assert.equal(features.SITE_FEATURES.some(feature => feature.id === 'local-intake-desk'), false,
    'the hosted feature catalog must not advertise a visitor-PC intake service');
  for (const file of ['app/downloads/page.tsx', 'app/earth-engine-downloads/setup/page.tsx']) {
    const redirects = [], redirected = new Error('redirected');
    const h = await componentHarness(file, {
      'next/navigation': { redirect: target => { redirects.push(target); throw redirected; } },
    }, { fetch: () => assert.fail('A hosted compatibility route must not contact the local operator') });
    t.after(() => h.dispose());
    assert.throws(() => h.render(h.exports.default, {}), error => error === redirected);
    assert.deepEqual(redirects, ['/?layers=sources'], file);
  }
});
