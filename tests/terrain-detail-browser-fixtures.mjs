// Loopback-only transport fixtures. The application, MapLibre, source records,
// attribution control and terrain mesh are real; elevation pixels are synthetic.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

// This function is serialized with the observer into the isolated test browser.
// Keep source-identity, attachment and visible state changes distinct from the
// high-volume tile event ring. Both rings have independent overflow counters.
export function terrainReadinessTransitionRecorder(trace, limit = 64) {
  let previous = null, surface = null;
  trace.transitions = [];
  trace.dropped.transitions = 0;
  return entry => {
    if (entry.surface !== null) surface = entry.surface;
    const state = { terrain: entry.currentTerrain, relief: entry.currentRelief,
      attachedTerrain: entry.attachedTerrain,
      decodedMeshProgress: entry.currentDecodedMeshTiles == null ? null : entry.currentDecodedMeshTiles > 0, surface };
    const identity = JSON.stringify(state);
    if (identity === previous) return;
    previous = identity;
    if (trace.transitions.length === limit) {
      trace.transitions.splice(Math.floor(limit / 2), 1);
      trace.dropped.transitions++;
    }
    trace.transitions.push({ elapsedMs: entry.elapsedMs, type: entry.type, ...state });
  };
}

// Serialized only into the disposable MapLibre response for the opted-in case.
// Observe real events and source instances; do not change readiness or timers.
function observeTerrainReadiness(map, on, transitionRecorder) {
  const started = performance.now(), instances = new WeakMap();
  let nextInstance = 1, lastSurface = '';
  const trace = window.__terrainAcceptanceTrace = { events: [], errors: [], observationErrors: [], dropped: { events: 0, errors: 0 } };
  const recordTransition = transitionRecorder(trace);
  const provider = source => {
    const tiles = source?.tiles?.[0] ?? '';
    return tiles.includes('/api/3dep-dem-tile') ? 'usgs-3dep' : tiles.includes('/terrarium/') ? 'mapzen' : null;
  };
  const sourceState = id => {
    const source = map.getSource(id);
    if (!source) return null;
    if (!instances.has(source)) instances.set(source, nextInstance++);
    return { instance: instances.get(source), provider: provider(source.serialize()), loaded: map.isSourceLoaded(id) };
  };
  const append = (kind, value) => {
    const list = trace[kind], limit = kind === 'errors' ? 64 : 256;
    // Keep the first half and most recent half when a long run exceeds the bound.
    if (list.length === limit) { list.splice(limit / 2, 1); trace.dropped[kind]++; }
    list.push(value);
  };
  const record = (type, event = {}, surface = null) => {
    try {
      const entry = { at: Date.now(), elapsedMs: Math.round(performance.now() - started), type,
        sourceId: event.sourceId ?? null, eventProvider: provider(event.source), eventLoaded: event.isSourceLoaded ?? null,
        sourceDataType: event.sourceDataType ?? null,
        currentDecodedMeshTiles: map.style?.tileManagers?.['kfm-terrain-dem']?._inViewTiles?.getAllTiles?.()
          ?.filter(tile => tile.state === 'loaded' && tile.actor && tile.dem).length ?? null,
        currentTerrain: sourceState('kfm-terrain-dem'),
        currentRelief: sourceState('basemap-relief-dem'), attachedTerrain: map.getTerrain()?.source ?? null, surface };
      if (type === 'error') {
        entry.error = { name: String(event.error?.name ?? '').slice(0,80), status: event.error?.status ?? null,
          message: String(event.error?.message ?? '').replace(/https?:\/\/\S+|\/api\/\S+/g, '<request>').slice(0,300) };
      }
      append(type === 'error' ? 'errors' : 'events', entry);
      recordTransition(entry);
    } catch (error) {
      if (trace.observationErrors.length < 8) trace.observationErrors.push(String(error).slice(0,200));
    }
  };
  for (const type of ['sourcedataloading', 'sourcedata', 'error']) on.call(map, type, event => {
    if (['kfm-terrain-dem', 'kfm-terrain-shadow-dem', 'kfm-terrain-color-dem', 'basemap-relief-dem'].includes(event.sourceId)) record(type, event);
  });
  on.call(map, 'styledata', () => record('styledata'));
  const surface = () => {
    const terrain = document.querySelector('.terrain-mode-source')?.textContent ?? null;
    const announcement = document.querySelector('.toast')?.textContent ?? null;
    const key = JSON.stringify([terrain, announcement]);
    if (key !== lastSurface) { lastSurface = key; record('surface', {}, { terrain: terrain?.slice(0,300), announcement: announcement?.slice(0,300) }); }
  };
  const observer = new MutationObserver(surface);
  observer.observe(document, { subtree: true, childList: true, characterData: true });
  on.call(map, 'remove', () => observer.disconnect());
  record('attached'); surface();
}

export async function terrainBrowserFixtures(origin, { fail3dep = true, flatHeight = null, traceReadiness = false, delay3dep = null, stallPageMs = 0 } = {}) {
  const compiled = { exports: {} };
  const source = await readFile('app/3dep-dem-tiles.ts', 'utf8');
  new Function('exports', 'require', ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText)(compiled.exports, () => ({}));
  const pixels = Float32Array.from({ length: 256 * 256 }, (_, index) =>
    flatHeight ?? (450 + 80 * Math.sin(2 * Math.PI * (index % 256) / 255) * Math.sin(2 * Math.PI * Math.floor(index / 256) / 255)));
  const png = Buffer.from(await compiled.exports.lercToTerrarium(new Uint8Array(32), () => ({ width: 256, height: 256, pixels: [pixels] }))).toString('base64');
  const hits = { mapzen: 0, usgs: 0, instrumented: 0 };
  const transport = { responses: [], dropped: 0 };
  let failure = fail3dep, first3depRequestAt = null, delayedReleaseAt = null;
  let mapzenFailure = false, pendingStallMs = stallPageMs;
  const mapzen = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';
  return {
    hits, transport, fail3dep: value => { failure = value; }, failMapzen: value => { mapzenFailure = value; }, waitTimeoutMs: 45000,
    async isolate(call) {
      // Catch every request before network I/O, including workers. This fixture
      // also runs on older Chromium versions without CDP allow-list patterns.
      await call('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    },
    async setup(call) {
      await call('Page.addScriptToEvaluateOnNewDocument', { source: `window.__terrainAcceptanceAnnouncements=[];new MutationObserver(()=>{const text=document.querySelector('.toast')?.textContent;if(text&&!window.__terrainAcceptanceAnnouncements.includes(text))window.__terrainAcceptanceAnnouncements.push(text);}).observe(document,{subtree:true,childList:true,characterData:true});` });
    },
    async intercept({ requestId, request }, call) {
      const url = new URL(request.url);
      const fulfill = (body, type, status = 200) => call('Fetch.fulfillRequest', {
        requestId, responseCode: status, responseHeaders: [
          { name: 'Content-Type', value: type }, { name: 'Access-Control-Allow-Origin', value: '*' },
        ], body,
      });
      if (url.origin === origin.origin && /^\/assets\/maplibre-gl-[\w-]+\.js$/.test(url.pathname)) {
        let js = await readFile(`dist/client${url.pathname}`, 'utf8');
        const name = js.match(/([\w$]+) as Map,/)[1];
        assert.ok(name, 'instrument the actual built Map class, only in this disposable browser response');
        const observe = traceReadiness ? `if(!observed.has(this)){observed.add(this);(${observeTerrainReadiness.toString()})(this,original,${terrainReadinessTransitionRecorder.toString()});}` : '';
        js += `\n;{const original=${name}.prototype.on,observed=new WeakSet();${name}.prototype.on=function(...args){if(this.getContainer().id==='map-canvas'){window.__terrainAcceptanceMap=this;${observe}}return original.apply(this,args);};}\n`;
        await fulfill(Buffer.from(js).toString('base64'), 'text/javascript'); hits.instrumented++;
        return true;
      }
      const usgs = url.origin === origin.origin && url.pathname === '/api/3dep-dem-tile';
      if (usgs || request.url.startsWith(mapzen)) {
        hits[usgs ? 'usgs' : 'mapzen']++;
        const failed = usgs ? failure : mapzenFailure;
        const response = { requestedAt: Date.now(), provider: usgs ? 'usgs-3dep' : 'mapzen', status: failed ? 503 : 200, completedAt: null };
        if (traceReadiness) {
          if (transport.responses.length === 256) { transport.responses.splice(128, 1); transport.dropped++; }
          transport.responses.push(response);
        }
        // Freeze the real page before its first 3DEP answer is delivered, as a
        // long software-rendered frame does. The answers then wait, unread, in
        // the page's queue. Nothing about the application's clock is changed.
        if (usgs && pendingStallMs > 0) {
          const until = pendingStallMs;
          pendingStallMs = 0;
          void call('Runtime.evaluate', { expression: `(()=>{const end=performance.now()+${until};while(performance.now()<end);})()` });
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        // A bounded shared release time allows early real DEM progress while
        // delaying the remaining successful synthetic responses past 10 s.
        if (usgs && !failed && delay3dep) {
          first3depRequestAt ??= response.requestedAt;
          if (hits.usgs > delay3dep.after) {
            // Do not assume the ninth request arrives promptly: the renderer
            // and two-slot transport queue can defer it for several seconds.
            // One shared gate guarantees the first held response waits at least
            // six seconds, without compounding the delay on subsequent requests.
            delayedReleaseAt ??= Math.max(first3depRequestAt + delay3dep.releaseAfterMs,
              response.requestedAt + delay3dep.minimumHoldMs);
            const remaining = delayedReleaseAt - Date.now();
            if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
          }
        }
        if (failed) await fulfill(Buffer.from(usgs ? 'Synthetic 3DEP outage' : 'Synthetic Mapzen outage').toString('base64'), 'text/plain', 503);
        else await fulfill(png, 'image/png');
        response.completedAt = Date.now();
        return true;
      }
      if (url.origin !== origin.origin && /^https?:$/.test(url.protocol)) {
        const style = url.pathname.includes('/styles/') || url.pathname.endsWith('/style.json');
        const body = style ? JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'test-background', type: 'background', paint: { 'background-color': '#172832' } }] }) : 'Unrelated provider isolated in synthetic terrain test';
        await fulfill(Buffer.from(body).toString('base64'), style ? 'application/json' : 'text/plain', style ? 200 : 503);
        return true;
      }
      return false;
    },
  };
}
