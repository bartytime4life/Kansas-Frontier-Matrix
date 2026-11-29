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

const repository = fileURLToPath(new URL("../../../", import.meta.url));
const packageRoot = fileURLToPath(new URL("../", import.meta.url));
const fixture = fileURLToPath(new URL("./browser-fixture/", import.meta.url));
const artifacts = process.env.KFM_MAPLIBRE_BROWSER_ARTIFACTS;
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const git = args => execFileSync("git", args, { cwd: repository, encoding: "utf8" }).trim();
const observations = {
  profile: "kfm.maplibre.browser-runtime-observations.v1",
  scope: "Five synthetic headless scenarios across four probe families: adapter startup, direct renderer GeoJSON updates and rendered queries. No application-flow, full readiness, physical-device, long-session, source-admission or release claim.",
  startedAt: new Date().toISOString(),
  source: { commit: git(["rev-parse", "HEAD"]), tree: git(["rev-parse", "HEAD^{tree}"]), clean: git(["status", "--porcelain"]) === "", files: {} },
  toolchain: {
    node: process.version, platform: process.platform, architecture: process.arch, kernel: release(),
    pnpm: process.env.npm_config_user_agent?.match(/\bpnpm\/([^ ]+)/)?.[1] ?? null,
    runnerImage: process.env.ImageOS ?? null, runnerImageVersion: process.env.ImageVersion ?? null,
    rendering: "Headless Chrome, ANGLE SwiftShader; WebGL disabled explicitly in the failure scenario.",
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
  for (const name of ["maplibre-gl", "vite"]) {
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
    "configs/dependency-patches/picomatch-4.0.7.patch", "packages/maplibre/package.json",
    ".github/workflows/maplibre-browser-runtime.yml", "tools/ci/corepack/package-lock.json",
    "packages/maplibre/tests/browser-runtime.test.mjs", "packages/maplibre/tests/browser-support.mjs",
  ];
  for (const folder of [join(packageRoot, "src"), fixture]) {
    for (const name of await readdir(folder)) inputs.push(relative(repository, join(folder, name)));
  }
  for (const path of inputs.sort()) observations.source.files[path] = hash(await readFile(join(repository, path)));

  buildRoot = await mkdtemp(join(tmpdir(), "kfm-maplibre-browser-build-"));
  await build({ root: fixture, configFile: false, logLevel: "warn", build: {
    outDir: buildRoot, emptyOutDir: true, target: "es2022",
    rolldownOptions: { input: { startup: join(fixture, "index.html"), data: join(fixture, "data.html") } },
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
    const key = requested === "/data" ? "/data.html" : page ? "/index.html" : requested;
    const bytes = assets.get(key);
    served.push({ path: requested, status: bytes ? 200 : 404 });
    response.setHeader("Content-Security-Policy", [
      "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:", "connect-src 'self'", "object-src 'none'", "base-uri 'none'",
      "frame-ancestors 'none'", `worker-src ${requested === "/denied" ? "'none'" : "'self'"}`,
    ].join("; "));
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    const contentType = key.endsWith(".html") ? "text/html" : key.endsWith(".css") ? "text/css" : "text/javascript";
    response.writeHead(bytes ? 200 : 404, { "Content-Type": contentType });
    response.end(bytes ?? "Not found");
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
}, { timeout: 60_000 });

after(async () => {
  observations.finishedAt = new Date().toISOString();
  observations.allScenariosPassed = observations.cases.length === 5 && observations.cases.every(c => c.outcome === "PASS");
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
  const record = { name, probe, outcome: "FAIL", startedAt: new Date().toISOString(), extraBrowserArgs: args, checkpoints: [] };
  const started = performance.now();
  observations.cases.push(record);
  const start = served.length;
  let browser;
  async function capture() {
    record.requests = served.slice(start);
    if (!browser) return;
    record.policyViolations = await browser.evaluate(`window.${probe}?.policyViolations ?? []`);
    if (artifacts) {
      await mkdir(artifacts, { recursive: true });
      await writeFile(join(artifacts, `${name}.png`), await browser.screenshot());
    }
  }
  try {
    browser = await launchBrowser(t, args);
    record.browser = browser.version;
    await browser.navigate(origin + path);
    await waitFor(browser, `Boolean(window.${probe})`);
    record.environment = await browser.evaluate(`({
      viewport: { width: innerWidth, height: innerHeight },
      devicePixelRatio, language: navigator.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      userAgent: navigator.userAgent
    })`);
    record.result = await browser.evaluate(`window.${probe}.settled`);
    await verify(browser, record.result, served.slice(start), record);
    assert.deepEqual(browser.pageErrors, [], "no uncaught browser exception");
    assert.ok(browser.requests.every(url => new URL(url).origin === origin), "only loopback fixture requests");
    await capture();
    record.disposal = await browser.evaluate(`window.${probe}.dispose()`);
    if (probe === "kfmStartupProbe") assert.equal(record.disposal.snapshot.state, "DISPOSED");
    else {
      assert.equal(record.disposal.removed, true, "the renderer emitted its remove event");
      assert.deepEqual(record.disposal.rendererErrors, [], "no renderer error during data/query operations");
      assert.deepEqual(record.policyViolations, [], "data/query fixture stays within its CSP");
    }
    assert.equal(record.disposal.canvases, 0, "disposal removes the renderer canvas");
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

async function checkpoint(browser, record, name, expression) {
  const observed = await browser.evaluate(expression);
  record.checkpoints.push({ name, observed });
  if (artifacts) {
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
