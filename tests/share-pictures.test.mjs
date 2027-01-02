import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import arrivals from "../app/county-arrival.generated.json" with { type: "json" };
import counties from "../app/county-facts.generated.json" with { type: "json" };
import map from "../app/kansas-county-map.generated.json" with { type: "json" };
import pairs from "../app/older-map-pairs.json" with { type: "json" };
import list from "../app/share-pictures.generated.json" with { type: "json" };

const load = async (path, modules = {}) => {
  const exports = {}, source = ts.transpileModule(await readFile(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("exports", "require", source)(exports, name => modules[name] ?? assert.fail(name));
  return exports;
};
const poster = await load("app/county-poster.ts", { "./climate-scales": await load("app/climate-scales.ts") });
const share = await load("app/share-pictures.ts", { "./county-poster": poster, "./county-arrival.generated.json": { default: arrivals }, "./county-pages": { COUNTY_PAGES: counties.counties }, "./public-site-origin": { PUBLIC_SITE_ORIGIN: "https://example.test" }, "./share-pictures.generated.json": { default: list } });
const PAGES = ["journey", "kansas-guess", "older-map", ...Object.keys(poster.PAGE_CARDS)], lines = svg => [...svg.matchAll(/<text x="([^"]+)" y="([^"]+)" font-family="[^"]+" font-size="([^"]+)"[^>]*text-anchor="([^"]+)"[^>]*>([^<]*)</g)].map(([, x, y, size, anchor, words]) => ({ x: +x, y: +y, size: +size, anchor, words }));
const words = svg => lines(svg).map(line => line.words).join(" ");
const cards = [
  ...counties.counties.map(({ fips, slug }) => [slug, poster.countyCard(arrivals.facts[fips], "data:,")]), ["journey", poster.journeyCard("data:,")], ["guess", poster.guessCard(map)], ["older", poster.olderMapCard("data:,a", "data:,b")], ...Object.entries(poster.PAGE_CARDS).map(([name, make]) => [name, make("data:,")]),
  ["solved", poster.guessResultCard(12, [45, 180, null], 6)], ["missed", poster.guessResultCard(4120, [0, 45, 90, 135, 180, 225], 6)], ["score", poster.olderMapScoreCard([true, false, true], 40)],
];

test("every county, the journey and both games have a tall and a wide picture, named by its own bytes", async () => {
  assert.deepEqual(Object.keys(list).sort(), [...counties.counties.map(county => county.slug), ...PAGES].sort());
  const named = Object.values(list).flatMap(Object.values);
  assert.deepEqual((await readdir("public/share")).sort(), named.sort(), "no picture is missing or left over");
  for (const [name, files] of Object.entries(list)) for (const { id, width, height } of poster.SHARE_SIZES) {
    const bytes = await readFile(`public/share/${files[id]}`);
    assert.equal(files[id], `${name}-${id}-${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}.jpg`);
    assert.ok(bytes.length > 20_000 && bytes.length < 450_000, `${files[id]} is ${bytes.length} bytes`);
    let at = 2; while (![0xc0, 0xc1, 0xc2].includes(bytes[at + 1])) at += 2 + bytes.readUInt16BE(at + 2);
    assert.deepEqual([bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)], [width, height], files[id]);
  }
});

test("the pictures were drawn from today's facts and words", async () => {
  for (const [name, files] of Object.entries(list)) for (const { id } of poster.SHARE_SIZES) {
    const bytes = await readFile(`public/share/${files[id]}`), county = counties.counties.find(item => item.slug === name);
    const card = county ? poster.countyCard(arrivals.facts[county.fips], "photo") : poster.PAGE_CARDS[name]?.("photo") ?? (name === "journey" ? poster.journeyCard("photo") : name === "kansas-guess" ? poster.guessCard(map) : poster.olderMapCard("a", "b"));
    // The script writes a check of the drawing into the file, so a changed fact can't leave an old picture behind.
    const check = createHash("sha256").update(poster.shareSvg(card, id)).digest("hex").slice(0, 16);
    assert.ok(bytes.includes(`drawing ${check}`), `${files[id]} is out of date: run node scripts/prepare-share-pictures.mjs <running site> ${name}`);
  }
});

test("a county's picture carries its name, its fact, its figure and its source", () => {
  for (const { fips, name, slug } of counties.counties) for (const { id } of poster.SHARE_SIZES) {
    const fact = arrivals.facts[fips], said = words(poster.shareSvg(poster.countyCard(fact, "data:,"), id)).replaceAll("&amp;", "&");
    for (const part of [name.replace(/ County$/, ""), "County, Kansas", fact.sentence, fact.show, fact.unit, `Source: ${fact.source.label}`, "Newberry Library atlas", "kansasfrontiermatrix.com"]) assert.ok(said.includes(part), `${slug} ${id}: ${part}`);
  }
});

test("no words run off a picture or into each other", () => {
  for (const [name, card] of cards) for (const { id, width, height } of poster.SHARE_SIZES) {
    const svg = poster.shareSvg(card, id), all = lines(svg).filter(line => !["?", "A", "B"].includes(line.words));
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/, name);
    const boxes = all.map(({ x, y, size, anchor, words }) => { const wide = words.length * size * 0.5; return { words, left: anchor === "end" ? x - wide : x, right: anchor === "end" ? x : x + wide, top: y - size * 0.72, bottom: y + size * 0.05 }; });
    for (const box of boxes) assert.ok(box.left >= 0 && box.right <= width && box.top >= 0 && box.bottom <= height, `${name} ${id}: ${box.words}`);
    boxes.forEach((a, i) => { for (const b of boxes.slice(i + 1)) assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `${name} ${id}: "${a.words}" meets "${b.words}"`); });
  }
});

test("a game's picture never gives the answer away", () => {
  const names = counties.counties.map(county => county.name.replace(/ County$/, "")), towns = pairs.map(pair => pair.place);
  for (const { id } of poster.SHARE_SIZES) {
    for (const card of [poster.guessCard(map), poster.guessResultCard(7, [45, 270, null], 6), poster.guessResultCard(7, [0, 45, 90, 135, 180, 225], 6)]) {
      const svg = poster.shareSvg(card, id), said = words(svg);
      for (const name of names) assert.doesNotMatch(said, new RegExp(`\\b${name}\\b`), name);
      assert.doesNotMatch(said, /miles|north|south|east|west/i);
    }
    // Every county is drawn alike on the daily picture, and a result shows no map at all.
    assert.equal(new Set([...poster.shareSvg(poster.guessCard(map), id).matchAll(/<path (d="[^"]+")?([^>]*)\/>/g)].map(match => match[2])).size, 1);
    assert.ok(!poster.shareSvg(poster.guessResultCard(7, [45, null], 6), id).includes(map.counties[0].path));
    for (const card of [poster.olderMapCard("a", "b"), poster.olderMapScoreCard([true, false], 40)]) {
      const said = words(poster.shareSvg(card, id));
      assert.doesNotMatch(said, /\b(18|19|20)\d\d\b/, "no year");
      for (const town of towns) assert.ok(!said.includes(town), town);
    }
  }
});

test("results are drawn as they were played", () => {
  const solved = poster.shareSvg(poster.guessResultCard(12, [45, 180, null], 6), "wide");
  assert.match(words(solved), /Solved in 3 of 6 guesses/); assert.match(solved, /rotate\(45\)/); assert.match(solved, /rotate\(180\)/); assert.equal(solved.match(/fill="none" stroke="#3a4c5e"/g).length, 3);
  assert.match(words(poster.shareSvg(poster.guessResultCard(12, [0, 0, 0, 0, 0, 0], 6), "tall")), /Not solved in 6 guesses/);
  const score = poster.shareSvg(poster.olderMapScoreCard([true, false, true], 40), "tall");
  assert.match(words(score), /I got 2 of 3 right/); assert.equal(score.match(/fill="none" stroke="#3a4c5e"/g).length, 37);
});

test("a link's tags name the county's own picture, and an unknown county gets none", () => {
  for (const { fips, slug, name } of counties.counties) {
    const tags = share.countyPreview(slug, "https://example.test/x"), image = `https://example.test/share/${list[slug].wide}`;
    assert.equal(tags.openGraph.images[0].url, image); assert.equal(tags.twitter.images[0].url, image); assert.equal(tags.openGraph.title, `${name}, Kansas`);
    assert.ok(tags.openGraph.images[0].alt.includes(arrivals.facts[fips].sentence));
  }
  for (const slug of [undefined, "nope", ["riley", "ford"], "toString"]) assert.equal(share.countyPreview(slug, "x"), null);
});

test("no page falls back to the old drawing, and a page without its own picture shows Kansas", async () => {
  const general = share.generalPreview({ title: "T", description: "D", url: "https://example.test/x" }), image = `https://example.test/share/${list.kansas.wide}`;
  assert.equal(general.openGraph.images[0].url, image); assert.equal(general.twitter.images[0].url, image); assert.equal(general.twitter.title, "T");
  const files = (await readdir("app", { recursive: true })).filter(name => /(?:page|layout)\.tsx$/.test(name));
  for (const name of files) assert.doesNotMatch(await readFile(`app/${name}`, "utf8"), /og-guided/, name);
});
