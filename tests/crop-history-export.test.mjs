import assert from "node:assert/strict";
import test from "node:test";
import { componentHarness } from "./component-harness.mjs";

const { exports: cropland } = await componentHarness("app/cropland.ts", {});
const { exports: { cropHistoryCsv } } = await componentHarness("app/crop-history-export.ts", { "./cropland": cropland });

test("crop-history CSV carries the paired years, source and unavailable rows without spatial coordinates", () => {
  const rows = [
    { year: 2020, state: "ready", code: 24, label: 'Wheat, "winter" (24)', color: "#a87000" },
    { year: 2021, state: "none", code: 81, label: "Clouds/No Data (81)", color: null },
    { year: 2022, state: "failed", code: null, label: "not answered", color: null },
    { year: 2023, state: "ready", code: 1, label: "=Corn (1)", color: "#ffd300" },
  ];
  const retrievedAt = "2026-11-28T12:30:00-06:00";
  const csv = cropHistoryCsv(rows, retrievedAt, 2020, 2023);
  assert.equal(csv, cropHistoryCsv(rows, retrievedAt, 2020, 2023));
  const [heading, first, second, third, fourth, end] = csv.split("\r\n");
  assert.match(heading, /^harvest_year,comparison_slot,classification_status,class_code,reported_class,/);
  assert.match(first, /^2020,"A","classified",24,"Wheat, ""winter"" \(24\)","#a87000",/);
  assert.match(second, /^2021,"","no class",81,"Clouds\/No Data \(81\)",,/);
  assert.match(third, /^2022,"","unavailable",,"",,/);
  assert.match(fourth, /^2023,"B","classified",1,"'=Corn \(1\)",/);
  for (const row of [first, second, third, fourth]) {
    assert.ok(row.includes(cropland.CDL_PAGE));
    assert.ok(row.includes("2026-11-28T18:30:00.000Z"));
    assert.ok(row.includes("Coordinates omitted"));
  }
  assert.equal(end, "");
});
