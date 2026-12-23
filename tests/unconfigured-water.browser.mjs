// Actual built Node/Chrome boundary without a pipeline or private Site store.
// This CI-only check accepts no hosted destination or database configuration.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderPerformanceFixtures } from './render-performance-browser-fixtures.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const section = 'section[aria-label="Reviewed water snapshot"]';
const map = "window.__kfmRenderDiagnostics?.maps.find(entry=>entry.kind==='explorer'&&!entry.removed)?.map";

async function until(check, label) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) { if (check()) return; await pause(50); }
  assert.fail(label);
}

function checkNegative(record) {
  assert.equal(record.status, 503);
  assert.match(record.headers['cache-control'], /no-store/);
  assert.equal(record.headers['x-content-type-options'], 'nosniff');
  assert.match(record.headers['x-kfm-correlation-id'], /^[a-f0-9-]{36}$/);
  assert.equal(record.headers['set-cookie'], undefined);
  const value = JSON.parse(record.text), envelope = value.envelope;
  assert.deepEqual(Object.keys(value), ['envelope'], 'no station data or evidence escapes the unavailable store');
  assert.equal(envelope.outcome, 'ERROR');
  assert.equal(envelope.reason_code, 'RELEASE_STORE_UNAVAILABLE');
  assert.equal(envelope.policy_state, 'withheld');
  assert.equal(envelope.freshness, 'unknown');
  assert.deepEqual(envelope.evidence_refs, []);
  const { spec_hash, ...unsigned } = envelope;
  const canonical = JSON.stringify(Object.fromEntries(Object.keys(unsigned).sort().map(key => [key, unsigned[key]])));
  assert.equal(spec_hash, 'sha256:' + sha(canonical));
  assert.ok(!/Cloudflare D1|DB_PASSWORD|stack|node_modules/.test(record.text), 'public errors omit adapter internals');
}

export async function unconfiguredWaterBrowser(t, { browser, pageSession, origin }) {
  assert.equal(process.env.CI, 'true', 'native browser execution belongs in disposable CI');
  assert.equal(process.env.KFM_UNCONFIGURED_WATER_BROWSER, '1');
  assert.equal(origin.origin, 'http://127.0.0.1:5182');
  const artifacts = process.env.KFM_UNCONFIGURED_WATER_ARTIFACTS;
  assert.ok(artifacts, 'retain native report and server log');
  await mkdir(artifacts, { recursive: true });
  const report = { schema: 'kfm.unconfigured-water-browser/v1', completed: false, startedAt: new Date().toISOString(),
    scope: 'Built anonymous Node with pipeline disabled and no D1/R2 or database credentials. Actual negative reads and native retry/reload; no release, stored data, real-USGS packet, live diagnosis or deployment.',
    sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    sourceTree: execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { encoding: 'utf8' }).trim(),
    node: process.version, configuration: { pipelineEnabled: false, inheritedRuntimeCredentials: false, database: false },
    inputs: [], served: [], responses: [], phases: [], downloads: [], correlations: [] };
  let child, p, b, observer, runtime = '';
  try {
    for (const path of ['app/page.tsx', 'app/governed-water-control.tsx', 'app/governed-water.ts', 'app/governed-water-availability.ts',
      'app/governed-water-server.ts', 'app/api/governed/v1/[view]/route.ts', 'app/api/pipeline-status/route.ts',
      'app/bounded-json.ts', 'db/index.ts', 'server/godaddy-env.ts', 'server/start.mjs', 'server/startup-probe.mjs',
      'server/browser-headers.mjs', 'vite.config.ts', 'package.json', 'package-lock.json', 'scripts/build-identity.mjs',
      'tests/explorer-startup.browser.mjs', 'tests/browser-network.mjs', 'tests/browser-interception.mjs',
      'tests/render-performance-browser-fixtures.mjs', 'tests/unconfigured-water.browser.mjs', '.github/workflows/reviewed-water-browser.yml']) {
      const bytes = await readFile(path); report.inputs.push({ path, bytes: bytes.length, sha256: sha(bytes) });
    }
    // Deliberately do not spread process.env: operational credentials, adapters,
    // schema-apply flags and upstream settings cannot enter this test server.
    child = spawn(process.execPath, ['server/start.mjs'], { env: {
      PATH: process.env.PATH, NODE_ENV: 'production', PORT: '5182', KFM_PIPELINE_ENABLED: 'false',
    }, stdio: ['ignore', 'pipe', 'pipe'] });
    let spawnError;
    child.on('error', error => { spawnError = error; });
    const log = bytes => { runtime = (runtime + bytes).slice(-512 * 1024); };
    child.stdout.on('data', log); child.stderr.on('data', log);
    for (let attempt = 0; attempt < 60; attempt++) {
      if (spawnError) throw spawnError;
      assert.equal(child.exitCode, null, 'the unconfigured Node server stays running');
      try {
        const response = await fetch(new URL('/api/build', origin), { signal: AbortSignal.timeout(2000) });
        if (response.ok) { report.buildIdentity = await response.json(); break; }
      } catch {}
      await pause(500);
    }
    assert.equal(report.buildIdentity?.sourceCommit, report.sourceCommit);
    assert.equal(report.buildIdentity.commitState, 'CLEAN_CHECKOUT');
    const status = await fetch(new URL('/api/pipeline-status', origin), { signal: AbortSignal.timeout(5000) });
    report.pipelineStatus = { status: status.status, headers: Object.fromEntries(status.headers), text: await status.text() };
    assert.equal(status.status, 200);
    assert.deepEqual(JSON.parse(report.pipelineStatus.text), { configured: false, state: 'setup-pending' });
    assert.match(status.headers.get('cache-control'), /no-store/);
    assert.equal(status.headers.get('x-content-type-options'), 'nosniff');
    for (const view of ['bootstrap', 'layers', 'evidence']) {
      const url = new URL('/api/governed/v1/' + view, origin);
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      const text = await response.text(); assert.ok(Buffer.byteLength(text) < 8192);
      const record = { transport: 'node', url: url.href, status: response.status,
        headers: Object.fromEntries(response.headers), text, bytes: Buffer.byteLength(text), sha256: sha(text) };
      report.responses.push(record); checkNegative(record);
    }
    const diagnostics = renderPerformanceFixtures(origin);
    b = await browser(t); report.browser = await b.call('Browser.getVersion');
    await b.call('Browser.setDownloadBehavior', { behavior: 'deny', eventsEnabled: true });
    observer = message => {
      if (message.method === 'Browser.downloadWillBegin') report.downloads.push(message.params);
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
        assert.ok(bytes.length < 8192 && report.responses.length < 32, 'finite bounded water responses');
        const record = { transport: 'browser', url: url.href, status: request.responseStatusCode,
          headers: Object.fromEntries(request.responseHeaders.map(header => [header.name.toLowerCase(), header.value])),
          text: bytes.toString(), bytes: bytes.length, sha256: sha(bytes) };
        report.responses.push(record); checkNegative(record);
        await call('Fetch.continueResponse', { requestId: request.requestId }); return true;
      },
    });
    const native = async selector => {
      // Focusing a hidden or not-yet-hydrated control can leave focus on body
      // even after the startup layout settles. Establish readiness first.
      await p.wait(`(() => {
        const e=document.querySelector(${JSON.stringify(selector)}); if(!e)return false;
        const r=e.getBoundingClientRect();
        const handler=e.tagName!=='BUTTON'||Object.keys(e).some(k=>k.startsWith('__reactProps$')&&typeof e[k]?.onClick==='function');
        return handler&&!e.disabled&&!e.closest('[hidden],[inert],[aria-hidden="true"]')&&e.checkVisibility()&&r.width>0&&r.height>0;
      })()`, 'real control is visible, enabled and hydrated: ' + selector);
      await p.evaluate(`(() => { const e=document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({block:'center',behavior:'instant'}); e.focus(); })()`);
      await p.wait(`(() => { const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();return !e.disabled && document.activeElement===e && !e.closest('[hidden],[inert],[aria-hidden="true"]') && r.width>0 && r.height>0 && e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)); })()`, 'native control is reachable: ' + selector);
      await p.key('Enter', 'Enter', 13);
    };
    const reveal = async () => {
      if (!await p.evaluate(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='false'`)) await native('.map-dock-actions > button:nth-child(2)');
      await native('[data-layer-view="official"]');
      await p.evaluate(`document.querySelector('[aria-label="Search map layers"]').focus()`);
      await p.call('Input.insertText', { text: 'Reviewed water' });
      if (!await p.evaluate(`document.querySelector(${JSON.stringify(section + ' > details')})?.open`)) await native(`${section} > details > summary`);
    };
    const settled = async name => {
      await p.wait(`document.querySelector(${JSON.stringify(section)})?.textContent.includes('Reviewed water storage is unavailable.') && document.querySelector(${JSON.stringify(section + ' button')})?.disabled===false`, 'unavailable response settles with a usable retry');
      await p.wait(`!!(${map})`, 'actual Explorer map is available for withholding inspection');
      const value = await p.evaluate(`(() => {const e=document.querySelector(${JSON.stringify(section)}),m=${map};return {
        text:e.textContent,visible:e.querySelector('input').checked,disabled:e.querySelector('input').disabled,
        retryText:e.querySelector('button').textContent,retryDisabled:e.querySelector('button').disabled,
        stationSelect:!!e.querySelector('select'),exportPresent:[...e.querySelectorAll('button')].some(n=>n.textContent.includes('Export')),
        source:!!m.getSource('kfm-reviewed-water'),layer:!!m.getLayer('kfm-reviewed-water-points')};})()`);
      assert.equal(value.visible, false); assert.equal(value.disabled, true);
      assert.equal(value.retryText, 'Check connection'); assert.equal(value.retryDisabled, false);
      for (const key of ['stationSelect', 'exportPresent', 'source', 'layer']) assert.equal(value[key], false, key + ' remains withheld');
      assert.match(value.text, /Browser: Unavailable/); assert.match(value.text, /Map: Hidden/); assert.match(value.text, /Evidence: Withheld/);
      assert.ok(!value.text.includes('Checking…'));
      report.phases.push({ name, ...value });
    };
    const path = '/?topics=water&ctx=&l=&c=-98,38.5&z=6&base=civic&motion=off';
    await p.open(path); await reveal(); await settled('initial-unavailable');
    const beforeRetry = report.responses.filter(row => row.transport === 'browser').length;
    await native(`${section} .official-context-option-body > button:first-child`);
    await until(() => report.responses.filter(row => row.transport === 'browser').length > beforeRetry, 'retry reaches the actual Node server');
    await p.wait(`document.querySelector(${JSON.stringify(section + ' button')})?.disabled===false`, 'native retry completes');
    await settled('native-retry-unavailable');
    assert.ok(report.responses.filter(row => row.transport === 'browser').length > beforeRetry, 'retry reaches the actual Node server');
    const beforeReload = report.responses.filter(row => row.transport === 'browser').length;
    await p.call('Page.reload', { ignoreCache: true });
    await p.wait(`document.querySelector('.map-chrome-dock') && history.state?.kfmExplorerView`, 'reload hydrates');
    // The control checks once its catalog row is on screen, not from a hidden panel.
    // Settle like a fresh open does before using the restored chrome.
    await pause(150); await reveal();
    await until(() => report.responses.filter(row => row.transport === 'browser').length > beforeReload, 'reload reads current server state');
    await settled('reload-unavailable');
    assert.ok(report.responses.filter(row => row.transport === 'browser').length > beforeReload, 'reload reads current server state');
    assert.deepEqual(report.downloads, []);
    report.runtime = await p.evaluate(`(() => {const d=window.__kfmRenderDiagnostics;return {pageErrors:d.pageErrors,consoleErrors:d.consoleErrors,mapErrors:d.errors};})()`);
    assert.deepEqual(report.runtime.pageErrors, []); assert.deepEqual(report.runtime.consoleErrors, []);
    await pause(100);
    const events = runtime.split('\n').flatMap(line => { try { return [JSON.parse(line)]; } catch { return []; } }).filter(event => event.event === 'governed_read');
    for (const response of report.responses) {
      const id = response.headers['x-kfm-correlation-id'], matches = events.filter(event => event.correlation_id === id);
      assert.equal(matches.length, 1, 'each actual response binds one server diagnostic');
      const event = matches[0];
      assert.deepEqual(Object.keys(event).sort(), ['event','component','build','correlation_id','source_id','outcome','reason_code','duration_ms'].sort());
      assert.equal(event.component, 'site-water'); assert.equal(event.outcome, 'ERROR');
      assert.equal(event.reason_code, 'RELEASE_STORE_UNAVAILABLE');
      assert.ok(Number.isFinite(event.duration_ms) && event.duration_ms >= 0);
      report.correlations.push(event);
    }
    assert.equal(new Set(report.correlations.map(event => event.correlation_id)).size, report.responses.length);
    report.completed = true;
  } catch (error) {
    report.error = { name: error.name, message: error.message, stack: error.stack }; throw error;
  } finally {
    if (p) { try { await p.call('Page.navigate', { url: 'about:blank' }); } catch {} }
    if (b && observer) b.listeners.delete(observer);
    if (child && child.exitCode === null) {
      child.kill('SIGTERM');
      await Promise.race([new Promise(resolve => child.once('exit', resolve)), pause(3000)]);
      if (child.exitCode === null) child.kill('SIGKILL');
    }
    await writeFile(join(artifacts, 'runtime.log'), runtime);
    report.runtimeLog = { bytes: Buffer.byteLength(runtime), sha256: sha(runtime), text: runtime };
    report.finishedAt = new Date().toISOString();
    const raw = Buffer.from(JSON.stringify(report, null, 2) + '\n');
    await writeFile(join(artifacts, 'report.json'), raw);
    t.diagnostic(`KFM_UNCONFIGURED_WATER_REPORT sha256=${sha(raw)} bytes=${raw.length} completed=${report.completed}`);
    const chunks = raw.toString('base64').match(/.{1,4000}/g) ?? [];
    chunks.forEach((chunk, index) => t.diagnostic(`KFM_UNCONFIGURED_WATER_BASE64 ${index + 1}/${chunks.length} ${chunk}`));
  }
}
