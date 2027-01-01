import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import roads from "../app/explore/kansas-bridges/bridges.generated.json" with { type: "json" };
import land from "../app/explore/hunting-and-wildlife-areas/wildlife.generated.json" with { type: "json" };
import saved from "../app/explore/drought-and-water/saved.generated.json" with { type: "json" };
import map from "../app/kansas-county-map.generated.json" with { type: "json" };
import drawing from "../app/arrive/kansas.generated.json" with { type: "json" };
import { bridges, countyFinder, dotPath, wildlife } from "../scripts/prepare-guide-maps.mjs";
import { kansasDrawing } from "../scripts/prepare-historic-places.mjs";

const sum = (items, of) => items.reduce((total, item) => total + of(item), 0), dots = async name => (await readFile(`public/explore/${name}.svg`, "utf8"));

test("the county figures add up to the figures for Kansas", () => {
  const own = Object.values(roads.counties); assert.equal(own.length, 105);
  for (const key of ["count", "old", "highway", "undated", "closed", "posted"]) assert.equal(sum(own, item => item[key]) + (key === "count" ? roads.astray : 0), roads.kansas[key], key);
  for (const item of own) assert.ok(item.old <= item.count && item.first.year <= item.middle);
  const counties = Object.values(land.counties); assert.equal(counties.length, 105); assert.equal(sum(counties, item => item.tracts), land.tracts); assert.equal(sum(counties, item => item.acres), land.acres);
  assert.equal(new Set(counties.flatMap(item => item.areas.map(area => area.name))).size, land.areas);
});

test("the pictures hold only marks, and no name or other record of a tract", async () => {
  for (const name of ["bridges", "wildlife"]) assert.match(await dots(name), /^<svg [^>]*>(<path [^<>]*\/>){2}<\/svg>\n$/);
  assert.doesNotMatch(JSON.stringify(land), /contract|notes|owner/i);
});

test("a dot path puts each dot back where it was", () => {
  const path = dotPath([[10, 4], [3.2, 1], [3, 1], [12, 4], [2, 9]]); let [x, y] = [0, 0]; const spots = [...path.matchAll(/[Mm](-?\d+) ?(-?\d+)h0/g)].map(([, dx, dy]) => [x += Number(dx), y += Number(dy)]);
  assert.deepEqual(spots, [[6, 2], [20, 8], [24, 8], [4, 18]]);
});

const square = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], shapes = [{ fips: "1", geometry: { type: "Polygon", coordinates: [square] } }], flat = [{ fips: "1", name: "One County", path: "M0 0L10 0L10 10L0 10Z" }], same = point => point;
const many = (length, item) => Array.from({ length }, (_, i) => item(i)), feed = (name, features) => ({ feed: name, truncated: false, retrievedAt: "2027-01-01T00:00:00Z", data: { features } });

test("a bridge counts once, in its county, and one without a year is never called old", () => {
  const bridge = i => ({ geometry: { coordinates: [5, 5] }, properties: { featureId: `b${i}`, name: "Creek", built: i === 0 ? 1910 : i === 1 ? undefined : 1980, lengthFt: 30, statusClass: i === 2 ? "closed" : undefined } });
  const { figures } = bridges(feed("kdot-bridges-state", many(5000, bridge)), feed("kdot-bridges-local", many(18000, i => bridge(i + 9))), flat, countyFinder(shapes, flat, same), same);
  assert.deepEqual([figures.kansas.count, figures.kansas.highway, figures.kansas.old, figures.kansas.undated, figures.kansas.closed, figures.kansas.first.year, figures.counties["1"].count], [23000, 5000, 1, 1, 1, 1910, 23000]);
  assert.throws(() => bridges(feed("kdot-bridges-state", []), feed("kdot-bridges-local", []), flat, same, same), /not the full/);
});

test("a wildlife area in two pieces is listed once, and says when hunting differs between them", () => {
  const area = (name, huntingAccess, accessRestrictions = "No") => ({ geometry: { type: "Polygon", coordinates: [square] }, properties: { name, huntingAccess, accessRestrictions } }), tract = { geometry: { type: "Polygon", coordinates: [square] }, properties: { county: "One", acres: 80.4, archeryOnly: "Archery only" } };
  const { figures } = wildlife(feed("kdwp-wiha-access", many(3000, () => tract)), feed("kdwp-wildlife-areas", [...many(200, () => area("KDWP wildlife area (unnamed in source)", null)), area("Pond", "Yes"), area("Pond", "No", "Refuge"), area("Hill", null)]), flat, countyFinder(shapes, flat, same), same);
  assert.deepEqual(figures.counties["1"].areas, [{ name: "Hill", hunting: null, rules: [] }, { name: "Pond", hunting: "part", rules: ["Refuge"] }]); assert.equal(figures.counties["1"].archery, 3000); assert.equal(figures.areas, 2);
});

test("an area with pieces in two counties is listed in both", () => {
  const east = square.map(([x, y]) => [x + 10, y]), two = [...shapes, { fips: "2", geometry: { type: "Polygon", coordinates: [east] } }], map2 = [...flat, { fips: "2", name: "Two County", path: "M10 0L20 0L20 10L10 10Z" }];
  const tract = { geometry: { type: "Polygon", coordinates: [square] }, properties: { county: "One", acres: 1 } }, area = (name, coordinates) => ({ geometry: { type: "MultiPolygon", coordinates }, properties: { name } });
  const { figures } = wildlife(feed("kdwp-wiha-access", many(3000, () => tract)), feed("kdwp-wildlife-areas", many(200, i => i ? area("(unnamed in source)", [[square]]) : area("Creek", [[square], [east]]))), map2, countyFinder(two, map2, same), same);
  assert.deepEqual(["1", "2"].map(fips => figures.counties[fips].areas.map(item => item.name)), [["Creek"], ["Creek"]]); assert.equal(figures.areas, 1);
});

test("the drought map lands on the same drawing as the counties", async () => {
  const project = await kansasDrawing(), { lon, lat, x, y, perLon, perLat } = drawing.at; assert.equal(drawing.width, map.width);
  for (const point of [[-102, 37], [-94.7, 39.9], [-98, 38.5]]) { const [a, b] = project(point); assert.ok(Math.abs(a - (x + (point[0] - lon) * perLon)) < .6 && Math.abs(b - (y + (lat - point[1]) * perLat)) < .6, String(point)); }
  assert.match(saved.date, /^20\d{6}$/); assert.equal(saved.kansas.length, 5); assert.ok(saved.data.features.length);
});
