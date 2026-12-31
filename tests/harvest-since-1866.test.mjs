import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ledger from "../app/labs/harvest-history/harvest-history.json" with { type: "json" };
import { CROP_COLORS } from "../app/labs/crop-colors.mjs";
import { HARVEST_CROPS } from "../app/labs/harvest-history/harvest-model.mjs";
import { RECORD_SUPPORTING_TOOLS } from "../app/labs/record-catalog.mjs";
import { axis, CROPS, cropRank, CROPS_SINCE_1866, cropValue, DOWNLOAD, ERAS, FIRST_YEAR, LAST_YEAR, MEASURES, MOMENTS, ordinal, STANDOUT, startYear } from "../app/labs/harvest-since-1866/crops-model.ts";

const years = Array.from({ length: LAST_YEAR - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
const on = (crop, measure, year) => cropValue(crop, measure, year);
/** Years, among those with a figure, for which the test holds. */
const when = (crop, measure, test) => years.filter(year => on(crop, measure, year) !== null && test(on(crop, measure, year), year));

test("every crop runs without a gap from its first year to the last", () => {
  assert.deepEqual([FIRST_YEAR, LAST_YEAR], [1866, 2025]);
  const starts = Object.fromEntries(CROPS.map(crop => [crop.id, [startYear(crop.id, "harvested"), startYear(crop.id, "planted")]]));
  assert.deepEqual(starts, { wheat: [1866, 1909], corn: [1866, 1926], sorghum: [1929, 1929], soybeans: [1924, 1924] });
  for (const { id } of CROPS) for (const { id: measure } of MEASURES) {
    const start = startYear(id, measure);
    assert.equal(CROPS_SINCE_1866.crops[id][measure].length, years.length);
    for (const year of years) assert.equal(on(id, measure, year) === null, year < start, `${id} ${measure} ${year}`);
    for (const year of years.filter(year => year >= start)) assert.ok(on(id, measure, year) > 0);
  }
  for (const { id } of CROPS) assert.deepEqual(when(id, "planted", (value, year) => value < on(id, "harvested", year)), [], `${id} is never harvested on more acres than were planted`);
});

test("2000 to 2025 matches the harvest ledger exactly", () => {
  assert.equal(ledger.records.length, 26);
  for (const row of ledger.records) for (const { id } of CROPS) {
    const kept = row.crops[id];
    assert.deepEqual([on(id, "planted", row.year), on(id, "harvested", row.year), on(id, "yield", row.year), on(id, "production", row.year)],
      [kept.plantedAcres, kept.harvestedAcres, kept.yieldBuPerAcre, kept.productionBu], `${id} ${row.year}`);
  }
});

test("each moment's figures and records hold in the data", () => {
  const text = Object.fromEntries(MOMENTS.map(moment => [moment.year, moment.text]));
  assert.deepEqual(MOMENTS.map(moment => moment.year), [...MOMENTS.map(moment => moment.year)].sort());
  const million = (crop, measure, year) => (on(crop, measure, year) / 1e6).toFixed(1);
  const says = (year, ...parts) => { for (const part of parts) assert.ok(text[year].includes(part), `${year}: ${part}`); };

  says(1874, String(on("corn", "yield", 1874)), String(on("corn", "yield", 1873)), String(on("wheat", "yield", 1874)), `${on("wheat", "yield", 1873)} of 1873`);
  says(1889, million("corn", "production", 1889));
  assert.ok(on("corn", "production", 1889) > 8 * on("wheat", "production", 1889));
  assert.equal(when("corn", "production", (value, year) => year > 1889 && value > on("corn", "production", 1889))[0], 1994);
  assert.deepEqual(when("corn", "yield", value => value <= 3), [1913]);
  assert.equal(on("wheat", "yield", 1914), 20);
  assert.ok(on("wheat", "harvested", 1914) > on("corn", "harvested", 1914));
  says(1917, million("wheat", "planted", 1917), million("wheat", "harvested", 1917));
  assert.equal(when("corn", "harvested", (value, year) => value > on("wheat", "harvested", year)).at(-1), 1917);
  says(1931, million("wheat", "production", 1931));
  assert.equal(cropRank("wheat", "production", 1931).place, when("wheat", "production", (value, year) => year > 1931 && value > on("wheat", "production", 1931)).length + 1);
  assert.equal(when("wheat", "production", (value, year) => year > 1931 && value > on("wheat", "production", 1931))[0], 1947);
  assert.equal(on("corn", "production", 1934), 894000);
  assert.equal(cropRank("corn", "production", 1934).place, 160);
  assert.equal(Math.round(on("corn", "production", 1932) / 1e6), 120);
  says(1935, million("wheat", "planted", 1935), million("wheat", "harvested", 1935));
  says(1952, million("wheat", "production", 1952), million("wheat", "production", 1951));
  assert.equal(when("wheat", "production", value => value > 300e6)[0], 1952);
  assert.deepEqual(when("sorghum", "harvested", (value, year) => value > on("wheat", "harvested", year)), [1957]);
  says(1997, million("wheat", "production", 1997));
  assert.equal(cropRank("wheat", "production", 1997).place, 1);
  assert.equal((on("wheat", "production", 2023) / 1e6).toFixed(2), "201.25");
  assert.equal(when("wheat", "production", (value, year) => year < 2023 && value < on("wheat", "production", 2023)).at(-1), 1966);
  assert.equal(Math.round(100 * (1 - on("wheat", "harvested", 2023) / on("wheat", "planted", 2023))), 29);
  assert.equal(on("corn", "production", 2025), 935250000);
  assert.equal(cropRank("corn", "production", 2025).place, 1);
  assert.ok(on("corn", "harvested", 2025) < on("corn", "harvested", 1889));
});

test("each picture starts on a year whose words are true, and wheat is gold in both harvest labs", () => {
  const { harvested, production, planted } = STANDOUT, corn = STANDOUT.yield;
  assert.equal(when("corn", "harvested", (value, year) => value > on("wheat", "harvested", year)).at(-1), harvested.year);
  assert.equal(cropRank("wheat", "production", production.year).place, 1);
  assert.deepEqual([on("corn", "yield", corn.year), cropRank("corn", "yield", corn.year).place], [3, years.length]);
  assert.ok(on("wheat", "harvested", planted.year) < on("wheat", "planted", planted.year) / 2);
  for (const [measure, stop] of Object.entries(STANDOUT)) assert.ok(stop.words.startsWith(`${stop.year}: `) && on(stop.crop, measure, stop.year) !== null);
  for (const crop of CROPS) assert.deepEqual([crop.color, HARVEST_CROPS.find(item => item.id === crop.id).color], [CROP_COLORS[crop.id], CROP_COLORS[crop.id]]);
});

test("ranks, ordinals and axes", () => {
  assert.deepEqual(cropRank("soybeans", "yield", 1900), null);
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 102, 111].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "102nd", "111th"]);
  for (const { id: measure } of MEASURES) for (const crops of [CROPS.map(crop => crop.id), ["soybeans"]]) {
    const { step, top } = axis(crops, measure), peak = Math.max(...crops.flatMap(crop => CROPS_SINCE_1866.crops[crop][measure]).filter(Boolean));
    assert.ok(top >= peak && top - peak < step && top / step <= 5.001, `${measure} ${crops}`);
  }
  assert.equal(ERAS[0].from, FIRST_YEAR);
});

test("the download holds the same figures, and the lab, its page and the ledger link to each other", async () => {
  const lines = (await readFile(`public${DOWNLOAD}`, "utf8")).trim().split("\n");
  assert.equal(lines.length - 1, CROPS.reduce((sum, crop) => sum + years.length - (startYear(crop.id, "harvested") - FIRST_YEAR), 0));
  for (const line of lines.slice(1)) {
    const [year, crop, ...values] = line.split(",");
    assert.deepEqual(values.map(value => value === "" ? null : Number(value)), ["planted", "harvested", "yield", "production"].map(measure => on(crop, measure, Number(year))), line);
  }
  const tool = RECORD_SUPPORTING_TOOLS.harvest.find(item => item.id === "harvest-since-1866");
  assert.ok(tool.detail.endsWith(`${FIRST_YEAR}–${LAST_YEAR}`));
  assert.match(await readFile(`app${tool.href}/crops-chart.tsx`, "utf8"), /href="\/labs\/harvest-history"/);
  assert.match(await readFile("app/labs/harvest-history/harvest-history.jsx", "utf8"), /href="\/labs\/harvest-since-1866"/);
});
