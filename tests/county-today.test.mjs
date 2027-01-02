import "./cloudflare-register.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import ts from "typescript";

// Compile the real modules to data URLs, as tests/live-context-kept-feeds.test.mjs does.
const dataModule = source => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const NEXT_SERVER = dataModule(`export class NextRequest extends Request { get nextUrl() { return new URL(this.url); } }
export const NextResponse = { json: (body, init = {}) => Response.json(body, init) };`);
const modules = new Map();
async function moduleUrl(file) {
  file = path.resolve(file);
  if (modules.has(file)) return modules.get(file);
  let js = ts.transpileModule(await readFile(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const match of [...js.matchAll(/from ["']([^"']+)["']/g)]) {
    const specifier = match[1];
    const resolved = specifier.startsWith(".") ? await moduleUrl(path.resolve(path.dirname(file), specifier) + ".ts")
      : specifier.startsWith("cloudflare:") ? specifier : specifier === "next/server" ? NEXT_SERVER : import.meta.resolve(specifier, pathToFileURL(file).href);
    js = js.replace(match[0], `from ${JSON.stringify(resolved)}`);
  }
  const url = dataModule(js);
  modules.set(file, url); return url;
}
const today = await import(await moduleUrl("app/county-today.ts"));
const alerts = await import(await moduleUrl("app/county-alerts.ts"));
const route = await import(await moduleUrl("app/api/live-context/route.ts"));
const { NextRequest } = await import(NEXT_SERVER);

async function feed(name, answer) {
  const original = globalThis.fetch;
  globalThis.fetch = async url => { const body = answer(String(url)); return body === null ? new Response("down", { status: 500 }) : Response.json(body); };
  try { return await (await route.GET(new NextRequest(`http://127.0.0.1/api/live-context?feed=${name}`))).json(); } finally { globalThis.fetch = original; }
}

const NOW = Date.parse("2026-12-23T01:00:00Z");
const alert = (event, same, extra = {}) => ({ type: "Feature", geometry: null, properties: { id: `id-${event}`, event, status: "Actual", severity: "Moderate", expires: "2026-12-23T06:00:00-06:00", geocode: { SAME: same }, affectedZones: ["https://api.weather.gov/zones/forecast/KSZ083"], ...extra } });

test("the river feed reads the text values USGS sends and keeps a missing one missing", async () => {
  const gauge = (id, value, qualifier = null) => ({ type: "Feature", geometry: { type: "Point", coordinates: [-97, 38] }, properties: { monitoring_location_id: `USGS-${id}`, time: "2026-12-22T23:45:00+00:00", value, unit_of_measure: "ft^3/s", parameter_code: "00060", qualifier } });
  const body = await feed("usgs-streamflow", () => ({ type: "FeatureCollection", features: [gauge("1", "67.1"), gauge("2", "0.00"), gauge("3", null, ["ICE"]), gauge("4", "")] }));
  assert.deepEqual(body.data.features.map(f => [f.properties.value, f.properties.displayValue, f.properties.qualifier]),
    [[67.1, "67.1 ft^3/s", null], [0, "0 ft^3/s", null], [null, "not reported", "ICE"], [null, "not reported", null]]);
  const readings = today.gaugeReadings([["3", "Ice"], ["2", "Dry"], ["1", "Wet"], ["9", "Silent"]], body.data);
  assert.deepEqual(readings.map(r => [r.name, r.value, r.note]), [["Wet", 67.1, null], ["Dry", 0, null], ["Ice", null, "no flow figure, ice at the gauge"], ["Silent", null, "no reading in the past 24 hours"]]);
  assert.equal(today.flowWords(0), "no flow");
  assert.equal(today.flowWords(4480.4), "4,480 cubic feet per second");
});

test("the alert feed lists an alert's counties even when no zone outline could be read", async () => {
  const body = await feed("nws-alerts", url => url.includes("/alerts/active") ? { type: "FeatureCollection", features: [alert("Winter Storm Warning", ["020173", "020155", "029095"])] } : null);
  assert.equal(body.data.features.length, 0);
  assert.deepEqual(body.countyAlerts.map(a => [a.event, a.counties]), [["Winter Storm Warning", ["20173", "20155"]]]);
});

test("alerts are matched by county code, most severe first, without tests or ended ones", () => {
  const list = alerts.parseCountyAlerts([
    alert("Wind Advisory", ["020173"]), alert("Tornado Warning", ["020173"], { severity: "Extreme" }), alert("Test", ["020173"], { status: "Test" }),
    alert("Old", ["020173"], { ends: "2026-12-22T12:00:00-06:00" }), alert("Statewide", ["020000"], { severity: "Minor" }), alert("Elsewhere", ["020155"]), alert("No codes", undefined), {}, null,
  ]);
  assert.deepEqual(alerts.alertsForCounty(list, "20173", NOW).map(a => a.event), ["Tornado Warning", "Wind Advisory", "Statewide"]);
  assert.deepEqual(list.find(a => a.event === "No codes").counties, []);
  // A flood warning's message can lapse and be reissued before the flood ends; the event's own end decides.
  assert.ok(alerts.alertInForce({ ends: "2026-12-24T00:00:00Z", expires: "2026-12-22T00:00:00Z" }, NOW));
  assert.ok(alerts.alertInForce({ ends: null, expires: null }, NOW));
});

test("weather comes from the nearest airport with a temperature, and codes become words", () => {
  const at = (station, lon, tempC) => ({ station, lon, lat: 38, tempC });
  assert.equal(today.nearestObservation([at("NEAR", -97.01, null), at("NEXT", -97.2, 3), at("FAR", -98, 9)], [-97, 38]).record.station, "NEXT");
  assert.equal(today.nearestObservation([at("AWAY", -101, 9)], [-97, 38]), null);
  for (const [codes, words] of [["-RA BR", "light rain, mist"], ["+TSRA", "thunderstorm with heavy rain"], ["VCTS", "thunderstorm nearby"], ["-FZRA", "light freezing rain"], ["-SHRA", "light rain showers"], ["BLSN", "blowing snow"], ["-RASN", "light rain and snow"], ["ZZZ", "ZZZ"], ["", null], [null, null]])
    assert.equal(today.weatherWords(codes), words, String(codes));
});

const square = (west, south, east, north) => ({ type: "Polygon", coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] });
const outlines = { type: "FeatureCollection", features: [{ type: "Feature", properties: { geoid: "20001", name: "Test" }, geometry: square(-98, 38, -97, 39) }, { type: "Feature", properties: { geoid: "20003", name: "Other" }, geometry: square(-97, 38, -96, 39) }] };
const shape = (geometry, properties) => ({ type: "Feature", geometry, properties });

test("drought and smoke are measured on the chosen county only", () => {
  const drought = today.countyDrought({ data: { type: "FeatureCollection", features: [shape(square(-98.5, 37, -97.5, 40), { dm: 0 }), shape(square(-98.5, 37, -97.75, 40), { dm: 2 })] } }, outlines, "20001");
  assert.equal(drought.worst, 2);
  assert.equal(today.droughtSentence(drought), "Drought covers 25% of the county. The worst is severe drought (D2), on 25% of the county.".replaceAll("25%", `${Math.round(drought.shares[1])}%`));
  assert.ok(Math.abs(drought.shares[2] - 25) < 2 && Math.abs(drought.shares[0] - 50) < 2);
  const bands = today.droughtBands(drought);
  assert.deepEqual(bands.map(b => b.id), ["none", "D0", "D2"]);
  assert.ok(Math.abs(bands.reduce((sum, b) => sum + b.share, 0) - 100) < 0.2);
  const smoke = { type: "FeatureCollection", features: [shape(square(-98.5, 37, -97.5, 40), { density: "Light" }), shape(square(-98.5, 37, -97.9, 40), { density: "Heavy" })] };
  assert.equal(today.countySmoke(smoke, outlines, "20001").density, "Heavy");
  assert.equal(today.countySmoke(smoke, outlines, "20003"), null);
  assert.throws(() => today.countySmoke(smoke, outlines, "20999"), /outline/);
});

test("times use the county's own zone and the season turns over in April", () => {
  assert.equal(today.clockTime("2026-12-22T23:45:00Z", "20173", NOW), "5:45 PM CST");
  assert.equal(today.clockTime("2026-12-22T23:45:00Z", "20181", NOW), "4:45 PM MST");
  assert.match(today.clockTime("2026-12-23T15:00:00Z", "20173", NOW), /^Wed, Dec 23, 9:00 AM CST$/);
  assert.equal(today.seasonYear("2027-03-31"), 2026);
  assert.equal(today.seasonYear("2027-04-01"), 2027);
});

test("a warning's times fit a button, and say when it has not started", () => {
  const now = Date.parse("2027-01-02T04:00:00Z"), a = { onset: "2027-01-01T20:00:00-06:00", ends: "2027-01-02T09:00:00-06:00", expires: "2027-01-01T23:00:00-06:00" };
  assert.deepEqual(today.alertTimes(a, "20173", now, today.shortTime), { starts: null, until: "9:00 AM Sat" });
  assert.deepEqual(today.alertTimes({ ...a, ends: null }, "20173", now, today.shortTime), { starts: null, until: "11:00 PM" }, "the message's own end when the event has none");
  assert.equal(today.alertTimes({ ...a, onset: "2027-01-02T12:00:00-06:00" }, "20173", now, today.shortTime).starts, "12:00 PM Sat");
  assert.equal(today.shortTime("2027-01-02T09:00:00-06:00", "20181", now), "8:00 AM Sat", "Sherman County keeps Mountain time");
  assert.equal(today.shortTime("2027-01-09T09:00:00-06:00", "20173", now), "Jan 9", "a weekday a week away could be today's");
  assert.deepEqual(today.alertTimes({ onset: null, ends: null, expires: null }, "20173", now), { starts: null, until: null });
});

test("today is the first part of every county page, asks for nothing until opened, and says it is not a warning service", async () => {
  const board = await readFile("app/today/today-board.tsx", "utf8"), page = await readFile("app/counties/county-page.tsx", "utf8");
  assert.match(board, /This is not a warning service/);
  assert.match(board, /useFeed\(now \? "\/api\/live-context\?feed=nws-alerts" : null/);
  assert.ok(page.indexOf("<CountyToday") > 0 && page.indexOf("<CountyToday") < page.indexOf("<CountyTopic id="));
  assert.match(await readFile("app/counties/county-now.tsx", "utf8"), /href="#county-today"/);
});
