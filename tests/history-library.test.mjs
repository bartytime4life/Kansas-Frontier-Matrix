import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { componentHarness, findNode, settle } from './component-harness.mjs';
const moduleAt = async file => import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(await readFile(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64')}`);
const model = await moduleAt('app/history-reader-model.ts');
const chapters = await moduleAt('app/history-chapters.ts');
const text = await readFile('public/history/prentis-1909.txt');
const css = new Proxy({}, { get: (_, key) => String(key) });
const button = (tree, label) => findNode(tree, node => node.type === 'button' && JSON.stringify(node.props.children).includes(label));

test('bundled OCR matches exact source bytes; search is literal and preserves passage identities', async () => {
  assert.equal(text.length, model.OCR_BYTES); assert.equal(createHash('sha256').update(text).digest('hex'), model.OCR_SHA256);
  assert.equal(await model.readHistoryText(new Response(text)), text.toString('utf8'));
  const rows = model.historyParagraphs('Fort Scott\n\nA Kansas town\n\n<script>alert(1)</script>');
  assert.equal(model.searchHistory(rows, 'fort scott')[0].number, 1);
  assert.equal(model.searchHistory(rows, '.*').length, 0);
  assert.equal(model.searchHistory(rows, '<script>')[0].number, 3);
  assert.equal(model.searchHistory(model.historyParagraphs(text.toString('utf8')), 'Topeka').length > 0, true);
});

test('reader rejects truncated, oversized, failed and same-size modified OCR', async () => {
  await assert.rejects(model.readHistoryText(new Response(text.subarray(0, 100))), /incomplete/);
  await assert.rejects(model.readHistoryText(new Response(Buffer.concat([text, Buffer.from('x')]))), /exceeded/);
  const changed = Buffer.from(text); changed[50] ^= 1;
  await assert.rejects(model.readHistoryText(new Response(changed)), /checksum/);
  await assert.rejects(model.readHistoryText(new Response('no', { status: 503 })), /could not/);
});

test('reader retry clears the error before starting another verified fetch', async () => {
  let attempts = 0;
  const responses = [];
  const harness = await componentHarness('app/history/prentis-1909/page.tsx', {
    '../../history-reader-model': model, '../../history-chapters': chapters, '../../downloads/workspace.module.css': css, '../../history.module.css': css,
  }, { fetch: () => { attempts++; return new Promise(resolve => responses.push(resolve)); } });
  const render = () => { const tree = harness.render(harness.exports.default, {}); harness.commit(); return tree; };
  let tree = render();
  assert.equal(attempts, 1);
  responses.shift()(new Response('unavailable', { status: 503 })); await settle();
  tree = render(); assert.ok(findNode(tree, n => n.props?.role === 'alert'));
  button(tree, 'Retry loading').props.onClick();
  tree = render(); assert.equal(attempts, 2);
  assert.equal(findNode(tree, n => n.props?.role === 'alert'), undefined);
  assert.match(findNode(tree, n => n.type === 'output').props.children, /Loading/);
  harness.dispose();
});
