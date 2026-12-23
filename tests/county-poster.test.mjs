import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import climateTable from "../app/kansas-county-climate.generated.json" with { type: "json" };
import facts from "../app/county-facts.generated.json" with { type: "json" };
import history from "../app/county-history.generated.json" with { type: "json" };
import map from "../app/kansas-county-map.generated.json" with { type: "json" };

const load = async (path, modules = {}) => {
  const exports = {}, source = ts.transpileModule(await readFile(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("exports", "require", source)(exports, name => modules[name] ?? assert.fail(name));
  return exports;
};
const scales = await load("app/climate-scales.ts"), poster = await load("app/county-poster.ts", { "./climate-scales": scales });
const MADE = "December 23, 2026", mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;

const counties = facts.counties.map(({ fips, name, slug }) => {
  const past = history.counties.find(county => county.fips === fips), { temp } = climateTable.counties[fips], base = mean(temp.slice(6, 106)), recent = mean(temp.slice(-30));
  return { slug, fips, name, created: past.created, areaSqMi: past.versions.at(-1).areaSqMi, largest: null, people: past.population, peopleSource: history.source.population.publisher,
    climate: { first: 1895, last: 2025, departures: temp.map(value => Math.round((value - base) * 10) / 10), baseline: "1901–2000", recent: "1996–2025", recentTemp: recent, warming: recent - base, edition: "edition", publisher: "NOAA" },
    shape: past.versions.at(-1).path, boundarySource: "Atlas", license: "CC BY-NC-SA 2.5", map };
});

test("every county, picture and size draws a sheet with its source and date, inside the page", () => {
  assert.equal(counties.length, 105);
  for (const county of counties) for (const { id: design } of poster.DESIGNS) for (const size of poster.SIZES) {
    const svg = poster.posterSvg(county, design, size.id, MADE), label = `${county.slug} ${design} ${size.id}`;
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/, label);
    // Lines wrap, so join them before reading the source line.
    const words = [...svg.matchAll(/<text [^>]*>([^<]*)</g)].map(match => match[1]).join(" ");
    assert.match(words, /Made December 23, 2026/, label);
    assert.match(words, design === "climate" ? /NOAA nClimDiv/ : design === "people" ? /University of Kansas/ : /CC BY-NC-SA 2\.5/, label);
    for (const [, x, y, fontSize, anchor, line] of svg.matchAll(/<text x="([^"]+)" y="([^"]+)" font-family="[^"]+" font-size="([^"]+)"[^>]*text-anchor="([^"]+)"[^>]*>([^<]*)</g)) {
      const wide = line.length * fontSize * 0.5, left = anchor === "start" ? +x : anchor === "end" ? x - wide : x - wide / 2;
      assert.ok(left >= 0 && left + wide <= size.width && y - fontSize >= 0 && +y < size.height, `${label}: ${line}`);
    }
    for (const [, height] of svg.matchAll(/height="(-?[\d.]+)"/g)) assert.ok(height > 0, label);
  }
});

test("the stripes are one per year in the county pages' own classes", () => {
  const county = counties.find(item => item.slug === "riley"), svg = poster.posterSvg(county, "climate", "poster", MADE);
  const fills = [...svg.matchAll(/<rect x="[^"]+" y="[^"]+" width="[^"]+" height="[^"]+" fill="([^"]+)"\/>/g)].map(match => match[1]);
  assert.deepEqual(fills.slice(0, 131), county.climate.departures.map(value => poster.PAPER_TEMP_RAMP[scales.divergingClass(scales.TEMP_EDGES, value)]));
  assert.equal(fills.length, 131 + 7, "stripes, then the color key");
  assert.equal(poster.PAPER_TEMP_RAMP.length, scales.TEMP_RAMP.length);
});

test("the population line shows the counts and breaks where there is none", () => {
  const county = counties.find(item => item.slug === "riley");
  const svg = poster.posterSvg(county, "people", "postcard", MADE);
  assert.equal(svg.match(/<circle/g).length, county.people.filter(entry => entry[1] !== null).length);
  const gap = poster.posterSvg({ ...county, people: county.people.map(([year, value]) => [year, year === 1940 ? null : value]) }, "people", "postcard", MADE);
  assert.equal(gap.match(/fill="none"/g).length, 2);
});

test("the peak and latest counts never print over each other", () => {
  let single = 0;
  for (const county of counties) for (const { id: size } of poster.SIZES) {
    const labels = [...poster.posterSvg(county, "people", size, MADE).matchAll(/<text x="([^"]+)" y="([^"]+)"[^>]*font-size="([^"]+)" font-weight="700"[^>]*text-anchor="([^"]+)"[^>]*>([\d,]+ in \d{4})</g)].map(([, x, y, fontSize, anchor, words]) => {
      const wide = words.length * fontSize * 0.6, left = anchor === "start" ? +x : anchor === "end" ? x - wide : x - wide / 2;
      return { left, right: left + wide, y: +y, size: +fontSize };
    });
    assert.ok(labels.length === 1 || labels.length === 2, county.slug);
    if (labels.length === 1) { single++; continue; }
    const [a, b] = labels;
    assert.ok(a.right < b.left || b.right < a.left || Math.abs(a.y - b.y) > a.size, `${county.slug} ${size}`);
  }
  assert.ok(single > 0 && single < counties.length, "some counties peak at the latest count, most do not");
});

test("the atlas drawing and its terms stay together", () => {
  for (const county of counties) {
    assert.ok(poster.posterSvg(county, "shape", "poster", MADE).includes(county.shape));
    for (const design of ["climate", "people"]) assert.ok(!poster.posterSvg(county, design, "poster", MADE).includes(county.shape), "a licensed outline needs its license line");
  }
});

test("addresses fall back to a real choice, and pictures stay under the phone limit", () => {
  assert.equal(poster.pickDesign("nope"), "climate"); assert.equal(poster.pickDesign(["people", "shape"]), "climate"); assert.equal(poster.pickSize(undefined), "poster");
  assert.equal(poster.posterHref("riley", "shape", "postcard"), "/county-poster?county=riley&design=shape&size=postcard");
  for (const size of poster.SIZES) assert.ok(size.pixels ** 2 * size.height / size.width < 16_777_216, size.id);
});

test("printing makes the sheet visible again after the site's report styles hide the page", async () => {
  const page = await readFile("app/county-poster/page.tsx", "utf8");
  assert.match(page, /\.kfm-print-sheet, \.kfm-print-sheet \* \{ visibility: visible !important; \}/);
});
