import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { componentHarness } from "./component-harness.mjs";

const compile = (source, require, globals = {}) => {
  const exports = {};
  new Function("exports", "require", ...Object.keys(globals), ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(exports, require, ...Object.values(globals));
  return exports;
};
const model = compile(await readFile("app/my-places.ts", "utf8"), () => ({}));
const many = Array.from({ length: 12 }, (_, i) => `20${String(i * 2 + 1).padStart(3, "0")}`);

test("a damaged list loses only its damaged parts", () => {
  for (const raw of [null, "", "nope", "[]", "null", "7", '{"counties":"20001"}']) assert.deepEqual(model.parsePlaces(raw), { counties: [], rivers: [] });
  assert.deepEqual(model.parsePlaces('{"counties":["20173","20173","29001",5,"<b>"],"rivers":["07144300","x"]}'), { counties: ["20173"], rivers: ["07144300"] });
  assert.equal(model.parsePlaces(JSON.stringify({ counties: [...many, "20173"] })).counties.length, 12);
});

test("keeping, removing, undoing and moving", () => {
  let places = model.keepPlace(model.keepPlace(model.NO_PLACES, "counties", "20173"), "counties", "20051");
  assert.equal(model.keepPlace(places, "counties", "20173"), places, "keeping twice changes nothing");
  assert.equal(model.keepPlace(places, "counties", "99999"), null);
  const without = model.dropPlace(places, "counties", "20173");
  assert.deepEqual(without.counties, ["20051"]);
  assert.deepEqual(model.keepPlace(without, "counties", "20173", 0), places, "undo restores the order");
  assert.deepEqual(model.movePlace(places, "counties", "20051", -1).counties, ["20051", "20173"]);
  assert.equal(model.movePlace(places, "counties", "20173", -1), places);
  places = { counties: many, rivers: [] };
  assert.equal(model.keepPlace(places, "counties", "20173"), null, "a full list refuses, and drops nothing");
  assert.deepEqual(model.keepPlace(places, "rivers", "07144300").rivers, ["07144300"], "each list has its own room");
});

test("map views are read by name only, from the key the Explorer uses", async () => {
  assert.deepEqual(model.mapViewNames('[{"name":" Flint Hills "},{"name":""},{},null]'), ["Flint Hills"]);
  assert.deepEqual(model.mapViewNames("{"), []);
  assert.match(await readFile("app/page.tsx", "utf8"), new RegExp(`WORKSPACE_STORAGE_KEY = "${model.MAP_VIEWS_KEY}"`));
  assert.doesNotMatch(await readFile("app/my-places/use-places.ts", "utf8"), /setItem\(MAP_VIEWS_KEY/);
});

const storeSource = await readFile("app/my-places/use-places.ts", "utf8");
const openStore = localStorage => compile(storeSource, id => id === "react" ? { useMemo: make => make(), useSyncExternalStore: (_, read) => read() } : model, { window: { localStorage, addEventListener() {}, removeEventListener() {} } });
const keep = id => places => model.keepPlace(places, "counties", id);

test("two tabs add to the same list, and other storage is untouched", () => {
  const kept = new Map([[model.MAP_VIEWS_KEY, "views"]]), storage = { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) };
  const one = openStore(storage), two = openStore(storage);
  assert.ok(one.changePlaces(keep("20173"))); assert.ok(two.changePlaces(keep("20051")));
  assert.deepEqual(one.usePlaces().counties, ["20173", "20051"]);
  assert.equal(one.usePlacesUnsaved(), false);
  assert.equal(kept.get(model.MAP_VIEWS_KEY), "views");
});

test("the list still works, and says it is not saved, when storage is blocked or full", () => {
  const deny = () => { throw new Error("blocked"); };
  for (const getItem of [deny, () => '{"counties":["20001"]}']) {
    const store = openStore({ getItem, setItem: deny });
    assert.ok(store.changePlaces(keep("20173")));
    assert.ok(store.usePlaces().counties.includes("20173"));
    assert.equal(store.usePlacesUnsaved(), true);
  }
});

const text = node => node == null || typeof node === "boolean" ? "" : typeof node === "string" || typeof node === "number" ? String(node) : Array.isArray(node) ? node.map(text).join("") : text(node.props?.children);
const all = (node, match, found = []) => { if (Array.isArray(node)) node.forEach(child => all(child, match, found)); else if (node?.props) { if (match(node)) found.push(node); all(node.props.children, match, found); } return found; };

test("the Keep button toggles, and explains a full list", async () => {
  let places = { counties: many, rivers: [] };
  const h = await componentHarness("app/my-places/keep-button.tsx", { "next/link": { default: "a" }, "../my-places": model, "./my-places.module.css": { default: {} },
    "./use-places": { usePlaces: () => places, changePlaces: change => { const next = change(places); if (next) places = next; return Boolean(next); } } });
  const render = () => h.render(h.exports.KeepButton, { kind: "counties", id: "20173", name: "Sedgwick County" }), button = () => all(render(), n => n.type === "button")[0];
  button().props.onClick();
  assert.match(text(render()), /holds 12 counties/); assert.equal(button().props["aria-pressed"], false);
  places = { counties: many.slice(1), rivers: [] };
  button().props.onClick();
  assert.equal(button().props["aria-pressed"], true); assert.doesNotMatch(text(render()), /holds 12/);
  button().props.onClick();
  assert.ok(!places.counties.includes("20173"));
  places = undefined;
  assert.equal(button().props.disabled, true, "not pressable before the list is known");
});

test("the page is public and linked from the pages people keep places on", async () => {
  assert.match(await readFile("app/crawler-discovery.ts", "utf8"), /"\/my-places"/);
  assert.match(await readFile("app/counties/arrival.tsx", "utf8"), /<KeepButton kind="counties"/);
  assert.match(await readFile("app/today/today-board.tsx", "utf8"), /<KeepButton kind="rivers"/);
  for (const file of ["app/counties/page.tsx", "app/page.tsx"]) assert.match(await readFile(file, "utf8"), /href="\/my-places"/);
  assert.match(await readFile("app/my-places/page.tsx", "utf8"), /This page is not a warning service/);
});
