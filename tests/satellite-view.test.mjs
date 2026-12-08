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
const view = await compile("../app/satellites/satellite-view.ts", { "../satellite-library": model });
const camera = { longitude: -98.1234567, latitude: 38.5432109, zoom: 8.345678, bearing: 24.123, pitch: 35.456 };
const layer = "VIIRS_NOAA20_CorrectedReflectance_TrueColor", time = "2026-12-06T00:00:00.000Z";

test("shared cameras round-trip the actual camera and zero opacity without a default-view substitution", () => {
  const original = new URLSearchParams({ layer, time });
  const params = view.setSatelliteViewParams(original, { camera, opacity: 0 });
  const restored = view.readSatelliteView(params);
  assert.deepEqual(restored, { camera: { longitude: -98.123457, latitude: 38.543211, zoom: 8.3457, bearing: 24.12, pitch: 35.46 }, opacity: 0 });
  assert.equal(original.has("view"), false); assert.equal(original.has("opacity"), false);
  assert.equal(params.get("layer"), layer); assert.equal(params.get("time"), time);
  assert.equal(view.serializeSatelliteCamera(restored.camera), params.get("view"));
});

test("native neighboring world copies normalize to a stable geographic view including Mercator limits", () => {
  const normalized = view.serializeSatelliteCamera({ longitude: 540, latitude: 85.051129, zoom: 17, bearing: 360, pitch: 60 });
  assert.equal(normalized, "-180,85.051129,17,0,60");
  assert.ok(view.readSatelliteView(new URLSearchParams({ view: normalized })).camera);
  assert.equal(view.serializeSatelliteCamera({ ...camera, longitude: -0, bearing: -0 }), "0,38.543211,8.3457,0,35.46");
});

test("malformed, unbounded, duplicate and non-finite URL cameras cannot move the map", () => {
  const bad = ["", "NaN,38,8,0,0", "-98,Infinity,8,0,0", "-98,38,1e1,0,0", "-98,38,1,0,0", "-98,38,18,0,0", "181,38,8,0,0", "-98,86,8,0,0", "-98,38,8,181,0", "-98,38,8,0,61", "-98,38,8,0,-1", "-98,38,8,0", "-98,38,8,0,0,5", "-098,38,8,0,0", "-98, 38,8,0,0", "0".repeat(113)];
  for (const value of bad) assert.equal(view.readSatelliteView(new URLSearchParams({ view: value, opacity: "55" })).camera, null, value);
  const duplicate = new URLSearchParams("view=-98,38,8,0,0&view=-97,39,9,0,0&opacity=55");
  assert.deepEqual(view.readSatelliteView(duplicate), { camera: null, opacity: 55 });
  for (const value of [null, {}, { ...camera, zoom: NaN }, { ...camera, latitude: "38" }, { ...camera, pitch: Infinity }]) assert.equal(view.serializeSatelliteCamera(value), null);
});

test("opacity has independent bounded fallbacks and keeps transparent imagery as a genuine zero", () => {
  for (const raw of ["-5", "105", "55.5", "1e2", "NaN", "005", "", "54", "100000"]) assert.equal(view.readSatelliteView(new URLSearchParams({ opacity: raw })).opacity, 90, raw);
  for (const opacity of [0, 5, 55, 90, 100]) assert.equal(view.readSatelliteView(new URLSearchParams({ opacity: String(opacity) })).opacity, opacity);
  assert.equal(view.readSatelliteView("?opacity=55&opacity=60").opacity, 90);
  assert.equal(view.setSatelliteViewParams(new URLSearchParams("opacity=55"), { camera: null, opacity: 90 }).has("opacity"), false);
});

test("copied links contain only verified selection and view fields, never unrelated query or fragment data", () => {
  const url = new URL(view.satelliteShareUrl("https://kfm.test/satellites?draft=private&token=secret&layer=wrong#private-note", layer, time, { camera, opacity: 55 }));
  assert.equal(url.origin, "https://kfm.test"); assert.equal(url.pathname, "/satellites"); assert.equal(url.hash, "");
  assert.deepEqual([...url.searchParams.keys()], ["layer", "time", "view", "opacity"]);
  assert.equal(url.searchParams.get("layer"), layer); assert.equal(url.searchParams.get("time"), time);
  assert.equal(view.readSatelliteView(url.search).opacity, 55);
});

test("sharing rejects credentials, non-web origins, unknown products and unverified time tokens", () => {
  for (const [url, id, date] of [["https://user:password@kfm.test", layer, time], ["javascript:alert(1)", layer, time], ["file:///tmp/local", layer, time], ["https://kfm.test", "unknown", time], ["https://kfm.test", layer, "latest"], ["https://kfm.test", layer, "2026-12-06"]]) {
    assert.throws(() => view.satelliteShareUrl(url, id, date, { camera, opacity: 90 }));
  }
});
