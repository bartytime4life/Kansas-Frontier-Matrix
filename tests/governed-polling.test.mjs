import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { componentHarness, findNode, settle } from "./component-harness.mjs";

// The reviewed water and weather controls sit in the layer catalog. Before this
// gate they polled their release routes from every map visit, hidden or not, and
// on a host with no release store each check was a 503. Store failures now back
// off (capped) rather than stop, because the server also reports transient
// database or bucket errors as RELEASE_STORE_UNAVAILABLE.
const pure = async file => import(await (await import("../scripts/lib/typescript-model.mjs")).modelUrl(`app/${file}`));
const waterAvailability = await pure("governed-water-availability.ts");
const weatherAvailability = await pure("governed-weather-availability.ts");
const waterLayers = JSON.parse(await readFile("tests/fixtures/governed-water/layers.json", "utf8"));
waterLayers.data.approval_expires_at = "2099-01-01T00:00:00Z";
const UNCONFIGURED = { ok: false, body: { envelope: { reason_code: "RELEASE_STORE_UNAVAILABLE" } } };

const controls = [
  { name: "water", file: "app/governed-water-control.tsx", component: "GovernedWaterControl", period: 60000, cap: 30 * 60000, route: "/api/governed/v1/layers",
    imports: { "./governed-water-availability": waterAvailability } },
  { name: "weather", file: "app/governed-weather-control.tsx", component: "GovernedWeatherControl", period: 600000, cap: 60 * 60000, route: "/api/governed/weather/v1/layers",
    imports: { "./governed-water-availability": waterAvailability, "./governed-weather-availability": weatherAvailability } },
];

async function mount(control, { shown, hidden = false }) {
  const requests = [], timers = [], intervals = [], listeners = [];
  let now = Date.parse("2026-12-06T12:00:00Z");
  class FakeDate extends Date { static now() { return now; } }
  const document = {
    visibilityState: hidden ? "hidden" : "visible",
    addEventListener: (type, fn) => { if (type === "visibilitychange") listeners.push(fn); },
    removeEventListener: (type, fn) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); },
  };
  const h = await componentHarness(control.file, {
    "./bounded-json": { readBoundedJson: async response => response.body, readSuccessfulJson: async response => response.body },
    "./governed-water": { approvalRemainingMs: (expiry, at) => Date.parse(expiry) - at },
    ...control.imports,
  }, {
    Date: FakeDate, document,
    fetch: url => new Promise(resolve => requests.push({ url, resolve })),
    setTimeout: (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length; },
    clearTimeout: id => { if (timers[id - 1]) timers[id - 1].live = false; },
    setInterval: (fn, ms) => { intervals.push({ fn, ms, live: true }); return intervals.length; },
    clearInterval: id => { if (intervals[id - 1]) intervals[id - 1].live = false; },
  });
  const props = { mapRef: { current: null }, styleReady: false, shown };
  const render = () => { const tree = h.render(h.exports[control.component], props); h.commit(); return tree; };
  const fireDue = () => { for (const timer of timers) if (timer.live && timer.ms === 0) { timer.live = false; timer.fn(); } };
  const tick = () => { for (const interval of intervals) if (interval.live) interval.fn(); };
  const reads = () => requests.filter(request => String(request.url).startsWith(control.route));
  return { h, props, render, fireDue, tick, reads, document, listeners,
    advance: ms => { now += ms; }, setShown: value => { props.shown = value; } };
}

for (const control of controls) {
  test(`reviewed ${control.name} makes no request while its catalog row is off screen and its layer is off`, async () => {
    const m = await mount(control, { shown: false });
    m.render(); m.fireDue(); m.advance(control.period * 3); m.tick();
    assert.equal(m.reads().length, 0, "a closed layer panel never polls");
    m.setShown(true); m.render(); m.fireDue();
    assert.equal(m.reads().length, 1, "opening the row checks the release once");
    m.h.dispose();
  });

  test(`reviewed ${control.name} backs off store failures without giving up, and Check connection still asks`, async () => {
    const m = await mount(control, { shown: true });
    m.render(); m.fireDue();
    assert.equal(m.reads().length, 1);
    // A store failure can be a host with no store or a transient database or bucket error.
    m.reads()[0].resolve(UNCONFIGURED); await settle(); m.render();
    m.advance(control.period); m.tick(); m.listeners.forEach(fn => fn());
    assert.equal(m.reads().length, 1, "first failure waits twice the period");
    m.advance(control.period); m.tick();
    assert.equal(m.reads().length, 2, "retries after the doubled wait");
    m.reads()[1].resolve(UNCONFIGURED); await settle(); m.render();
    for (let i = 0; i < 3; i++) { m.advance(control.period); m.tick(); }
    assert.equal(m.reads().length, 2, "second failure waits four times the period");
    m.advance(control.period); m.tick();
    assert.equal(m.reads().length, 3);
    for (let failures = 3; failures < 12; failures++) { m.reads().at(-1).resolve(UNCONFIGURED); await settle(); m.render(); m.advance(control.cap); m.tick(); }
    const capped = m.reads().length;
    m.reads().at(-1).resolve(UNCONFIGURED); await settle(); let tree = m.render();
    m.advance(control.cap); m.tick();
    assert.equal(m.reads().length, capped + 1, "the wait never grows past its cap, so a recovered store is found");
    findNode(tree, node => node.type === "button" && node.props.children === "Check connection").props.onClick();
    assert.equal(m.reads().length, capped + 2, "the visitor can always ask now");
    m.reads().at(-1).resolve({ ok: true, body: { envelope: { reason_code: "NO_APPROVED_SNAPSHOT" } } }); await settle(); m.render();
    m.advance(control.period); m.tick();
    assert.equal(m.reads().length, capped + 3, "any non-store answer restores the normal period");
    m.h.dispose();
  });

  test(`reviewed ${control.name} waits for a visible tab before checking`, async () => {
    const m = await mount(control, { shown: true, hidden: true });
    m.render(); m.fireDue(); m.advance(control.period); m.tick();
    assert.equal(m.reads().length, 0, "a background tab does not poll");
    m.document.visibilityState = "visible"; m.listeners.forEach(fn => fn());
    assert.equal(m.reads().length, 1, "returning to the tab checks once");
    m.h.dispose();
  });
}

test("a received reviewed water release keeps its one-minute recheck while shown", async () => {
  const m = await mount(controls[0], { shown: true });
  m.render(); m.fireDue();
  m.reads()[0].resolve({ ok: true, body: waterLayers }); await settle(); m.render();
  m.advance(30000); m.tick();
  assert.equal(m.reads().length, 1, "no recheck before the period");
  m.advance(30000); m.tick();
  assert.equal(m.reads().length, 2, "rechecks once the period has passed");
  m.h.dispose();
});
