import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import facts from "../app/county-facts.generated.json" with { type: "json" };
import pairs from "../app/older-map-pairs.json" with { type: "json" };
import { componentHarness } from "./component-harness.mjs";

const compile = async (file, modules = {}) => { const exports = {}; new Function("exports", "require", ts.transpileModule(await readFile(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const game = await compile("app/older-map.ts");
const poster = await compile("app/county-poster.ts", { "./climate-scales": await compile("app/climate-scales.ts") });
/** Stands in for the button: the tests read what it was given. */
const SharePicture = () => null;

test("every pair is in order, in Kansas, and has both pictures and no spare ones", async () => {
  assert.equal(new Set(pairs.map(pair => pair.id)).size, pairs.length);
  const files = new Set(await readdir("public/older-map"));
  for (const pair of pairs) {
    assert.ok(pair.newer.year - pair.older.year >= 10, `${pair.id} is at least ten years apart`);
    assert.ok(facts.counties.some(county => county.slug === pair.county), `${pair.id} county`);
    assert.ok(pair.center[0] > -102.1 && pair.center[0] < -94.5 && pair.center[1] > 36.9 && pair.center[1] < 40.1, `${pair.id} center`);
    for (const sheet of [pair.older, pair.newer]) {
      const file = game.picture(pair, sheet).replace("/older-map/", "");
      assert.ok(files.delete(file), file);
      assert.ok((await stat(`public/older-map/${file}`)).size > 5_000, file);
      assert.ok(!file.includes(String(sheet.year)) || String(sheet.scan).includes(String(sheet.year)), "the file name does not give the year");
    }
  }
  assert.deepEqual([...files], []);
});

test("notes do not name a side, and the older map is on each side often", () => {
  for (const pair of pairs) assert.doesNotMatch(pair.note, /map [AB]\b|\b1[89]\d\d\b/, pair.id);
  const left = pairs.filter(pair => game.olderSide(pair) === "A").length;
  assert.ok(left >= pairs.length / 3 && left <= pairs.length * 2 / 3, `${left} on the left`);
  for (const pair of pairs) assert.equal(game.sides(pair)[game.olderSide(pair)], pair.older);
});

test("a full map link names the USGS scan", () => {
  assert.equal(game.scanHref({ sheet: "Lawrence West", year: 1950, scale: 24000, scan: 801848 }), "https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/PDF/KS/24000/KS_Lawrence%20West_801848_1950_24000_geo.pdf");
});

test("a damaged or old log is dropped, not trusted", () => {
  assert.deepEqual(game.parseLog("not json", pairs), {});
  assert.deepEqual(game.parseLog("[true]", pairs), {});
  assert.deepEqual(game.parseLog(JSON.stringify({ [pairs[0].id]: true, [pairs[1].id]: "yes", gone: true }), pairs), { [pairs[0].id]: true });
  assert.equal(game.nextPair({ [pairs[0].id]: false }, pairs), pairs[1]);
  assert.equal(game.nextPair(Object.fromEntries(pairs.map(pair => [pair.id, true])), pairs), null);
});

const all = (node, match, found = []) => { if (Array.isArray(node)) node.forEach(child => all(child, match, found)); else if (node?.props) { if (match(node)) found.push(node); all(node.props.children, match, found); } return found; };
const text = node => Array.isArray(node) ? node.map(text).join("") : node?.props ? text(node.props.children) : typeof node === "string" || typeof node === "number" ? String(node) : "";
async function open(localStorage) {
  const window = { localStorage, addEventListener() {}, removeEventListener() {} };
  const h = await componentHarness("app/older-map/older-map-game.tsx", { "next/link": { default: "a" }, "../older-map": game, "../county-poster": poster, "../share-picture/share-picture": { SharePicture }, "./older-map.module.css": { default: {} } }, { window });
  const render = () => h.render(h.exports.OlderMapGame, { pairs: pairs.slice(0, 2), countyNames: {}, url: "u" });
  return { render, press(label) { all(render(), n => n.type === "button" && text(n) === label)[0].props.onClick(); return render(); } };
}

test("years stay hidden until a pick, and the game runs to a score and starts over", async () => {
  const kept = new Map(), page = await open({ getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) });
  const [first, second] = pairs, start = page.render();
  for (const sheet of [first.older, first.newer]) {
    assert.ok(!text(start).includes(String(sheet.year)));
    assert.ok(all(start, n => n.type === "img").every(img => !img.props.alt.includes(String(sheet.year))));
  }
  const right = page.press(`Map ${game.olderSide(first)} is older`);
  assert.match(text(right), new RegExp(`Yes, map ${game.olderSide(first)} is older by ${first.newer.year - first.older.year} years`));
  assert.ok(text(right).includes(first.note)); assert.equal(all(right, n => n.type === "button").length, 1, "no second try");
  assert.ok(text(page.press("Next pair")).includes(second.place));
  assert.match(text(page.press(`Map ${game.olderSide(second) === "A" ? "B" : "A"} is older`)), /No, map/);
  assert.match(text(page.press("See my score")), /You got 1 of 2/);
  assert.ok(text(page.press("Play again")).includes(first.place));
  assert.deepEqual(JSON.parse(kept.get(game.STORAGE_KEY)), {});
});

test("the score can be sent as a picture without a place, a year or a side", async () => {
  const page = await open({ getItem: () => null, setItem() {} }), button = tree => all(tree, n => n.type === SharePicture);
  assert.equal(button(page.render()).length, 0, "nothing to send before an answer");
  const [{ props }] = button(page.press("Map A is older")), sent = JSON.stringify([props.title, props.alt, props.file, props.words, props.pictures.tall.svg]).replaceAll("http://www.w3.org/2000/svg", "");
  for (const hidden of [pairs[0].place, String(pairs[0].older.year), String(pairs[0].newer.year), "Map A", "Map B"]) assert.ok(!sent.includes(hidden), hidden);
});

test("the game still plays when the browser blocks storage", async () => {
  const deny = () => { throw new Error("blocked"); }, page = await open({ getItem: deny, setItem: deny });
  page.press("Map A is older");
  assert.ok(text(page.press("Next pair")).includes(pairs[1].place));
});

test("the page is in the sitemap and linked from the county list and the other game", async () => {
  assert.match(await readFile("app/crawler-discovery.ts", "utf8"), /"\/older-map"/);
  for (const file of ["app/counties/page.tsx", "app/kansas-guess/page.tsx"]) assert.match(await readFile(file, "utf8"), /href="\/older-map"/);
});
