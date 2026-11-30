import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { extractBrowserObservations } from "./browser-report.mjs";

const report = {
  profile: "kfm.maplibre.browser-runtime-observations.v1",
  source: { commit: "unit-test-fixture" },
  cases: [{ outcome: "FAIL", error: 'Rejected "#f00" at C:\\fixture' }],
  allScenariosPassed: false,
};
const bytes = JSON.stringify(report, null, 2) + "\n";
const sha256 = createHash("sha256").update(bytes).digest("hex");
const packet = JSON.stringify({ sha256, report });
const marker = "KFM_MAPLIBRE_OBSERVATIONS ";
const escaped = packet.replace(/\\/g, "\\\\").replace(/#/g, "\\#");

describe("browser observation extraction", () => {
  it("preserves a failed report from an unescaped diagnostic", () => {
    expect(extractBrowserObservations(marker + packet)).toEqual({ report, sha256, bytes });
  });
  it("joins timestamped TAP chunks even when a backslash escape crosses the boundary", () => {
    const split = escaped.indexOf("\\\\") + 1;
    const log = `2026-11-30T01:02:50.0000000Z # ${marker}${escaped.slice(0, split)}\n`
      + `2026-11-30T01:02:50.0000001Z # ${escaped.slice(split)}\n`
      + "2026-11-30T01:02:50.0000002Z ok 7 - browser case\n";
    expect(extractBrowserObservations(log)).toEqual({ report, sha256, bytes });
  });
  it("rejects logs without an observation packet", () => {
    expect(() => extractBrowserObservations("ok 1 - unrelated test")).toThrow("exactly one");
  });
  it("rejects ambiguous repeated packets", () => {
    expect(() => extractBrowserObservations(`${marker}${packet}\n${marker}${packet}`)).toThrow("exactly one");
  });
  it("rejects a truncated report", () => {
    expect(() => extractBrowserObservations(`# ${marker}${escaped.slice(0, -8)}\nok 7 - browser case`)).toThrow("Truncated or malformed");
  });
  it("rejects altered observations with the old digest", () => {
    expect(() => extractBrowserObservations(marker + packet.replace('"outcome":"FAIL"', '"outcome":"PASS"'))).toThrow("checksum mismatch");
  });
});
