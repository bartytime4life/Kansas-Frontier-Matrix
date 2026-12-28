import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { build, CROWDED, csv, factList, LAST_PLACE, placeOf, readFigures, riverName, shareOut } from "../scripts/prepare-county-facts.mjs";

const shipped = JSON.parse(await readFile("app/county-arrival.generated.json", "utf8")), facts = Object.entries(shipped.facts);
const rows = async path => csv(await readFile(path, "utf8"));

test("the shipped facts are what the script makes from today's released files", async () => {
  assert.deepEqual(shipped, JSON.parse(JSON.stringify(await build())));
  assert.equal(await readFile("docs/county-facts.md", "utf8"), factList(shipped));
});

test("every county has one short fact of its own, with its source", async () => {
  assert.equal(facts.length, 105);
  assert.equal(new Set(facts.map(([, fact]) => fact.sentence)).size, 105);
  for (const [fips, fact] of facts) {
    assert.ok(fact.sentence.split(" ").length < 15, `${fips} is too long: ${fact.sentence}`);
    assert.doesNotMatch(fact.sentence + fact.unit, /death|killed|damage|tornado|earthquake|poverty|uninsured|fell|lost|treaty|reservation/i);
    assert.ok(fact.show && fact.unit && fact.source.label);
    await readFile(fact.source.file);
  }
});

test("a place in the ranking is counted again from the shipped columns, and a missing figure is never zero", () => {
  for (const [fips, fact] of facts) {
    if (!fact.figure) continue;
    const { values, of, gone = [] } = shipped.figures[fact.figure], own = values[shipped.counties.indexOf(fips)], counted = values.filter(value => value !== null);
    assert.equal(counted.length, of);
    assert.ok(Math.abs(own - fact.value) < 0.001);
    if (fact.kind === "rank") assert.equal(1 + [...counted, ...gone].filter(value => fact.end === "high" ? value > own : value < own).length, fact.rank, fact.name);
  }
  assert.ok(Object.values(shipped.figures).some(figure => figure.values.includes(null)));
});

test("figures match rows read straight from the released files", async () => {
  const people = await rows("public/data/kansas-county-population-estimates/v1/county_population_years.csv"), newest = people.map(row => row.year).sort().at(-1);
  for (const row of people.filter(row => row.year === newest)) assert.equal(shipped.figures.people.values[shipped.counties.indexOf(row.county_fips)], Number(row.population));
  const cattle = await rows("public/data/kansas-county-cattle/v1/county_cattle_years.csv");
  assert.equal(shipped.facts["20081"].value, Number(cattle.find(row => row.county_fips === "20081" && row.year === String(shipped.facts["20081"].year)).all_cattle_head));
  const gauges = await rows("public/data/kansas-river-flow/v1/gauges.csv"), flow = await rows("public/data/kansas-river-flow/v1/gauge_annual_flow.csv"), versions = await rows("public/data/county-history/v2/county_versions.csv"), census = await rows("public/data/county-history/v2/county_population.csv");
  for (const [fips, fact] of facts) {
    if (fact.kind === "river") {
      const gauge = gauges.find(row => row.site_no === fact.site);
      const years = flow.filter(row => row.site_no === fact.site).map(row => Number(row.mean_cfs)), least = Math.min(...years);
      assert.equal(gauge.county_fips, fips); assert.equal(years.length, Number(gauge.complete_years)); assert.ok(years.length >= 60); assert.equal(riverName(gauge.name), fact.river);
      assert.equal(fact.value, least === 0 ? years.filter(value => value === 0).length : Math.round(Math.max(...years) / least), fact.name);
    }
    if (fact.kind === "first") {
      const counts = census.filter(row => row.fips === fips && Number(row.population) > 0).sort((a, b) => a.year - b.year);
      assert.equal(Number(counts[0].year), fact.year); assert.equal(Number(counts[0].population), fact.value);
    }
    if (fact.kind === "borders" && /never moved/.test(fact.sentence)) assert.equal(versions.filter(row => row.fips === fips).length, 1, fact.name);
  }
});

test("no kind of fact is told by more than one county in nine, and no county is left with a far-down place", () => {
  const kinds = {}; for (const [, fact] of facts) (kinds[fact.group ?? fact.kind] ??= []).push(fact.name);
  for (const [kind, names] of Object.entries(kinds)) assert.ok(names.length <= 11, `${kind}: ${names.join(", ")}`);
  assert.ok(Object.keys(kinds).length >= 14);
  for (const [, fact] of facts) if (fact.kind === "rank") assert.ok(fact.rank <= LAST_PLACE);
});

test("sharing out moves only the counties of a crowded kind, and never one that is first at something everyday", () => {
  const says = (kind, id, weak) => ({ kind, weak, order: 0, says: `${kind} ${id}` }), choices = {};
  for (let i = 0; i < CROWDED + 4; i++) choices[`c${String(i).padStart(2, "0")}`] = [says("same", i, i === 0 ? 0 : 3), says("other", i, 4)];
  const picked = Object.values(shareOut(choices)), many = kind => picked.filter(choice => choice.kind === kind).length;
  assert.equal(many("same"), CROWDED); assert.equal(many("other"), 4); assert.equal(picked[0].kind, "same");
});

test("a shared figure earns no place, and river names are spelled out", async () => {
  const { figures } = await readFigures(), size = figures.find(figure => figure.id === "size");
  assert.equal(placeOf({ ...size, values: { a: 5, b: 5, c: 1 } }, "a", "high"), null);
  assert.equal(placeOf({ ...size, values: { a: 5, b: 4, c: 1 } }, "b", "high"), 2);
  assert.equal(riverName("SF SOLOMON R AT OSBORNE, KS"), "South Fork Solomon River");
  assert.equal(riverName("MARAIS DES CYGNES R NR KS-MO ST LINE, KS"), "Marais des Cygnes River");
});
