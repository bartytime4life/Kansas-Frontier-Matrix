import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import facts from "../app/county-facts.generated.json" with { type: "json" };
import history from "../app/county-history.generated.json" with { type: "json" };
import { componentHarness } from "./component-harness.mjs";

const compile = async (file, modules = {}) => { const exports = {}; new Function("exports", "require", ts.transpileModule(await readFile(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const game = await compile("app/kansas-guess.ts", { "./growing-degree-days": await compile("app/growing-degree-days.ts") });
const poster = await compile("app/county-poster.ts", { "./climate-scales": await compile("app/climate-scales.ts") });
/** Stands in for the button: the tests read what it was given. */
const SharePicture = () => null;
const counties = facts.counties.map(({ fips, name, slug, center }) => {
  const row = history.counties.find(county => county.fips === fips);
  return { fips, name, slug, center, path: "M0 0Z", label: [0, 0], shape: "M0 0Z", frame: "0 0 1 1", people: row.population, created: row.created, largest: "Largest City" };
});
const order = game.puzzleOrder(counties.map(county => county.fips));
const by = slug => counties.find(county => county.slug === slug);

test("210 days bring every county once with each clue, and published answers never move", () => {
  assert.equal(new Set(order).size, 105);
  assert.deepEqual(game.puzzleOrder(counties.map(county => county.fips).reverse()), order, "the order does not depend on the input order");
  const seen = new Set(Array.from({ length: 210 }, (_, i) => { const { fips, clue } = game.dailyPuzzle(order, i + 1); return `${fips} ${clue}`; }));
  assert.equal(seen.size, 210);
  assert.deepEqual(order.slice(0, 5), ["20101", "20107", "20159", "20003", "20063"], "changing the shuffle would change answers people already played");
});

test("the puzzle turns over at midnight in Kansas, in winter and summer", () => {
  assert.equal(game.kansasDay(Date.parse("2026-12-24T05:59:00Z")), "2026-12-23");
  assert.equal(game.kansasDay(Date.parse("2026-12-24T06:00:00Z")), "2026-12-24");
  assert.equal(game.kansasDay(Date.parse("2027-07-01T05:00:00Z")), "2027-07-01");
  assert.equal(game.puzzleNumber("2026-12-22"), 1);
  assert.equal(game.puzzleNumber("2027-12-22"), 366);
});

test("a hint points from the guess to the answer", () => {
  assert.deepEqual(game.hint(by("johnson"), by("cheyenne")).direction, "west");
  assert.deepEqual(game.hint(by("cheyenne"), by("cherokee")).direction, "southeast");
  assert.deepEqual(game.hint(by("sumner"), by("sedgwick")).direction, "north");
  const miles = game.hint(by("sumner"), by("sedgwick")).miles;
  assert.ok(miles > 25 && miles < 40, `${miles} miles`);
});

test("the shape clue is framed on today's outline, not on the county's earlier, larger area", () => {
  assert.equal(game.shapeFrame("M100 200L300 200L300 240L100 240Z"), "92 112 216 216");
  for (const county of history.counties) {
    const path = county.versions.at(-1).path, [x, y, size] = game.shapeFrame(path).split(" ").map(Number), points = path.match(/-?[\d.]+/g).map(Number);
    const xs = points.filter((_, i) => i % 2 === 0), ys = points.filter((_, i) => i % 2);
    assert.ok(Math.min(...xs) > x && Math.max(...xs) < x + size && Math.min(...ys) > y && Math.max(...ys) < y + size, county.fips);
    assert.ok(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / size > 0.9, `${county.fips} fills its frame`);
  }
});

test("stats count finished puzzles, and an open puzzle does not break a streak", () => {
  const answer = number => game.dailyPuzzle(order, number).fips, wrong = number => order.filter(fips => fips !== answer(number)).slice(0, 6);
  const log = { 1: wrong(1), 2: [answer(2)], 3: [wrong(3)[0], answer(3)] };
  assert.deepEqual(game.guessStats(log, order, 4), { played: 3, won: 2, streak: 2 });
  assert.deepEqual(game.guessStats({ ...log, 4: wrong(4).slice(0, 2) }, order, 4), { played: 3, won: 2, streak: 2 });
  assert.deepEqual(game.guessStats({ ...log, 4: wrong(4) }, order, 4), { played: 4, won: 2, streak: 0 });
  assert.equal(game.guessStats(log, order, 5).streak, 0, "a skipped day ends it");
});

test("damaged storage is ignored and the shared text gives nothing away", () => {
  for (const raw of [null, "", "nope", "[]", "null", '{"1":"20001","x":["20001"],"2":["<b>"],"3":[1]}']) assert.deepEqual(game.parseLog(raw), {});
  assert.deepEqual(game.parseLog('{"3":["20001"]}'), { 3: ["20001"] });
  const text = game.shareText(7, [by("johnson"), by("allen")], by("allen"), "https://example.test/kansas-guess");
  assert.equal(text, "Kansas Guess No. 7: 2/6\n⬇️🌻\nhttps://example.test/kansas-guess");
  assert.match(game.shareText(7, [by("johnson")], by("allen"), ""), /X\/6/);
});

const text = node => node == null || typeof node === "boolean" ? "" : typeof node === "string" || typeof node === "number" ? String(node) : Array.isArray(node) ? node.map(text).join("") : text(node.props?.children);
const all = (node, match, found = []) => { if (Array.isArray(node)) node.forEach(child => all(child, match, found)); else if (node?.props) { if (match(node)) found.push(node); all(node.props.children, match, found); } return found; };
async function open(storage) {
  const window = { localStorage: storage, addEventListener() {}, removeEventListener() {} };
  const h = await componentHarness("app/kansas-guess/guess-game.tsx", { "next/link": { default: "a" }, "../kansas-guess": game, "../county-poster": poster, "../share-picture/share-picture": { SharePicture }, "../explore/explore.module.css": { default: {} }, "./guess.module.css": { default: {} } }, { window, document: { addEventListener() {}, removeEventListener() {}, visibilityState: "visible" }, setInterval, clearInterval, navigator: {} });
  const render = () => h.render(h.exports.GuessGame, { counties, today: 1, map: { width: 1000, height: 522 }, url: "u" });
  return { render, guess(fips) { all(render(), n => n.type === "select")[0].props.onChange({ target: { value: fips } }); all(render(), n => n.type === "form")[0].props.onSubmit({ preventDefault() {} }); return render(); } };
}

test("a game saves each guess, adds clues as misses mount, and ends with the county", async () => {
  const kept = new Map(), page = await open({ getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) });
  const answer = counties.find(county => county.fips === order[0]), wrong = counties.filter(county => county !== answer);
  const clues = tree => all(tree, n => typeof n.type === "function").length;
  assert.equal(clues(page.render()), 1);
  assert.ok(!text(page.render()).includes(`It was ${answer.name}`));
  page.guess(wrong[0].fips);
  assert.equal(clues(page.render()), 1);
  assert.equal(clues(page.guess(wrong[1].fips)), 2, "the other clue after two misses");
  page.guess(wrong[1].fips);
  assert.equal(JSON.parse(kept.get(game.STORAGE_KEY))[1].length, 2, "the same county twice is not a guess");
  page.guess(wrong[2].fips);
  assert.ok(!text(page.render()).includes("Created in"));
  assert.match(text(page.guess(wrong[3].fips)), /Created in \d{4}\. Its largest city/);
  const end = page.guess(answer.fips);
  assert.match(text(end), new RegExp(`Yes, ${answer.name}`)); assert.match(text(end), /5 guesses/); assert.match(text(end), /1 day in a row/);
  assert.equal(all(end, n => n.type === "form").length, 0);
});

test("a finished puzzle can be sent as a picture that names neither the county nor a guess", async () => {
  const kept = new Map(), page = await open({ getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) });
  const answer = counties.find(county => county.fips === order[0]), wrong = counties.find(county => county !== answer), button = tree => all(tree, n => n.type === SharePicture);
  assert.equal(button(page.guess(wrong.fips)).length, 0, "nothing to send while the puzzle is open");
  const [{ props }] = button(page.guess(answer.fips)), sent = JSON.stringify([props.title, props.alt, props.file, props.words, props.url]);
  for (const county of [answer, wrong]) for (const text of [sent, props.pictures.tall.svg, props.pictures.wide.svg]) assert.ok(!text.includes(county.name) && !text.includes(county.slug), "no county is named");
  assert.match(props.words, /Solved in 2 of 6 guesses/);
  assert.ok(props.pictures.wide.svg.includes(`rotate(${game.bearing(wrong, answer)})`));
});

test("the game still plays when the browser blocks storage", async () => {
  const deny = () => { throw new Error("blocked"); }, page = await open({ getItem: deny, setItem: deny });
  for (const fips of order.slice(1, 7)) page.guess(fips);
  assert.match(text(page.render()), /It was .* County/);
});

test("the game still plays when storage is full but holds an earlier log", async () => {
  const page = await open({ getItem: () => '{"9":["20001"]}', setItem() { throw new Error("quota"); } });
  for (const fips of order.slice(1, 7)) page.guess(fips);
  assert.match(text(page.render()), /It was .* County/);
});

test("the page is in the sitemap, linked from the county list and the menu, and never served from an old day", async () => {
  assert.match(await readFile("app/crawler-discovery.ts", "utf8"), /"\/kansas-guess"/);
  assert.match(await readFile("app/counties/page.tsx", "utf8"), /href="\/kansas-guess"/);
  assert.match(await readFile("app/site-pages.ts", "utf8"), /page\("\/kansas-guess"/);
  assert.match(await readFile("app/kansas-guess/page.tsx", "utf8"), /dynamic = "force-dynamic"/);
});
