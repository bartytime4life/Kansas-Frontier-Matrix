import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness, findNode, settle } from './component-harness.mjs';

const loaderPath = 'app/explorer-panels-loader.tsx';
const parse = async file => ts.createSourceFile(file, await readFile(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

// The CommonJS build of the loader turns import("./explorer-panels") into require.
async function loader(panels) {
  const frames = [];
  const imports = {};
  Object.defineProperty(imports, './explorer-panels', { enumerable: true, get: panels });
  const h = await componentHarness(loaderPath, imports, { window: { requestAnimationFrame: fn => frames.push(fn), cancelAnimationFrame() {} } });
  return { ...h, frames };
}

test('the page takes panels only through the loader, so they stay out of the first download', async () => {
  const [page, list] = [await parse('app/page.tsx'), await parse('app/explorer-panels.ts')];
  const deferred = new Set(list.statements.filter(ts.isExportDeclaration).map(node => node.moduleSpecifier.text));
  assert.ok(deferred.size > 15);
  for (const node of page.statements.filter(ts.isImportDeclaration)) {
    const from = node.moduleSpecifier.text;
    assert.notEqual(from, './explorer-panels');
    if (deferred.has(from)) assert.ok(node.importClause?.isTypeOnly, `${from} must be a type-only import in app/page.tsx`);
  }
});

test('every panel name has a loader', async () => {
  const names = [...(await readFile('app/explorer-panels.ts', 'utf8')).matchAll(/export \{ ([^}]+) \}/g)]
    .flatMap(match => match[1].split(',').map(name => name.replace('default as', '').trim()));
  const h = await loader(() => ({}));
  assert.deepEqual(names.filter(name => typeof h.exports[name] !== 'function'), []);
});

test('a panel is empty until its download lands, then receives its props', async () => {
  const Panel = () => null;
  const h = await loader(() => ({ CropMapInspector: Panel }));
  assert.equal(h.render(h.exports.CropMapInspector, { year: 2024 }), null);
  h.commit(); await settle();
  const node = h.render(h.exports.CropMapInspector, { year: 2025 });
  assert.equal(node.type, Panel);
  assert.equal(node.props.year, 2025);
});

test('a failed download says so and Retry loads the panel', async () => {
  let online = false;
  const Panel = () => null;
  const h = await loader(() => { if (!online) throw new Error('offline'); return { CropMapInspector: Panel }; });
  h.render(h.exports.CropMapInspector, {}); h.commit(); await settle();
  const failure = h.render(h.exports.CropMapInspector, {});
  assert.equal(failure.props.label, 'Crop details');
  const notice = h.render(failure.type, failure.props);
  assert.ok(findNode(notice, node => node.props?.role === 'alert'));
  online = true;
  findNode(notice, node => node.type === 'button').props.onClick();
  h.render(h.exports.CropMapInspector, {}); h.commit(); await settle();
  assert.equal(h.render(h.exports.CropMapInspector, {}).type, Panel);
});

test('an aircraft request made during the download reaches the panel as a change', async () => {
  const h = await loader(() => ({ AviationLayerControl: () => null }));
  const show = count => h.render(h.exports.AviationLayerControl, { showRequest: count, aircraftShowRequest: count, styleReady: true }).props;
  assert.equal(show(0).aircraftShowRequest, 0); h.commit();
  assert.equal(show(1).aircraftShowRequest, 0, 'held while the panel is still downloading'); h.commit(); await settle();
  assert.equal(show(1).aircraftShowRequest, 0, 'the panel mounts with the first number'); h.commit();
  h.frames.shift()();
  assert.equal(show(1).aircraftShowRequest, 1);
  assert.equal(show(1).showRequest, 1);
});
