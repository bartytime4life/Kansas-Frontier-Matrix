import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../app/iss-pass.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { summarizeIssPasses: run } = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
const point = (second, elevationDeg = 10, solarElevationDeg = -6, sunlit = true) =>
  ({ utcMs: second * 1000, elevationDeg, solarElevationDeg, sunlit });

test("shadow at peak does not discard a later match", () => {
  const [p] = run([point(0, 21, -20, false), point(1, 14), point(2), point(3, 9)]);
  assert.equal(p.peakMs, 0);
  assert.deepEqual(p.lighting, [{ firstMs: 1000, lastMs: 2000 }]);
});
test("separate matches, inclusive boundaries and earliest tied peak", () => {
  const [p] = run([point(0), point(1, 10, -5.999), point(2)]);
  assert.equal(p.peakMs, 0);
  assert.deepEqual(p.lighting, [{ firstMs: 0, lastMs: 0 }, { firstMs: 2000, lastMs: 2000 }]);
});
test("passes can have no lighting match", () => {
  const passes = run([point(0, 11, 1), point(1, 9.99), point(2)]);
  assert.deepEqual(passes.map(p => p.lighting.length), [0, 1]);
  assert.deepEqual(run([point(0, -5)]), []);
});
test("missing, duplicated, reversed or skipped samples fail closed", () => {
  for (const series of [[], null, [null], ...[0, -1, 2, 0.5].map(t => [point(0), point(t)])])
    assert.throws(() => run(series), RangeError);
});
test("invalid angular, timestamp and illumination values fail closed", () => {
  for (const key of ["elevationDeg", "solarElevationDeg"])
    for (const value of [null, NaN, Infinity, -91, 91, "10"])
      assert.throws(() => run([{ ...point(0), [key]: value }]), RangeError);
  for (const value of [null, 0, 1, "false", undefined])
    assert.throws(() => run([{ ...point(0), sunlit: value }]), RangeError);
  assert.throws(() => run([point(9e12)]), RangeError);
});
