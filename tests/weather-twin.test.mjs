import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import facts from "../app/county-facts.generated.json" with { type: "json" };
import { RECORD_SUPPORTING_TOOLS } from "../app/labs/record-catalog.mjs";
import { areaById, BYS, closerPairs, decemberCheck, DOWNLOAD, FIRST_YEAR, FULL_YEARS, gap, LAST_FULL_YEAR, LAST_YEAR, LATEST_MONTHS, matches, monthsIn, reading, readView, REGIONS, regionSlug, score, STATE, usual, viewQuery, WEATHER, YEARS } from "../app/labs/weather-twin/twin-model.ts";

test("every area has every month, and every county has a region", () => {
  assert.equal(FIRST_YEAR, 1895);
  assert.equal(WEATHER.areas.length, 10);
  for (const area of WEATHER.areas) for (const measure of ["temp", "precip"]) {
    assert.equal(area[measure].length, WEATHER.months, area.name);
    assert.ok(area[measure].every(value => measure === "temp" ? value > 5 && value < 95 : value >= 0 && value < 25), `${area.name} ${measure}`);
  }
  assert.deepEqual(Object.keys(WEATHER.counties), facts.counties.map(county => county.fips).sort());
  for (const region of Object.values(WEATHER.counties)) assert.ok(REGIONS.some(area => area.id === region));
  assert.equal(reading(STATE, "temp", LAST_YEAR, LATEST_MONTHS - 1), STATE.temp.at(-1));
  if (LATEST_MONTHS < 12) assert.equal(reading(STATE, "temp", LAST_YEAR, LATEST_MONTHS), null);
});

test("the figures agree with the Climate Stripes snapshot, apart from NOAA's revisions of the latest two years", async () => {
  const name = (await readdir("public/labs-data")).find(file => file.startsWith("climate-stripes-"));
  const { data } = JSON.parse(await readFile(`public/labs-data/${name}`, "utf8"));
  for (const [i, area] of WEATHER.areas.entries()) {
    assert.equal(data.areas[i].name, area.name);
    for (const [measure, element, scale] of [["temp", "tmpc", 10], ["precip", "pcpn", 100]]) data.values[element][data.areas[i].id].slice(0, (2025 - 1895) * 12)
      .forEach((value, month) => assert.equal(Math.round(area[measure][month] * scale), value, `${area.name} ${measure} ${month}`));
  }
});

test("a match is symmetric, complete, sorted, and never the year itself or an unfinished year", () => {
  for (const { id: by } of BYS) for (const year of [1895, 1936, LAST_YEAR]) {
    const ranked = matches(STATE, year, by);
    assert.equal(ranked.length, FULL_YEARS.filter(other => other !== year).length);
    assert.ok(ranked.every((item, i) => item.year !== year && item.year <= LAST_FULL_YEAR && (!i || item.score >= ranked[i - 1].score)));
  }
  assert.equal(score(STATE, 1951, 1951, "both", 12), 0);
  assert.equal(score(STATE, 1951, 1993, "both", 12), score(STATE, 1993, 1951, "both", 12));
  // Checked against a separate calculation in Python from NOAA's files.
  assert.equal(matches(STATE, 1951, "both")[0].year, 1993);
  assert.equal(matches(STATE, 1951, "both")[0].score.toFixed(3), "1.036");
  assert.deepEqual(gap(STATE, 1951, 1951, 12), { temp: 0, precip: 0 });
  const ranks = FULL_YEARS.map(year => closerPairs(STATE, year, "both").closer);
  assert.equal(Math.min(...ranks), 0);
  for (const range of usual(STATE, "precip")) assert.ok(range.low < range.mean && range.mean < range.high);
});

test("a match says less about the coming December than a plain average does, everywhere on the page", () => {
  for (const area of WEATHER.areas) for (const { id: by } of BYS) {
    const { twin, average } = decemberCheck(area, by);
    assert.ok(twin.temp > average.temp && twin.precip > average.precip, `${area.name} ${by}`);
  }
});

test("the address keeps the choices and ignores anything unknown", () => {
  const places = [...REGIONS.map(regionSlug), ...facts.counties.map(county => county.slug)];
  assert.equal(new Set(places).size, places.length, "no region shares a county's address");
  const start = { place: "", year: LAST_YEAR, by: "both", other: null };
  assert.deepEqual(readView({}, places), start);
  assert.equal(viewQuery(start), "");
  assert.deepEqual(readView({ place: "atlantis", year: "1066", by: "wind", with: String(LAST_YEAR + 1) }, places), start);
  const view = { place: "finney", year: 1951, by: "temp", other: 1993 };
  assert.deepEqual(readView(Object.fromEntries(new URLSearchParams(viewQuery(view))), places), view);
  assert.equal(readView({ year: "1951", with: "1951" }, places).other, null);
  assert.equal(areaById(WEATHER.counties["20055"]).name, "Southwest");
});

test("the download holds the same figures and the page is listed", async () => {
  const lines = (await readFile(`public${DOWNLOAD}`, "utf8")).trim().split("\n").slice(1);
  assert.equal(lines.length, WEATHER.areas.length * WEATHER.months);
  for (const line of lines) {
    const [, id, year, month, temp, precip] = line.split(","), area = areaById(id);
    assert.ok(Number(temp) === reading(area, "temp", Number(year), month - 1) && Number(precip) === reading(area, "precip", Number(year), month - 1), line);
  }
  assert.equal(YEARS.at(-1), LAST_YEAR);
  assert.equal(monthsIn(LAST_FULL_YEAR), 12);
  assert.ok(RECORD_SUPPORTING_TOOLS["climate-stripes"].some(tool => tool.href === "/labs/weather-twin"));
});
