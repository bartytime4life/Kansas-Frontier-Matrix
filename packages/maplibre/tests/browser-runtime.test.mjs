import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { release, tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { launchBrowser, waitFor } from "./browser-support.mjs";
import { archiveResponse } from "./pmtiles-range.mjs";

const repository = fileURLToPath(new URL("../../../", import.meta.url));
const packageRoot = fileURLToPath(new URL("../", import.meta.url));
const fixture = fileURLToPath(new URL("./browser-fixture/", import.meta.url));
const rendererPatch = "configs/dependency-patches/maplibre-gl-6.9.0.patch";
const artifacts = process.env.KFM_MAPLIBRE_BROWSER_ARTIFACTS;
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const git = args => execFileSync("git", args, { cwd: repository, encoding: "utf8" }).trim();
const observations = {
  profile: "kfm.maplibre.browser-runtime-observations.v1",
  scope: "Eleven synthetic scenarios across ten probe families: startup/data/query/style/churn/image-source checks, headed/headless canvas parity, synthetic DEM lifecycle and PMTiles vector byte-range loading/recovery. No application-flow, approved visual baseline, full readiness, physical-GPU memory, long-session, source-admission or release claim.",
  startedAt: new Date().toISOString(),
  source: { commit: git(["rev-parse", "HEAD"]), tree: git(["rev-parse", "HEAD^{tree}"]), clean: git(["status", "--porcelain"]) === "", files: {} },
  toolchain: {
    node: process.version, platform: process.platform, architecture: process.arch, kernel: release(),
    pnpm: process.env.npm_config_user_agent?.match(/\bpnpm\/([^ ]+)/)?.[1] ?? null,
    runnerImage: process.env.ImageOS ?? null, runnerImageVersion: process.env.ImageVersion ?? null,
    rendering: "Chrome with ANGLE SwiftShader; headless cases plus a headed/headless canvas comparison. WebGL is disabled explicitly in the failure scenario.",
    uid: process.getuid?.() ?? null,
    display: process.env.DISPLAY ?? null,
    xvfbVersion: process.env.KFM_TEST_XVFB_VERSION ?? null,
    xvfbScreen: process.env.KFM_TEST_XVFB_SCREEN ?? null,
  },
  builtAssets: {},
  cases: [],
  readinessProfileWritten: false,
};
let server, origin, buildRoot;
const served = [];

before(async () => {
  const pkg = JSON.parse(await readFile(join(packageRoot, "package.json")));
  observations.toolchain.declaredMapLibre = pkg.dependencies["maplibre-gl"];
  observations.toolchain.declaredVite = pkg.devDependencies.vite;
  observations.toolchain.declaredPmtiles = pkg.devDependencies.pmtiles;
  for (const name of ["maplibre-gl", "vite", "pmtiles"]) {
    const installed = JSON.parse(await readFile(join(packageRoot, "node_modules", name, "package.json")));
    observations.toolchain[name] = installed.version;
    assert.equal(installed.version, pkg.dependencies[name] ?? pkg.devDependencies[name], `${name} resolves to its declared exact version`);
  }
  const rendererRequire = createRequire(await realpath(join(packageRoot, "node_modules/maplibre-gl/package.json")));
  const styleSpec = JSON.parse(await readFile(rendererRequire.resolve("@maplibre/maplibre-gl-style-spec/package.json")));
  observations.toolchain.styleSpec = styleSpec.version;
  const workspace = JSON.parse(await readFile(join(repository, "package.json")));
  observations.toolchain.declaredPackageManager = workspace.packageManager;
  const inputs = [
    "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml",
    "configs/dependency-patches/picomatch-4.0.7.patch", rendererPatch, "packages/maplibre/package.json",
    ".github/workflows/maplibre-browser-runtime.yml", "tools/ci/corepack/package-lock.json",
    "packages/maplibre/tests/browser-runtime.test.mjs", "packages/maplibre/tests/browser-support.mjs",
    "packages/maplibre/tests/browser-report.mjs", "packages/maplibre/tests/pmtiles-range.mjs",
    "packages/maplibre/tests/pmtiles-fixtures.test.ts",
  ];
  for (const folder of [join(packageRoot, "src"), fixture]) {
    for (const name of await readdir(folder)) inputs.push(relative(repository, join(folder, name)));
  }
  for (const path of inputs.sort()) observations.source.files[path] = hash(await readFile(join(repository, path)));
  observations.toolchain.mapLibrePatch = {
    path: rendererPatch,
    sha256: observations.source.files[rendererPatch],
    installedFiles: {},
  };
  for (const path of ["src/source/raster_dem_tile_source.ts", "dist/maplibre-gl.mjs", "dist/maplibre-gl-dev.mjs"]) {
    observations.toolchain.mapLibrePatch.installedFiles[path] = hash(await readFile(join(packageRoot, "node_modules/maplibre-gl", path)));
  }

  buildRoot = await mkdtemp(join(tmpdir(), "kfm-maplibre-browser-build-"));
  await build({ root: fixture, configFile: false, logLevel: "warn", build: {
    outDir: buildRoot, emptyOutDir: true, target: "es2022", assetsInlineLimit: 0,
    rolldownOptions: { input: { startup: join(fixture, "index.html"), data: join(fixture, "data.html"), images: join(fixture, "images.html"), churn: join(fixture, "churn.html"), terrain: join(fixture, "terrain.html"), pmtiles: join(fixture, "pmtiles.html") } },
  } });
  const assets = new Map();
  async function collect(folder) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) await collect(path);
      else {
        const key = "/" + relative(buildRoot, path).split("\\").join("/");
        const bytes = await readFile(path);
        assets.set(key, bytes);
        observations.builtAssets[key] = hash(bytes);
      }
    }
  }
  await collect(buildRoot);
  assert.ok([...assets.keys()].some(path => /maplibre-gl-worker.*\.js$/.test(path)), "Vite emits a real worker asset");
  server = createServer((request, response) => {
    const requested = new URL(request.url, "http://127.0.0.1").pathname;
    const page = requested === "/allowed" || requested === "/denied";
    const key = requested === "/data" ? "/data.html" : requested === "/images" ? "/images.html" : requested === "/churn" ? "/churn.html" : requested === "/terrain" ? "/terrain.html" : requested === "/pmtiles" ? "/pmtiles.html" : page ? "/index.html" : requested;
    const bytes = assets.get(key);
    const intentionalDemFailure = requested === "/terrain-unavailable.png";
    const intentionalArchiveFailure = requested === "/pmtiles-unavailable.pmtiles";
    const archive = bytes && key.endsWith(".pmtiles") ? archiveResponse(bytes, request.headers.range) : null;
    const status = intentionalDemFailure || intentionalArchiveFailure ? 503 : archive?.status ?? (bytes ? 200 : 404);
    served.push({ path: requested, status, ...(archive ? archive.observation : {}),
      ...(intentionalArchiveFailure ? { requestRange: request.headers.range ?? null } : {}),
      ...(bytes && key.endsWith(".png") ? { sha256: hash(bytes), bytes: bytes.length } : {}) });
    response.setHeader("Content-Security-Policy", [
      "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:", "connect-src 'self'", "object-src 'none'", "base-uri 'none'",
      "frame-ancestors 'none'", `worker-src ${requested === "/denied" ? "'none'" : "'self'"}`,
    ].join("; "));
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    if (archive) {
      response.writeHead(status, archive.headers);
      response.end(archive.body);
      return;
    }
    const contentType = key.endsWith(".html") ? "text/html" : key.endsWith(".css") ? "text/css" : key.endsWith(".png") && bytes ? "image/png" : "text/javascript";
    response.writeHead(status, { "Content-Type": intentionalDemFailure || intentionalArchiveFailure ? "text/plain" : contentType });
    response.end(intentionalArchiveFailure ? "Intentional synthetic PMTiles failure" : intentionalDemFailure ? "Intentional synthetic DEM tile failure" : bytes ?? "Not found");
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
}, { timeout: 60_000 });

after(async () => {
  observations.finishedAt = new Date().toISOString();
  observations.allScenariosPassed = observations.cases.length === 11 && observations.cases.every(c => c.outcome === "PASS");
  const report = JSON.stringify(observations, null, 2) + "\n";
  // Keep machine-readable observations in logs as well as expiring artifacts.
  console.log("KFM_MAPLIBRE_OBSERVATIONS " + JSON.stringify({ sha256: hash(report), report: observations }));
  if (artifacts) {
    await mkdir(artifacts, { recursive: true });
    await writeFile(join(artifacts, "browser-observations.json"), report);
  }
  if (server?.listening) {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
  if (buildRoot) await rm(buildRoot, { recursive: true, force: true });
});

async function scenario(t, name, path, args, verify, probe = "kfmStartupProbe") {
  const record = { name, probe, fixturePath: path, outcome: "FAIL", startedAt: new Date().toISOString(), extraBrowserArgs: args, checkpoints: [] };
  const started = performance.now();
  observations.cases.push(record);
  const start = served.length;
  let browser;
  async function capture() {
    record.requests = served.slice(start);
    if (!browser) return;
    record.policyViolations = await browser.evaluate(`window.${probe}?.policyViolations ?? []`);
    if (probe === "kfmPmtilesProbe") record.native = await browser.evaluate("window.kfmPmtilesProbe.observations()");
    if (artifacts) {
      await mkdir(artifacts, { recursive: true });
      await writeFile(join(artifacts, `${name}.png`), await browser.screenshot());
    }
  }
  try {
    browser = await launchBrowser(t, args);
    record.browser = browser.version;
    record.launch = browser.launch;
    await browser.navigate(origin + path);
    await waitFor(browser, `Boolean(window.${probe})`);
    record.environment = await browser.evaluate(`({
      viewport: { width: innerWidth, height: innerHeight },
      devicePixelRatio, language: navigator.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      userAgent: navigator.userAgent
    })`);
    record.result = await browser.evaluate(`window.${probe}.settled`);
    const verifyDisposal = await verify(browser, record.result, served.slice(start), record);
    assert.deepEqual(browser.pageErrors, [], "no uncaught browser exception");
    assert.ok(browser.requests.every(url => new URL(url).origin === origin), "only loopback fixture requests");
    await capture();
    record.disposal = await browser.evaluate(`window.${probe}.dispose()`);
    if (probe === "kfmStartupProbe") assert.equal(record.disposal.snapshot.state, "DISPOSED");
    else {
      assert.equal(record.disposal.removed, true, "the renderer emitted its remove event");
      assert.deepEqual(record.disposal.rendererErrors, record.expectedRendererErrors ?? [], "only explicitly checked renderer errors are allowed");
      assert.deepEqual(record.policyViolations, [], "direct-renderer fixture stays within its CSP");
    }
    assert.equal(record.disposal.canvases, 0, "disposal removes the renderer canvas");
    if (verifyDisposal) await verifyDisposal(record.disposal);
    record.outcome = "PASS";
  } catch (error) {
    record.error = String(error.message ?? error);
    try { await capture(); } catch { /* Preserve the original failure, including browser startup failures. */ }
    throw error;
  } finally {
    record.finishedAt = new Date().toISOString();
    record.durationMs = Math.round(performance.now() - started);
  }
}

test("worker_csp_loading: emitted same-origin worker initializes under worker-src self", { timeout: 45_000 }, async t => {
  await scenario(t, "same-origin-worker", "/allowed", [], async (browser, result, requests) => {
    assert.equal(result.webgl.available, true, "positive scenario requires actual WebGL2");
    assert.equal(result.snapshot.state, "READY");
    assert.equal(result.errorCode, null);
    assert.equal(result.canvasesBeforeDispose, 1);
    assert.ok(requests.some(r => /maplibre-gl-worker.*\.js$/.test(r.path) && r.status === 200), "worker asset was actually served");
    assert.deepEqual(await browser.evaluate("window.kfmStartupProbe.policyViolations"), []);
  });
});

test("webgl2_failure_handling: a browser with WebGL disabled settles into a finite error", { timeout: 45_000 }, async t => {
  await scenario(t, "webgl-disabled", "/allowed", ["--disable-webgl"], async (_browser, result, requests) => {
    assert.equal(result.webgl.available, false);
    assert.equal(result.snapshot.state, "ERROR");
    assert.equal(result.snapshot.reason, "MAP_RUNTIME_ERROR");
    assert.equal(result.errorCode, "MAP_RUNTIME_INITIALIZATION_FAILED");
    assert.equal(result.canvasesBeforeDispose, 0);
    assert.ok(!requests.some(r => /maplibre-gl-worker.*\.js$/.test(r.path)), "no renderer worker starts without WebGL2");
  });
});

test("worker_csp_loading: denying worker-src settles into a finite error", { timeout: 45_000 }, async t => {
  await scenario(t, "worker-csp-denied", "/denied", [], async (browser, result) => {
    assert.equal(result.webgl.available, true, "CSP denial must not be mistaken for missing WebGL2");
    assert.equal(result.snapshot.state, "ERROR");
    assert.equal(result.snapshot.reason, "MAP_RUNTIME_ERROR");
    assert.equal(result.errorCode, "MAP_RUNTIME_INITIALIZATION_FAILED");
    await waitFor(browser, "window.kfmStartupProbe.policyViolations.some(event => event.directive === 'worker-src')");
  });
});

const featureIds = features => features.map(feature => feature.id).sort((a, b) => a - b);
function dataReady(result, requests) {
  assert.equal(result.webgl.available, true);
  assert.equal(result.rendererLoaded, true);
  assert.equal(result.canvasesBeforeDispose, 1);
  assert.deepEqual(result.initial.rendererErrors, []);
  assert.deepEqual(featureIds(result.initial.visible), [101, 202]);
  assert.ok(requests.some(r => /maplibre-gl-worker.*\.js$/.test(r.path) && r.status === 200));
}

async function checkpoint(browser, record, name, expression, captureScreenshot = true) {
  const observed = await browser.evaluate(expression);
  record.checkpoints.push({ name, observed });
  if (artifacts && captureScreenshot) {
    await mkdir(artifacts, { recursive: true });
    await writeFile(join(artifacts, `${record.name}-${name}.png`), await browser.screenshot());
  }
  return observed;
}

test("geojson_set_data: move, replace, clear and restore preserve the expected visible identities", { timeout: 60_000 }, async t => {
  await scenario(t, "geojson-updates", "/data", [], async (browser, result, requests, record) => {
    dataReady(result, requests);
    const moved = await checkpoint(browser, record, "moved", `window.kfmDataProbe.replace("moved")`);
    assert.equal(moved.loaded, true);
    assert.deepEqual(featureIds(moved.visible), [101, 202]);
    assert.equal(moved.visible.find(f => f.id === 101).properties.revision, 1);
    const moveQueries = await checkpoint(browser, record, "move-queries", `({
      old: window.kfmDataProbe.at([-8, 6], {layers: ["points"]}),
      current: window.kfmDataProbe.at([8, 6], {layers: ["points"]})
    })`);
    assert.deepEqual(moveQueries.old.features, [], "the old location no longer returns the moved point");
    assert.deepEqual(featureIds(moveQueries.current.features), [101]);
    const replaced = await checkpoint(browser, record, "replaced", `window.kfmDataProbe.replace("replaced")`);
    assert.deepEqual(featureIds(replaced.visible), [202, 303], "the replaced ID is absent");
    assert.equal(replaced.visible.find(f => f.id === 303).properties.revision, 2);
    const empty = await checkpoint(browser, record, "cleared", `window.kfmDataProbe.replace("empty")`);
    assert.deepEqual(empty.visible, [], "clearing the source leaves no rendered feature");
    const restored = await checkpoint(browser, record, "restored", `window.kfmDataProbe.replace("original")`);
    assert.deepEqual(featureIds(restored.visible), [101, 202]);
    assert.equal(restored.visible.find(f => f.id === 101).properties.revision, 0);
  }, "kfmDataProbe");
});

test("query_rendered_features: spatial, layer and property filters follow rendered visibility and camera changes", { timeout: 60_000 }, async t => {
  await scenario(t, "rendered-queries", "/data", [], async (browser, result, requests, record) => {
    dataReady(result, requests);
    const queries = await checkpoint(browser, record, "initial-queries", `({
      layered: window.kfmDataProbe.at([-8, 6]),
      pointsOnly: window.kfmDataProbe.at([-8, 6], {layers: ["points"]}),
      selectedFilter: window.kfmDataProbe.at([-8, 6], {layers: ["points"], filter: ["==", ["get", "category"], "selected"]}),
      excludedFilter: window.kfmDataProbe.at([-8, 6], {layers: ["points"], filter: ["==", ["get", "category"], "secondary"]}),
      secondaryFilter: window.kfmDataProbe.at([8, -6], {layers: ["points"], filter: ["==", ["get", "category"], "secondary"]}),
      box: window.kfmDataProbe.box([-8, 6], 18, {layers: ["points"]}),
      empty: window.kfmDataProbe.at([0, 0], {layers: ["points"]})
    })`);
    assert.deepEqual(queries.layered.features.map(f => [f.layer, f.id]), [["highlight", 101], ["points", 101]], "topmost layer is returned first");
    assert.deepEqual(featureIds(queries.pointsOnly.features), [101]);
    assert.equal(queries.pointsOnly.features[0].source, "fixture");
    assert.deepEqual(featureIds(queries.selectedFilter.features), [101]);
    assert.deepEqual(queries.excludedFilter.features, []);
    assert.deepEqual(featureIds(queries.secondaryFilter.features), [202]);
    assert.deepEqual(featureIds(queries.box), [101]);
    assert.deepEqual(queries.empty.features, []);
    await checkpoint(browser, record, "hidden-highlight", `window.kfmDataProbe.visibility("none")`);
    const hidden = await checkpoint(browser, record, "hidden-query", `window.kfmDataProbe.at([-8, 6])`);
    assert.deepEqual(hidden.features.map(f => f.layer), ["points"], "hidden layers are excluded");
    const away = await checkpoint(browser, record, "camera-away", `window.kfmDataProbe.camera([80, 30])`);
    assert.deepEqual(away.visible, [], "out-of-view features are excluded");
    const back = await checkpoint(browser, record, "camera-return", `window.kfmDataProbe.camera([0, 0])`);
    assert.deepEqual(featureIds(back.visible), [101, 202]);
    const filtered = await checkpoint(browser, record, "style-filter", `window.kfmDataProbe.onlySecondary()`);
    assert.deepEqual(featureIds(filtered.visible), [202]);
    const filteredQuery = await checkpoint(browser, record, "style-filter-query", `window.kfmDataProbe.at([-8, 6])`);
    assert.deepEqual(filteredQuery.features, [], "style-filtered and hidden features do not leak into selection queries");
  }, "kfmDataProbe");
});

test("query_rendered_features_tile_churn: queries retain valid generations during pan/zoom and source replacement", { timeout: 180_000 }, async t => {
  await scenario(t, "query-tile-churn", "/churn", [], async (browser, result, requests, record) => {
    record.profileKey = "query_rendered_features_tile_churn";
    assert.equal(result.webgl.available, true);
    assert.equal(result.rendererLoaded, true);
    assert.equal(result.canvasesBeforeDispose, 1);
    assert.equal(result.fixture.gridPoints, 357);
    assert.equal(result.fixture.circleRadius, 5);
    assert.ok(requests.some(r => /maplibre-gl-worker.*\.js$/.test(r.path) && r.status === 200));
    const uniqueIds = rows => [...new Set(rows.map(row => row[0]))].sort((a, b) => a - b);
    function validRows(rows, allowedGenerations) {
      for (const [id, generation, index] of rows) {
        assert.ok(Number.isInteger(index) && index >= 1 && index <= 357, "query references a declared synthetic point");
        assert.ok(allowedGenerations.includes(generation), "only this phase's previous/current generations may appear");
        assert.equal(id, generation * 10_000 + index, "ID and generation properties agree");
      }
    }
    // Independent of map.project, the page's dataset builder and query output.
    // A fixed centered query box avoids fixture circles touching its boundary.
    const mercatorY = latitude => (1 - Math.log(Math.tan(Math.PI / 4 + latitude * Math.PI / 360)) / Math.PI) / 2;
    function settledRows(observed, generation, center, zoom) {
      assert.equal(observed.zoom, zoom);
      observed.center.forEach((value, i) => assert.ok(Math.abs(value - center[i]) < 1e-9));
      assert.ok(observed.canvas.width > 380 && observed.canvas.height > 260);
      assert.deepEqual(observed.queryHalfSize, [190, 130]);
      assert.equal(observed.moving, false);
      assert.equal(observed.loaded, true);
      assert.equal(observed.sourceLoaded, true);
      assert.equal(observed.tilesLoaded, true);
      assert.deepEqual(observed.rendererErrors, []);
      const expected = [];
      let selected;
      const scale = 512 * 2 ** zoom;
      for (let row = 0; row < 17; row++) for (let column = 0; column < 21; column++) {
        const longitude = -60 + column * 6, latitude = -40 + row * 5;
        const index = row * 21 + column + 1;
        const dx = (longitude - center[0]) / 360 * scale;
        const dy = (mercatorY(latitude) - mercatorY(center[1])) * scale;
        const touchesEdge = (Math.abs(Math.abs(dx) - 190) <= 6 && Math.abs(dy) <= 136)
          || (Math.abs(Math.abs(dy) - 130) <= 6 && Math.abs(dx) <= 196);
        assert.equal(touchesEdge, false, "expected-set fixture keeps circle bounds away from query edges");
        if (Math.abs(dx) < 190 && Math.abs(dy) < 130) expected.push(generation * 10_000 + index);
        if (longitude === center[0] && latitude === center[1]) selected = generation * 10_000 + index;
      }
      assert.ok(expected.length > 0 && selected !== undefined);
      validRows(observed.features, [generation]);
      validRows(observed.selected, [generation]);
      assert.deepEqual(uniqueIds(observed.features), expected.sort((a, b) => a - b), "settled query has exactly the independently expected new identities");
      assert.deepEqual(uniqueIds(observed.selected), [selected], "center selection no longer references a retired generation");
      return { expectedIds: expected, selectedId: selected };
    }
    record.initialExpectation = settledRows(result.initial, 0, [0, 0], 4);
    const cameras = [[[-36, -15], 4], [[36, 15], 5], [[-36, 15], 3], [[36, -15], 4], [[0, 0], 5], [[0, 0], 3]];
    const tiles = new Set(), tileZooms = new Set();
    let frames = 0, movingFrames = 0, durationMs = 0;
    for (let phaseIndex = 0; phaseIndex < 30; phaseIndex++) {
      const [center, zoom] = cameras[phaseIndex % cameras.length];
      const generation = phaseIndex + 1;
      const observed = await checkpoint(browser, record, `generation-${generation}`,
        `window.kfmChurnProbe.cycle(${JSON.stringify(center)}, ${zoom})`, generation % 6 === 0);
      assert.equal(observed.outcome, "PASS", observed.error);
      assert.equal(observed.generation, generation);
      assert.equal(observed.droppedFrames, 0, "transition history is complete within its finite budget");
      assert.equal(observed.droppedSourceEvents, 0);
      assert.ok(observed.frames.length > 0, "actual renderer frames were sampled during the change");
      validRows(observed.before.features, [generation - 1]);
      for (const sample of [observed.issued, ...observed.frames]) {
        validRows(sample.features, [generation - 1, generation]);
        validRows(sample.selected, [generation - 1, generation]);
      }
      movingFrames += observed.frames.filter(sample => sample.moving).length;
      frames += observed.frames.length;
      assert.ok(Number.isFinite(observed.durationMs) && observed.durationMs > 0);
      durationMs += observed.durationMs;
      assert.ok(observed.sourceEvents.some(e => e.event === "sourcedata" && e.kind === "content"), "source replacement emitted native content data");
      for (const event of observed.sourceEvents) {
        if (event.tile) {
          const { z, x, y, wrap } = event.tile;
          assert.ok([z, x, y, wrap].every(Number.isInteger));
          assert.equal(wrap, 0);
          tiles.add(`${z}/${x}/${y}`);
          tileZooms.add(z);
        }
      }
      record.checkpoints.at(-1).expectation = settledRows(observed.settled, generation, center, zoom);
    }
    assert.ok(movingFrames > 0, "queries sampled actual camera movement, not only idle snapshots");
    assert.ok(tiles.size >= 8, "native source events establish multi-tile activity");
    assert.ok(tileZooms.size >= 3, "native tiles span multiple zoom levels");
    record.summary = { phases: 30, renderFrames: frames, movingSamples: movingFrames, durationMs,
      distinctTiles: [...tiles].sort(), tileZooms: [...tileZooms].sort((a, b) => a - b),
      fullLongSessionQualified: false, evidenceDrawerExercised: false };
  }, "kfmChurnProbe");
});

test("terrain_dem_regression: fixed DEM tiles load, exaggerate, replace, fail, recover and release the renderer", { timeout: 120_000 }, async t => {
  await scenario(t, "terrain-dem-lifecycle", "/terrain", [], async (browser, result, requests, record) => {
    record.profileKey = "terrain_dem_regression";
    record.tileFixtures = JSON.parse(await readFile(join(fixture, "terrain-tiles.json")));
    for (const tile of record.tileFixtures.fixtures) {
      const bytes = await readFile(join(fixture, tile.file));
      assert.equal(hash(bytes), tile.sha256, "committed PNG bytes match the declared fixture");
      assert.equal(bytes.length, tile.pngBytes);
    }
    assert.equal(result.webgl.available, true);
    assert.equal(result.rendererLoaded, true);
    assert.equal(result.canvasesBeforeDispose, 1);
    assert.ok(requests.some(r => /maplibre-gl-worker.*\.js$/.test(r.path) && r.status === 200));
    assert.equal(result.fixtures.synthetic, true);
    assert.equal(result.fixtures.encoding, "terrarium");
    assert.equal(result.fixtures.tileSize, 256);
    assert.equal(result.fixtures.maxzoom, 0);
    const basePath = new URL(result.fixtures.baseUrl).pathname;
    const replacementPath = new URL(result.fixtures.replacementUrl).pathname;
    assert.equal(new URL(result.fixtures.baseUrl).origin, origin, "PNG fixtures must be emitted HTTP assets, not inlined data URLs");
    assert.equal(new URL(result.fixtures.replacementUrl).origin, origin);
    assert.notEqual(basePath, replacementPath);
    const noDrops = { sourceEvents: 0, renderFrames: 0, terrainEvents: 0, errors: 0 };
    let numericalComparisons = 0, nullComparisons = 0, maxElevationError = 0;
    const check = (sample, heights, exaggeration, expectedErrors = []) => {
      assert.equal(sample.loaded, true);
      assert.equal(sample.tilesLoaded, true);
      assert.deepEqual(sample.visibleIds, [1, 2, 3, 4]);
      assert.deepEqual(sample.rendererErrors, expectedErrors);
      assert.deepEqual(sample.dropped, noDrops);
      assert.equal(sample.textures.contextLost, false);
      assert.equal(sample.textures.nullCreates, 0);
      assert.equal(sample.textures.deleteStillLive, 0);
      assert.deepEqual(sample.elevations.map(point => point.coordinate), [[-12, 6], [-12, -6], [12, 6], [12, -6]]);
      if (heights === null) {
        assert.equal(sample.terrain, null);
        assert.equal(sample.sourcePresent, false);
        assert.equal(sample.sourceLoaded, null);
        assert.deepEqual(sample.elevations.map(point => point.displayElevation), [null, null, null, null]);
        nullComparisons += 4;
      } else {
        assert.equal(sample.sourcePresent, true);
        assert.equal(sample.sourceLoaded, true);
        assert.deepEqual(sample.terrain, { source: "dem", exaggeration });
        for (const [index, point] of sample.elevations.entries()) {
          const expected = heights[index < 2 ? 0 : 1] * exaggeration;
          assert.ok(Number.isFinite(point.displayElevation), "loaded synthetic terrain provides finite display elevation");
          const error = Math.abs(point.displayElevation - expected);
          maxElevationError = Math.max(maxElevationError, error);
          assert.ok(error <= 0.01, `${sample.label}: ${point.coordinate} expected display height ${expected}, got ${point.displayElevation}`);
          numericalComparisons++;
        }
      }
    };
    record.frames = [];
    const frame = async (name, markerColor) => {
      const { rgbaBase64, ...metadata } = await browser.evaluate("window.kfmTerrainProbe.frame()");
      const rgba = Buffer.from(rgbaBase64, "base64");
      assert.equal(metadata.width, 640);
      assert.equal(metadata.height, 360);
      assert.equal(metadata.format, "RGBA8-bottom-left");
      assert.equal(metadata.glError, 0);
      assert.equal(rgba.length, 640 * 360 * 4);
      let opaquePixels = 0, markerPixels = 0;
      for (let offset = 0; offset < rgba.length; offset += 4) {
        if (rgba[offset + 3] === 255) {
          opaquePixels++;
          if (rgba[offset] === markerColor[0] && rgba[offset + 1] === markerColor[1] && rgba[offset + 2] === markerColor[2]) markerPixels++;
        }
      }
      assert.ok(opaquePixels > 1_000);
      assert.ok(markerPixels > 40 && markerPixels < 5_000, "the frame actually draws the synthetic markers");
      const observed = { name, ...metadata, byteLength: rgba.length, sha256: hash(rgba), opaquePixels, markerPixels };
      record.frames.push(observed);
      if (artifacts) {
        await mkdir(artifacts, { recursive: true });
        await writeFile(join(artifacts, `terrain-${name}.rgba`), rgba);
        await writeFile(join(artifacts, `terrain-${name}.png`), await browser.screenshot());
      }
      return observed;
    };
    const step = (name, method) => checkpoint(browser, record, name, `window.kfmTerrainProbe.${method}()`, false);
    const blue = [18, 104, 161], yellow = [241, 204, 85];
    check(result.initial, null, null);
    await frame("flat", blue);
    const enabled = await step("enabled", "enable");
    check(enabled, [1_000, 4_000], 1);
    assert.ok(enabled.textures.created > 0, "terrain allocates actual observed textures");
    await frame("enabled", blue);
    check(await step("exaggerated", "exaggerate"), [1_000, 4_000], 2);
    const exaggeratedFrame = await frame("exaggerated", blue);
    const camera = await step("camera", "camera");
    check(camera, [1_000, 4_000], 2);
    for (const [actual, expected] of [[camera.camera.center[0], 2], [camera.camera.center[1], 2], [camera.camera.zoom, 3], [camera.camera.pitch, 45], [camera.camera.bearing, 15]]) {
      assert.ok(Math.abs(actual - expected) <= 1e-8, "the camera reaches its declared target");
    }
    const cameraFrame = await frame("camera", blue);
    assert.notEqual(cameraFrame.sha256, exaggeratedFrame.sha256, "camera movement changes the rendered frame");
    check(await step("replaced", "replace"), [2_000, 6_000], 2);
    const replacedFrame = await frame("replaced", blue);
    check(await step("style-switched", "switchStyle"), [2_000, 6_000], 1);
    const switchedFrame = await frame("style-switched", yellow);
    assert.notEqual(switchedFrame.sha256, replacedFrame.sha256, "style replacement changes the representation");
    const failure = await checkpoint(browser, record, "failed", "window.kfmTerrainProbe.fail()");
    assert.ok(failure.errorEvents.length > 0, "an actual tile error is required");
    const validateErrors = events => {
      assert.ok(events.length > 0 && events.length <= 16);
      for (const error of events) {
        assert.equal(error.sourceId, "dem");
        assert.equal(error.status, 503);
        assert.equal(error.url, result.fixtures.unavailableUrl);
        assert.match(error.message, /503/);
      }
    };
    validateErrors(failure.errorEvents);
    // A numeric renderer fallback during failure is retained as an observation,
    // never checked or reported as an accepted source height.
    record.failedHeightAcceptance = false;
    const recovered = await step("recovered", "recover");
    const afterRecovery = await browser.evaluate("window.kfmTerrainProbe.observations()");
    validateErrors(afterRecovery.errorEvents);
    const expectedErrors = afterRecovery.errorEvents.map(event => event.message);
    check(recovered, [1_000, 4_000], 1, expectedErrors);
    await frame("recovered", yellow);
    check(await step("disabled", "disable"), null, null, expectedErrors);
    await frame("disabled", yellow);
    check(await step("re-enabled", "reenable"), [1_000, 4_000], 1, expectedErrors);
    await frame("re-enabled", yellow);
    record.native = await browser.evaluate("window.kfmTerrainProbe.observations()");
    assert.deepEqual(record.native.dropped, noDrops);
    assert.deepEqual(record.native.rendererErrors, expectedErrors, "recovery and re-enablement introduce no new error");
    assert.ok(record.native.sourceEvents.some(event => event.event === "sourcedataloading"));
    assert.ok(record.native.sourceEvents.some(event => event.event === "sourcedata" && event.loaded && event.tile?.z === 0 && event.tile.x === 0 && event.tile.y === 0));
    assert.ok(record.native.terrainEvents.some(event => event.terrain?.exaggeration === 2));
    assert.ok(record.native.terrainEvents.some(event => event.terrain === null));
    for (const phase of ["enabled", "exaggerated", "camera", "replaced", "style-switched", "recovered", "disabled", "re-enabled"]) {
      assert.ok(record.native.renderFrames.some(frame => frame.phase === phase), `${phase}: a native frame must render`);
    }
    record.expectedRendererErrors = expectedErrors;
    for (const [path, definition] of [[basePath, record.tileFixtures.fixtures[0]], [replacementPath, record.tileFixtures.fixtures[1]]]) {
      assert.ok(served.some(request => request.path === path && request.status === 200 && request.sha256 === definition.sha256 && request.bytes === definition.pngBytes), "native raster requests receive the exact committed PNG");
    }
    assert.ok(served.some(request => request.path === "/terrain-unavailable.png" && request.status === 503));
    assert.equal(numericalComparisons, 28);
    assert.equal(nullComparisons, 8);
    assert.equal(record.frames.length, 9);
    record.summary = { numericalComparisons, nullComparisons, maxElevationError, elevationToleranceMetres: 0.01,
      retainedFrames: record.frames.length, renderFrames: record.native.renderFrames.length,
      sourceEvents: record.native.sourceEvents.length, intentionalErrors: expectedErrors.length,
      sourceElevationEvidence: false, performanceAcceptance: false, physicalGpuMemoryMeasured: false };
    return disposal => {
      assert.deepEqual(disposal.dropped, noDrops);
      assert.equal(disposal.observationMethodsRestored, true);
      assert.equal(disposal.textures.live, 0);
      assert.ok(disposal.textures.contextLost || disposal.textures.active === 0);
      assert.equal(disposal.textures.nullCreates, 0);
      assert.equal(disposal.textures.deleteStillLive, 0);
    };
  }, "kfmTerrainProbe");
});

test("pmtiles_vector_tile_loading: byte ranges decode real MVT features and recover on the same source", { timeout: 90_000 }, async t => {
  await scenario(t, "pmtiles-vector-lifecycle", "/pmtiles", [], async (browser, result, requests, record) => {
    record.profileKey = "pmtiles_vector_tile_loading";
    record.archiveFixtures = JSON.parse(await readFile(join(fixture, "pmtiles-archives.json")));
    const definitions = Object.fromEntries(record.archiveFixtures.fixtures.map(entry => [entry.name, entry]));
    assert.equal(result.webgl.available, true);
    assert.equal(result.rendererLoaded, true);
    assert.equal(result.canvasesBeforeDispose, 1);
    assert.equal(result.fixtures.synthetic, true);
    assert.equal(result.fixtures.metadata, true);
    assert.equal(result.fixtures.errorOnMissingTile, false);
    assert.ok(requests.some(request => /maplibre-gl-worker.*\.js$/.test(request.path) && request.status === 200));
    const noDrops = { sourceEvents: 0, renderFrames: 0, errors: 0 };
    let expectedErrors = [], geometryComparisons = 0;
    function check(sample, name) {
      const expected = definitions[name];
      assert.equal(sample.loaded, true);
      assert.equal(sample.sourceLoaded, true);
      assert.equal(sample.tilesLoaded, true);
      assert.equal(sample.sameSource, true, "setUrl preserves the native source instance");
      assert.equal(sample.sourceUrl, `pmtiles://${result.fixtures.urls[name]}`);
      assert.deepEqual(sample.rendererErrors, expectedErrors);
      assert.deepEqual(sample.dropped, noDrops);
      assert.deepEqual(featureIds(sample.visible), expected.visibleIds);
      // MapLibre 6.9 slices z0 vector content into loaded z3 tiles. The distant
      // sentinel is outside those tiles, so a source query is not an archive scan.
      assert.deepEqual(featureIds(sample.sourceFeatures), expected.visibleIds);
      for (const row of [...sample.visible, ...sample.sourceFeatures]) {
        const reference = expected.features.find(feature => feature.id === row.id);
        assert.deepEqual(row.properties, reference.properties);
        assert.equal(row.geometry.type, "Point");
        assert.equal(row.geometry.coordinates.length, 2);
        for (let axis = 0; axis < 2; axis++) {
          assert.ok(Math.abs(row.geometry.coordinates[axis] - reference.coordinate[axis]) <= 1e-9, "decoded geometry matches independently declared MVT coordinates");
          geometryComparisons++;
        }
      }
      for (const row of sample.visible) {
        assert.equal(row.source, "archive");
        assert.equal(row.sourceLayer, "markers");
      }
    }
    record.frames = [];
    async function frame(label, name) {
      const { rgbaBase64, ...metadata } = await browser.evaluate("window.kfmPmtilesProbe.frame()");
      const rgba = Buffer.from(rgbaBase64, "base64");
      assert.equal(metadata.width, 640);
      assert.equal(metadata.height, 360);
      assert.equal(metadata.format, "RGBA8-bottom-left");
      assert.equal(metadata.glError, 0);
      assert.equal(rgba.length, 640 * 360 * 4);
      const color = name === "base" ? [18, 104, 161] : [210, 91, 30];
      let foregroundPixels = 0, markerPixels = 0;
      for (let offset = 0; offset < rgba.length; offset += 4) {
        assert.equal(rgba[offset + 3], 255);
        if (rgba[offset] !== 220 || rgba[offset + 1] !== 229 || rgba[offset + 2] !== 238) foregroundPixels++;
        if (rgba[offset] === color[0] && rgba[offset + 1] === color[1] && rgba[offset + 2] === color[2]) markerPixels++;
      }
      if (name === "empty") assert.equal(foregroundPixels, 0, "missing MVT becomes a genuinely empty canvas");
      else {
        assert.ok(foregroundPixels > 200 && foregroundPixels < 2_000);
        assert.ok(markerPixels > 200, "native MVT features produce the declared paint");
      }
      const observed = { label, ...metadata, sha256: hash(rgba), byteLength: rgba.length, foregroundPixels, markerPixels };
      record.frames.push(observed);
      if (artifacts) {
        await mkdir(artifacts, { recursive: true });
        observed.artifact = `pmtiles-${label}.rgba`;
        await writeFile(join(artifacts, observed.artifact), rgba);
      }
      return observed.sha256;
    }
    const step = async (label, expression, name) => {
      const sample = await checkpoint(browser, record, label, `window.kfmPmtilesProbe.${expression}`);
      check(sample, name);
      return frame(label, name);
    };
    check(result.initial, "base");
    const initialFrame = await frame("initial", "base");
    assert.notEqual(await step("camera", "camera()", "base"), initialFrame);
    assert.equal(await step("camera-reset", "resetCamera()", "base"), initialFrame);
    const replacementFrame = await step("replacement", 'replace("replacement")', "replacement");
    assert.notEqual(replacementFrame, initialFrame);
    await step("empty", 'replace("empty")', "empty");
    assert.equal(await step("restored", 'replace("base")', "base"), initialFrame);
    for (const [name, message] of [["malformed", "Wrong magic number for PMTiles archive"], ["unavailable", "Bad response code: 503"]]) {
      const failure = await checkpoint(browser, record, name, `window.kfmPmtilesProbe.fail("${name}")`);
      assert.equal(failure.sameSource, true);
      assert.equal(failure.sourceUrl, `pmtiles://${result.fixtures.urls[name]}`);
      expectedErrors = [...expectedErrors, message];
      assert.deepEqual(failure.rendererErrors, expectedErrors);
      assert.deepEqual(failure.errorEvents.at(-1), { phase: name, sourceId: "archive", message });
      // Old rendered features during source-metadata failure are diagnostic, not accepted archive results.
      record.failedArchiveFeatureAcceptance = false;
      assert.equal(await step(`${name}-recovered`, 'replace("base")', "base"), initialFrame);
    }
    record.native = await browser.evaluate("window.kfmPmtilesProbe.observations()");
    assert.deepEqual(record.native.dropped, noDrops);
    assert.deepEqual(record.native.rendererErrors, expectedErrors);
    assert.ok(record.native.sourceEvents.some(event => event.event === "sourcedataloading"));
    // isSourceLoaded can be false while sibling tiles are still arriving; the
    // settled snapshots above separately require the complete source to load.
    const tileEvents = record.native.sourceEvents.filter(event => event.event === "sourcedata" && event.tile);
    assert.ok(tileEvents.length > 0);
    const tileKeys = new Set(tileEvents.map(event => `${event.tile.z}/${event.tile.x}/${event.tile.y}`));
    assert.deepEqual([...tileKeys].sort(), ["3/3/3", "3/3/4", "3/4/3", "3/4/4"], "native overzoomed coverage matches the two declared camera views");
    for (const phase of ["initial", "camera", "camera-reset", "replacement", "empty", "base"]) {
      assert.ok(record.native.renderFrames.some(frame => frame.phase === phase), `${phase}: native render frame observed`);
    }
    record.rangeRequests = [];
    for (const [name, definition] of Object.entries(definitions)) {
      const url = new URL(result.fixtures.urls[name]);
      assert.equal(url.origin, origin, "archives are emitted loopback assets");
      const bytes = await readFile(join(fixture, definition.file));
      assert.equal(hash(bytes), definition.sha256);
      assert.equal(bytes.length, definition.bytes);
      const ranges = served.filter(request => request.path === url.pathname);
      assert.ok(ranges.length > 0);
      assert.ok(ranges.some(request => request.requestRange === "bytes=0-16383"));
      for (const request of ranges) {
        assert.equal(request.status, 206, "native archive reads must use byte serving");
        assert.equal(request.archiveSha256, definition.sha256);
        assert.equal(request.etag, `"${definition.sha256}"`);
        assert.equal(request.bytes, request.end - request.start + 1);
        assert.equal(request.sha256, hash(bytes.subarray(request.start, request.end + 1)));
      }
      if (name !== "malformed") {
        assert.ok(ranges.some(request => request.start === definition.metadataOffset && request.bytes === definition.metadataLength));
        if (name === "empty") assert.ok(ranges.every(request => request.start < 16_384), "empty directory does not request nonexistent tile bytes");
        else assert.ok(ranges.some(request => request.start === 32_768 && request.bytes === definition.tileBytes && request.sha256 === definition.tileSha256), "tile bytes are fetched separately beyond the initial header response");
      }
      record.rangeRequests.push(...ranges);
    }
    const unavailable = served.filter(request => request.path === "/pmtiles-unavailable.pmtiles");
    assert.equal(unavailable.length, 1);
    assert.equal(unavailable[0].status, 503);
    assert.equal(unavailable[0].requestRange, "bytes=0-16383");
    record.expectedRendererErrors = expectedErrors;
    record.summary = { geometryComparisons, coordinateToleranceDegrees: 1e-9, archives: 4,
      rangeResponses: record.rangeRequests.length, retainedFrames: record.frames.length,
      nativeTiles: [...tileKeys].sort(), intentionalErrors: expectedErrors.length,
      sameSourceRecovery: true, realSourceAdmission: false };
    return disposal => assert.equal(disposal.protocolCleanup, "removeProtocol called");
  }, "kfmPmtilesProbe");
});

test("headless_render_parity: headed and headless Chrome produce identical complete canvas frames and query identities", { timeout: 180_000 }, async t => {
  const record = {
    name: "headed-headless-canvas-parity", profileKey: "headless_render_parity", fixturePath: "/data?paintProbe=1",
    startedAt: new Date().toISOString(), outcome: "FAIL", runs: [], comparisons: [],
  };
  observations.cases.push(record);
  const started = performance.now();
  const viewport = { width: 900, height: 700, deviceScaleFactor: 1 };
  const stages = [
    { name: "initial", ids: [101, 202] },
    { name: "moved", expression: 'window.kfmDataProbe.replace("moved")', ids: [101, 202] },
    { name: "replaced", expression: 'window.kfmDataProbe.replace("replaced")', ids: [202, 303] },
    { name: "cleared", expression: 'window.kfmDataProbe.replace("empty")', ids: [], blank: true },
    { name: "restored", expression: 'window.kfmDataProbe.replace("original")', ids: [101, 202] },
    { name: "paint", expression: 'window.kfmDataProbe.paint(["case", ["==", ["get", "category"], "selected"], "#ff0000", "#00ff00"])', ids: [101, 202] },
    { name: "camera-away", expression: "window.kfmDataProbe.camera([80, 30])", ids: [], blank: true },
    { name: "camera-return", expression: "window.kfmDataProbe.camera([0, 0])", ids: [101, 202] },
  ];
  const referenceFrames = [];
  let activeBrowser;
  try {
    for (const headless of [true, false]) {
      const mode = headless ? "headless" : "headed";
      const run = { mode, checkpoints: [] };
      record.runs.push(run);
      const requestStart = served.length;
      const browser = await launchBrowser(t, [], { headless, viewport });
      activeBrowser = browser;
      run.browser = browser.version;
      run.launch = browser.launch;
      assert.equal(browser.launch.headless, headless, "native Chrome command line verifies the distinct mode");
      assert.equal(browser.version.userAgent.includes("HeadlessChrome/"), headless, "native browser user agent agrees with the mode");
      assert.deepEqual(browser.launch.sandboxRelaxationFlags, []);
      await browser.navigate(origin + record.fixturePath);
      await waitFor(browser, "Boolean(window.kfmDataProbe)");
      run.environment = await browser.evaluate(`({
        width: innerWidth, height: innerHeight, devicePixelRatio,
        language: navigator.language, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        userAgent: navigator.userAgent, visibilityState: document.visibilityState
      })`);
      assert.equal(run.environment.width, viewport.width);
      assert.equal(run.environment.height, viewport.height);
      assert.equal(run.environment.devicePixelRatio, viewport.deviceScaleFactor);
      assert.equal(run.environment.visibilityState, "visible");
      run.result = await browser.evaluate("window.kfmDataProbe.settled");
      dataReady(run.result, served.slice(requestStart));
      assert.equal(run.result.fixture.paintProbe, true);
      if (!headless) {
        const reference = record.runs[0];
        assert.equal(run.browser.product, reference.browser.product);
        assert.equal(run.browser.revision, reference.browser.revision);
        assert.equal(run.environment.language, reference.environment.language);
        assert.equal(run.environment.timezone, reference.environment.timezone);
        assert.deepEqual(run.result.webgl, reference.result.webgl, "both modes use the same observed WebGL renderer");
      }
      for (const [index, stage] of stages.entries()) {
        const observed = stage.expression ? await browser.evaluate(stage.expression) : run.result.initial;
        assert.equal(observed.loaded, true);
        assert.deepEqual(observed.rendererErrors, []);
        assert.deepEqual(featureIds(observed.visible), stage.ids);
        const { rgbaBase64, ...frame } = await browser.evaluate("window.kfmDataProbe.frame()");
        const rgba = Buffer.from(rgbaBase64, "base64");
        assert.equal(frame.width, 640);
        assert.equal(frame.height, 360);
        assert.equal(frame.format, "RGBA8-bottom-left");
        assert.equal(frame.glError, 0);
        assert.equal(frame.contextAttributes.preserveDrawingBuffer, true);
        assert.equal(rgba.length, frame.width * frame.height * 4);
        let backgroundPixels = 0, nonOpaquePixels = 0;
        for (let offset = 0; offset < rgba.length; offset += 4) {
          if (rgba[offset + 3] !== 255) nonOpaquePixels++;
          if (rgba[offset] === 220 && rgba[offset + 1] === 229 && rgba[offset + 2] === 238 && rgba[offset + 3] === 255) backgroundPixels++;
        }
        const foregroundPixels = frame.width * frame.height - backgroundPixels;
        assert.equal(nonOpaquePixels, 0, "the fixture fills the complete canvas with opaque pixels");
        if (stage.blank) assert.equal(foregroundPixels, 0, "clear/away frames contain only the declared background");
        else assert.ok(foregroundPixels > 200 && foregroundPixels < 5_000, "nonempty stages actually draw the bounded circle fixture");
        const checkpoint = { name: stage.name, observed, frame: {
          ...frame, byteLength: rgba.length, sha256: hash(rgba), backgroundPixels, foregroundPixels,
        } };
        run.checkpoints.push(checkpoint);
        if (artifacts) {
          await mkdir(artifacts, { recursive: true });
          const stem = `parity-${mode}-${stage.name}`;
          await writeFile(join(artifacts, `${stem}.rgba`), rgba);
          await writeFile(join(artifacts, `${stem}.png`), await browser.screenshot());
          checkpoint.artifacts = { canvasRgba: `${stem}.rgba`, contextScreenshot: `${stem}.png` };
        }
        if (headless) referenceFrames.push(rgba);
        else {
          const reference = record.runs[0].checkpoints[index];
          const byIdentity = features => [...features].sort((a, b) => Number(a.id) - Number(b.id));
          assert.deepEqual(byIdentity(observed.visible), byIdentity(reference.observed.visible), "rendered-query identities/properties/geometry agree without assuming within-layer enumeration order");
          assert.deepEqual(frame.contextAttributes, reference.frame.contextAttributes);
          const equal = rgba.equals(referenceFrames[index]);
          record.comparisons.push({ name: stage.name, pixels: frame.width * frame.height,
            channelTolerance: 0, headlessSha256: reference.frame.sha256, headedSha256: checkpoint.frame.sha256, equal });
          assert.equal(equal, true, `${stage.name}: every RGBA byte must match across actual Chrome modes`);
        }
      }
      const frameHash = name => run.checkpoints.find(point => point.name === name).frame.sha256;
      assert.notEqual(frameHash("initial"), frameHash("moved"), "moving data changes the canvas");
      assert.equal(frameHash("initial"), frameHash("replaced"), "same geometry/paint can render identically despite different feature IDs");
      assert.equal(frameHash("initial"), frameHash("restored"), "restoring data reproduces the initial frame");
      assert.notEqual(frameHash("paint"), frameHash("restored"), "paint changes are observed");
      assert.equal(frameHash("camera-away"), frameHash("cleared"));
      assert.equal(frameHash("camera-return"), frameHash("paint"));
      assert.deepEqual(browser.pageErrors, []);
      assert.ok(browser.requests.every(url => new URL(url).origin === origin));
      run.requests = served.slice(requestStart);
      run.policyViolations = await browser.evaluate("window.kfmDataProbe.policyViolations");
      assert.deepEqual(run.policyViolations, []);
      run.disposal = await browser.evaluate("window.kfmDataProbe.dispose()");
      assert.equal(run.disposal.removed, true);
      assert.equal(run.disposal.canvases, 0);
      assert.deepEqual(run.disposal.rendererErrors, []);
    }
    record.summary = { matchedFrames: record.comparisons.length, pixelsPerFrame: 640 * 360,
      pairedPixelsCompared: record.comparisons.reduce((sum, entry) => sum + entry.pixels, 0),
      channelTolerance: 0, approvedGoldenBaseline: false, applicationFlowExercised: false, physicalDisplayExercised: false };
    record.outcome = "PASS";
  } catch (error) {
    record.error = String(error.message ?? error);
    if (artifacts && activeBrowser) {
      try { await writeFile(join(artifacts, "parity-failure.png"), await activeBrowser.screenshot()); } catch { /* Preserve the original failure. */ }
    }
    throw error;
  } finally {
    record.finishedAt = new Date().toISOString();
    record.durationMs = Math.round(performance.now() - started);
  }
});

test("style_spec_v25 (legacy key): selected expressions paint, reject invalid input and recover", { timeout: 60_000 }, async t => {
  await scenario(t, "style-expressions", "/data?paintProbe=1", [], async (browser, result, requests, record) => {
    dataReady(result, requests);
    assert.equal(result.fixture.paintProbe, true);
    record.profileKey = "style_spec_v25";
    record.styleSpecVersion = observations.toolchain.styleSpec;
    record.pixelComparison = { rgbTolerance: 2, alpha: 255, scope: "Four center/background samples per checkpoint; no full-image parity" };
    const background = [220, 229, 238], blue = [18, 104, 161];
    const red = [224, 79, 95], secondaryBlue = [70, 116, 224];
    const green = [51, 204, 102], amber = [240, 180, 90];
    async function paintCheckpoint(name, operation, colors, expectedErrors = []) {
      const observed = await checkpoint(browser, record, name, `(async () => ({
        update: await ${operation},
        pixels: window.kfmDataProbe.pixels([[-8, 6], [8, 6], [8, -6], [0, 0]])
      }))()`);
      const expected = colors.map(rgb => [...rgb, 255]);
      record.checkpoints.at(-1).expectedPixels = expected;
      assert.equal(observed.update.loaded, true);
      if (expectedErrors !== null) assert.deepEqual(observed.update.rendererErrors, expectedErrors);
      assert.equal(observed.pixels.contextAttributes.preserveDrawingBuffer, true);
      assert.equal(observed.pixels.glError, 0, "pixel reads do not produce WebGL errors");
      assert.equal(observed.pixels.samples.length, expected.length);
      observed.pixels.samples.forEach((sample, i) => {
        assert.equal(sample.rgba[3], 255, `${name}: sample ${i} is opaque`);
        for (let channel = 0; channel < 3; channel++) {
          assert.ok(Math.abs(sample.rgba[channel] - expected[i][channel]) <= record.pixelComparison.rgbTolerance,
            `${name}: sample ${i} channel ${channel}, actual ${sample.rgba}, expected ${expected[i]}`);
        }
      });
      return observed;
    }
    await paintCheckpoint("baseline", `window.kfmDataProbe.visibility("none")`, [blue, background, blue, background]);
    const match = ["match", ["get", "category"], "selected", "#e04f5f", "secondary", "#4674e0", "#000000"];
    await paintCheckpoint("category-match", `window.kfmDataProbe.paint(${JSON.stringify(match)})`, [red, background, secondaryBlue, background]);
    await paintCheckpoint("missing-property-fallback", `window.kfmDataProbe.paint(["coalesce", ["get", "missingColor"], "#33cc66"])`, [green, background, green, background]);
    const revision = ["case", [">", ["get", "revision"], 0], "#33cc66", "#1268a1"];
    await paintCheckpoint("revision-before", `window.kfmDataProbe.paint(${JSON.stringify(revision)})`, [blue, background, blue, background]);
    await paintCheckpoint("revision-after", `window.kfmDataProbe.replace("moved")`, [background, green, blue, background]);
    const invalid = await paintCheckpoint("invalid-rejected", `window.kfmDataProbe.paint(["coalesce", ["kfm-invalid-expression"], "#33cc66"])`, [background, green, blue, background], null);
    assert.equal(invalid.update.rendererErrors.length, 1, "one finite validation error");
    assert.match(invalid.update.rendererErrors[0], /circle-color/);
    assert.match(invalid.update.rendererErrors[0], /kfm-invalid-expression/);
    assert.deepEqual(invalid.update.paint, revision, "rejected input preserves the last valid expression");
    record.expectedRendererErrors = invalid.update.rendererErrors;
    const recovery = await paintCheckpoint("valid-recovery", `window.kfmDataProbe.paint("#f0b45a")`, [background, amber, amber, background], record.expectedRendererErrors);
    assert.equal(recovery.update.paint, "#f0b45a");
  }, "kfmDataProbe");
});

test("image_source_texture_reclamation: bounded image updates and removals balance observed texture handles", { timeout: 120_000 }, async t => {
  await scenario(t, "image-texture-cycles", "/images", [], async (browser, result, _requests, record) => {
    assert.equal(result.webgl.available, true);
    assert.equal(result.rendererLoaded, true);
    assert.equal(result.canvasesBeforeDispose, 1);
    assert.equal(result.contextAttributes.preserveDrawingBuffer, true);
    assert.deepEqual(result.rendererErrors, []);
    const colors = [[224, 79, 95, 255], [51, 204, 102, 255], [18, 104, 161, 255], [220, 229, 238, 255]];
    const fixtures = ["red16", "green32", "blue16"].map((name, i) => {
      const width = i === 1 ? 32 : 16;
      const bytes = Buffer.alloc(width * width * 4);
      for (let offset = 0; offset < bytes.length; offset += 4) bytes.set(colors[i], offset);
      return { name, width, height: width, rgba: colors[i], bytes: bytes.length, sha256: hash(bytes) };
    });
    assert.deepEqual(result.fixtures, fixtures, "exact generated RGBA fixture identities");
    const kinds = ["image-data", "canvas", "bitmap"];
    const constructors = { "image-data": "ImageData", canvas: "HTMLCanvasElement", bitmap: "ImageBitmap" };
    record.resourceContract = { warmupCycles: 3, measuredCycles: 36, inputKinds: kinds, holdMsPerMeasuredCycle: 1_000,
      rgbTolerance: 2, alpha: 255, scope: "Observed WebGL texture API lifetime; no physical-memory or complete long-session qualification" };

    function checkCycle(cycle, kind, holdMs) {
      assert.equal(cycle.kind, kind);
      assert.deepEqual(cycle.inputTypes, Array(3).fill(constructors[kind]));
      assert.ok(cycle.heldMs >= holdMs, "the live image remains held for the declared interval");
      assert.equal(cycle.stages.length, 4);
      assert.deepEqual(cycle.rendererErrors, []);
      assert.equal(cycle.textures.contextLost, false);
      assert.equal(cycle.textures.nullCreates, 0);
      assert.equal(cycle.textures.deleteStillLive, 0, "deleted handles are no longer WebGL textures");
      assert.equal(cycle.bitmaps.created, cycle.bitmaps.closed, "caller-owned bitmaps close after replacement/removal");
      assert.equal(cycle.bitmaps.stillSized, 0);
      cycle.stages.forEach((stage, i) => {
        assert.equal(stage.loaded, true);
        assert.equal(stage.source, i < 3);
        assert.equal(stage.layer, i < 3);
        assert.equal(stage.glError, 0);
        assert.equal(stage.rgba[3], 255);
        for (let channel = 0; channel < 3; channel++) assert.ok(Math.abs(stage.rgba[channel] - colors[i][channel]) <= 2,
          `${kind} ${stage.stage}: actual ${stage.rgba}, expected ${colors[i]}`);
      });
    }

    let baseline;
    for (const kind of kinds) {
      const cycle = await checkpoint(browser, record, `warmup-${kind}`, `window.kfmImageProbe.cycle(${JSON.stringify(kind)}, 0)`, false);
      checkCycle(cycle, kind, 0);
      baseline = cycle.textures;
    }
    record.resourceBaseline = baseline;
    const measuredStarted = performance.now();
    let heldMs = 0;
    for (let i = 0; i < record.resourceContract.measuredCycles; i++) {
      const kind = kinds[i % kinds.length];
      const cycle = await checkpoint(browser, record, `cycle-${i + 1}-${kind}`, `window.kfmImageProbe.cycle(${JSON.stringify(kind)}, 1000)`, i < 3 || i >= 33);
      checkCycle(cycle, kind, 1_000);
      const created = cycle.textures.created - cycle.before.created;
      const deleted = cycle.textures.deleted - cycle.before.deleted;
      assert.ok(created > 0, "the source actually allocates observed textures");
      assert.equal(deleted, created, "each measured cycle deletes every texture it creates");
      assert.equal(cycle.textures.active, baseline.active, "no observed handle growth after source removal");
      assert.equal(cycle.textures.live, baseline.live);
      assert.equal(cycle.textures.unobservedDeletes, baseline.unobservedDeletes);
      for (const stage of cycle.stages.slice(0, 3)) assert.ok(stage.counts.active > baseline.active, "a live texture backs each displayed image");
      heldMs += cycle.heldMs;
    }
    record.measuredDurationMs = performance.now() - measuredStarted;
    record.measuredHeldMs = heldMs;
    assert.ok(heldMs >= 36_000);
    assert.ok(record.measuredDurationMs >= 36_000);
    return disposal => {
      assert.equal(disposal.observationMethodsRestored, true);
      assert.equal(disposal.textures.live, 0, "observed textures are invalid after renderer teardown");
      assert.ok(disposal.textures.contextLost || disposal.textures.active === 0);
      assert.equal(disposal.textures.nullCreates, 0);
      assert.equal(disposal.textures.deleteStillLive, 0);
      assert.deepEqual(disposal.bitmaps, { created: 39, closed: 39, stillSized: 0 });
    };
  }, "kfmImageProbe");
});
