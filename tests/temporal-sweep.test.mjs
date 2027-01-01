import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const buildClockSource = await readFile(new URL("../app/build-clock.ts", import.meta.url), "utf8");
const buildClockJavascript = ts.transpileModule(buildClockSource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  fileName: "build-clock.ts",
}).outputText;
const withBuildClock = (source, year) => {
  const clock = year === undefined ? buildClockJavascript : `const __KFM_BUILD_UTC_YEAR__ = ${year};\n${buildClockJavascript}`;
  const url = `data:text/javascript;base64,${Buffer.from(clock).toString("base64")}`;
  return source.replace('from "./build-clock";', `from "${url}";`);
};

const compileModuleUrl = async (name, transform = (source) => source, year) => {
  const source = await readFile(new URL(`../app/${name}.ts`, import.meta.url), "utf8");
  const output = ts.transpileModule(withBuildClock(transform(source), year), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: `${name}.ts`,
  }).outputText;
  return `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`;
};

const temporal = await import(await compileModuleUrl("temporal-sweep"));
const atlasData = await import(await compileModuleUrl("explorer-data"));
const bridgeModuleUrl = await compileModuleUrl("kansas-bridge-records");
const aquiferModuleUrl = await compileModuleUrl("aquifer-layers");
const mapKeysModuleUrl = await compileModuleUrl("map-keys");
const hdModuleUrl = await compileModuleUrl("hd-rasters");
const referenceModuleUrl = await compileModuleUrl("kansas-reference-layers", source => source.replace('from "./kansas-bridge-records";', `from "${bridgeModuleUrl}";`).replace('from "./map-keys";', `from "${mapKeysModuleUrl}";`));
const kdotBridgesModuleUrl = await compileModuleUrl("kdot-bridges");
const turbinesModuleUrl = await compileModuleUrl("wind-turbines");
const discoveryModuleUrl = await compileModuleUrl("kansas-discovery-layers", source => source.replace('from "./kdot-bridges";', `from "${kdotBridgesModuleUrl}";`).replace('from "./wind-turbines";', `from "${turbinesModuleUrl}";`));
const contextClustersModuleUrl = await compileModuleUrl("context-clusters", source => source.replace('from "./kdot-bridges";', `from "${kdotBridgesModuleUrl}";`));
const radarModuleUrl = await compileModuleUrl("noaa-radar");
const satelliteModuleUrl = await compileModuleUrl("noaa-satellite");
const lightningModuleUrl = await compileModuleUrl("lightning-data");
const performanceModuleUrl = await compileModuleUrl("map-performance");
const globeModuleUrl = await compileModuleUrl("globe-context");
const prismsModuleUrl = await compileModuleUrl("population-prisms");
const reviewedModuleUrl = await compileModuleUrl("reviewed-snapshot-layers", source => source.replaceAll('from "./map-keys";', `from "${mapKeysModuleUrl}";`));
const fireModuleUrl = await compileModuleUrl("fire-detection-style", source => source.replace('from "./map-performance";', `from "${performanceModuleUrl}";`).replace('from "./globe-context";', `from "${globeModuleUrl}";`).replace('from "./map-keys";', `from "${mapKeysModuleUrl}";`));
const compositionModuleUrl = `data:text/javascript;base64,${Buffer.from("export const balanceMapFills=()=>{}; export const balanceMapRasters=()=>{}; export const composeMapLayers=()=>{}; export const requestFillOpacity=()=>{}; export const requestRasterOpacity=()=>{};").toString("base64")}`;
const civicModuleUrl = await compileModuleUrl("civic-districts");
const deflockModuleUrl = await compileModuleUrl("deflock");
const official = await import(await compileModuleUrl("live-context", (source) => source.replace('from "./civic-districts";', `from "${civicModuleUrl}";`).replace('from "./deflock";', `from "${deflockModuleUrl}";`).replace('from "./aquifer-layers";', `from "${aquiferModuleUrl}";`).replace('from "./kansas-reference-layers";', `from "${referenceModuleUrl}";`)
  .replace('from "./kansas-discovery-layers";', `from "${discoveryModuleUrl}";`).replace('from "./kdot-bridges";', `from "${kdotBridgesModuleUrl}";`).replace('from "./wind-turbines";', `from "${turbinesModuleUrl}";`).replace('from "./context-clusters";', `from "${contextClustersModuleUrl}";`)
  .replace('from "./noaa-radar";', `from "${radarModuleUrl}";`)
  .replace('from "./noaa-satellite";', `from "${satelliteModuleUrl}";`)
  .replace('from "./lightning-data";', `from "${lightningModuleUrl}";`)
  .replace('from "./map-performance";', `from "${performanceModuleUrl}";`)
  .replace('from "./map-layer-composition";', `from "${compositionModuleUrl}";`)
  .replace('from "./globe-context";', `from "${globeModuleUrl}";`)
  .replace('from "./fire-detection-style";', `from "${fireModuleUrl}";`)
  .replace('from "./population-prisms";', `from "${prismsModuleUrl}";`)
  .replace('from "./reviewed-snapshot-layers";', `from "${reviewedModuleUrl}";`)
  .replace('from "./map-keys";', `from "${mapKeysModuleUrl}";`)
  .replace('from "./hd-rasters";', `from "${hdModuleUrl}";`)));

const feature = (fid, title, year) => ({
  type: "Feature",
  id: fid,
  properties: { fid, title, year },
  geometry: { type: "Point", coordinates: [-98, 38] },
});

const layer = (id, domain, mode, years) => ({
  id,
  title: id,
  domain,
  temporal: { field: "year", mode, years, label: `${id} time` },
  data: { type: "FeatureCollection", features: years.map((year) => feature(`${id}-${year}`, `${id} ${year}`, year)) },
});

const exactA = layer("weather", "Atmosphere", "exact", [2022, 2024, 2026]);
const exactB = layer("fire", "Fire", "exact", [2024, 2026]);
const through = layer("history", "History", "through", [1885, 1910]);
const layers = [exactA, exactB, through];
const atlas = [1885, 1910, 1950, 2022, 2024, 2026];

test("every calendar year from 1800 has a selectable frame without inventing records", () => {
  // Direct module imports use the deterministic fallback in build-clock.ts.
  const latest = official.OFFICIAL_CONTEXT_PRESENT_FRAME;
  assert.equal(latest, 2026);
  assert.equal(atlasData.TIME_STEPS.at(-1), latest);
  for (let year = 1800; year <= latest; year += 1) assert.ok(atlasData.TIME_STEPS.includes(year), `missing ${year}`);
  const sequence = temporal.buildTemporalSequence([exactA], atlasData.TIME_STEPS, 2022, 2026, "regular-calendar");
  assert.deepEqual(sequence, [2022, 2023, 2024, 2025, 2026]);
  assert.equal(temporal.temporalRecordsForQuery([exactA], temporal.buildTemporalQuery("snapshot", 2025, 2022, 2026, sequence), true).length, 0);
});

test("a new build advances the calendar without changing the previous build", async () => {
  for (const year of [2026, 2027]) {
    const { TIME_STEPS } = await import(await compileModuleUrl("explorer-data", undefined, year));
    assert.equal(TIME_STEPS.at(-1), year);
    assert.deepEqual(TIME_STEPS.filter(step => step >= 1800), Array.from({ length: year - 1799 }, (_, index) => 1800 + index));
    assert.equal(TIME_STEPS.includes(year + 1), false);
  }
});

test("Airflow stays external forecast context and is held outside the present atlas frame", () => {
  const wind = official.OFFICIAL_CONTEXT_BY_ID["nws-forecast-wind"];
  assert.equal(wind.domain, "Atmosphere");
  assert.equal(wind.evidenceRole, "EXTERNAL_CONTEXT_ONLY");
  assert.equal(wind.defaultVisibility, false);
  assert.equal(wind.kind, "MODEL_CANVAS");
  assert.deepEqual(wind.layerIds, []);
  assert.equal(wind.mapUrl, undefined);
  assert.match(wind.organization, /GFS/);
  assert.deepEqual(official.OFFICIAL_CONTEXT_TEMPORAL_SUPPORT[wind.id].supportedFrames, [2026]);
});

test("event stepping uses only bounded layer event dates plus bounded endpoints", () => {
  assert.deepEqual(
    temporal.buildTemporalSequence(layers, atlas, 1900, 2025, "available-events"),
    [1900, 1910, 2022, 2024, 2025],
  );
  assert.deepEqual(
    temporal.buildTemporalSequence(layers, atlas, 1900, 2025, "regular-calendar"),
    [1910, 1950, 2022, 2024],
  );
  assert.deepEqual(
    temporal.buildTemporalSequence([layer("new-feed", "Water", "exact", [2023])], atlas, 2022, 2024, "available-events"),
    [2022, 2023, 2024],
  );
  assert.deepEqual(
    temporal.buildTemporalSequence(layers, atlas, 2000, 2000, "regular-calendar"),
    [2000],
  );
});

test("moving windows and accumulation use explicit intervals without interpolation", () => {
  const sequence = [2022, 2024, 2026];
  const windowQuery = temporal.buildTemporalQuery("moving-window", 2026, 2022, 2026, sequence, 2);
  assert.equal(windowQuery.windowStart, 2024);
  assert.deepEqual(
    temporal.temporalRecordsForQuery([exactA], windowQuery, true).map((record) => record.year),
    [2024, 2026],
  );

  const offSequenceQuery = temporal.buildTemporalQuery("moving-window", 2025, 2022, 2026, sequence, 2);
  assert.equal(offSequenceQuery.windowStart, 2022);
  assert.equal(offSequenceQuery.frame, 2025);

  const outsideRangeQuery = temporal.buildTemporalQuery("snapshot", 2026, 1885, 1910, [1885, 1910]);
  assert.equal(outsideRangeQuery.frame, 2026);
  assert.equal(outsideRangeQuery.rangeEnd, 2026);

  const accumulationQuery = temporal.buildTemporalQuery("accumulation", 2026, 2024, 2026, sequence, 3);
  assert.deepEqual(
    temporal.temporalRecordsForQuery(layers, accumulationQuery, true).map((record) => record.year).sort(),
    [2024, 2024, 2026, 2026],
  );
});

test("frame summaries expose entered, exited, and cross-domain co-presence", () => {
  const prior = temporal.buildTemporalQuery("snapshot", 2022, 2022, 2026, [2022, 2024, 2026]);
  const current = temporal.buildTemporalQuery("snapshot", 2024, 2022, 2026, [2022, 2024, 2026]);
  const summary = temporal.buildTemporalFrameSummary(layers, current, prior);

  assert.equal(summary.entered.length, 2);
  assert.equal(summary.exited.length, 1);
  assert.equal(summary.activeDomainCount, 3);
  assert.equal(summary.domainPairs.some((pair) => pair.id === "Atmosphere::Fire"), true);
});

test("playback obeys direction and explicit stop or loop boundaries", () => {
  const sequence = [1910, 2022, 2024];
  assert.equal(temporal.nextTemporalFrame(sequence, 1910, "forward", "stop"), 2022);
  assert.equal(temporal.nextTemporalFrame(sequence, 2024, "forward", "stop"), null);
  assert.equal(temporal.nextTemporalFrame(sequence, 2024, "forward", "loop"), 1910);
  assert.equal(temporal.nextTemporalFrame(sequence, 1910, "reverse", "loop"), 2024);
  assert.equal(temporal.nextTemporalFrame(sequence, 2023, "forward", "stop"), 2024);
  assert.equal(temporal.nextTemporalFrame(sequence, 2023, "reverse", "stop"), 2022);
  assert.equal(temporal.nearestTemporalFrame(sequence, 2023), 2022);
});

test("operational context fails closed outside the present frame while static climatology remains historical", () => {
  const selected = Object.fromEntries(official.OFFICIAL_CONTEXT_SOURCES.map((source) => [source.id, true]));
  const historic = official.officialContextVisibilityForFrame(selected, 1910);
  assert.equal(historic["nasa-lightning-climatology"], true);
  assert.equal(Object.entries(historic).filter(([id]) => id !== "nasa-lightning-climatology").every(([, value]) => value === false), true);
  assert.equal(Object.values(official.officialContextVisibilityForFrame(selected, official.OFFICIAL_CONTEXT_PRESENT_FRAME)).every((value) => value === true), true);
  const staleBuild = official.officialContextVisibilityForFrame(selected, official.OFFICIAL_CONTEXT_PRESENT_FRAME, false);
  assert.equal(staleBuild["nasa-lightning-climatology"], true);
  assert.equal(Object.entries(staleBuild).filter(([id]) => id !== "nasa-lightning-climatology").every(([, value]) => value === false), true);
});
