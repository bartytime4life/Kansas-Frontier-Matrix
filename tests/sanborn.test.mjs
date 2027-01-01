import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import sheet from "../app/sanborn-garden-city.json" with { type: "json" };
import { componentHarness } from "./component-harness.mjs";

const lib = {};
new Function("exports", ts.transpileModule(await readFile("app/sanborn.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(lib);

test("every traced building has a reading for both photos and sits inside the picture", async () => {
  const rows = (await readFile("data/lab-sources/sanborn-garden-city/readings.csv", "utf8")).trim().split("\n").slice(1).map(row => row.split(","));
  assert.deepEqual(sheet.buildings.map(item => [String(item.id), item.in1939, item.in2023]), rows);
  const known = new Set(lib.READINGS.map(item => item.reading));
  for (const item of sheet.buildings) {
    assert.ok(known.has(item.in1939) && known.has(item.in2023), String(item.id));
    for (const point of item.points.split(" ")) {
      const [x, y] = point.split(",").map(Number);
      assert.ok(x >= 0 && x <= sheet.width && y >= 0 && y <= sheet.height, String(item.id));
    }
  }
  for (const { year } of lib.LAYERS) await access(`public${lib.picture(year)}`);
});

test("nothing shown is near a cemetery or a boarding school", async () => {
  assert.ok(sheet.nearestM.cemetery >= 1000 && sheet.nearestM.boardingSchool >= 1000);
  assert.match(await readFile("scripts/sanborn/prepare.py", "utf8"), /BUFFER_M = 1000\n/);
});

test("the page never says a building burned", async () => {
  const text = await readFile("app/sanborn/page.tsx", "utf8") + lib.SPOTS.map(spot => spot.note).join(" ");
  assert.doesNotMatch(text, /burn(ed|t)/i);
});

test("each spot is magnified and stays inside the frame", () => {
  assert.deepEqual(lib.view(sheet, null), { zoom: 1, left: 0, top: 0 });
  for (const spot of lib.SPOTS) {
    assert.ok(spot.buildings.every(id => sheet.buildings.some(item => item.id === id)), spot.id);
    const { zoom, left, top } = lib.view(sheet, spot);
    assert.ok(zoom > 1 && zoom <= 4, spot.id);
    for (const side of [left, top]) assert.ok(side <= 0 && side >= 100 - 100 * zoom, spot.id);
  }
});

const all = (node, match, found = []) => { if (Array.isArray(node)) node.forEach(child => all(child, match, found)); else if (node?.props) { if (match(node)) found.push(node); all(node.props.children, match, found); } return found; };

test("choosing the year already on the other side swaps the two", async () => {
  const h = await componentHarness("app/sanborn/sanborn-compare.tsx", { "../sanborn": lib, "./sanborn.module.css": { default: {} }, "../labs/then-now/then-now.module.css": { default: {} }, "../labs/lab-frame.jsx": Object.fromEntries(["LabOpening", "LabPicture", "LabSay", "LabControls", "LabMore"].map(name => [name, name])) });
  const render = () => h.render(h.exports.SanbornCompare, { sheet, total: 93, gone: 36 });
  const shown = () => all(render(), node => node.type === "img").map(node => node.props.src).reverse();
  // The year lists are under "Change what you see". The first list picks a spot.
  const years = () => all(all(render(), node => node.type === "LabMore"), node => node.type === "select");
  assert.deepEqual(shown(), [lib.picture(1920), lib.picture(2023)]);
  years()[0].props.onChange({ target: { value: "2023" } });
  assert.deepEqual(shown(), [lib.picture(2023), lib.picture(1920)]);
  years()[1].props.onChange({ target: { value: "1939" } });
  assert.deepEqual(shown(), [lib.picture(2023), lib.picture(1939)]);
});
