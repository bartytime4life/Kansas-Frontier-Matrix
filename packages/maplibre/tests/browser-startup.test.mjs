import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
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
  profile: "kfm.maplibre.browser-startup-observations.v1",
  scope: "Synthetic adapter startup only: two probe families, three scenarios. No full readiness, physical-device, source-admission or release claim.",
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
  const workspace = JSON.parse(await readFile(join(repository, "package.json")));
  observations.toolchain.declaredPackageManager = workspace.packageManager;
  const inputs = [
    "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml",
    "configs/dependency-patches/picomatch-4.0.7.patch", "packages/maplibre/package.json",
    ".github/workflows/maplibre-browser-startup.yml", "tools/ci/corepack/package-lock.json",
    "packages/maplibre/tests/browser-startup.test.mjs", "packages/maplibre/tests/browser-support.mjs",
  ];
  for (const folder of [join(packageRoot, "src"), fixture]) {
    for (const name of await readdir(folder)) inputs.push(relative(repository, join(folder, name)));
  }
  for (const path of inputs.sort()) observations.source.files[path] = hash(await readFile(join(repository, path)));

  buildRoot = await mkdtemp(join(tmpdir(), "kfm-maplibre-browser-build-"));
  await build({ root: fixture, configFile: false, logLevel: "warn", build: { outDir: buildRoot, emptyOutDir: true, target: "es2022" } });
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
    const key = page ? "/index.html" : requested;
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
  observations.allScenariosPassed = observations.cases.length === 3 && observations.cases.every(c => c.outcome === "PASS");
  if (artifacts) {
    await mkdir(artifacts, { recursive: true });
    await writeFile(join(artifacts, "startup-observations.json"), JSON.stringify(observations, null, 2) + "\n");
  }
  if (server?.listening) {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
  if (buildRoot) await rm(buildRoot, { recursive: true, force: true });
});

async function scenario(t, name, path, args, verify) {
  const record = { name, outcome: "FAIL", startedAt: new Date().toISOString(), extraBrowserArgs: args };
  const started = performance.now();
  observations.cases.push(record);
  const start = served.length;
  let browser;
  async function capture() {
    record.requests = served.slice(start);
    if (!browser) return;
    record.policyViolations = await browser.evaluate("window.kfmStartupProbe?.policyViolations ?? []");
    if (artifacts) {
      await mkdir(artifacts, { recursive: true });
      await writeFile(join(artifacts, `${name}.png`), await browser.screenshot());
    }
  }
  try {
    browser = await launchBrowser(t, args);
    record.browser = browser.version;
    await browser.navigate(origin + path);
    await waitFor(browser, "Boolean(window.kfmStartupProbe)");
    record.environment = await browser.evaluate(`({
      viewport: { width: innerWidth, height: innerHeight },
      devicePixelRatio, language: navigator.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      userAgent: navigator.userAgent
    })`);
    record.result = await browser.evaluate("window.kfmStartupProbe.settled");
    await verify(browser, record.result, served.slice(start));
    assert.deepEqual(browser.pageErrors, [], "no uncaught browser exception");
    assert.ok(browser.requests.every(url => new URL(url).origin === origin), "only loopback fixture requests");
    await capture();
    record.disposal = await browser.evaluate("window.kfmStartupProbe.dispose()");
    assert.equal(record.disposal.snapshot.state, "DISPOSED");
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
