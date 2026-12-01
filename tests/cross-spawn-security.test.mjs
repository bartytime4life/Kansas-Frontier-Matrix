import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";

const projectRequire = createRequire(new URL("../package.json", import.meta.url));
// Follow the affected consumer, so a second top-level copy cannot mask its dependency.
const eslintRequire = createRequire(projectRequire.resolve("eslint/package.json"));
const spawn = eslintRequire("cross-spawn");
const dependencyRequire = createRequire(eslintRequire.resolve("cross-spawn/package.json"));
const parseSource = readFileSync(dependencyRequire.resolve("./lib/parse"), "utf8");

if (process.env.KFM_REQUIRE_NATIVE_WINDOWS === "1") {
  assert.equal(process.platform, "win32", "the native Windows gate must not silently skip");
}

// Execute the installed parser and escaping code. Only Windows filesystem lookup
// and shebang discovery are modeled; real cmd.exe execution is tested below.
function windowsParser(files = new Map([["npm", "C:\\tools\\npm.cmd"]])) {
  const loadedModule = { exports: {} };
  const require = (name) => {
    if (name === "path") return path.win32;
    if (name === "./util/resolveCommand") return (parsed) => files.get(parsed.command);
    if (name === "./util/readShebang") return () => null;
    if (name === "./util/escape") return dependencyRequire("./lib/util/escape");
    throw new Error(`Unexpected parser dependency: ${name}`);
  };
  runInNewContext(parseSource, {
    require, module: loadedModule, exports: loadedModule.exports,
    process: { platform: "win32", env: { comspec: "cmd.exe" } },
  }, { filename: "installed-cross-spawn/lib/parse.js", timeout: 1000 });
  return loadedModule.exports;
}

test("ESLint resolves the exact cross-spawn version recorded in the project lock", () => {
  const lock = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));
  assert.equal(eslintRequire("cross-spawn/package.json").version,
    lock.packages["node_modules/cross-spawn"].version);
});

test("Windows batch arguments keep quotes balanced and neutralize environment expansion", () => {
  const parse = windowsParser();
  const args = ['" & echo KFM_INJECTED & "', "%KFM_TEST%", "!KFM_TEST!", "ordinary text"];
  const original = [...args];
  const options = { cwd: "C:\\work" };
  const parsed = parse("npm", args, options);
  assert.equal(parsed.command, "cmd.exe");
  assert.deepEqual(Array.from(parsed.args).slice(0, 5), ["/d", "/e:on", "/v:off", "/s", "/c"]);
  assert.ok(parsed.args[5].includes('""" & echo KFM_INJECTED & """'));
  assert.ok(parsed.args[5].includes('"%%cd:~,%KFM_TEST%%cd:~,%"'));
  assert.ok(parsed.args[5].includes('"!KFM_TEST!"'));
  assert.ok(parsed.args[5].includes('"ordinary text"'));
  assert.equal(parsed.options.windowsVerbatimArguments, true);
  assert.deepEqual(args, original);
  assert.deepEqual(options, { cwd: "C:\\work" });
});

test("batch command aliases retain the resolved path and batch escaping", () => {
  const target = "C:\\tools\\forward.cmd";
  const parse = windowsParser(new Map([["forward", target], [target, target]]));
  for (const command of ["forward", '"forward"', "forward. ", "forward\t", target, `"${target}"`]) {
    const parsed = parse(command, ['" & echo KFM_INJECTED & "']);
    assert.deepEqual(Array.from(parsed.args).slice(0, 5), ["/d", "/e:on", "/v:off", "/s", "/c"], command);
    assert.ok(parsed.args[5].includes('""" & echo KFM_INJECTED & """'), command);
  }
  assert.ok(parse("forward", ["hello"]).args[5].startsWith(`""${target}" `),
    "PATH-resolved batch files must retain their own directory (7.1.2 compatibility fix)");
});

test("Windows shell paths reject CR and LF without rejecting ordinary arguments", () => {
  const parse = windowsParser();
  for (const lineBreak of ["\n", "\r", "\r\n"]) {
    assert.throws(() => parse("npm", [`before${lineBreak}echo KFM_INJECTED`]), TypeError);
    assert.throws(() => parse(`bad${lineBreak}command.cmd`, ["hello"]), TypeError);
  }
  assert.ok(parse("npm", ["", "hello world", "a&b"]).args[5].includes('"hello world"'));
});

test("direct executable arguments preserve ordinary values and shell metacharacters", () => {
  const args = ["", "Kansas frontier", "a&b", 'a"b', "C:\\dir\\", "%PATH%", "!PATH!", "line\nbreak", "é"];
  const result = spawn.sync(process.execPath,
    ["-e", "process.stdout.write(JSON.stringify(process.argv.slice(1)))", "--", ...args],
    { encoding: "utf8", timeout: 10_000, maxBuffer: 64 * 1024 });
  assert.equal(result.error ?? null, null, result.error?.message);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), args);
});

function windowsFixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), "kfm-cross-spawn-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = path.join(root, "bin");
  const cwd = path.join(root, "work");
  mkdirSync(bin);
  mkdirSync(cwd);
  writeFileSync(path.join(bin, "echo-args.cjs"), "process.stdout.write(JSON.stringify(process.argv.slice(2)));\n");
  const command = path.join(bin, "kfm-forward.cmd");
  writeFileSync(command, `@echo off\r\n"${process.execPath}" "%~dp0echo-args.cjs" %*\r\n`);
  const env = { ...process.env, KFM_TEST: "EXPANDED", "KFM_TEST^": '"&echo KFM_INJECTED' };
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === "path") || "PATH";
  env[pathKey] = `${bin};${env[pathKey] || ""}`;
  return { command, cwd, env };
}

function spawnAsync(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, timeout: 10_000 });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (data) => { stdout += data; });
    child.stderr.on("data", (data) => { stderr += data; });
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}

test("native Windows batch forwarding preserves malicious-looking and legitimate arguments", { skip: process.platform !== "win32" }, async (t) => {
  const { command, ...options } = windowsFixture(t);
  const args = ["hello", "foo bar", "", "%KFM_TEST%", "!KFM_TEST!", "x^y", "C:\\dir\\",
    '" & echo KFM_INJECTED & "', '"|echo KFM_INJECTED', 'a"b & echo KFM_INJECTED',
    'x\\\\" --extra', "é"];
  for (const name of [command, "kfm-forward"]) {
    const sync = spawn.sync(name, args, { ...options, encoding: "utf8", timeout: 10_000, maxBuffer: 64 * 1024 });
    assert.equal(sync.error ?? null, null, sync.error?.message);
    assert.equal(sync.status, 0, sync.stderr);
    assert.deepEqual(JSON.parse(sync.stdout), args);
    const async = await spawnAsync(name, args, options);
    assert.equal(async.status, 0, async.stderr);
    assert.deepEqual(JSON.parse(async.stdout), args);
  }
});

test("native Windows rejects command separators and prevents quoted or trailing-name bypasses", { skip: process.platform !== "win32" }, (t) => {
  const { command, ...options } = windowsFixture(t);
  for (const lineBreak of ["\n", "\r", "\r\n"]) {
    for (const invoke of [spawn, spawn.sync]) {
      assert.throws(() => invoke(command, [`before${lineBreak}echo KFM_INJECTED`], options), TypeError);
    }
  }
  for (const name of [`"${command}"`, `${command}.`, `${command} `, "kfm-forward. ", "kfm-forward\t"]) {
    const result = spawn.sync(name, ['" & echo KFM_INJECTED & "'],
      { ...options, encoding: "utf8", timeout: 10_000, maxBuffer: 64 * 1024 });
    // Some Windows lookup variants may fail closed with ENOENT. Successful ones
    // must preserve the complete argument, never execute the embedded echo.
    assert.doesNotMatch(result.stdout || "", /^KFM_INJECTED\s*$/m, name);
    if (result.status === 0) assert.deepEqual(JSON.parse(result.stdout), ['" & echo KFM_INJECTED & "']);
    else assert.ok(result.error?.code === "ENOENT" || (result.status !== null && result.status !== 0), name);
  }
});
