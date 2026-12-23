import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { componentHarness, findNode, settle } from "./component-harness.mjs";

const source = await readFile(new URL("../app/soil-moisture.ts", import.meta.url), "utf8");
const javascript = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const soil = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);

async function setup() {
  const requests = [], original = [], replacement = [];
  const days = ["2026-09-27", "2026-09-26", "2026-09-25"];
  const media = { matches: false, addEventListener() {}, removeEventListener() {} };
  const harness = await componentHarness("app/soil-moisture-control.tsx", { "./soil-moisture": soil }, {
    window: { matchMedia: () => media, setTimeout, clearTimeout },
    fetch: async url => {
      requests.push(url);
      return { ok: true, json: async () => ({ state: "available", availableDays: days, latestCommonDay: days[0] }) };
    },
  });
  const props = { mapRef: { current: null }, styleReady: false,
    state: { visible: true, day: "2026-09-26", opacity: 0.7, view: "surface" },
    onChange: value => original.push(value) };
  const render = () => {
    const tree = harness.render(harness.exports.SoilMoistureControl, props);
    harness.commit();
    return tree;
  };
  render(); await settle(); render();
  assert.equal(requests.length, 1);
  original.length = 0;
  return { harness, props, render, requests, original, replacement };
}

for (const replace of [false, true]) {
  test(`soil frame selection uses the ${replace ? "replacement" : "original"} parent handler`, async () => {
    const s = await setup();
    try {
      if (replace) s.props.onChange = value => s.replacement.push(value);
      const tree = s.render();
      assert.equal(s.requests.length, 1, "a new handler does not repeat the availability request");
      const slider = findNode(tree, node => node.props?.["aria-label"] === "Soil moisture exact daily frame");
      assert.equal(slider.props.disabled, false);
      slider.props.onChange({ target: { value: "0" } });
      const current = replace ? s.replacement : s.original;
      assert.equal(current.length, 1);
      assert.equal(current[0].day, "2026-09-25");
      assert.equal((replace ? s.original : s.replacement).length, 0);
    } finally { s.harness.dispose(); }
  });

  test(`soil availability retry uses the ${replace ? "replacement" : "original"} parent handler`, async () => {
    const s = await setup();
    try {
      if (replace) s.props.onChange = value => s.replacement.push(value);
      const tree = s.render();
      assert.equal(s.requests.length, 1);
      const retry = findNode(tree, node => node.type === "button" && node.props?.children === "Retry NASA check");
      assert.equal(retry.props.disabled, false);
      retry.props.onClick(); await settle();
      assert.equal(s.requests.at(-1), "/api/soil-moisture/availability?retry=1");
      const current = replace ? s.replacement : s.original;
      assert.equal(current.length, 1);
      assert.equal(current[0].day, "2026-09-26");
      assert.equal((replace ? s.original : s.replacement).length, 0);
    } finally { s.harness.dispose(); }
  });
}
