import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import facts from "../app/county-facts.generated.json" with { type: "json" };
import tree from "../app/county-family-tree.generated.json" with { type: "json" };
import { readHistoryInputs } from "../scripts/prepare-county-history.mjs";
import { buildCountyFamilyTree, squareMiles } from "../scripts/prepare-county-family-tree.mjs";

const exports = {};
new Function("exports", "require", ts.transpileModule(await readFile("app/county-family-tree.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, () => tree);
const model = exports, inputs = await readHistoryInputs();
const versions = new Map(inputs.versions.map(row => [row.version_id, row]));
const ids = items => items.map(item => (item.county ?? item).id).sort();

test("the committed tree is what the script builds from the released boundaries", () => {
  assert.deepEqual(buildCountyFamilyTree(inputs), tree);
});

test("measured areas match the atlas's own square miles", () => {
  for (const { geometry, properties } of inputs.boundaries.features) {
    const area = squareMiles(geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates), printed = Number(versions.get(properties.version_id).area_sqmi);
    assert.ok(Math.abs(area - printed) <= Math.max(1, printed * 0.002), `${properties.version_id} ${area} ${printed}`);
  }
});

test("the measured parents are exactly the counties the atlas names", () => {
  let checked = 0;
  for (const county of model.FAMILY) {
    const from = county.change.match(/created(?: by Kansas Territory)? from (.*?)(?:;| with | that was |\.(?: |$)|$)/)?.[1].replace(/\([^)]*\)/g, "").replace(/former part.*/, "").replace(/attached to [A-Z]+/g, "");
    assert.ok(from, `${county.id}: ${county.change}`);
    const named = [...from.matchAll(/\b(?:Mc)?[A-Z]{2,}\b/g)].map(match => match[0]).filter(name => name !== "NCA").sort();
    // The atlas may use the name a parent took that same day (Chase came from Wise, renamed Morris), so compare every name it had.
    const measured = county.parents.map(parent => {
      const past = inputs.versions.filter(row => row.county_id === versions.get(parent.version).county_id).map(row => row.name.replace(/\s*\(.*/, ""));
      return named.find(name => past.includes(name)) ?? parent.name;
    }).sort();
    assert.deepEqual(measured, named, `${county.id}: ${county.change}`);
    assert.equal(/non-county area/i.test(from), county.openLand !== null, county.id);
    checked += named.length;
  }
  assert.equal(checked, 78);
});

test("shares account for the whole first area, and parents are older", () => {
  for (const county of model.FAMILY) {
    const total = county.parents.reduce((sum, parent) => sum + parent.share, county.openLand?.share ?? 0);
    assert.ok(Math.abs(total - 1) < 0.01, `${county.id} ${total}`);
    for (const parent of county.parents) assert.ok(model.familyCounty(parent.id).born < county.born, county.id);
    if (county.wentTo.length) assert.ok(Math.abs(county.wentTo.reduce((sum, part) => sum + part.share, 0) - 1) < 0.01, county.id);
  }
});

test("known families read correctly", () => {
  assert.deepEqual(model.familyCounty("harvey").parents.map(({ id, share }) => [id, share]), [["sedgwick", 0.769], ["mcpherson", 0.231]]);
  assert.deepEqual(ids(model.children("howard-1867")), ["chautauqua", "elk"]);
  assert.deepEqual(ids(model.familyCounty("kiowa").parents), ["comanche", "edwards"]);
  assert.deepEqual(ids(model.otherLives(model.familyCounty("kiowa"))), ["kiowa-1867"]);
  assert.deepEqual(ids(model.tookIn("finney")), ["garfield-1887"], "counties Finney was created from are not listed again");
  assert.equal(model.familyCounty("edwards").openLand.before.id, "pawnee");
  assert.equal(model.familyCounty("madison-1855").kind, "extinct", "Madison lay in present Kansas, not Colorado");
  assert.equal(model.largestFamilies(3)[0].county.id, "marion");
  const counts = model.originCounts();
  assert.equal(counts.total, 105); assert.equal(counts.first + counts.fromCounties + counts.mixed + counts.open, 105);
});

test("every tree fits its frame without cards on top of each other", () => {
  for (const { id } of model.FAMILY) {
    const { nodes, links, width, height } = model.layoutTree(id), at = new Map(nodes.map(node => [node.id, node]));
    assert.equal(at.size, nodes.length);
    for (const a of nodes) {
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + model.NODE.width <= width && a.y + model.NODE.height <= height, id);
      for (const b of nodes) assert.ok(a === b || a.x !== b.x || Math.abs(a.y - b.y) >= model.NODE.height, `${id}: ${a.id} and ${b.id}`);
    }
    for (const link of links) assert.ok(at.get(link.from).x < at.get(link.to).x, `${id}: ${link.from} to ${link.to}`);
  }
});

test("every county page has a tree, and the page is linked and in the sitemap", async () => {
  for (const { slug, fips } of facts.counties) assert.equal(model.familyCounty(slug)?.fips, fips, slug);
  assert.match(await readFile("app/crawler-discovery.ts", "utf8"), /"\/county-family-tree"/);
  for (const file of ["app/counties/page.tsx", "app/counties/county-page.tsx"]) assert.match(await readFile(file, "utf8"), /\/county-family-tree/);
});
