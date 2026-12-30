import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { platform, release } from 'node:os';
import { renderPerformanceFixtures } from './render-performance-browser-fixtures.mjs';

const feed = 'nps-trail-places', source = 'external-nps-trail-places';
const layer = `${source}-points`, selectedId = 'drawer-continuity-a';
const title = 'Synthetic continuity trail site';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const mapExpression = "window.__kfmRenderDiagnostics?.maps.find(entry => entry.kind === 'explorer' && !entry.removed)?.map";
const historyText = version => `Synthetic ${version} history for record A; not a provider observation or KFM evidence.`;

function payload(version) {
  const retrievedAt = `2026-11-30T0${{ initial: 1, refreshed: 2, recovered: 3 }[version]}:00:00.000Z`;
  const features = [
    { id: selectedId, longitude: -98, name: title, history: historyText(version) },
    { id: 'drawer-continuity-b', longitude: -97.9, name: 'Synthetic decoy site', history: 'Record B must never replace selected record A.' },
  ].map(site => ({ type: 'Feature', id: site.id,
    geometry: { type: 'Point', coordinates: [site.longitude, 38.5] },
    properties: { featureId: site.id, name: site.name, history: site.history, trails: 'Santa Fe',
      latitude: 38.5, longitude: site.longitude, retrievedAt, evidenceRole: 'EXTERNAL_CONTEXT_ONLY',
      recordUrl: 'https://www.nps.gov/places/synthetic-continuity.htm' },
  }));
  return { feed, state: 'ready', retrievedAt, upstreamUpdatedAt: null, featureCount: 2, truncated: false,
    source: 'Synthetic NPS-shaped test response', limitation: 'Synthetic browser regression only; no source admission or release.',
    // Deliberately reverse response order after refresh: array position cannot
    // serve as record identity when the real Drawer resolves current fields.
    data: { type: 'FeatureCollection', features: version === 'initial' ? features : features.reverse() } };
}

// Runs through the existing sandboxed Chrome/CDP harness against the built app.
// No React handler, selection state, or Drawer markup is replaced by a fixture.
export async function evidenceDrawerContinuity(t, { browser, pageSession, leaveCompactLayers, origin }) {
  const artifacts = process.env.KFM_DRAWER_ARTIFACTS;
  const report = { schema: 'kfm.actual-drawer-continuity/v1', startedAt: new Date().toISOString(), completed: false,
    boundary: 'Synthetic GeoJSON provider context in the standalone hosted application. Not governed EvidenceBundle/API acceptance, PMTiles parity, an approved visual baseline, or real-device acceptance.',
    sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    environment: { node: process.version, platform: platform(), release: release(), uid: process.getuid?.() },
    inputs: [], served: [], responses: [], clicks: [], phases: [], focusHandoffs: [], screenshots: [] };
  let p, mode = 'initial';
  const diagnostics = renderPerformanceFixtures(origin);
  try {
    for (const path of ['app/page.tsx', 'app/live-context.ts', 'app/map-runtime.ts', 'app/evidence-drawer-data.ts',
      'app/trail-place-record.ts', 'package.json', 'package-lock.json', 'scripts/build-identity.mjs',
      'scripts/prepare-maplibre-assets.mjs', 'tests/explorer-startup.browser.mjs', 'tests/browser-network.mjs',
      'tests/browser-interception.mjs', 'tests/render-performance-browser-fixtures.mjs',
      'tests/inspection-escape.test.mjs', 'tests/welcome-dismissal.test.mjs', 'tests/workspace-help-navigation.test.mjs',
      'tests/evidence-drawer-continuity.browser.mjs', 'tests/evidence-drawer-focus-handoff.test.mjs', '.github/workflows/evidence-drawer-continuity.yml']) {
      const bytes = await readFile(path);
      report.inputs.push({ path, bytes: bytes.length, sha256: sha256(bytes) });
    }
    const buildResponse = await fetch(new URL('/api/build', origin));
    assert.equal(buildResponse.ok, true, 'the actual build identity endpoint answers');
    report.buildIdentity = await buildResponse.json();
    if (process.env.CI) {
      assert.equal(report.buildIdentity.commitState, 'CLEAN_CHECKOUT');
      assert.equal(report.buildIdentity.sourceCommit, report.sourceCommit, 'CI exercises the exact checked-out candidate');
    }
    report.workers = await Promise.all(['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs'].map(async file => {
      const path = `public/maplibre/${file}`, bytes = await readFile(path);
      return { path, bytes: bytes.length, sha256: sha256(bytes) };
    }));
    report.packageVersions = Object.fromEntries(await Promise.all(['maplibre-gl', 'react', 'react-dom', 'vite'].map(async name =>
      [name, JSON.parse(await readFile(`node_modules/${name}/package.json`, 'utf8')).version])));
    const b = await browser(t);
    report.browser = await b.call('Browser.getVersion');
    p = await pageSession(b, 1280, 800, {
      ...diagnostics,
      async intercept(request, call) {
        const url = new URL(request.request.url);
        if (await diagnostics.intercept(request, async (method, parameters) => {
          if (method === 'Fetch.fulfillRequest') {
            const original = await readFile(`dist/client${url.pathname}`);
            const served = Buffer.from(parameters.body, 'base64');
            report.served.push({ path: url.pathname, originalSha256: sha256(original), servedSha256: sha256(served),
              originalBytes: original.length, servedBytes: served.length, instrumentation: 'installRenderDiagnostics, test-only' });
          }
          return call(method, parameters);
        })) return true;
        if (url.origin !== origin.origin || url.pathname !== '/api/live-context' || url.searchParams.get('feed') !== feed) return false;
        const responseCode = mode === 'failed' ? 503 : 200;
        const bytes = Buffer.from(JSON.stringify(mode === 'failed' ? { error: 'Synthetic continuity outage' } : payload(mode)));
        report.responses.push({ mode, responseCode, sha256: sha256(bytes), bytes: bytes.length });
        await call('Fetch.fulfillRequest', { requestId: request.requestId, responseCode,
          responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: bytes.toString('base64') });
        return true;
      },
    });
    const enter = async selector => {
      await p.wait(`!!document.querySelector(${JSON.stringify(selector)})`, `control exists: ${selector}`);
      await p.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({block:'center',behavior:'instant'}); e.focus(); })()`);
      await p.wait(`(() => { const e=document.querySelector(${JSON.stringify(selector)}), r=e.getBoundingClientRect();
        return !e.disabled && document.activeElement===e && !e.closest('[inert],[hidden],[aria-hidden="true"]') && r.width>0 && r.height>0
          && e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)); })()`, `native keyboard target is reachable: ${selector}`);
      await p.key('Enter', 'Enter', 13);
    };
    const ready = async () => {
      await p.wait(`(() => { const m=${mapExpression}, c=m?.getCanvas(), r=m?.getContainer();
        return !!m?.getLayer(${JSON.stringify(layer)}) && m.isSourceLoaded(${JSON.stringify(source)}) && !m.isMoving()
          && c.clientWidth===r.clientWidth && c.clientHeight===r.clientHeight; })()`, 'actual map source and resized canvas settle');
      await p.evaluate(`new Promise(resolve=>{const m=${mapExpression};m.once('render',()=>resolve(true));m.triggerRepaint();})`);
    };
    const snapshot = async name => {
      const state = await p.evaluate(`(async () => {
        const m=${mapExpression}, d=document.querySelector('.evidence-drawer'), params=new URLSearchParams(history.state?.kfmExplorerView);
        const selection=await m.getSource('kfm-selection').getData();
        return { selected:params.get('f'), panel:params.get('panel'), open:d.getAttribute('aria-hidden')==='false',
          title:d.querySelector('.drawer-heading h2')?.textContent, focus:document.activeElement?.id,
          boundary:d.querySelector('.drawer-claim-boundary')?.textContent,
          renderedIds:m.queryRenderedFeatures({layers:[${JSON.stringify(layer)}]}).map(f=>f.properties.featureId).sort(),
          loadedIds:m.querySourceFeatures(${JSON.stringify(source)}).map(f=>f.properties.featureId ?? null),
          halo:selection.features.map(f=>f.geometry),
          camera:{center:m.getCenter().toArray(),zoom:m.getZoom(),bearing:m.getBearing(),pitch:m.getPitch()},
          rendererFrames:window.__kfmRenderDiagnostics.maps.find(e=>e.map===m).renders,
          sourceEvents:window.__drawerSourceEvents?.length ?? 0 };
      })()`);
      report.phases.push({ name, ...state });
      return state;
    };
    const screenshot = async name => {
      if (!artifacts) return;
      await mkdir(artifacts, { recursive: true });
      const bytes = Buffer.from((await p.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })).data, 'base64');
      const path = `${name}.png`;
      await writeFile(join(artifacts, path), bytes);
      report.screenshots.push({ path, sha256: sha256(bytes), bytes: bytes.length, review: 'NOT_REVIEWED' });
    };
    const clickRecord = async () => {
      await ready();
      await p.wait(`(() => { const m=${mapExpression}; return m.queryRenderedFeatures(m.project([-98,38.5]), {layers:[${JSON.stringify(layer)}]}).some(f=>f.properties.featureId===${JSON.stringify(selectedId)}); })()`, 'record A is natively hit-testable');
      const hit = await p.evaluate(`(async () => { const m=${mapExpression}, p=m.project([-98,38.5]), r=m.getCanvas().getBoundingClientRect();
        const feature=m.queryRenderedFeatures(p,{layers:[${JSON.stringify(layer)}]}).find(f=>f.properties.featureId===${JSON.stringify(selectedId)});
        const original=(await m.getSource(${JSON.stringify(source)}).getData()).features.find(f=>f.properties.featureId===${JSON.stringify(selectedId)});
        const rendered=m.project(feature.geometry.coordinates);
        return {point:{x:p.x+r.left,y:p.y+r.top},id:feature.properties.featureId,geometry:feature.geometry,
          sourceGeometry:original.geometry,screenDisplacement:Math.hypot(rendered.x-p.x,rendered.y-p.y)}; })()`);
      report.clicks.push(hit);
      assert.deepEqual(hit.sourceGeometry, { type: 'Point', coordinates: [-98, 38.5] }, 'original source coordinates remain exact');
      assert.ok(hit.screenDisplacement <= 1, 'native tile quantization stays within one CSS pixel of the source point');
      const point = hit.point;
      await p.call('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await p.call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
      await p.wait(`document.querySelector('.evidence-drawer')?.getAttribute('aria-hidden')==='false' && document.querySelector('.drawer-heading h2')?.textContent===${JSON.stringify(title)}
        && new URLSearchParams(history.state?.kfmExplorerView).get('f')?.endsWith(${JSON.stringify(':' + selectedId)})`, 'native map click opens the actual selected record');
      await ready();
      return hit;
    };
    const sourceStatus = async () => {
      await enter('.map-dock-actions > button:nth-child(2)');
      await p.wait(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='false'`, 'Layers opens');
      await enter('.layer-source-switch > button:last-child');
      // Opening status schedules a frame that focuses Back to layers. DOM
      // presence alone can let that frame steal the next Refresh interaction.
      await p.wait(`(() => { const target=document.querySelector('#map-source-status')?.querySelector('[aria-label="Back to layers"]');
        return !!target && document.activeElement===target; })()`, 'source status opens and its initial focus handoff settles');
      report.focusHandoffs.push(await p.evaluate(`({ target:document.activeElement?.getAttribute('aria-label'), panel:'map-source-status' })`));
    };
    const closeSourceStatus = async () => {
      await enter('[aria-label="Close Explorer navigation"]');
      // A user-opened Layers panel returns to its opener. The startup-only
      // helper above instead returns to the map because it has no opener.
      await p.wait(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='true'
        && document.activeElement===document.querySelector('.map-dock-actions > button:nth-child(2)')`, 'closing source status restores its visible Layers opener');
    };
    const refresh = async nextMode => {
      mode = nextMode;
      const before = report.responses.length;
      await p.evaluate(`(() => { const e=[...document.querySelectorAll('#map-source-status button')].find(e=>/^Refresh \\d+ selected source/.test(e.textContent));
        if(!e)throw Error('Visible source refresh button missing'); e.dataset.drawerRefresh='true'; })()`);
      await enter('[data-drawer-refresh="true"]');
      const expected = mode === 'failed' ? 'error' : 'ready';
      await p.wait(`document.querySelector('.source-quality-row[data-source-id="${feed}"]')?.dataset.state===${JSON.stringify(expected)}`, `source refresh settles as ${expected}`);
      assert.ok(report.responses.length > before, 'the native refresh performed an actual adapter request');
    };
    const assertHistory = async version => {
      await enter('#drawer-tab-evidence');
      await p.wait(`(() => { const rows=[...document.querySelectorAll('.drawer-attribute-list > div')];
        return rows.find(r=>r.querySelector('dt')?.textContent==='Why it matters')?.querySelector('dd')?.textContent===${JSON.stringify(historyText(version))}; })()`, 'the real Drawer resolves current attributes by stable provider ID');
    };

    await p.open('/?topics=history&ctx=nps-trail-places&l=&c=-98,38.5&z=10&base=civic&motion=off');
    await leaveCompactLayers(p);
    await ready();
    report.observedContext = await p.evaluate(`(() => { const gl=(${mapExpression}).getCanvas().getContext('webgl2'), debug=gl?.getExtension('WEBGL_debug_renderer_info');
      return {viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,locale:navigator.language,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,
        webgl:gl?{version:gl.getParameter(gl.VERSION),renderer:gl.getParameter(debug?debug.UNMASKED_RENDERER_WEBGL:gl.RENDERER)}:null}; })()`);
    await p.evaluate(`(() => { const m=${mapExpression}; window.__drawerSourceEvents=[];
      m.on('sourcedata',e=>{if(e.sourceId===${JSON.stringify(source)} && window.__drawerSourceEvents.length<256)
        window.__drawerSourceEvents.push({type:e.sourceDataType,loaded:e.isSourceLoaded,tile:e.coord?.canonical ? {z:e.coord.canonical.z,x:e.coord.canonical.x,y:e.coord.canonical.y}:null});}); })()`);
    const initialHit = await clickRecord();
    await assertHistory('initial');
    const initial = await snapshot('native-selection');
    assert.match(initial.selected, /^official-context:/);
    // Native query geometry has passed through GeoJSON tile quantization. The
    // Drawer captures that geometry, not the original unquantized source point.
    assert.deepEqual(initial.halo, [initialHit.geometry], 'halo exactly matches the feature returned by the native click query');
    assert.match(initial.boundary, /Not reviewed by KFM/);
    await screenshot('selected-record');

    // Actual tab keyboard handling and actual renderer camera/tile changes.
    await p.key('ArrowRight', 'ArrowRight', 39);
    await p.wait(`document.activeElement?.id==='drawer-tab-metadata' && document.querySelector('#drawer-tab-metadata')?.getAttribute('aria-selected')==='true'`, 'ArrowRight selects Metadata');
    await p.key('ArrowRight', 'ArrowRight', 39);
    await p.wait(`document.activeElement?.id==='drawer-tab-lineage' && document.querySelector('#drawer-panel-lineage')?.textContent.includes(${JSON.stringify(initial.selected)})`, 'Trace binds the same selected identity');
    for (const [name, center, zoom, bearing] of [
      ['zoom-and-rotate', [-98.01, 38.51], 11, 30],
      ['outside-selected-tile', [-95, 38.5], 10, 0],
      ['return-to-selected-tile', [-98, 38.5], 10, 0],
    ]) {
      await p.evaluate(`void (${mapExpression}).jumpTo(${JSON.stringify({ center, zoom, bearing })})`);
      await ready();
      const state = await snapshot(name);
      assert.equal(state.selected, initial.selected);
      assert.equal(state.title, title);
      assert.equal(state.open, true);
      assert.equal(state.panel, 'lineage');
      assert.equal(state.focus, 'drawer-tab-lineage', 'camera changes do not steal keyboard focus');
      assert.deepEqual(state.halo, initial.halo);
      if (name === 'outside-selected-tile') assert.ok(!state.renderedIds.includes(selectedId), 'selection survives while its marker is outside the viewport');
      else assert.ok(state.renderedIds.includes(selectedId), 'selected marker survives native tile reload');
    }
    assert.ok(report.phases.at(-1).rendererFrames > initial.rendererFrames, 'actual renderer frames advanced');
    assert.ok(report.phases.at(-1).sourceEvents > 0, 'actual GeoJSON worker source events occurred');

    await sourceStatus();
    await refresh('refreshed');
    await closeSourceStatus();
    // Status intentionally closes the Drawer but retains its selected record.
    // Reopen through the visible inspection switch without a new map selection.
    const hiddenRefresh = await snapshot('refreshed-selection-with-status-closed');
    assert.equal(hiddenRefresh.selected, initial.selected);
    assert.equal(hiddenRefresh.open, false);
    await enter('.qwen-header-entry');
    await p.wait(`!document.querySelector('#qwen-map-panel')?.hidden && document.querySelector('#qwen-map-panel')?.contains(document.activeElement)`, 'Chat entry focus completes');
    await enter('#qwen-map-panel .inspection-panel-switch > button:nth-child(2)');
    await p.wait(`document.querySelector('.evidence-drawer')?.getAttribute('aria-hidden')==='false' && document.activeElement?.getAttribute('aria-label')==='Close Evidence Drawer'`, 'the visible Evidence switch reopens the retained selection');
    await assertHistory('refreshed');
    const refreshed = await snapshot('reordered-source-refresh');
    assert.equal(refreshed.selected, initial.selected);
    assert.deepEqual(refreshed.halo, initial.halo);
    assert.equal(refreshed.open, true);
    await screenshot('refreshed-record');

    await sourceStatus();
    await refresh('failed');
    await p.wait(`document.querySelector('.evidence-drawer')?.getAttribute('aria-hidden')==='true' && !new URLSearchParams(history.state?.kfmExplorerView).has('f')`, 'failed source clears its selection and closes the actual Drawer');
    await ready();
    const failed = await snapshot('source-failure');
    assert.deepEqual(failed.halo, []);
    assert.deepEqual(failed.renderedIds, []);
    assert.equal(failed.selected, null);
    await screenshot('source-unavailable');

    mode = 'recovered';
    const beforeRetry = report.responses.length;
    await enter(`.source-quality-row[data-source-id="${feed}"] > button`);
    await p.wait(`document.querySelector('.source-quality-row[data-source-id="${feed}"]')?.dataset.state==='ready'`, 'visible Retry layer recovers the same source');
    assert.ok(report.responses.length > beforeRetry);
    await closeSourceStatus();
    await ready();
    const recovered = await snapshot('recovery-before-reselection');
    assert.equal(recovered.open, false, 'recovery cannot silently reopen an obsolete selection');
    assert.equal(recovered.selected, null);
    assert.deepEqual(recovered.halo, []);
    assert.ok(recovered.renderedIds.includes(selectedId));
    await clickRecord();
    await assertHistory('recovered');
    const reselected = await snapshot('native-reselection');
    assert.equal(reselected.selected, initial.selected);
    assert.deepEqual(reselected.halo, initial.halo);
    assert.match(reselected.boundary, /This comes straight from the source\. We have not checked it\./);
    await screenshot('recovered-record');
    await p.key('Escape', 'Escape', 27);
    await p.wait(`document.querySelector('.evidence-drawer')?.getAttribute('aria-hidden')==='true' && !!document.activeElement?.closest('#map-canvas')`, 'Escape closes the Drawer and restores map focus');
    report.diagnostics = await p.evaluate(`({sourceEvents:window.__drawerSourceEvents,rendererErrors:window.__kfmRenderDiagnostics.errors,
      pageErrors:window.__kfmRenderDiagnostics.pageErrors,consoleErrors:window.__kfmRenderDiagnostics.consoleErrors})`);
    assert.deepEqual(report.diagnostics.pageErrors, [], 'no uncaught page exception or rejected promise');
    // This category's ordinary basemap adds OpenFreeMap and Terrarium sources.
    // The shared fixture blocks their transport, even with its inline style.
    // Retain and classify those exact transport failures, never arbitrary errors.
    const blockedBasemap = /^AJAXError: Failed to fetch \(0\): https:\/\/(?:tiles\.openfreemap\.org\/planet|s3\.amazonaws\.com\/elevation-tiles-prod\/terrarium\/\d+\/\d+\/\d+\.png)$/;
    report.diagnostics.expectedBlockedBasemapErrors = report.diagnostics.rendererErrors.filter(message => blockedBasemap.test(message));
    report.diagnostics.unexpectedRendererErrors = report.diagnostics.rendererErrors.filter(message => !blockedBasemap.test(message));
    assert.deepEqual(report.diagnostics.unexpectedRendererErrors, [], 'no renderer errors beyond the explicitly blocked basemap transports');
    assert.deepEqual(report.focusHandoffs, [
      { target: 'Back to layers', panel: 'map-source-status' },
      { target: 'Back to layers', panel: 'map-source-status' },
    ], 'both source-status openings finish their intended focus handoff');
    report.completed = true;
  } catch (error) {
    report.error = String(error.stack ?? error);
    throw error;
  } finally {
    report.finishedAt = new Date().toISOString();
    if (p && !report.completed) {
      try { report.failureState = await p.evaluate(`({url:location.href,focus:document.activeElement?.outerHTML,errors:window.__kfmRenderDiagnostics?.errors,pageErrors:window.__kfmRenderDiagnostics?.pageErrors})`); }
      catch (error) { report.failureReadError = String(error); }
    }
    const bytes = Buffer.from(JSON.stringify(report, null, 2) + '\n');
    if (artifacts) { await mkdir(artifacts, { recursive: true }); await writeFile(join(artifacts, 'report.json'), bytes); }
    t.diagnostic(`Drawer continuity report sha256=${sha256(bytes)} bytes=${bytes.length} completed=${report.completed}`);
    // TAP escapes backslashes in diagnostics, including JSON's embedded quotes.
    // Base64 chunks preserve exact saved bytes for independent log extraction.
    const encoded = bytes.toString('base64'), chunks = Math.ceil(encoded.length / 4000);
    for (let index=0; index<chunks; index++) t.diagnostic(`KFM_DRAWER_REPORT_BASE64 ${index+1}/${chunks} ${encoded.slice(index*4000,(index+1)*4000)}`);
    t.diagnostic(JSON.stringify(report));
  }
}
