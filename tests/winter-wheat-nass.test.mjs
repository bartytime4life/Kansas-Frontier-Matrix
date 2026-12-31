import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import * as wheat from "../app/labs/county-drought/winter-wheat-model.mjs";
import * as drought from "../app/labs/county-drought/drought-model.mjs";
import { componentHarness, findNode, settle } from "./component-harness.mjs";

// Synthetic contract fixtures exercise flags and request ownership, not live county coverage.
function metric(unit, value = 0, status = "reported", reportedText = String(value)) {
  return { unit, value, status, reportedText, records: status === "missing" ? [] : [{
    fileId: 12941, rowNumber: 7, countyName: "FINNEY", value, status, reportedText,
    cvPct: "1.2", loadTime: "2026-01-20 10:00:00", shortDescription: "WINTER WHEAT",
    provenance: { sourceId: "usda-nass-quickstats", sourceUrl: "https://www.nass.usda.gov/example-source.txt.gz", sha256: "a".repeat(64), retrievedAt: "2026-12-04T20:00:00Z", modifiedAt: null, fileDate: "2026-12-03" },
  }] };
}
function answer(year = 2022, countyFips = "20055") {
  return { format: "kfm-local-data-v1", dataset: "nass-wheat", selectedYear: year, count: 1, total: 1,
    rows: [{ countyFips, countyName: "Finney County", year, status: "compatible", captureStatus: "single_capture",
      yieldBuPerAcre: metric("BU / ACRE", 0), plantedAcres: metric("ACRES", 2000), harvestedAcres: metric("ACRES", 1500) }],
    source: { provider: "USDA NASS" }, generatedAt: "2026-12-04T21:00:00Z", cache: { state: "live", at: "2026-12-04T21:00:00Z" },
  };
}
const county = { id: "20055", name: "Finney County" };
const ready = body => ({ status: "ready", row: wheat.validateNassWheatAnswer(body, body.rows[0].countyFips, body.selectedYear) });
const text = node => typeof node === "string" || typeof node === "number" ? String(node)
  : node && typeof node === "object" ? [node.props?.children].flat(Infinity).map(text).join("") : "";

const route = new URL("../app/labs/county-drought/", import.meta.url);
const source = (await readFile(new URL("county-drought.jsx", route), "utf8"))
  .replace("import GuidedReportActions from '../guided-report-actions.jsx';", 'const GuidedReportActions = () => null;')
  .replace("from '../guided-report-model.mjs';", `from ${JSON.stringify(new URL("../guided-report-model.mjs", route).href)};`)
  // How every lab opens; covered by lab-frame.test.mjs and labs-open-on-picture.browser.mjs.
  .replace(/import \{ LabControls[^\n]+lab-frame\.jsx';/, "const Pass = ({ children, note }) => <>{children}{note}</>, LabControls = Pass, LabEnd = Pass, LabEndMore = Pass, LabMore = Pass, LabPart = Pass, LabPicture = Pass, LabSay = Pass, LabOpening = ({ question, busy, children }) => <header aria-busy={busy || undefined}><h1>{question}</h1>{children}</header>;")
  .replace("import RowsOverTime from '../rows-over-time.jsx';", 'const RowsOverTime = () => null;')
  .replace('from "../drought-words.mjs"', `from ${JSON.stringify(new URL("../drought-words.mjs", route).href)}`)
  .replace('import styles from "./county-drought.module.css";', 'const styles = new Proxy({}, { get: (_target, name) => String(name) });')
  .replace('import Link from "next/link";', 'const Link = "a";')
  .replace('import ScienceNav from "../../science/science-nav";', 'const ScienceNav = () => null;')
  .replace('import NativeScienceNotebook from "../NativeScienceNotebook.jsx";', 'const NativeScienceNotebook = () => null;')
  .replace('import { fetchArchive } from "../../archive-layer-data";', 'const fetchArchive = async () => { throw new Error("No live relay in render tests"); };');
let javascript = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }, fileName: "county-drought.jsx" }).outputText;
for (const name of ["react", "react/jsx-runtime"]) javascript = javascript.replaceAll(`from "${name}"`, `from ${JSON.stringify(import.meta.resolve(name))}`);
for (const name of ["drought-model.mjs", "snapshot-loader.mjs", "winter-wheat-model.mjs"]) javascript = javascript.replaceAll(`from "./${name}"`, `from ${JSON.stringify(new URL(name, route).href)}`);
const ui = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);
const render = (component, props) => renderToStaticMarkup(createElement(component, props));

test("USDA year validation preserves numeric zero, reporting year, units and source capture", () => {
  const body = answer();
  const row = wheat.validateNassWheatAnswer(body, county.id, 2022);
  assert.equal(row.yieldBuPerAcre.value, 0);
  assert.equal(wheat.nassWheatMetricLabel(row.yieldBuPerAcre), "0");
  assert.equal(row.year, 2022);
  assert.equal(row.yieldBuPerAcre.unit, "BU / ACRE");
  assert.equal(row.yieldBuPerAcre.records[0].provenance.retrievedAt, "2026-12-04T20:00:00Z");
  assert.deepEqual(row.cache, body.cache);
  assert.deepEqual(body, answer(), "validation does not rewrite source records");
});

test("a year response must match the requested county, harvest year and metric units", () => {
  for (const change of [
    body => { body.dataset = "other"; }, body => { body.selectedYear = 2023; },
    body => { body.rows[0].countyFips = "20009"; }, body => { body.rows[0].year = 2023; },
    body => { body.rows = []; body.count = 0; }, body => { body.rows.push(body.rows[0]); body.count = 2; },
    body => { body.rows[0].yieldBuPerAcre.unit = "TONS / ACRE"; },
    body => { body.rows[0].yieldBuPerAcre.value = "0"; },
    body => { body.rows[0].yieldBuPerAcre.value = null; },
    body => { body.rows[0].yieldBuPerAcre.records[0].value = 5; },
    body => { body.rows[0].yieldBuPerAcre.records.push(body.rows[0].yieldBuPerAcre.records[0]); },
    body => { body.rows[0].yieldBuPerAcre.records[0].status = "suppressed"; },
    body => { body.rows[0].yieldBuPerAcre.records[0].reportedText = "(D)"; },
  ]) {
    const body = answer(); change(body);
    assert.throws(() => wheat.validateNassWheatAnswer(body, county.id, 2022), /USDA/);
  }
});

test("all NASS flags, blank values and genuine no-match results remain distinct from zero", () => {
  const cases = [
    ["suppressed", "(D)", "Withheld (D)"], ["below_half_unit", "(Z)", "Below half a rounding unit (Z)"],
    ["not_available", "(NA)", "Not available (NA)"], ["not_applicable", "(X)", "Not applicable (X)"],
    ["insufficient_reports", "(S)", "Insufficient reports (S)"], ["unreported", "", "Value not reported"],
    ["invalid", "unexpected", "Unrecognized reported value"], ["missing", null, "No matching published record"],
  ];
  for (const [status, reportedText, label] of cases) {
    const body = answer(); body.rows[0].yieldBuPerAcre = metric("BU / ACRE", null, status, reportedText);
    const row = wheat.validateNassWheatAnswer(body, county.id, 2022);
    assert.equal(row.yieldBuPerAcre.value, null);
    assert.equal(wheat.nassWheatMetricLabel(row.yieldBuPerAcre), label);
    body.rows[0].yieldBuPerAcre.value = 0;
    assert.throws(() => wheat.validateNassWheatAnswer(body, county.id, 2022), /USDA/);
  }
  const wrong = answer(); wrong.rows[0].yieldBuPerAcre = metric("BU / ACRE", null, "missing", null);
  wrong.rows[0].yieldBuPerAcre.records = metric("BU / ACRE", null, "unreported", "").records;
  assert.throws(() => wheat.validateNassWheatAnswer(wrong, county.id, 2022), /source records/);
});

test("duplicate source estimates remain unresolved and cannot be reported as one number", () => {
  const body = answer();
  body.rows[0].yieldBuPerAcre = { unit: "BU / ACRE", value: null, status: "duplicate", reportedText: null,
    records: [...metric("BU / ACRE", 0).records, ...metric("BU / ACRE", 30).records.map(row => ({ ...row, fileId: 12942 }))] };
  const row = wheat.validateNassWheatAnswer(body, county.id, 2022);
  assert.equal(wheat.nassWheatMetricLabel(row.yieldBuPerAcre), "Multiple matching records");
  assert.deepEqual(row.yieldBuPerAcre.records.map(record => record.value), [0, 30]);
  body.rows[0].yieldBuPerAcre.records.pop();
  assert.throws(() => wheat.validateNassWheatAnswer(body, county.id, 2022), /source records/);
});

test("the read uses the narrow county/year query and never converts a relay failure to no matches", async () => {
  const controller = new AbortController(), calls = [];
  await wheat.loadNassWheatYear(county.id, 2022, controller.signal, async (...args) => { calls.push(args); return answer(); });
  assert.deepEqual(calls[0], ["nass-wheat", { county: "20055", year: "2022" }, controller.signal]);
  for (const reason of ["Unknown dataset", "Missing index", "Archive service unavailable"])
    await assert.rejects(wheat.loadNassWheatYear(county.id, 2022, controller.signal, async () => { throw new Error(reason); }), new RegExp(reason));
  await assert.rejects(wheat.loadNassWheatYear(county.id, 2022, controller.signal, async () => { controller.abort(); return answer(); }), { name: "AbortError" });
});

test("rendered comparison keeps units, zero, flags and no-match labels visible for each harvest year", () => {
  const second = answer(2023);
  second.rows[0].yieldBuPerAcre = metric("BU / ACRE", null, "suppressed", "(D)");
  second.rows[0].plantedAcres = metric("ACRES", null, "missing", null);
  const entries = { 2022: ready(answer()), 2023: ready(second) };
  const html = render(ui.WinterWheatNassTable, { county, years: [2022, 2023], entries });
  assert.match(html, /Finney County/);
  assert.match(html, /2022 harvest/); assert.match(html, /2023 harvest/);
  assert.match(html, /bushels per acre/); assert.match(html, /Area planted/); assert.match(html, /Area harvested/);
  assert.match(html, /data-status="reported">0<small>Reported/);
  assert.match(html, /data-status="suppressed">Withheld \(D\)/);
  assert.match(html, /No matching published record/);
  const sources = render(ui.WinterWheatNassSources, { years: [2022, 2023], entries });
  assert.match(sources, /USDA update: 2026-01-20/);
  assert.match(sources, /Capture: 2026-12-04 20:00:00 UTC/);
  assert.match(sources, /Response saved 2026-12-04 21:00:00 UTC/);
  assert.match(sources, /Source file date: 2026-12-03/);
  assert.match(sources, /SHA-256/);
  assert.match(sources, /does not show what caused/);
  assert.equal(wheat.nassWheatSourceUrl("javascript:alert(1)"), null);
  assert.equal(wheat.nassWheatSourceUrl("https://usda.gov.example.org/a"), null);
});

async function comparisonHarness(t, reader) {
  const harness = await componentHarness("app/labs/county-drought/county-drought.jsx", {
    "next/link": { default: "a" }, "../../science/science-nav": { default: "science-nav" },
    "../NativeScienceNotebook.jsx": { default: "native-science-notebook" },
    "./snapshot-loader.mjs": { loadDroughtSnapshot: async () => { throw new Error("Unused drought load"); } },
    "./drought-model.mjs": drought, "./winter-wheat-model.mjs": wheat,
    "../../archive-layer-data": { fetchArchive: reader }, "./county-drought.module.css": { default: {} },
  });
  t.after(() => harness.dispose());
  return harness;
}
const tableProps = (harness, tree) => findNode(tree, node => node.type === harness.exports.WinterWheatNassTable).props;

test("changing county or harvest year hides previous values immediately and ignores superseded reads", async t => {
  const calls = [];
  const h = await comparisonHarness(t, (dataset, query, signal) => new Promise(resolve => calls.push({ dataset, query, signal, resolve })));
  const props = { county, firstYear: 2022, secondYear: 2023 };
  function draw(next = props) { const tree = h.render(h.exports.WinterWheatNassComparison, next); h.commit(); return tree; }
  draw();
  assert.equal(calls.length, 2);
  calls[0].resolve(answer()); await settle();
  assert.equal(tableProps(h, draw()).entries[2022].status, "ready");
  const next = { county: { id: "20009", name: "Barton County" }, firstYear: 2021, secondYear: 2024 };
  const changing = h.render(h.exports.WinterWheatNassComparison, next);
  assert.deepEqual(Object.keys(tableProps(h, changing).entries), [], "previous values disappear even before effect cleanup");
  h.commit();
  assert.equal(calls.length, 4);
  assert.ok(calls[0].signal.aborted); assert.ok(calls[1].signal.aborted);
  calls[1].resolve(answer(2023)); await settle();
  assert.equal(tableProps(h, draw(next)).entries[2023], undefined);
  calls[2].resolve(answer(2021, "20009")); calls[3].resolve(answer(2024, "20009")); await settle();
  const current = tableProps(h, draw(next)).entries;
  assert.equal(current[2021].row.countyFips, "20009"); assert.equal(current[2024].row.year, 2024);
});

test("one failed year leaves the other readable, retry is explicit, and stale delivery is visible", async t => {
  let unavailable = true, calls = 0;
  const h = await comparisonHarness(t, async (_dataset, query) => {
    calls += 1;
    if (query.year === "2023" && unavailable) throw new Error("Unknown dataset on older gateway");
    const body = answer(Number(query.year)); body.cache.state = "stale"; body.rows[0].captureStatus = "mixed_captures"; return body;
  });
  const props = { county, firstYear: 2022, secondYear: 2023 };
  const draw = () => { const tree = h.render(h.exports.WinterWheatNassComparison, props); h.commit(); return tree; };
  draw(); await settle(); let tree = draw();
  assert.equal(tableProps(h, tree).entries[2022].status, "ready");
  assert.equal(tableProps(h, tree).entries[2023].status, "unavailable");
  assert.match(text(tree), /Availability for Finney County is unknown/);
  assert.match(text(tree), /earlier saved USDA responses for 2022/);
  assert.match(text(tree), /2022 measures come from different USDA source captures/);
  unavailable = false;
  findNode(tree, node => node.type === "button" && node.props.children === "Retry USDA estimates").props.onClick();
  draw(); await settle(); tree = draw();
  assert.equal(calls, 4);
  assert.equal(tableProps(h, tree).entries[2023].status, "ready");
  assert.equal(findNode(tree, node => node.type === "button"), undefined);
});

test("identical requested years share one bounded source read", async t => {
  let reads = 0;
  const h = await comparisonHarness(t, async () => { reads += 1; return answer(); });
  h.render(h.exports.WinterWheatNassComparison, { county, firstYear: 2022, secondYear: 2022 }); h.commit();
  await settle(); assert.equal(reads, 1);
});

test("retry hides the prior attempt before effects run and accepts each new year independently", async t => {
  const calls = [];
  const h = await comparisonHarness(t, (_dataset, query, signal) => new Promise((resolve, reject) => calls.push({ query, signal, resolve, reject })));
  const props = { county, firstYear: 2022, secondYear: 2023 };
  const draw = () => { const tree = h.render(h.exports.WinterWheatNassComparison, props); h.commit(); return tree; };
  draw();
  calls[0].resolve(answer()); calls[1].reject(new Error("Temporary relay failure"));
  await settle();
  const failed = draw();
  assert.equal(tableProps(h, failed).entries[2022].status, "ready");
  assert.equal(tableProps(h, failed).entries[2023].status, "unavailable");
  findNode(failed, node => node.type === "button" && node.props.children === "Retry USDA estimates").props.onClick();
  const retrying = h.render(h.exports.WinterWheatNassComparison, props);
  const retryHtml = render(ui.WinterWheatNassTable, tableProps(h, retrying));
  assert.equal((retryHtml.match(/data-status="loading"/g) ?? []).length, 6, "all six cells show loading before retry cleanup");
  assert.equal(retrying.props["aria-busy"], true);
  assert.equal(findNode(retrying, node => node.type === "button"), undefined);
  h.commit();
  assert.equal(calls.length, 4);
  assert.ok(calls[0].signal.aborted); assert.ok(calls[1].signal.aborted);
  calls[3].resolve(answer(2023)); await settle();
  const partial = tableProps(h, draw()).entries;
  assert.equal(partial[2023].status, "ready");
  assert.equal(partial[2022], undefined, "the first year keeps loading until its own response arrives");
  calls[2].resolve(answer()); await settle();
  assert.equal(tableProps(h, draw()).entries[2022].status, "ready");
});

test("returning to a previous county starts a new attempt and cannot revive its old values", async t => {
  const calls = [];
  const h = await comparisonHarness(t, (_dataset, query, signal) => new Promise(resolve => calls.push({ query, signal, resolve })));
  const first = { county, firstYear: 2022, secondYear: 2023 };
  const second = { ...first, county: { id: "20009", name: "Barton County" } };
  const draw = props => { const tree = h.render(h.exports.WinterWheatNassComparison, props); h.commit(); return tree; };
  draw(first);
  calls[0].resolve(answer()); await settle();
  assert.equal(tableProps(h, draw(first)).entries[2022].row.yieldBuPerAcre.value, 0);
  draw(second);
  const returning = h.render(h.exports.WinterWheatNassComparison, first);
  const returningHtml = render(ui.WinterWheatNassTable, tableProps(h, returning));
  assert.equal((returningHtml.match(/data-status="loading"/g) ?? []).length, 6, "A to B to A must not restore the earlier A result");
  h.commit();
  assert.equal(calls.length, 6);
  assert.ok(calls.slice(0, 4).every(call => call.signal.aborted));
  calls[1].resolve(answer(2023));
  calls[2].resolve(answer(2022, "20009")); calls[3].resolve(answer(2023, "20009"));
  await settle();
  const pending = draw(first);
  const pendingHtml = render(ui.WinterWheatNassTable, tableProps(h, pending));
  assert.equal((pendingHtml.match(/data-status="loading"/g) ?? []).length, 6, "superseded county reads cannot populate the new attempt");
  assert.equal(pending.props["aria-busy"], true);
  const latest = answer(); latest.rows[0].yieldBuPerAcre = metric("BU / ACRE", 30);
  calls[4].resolve(latest); calls[5].resolve(answer(2023)); await settle();
  const current = tableProps(h, draw(first)).entries;
  assert.equal(current[2022].row.yieldBuPerAcre.value, 30);
  assert.equal(current[2023].row.countyFips, county.id);
});
