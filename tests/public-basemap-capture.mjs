// Explicit public readback, separate from every synthetic/loopback test.
// Invoke directly, never through the ordinary *.test.mjs suite.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { release } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { applicationIdentity } from '../scripts/build-identity.mjs';
import { publicBrowser, pause } from './public-basemap-browser.mjs';
import { PUBLIC_ORIGIN, CAPTURE_URL, publicIdentity, identityMatches, traceSnapshot, compactTrace, networkCollector } from './public-basemap-observations.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => JSON.stringify(value, null, 2) + '\n';
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const aircraftSelector = 'select[aria-label="Kansas Sky aircraft"]';
const cameraSelector = '.kansas-sky-camera';
const steps = ['identity-before', 'map', 'aircraft', 'follow', 'orbit', 'wheel', 'phone', 'desktop', 'midnight', 'identity-after'];
const knownErrors = new Set(['PUBLIC_IDENTITY_INVALID', 'PUBLIC_IDENTITY_MISMATCH', 'PUBLIC_IDENTITY_UNAVAILABLE',
  'NATIVE_TRACE_INVALID', 'NATIVE_TRACE_UNAVAILABLE', 'CAPTURE_DEADLINE', 'CONTROL_UNAVAILABLE', 'CONTROL_OBSCURED',
  'AIRCRAFT_UNAVAILABLE', 'STATE_NOT_OBSERVED', 'BROWSER_TRANSPORT_CLOSED', 'BROWSER_PROTOCOL_ERROR',
  'BROWSER_COMMAND_TIMEOUT', 'PAGE_EVALUATION_FAILED', 'SANDBOXED_NON_ROOT_BROWSER_REQUIRED']);

export async function capture() {
  if (process.env.KFM_PUBLIC_BASEMAP_CAPTURE !== '1') throw new Error('PUBLIC_CAPTURE_REQUIRES_EXPLICIT_OPT_IN');
  if (!process.env.KFM_PUBLIC_BASEMAP_ARTIFACTS) throw new Error('PUBLIC_CAPTURE_REQUIRES_ARTIFACT_DIRECTORY');
  const directory = resolve(process.env.KFM_PUBLIC_BASEMAP_ARTIFACTS);
  const fromRoot = relative(root, directory);
  if (!fromRoot.startsWith('..' + '/') && fromRoot !== '..') throw new Error('ARTIFACTS_MUST_BE_OUTSIDE_CHECKOUT');
  if (git(['status', '--porcelain'])) throw new Error('CAPTURE_REQUIRES_CLEAN_CHECKOUT');
  const expected = publicIdentity(await applicationIdentity(root));
  await mkdir(directory, { recursive: true });
  const report = {
    profile: 'kfm.public-basemap-capture.v1', startedAt: new Date().toISOString(), outcome: 'INCOMPLETE',
    scope: 'One live public UI sequence. No synthetic substitutions, private map hooks, mutation controls or deployment. Source-input identity only. No provider root cause or repair inferred.',
    source: { commit: git(['rev-parse', 'HEAD']), tree: git(['rev-parse', 'HEAD^{tree}']), expectedInputs: expected, files: {} },
    environment: { node: process.version, platform: process.platform, arch: process.arch, kernel: release(),
      runnerImage: /^[\w.-]{1,80}$/.test(process.env.ImageVersion ?? '') ? process.env.ImageVersion : null },
    input: { browser: 'Sandbox enabled; disposable profile; software WebGL',
      buttons: 'Native pointer input', selections: 'Visible HTML select change events', mapWheel: 'Native CDP mouseWheel' },
    coverage: { network: 'Page target enabled before first navigation; worker and server-to-provider traffic NOT_CAPTURED',
      trace: 'Existing opt-in trace starts after Map construction; constructor-synchronous events NOT_CAPTURED',
      view: 'Conservative bounds/zoom relation, not screen coverage or current load success' },
    steps: Object.fromEntries(steps.map(name => [name, { outcome: 'NOT_RUN' }])), snapshots: [],
    identityBefore: null, identityAfter: null, selectedAircraft: null, pageExceptions: 0, consoleErrors: 0,
  };
  for (const path of ['tests/public-basemap-capture.mjs', 'tests/public-basemap-browser.mjs', 'tests/public-basemap-observations.mjs',
    '.github/workflows/public-basemap-capture.yml', 'scripts/build-identity.mjs', 'app/page.tsx',
    'app/aviation-layer-control.tsx', 'app/kansas-sky-control.tsx', 'app/basemap-diagnostics.ts']) {
    report.source.files[path] = hash(await readFile(join(root, path)));
  }
  const network = networkCollector();
  const deadline = Date.now() + 480_000;
  let browser, call, evaluate, activeStep = 'identity-before', navigated = false;
  const budget = () => { if (Date.now() >= deadline) throw new Error('CAPTURE_DEADLINE'); };
  const readIdentity = async () => {
    let response;
    try {
      response = await fetch(PUBLIC_ORIGIN + '/api/build', { redirect: 'error', signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json' } });
      if (!response.ok) throw new Error('PUBLIC_IDENTITY_UNAVAILABLE');
      return publicIdentity(await response.json());
    } catch (error) {
      throw new Error(error.message === 'PUBLIC_IDENTITY_INVALID' ? error.message : 'PUBLIC_IDENTITY_UNAVAILABLE');
    }
  };
  const wait = async (fn, args = [], timeoutMs = 20_000) => {
    const until = Math.min(Date.now() + timeoutMs, deadline);
    while (Date.now() < until) {
      const result = await evaluate(fn, ...args);
      if (result) return result;
      await pause(100);
    }
    budget();
    throw new Error('STATE_NOT_OBSERVED');
  };
  const activate = async selector => {
    budget();
    const point = await evaluate(selector => {
      const element = document.querySelector(selector);
      if (!element || element.disabled || element.closest('[hidden],[inert],[aria-hidden="true"]')) return null;
      element.scrollIntoView({ block: 'center', behavior: 'instant' });
      const rect = element.getBoundingClientRect(), x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      return { x, y, hit: rect.width > 0 && rect.height > 0 && x > 0 && x < innerWidth && y > 0 && y < innerHeight
        && element.contains(document.elementFromPoint(x, y)) };
    }, selector);
    if (!point) throw new Error('CONTROL_UNAVAILABLE');
    if (!point.hit) throw new Error('CONTROL_OBSCURED');
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
  };
  const changeSelect = async (selector, value) => {
    // Inspect visibility/hit target before dispatching the control's ordinary
    // change event. No application state or private Map API access.
    await evaluate(selector => document.querySelector(selector)?.scrollIntoView({ block: 'center', behavior: 'instant' }), selector);
    const changed = await evaluate((selector, value) => {
      const element = document.querySelector(selector), rect = element?.getBoundingClientRect();
      if (!element || element.disabled || element.closest('[hidden],[inert],[aria-hidden="true"]') || !rect?.width || !rect?.height
          || !element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
          || ![...element.options].some(option => option.value === value)) return false;
      element.focus();
      element.value = value;
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, selector, value);
    if (!changed) throw new Error('CONTROL_UNAVAILABLE');
  };
  const snapshot = async name => {
    const value = await evaluate(() => {
      const selected = document.querySelector('select[aria-label="Kansas Sky aircraft"]');
      const camera = document.querySelector('.kansas-sky-camera button[aria-pressed="true"]')?.textContent.trim();
      const sky = document.querySelector('.kansas-sky');
      const drawn = sky?.textContent.match(/([\d,]+) aircraft drawn/);
      const warnings = [...document.querySelectorAll('.runtime-degraded-banner')].map(element =>
        /basemap tiles are unavailable/i.test(element.textContent) ? 'TILES_UNAVAILABLE'
          : /basemap source reported an error/i.test(element.textContent) ? 'SOURCE_ERROR' : 'OTHER_DEGRADED');
      return {
        trace: window.__kfmBasemapTrace?.snapshot() ?? null,
        ui: { viewport: [innerWidth, innerHeight],
          projection: ['globe', 'mercator'].includes(document.querySelector('#map-canvas')?.getAttribute('data-projection'))
            ? document.querySelector('#map-canvas').getAttribute('data-projection') : null,
          canvasPresent: !!document.querySelector('.maplibregl-canvas'), warnings,
          aircraftControlsPresent: !!selected, aircraftLayerEnabled: !!document.querySelector('input[aria-label="Hide airspace and aviation layers"]')?.checked,
          selected: /^[a-f0-9]{6}$/i.test(selected?.value ?? '') ? selected.value : null,
          camera: ['Free map', 'Follow', 'Orbit'].includes(camera) ? camera : null,
          aircraftDrawn: drawn ? Number(drawn[1].replaceAll(',', '')) : null,
          basemap: document.querySelector('select[aria-label="Appearance basemap"]')?.value === 'midnight' ? 'midnight' : null },
      };
    });
    if (!value.trace) throw new Error('NATIVE_TRACE_UNAVAILABLE');
    const trace = traceSnapshot(value.trace), bytes = json(trace);
    await writeFile(join(directory, name + '-trace.json'), bytes);
    const image = Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64');
    await writeFile(join(directory, name + '.png'), image);
    const row = { name, at: new Date().toISOString(), ui: value.ui, trace: compactTrace(trace),
      traceArtifact: { file: name + '-trace.json', sha256: hash(bytes) },
      screenshot: { file: name + '.png', sha256: hash(image) } };
    report.snapshots.push(row);
    return row;
  };
  const finish = name => { report.steps[name] = { outcome: 'OBSERVED', at: new Date().toISOString() }; };
  try {
    report.identityBefore = await readIdentity();
    if (!identityMatches(expected, report.identityBefore)) throw new Error('PUBLIC_IDENTITY_MISMATCH');
    finish('identity-before');
    activeStep = 'map';
    browser = await publicBrowser();
    report.environment.browser = await browser.call('Browser.getVersion');
    const { targetId } = await browser.call('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await browser.call('Target.attachToTarget', { targetId, flatten: true });
    call = (method, params = {}) => browser.call(method, params, sessionId);
    evaluate = async (fn, ...args) => {
      budget();
      const result = await call('Runtime.evaluate', { expression: '(' + fn.toString() + ')(' + args.map(value => JSON.stringify(value)).join(',') + ')',
        awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw new Error('PAGE_EVALUATION_FAILED');
      return result.result.value;
    };
    browser.listeners.add(message => {
      if (message.sessionId !== sessionId) return;
      network.observe(message.method, message.params);
      if (message.method === 'Runtime.exceptionThrown') report.pageExceptions++;
      if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') report.consoleErrors++;
    });
    await call('Runtime.enable');
    await call('Page.enable');
    await call('Network.enable');
    await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    report.networkEnabledAt = new Date().toISOString();
    await call('Page.navigate', { url: CAPTURE_URL });
    navigated = true;
    await wait(() => !!window.__kfmBasemapTrace && !!document.querySelector('.sky-topic-launch')
      && !!document.querySelector('.maplibregl-canvas') && document.querySelector('#map-canvas')?.getAttribute('data-projection') === 'globe', [], 60_000);
    await snapshot('map');
    finish('map');
    activeStep = 'aircraft';
    await activate('.sky-topic-launch');
    await wait(() => !!document.querySelector('select[aria-label="Kansas Sky aircraft"]'));
    const choice = await wait(selector => {
      const options = [...(document.querySelector(selector)?.options ?? [])].filter(option => /^[a-f0-9]{6}$/i.test(option.value));
      const preferred = options.find(option => /\bAAL1179\b/i.test(option.textContent));
      const chosen = preferred ?? options[0];
      if (!chosen) return false;
      return { value: chosen.value, label: chosen.textContent.replace(/[^a-z0-9 ·()._-]/gi, '').slice(0, 100),
        preferredFlightPresent: !!preferred, observedOptionCount: options.length };
    }, [aircraftSelector], 60_000);
    report.selectedAircraft = choice;
    await changeSelect(aircraftSelector, choice.value);
    await wait(() => document.querySelector('.kansas-sky-camera button:nth-child(2)')?.disabled === false);
    await snapshot('aircraft');
    finish('aircraft');
    for (const [name, position, title] of [['follow', 2, 'Follow'], ['orbit', 3, 'Orbit']]) {
      activeStep = name;
      const previousAt = await evaluate(() => window.__kfmBasemapTrace.snapshot().events.at(-1)?.at ?? -1);
      await activate(cameraSelector + ' button:nth-child(' + position + ')');
      await wait((title, previousAt) => document.querySelector('.kansas-sky-camera button[aria-pressed="true"]')?.textContent.trim() === title
        && window.__kfmBasemapTrace.snapshot().events.some(event => event.event === 'movestart' && event.at > previousAt), [title, previousAt]);
      await pause(1_500);
      await snapshot(name);
      finish(name);
    }
    activeStep = 'wheel';
    if (await evaluate(() => document.querySelector('.layer-panel')?.getAttribute('aria-hidden') === 'false')) {
      await activate('[aria-label="Close Explorer navigation"]');
    }
    const point = await wait(() => {
      const canvas = document.querySelector('.maplibregl-canvas'), rect = canvas?.getBoundingClientRect();
      if (!rect) return false;
      for (const [fx, fy] of [[0.6, 0.45], [0.5, 0.5], [0.7, 0.35]]) {
        const x = rect.x + rect.width * fx, y = rect.y + rect.height * fy;
        if (canvas.contains(document.elementFromPoint(x, y))) return { x, y };
      }
      return false;
    });
    const beforeWheel = await evaluate(() => window.__kfmBasemapTrace.snapshot().events.at(-1)?.at ?? -1);
    await call('Input.dispatchMouseEvent', { type: 'mouseWheel', ...point, deltaX: 0, deltaY: -180, modifiers: 2 });
    await wait(previousAt => document.querySelector('.kansas-sky-camera button[aria-pressed="true"]')?.textContent.trim() === 'Free map'
      && window.__kfmBasemapTrace.snapshot().events.some(event => event.event === 'zoomstart' && event.at > previousAt), [beforeWheel]);
    await pause(1_500);
    await snapshot('wheel');
    finish('wheel');
    for (const [name, width, height] of [['phone', 375, 844], ['desktop', 1440, 900]]) {
      activeStep = name;
      await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await wait((width, height) => innerWidth === width && innerHeight === height
        && window.__kfmBasemapTrace.snapshot().events.some(event => event.event === 'resize' && event.viewport[0] === width && event.viewport[1] === height), [width, height]);
      await pause(500);
      const observed = await snapshot(name);
      if (observed.ui.selected !== choice.value) throw new Error('STATE_NOT_OBSERVED');
      finish(name);
    }
    activeStep = 'midnight';
    const retainedFailure = report.snapshots.at(-1).trace.firstFailure;
    await activate('.map-dock-map-menu > summary');
    await activate('[aria-label="Style and basemap"]');
    await wait(() => document.querySelector('.map-utility-panel')?.getAttribute('aria-hidden') === 'false');
    await changeSelect('select[aria-label="Appearance basemap"]', 'midnight');
    await wait(() => window.__kfmBasemapTrace.snapshot().events.some(event => event.event === 'style.load' && event.basemap === 'midnight'), [], 30_000);
    await pause(1_500);
    const midnight = await snapshot('midnight');
    if (midnight.ui.selected !== choice.value) throw new Error('STATE_NOT_OBSERVED');
    if (retainedFailure && JSON.stringify(midnight.trace.firstFailure) !== JSON.stringify(retainedFailure)) throw new Error('STATE_NOT_OBSERVED');
    finish('midnight');
  } catch (error) {
    report.steps[activeStep] = { outcome: 'INCOMPLETE', reason: knownErrors.has(error.message) ? error.message : 'CAPTURE_OPERATION_FAILED', at: new Date().toISOString() };
    if (evaluate && navigated) {
      try { await snapshot('incomplete'); } catch { report.incompleteSnapshotUnavailable = true; }
    }
  } finally {
    if (report.identityBefore) {
      try {
        report.identityAfter = await readIdentity();
        if (identityMatches(expected, report.identityAfter)) finish('identity-after');
        else report.steps['identity-after'] = { outcome: 'INCOMPLETE', reason: 'PUBLIC_IDENTITY_MISMATCH' };
      } catch { report.steps['identity-after'] = { outcome: 'INCOMPLETE', reason: 'PUBLIC_IDENTITY_UNAVAILABLE' }; }
    }
    if (browser) {
      try { await browser.close(); report.browserClosed = true; }
      catch { report.browserClosed = false; }
    }
    report.network = network.snapshot();
    report.outcome = steps.every(name => report.steps[name].outcome === 'OBSERVED') && report.browserClosed === true ? 'SEQUENCE_COMPLETED' : 'INCOMPLETE';
    report.originalAircraftScenario = report.selectedAircraft?.preferredFlightPresent === true;
    report.finishedAt = new Date().toISOString();
    const bytes = json(report), sha256 = hash(bytes);
    await writeFile(join(directory, 'capture.json'), bytes);
    await writeFile(join(directory, 'capture.sha256'), sha256 + '  capture.json\n');
    // Pretty, bounded lines survive log transport without a single huge TAP
    // diagnostic. The digest binds the exact saved JSON including its newline.
    console.log('KFM_BASEMAP_REPORT_BEGIN ' + sha256);
    process.stdout.write(bytes);
    console.log('KFM_BASEMAP_REPORT_END ' + sha256);
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exitCode = (await capture()).outcome === 'SEQUENCE_COMPLETED' ? 0 : 1; }
  catch (error) {
    const code = /^[A-Z_]+$/.test(error.message) ? error.message : 'CAPTURE_SETUP_FAILED';
    console.error(code);
    process.exitCode = 1;
  }
}
