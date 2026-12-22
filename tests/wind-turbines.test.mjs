import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
async function load(file, stubs = {}) {
  const js = ts.transpileModule(await readFile(path.resolve(file), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const loaded = { exports: {} };
  new Function("module", "exports", "require", js)(loaded, loaded.exports, id => stubs[id] ?? require(id));
  return loaded.exports;
}
const turbines = await load("app/wind-turbines.ts");
const { WindTurbineYearControl } = await load("app/wind-turbine-year-control.tsx", { "./wind-turbines": turbines });
const now = new Date("2026-12-22T12:00:00Z");

// Synthetic rows in the provider's shape; none describes a real turbine.
const row = (id, changes = {}) => ({ case_id: id, t_county: "Ford County", p_name: "Synthetic Wind", p_year: 2009, p_tnum: 2, p_cap: 4.6, t_manu: "Maker", t_model: "M-1", t_cap: 2300,
  t_hh: 80, t_rd: 101, t_ttlh: 130.5, t_retrofit: 0, t_retro_yr: null, t_conf_atr: 3, t_conf_loc: 3, t_img_date: "5/1/2022", t_img_src: "Vantor", xlong: -99.9 + id / 1000, ylat: 37.6, ...changes });

test("the read is one fixed Kansas query with no visitor input", () => {
  const url = new URL(turbines.windTurbineUrl());
  assert.equal(url.origin + url.pathname, "https://energy.usgs.gov/api/uswtdb/v1/turbines");
  assert.equal(url.searchParams.get("t_state"), "eq.KS"); assert.equal(url.searchParams.get("limit"), "10001");
});

test("a missing start year stays missing and is never drawn as a year", () => {
  const { data, state, limitation } = turbines.parseWindTurbines([row(1), row(2, { p_year: null }), row(3, { p_year: -9999 }), row(4, { p_year: 2090 }), row(5, { p_year: "2012" })], now);
  assert.equal(state, "ready"); assert.match(limitation, /^5 Kansas turbines; 3 without a recorded start year\./);
  assert.deepEqual(data.features.map(f => f.properties.startYear), [2009, undefined, undefined, undefined, 2012]);
  assert.deepEqual(data.features.map(f => "startYear" in f.properties), [true, false, false, false, true]);
  assert.equal(data.features[1].properties.started, "Not recorded");
  assert.equal(data.features[0].properties.started, "2009", "a year is text for the details panel, so it is not written 2,009");
});

test("records without a usable Kansas point are counted, and text is bounded and tag-free", () => {
  const { data, state, limitation } = turbines.parseWindTurbines([row(1, { p_name: "<b>Farm</b>", t_model: "missing", t_cap: -9999, t_retrofit: 1, t_retro_yr: 2021 }), row(1), row(2, { xlong: -90 }), row(3, { ylat: null }), null], now);
  assert.equal(state, "partial"); assert.equal(data.features.length, 1); assert.match(limitation, /4 records without a usable Kansas location/);
  const p = data.features[0].properties;
  assert.equal(/[<>]/.test(p.name), false); assert.equal(p.model, null); assert.equal(p.capacity, null); assert.equal(p.retrofit, "Yes, 2021");
  assert.equal(p.totalHeight, "131 m (428 ft)"); assert.equal(p.projectSize, "2 turbines · 4.6 MW");
  for (const bad of [null, {}, { message: "error" }]) assert.throws(() => turbines.parseWindTurbines(bad, now), /unexpected answer/);
  assert.equal(turbines.parseWindTurbines([], now).state, "empty");
});

test("an unnamed project reads as unnamed, and a NAIP image date keeps only its real year", () => {
  const { data } = turbines.parseWindTurbines([row(1, { p_name: "unknown Harvey County", t_img_date: "1/1/2012", t_img_src: "NAIP" }), row(2)], now);
  assert.equal(data.features[0].properties.name, "Unnamed project, Harvey County"); assert.equal(data.features[0].properties.imageDate, "2012");
  assert.equal(data.features[1].properties.imageDate, "5/1/2022");
});

test("the slider counts turbines started by a year, keeps empty years at zero and says what is left off", () => {
  const { data } = turbines.parseWindTurbines([row(1, { p_year: 2001 }), row(2, { p_year: 2001 }), row(3, { p_year: 2004 }), row(4, { p_year: null })], now);
  const years = turbines.turbineYears(data);
  assert.deepEqual(years, { total: 4, undated: 1, first: 2001, last: 2004, perYear: [2, 0, 0, 1] });
  assert.match(turbines.turbineYearReading(years, null).note, /1 has no recorded start year and is a hollow ring/);
  const gap = turbines.turbineYearReading(years, 2002);
  assert.match(gap.headline, /^2 of today’s 4 turbines had started by the end of 2002$/);
  assert.match(gap.note, /None are recorded as starting in 2002\. 1 with no recorded start year is left off/);
  // The last year still leaves the undated one off; only "show all" brings it back.
  assert.match(turbines.turbineYearReading(years, 2004).headline, /^3 of today’s 4/);
  assert.equal(turbines.turbineYears({ type: "FeatureCollection", features: [] }), null);
  const markup = renderToStaticMarkup(createElement(WindTurbineYearControl, { data, year: 2002, onYear() {} }));
  assert.match(markup, /type="range" min="2001" max="2004" step="1"/); assert.equal(markup.match(/<i /g).length, 4);
  assert.match(markup, /taken down are removed from the database/);
  assert.equal(renderToStaticMarkup(createElement(WindTurbineYearControl, { data: undefined, year: null, onYear() {} })), "");
});

test("a chosen year filters the dots and hides undated turbines; every era in the key is a paint colour", () => {
  assert.deepEqual(turbines.turbineDatedFilter(2012), ["all", ["has", "startYear"], ["<=", ["get", "startYear"], 2012]]);
  assert.deepEqual(turbines.turbineDatedFilter(null), ["has", "startYear"]);
  assert.deepEqual(turbines.turbineUndatedFilter(null), ["!", ["has", "startYear"]]); assert.deepEqual(turbines.turbineUndatedFilter(2012), ["boolean", false]);
  const paint = JSON.stringify(turbines.turbineColor());
  for (const { color } of turbines.TURBINE_ERA_STOPS) assert.ok(paint.includes(color));
});
