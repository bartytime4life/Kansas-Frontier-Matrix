// DevTools-pipe transport, following the hosted composition's browser driver.
// Chrome keeps its sandbox; missing or unusable browsers fail the test.
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function launchBrowser(t, extraArgs = [], { headless = true, viewport } = {}) {
  if (typeof headless !== "boolean") throw new Error("Chrome mode must be an explicit boolean");
  if (!headless && process.platform === "linux" && !process.env.DISPLAY) {
    throw new Error("Headed Chrome requires an X display; run the suite under xvfb-run on Linux");
  }
  const profile = await mkdtemp(join(tmpdir(), "kfm-maplibre-browser-"));
  const args = [
    ...(headless ? ["--headless=new"] : []), "--remote-debugging-pipe", "--enable-automation", `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-background-networking",
    "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-angle=swiftshader",
    "--window-size=900,700", ...extraArgs, "about:blank",
  ];
  const child = spawn(process.env.KFM_TEST_CHROME ?? "google-chrome", args, {
    stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"],
  });
  const pending = new Map();
  const listeners = new Set();
  let sequence = 0, buffer = "", stderr = "", closed = false;
  const failPending = error => {
    closed = true;
    const diagnostic = new Error(`${error.message}; ${stderr}`, { cause: error });
    for (const item of pending.values()) item.reject(diagnostic);
    pending.clear();
  };
  child.stderr.on("data", chunk => { stderr = (stderr + chunk).slice(-12_000); });
  child.on("error", failPending);
  child.on("exit", code => failPending(new Error(`Chrome exited ${code}: ${stderr}`)));
  child.stdio[3].on("error", failPending);
  child.stdio[4].on("error", failPending);
  child.stdio[4].on("data", chunk => {
    buffer += chunk.toString();
    let end;
    while ((end = buffer.indexOf("\0")) !== -1) {
      let message;
      try { message = JSON.parse(buffer.slice(0, end)); }
      catch (error) { failPending(error); return; }
      buffer = buffer.slice(end + 1);
      if (message.id) {
        const item = pending.get(message.id);
        if (!item) continue;
        pending.delete(message.id);
        if (message.error) item.reject(new Error(JSON.stringify(message.error)));
        else item.resolve(message.result);
      } else {
        for (const listener of listeners) listener(message);
      }
    }
  });
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    if (closed) { reject(new Error(`Chrome unavailable: ${stderr}`)); return; }
    const id = ++sequence;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`CDP timeout: ${method}; ${stderr}`));
    }, 15_000);
    pending.set(id, {
      resolve: value => { clearTimeout(timer); resolve(value); },
      reject: error => { clearTimeout(timer); reject(error); },
    });
    child.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0");
  });
  const exited = () => child.exitCode !== null || child.signalCode !== null;
  t.after(async () => {
    if (!closed) {
      try { await call("Browser.close"); } catch { child.kill(); }
    }
    if (!exited()) await Promise.race([new Promise(resolve => child.once("exit", resolve)), pause(2_000)]);
    if (!exited()) child.kill("SIGKILL");
    await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  });
  const version = await call("Browser.getVersion");
  const { arguments: actualArgs } = await call("Browser.getBrowserCommandLine");
  const observedHeadless = actualArgs.some(arg => /^--headless(?:=|$)/.test(arg));
  if (observedHeadless !== headless) throw new Error("Chrome command line does not match the requested rendering mode");
  const sandboxRelaxationFlags = actualArgs.filter(arg => /^--(?:no-sandbox|disable-setuid-sandbox|disable-gpu-sandbox)(?:=|$)/.test(arg));
  if (sandboxRelaxationFlags.length) throw new Error("Browser observations require Chrome without sandbox-relaxation flags");
  const launch = {
    headless: observedHeadless, sandboxRelaxationFlags,
    // Retain only mode/rendering flags, not profile paths or arbitrary arguments.
    renderingFlags: actualArgs.filter(arg => /^--(?:headless|use-angle|enable-unsafe-swiftshader|disable-webgl|window-size)(?:=|$)/.test(arg)),
    viewportOverride: viewport ?? null,
  };
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const pageErrors = [], requests = [];
  listeners.add(message => {
    if (message.sessionId !== sessionId) return;
    if (message.method === "Runtime.exceptionThrown") pageErrors.push(message.params.exceptionDetails.text);
    if (message.method === "Network.requestWillBeSent") requests.push(message.params.request.url);
  });
  await call("Runtime.enable", {}, sessionId);
  await call("Network.enable", {}, sessionId);
  await call("Page.enable", {}, sessionId);
  if (viewport) await call("Emulation.setDeviceMetricsOverride", {
    ...viewport, mobile: false, screenWidth: viewport.width, screenHeight: viewport.height,
  }, sessionId);
  await call("Page.bringToFront", {}, sessionId);
  const evaluate = async expression => {
    const result = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  return {
    version, launch, pageErrors, requests, evaluate,
    navigate: url => call("Page.navigate", { url }, sessionId),
    screenshot: async () => Buffer.from((await call("Page.captureScreenshot", { format: "png" }, sessionId)).data, "base64"),
  };
}

export async function waitFor(browser, expression, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await browser.evaluate(expression);
    if (value) return value;
    await pause(50);
  }
  throw new Error(`Browser condition timed out: ${expression}`);
}
