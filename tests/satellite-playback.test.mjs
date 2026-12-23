import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
async function compile(file, imports) {
  const javascript = ts.transpileModule(await readFile(new URL(file, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const compiled = { exports: {} };
  new Function("require", "module", "exports", javascript)(name => { if (!(name in imports)) throw new Error(`Unexpected import ${name}`); return imports[name]; }, compiled, compiled.exports);
  return compiled.exports;
}
const catalog = JSON.parse(await readFile(new URL("../app/satellite-library-catalog.json", import.meta.url), "utf8"));
const model = await compile("../app/satellite-library.ts", { "./satellite-library-catalog.json": { default: catalog } });
const { satellitePlaybackPeriods, SATELLITE_PLAYBACK_COUNTS, SATELLITE_PLAYBACK_HOLD_MS } = await compile("../app/satellites/satellite-playback.ts", { "../satellite-library": model });
const day = value => `2026-11-${String(value).padStart(2, "0")}T00:00:00.000Z`;

test("playback preserves actual provider gaps and ends at the selected period without future frames", () => {
  const times = [day(1), day(3), day(14), day(18), day(30)];
  assert.deepEqual(satellitePlaybackPeriods(times, day(18)), times.slice(0, 4));
  assert.deepEqual(satellitePlaybackPeriods(times, day(1)), [day(1)]);
  assert.deepEqual(times, [day(1), day(3), day(14), day(18), day(30)]);
});

test("the recent-period choices bound a finite immutable snapshot through the anchor", () => {
  const times = Array.from({ length: 30 }, (_, index) => day(index + 1));
  assert.deepEqual(SATELLITE_PLAYBACK_COUNTS, [6, 12, 24]);
  assert.equal(SATELLITE_PLAYBACK_HOLD_MS, 2000);
  for (const count of SATELLITE_PLAYBACK_COUNTS) {
    const plan = satellitePlaybackPeriods(times, day(29), count);
    assert.deepEqual(plan, times.slice(29 - count, 29));
    assert.equal(Object.isFrozen(plan), true);
    assert.throws(() => plan.push(day(30)), TypeError);
  }
  const snapshot = satellitePlaybackPeriods(times, day(30));
  times.splice(0);
  assert.equal(snapshot.length, 12); assert.equal(snapshot.at(-1), day(30));
});

test("unknown anchors, unsupported counts and empty or oversized catalogs cannot form playback", () => {
  const times = [day(1), day(2)];
  for (const count of [0, 1, 5, 64, -1, 6.5, NaN, Infinity, "6"]) assert.deepEqual(satellitePlaybackPeriods(times, day(2), count), []);
  for (const anchor of [day(3), "latest", "2026-11-02", ""]) assert.deepEqual(satellitePlaybackPeriods(times, anchor), []);
  assert.deepEqual(satellitePlaybackPeriods([], day(1)), []);
  const oversized = Array.from({ length: 65 }, (_, index) => new Date(Date.UTC(2026, 0, index + 1)).toISOString());
  assert.deepEqual(satellitePlaybackPeriods(oversized, oversized.at(-1)), []);
});

test("unsorted, duplicate, noncanonical or impossible source periods are rejected without sorting or repair", () => {
  for (const times of [[day(2), day(1)], [day(1), day(1)], [day(1), "2026-11-02"], [day(1), "2026-11-31T00:00:00.000Z"], [day(1), "invalid"], [day(1), "2026-11-02T00:00:00Z"]]) {
    const original = [...times];
    const plan = satellitePlaybackPeriods(times, times.at(-1));
    assert.deepEqual(plan, []); assert.equal(Object.isFrozen(plan), true); assert.deepEqual(times, original);
  }
});
