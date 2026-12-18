import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
const source = async (name) =>
  readFile(new URL("../app/observatory/" + name, import.meta.url), "utf8");
const { sampleStorm } = await import(
  "data:text/javascript;base64," +
    Buffer.from(await source("storm-effects.js")).toString("base64")
);
test("simulation preserves layer and position and includes 20 dBZ at the boundary", () => {
  const gates = sampleStorm((x, y, z) =>
    x === -1.5 && y === 3 && z === 14 ? 20 : 19,
  );
  assert.deepEqual([...gates], [-1.5, 3, 14, 20, 15, 0]);
});
test("historical review links cover four stations with unique identities", async () => {
  const rows = JSON.parse(await source("storm-samples.json"));
  assert.equal(new Set(rows.map((r) => r.sha)).size, 13);
  assert.equal(rows.length, 13);
  assert.deepEqual(
    [...new Set(rows.map((r) => r.url.split("/").at(-2)))].sort(),
    ["KDDC", "KGLD", "KICT", "KTWX"],
  );
  for (const row of rows) {
    assert.match(row.sha, /^[a-f0-9]{64}$/);
    assert.ok(
      row.url.startsWith(
        "https://unidata-nexrad-level2.s3.amazonaws.com/" +
          row.start.slice(0, 10).replaceAll("-", "/") +
          "/",
      ),
    );
    assert.ok(row.sweeps > 0 && row.gates > 0 && row.elapsed > 0);
  }
});
