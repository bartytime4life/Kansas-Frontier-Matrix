import assert from "node:assert/strict";

const receipt = {
  node: process.versions.node,
  sqlite: null,
  platform: process.platform,
  arch: process.arch,
  checks: { nodeSqlite: "not-run", intakeJson: "not-run", rtree: "not-run", fts5: "not-run" },
  errors: {},
};

async function check(name, run) {
  try {
    await run();
    receipt.checks[name] = "pass";
  } catch (error) {
    receipt.checks[name] = "fail";
    receipt.errors[name] = error.message;
    process.exitCode = 1;
  }
}

let db;
await check("nodeSqlite", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  db = new DatabaseSync(":memory:");
  receipt.sqlite = db.prepare("SELECT sqlite_version() AS version").get().version;
});

if (receipt.checks.nodeSqlite === "pass") {
  await check("intakeJson", () => {
    db.exec("PRAGMA trusted_schema=OFF");
    const query = db.prepare(`
      WITH decision(doc) AS (SELECT CASE WHEN json_valid(?) THEN ? ELSE '{}' END)
      SELECT json_type(doc, '$.holds') AS kind, json_array_length(json_extract(doc, '$.holds')) AS items,
        (SELECT count(DISTINCT value) FROM json_each(doc, '$.holds')) AS reasons FROM decision
    `);
    const data = JSON.stringify({ holds: ["review", "review", "rights"] });
    assert.deepEqual({ ...query.get(data, data) }, { kind: "array", items: 3, reasons: 2 });
    assert.deepEqual({ ...query.get("{", "{") }, { kind: null, items: null, reasons: 0 });
  });

  await check("rtree", () => {
    db.exec(`
      CREATE VIRTUAL TABLE bounds USING rtree(id, min_lon, max_lon, min_lat, max_lat);
      INSERT INTO bounds VALUES (1, -99, -98, 38, 39), (2, -97, -96, 38, 39), (3, -99, -98, 36, 37);
    `);
    const matches = db.prepare(`
      SELECT id FROM bounds
      WHERE min_lon <= ? AND max_lon >= ? AND min_lat <= ? AND max_lat >= ?
    `).all(-98.5, -98.5, 38.5, 38.5);
    assert.deepEqual(matches.map(({ id }) => id), [1]);
  });

  await check("fts5", () => {
    db.exec(`
      CREATE TABLE pages (id INTEGER PRIMARY KEY, text TEXT);
      CREATE VIRTUAL TABLE pages_fts USING fts5(text, content='pages', content_rowid='id');
      INSERT INTO pages VALUES (1, 'Barton County flood report'), (2, 'Barton and Ford County');
      INSERT INTO pages_fts(rowid, text) SELECT id, text FROM pages;
    `);
    const matches = db.prepare("SELECT rowid FROM pages_fts WHERE pages_fts MATCH ?").all('"Barton County"');
    assert.deepEqual(matches.map(({ rowid }) => rowid), [1]);
  });
}

db?.close();
console.log(JSON.stringify(receipt, null, 2));
