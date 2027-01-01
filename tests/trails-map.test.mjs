import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import map from "../app/explore/frontier-trails/trails.generated.json" with { type: "json" };
import KANSAS_MAP from "../app/kansas-county-map.generated.json" with { type: "json" };
import { kansasDrawing } from "../scripts/prepare-historic-places.mjs";
import { trailsMap } from "../scripts/prepare-trails-map.mjs";

const read = async file => JSON.parse(await readFile(file, "utf8")), counties = id => map.trails.find(trail => trail.id === id).counties.map(fips => KANSAS_MAP.counties.find(county => county.fips === fips).name.replace(/ County$/, ""));

test("the committed trails are what the script draws from the Park Service's lines", async () => {
  const made = trailsMap(await read("data/lab-sources/light-table-paths/trails.json"), KANSAS_MAP.counties, await kansasDrawing(), await read("app/kansas-place-search.generated.json"));
  assert.deepEqual(JSON.parse(JSON.stringify(made)), map);
});

test("each trail passes through the counties it is known for", () => {
  for (const [id, known] of Object.entries({ "santa-fe": ["Douglas", "Morris", "Pawnee", "Ford"], oregon: ["Shawnee", "Marshall"], "pony-express": ["Doniphan", "Marshall"], chisholm: ["Dickinson", "Sedgwick", "Ellsworth"], western: ["Ford"] })) for (const name of known) assert.ok(counties(id).includes(name), `${id}: ${name}`);
  assert.ok(!counties("santa-fe").includes("Cherokee")); assert.deepEqual(map.trails.filter(trail => trail.cattle).map(trail => trail.id), ["chisholm", "western"]);
});
