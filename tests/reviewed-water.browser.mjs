import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { platform, release } from 'node:os';
import { sha } from '../server/pipeline-contract.mjs';
import { renderPerformanceFixtures } from './render-performance-browser-fixtures.mjs';
import { createWaterBrowserFixture } from './reviewed-water-browser-fixture.mjs';

const section = 'section[aria-label="Reviewed water snapshot"]';
const map = "window.__kfmRenderDiagnostics?.maps.find(entry=>entry.kind==='explorer'&&!entry.removed)?.map";
const stationA = 'USGS-06892518', stationB = 'USGS-07156900';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, label) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) { if (check()) return; await pause(50); }
  assert.fail(label);
}

export async function reviewedWaterBrowser(t, { browser, pageSession, origin }) {
  const artifacts = process.env.KFM_WATER_UI_ARTIFACTS;
  assert.ok(artifacts, 'retain the bounded native report');
  await mkdir(join(artifacts, 'downloads'), { recursive: true });
  const report = { schema: 'kfm.reviewed-water-browser/v1', completed: false, startedAt: new Date().toISOString(),
    scope: 'Actual anonymous hosted Node application, native controls/download and disposable MySQL release store; synthetic approvals only. Not private Sites/D1/R2, real-USGS replay, independent acceptance or deployment.',
    sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    sourceTree: execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { encoding: 'utf8' }).trim(),
    environment: { node: process.version, platform: platform(), kernel: release(), uid: process.getuid?.() },
    inputs: [], served: [], requests: [], responses: [], downloads: [], failures: [], phases: [], storeComparisons: [] };
  let fixture, p, b, observer, held, holdExport = false;
  try {
    for (const path of ['app/page.tsx', 'app/governed-water-control.tsx', 'app/governed-water.ts', 'app/governed-water-availability.ts',
      'app/governed-water-server.ts', 'app/api/governed/v1/[view]/route.ts', 'app/pipeline-server.ts', 'app/bounded-json.ts',
      'server/start.mjs', 'server/pipeline-store.mjs', 'server/pipeline-schema.sql', 'server/pipeline-contract.mjs',
      'server/database-connection.mjs', 'package.json', 'package-lock.json', 'scripts/build-identity.mjs',
      'tests/explorer-startup.browser.mjs', 'tests/browser-network.mjs', 'tests/browser-interception.mjs',
      'tests/render-performance-browser-fixtures.mjs', 'tests/reviewed-water-browser-fixture.mjs', 'tests/reviewed-water.browser.mjs',
      'tests/fixtures/governed-water/snapshot.json', 'tests/fixtures/governed-water/decision.json', '.github/workflows/reviewed-water-browser.yml']) {
      const bytes = await readFile(path); report.inputs.push({ path, bytes: bytes.length, sha256: sha(bytes) });
    }
    fixture = await createWaterBrowserFixture({ origin, artifacts }); report.fixture = fixture.record;
    report.buildIdentity = await (await fetch(new URL('/api/build', origin))).json();
    assert.equal(report.buildIdentity.sourceCommit, report.sourceCommit);
    assert.equal(report.buildIdentity.commitState, 'CLEAN_CHECKOUT');
    const diagnostics = renderPerformanceFixtures(origin);
    b = await browser(t); report.browser = await b.call('Browser.getVersion');
    await b.call('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: join(artifacts, 'downloads'), eventsEnabled: true });
    observer = message => {
      const value = message.params;
      if (message.method === 'Network.requestWillBeSent' && value.request.url.startsWith(origin.origin + '/api/governed/')) {
        assert.ok(report.requests.length < 128); report.requests.push({ id: value.requestId, url: value.request.url, method: value.request.method });
      }
      if (message.method === 'Network.loadingFailed') report.failures.push({ id: value.requestId, error: value.errorText, cancelled: value.canceled === true, blockedReason: value.blockedReason ?? null });
      if (message.method === 'Browser.downloadWillBegin') report.downloads.push({ guid: value.guid, suggestedFilename: value.suggestedFilename, url: value.url, completed: false });
      if (message.method === 'Browser.downloadProgress' && value.state === 'completed') {
        const download = report.downloads.find(item => item.guid === value.guid);
        assert.ok(download); download.completed = true; download.receivedBytes = value.receivedBytes;
      }
    };
    b.listeners.add(observer);
    p = await pageSession(b, 1280, 800, {
      ...diagnostics,
      async isolate(call, base, options) {
        await diagnostics.isolate(call, base, options);
        await call('Fetch.enable', { patterns: [
          { urlPattern: `${origin.origin}/api/*` }, { urlPattern: `${origin.origin}/assets/maplibre-gl-*.js` },
          { urlPattern: `${origin.origin}/api/governed/v1/*`, requestStage: 'Response' },
        ] });
      },
      async intercept(request, call) {
        const url = new URL(request.request.url);
        if (await diagnostics.intercept(request, async (method, parameters) => {
          if (method === 'Fetch.fulfillRequest') {
            const original = await readFile(`dist/client${url.pathname}`), served = Buffer.from(parameters.body, 'base64');
            report.served.push({ path: url.pathname, originalSha256: sha(original), servedSha256: sha(served), instrumentation: 'existing test-only renderer diagnostics' });
          }
          return call(method, parameters);
        })) return true;
        if (url.origin !== origin.origin || !url.pathname.startsWith('/api/governed/v1/')) return false;
        if (request.responseStatusCode === undefined) { await call('Fetch.continueRequest', { requestId: request.requestId }); return true; }
        const response = await call('Fetch.getResponseBody', { requestId: request.requestId });
        const bytes = Buffer.from(response.body, response.base64Encoded ? 'base64' : 'utf8');
        assert.ok(bytes.length <= 2 * 1024 * 1024 && report.responses.length < 128);
        const headers = Object.fromEntries(request.responseHeaders.map(header => [header.name.toLowerCase(), header.value]));
        assert.match(headers['cache-control'], /no-store/); assert.equal(headers['x-content-type-options'], 'nosniff');
        assert.ok(headers['x-kfm-correlation-id']);
        assert.ok(!bytes.includes('KFM_SYNTHETIC_PRIVATE_WATER_BROWSER'));
        report.responses.push({ url: url.href, status: request.responseStatusCode, headers, bytes: bytes.length, sha256: sha(bytes), text: bytes.toString() });
        if (holdExport && url.pathname.endsWith('/evidence')) {
          holdExport = false; held = request; return true;
        }
        await call('Fetch.continueResponse', { requestId: request.requestId }); return true;
      },
    });
    const native = async (selector, key = 'Enter', code = 'Enter', keyCode = 13) => {
      await p.wait(`!!document.querySelector(${JSON.stringify(selector)})`, 'real control exists: ' + selector);
      await p.evaluate(`(() => { const e=document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({block:'center',behavior:'instant'}); e.focus(); })()`);
      await p.wait(`(() => { const e=document.querySelector(${JSON.stringify(selector)}),target=e.type==='checkbox'?e.closest('label'):e,r=target.getBoundingClientRect();return !e.disabled && document.activeElement===e && !e.closest('[hidden],[inert],[aria-hidden="true"]') && r.width>0 && r.height>0 && target.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)); })()`, 'native input is reachable: ' + selector);
      await p.key(key, code, keyCode);
    };
    const state = async name => {
      const value = await p.evaluate(`(async()=>{const e=document.querySelector(${JSON.stringify(section)}),m=${map},source=m?.getSource('kfm-reviewed-water');return {
        selected:e.querySelector('select')?.value??null,visible:e.querySelector('input').checked,disabled:e.querySelector('input').disabled,
        statuses:[...e.querySelectorAll('[role="status"]')].map(n=>n.textContent),text:e.textContent,
        sourceIds:source?(await source.getData()).features.map(f=>f.id).sort():[],layer:!!m?.getLayer('kfm-reviewed-water-points'),
        exportEnabled:[...e.querySelectorAll('button')].some(n=>n.textContent==='Export selected station with evidence'&&!n.disabled),
        camera:m?{center:m.getCenter().toArray(),zoom:m.getZoom()}:null};})()`);
      report.phases.push({ name, ...value }); return value;
    };
    const compare = async (phase, before) => {
      const after = await fixture.fingerprint(); report.storeComparisons.push({ phase, before, after });
      assert.deepEqual(after, before, 'browser reads leave every disposable store table unchanged: ' + phase);
    };
    const refresh = () => native(`${section} .official-context-option-body > button:first-child`);
    const received = () => p.wait(`document.querySelector(${JSON.stringify(section)})?.textContent.includes('Evidence: Resolved and released')`, 'actual control resolves released evidence');
    const exportButton = `${section} .official-context-option-body > button:last-of-type`;
    const initialStore = await fixture.fingerprint();
    await p.open('/?topics=water&ctx=&l=&c=-98,38.5&z=6&base=civic&motion=off');
    if (!await p.evaluate(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='false'`)) await native('.map-dock-actions > button:nth-child(2)');
    await native('[data-layer-view="official"]');
    await p.evaluate(`document.querySelector('[aria-label="Search map layers"]').focus()`);
    await p.call('Input.insertText', { text: 'Reviewed water' });
    await native(`${section} > details > summary`);
    await p.wait(`document.querySelector(${JSON.stringify(section)})?.textContent.includes('No reviewed water snapshot is active.')`, 'staged synthetic package remains withheld');
    assert.equal((await state('staged-withheld')).disabled, true);
    await compare('staged-withheld', initialStore);

    await fixture.activate(); const approvedStore = await fixture.fingerprint();
    await refresh(); await received();
    await native(`${section} input[type="checkbox"]`, ' ', 'Space', 32);
    await p.wait(`(${map})?.isSourceLoaded('kfm-reviewed-water')`, 'real reviewed-water map source loads');
    const approved = await state('approved-and-visible');
    assert.deepEqual(approved.sourceIds, [stationA, stationB]); assert.equal(approved.visible, true);
    await native(`${section} select`, 'ArrowDown', 'ArrowDown', 40); await p.key('Enter', 'Enter', 13);
    await p.wait(`document.querySelector(${JSON.stringify(section + ' select')})?.value===${JSON.stringify(stationB)}`, 'native station selection changes to station B');
    await received(); await state('station-b-evidence');
    await native(exportButton);
    await until(() => report.downloads.length === 1 && report.downloads[0].completed, 'native export completes');
    const download = report.downloads[0], bytes = await readFile(join(artifacts, 'downloads', download.guid));
    const exported = JSON.parse(bytes);
    assert.equal(download.suggestedFilename, `kfm-reviewed-water-${stationB}.json`);
    assert.equal(exported.observations.data.package_id, fixture.record.packageId);
    assert.equal(exported.evidence.data.package_id, fixture.record.packageId);
    assert.deepEqual(exported.observations.data.observations, fixture.record.observations.filter(row => row.station_id === stationB));
    assert.deepEqual(exported.evidence.data.entries.map(row => row.station_id), [stationB]);
    Object.assign(download, { bytes: bytes.length, sha256: sha(bytes), text: bytes.toString() });
    await compare('approved-selection-export', approvedStore);

    holdExport = true; await native(exportButton);
    await until(() => Boolean(held), 'an actual server evidence response is held before delivery');
    await compare('pending-export', approvedStore);
    await fixture.withdraw(); const withdrawnStore = await fixture.fingerprint();
    await refresh();
    await p.wait(`document.querySelector(${JSON.stringify(section)})?.textContent.includes('No reviewed water snapshot is active.')`, 'refresh reads the actual withdrawn release');
    await until(() => report.failures.some(value => value.id === held.networkId && value.cancelled), 'refresh cancels the superseded export request');
    report.cancelledExport = { networkId: held.networkId, serverResponseStatus: held.responseStatusCode, cancelledAfterRefresh: true };
    try { await p.call('Fetch.continueResponse', { requestId: held.requestId }); }
    catch (error) { assert.match(error.message, /Invalid InterceptionId|Invalid interceptionId|Invalid parameters|No resource with given identifier/); }
    held = null; await pause(250);
    assert.equal(report.downloads.length, 1, 'the superseded response cannot create a second download');
    const withdrawn = await state('withdrawn-export-cancelled');
    assert.equal(withdrawn.visible, true); assert.equal(withdrawn.layer, false); assert.equal(withdrawn.exportEnabled, false);
    await compare('withdrawal-refresh', withdrawnStore);

    for (const [phase, mutate, message] of [
      ['restored', fixture.restore, 'Evidence: Resolved and released'],
      ['corrupt-projection', fixture.corrupt, 'Reviewed water storage is unavailable.'],
      ['recovered-same-package', fixture.restore, 'Evidence: Resolved and released'],
    ]) {
      await mutate(); const before = await fixture.fingerprint(); await refresh();
      await p.wait(`document.querySelector(${JSON.stringify(section)})?.textContent.includes(${JSON.stringify(message)})`, 'actual UI settles: ' + phase);
      if (phase !== 'corrupt-projection') await p.wait(`(${map})?.isSourceLoaded('kfm-reviewed-water')`, 'restored source loads');
      const value = await state(phase); assert.equal(value.visible, true);
      assert.equal(value.layer, phase !== 'corrupt-projection');
      if (phase !== 'corrupt-projection') assert.equal(value.selected, stationB);
      await compare(phase, before);
    }
    const runtime = await p.evaluate(`(() => {const d=window.__kfmRenderDiagnostics;return {pageErrors:d.pageErrors,consoleErrors:d.consoleErrors,mapErrors:d.errors};})()`);
    report.runtime = runtime; assert.deepEqual(runtime.pageErrors, []); assert.deepEqual(runtime.consoleErrors, []);
    assert.equal(report.downloads.length, 1);
    report.completed = true;
  } catch (error) {
    report.error = { name: error.name, message: error.message, stack: error.stack };
    throw error;
  } finally {
    if (held && p) { try { await p.call('Fetch.continueResponse', { requestId: held.requestId }); } catch {} }
    if (p) { try { await p.call('Page.navigate', { url: 'about:blank' }); } catch {} }
    if (b && observer) b.listeners.delete(observer);
    let cleanupError;
    if (fixture) { try { await fixture.cleanup(); } catch (error) { cleanupError = error; report.cleanupError = error.message; report.completed = false; } }
    report.finishedAt = new Date().toISOString();
    const raw = Buffer.from(JSON.stringify(report, null, 2) + '\n');
    await writeFile(join(artifacts, 'report.json'), raw);
    t.diagnostic(`KFM_REVIEWED_WATER_REPORT sha256=${sha(raw)} bytes=${raw.length} completed=${report.completed}`);
    const encoded = raw.toString('base64'), chunks = encoded.match(/.{1,4000}/g) ?? [];
    chunks.forEach((chunk, index) => t.diagnostic(`KFM_REVIEWED_WATER_BASE64 ${index + 1}/${chunks.length} ${chunk}`));
    if (cleanupError) throw cleanupError;
  }
}
