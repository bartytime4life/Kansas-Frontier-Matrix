import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { analyseClimate, analyseCornHeat, readingLabel, validateSnapshot } from "../app/labs/heat-and-rain/climate-model.mjs";

import { analyseClimateEvents } from "../app/labs/heat-and-rain/climate-events.mjs";

const route = new URL("../app/labs/heat-and-rain/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("snapshot-manifest.json", route), "utf8"));
// Compile only the assigned view. Use the actual model and captured observations;
// CSS and client routing are presentation adapters in this server-rendered check.
const source = (await readFile(new URL("heat-and-rain.jsx", route), "utf8"))
  .replace("import GuidedReportActions from '../guided-report-actions.jsx';", 'const GuidedReportActions = () => null;')
  .replace("from '../guided-report-model.mjs';", `from ${JSON.stringify(new URL("../guided-report-model.mjs", route).href)};`)
  // How every lab opens; covered by lab-frame.test.mjs and labs-open-on-picture.browser.mjs.
  .replace(/import \{ LabControls[^\n]+lab-frame\.jsx';/, "const Pass = ({ children, note }) => <>{children}{note}</>, LabControls = Pass, LabEnd = Pass, LabEndMore = Pass, LabMore = Pass, LabPart = Pass, LabPicture = Pass, LabSay = Pass, LabOpening = ({ question, busy, children }) => <header aria-busy={busy || undefined}><h1>{question}</h1>{children}</header>;")
  .replace("import RowsOverTime from '../rows-over-time.jsx';", 'const RowsOverTime = () => null;')
  .replace('import styles from "./heat-and-rain.module.css";', 'const styles = new Proxy({}, { get: (_target, name) => String(name) });')
  .replace('import Link from "next/link";', 'const Link = "a";')
  .replace('import ScienceNav from "../../science/science-nav";', 'const ScienceNav = () => null;')
  .replace('import NativeScienceNotebook from "../NativeScienceNotebook.jsx";', 'const NativeScienceNotebook = () => null;');
let javascript = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  fileName: "heat-and-rain.jsx",
}).outputText;
for (const name of ["react", "react/jsx-runtime"]) javascript = javascript.replaceAll(`from "${name}"`, `from ${JSON.stringify(import.meta.resolve(name))}`);
for (const name of ["climate-model.mjs", "climate-events.mjs", "snapshot-loader.mjs"]) javascript = javascript.replaceAll(`from "./${name}"`, `from ${JSON.stringify(new URL(name, route).href)}`);
javascript = javascript.replaceAll(/from ['"]\.\.\/\.\.\/chart-colors\.mjs['"]/g, `from ${JSON.stringify(new URL('../../chart-colors.mjs', route).href)}`);
const ui = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);
const render = (component, props) => renderToStaticMarkup(createElement(component, props));
const snapshots = await Promise.all(manifest.stations.map(async (descriptor) => {
  const snapshot = JSON.parse(await readFile(new URL(`../public${descriptor.url}`, import.meta.url), "utf8"));
  return { descriptor, snapshot, analysis: analyseClimate(validateSnapshot(snapshot, descriptor), { year: 2025 }) };
}));

test("analysis links retain validated settings and reject unsupported station, dates, units and thresholds", () => {
  const baseline = ui.climateSelection(manifest);
  assert.match(manifest.stations.find((station) => station.id === baseline.station).name, /WICHITA/);
  const selection = ui.climateSelection(manifest, `?station=${manifest.stations[0].id}&year=2024&month=2&units=imperial&heat=35&wet=2`);
  assert.deepEqual(selection, { station: manifest.stations[0].id, year: 2024, month: 2, units: "imperial", heat: 35, wet: 2, date: "2024-02-01", view: "heat" });
  const link = new URL(ui.climateLink("https://example.test/labs/heat-and-rain?unrelated=value#old", selection));
  assert.deepEqual(ui.climateSelection(manifest, link.search), selection);
  assert.equal(link.hash, "");
  assert.equal(link.searchParams.has("unrelated"), false);
  assert.deepEqual(ui.climateSelection(manifest, "?station=unknown&year=2026&month=13&units=kelvin&heat=Infinity&wet=0"), baseline);
});

test("shared links replay the inspected observation and chart while normalizing calendar changes", () => {
  const selection = ui.climateSelection(manifest, "?year=2024&month=2&date=2024-02-29&view=rain&cornFrom=2024-04-01&cornTo=2024-10-31");
  const replay = patch => {
    const link = new URL(ui.climateLink("https://example.test/labs/heat-and-rain", { ...selection, ...patch }));
    return ui.climateSelection(manifest, link.search);
  };
  assert.deepEqual(replay({}), selection);
  for (const patch of [{ station: manifest.stations[0].id }, { units: "imperial" }, { heat: 35, wet: 2 }, { view: "frost" }, { month: 0 }]) {
    const next = replay(patch);
    assert.equal(next.date, "2024-02-29", "a valid inspected day survives unrelated control changes");
    assert.equal(next.cornFrom, "2024-04-01", "the GDD window is independent of the displayed month");
  }
  assert.equal(replay({ month: 3 }).date, "2024-03-01");
  const nextYear = replay({ year: 2025 });
  assert.equal(nextYear.date, "2025-02-01");
  assert.equal(nextYear.view, "rain");
  assert.equal(nextYear.cornFrom, undefined);
  assert.equal(nextYear.cornTo, undefined);
  for (const date of ["2024-02-30", "2023-02-28", "2024-03-01", "", "2024-2-29"]) {
    assert.equal(ui.climateSelection(manifest, `?year=2024&month=2&date=${date}&view=unsupported`).date, "2024-02-01");
  }
  assert.equal(ui.climateSelection(manifest, "?year=2024&month=2&date=2024-02-29&view=unsupported").view, "heat");
  const { analysis } = snapshots.find(({ descriptor }) => /WICHITA/.test(descriptor.name));
  const selectedIndex = analysis.days.findIndex(day => day.date === "2025-07-17");
  const html = render(ui.ClimateDayInspector, { days: analysis.days, selectedIndex, units: "metric", onSelectDate() {} });
  assert.ok(html.includes('value="2025-07-17"'), "the replay date identifies a real source observation");
});

test("rendered metrics keep separate support denominators and precise Fahrenheit heat threshold", () => {
  for (const { analysis } of snapshots) {
    const html = render(ui.ClimateMetrics, { analysis, units: "imperial" });
    assert.ok(html.includes("High of 89.96 °F or more"));
    assert.ok(html.includes(`${analysis.valid.tmax}/${analysis.expected} days with a high`));
    assert.ok(html.includes(`${analysis.valid.tmin}/${analysis.expected} days with a low`));
    assert.ok(html.includes(`${analysis.valid.prcp}/${analysis.expected} days with a measured amount`));
    assert.ok(html.includes(`${analysis.traceDays} days with too little to measure`));
    assert.match(html, /Freezing days/);
    assert.doesNotMatch(html, /frost night|total rainfall/i);
  }
});

test("share links preserve the grower’s valid corn window and reject mismatched or incomplete dates", () => {
  const defaultSelection = ui.climateSelection(manifest, "?year=2024");
  const selection = ui.climateSelection(manifest, "?year=2024&month=3&cornFrom=2024-02-29&cornTo=2024-10-31");
  assert.equal(selection.cornFrom, "2024-02-29");
  assert.equal(selection.cornTo, "2024-10-31");
  const link = new URL(ui.climateLink("https://example.test/labs/heat-and-rain", selection));
  assert.deepEqual(ui.climateSelection(manifest, link.search), selection);
  for (const range of ["cornFrom=2024-02-30&cornTo=2024-04-01", "cornFrom=2025-04-01&cornTo=2025-10-31", "cornFrom=2024-04-01"]) {
    assert.deepEqual(ui.climateSelection(manifest, `?year=2024&${range}`), defaultSelection);
  }
  const changedYear = new URL(ui.climateLink(link.href, { ...selection, year: 2025 }));
  assert.equal(changedYear.searchParams.has("cornFrom"), false);
  assert.equal(changedYear.searchParams.has("cornTo"), false);
});

test("corn heat renders dated, source-linked subtotals when a NOAA day is withheld", () => {
  const snapshot = structuredClone(snapshots.find(({ descriptor }) => /WICHITA/.test(descriptor.name)).snapshot);
  snapshot.records.find(row => row.date === "2025-04-29").tmax = null;
  const analysis = analyseCornHeat(snapshot, { year: 2025, from: "2025-04-29", to: "2025-05-04" });
  const html = render(ui.CornHeatPanel, { analysis, units: "imperial" });
  assert.match(html, /Heat for corn/);
  assert.match(html, /name="cornFrom"[^>]*value="2025-04-29"/);
  assert.match(html, /name="cornTo"[^>]*value="2025-05-04"/);
  assert.match(html, /°F·days · observed subtotal/);
  assert.ok(html.includes(`${analysis.paired} of 6 days had both temperatures`));
  assert.match(html, /https:\/\/mesonet\.k-state\.edu\/agriculture\/degreedays\//);
  assert.match(html, /<th scope="row">April<\/th>.*?subtotal/);
  assert.match(html, /Download corn GDD CSV/);
  const noData = analyseCornHeat(snapshot, { year: 2025, from: "2025-04-29", to: "2025-04-29" });
  const unavailable = render(ui.CornHeatPanel, { analysis: noData, units: "metric" });
  assert.match(unavailable, /No heat total for these dates/);
  assert.doesNotMatch(unavailable, /class="cornBar"/);
});

test("day inspector renders actual zero, trace and quantified precipitation using the model element contract", () => {
  for (const { analysis } of snapshots) {
    const indices = [
      analysis.days.findIndex((day) => day.prcp.state === "trace"),
      analysis.days.findIndex((day) => day.prcp.value === 0),
      analysis.days.findIndex((day) => day.prcp.value > 0),
    ];
    for (const units of ["metric", "imperial"]) for (const selectedIndex of indices) {
      assert.ok(selectedIndex >= 0, "captured station has the observation state under review");
      const day = analysis.days[selectedIndex];
      const html = render(ui.ClimateDayInspector, { days: analysis.days, selectedIndex, units, onSelectDate() {} });
      for (const element of ["tmax", "tmin", "prcp"]) assert.ok(html.includes(readingLabel(day[element], element, units)));
      assert.ok(html.includes(`value="${day.date}"`));
      assert.match(html, /aria-label="Previous observation day"/);
      assert.doesNotMatch(html, /Raw .* · M /, "file codes stay in Sources and method");
    }
  }
});

test("both native date events select validated calendar dates through the same handler", () => {
  const { analysis } = snapshots.find(({ descriptor }) => /WICHITA/.test(descriptor.name));
  const selected = [];
  const element = ui.ClimateDayInspector({ days: analysis.days, selectedIndex: 0, units: "metric", onSelectDate: (date) => selected.push(date) });
  function findInput(node) {
    if (!node || typeof node !== "object") return null;
    if (node.type === "input") return node;
    const children = Array.isArray(node.props?.children) ? node.props.children : [node.props?.children];
    return children.map(findInput).find(Boolean);
  }
  const input = findInput(element);
  assert.equal(input.props.onInput, input.props.onChange, "input and change preserve identical validation");
  input.props.onInput({ currentTarget: { value: "2025-01-06" } });
  input.props.onChange({ currentTarget: { value: "2025-01-07" } });
  for (const value of ["", "2024-12-31", "2025-02-30", "2026-01-01"]) input.props.onInput({ currentTarget: { value } });
  assert.deepEqual(selected, ["2025-01-06", "2025-01-07"]);
});

test("precipitation chart distinguishes recorded zero from trace and the freezing chart labels the correct inequality", () => {
  const { analysis } = snapshots.find(({ descriptor }) => /WICHITA/.test(descriptor.name));
  const html = render(ui.ClimatePlot, { analysis, units: "metric", view: "rain", selectedIndex: 0 });
  assert.equal((html.match(/class="traceMark"/g) ?? []).length, analysis.traceDays);
  assert.equal((html.match(/class="zeroMark"/g) ?? []).length, analysis.days.filter((day) => day.prcp.value === 0).length);
  assert.equal((html.match(/class="rainBar"/g) ?? []).length, analysis.days.filter((day) => day.prcp.value > 0).length);
  const frost = render(ui.ClimatePlot, { analysis, units: "imperial", view: "frost", selectedIndex: 0 });
  assert.ok(frost.includes("Freezing ≤ 32 °F"));
  assert.ok(frost.includes("Missing readings leave line gaps"));
  assert.doesNotMatch(frost, /class="gapKey"/);
  assert.doesNotMatch(frost, /Freezing ≥/);
});

test("the Topeka blizzard-day PRCP is displayed as precipitation rather than rain or snowfall depth", () => {
  const { analysis } = snapshots.find(({ descriptor }) => /TOPEKA/.test(descriptor.name));
  const selectedIndex = analysis.days.findIndex(day => day.date === "2025-01-05");
  assert.equal(analysis.days[selectedIndex].prcp.value, 20.6);
  const day = render(ui.ClimateDayInspector, { days: analysis.days, selectedIndex, units: "metric", onSelectDate() {} });
  assert.match(day, /Rain or snow/);
  assert.match(day, /20\.6 mm/);
  assert.doesNotMatch(day, /Daily rain|snowfall depth/);
});

test("initial page is a truthful loading state and keeps analytical exports disabled", () => {
  const html = render(ui.default, { manifest });
  assert.match(html, /Loading WICHITA/);
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Download daily CSV/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Download the details \(JSON\)/);
  assert.doesNotMatch(html, /class="metrics"/);
  assert.doesNotMatch(html, /class="events"/);
});

test("event links preserve validated independent optional controls without changing default selection", () => {
  const baseline = ui.climateSelection(manifest);
  assert.equal(Object.hasOwn(baseline, "event"), false);
  assert.equal(Object.hasOwn(baseline, "eventDays"), false);
  for (const query of ["event=frost", "eventDays=4", "event=wet&eventDays=366", "event=heat&eventDays=1"]) {
    const selection = ui.climateSelection(manifest, `?${query}`);
    const link = new URL(ui.climateLink("https://example.test/labs/heat-and-rain?old=1#old", selection));
    assert.deepEqual(ui.climateSelection(manifest, link.search), selection);
    assert.equal(link.searchParams.has("old"), false);
    assert.equal(link.hash, "");
  }
  assert.deepEqual(ui.climateSelection(manifest, "?event=wet&eventDays=1.5"), { ...baseline, event: "wet" });
  assert.deepEqual(ui.climateSelection(manifest, "?event=rain&eventDays=7"), { ...baseline, eventDays: 7 });
  for (const query of ["event=rain", "event=HEAT", "eventDays=0", "eventDays=367", "eventDays=1.5", "eventDays=Infinity", "eventDays=1e2", "eventDays=", "eventDays=%20"]) {
    assert.deepEqual(ui.climateSelection(manifest, `?${query}`), baseline);
  }
  const invalidLink = new URL(ui.climateLink("https://example.test/labs/heat-and-rain", { ...baseline, event: "__proto__", eventDays: "2" }));
  assert.equal(invalidLink.searchParams.has("event"), false);
  assert.equal(invalidLink.searchParams.has("eventDays"), false);
});

test("event filters retain hosted inspected-date, plot and GDD state in shared links", () => {
  const selection = ui.climateSelection(manifest, "?year=2024&month=2&date=2024-02-29&view=frost&cornFrom=2024-04-01&cornTo=2024-10-31&event=wet&eventDays=4");
  const replay = patch => ui.climateSelection(manifest, new URL(ui.climateLink("https://example.test/labs/heat-and-rain", { ...selection, ...patch })).search);
  assert.deepEqual(replay({}), selection);
  for (const patch of [{ event: "heat" }, { eventDays: 7 }]) {
    const next = replay(patch);
    assert.equal(next.date, "2024-02-29");
    assert.equal(next.view, "frost");
    assert.equal(next.cornFrom, "2024-04-01");
    assert.equal(next.cornTo, "2024-10-31");
  }
  const inspected = replay({ date: "2024-02-17", view: "rain" });
  assert.equal(inspected.date, "2024-02-17");
  assert.equal(inspected.view, "rain");
  assert.equal(inspected.event, "wet");
  assert.equal(inspected.eventDays, 4);
  const changedYear = replay({ year: 2025 });
  assert.equal(changedYear.date, "2025-02-01");
  assert.equal(changedYear.view, "frost");
  assert.equal(changedYear.event, "wet");
  assert.equal(changedYear.eventDays, 4);
});

function eventFixture({ kind = "heat", minimumDays = 2, unavailable = false, zero = false } = {}) {
  const snapshot = structuredClone(snapshots[0].snapshot);
  for (const row of snapshot.records) if (row.date.startsWith("2025-01")) {
    row.tmax = unavailable ? null : [200, "", "", "W"];
    row.tmin = unavailable ? null : [100, "", "", "W"];
    row.prcp = unavailable ? null : [0, "", "", "W"];
  }
  if (!unavailable && !zero) for (let index = 0; index < 3; index++) {
    const row = snapshot.records.find(row => row.date === `2025-01-0${index + 1}`);
    row.tmax = [350 + index * 10, "", "", "W"];
    row.tmin = [-20 - index * 10, "", "", "W"];
    row.prcp = [254, "", "", "W"];
  }
  if (!unavailable && !zero) {
    const next = snapshot.records.find(row => row.date === "2025-01-04");
    next.tmax = null; next.tmin = null; next.prcp = null;
  }
  return analyseClimateEvents(analyseClimate(snapshot, { year: 2025, month: 1 }), { kind, minimumDays });
}

test("event panel shows dated confirmed runs, coverage, partial boundaries and inspection/export controls", () => {
  const analysis = eventFixture();
  const html = render(ui.ClimateEventPanel, { analysis, units: "imperial" });
  assert.match(html, /Find a run of weather/);
  assert.match(html, /High of 89\.96 °F or more/);
  assert.match(html, /Days with a reading<\/dt><dd>30<span> \/ 31/);
  assert.match(html, /Days without one<\/dt><dd>1/);
  assert.match(html, /Days that fit<\/dt><dd>3/);
  assert.match(html, /Runs found<\/dt><dd>1/);
  assert.match(html, /dateTime="2025-01-01"/i);
  assert.match(html, /dateTime="2025-01-03"/i);
  assert.match(html, /3 <span>days/);
  assert.match(html, /98\.6 °F/);
  assert.match(html, /Before: your dates end here, so it may be longer · After: a day with no reading, so it may be longer/);
  assert.match(html, /the end of your period ends the run/);
  assert.match(html, /A missing day .* though the weather may have gone on/);
  assert.match(html, /Only a day with a checked high can be part of a run/);
  assert.doesNotMatch(html, /too little to measure/);
  assert.match(html, /aria-label="See the first day, 2025-01-01, high"/);
  assert.match(html, /Download events CSV/);
  assert.match(html, /Download the runs \(JSON\)/);
  assert.match(html, /not official heat waves/);
});

test("event panel distinguishes zero matching events from unavailable observations and keeps support independent of duration", () => {
  const noData = render(ui.ClimateEventPanel, { analysis: eventFixture({ unavailable: true }), units: "metric" });
  assert.match(noData, /No readings for these dates/);
  assert.match(noData, /A missing reading is not counted as zero/);
  assert.match(noData, /Days without one<\/dt><dd>31/);
  const zero = render(ui.ClimateEventPanel, { analysis: eventFixture({ zero: true }), units: "metric" });
  assert.match(zero, /No runs reach 2 days/);
  assert.match(zero, /0 days fit/);
  assert.match(zero, /Days with a reading<\/dt><dd>31<span> \/ 31/);
  assert.doesNotMatch(zero, /No readings for these dates/);
  const short = render(ui.ClimateEventPanel, { analysis: eventFixture({ minimumDays: 4 }), units: "metric" });
  assert.match(short, /No runs reach 4 days/);
  assert.match(short, /3 days fit/);
  assert.match(short, /Days with a reading<\/dt><dd>30<span> \/ 31/);
  assert.match(short, /<option value="4" selected="">4 days/);
});

test("event panel converts coldest minimum and quantified precipitation without changing their meaning", () => {
  const frost = render(ui.ClimateEventPanel, { analysis: eventFixture({ kind: "frost" }), units: "imperial" });
  assert.match(frost, /Low of 32 °F or less/);
  assert.match(frost, /Coldest/);
  assert.match(frost, /24\.8 °F/);
  assert.match(frost, /does not say whether frost formed/);
  assert.match(frost, /Only a day with a checked low can be part of a run/);
  assert.doesNotMatch(frost, /too little to measure/);
  const wet = render(ui.ClimateEventPanel, { analysis: eventFixture({ kind: "wet" }), units: "imperial" });
  assert.match(wet, /Rain of 0\.03937 in or more/);
  assert.match(wet, /class="eventExtreme">3 in/);
  assert.match(wet, /Only a day with a checked rain total can be part of a run. Days with too little to measure are left out/);
  assert.doesNotMatch(wet, /checked (?:high|low)/);
  assert.doesNotMatch(wet, /total rainfall|snowfall depth/i);
  const metric = render(ui.ClimateEventPanel, { analysis: eventFixture({ kind: "wet" }), units: "metric" });
  assert.match(metric, /class="eventExtreme">76\.2 mm/);
});

test("small positive wet events remain visibly positive in inches and unchanged in millimeters", () => {
  for (const [rawTenths, inches] of [[1, "0.003937"], [2, "0.007874"]]) {
    const snapshot = structuredClone(snapshots[0].snapshot);
    for (const row of snapshot.records) if (row.date.startsWith("2025-01")) row.prcp = [0, "", "", "W"];
    snapshot.records.find(row => row.date === "2025-01-01").prcp = [rawTenths, "", "", "W"];
    const analysis = analyseClimateEvents(analyseClimate(snapshot, { year: 2025, month: 1, wetMm: 0.1 }), { kind: "wet", minimumDays: 1 });
    assert.equal(analysis.events.length, 1);
    assert.equal(analysis.events[0].totalMm, rawTenths / 10);
    const imperial = render(ui.ClimateEventPanel, { analysis, units: "imperial" });
    assert.ok(imperial.includes(`class="eventExtreme">${inches} in`));
    assert.doesNotMatch(imperial, /class="eventExtreme">0 in/);
    const metric = render(ui.ClimateEventPanel, { analysis, units: "metric" });
    assert.ok(metric.includes(`class="eventExtreme">${rawTenths / 10} mm`));
  }
});

function findElements(node, predicate, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { for (const child of node) findElements(child, predicate, result); return result; }
  if (predicate(node)) result.push(node);
  findElements(node.props?.children, predicate, result);
  return result;
}

test("event controls validate inputs and pass exact event dates, download kinds and bounded page actions", () => {
  const analysis = eventFixture();
  const calls = [];
  const tree = ui.ClimateEventPanel({ analysis, units: "metric", onApply: patch => calls.push(patch), onInspect: (...args) => calls.push(args), onDownload: kind => calls.push(kind) });
  const selects = findElements(tree, node => node.type === "select");
  selects[0].props.onChange({ target: { value: "wet" } });
  selects[0].props.onChange({ target: { value: "rain" } });
  selects[1].props.onChange({ target: { value: "7" } });
  for (const value of ["", "0", "367", "2.5", "Infinity"]) selects[1].props.onChange({ target: { value } });
  const buttons = findElements(tree, node => node.type === "button");
  for (const button of buttons) button.props.onClick();
  assert.deepEqual(calls, [{ event: "wet" }, { eventDays: 7 }, ["2025-01-01", "heat"], "events-csv", "events-json"]);
  const many = { ...analysis, events: Array.from({ length: 14 }, (_, index) => ({ ...analysis.events[0], from: `2025-01-${String(index + 1).padStart(2, "0")}`, to: `2025-01-${String(index + 1).padStart(2, "0")}` })) };
  const pages = [];
  const secondPage = ui.ClimateEventPanel({ analysis: many, units: "metric", page: 1, onPage: page => pages.push(page) });
  const pageButtons = findElements(secondPage, node => node.type === "button" && typeof node.props.children === "string" && /runs/.test(node.props.children));
  pageButtons.forEach(button => button.props.onClick());
  assert.deepEqual(pages, [0, 2]);
  const html = render(ui.ClimateEventPanel, { analysis: many, units: "metric", page: 1 });
  assert.match(html, /7–12 of 14 runs/);
  assert.equal((html.match(/See the first day ↗/g) ?? []).length, 6);
  const end = render(ui.ClimateEventPanel, { analysis: many, units: "metric", page: 99 });
  assert.match(end, /13–14 of 14 runs/);
  assert.match(end, /disabled=""[^>]*>Next runs/);
});
