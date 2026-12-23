import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { terrainBrowserFixtures } from './terrain-detail-browser-fixtures.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const sourceId = 'kfm-terrain-dem';

// Real hosted application and installed worker. Only transport pixels/status
// and observational instrumentation are synthetic; production retry timers run.
export async function hostedTerrainRetry(t, { browser, pageSession, origin }) {
  const report = { schema: 'kfm.hosted-dem-retry/v1', completed: false, startedAt: new Date().toISOString(),
    sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    boundary: 'Synthetic constant 450 m Terrarium transport in the standalone hosted npm graph. No live-provider cause, source admission, real-device or deployment claim.',
    environment: { node: process.version, uid: process.getuid?.() }, inputs: [], installed: [], served: [], responses: [], phases: [] };
  let p, fixtures, phase = 'initial';
  const snapshot = async label => {
    const state = await p.evaluate(`(()=>{const m=window.__terrainAcceptanceMap,s=m?.getSource('${sourceId}'),c=m?.getCenter();
      return {label:${JSON.stringify(label)},sameSource:s===window.__retryOriginalSource,sourceLoaded:s?m.isSourceLoaded('${sourceId}'):false,
        loaded:m?.loaded(),tilesLoaded:m?.areTilesLoaded(),terrain:m?.getTerrain(),height:c?m.queryTerrainElevation(c):null,
        status:document.querySelector('.terrain-mode-source')?.textContent,degraded:document.querySelector('.runtime-degraded-banner')?.textContent,
        camera:c?{center:[c.lng,c.lat],zoom:m.getZoom(),pitch:m.getPitch()}:null,
        tiles:m?.style.tileManagers['${sourceId}']?._inViewTiles.getAllTiles().map(t=>({uid:t.uid,key:t.tileID.key,state:t.state,actor:!!t.actor,dem:!!t.dem})),
        observations:window.__terrainRetryObservations,pageErrors:window.__terrainRetryPageErrors};})()`);
    report.phases.push(state); return state;
  };
  try {
    for (const path of ['app/page.tsx', 'app/map-runtime.ts', 'app/3dep-dem-tiles.ts', 'package.json', 'package-lock.json',
      'scripts/build-identity.mjs', 'scripts/prepare-maplibre-assets.mjs', 'scripts/apply-maplibre-dem-retry.mjs',
      'scripts/maplibre-dem-retry.patch.json', 'scripts/build-verified.sh', 'tests/maplibre-dem-patch.test.mjs',
      'tests/build-identity.test.mjs', 'tests/explorer-startup.browser.mjs',
      'tests/terrain-detail-browser-fixtures.mjs', 'tests/terrain-retry.browser.mjs', 'tests/browser-interception.mjs',
      'tests/browser-network.mjs', '.github/workflows/hosted-terrain-retry.yml']) {
      const bytes = await readFile(path); report.inputs.push({ path, bytes: bytes.length, sha256: sha256(bytes) });
    }
    for (const path of ['package.json', 'src/source/raster_dem_tile_source.ts', 'dist/maplibre-gl.mjs', 'dist/maplibre-gl-dev.mjs',
      'dist/maplibre-gl-worker.mjs', 'dist/maplibre-gl-shared.mjs', 'LICENSE.txt']) {
      const bytes = await readFile(`node_modules/maplibre-gl/${path}`); report.installed.push({ path, bytes: bytes.length, sha256: sha256(bytes) });
    }
    const build = await fetch(new URL('/api/build', origin)); assert.equal(build.ok, true);
    report.buildIdentity = await build.json();
    if (process.env.CI) {
      assert.equal(report.buildIdentity.commitState, 'CLEAN_CHECKOUT');
      assert.equal(report.buildIdentity.sourceCommit, report.sourceCommit);
    }
    fixtures = await terrainBrowserFixtures(origin, { flatHeight: 450 });
    const b = await browser(t);
    p = await pageSession(b, 1280, 844, { ...fixtures, waitTimeoutMs: 30000,
      async setup(call) {
        await fixtures.setup(call);
        await call('Page.addScriptToEvaluateOnNewDocument', { source: `window.__terrainRetryPageErrors=[];window.addEventListener('error',e=>window.__terrainRetryPageErrors.push(e.message));window.addEventListener('unhandledrejection',e=>window.__terrainRetryPageErrors.push(String(e.reason)));` });
      },
      async intercept(request, call) {
        return fixtures.intercept(request, async (method, parameters) => {
          if (method === 'Fetch.fulfillRequest') {
            const url = new URL(request.request.url), bytes = Buffer.from(parameters.body, 'base64');
            if (url.pathname.startsWith('/elevation-tiles-prod/terrarium/')) {
              assert.ok(report.responses.length < 256, 'bounded synthetic tile requests');
              report.responses.push({ phase, path: url.pathname, status: parameters.responseCode, bytes: bytes.length, sha256: sha256(bytes) });
            } else if (/^\/assets\/maplibre-gl-[\w-]+\.js$/.test(url.pathname)) {
              const original = await readFile(`dist/client${url.pathname}`);
              report.served.push({ path: url.pathname, originalSha256: sha256(original), servedSha256: sha256(bytes) });
            }
          }
          return call(method, parameters);
        });
      },
    });
    report.browser = await p.call('Browser.getVersion');
    await p.open('/?base=midnight&scene=elevation-3d&c=-98,38.5&z=10.5&p=58&motion=off&panel=scene');
    // A renderer can call a retained DEM source loaded while replacement tiles
    // still have old data. Require completed native decoding, not the label alone.
    // The fixture deliberately isolates unrelated providers with 503 responses.
    // A basemap warning can outlive DEM recovery; only the terrain warning
    // belongs to this readiness check. Keep the native decoding requirements.
    const ready = `document.querySelector('.terrain-mode-source')?.textContent.includes('Mapzen · DEM ready') && !document.querySelector('.runtime-degraded-banner')?.textContent.includes('Terrain DEM is unavailable') && window.__terrainAcceptanceMap?.isSourceLoaded('${sourceId}') && (()=>{const tiles=window.__terrainAcceptanceMap.style.tileManagers['${sourceId}']?._inViewTiles.getAllTiles();return tiles?.length>0&&tiles.every(t=>t.state==='loaded'&&t.actor&&t.dem);})()`;
    await p.wait(ready, 'initial real terrain is ready');
    await p.evaluate(`(()=>{const m=window.__terrainAcceptanceMap;window.__retryOriginalSource=m.getSource('${sourceId}');
      const o=window.__terrainRetryObservations={frames:0,events:[],errors:[],dropped:0};
      m.on('render',()=>o.frames++);
      for(const type of ['sourcedataloading','sourcedata','error'])m.on(type,e=>{if(e.sourceId!=='${sourceId}')return;
        const a=type==='error'?o.errors:o.events;if(a.length>=128){o.dropped++;return;}
        a.push({type,at:performance.now(),loaded:e.isSourceLoaded??null,kind:e.sourceDataType??null,message:e.error?.message??null,status:e.error?.status??null});});
    })()`);
    const initial = await snapshot('loaded');
    assert.ok(initial.tiles.length > 0 && initial.tiles.every(tile => tile.actor && tile.dem && tile.state === 'loaded'));
    assert.ok(Math.abs(initial.height / initial.terrain.exaggeration - 450) <= 0.01, 'synthetic decoded height is 450 metres');
    assert.equal(fixtures.hits.usgs, 0, 'regional view does not switch to another DEM provider');

    phase = 'failed'; fixtures.failMapzen(true);
    await p.evaluate(`void window.__terrainAcceptanceMap.refreshTiles('${sourceId}')`);
    await p.wait(`document.querySelector('.terrain-mode-source')?.textContent.includes('DEM unavailable') && window.__terrainRetryObservations.errors.some(e=>e.status===503)`, 'real refresh failure is retained before recovery');
    // On a slow runner the app's own retry can put every failed tile back to loading just before this snapshot.
    // Transport still fails, so those tiles error again; keep the first snapshot that holds one.
    const isErrored = tile => tile.state === 'errored' && tile.actor, deadline = Date.now() + 10000;
    let failed = await snapshot('failed');
    while (!failed.tiles.some(isErrored) && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 50));
      report.phases.pop();
      failed = await snapshot('failed');
    }
    assert.equal(failed.sameSource, true);
    assert.ok(failed.tiles.some(isErrored), 'the failed tile retains its initialized worker actor');

    // Restore only transport. The app's existing six-second automatic retry
    // invokes refreshTiles; do not replace the source, fake ready, or click Retry.
    phase = 'recovered'; fixtures.failMapzen(false);
    await p.wait(ready, 'automatic same-source retry becomes ready after successful native decoding');
    const recovered = await snapshot('recovered');
    assert.equal(recovered.sameSource, true);
    assert.ok(recovered.tiles.every(tile => tile.state === 'loaded' && tile.actor && tile.dem));
    assert.ok(recovered.tiles.some(tile => failed.tiles.some(old => old.uid === tile.uid && old.state === 'errored')), 'a previously errored tile recovers without replacement');
    assert.ok(Math.abs(recovered.height / recovered.terrain.exaggeration - 450) <= 0.01);
    assert.deepEqual(recovered.camera, initial.camera, 'automatic retry preserves the camera');
    assert.ok(recovered.observations.frames > failed.observations.frames);
    assert.equal(recovered.observations.dropped, 0);
    assert.ok(recovered.observations.errors.length > 0);
    assert.ok(recovered.observations.errors.every(e => e.status === 503));
    assert.deepEqual(recovered.pageErrors, []);
    assert.equal(fixtures.hits.usgs, 0);
    assert.ok(report.responses.some(r => r.phase === 'recovered' && r.status === 200));
    const good = report.responses.filter(r => r.status === 200);
    assert.ok(good.every(r => r.sha256 === good[0].sha256 && r.bytes === good[0].bytes), 'all successful requests retain the identical synthetic PNG');
    report.completed = true;
  } catch (error) {
    report.error = String(error.stack ?? error); throw error;
  } finally {
    if (p && !report.completed) { try { await snapshot('failure-diagnostic'); } catch (error) { report.failureReadError = String(error); } }
    report.hits = fixtures?.hits; report.finishedAt = new Date().toISOString();
    const bytes = Buffer.from(JSON.stringify(report, null, 2) + '\n');
    if (process.env.KFM_TERRAIN_RETRY_ARTIFACTS) { await mkdir(process.env.KFM_TERRAIN_RETRY_ARTIFACTS, { recursive: true }); await writeFile(join(process.env.KFM_TERRAIN_RETRY_ARTIFACTS, 'report.json'), bytes); }
    t.diagnostic(`Hosted DEM retry report sha256=${sha256(bytes)} bytes=${bytes.length} completed=${report.completed}`);
    const encoded = bytes.toString('base64'), chunks = Math.ceil(encoded.length / 4000);
    for (let i=0; i<chunks; i++) t.diagnostic(`KFM_TERRAIN_RETRY_BASE64 ${i+1}/${chunks} ${encoded.slice(i*4000,(i+1)*4000)}`);
  }
}
