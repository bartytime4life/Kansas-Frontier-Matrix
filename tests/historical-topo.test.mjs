import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import list from "../app/historical-topo-sheets.generated.json" with { type: "json" };

async function compile(path, imports = {}) {
  const source = await readFile(new URL(`../app/${path}.ts`, import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const compiledModule = { exports: {} };
  new Function("require", "module", "exports", code)((key) => imports[key], compiledModule, compiledModule.exports);
  return compiledModule.exports;
}

const topo = await compile("historical-topo");
const catalog = await compile("historical-topo-catalog", { "./historical-topo": topo, "./historical-topo-sheets.generated.json": { default: list } });
const find = query => catalog.searchTopoSheets(topo.parseTopoSearch(`https://site.example/api/historical-topo?${query}`));
const request = "https://site.example/api/historical-topo?lng=-95.68&lat=39.05&from=1880&through=1960&scale=125000&name=Topeka&offset=0";

test("the stored USGS list holds every Kansas map with a usable date, scale and footprint", () => {
  assert.match(list.source.updated, /^\d{4}-\d{2}-\d{2}$/); assert.match(list.source.sha256, /^[0-9a-f]{64}$/);
  assert.equal(list.sheets.length, 2933);
  assert.equal(new Set(list.sheets.map(row => row[0])).size, list.sheets.length);
  for (const [scanId, name, year, imprint, scale, series, datum, west, south, east, north] of list.sheets) {
    assert.ok(Number.isInteger(scanId) && name && series && datum, String(scanId));
    assert.ok(year >= 1880 && year <= 2010 && (imprint === null || imprint >= 1880) && scale >= 20_000 && scale <= 250_000, String(scanId));
    assert.ok(west < east && south < north && west > -104 && east < -93 && south > 35 && north < 42, `${scanId} footprint`);
  }
});

test("a search keeps to its place, years, scale and name", () => {
  const { sheets, more } = find("lng=-95.68&lat=39.05&from=1880&through=1960&scale=125000&name=topeka");
  assert.equal(more, false); assert.ok(sheets.length >= 2);
  for (const sheet of sheets) assert.deepEqual([sheet.name, sheet.state, sheet.scale, sheet.year <= 1960], ["Topeka", "KS", 125000, true]);
  const old = sheets.find(sheet => sheet.scanId === 122705);
  assert.equal(old.year, 1889);
  assert.deepEqual(old.footprint.geometry.coordinates[0][0], [-96, 39]);
  assert.equal(old.viewerHref, "https://ngmdb.usgs.gov/topoview/viewer/#12/39.25000/-95.75000");
  assert.deepEqual(find("lng=-80&lat=30&from=1880&through=2000").sheets, [], "nothing far from Kansas");
});

test("pages follow on without gaps or repeats, newest first", () => {
  const query = "lng=-95.68&lat=39.05&from=1880&through=2010", seen = [];
  for (let offset = 0; ; offset += topo.TOPO_PAGE_SIZE) {
    const page = find(`${query}&offset=${offset}`); seen.push(...page.sheets);
    if (!page.more || offset === 240) break;
    assert.equal(page.sheets.length, topo.TOPO_PAGE_SIZE);
  }
  assert.ok(seen.length > topo.TOPO_PAGE_SIZE);
  assert.equal(new Set(seen.map(sheet => sheet.id)).size, seen.length);
  assert.ok(seen.every((sheet, i) => !i || seen[i - 1].year >= sheet.year));
});

test("one sheet can be found by its scan number", () => {
  assert.equal(catalog.topoSheetById(122705).name, "Topeka");
  assert.equal(catalog.topoSheetById(1), null);
});

test("historical sheet query rejects extra keys, unsafe names, and out-of-region searches", () => {
  assert.throws(() => topo.parseTopoSearch(`${request}&server=https://evil.example`));
  assert.throws(() => topo.parseTopoSearch(request.replace("Topeka", "Topeka%25")));
  assert.throws(() => topo.parseTopoSearch(request.replace("lng=-95.68", "lng=0")));
  assert.throws(() => topo.parseTopoSearch(request.replace("from=1880", "from=1970")));
});

test("the route returns external context with the date of the USGS list, and refuses a bad query", async () => {
  const route = await compile("api/historical-topo/route", { "../../historical-topo": topo, "../../historical-topo-catalog": catalog });
  const response = await route.GET(new Request(request));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.role, "EXTERNAL_CONTEXT_ONLY");
  assert.ok(body.sheets.length > 0);
  assert.equal(body.catalogDate, list.source.updated);
  assert.match(body.note, /No scanned raster/);
  assert.equal((await route.GET(new Request(`${request}&bad=1`))).status, 400);
});

test("the browser control does not pull the whole list into the page", async () => {
  const control = await readFile(new URL("../app/historical-topo-control.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(control, /historical-topo-catalog|sheets\.generated/);
});
