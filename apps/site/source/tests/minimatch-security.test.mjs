import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
// Resolve from the affected consumer, never the legacy minimatch used by ESLint.
const parserRequire = createRequire(require.resolve("@typescript-eslint/typescript-estree"));
const parserMatcher = parserRequire.resolve("minimatch");

function isolatedMatcherCheck(source) {
  const result = spawnSync(process.execPath, ["--max-old-space-size=128", "-e", `
    const assert = require("node:assert/strict");
    const { Minimatch, minimatch } = require(process.argv[1]);
    ${source}
  `, parserMatcher], { timeout: 10_000, maxBuffer: 64 * 1024, encoding: "utf8" });
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.signal, null, `matcher terminated: ${result.signal}`);
  assert.equal(result.status, 0, result.stderr || result.stdout);
}

test("untrusted own prototype keys cannot change another caller's case matching", () => {
  isolatedMatcherCheck(`
    const pattern = "cache-case-guard.txt";
    const file = "CACHE-CASE-GUARD.TXT";
    const options = JSON.parse('{"__proto__":{"nocase":true}}');
    assert.equal(new Minimatch(pattern).match(file), false);
    minimatch(file, pattern, options);
    assert.equal(minimatch(file, pattern), false);
    assert.equal(minimatch(file, pattern, {}), false);
    assert.equal(minimatch(file, pattern, { nocase: true }), true);
    assert.equal(minimatch(pattern, pattern), true);
    assert.equal(Object.prototype.nocase, undefined);
  `);
});

test("inherited prototype keys cannot enable hidden-file matching for another caller", () => {
  isolatedMatcherCheck(`
    const pattern = "cache-dot-guard/*.txt";
    const file = "cache-dot-guard/.private.txt";
    const options = Object.create(JSON.parse('{"__proto__":{"dot":true}}'));
    assert.equal(new Minimatch(pattern).match(file), false);
    minimatch(file, pattern, options);
    assert.equal(minimatch(file, pattern), false);
    assert.equal(minimatch(file, pattern, {}), false);
    assert.equal(minimatch(file, pattern, { dot: true }), true);
    assert.equal(minimatch("cache-dot-guard/public.txt", pattern), true);
    assert.equal(Object.prototype.dot, undefined);
  `);
});

test("parser minimatch rejects optimization beyond its configured limit", () => {
  isolatedMatcherCheck(`
    const pattern = "src/**/../fixtures/example.ts";
    assert.throws(
      () => new Minimatch(pattern, { optimizationLevel: 2, braceExpandMax: 1 }),
      RangeError,
    );
    const matcher = new Minimatch(pattern, { optimizationLevel: 2, braceExpandMax: 2 });
    assert.equal(matcher.match("src/fixtures/example.ts"), true);
    assert.equal(matcher.match("src/fixtures/other.ts"), false);
  `);
});

test("bounded project alternatives retain matching semantics", () => {
  isolatedMatcherCheck(`
    const matcher = new Minimatch("src/{maps,weather}/{01..64}.ts", { optimizationLevel: 2 });
    for (const path of ["src/maps/01.ts", "src/weather/64.ts"]) assert.equal(matcher.match(path), true);
    for (const path of ["src/.maps/01.ts", "src/maps/65.ts", "src/weather/01.js", "test/maps/01.ts"]) {
      assert.equal(matcher.match(path), false);
    }
  `);
});

test("bounded optimization preserves ordinary globstar and parent-segment matches", () => {
  isolatedMatcherCheck(`
    const pattern = "**/../a/b/**/../c/d";
    const matcher = new Minimatch(pattern, { optimizationLevel: 2 });
    assert.equal(matcher.match("../a/b/../c/d"), true);
    assert.equal(matcher.match("x/a/b/y/c/d"), true);
    assert.equal(matcher.match("x/a/b/y/c/e"), false);
    for (const optimizationLevel of [0, 1, 2]) {
      assert.equal(minimatch("src/.hidden.ts", "src/**/*.ts", { dot: true, optimizationLevel }), true);
      assert.equal(minimatch("src/file.ts", "src/**/*.ts", { dot: true, optimizationLevel }), true);
      assert.equal(minimatch("src/file.js", "src/**/*.ts", { dot: true, optimizationLevel }), false);
      assert.equal(minimatch("test/file.ts", "src/**/*.ts", { dot: true, optimizationLevel }), false);
    }
  `);
});

test("the parser keeps the named matcher API while legacy ESLint callers stay callable", () => {
  assert.equal(typeof parserRequire("minimatch").minimatch, "function");
  for (const consumer of ["eslint", "eslint-plugin-import", "eslint-plugin-react", "eslint-plugin-jsx-a11y"]) {
    const consumerRequire = createRequire(require.resolve(consumer));
    const matcher = consumerRequire("minimatch");
    assert.equal(typeof matcher, "function", `${consumer} needs the legacy callable export`);
    assert.equal(matcher(".component.tsx", "*.tsx", { dot: true }), true);
    assert.equal(matcher("component.js", "*.tsx", { dot: true }), false);
  }
});
