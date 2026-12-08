import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function compile(file, imports = {}) {
  const javascript = ts.transpileModule(await readFile(new URL(file, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const compiled = { exports: {} };
  new Function("require", "module", "exports", javascript)(name => { if (!(name in imports)) throw new Error(`Unexpected import ${name}`); return imports[name]; }, compiled, compiled.exports);
  return compiled.exports;
}
const catalog = JSON.parse(await readFile(new URL("../app/satellite-library-catalog.json", import.meta.url), "utf8"));
const model = await compile("../app/satellite-library.ts", { "./satellite-library-catalog.json": { default: catalog } });
const { selectSatellitePeriod: select } = await compile("../app/satellites/satellite-selection.ts", { "../satellite-library": model });
const daily = model.satelliteLibraryLayer("VIIRS_NOAA20_CorrectedReflectance_TrueColor");
const composite = model.satelliteLibraryLayer("VIIRS_NOAA20_NDVI_8Day");
const times = ["2024-03-01T00:00:00.000Z", "2024-03-02T00:00:00.000Z", "2024-03-03T00:00:00.000Z"];
const NOW = Date.parse("2024-03-04T10:00:00Z");

test("exact advertised UTC date is retained across compatible layers, including a historical selection", () => {
  for (const origin of ["shared", "layer", "refresh"]) {
    const selected = select(daily, times, { time: times[0], origin, previousPeriod: "daily" }, NOW);
    assert.equal(selected.time, times[0]); assert.equal(selected.retained, true); assert.equal(selected.note, "");
  }
});

test("unavailable dates use the product default with the correct request origin, never nearest time", () => {
  const missing = "2024-03-01T12:00:00.000Z";
  for (const [origin, explanation] of [["shared", /shared URL date/], ["layer", /previous layer’s date/], ["refresh", /selected date.*catalog check/]]) {
    const selected = select(daily, times, { time: missing, origin, previousPeriod: "daily" }, NOW);
    assert.equal(selected.time, times[2], "default is the newest completed day, not the nearby March 1/2 period");
    assert.equal(selected.retained, false); assert.match(selected.note, explanation);
  }
  assert.equal(select(daily, times, { time: "2024-03-01", origin: "shared" }, NOW).retained, false, "a noncanonical token cannot authorize a date");
});

test("daily to composite retention names both period meanings without equating observation windows", () => {
  const selected = select(composite, times, { time: times[0], origin: "layer", previousPeriod: "daily" }, NOW);
  assert.equal(selected.time, times[0]); assert.equal(selected.retained, true);
  assert.match(selected.note, /daily data day to composite period; observation windows differ/);
  const reverse = select(daily, times, { time: times[0], origin: "layer", previousPeriod: "composite" }, NOW);
  assert.match(reverse.note, /composite period to daily data day/);
});
