import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import { RECORD_SUPPORTING_TOOLS } from "../app/labs/record-catalog.mjs";
import * as fires from "../app/labs/flint-hills-fires/fires-model.ts";
import { parseCsv } from "../scripts/prepare-county-history.mjs";

const { FIRES } = fires, text = path => readFile(path, "utf8"), csv = async name => parseCsv(await text(`public${fires.FOLDER}/${name}`));

test("the page's figures are the ones in the downloads", async () => {
  const rows = await csv("county_years.csv"), years = await csv("kansas_years.csv");
  assert.equal(rows.length, FIRES.years.length * fires.BURNED_COUNTIES.length);
  for (const row of rows) assert.equal(fires.acresIn(Number(row.year), row.county_fips), Number(row.acres_burned));
  assert.deepEqual(years.map(row => [Number(row.year), Number(row.acres_burned), row.mapped === "whole region"]), FIRES.years.map(row => [row.year, row.acres, row.whole]));
});

test("county acres add up to Kansas, and the how-often counts add up to the yearly maps", () => {
  FIRES.years.forEach((row, i) => {
    const sum = Object.values(FIRES.byCounty).reduce((total, acres) => total + acres[i], 0);
    assert.ok(Math.abs(sum - row.acres) <= fires.BURNED_COUNTIES.length, `${row.year}: ${sum} and ${row.acres}`);
  });
  const byTimes = FIRES.timesBurned.reduce((sum, acres, times) => sum + acres * times, 0), byYear = FIRES.years.filter(row => row.whole).reduce((sum, row) => sum + row.acres, 0);
  assert.ok(Math.abs(byTimes - byYear) < 200, `${byTimes} and ${byYear}`);
  for (const county of fires.BURNED_COUNTIES) assert.ok(county.half <= county.ever && county.ever <= county.acres && fires.averagePercent(county) <= 100, county.name);
});

test("years before the whole region was mapped stay apart, and missing years stay missing", () => {
  assert.equal(fires.WHOLE_FROM, 2009);
  assert.equal(FIRES.springs, FIRES.years.filter(row => row.whole).length);
  assert.equal(fires.LAST - fires.WHOLE_FROM + 1, FIRES.springs, "no gap after 2009");
  assert.deepEqual(fires.SPAN.filter(year => fires.acresIn(year, null) === null), [1990, 1992, 1997, 1999, 2005, 2006, 2008]);
  assert.deepEqual(FIRES.years.filter(row => row.acres === 0).map(row => row.year), [2001, 2002, 2004]);
  assert.equal(fires.yearImage(1990), null);
});

test("what the page says holds in the data", async () => {
  assert.equal((fires.burnedAtLeast(1) / 1e6).toFixed(1), "4.8");
  assert.equal(fires.RANKED[0].county.name, "Chase");
  const records = (await csv("source_records.csv")).map(row => ({ year: Number(row.date.slice(0, 4)), listed: Number(row.acres_listed), drawn: Number(row.acres_drawn) }));
  const total = year => records.filter(row => row.year === year).reduce((sum, row) => sum + row.drawn, 0);
  assert.equal(Math.round(total(2003) / 1000), 144);
  assert.deepEqual([2009, 2010].map(year => (total(year) / 1e6).toFixed(1)), ["2.5", "1.2"]);
  const apart = records.filter(row => row.year >= 2009 && Math.abs(row.drawn / row.listed - 1) > 0.02);
  assert.deepEqual([apart.length, apart.filter(row => row.drawn > row.listed).length], [15, 12]);
  assert.match(await text("app/labs/flint-hills-fires/page.tsx"), /For 15 satellite images/);
});

test("the map can move to any county that burned", () => {
  for (const county of fires.BURNED_COUNTIES) { const middle = fires.middleOf(county); assert.ok(middle > 0 && middle < FIRES.height, county.name); }
  const at = name => fires.middleOf(FIRES.counties.find(county => county.name === name));
  assert.ok(at("Riley") < at("Chase") && at("Chase") < at("Chautauqua"), "north to south");
});

test("every drawing exists at the map's size with the legend's colors", async () => {
  for (const row of FIRES.years) await access(`public${fires.yearImage(row.year)}`);
  const png = await readFile(`public${fires.FOLDER}/frequency.png`), palette = png.subarray(png.indexOf("PLTE") + 4);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [FIRES.width, FIRES.height]);
  assert.deepEqual(fires.FREQUENCY.map((_, i) => `#${palette.subarray(3 * i + 3, 3 * i + 6).toString("hex")}`), fires.FREQUENCY.map(item => item.color));
  assert.ok(RECORD_SUPPORTING_TOOLS.harvest.some(tool => tool.href === "/labs/flint-hills-fires"));
});
