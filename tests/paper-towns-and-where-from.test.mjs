import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import countyMap from "../app/kansas-county-map.generated.json" with { type: "json" };
import { RECORD_SUPPORTING_TOOLS } from "../app/labs/record-catalog.mjs";
import * as origins from "../app/labs/where-from-1875/where-from-model.ts";
import * as born from "../app/labs/where-from-1875/where-born-model.ts";
import * as paper from "../app/labs/paper-towns/paper-towns-model.ts";
import { parseCsv } from "../scripts/prepare-county-history.mjs";
import { buildPaperTowns, paperTownsCsv } from "../scripts/prepare-paper-towns.mjs";
import { buildWhereBorn, readWhereBornInputs, whereBornCsv } from "../scripts/prepare-where-born-1880.mjs";
import { buildWhereFrom, whereFromCsv } from "../scripts/prepare-where-from-1875.mjs";

const text = path => readFile(path, "utf8"), csv = async path => parseCsv(await text(path));
const county = name => origins.COUNTED.find(item => item.name === name);
const whereInputs = async () => ({ origins: await csv("data/lab-sources/where-from-1875/origins.csv"), controls: await csv("data/lab-sources/where-from-1875/county_controls.csv"), eras: countyMap.eras });
const paperInputs = async () => ({ list: await csv("data/lab-sources/paper-towns-1912/town_list_1912.csv"), gnis: await csv("data/lab-sources/paper-towns-1912/gnis_matches.csv"), offices: await csv("data/lab-sources/paper-towns-1912/post_offices.csv"), places: await csv("data/kansas-places-v1/places.csv"), population: await csv("data/kansas-places-v1/place_population.csv"), counties: countyMap.counties });

test("all three tables and their downloads are what the scripts build", async () => {
  const where = buildWhereFrom(await whereInputs());
  assert.deepEqual(where, JSON.parse(await text("app/labs/where-from-1875/where-from.json")));
  assert.equal(whereFromCsv(where), await text(`public${origins.DOWNLOAD}`));
  const birth = buildWhereBorn(await readWhereBornInputs());
  assert.deepEqual(birth, JSON.parse(await text("app/labs/where-from-1875/where-born.json")));
  assert.equal(whereBornCsv(birth), await text(`public${born.BORN_DOWNLOAD}`));
  const towns = buildPaperTowns(await paperInputs());
  assert.deepEqual(towns, JSON.parse(await text("app/labs/paper-towns/paper-towns.json")));
  assert.equal(paperTownsCsv(towns, countyMap.counties), await text(`public${paper.DOWNLOAD}`));
});

test("the 1875 tables agree with the book's own counts, except for the differences it prints", () => {
  assert.equal(origins.COUNTED.length, 69);
  const off = Object.fromEntries(origins.COUNTED.filter(item => origins.gap(item) !== 0).map(item => [item.name, origins.gap(item)]));
  assert.deepEqual(off, { Allen: -20, Atchison: 1, Butler: -2, Doniphan: 11, Ellis: -108, Franklin: -91, Harvey: -14, Jewell: -10, McPherson: -62, Montgomery: -2, Nemaha: -15, Neosho: 1, Riley: -6, Rush: 1, Russell: 5, Saline: -4, Wabaunsee: -2, Wilson: -27 });
  // Howard County was split that spring. Its printed total is an independent check on both halves.
  assert.equal(county("Elk").counted + county("Chautauqua").counted, 13632);
  assert.equal(county("Wabaunsee").from.NE, undefined, "an unreadable figure is not guessed");
});

test("what the 1875 page says holds in the data", () => {
  const leaders = Object.fromEntries(origins.COUNTED.map(item => [item.name, origins.leader(item)]));
  assert.deepEqual(Object.entries(leaders).filter(([, code]) => !origins.LEADERS.some(item => item.code === code)).sort(), [["Edwards", "MA"], ["Marion", "SEU"], ["Russell", "PA"]]);
  assert.equal(origins.PEOPLE - origins.MOVED, origins.WHERE_FROM.total.K + origins.WHERE_FROM.total.N);
  assert.ok(origins.COUNTED.every(item => origins.sources(item).every(row => !origins.NOT_PLACES.has(row.code))));
  assert.deepEqual([0, 0.5, 1, 9.9, 30, 80].map(origins.shadeClass), [null, 0, 1, 2, 5, 5]);
});

test("a wrong 1880 figure stops the build", async () => {
  const inputs = await readWhereBornInputs(), change = (key, county, field, value) => ({ ...inputs, [key]: inputs[key].map(row => row.county === county ? { ...row, [field]: value } : row) });
  const oneOff = inputs.birthplaces.map((row, i) => i === 1 ? { ...row, people: String(Number(row.people) - 9) } : row);
  assert.throws(() => buildWhereBorn({ ...inputs, birthplaces: oneOff }), /WHERE_BORN_STATE_TOTAL/);
  assert.throws(() => buildWhereBorn(change("totals", "Allen", "native_born", "10425")), /WHERE_BORN_POPULATION Allen/);
  assert.throws(() => buildWhereBorn(change("totals", "Allen", "county", "Atlantis")), /WHERE_BORN_COUNTY Allen/);
});

test("what the page says about 1880 holds in the data", () => {
  assert.deepEqual([born.WHERE_BORN.counties.length, born.SETTLED.length, born.WHERE_BORN.people], [104, 88, 996096]);
  const led = code => born.SETTLED.filter(item => born.bornLeader(item) === code).map(item => item.name);
  assert.deepEqual([led("IL").length, led("OH").length], [30, 17]);
  assert.deepEqual([led("RUS"), led("SWN")], [["Ellis", "Marion", "Rush"], ["McPherson", "Riley", "Saline"]]);
  const { IL, OH } = origins.WHERE_FROM.total;
  assert.ok(IL / OH > 2.7 && IL / OH < 3 && born.WHERE_BORN.total.IL / born.WHERE_BORN.total.OH < 1.2);
  const allen = born.WHERE_BORN.counties.find(item => item.name === "Allen"), kansas = born.WHERE_BORN.counties.find(item => item.name === "Kansas");
  assert.ok(born.cameFrom(allen, "IL") > 0);
  assert.deepEqual([born.cameFrom(allen, "SWN"), born.cameFrom(kansas, "IL")], [null, null], "no pairing where the two censuses do not match");
});

test("a town with a population count in its own county cannot be listed", async () => {
  const inputs = await paperInputs(), row = { name: "Marysville", county_as_listed: "Marshall", evidence: "planned", year: "", note: "", post_office_note: "" };
  assert.throws(() => buildPaperTowns({ ...inputs, list: [...inputs.list, row] }), /PAPER_TOWN_WAS_COUNTED Marysville/);
  assert.throws(() => buildPaperTowns({ ...inputs, offices: [], list: [inputs.list[0], inputs.list[0]] }), /PAPER_TOWN_DUPLICATE/);
  assert.throws(() => buildPaperTowns({ ...inputs, offices: [], list: [{ ...row, county_as_listed: "Atlantis" }] }), /PAPER_TOWN_COUNTY/);
});

test("paper town filters add up and the pages, labs and downloads link to each other", async () => {
  assert.equal(paper.TOWNS.length, 224);
  assert.equal(Object.keys(paper.KINDS).reduce((sum, kind) => sum + paper.select(kind, null).length, 0), 224);
  assert.equal(paper.select("called-paper-town", null).length, 8);
  assert.ok(paper.select("vacated", null).every(town => town.year >= 1864 && town.year <= 1908 && town.counties.length === 1));
  assert.ok(paper.select("all", "").every(town => town.counties.length === 0));
  assert.deepEqual([0, 1, 2, 3, 5, 9].map(paper.shadeClass), [null, 0, 1, 2, 3, 4]);
  assert.match(RECORD_SUPPORTING_TOOLS["shifting-lines"].find(tool => tool.id === "paper-towns").detail, /^224 /);
  assert.match(RECORD_SUPPORTING_TOOLS.kansans.find(tool => tool.id === "where-from-1875").detail, /^69 .* 104 /);
  assert.match(await text("app/labs/ghost-towns/GhostTowns.jsx"), /href="\/labs\/paper-towns"/);
  assert.match(await text("app/labs/paper-towns/page.tsx"), /href="\/labs\/ghost-towns"/);
});

test("a post office match needs a reason, real years and a town on the list", async () => {
  const inputs = await paperInputs(), change = (field, value) => ({ ...inputs, offices: inputs.offices.map((row, i) => i === 0 ? { ...row, [field]: value } : row) });
  assert.throws(() => buildPaperTowns(change("match", "unsure")), /PAPER_TOWN_OFFICE_MATCH/);
  assert.throws(() => buildPaperTowns(change("opened", "187")), /PAPER_TOWN_OFFICE_YEARS/);
  assert.throws(() => buildPaperTowns(change("closed", "1801")), /PAPER_TOWN_OFFICE_YEARS/);
  assert.throws(() => buildPaperTowns(change("name", "Atlantis")), /PAPER_TOWN_OFFICE_TOWN/);
  assert.throws(() => buildPaperTowns({ ...inputs, offices: [...inputs.offices, inputs.offices[0]] }), /PAPER_TOWN_OFFICE_DUPLICATE/);
});

test("what the page says about post offices holds in the data", () => {
  const having = check => paper.select("all", null, check), town = name => paper.TOWNS.find(item => item.name === name);
  assert.deepEqual(Object.keys(paper.OFFICE_CHECKS).map(check => having(check).length), [109, 90, 7, 18]);
  assert.deepEqual(paper.select("called-paper-town", null, "found").map(item => item.name), ["Louisiana", "Urbana, or Moorestown"]);
  const vacated = paper.select("vacated", null, "found");
  assert.equal(vacated.length, 80);
  assert.equal(vacated.filter(item => item.offices.some(office => !office.closed || Number(office.closed) > item.year)).length, 33);
  assert.equal(paper.officeText(town("Louisiana")), "1856–1857");
  assert.equal(paper.officeText(town("Petersburg")), "Petersburgh, 1850s–1859");
  assert.equal(paper.officeText(town("Belvidere")), "opened 1890");
  assert.match(paper.officeText(town("Springville")), /^Not certain: 1871–1875\. Opened 13 years after/);
});
