import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import countyMap from "../app/kansas-county-map.generated.json" with { type: "json" };
import * as model from "../app/labs/post-offices/post-offices-model.ts";
import { parseCsv } from "../scripts/prepare-county-history.mjs";
import { kansasDrawing } from "../scripts/prepare-historic-places.mjs";
import { buildPostOffices, CORRECTED, IMPOSSIBLE, INPUT, OUTSIDE, packed, postOfficesCsv, UNKNOWN } from "../scripts/prepare-post-offices.mjs";

const text = path => readFile(path, "utf8"), list = parseCsv(await text(INPUT)), project = await kansasDrawing(), { counties } = countyMap;

test("the page's figures and the download are what the script builds from the list", async () => {
  const table = buildPostOffices(list, counties, project);
  assert.deepEqual(packed(table, counties), JSON.parse(await text("app/labs/post-offices/post-offices.json")));
  assert.equal(postOfficesCsv(table, counties), await text(`public${model.DOWNLOAD}`));
});

test("the number open each year matches a plain count of the source rows", () => {
  const skip = new Set(Object.keys(IMPOSSIBLE)), rows = list.filter(row => row.county_as_printed !== OUTSIDE && !skip.has(row.id) && /^\d{4}$/.test(row.opened));
  for (const year of [1854, 1870, 1890, 1900, 1910, 1950, 2000]) assert.equal(model.OPEN[year - model.FIRST], rows.filter(row => Number(row.opened) <= year && (!row.closed || Number(row.closed) > year)).length, String(year));
  assert.deepEqual([model.PEAK, model.MOST, model.OFFICES.length, model.OUTSIDE, model.UNDATED], [1890, 1846, 4239, 21, 11]);
  assert.equal(model.OPEN.filter(count => count === model.MOST).length, 1);
});

test("a county is corrected or left unknown, never guessed", () => {
  const printed = new Set(list.map(row => row.county_as_printed)), names = new Set(counties.map(county => county.name.replace(/ County$/, "")));
  for (const [misprint, name] of Object.entries(CORRECTED)) { assert.ok(printed.has(misprint), misprint); assert.ok(names.has(name), name); }
  assert.equal(model.OFFICES.filter(office => office.county < 0).length, list.filter(row => UNKNOWN.includes(row.county_as_printed)).length);
  assert.throws(() => buildPostOffices([{ ...list[0], county_as_printed: "Nowhere" }], counties, project), /POST_OFFICE_COUNTY/);
  assert.throws(() => buildPostOffices([{ ...list[0], opened: "1950", closed: "1900" }], counties, project), /POST_OFFICE_YEARS/);
  assert.throws(() => buildPostOffices([list[0], list[0]], counties, project), /POST_OFFICE_DUPLICATE/);
});

test("an office is open from the year it opened until the year it closed", () => {
  const office = { name: "A", county: 0, opened: 1880, closed: 1890, at: [10, 20] };
  assert.deepEqual([1879, 1880, 1889, 1890].map(year => model.openIn(office, year)), [false, true, true, false]);
  assert.deepEqual([1889, 1890, 1894, 1895].map(year => model.justClosed(office, year)), [false, true, true, false]);
  assert.equal(model.openIn({ ...office, closed: 1880 }, 1880), false);
  assert.equal(model.openIn({ ...office, closed: null }, 2000), true);
  assert.equal(model.openIn({ ...office, opened: null, closed: null }, 1900), false);
  assert.equal(model.dotsPath([office, office, { ...office, at: null }]), "M10 20h0");
  assert.deepEqual(model.lasted([office, { ...office, closed: 1882 }, { ...office, closed: null }]), { closed: 2, middle: 10, short: 1 });
  assert.deepEqual([model.lifeText(office), model.lifeText({ ...office, closed: null }), model.lifeText({ ...office, opened: null })], ["1880 to 1890", "1880, no closing year listed", "Not clear"]);
});

test("every dot lands on the map, and the offices around Denver are gone", () => {
  for (const { at, name } of model.OFFICES) if (at) assert.ok(at[0] >= 0 && at[0] <= countyMap.width && at[1] >= 0 && at[1] <= countyMap.height, name);
  assert.ok(!model.OFFICES.some(office => office.name === "Denver City"));
});
