import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../app/noaa-satellite.ts", import.meta.url), "utf8");
const javascript = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const satellite = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);
const asModuleUrl = (source, fileName) => `data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }, fileName }).outputText).toString("base64")}`;
const retrievedAt = "2026-09-23T23:50:00.000Z";
const frame = (objectid, name, start, end) => ({ attributes: { objectid, name, start_time: Date.parse(start), end_time: Date.parse(end) } });

test("NOAA frame catalog retains exact provider times and locks tile URL to a raster ID", () => {
  const manifest = satellite.buildNoaaSatelliteManifest({ features: [
    frame(2, "ABIGC.10-minute.20260923_2340.color", "2026-09-23T23:30:00Z", "2026-09-23T23:39:00Z"),
    frame(1, "ABIGC.10-minute.20260923_2320.color", "2026-09-23T23:10:00Z", "2026-09-23T23:19:00Z"),
  ] }, retrievedAt);
  assert.equal(manifest.freshness, "current");
  assert.equal(manifest.product, "geocolor");
  assert.deepEqual(manifest.frames.map((item) => item.objectId), [1, 2]);
  assert.equal(satellite.isNoaaSatelliteManifest(manifest), true);
  assert.match(decodeURIComponent(satellite.noaaSatelliteTileUrl(manifest.frames[1])), /"mosaicMethod":"esriMosaicLockRaster","lockRasterIds":\[2\]/);
});

test("dated NOAA nowCOAST visible imagery is explicitly labeled when GeoColor is unavailable", () => {
  const xml = '<WMS_Capabilities><Layer><Name>goes_visible_imagery</Name><Dimension name="time" default="2026-09-23T23:45:00.000Z" units="ISO8601">2026-09-23T23:40:00.000Z,2026-09-23T23:45:00.000Z</Dimension></Layer></WMS_Capabilities>';
  const manifest = satellite.buildNoaaVisibleManifest(xml, retrievedAt);
  assert.equal(manifest.product, "visible");
  assert.equal(manifest.kind, "noaa-goes-visible-frames");
  assert.equal(manifest.frames.length, 2);
  assert.equal(satellite.isNoaaSatelliteManifest(manifest), true);
  assert.match(manifest.limitation, /not GeoColor/);
  assert.match(satellite.noaaSatelliteTileUrl(manifest.frames[1]), /layers=goes_visible_imagery/);
  assert.match(decodeURIComponent(satellite.noaaSatelliteTileUrl(manifest.frames[1])), /time=2026-09-23T23:45:00.000Z/);
  assert.throws(() => satellite.buildNoaaVisibleManifest(xml.replaceAll("2026-09-23T23:45:00.000Z", "latest"), retrievedAt));
});

test("the frames API uses only the fixed dated NOAA fallback when GeoColor fails", async () => {
  const routeSource = await readFile(new URL("../app/api/noaa-satellite/frames/route.ts", import.meta.url), "utf8");
  const boundedSource = await readFile(new URL("../app/bounded-json.ts", import.meta.url), "utf8");
  const nextStub = 'export const NextResponse = { json: (value, options) => Response.json(value, options) };';
  const routeUrl = asModuleUrl(routeSource
    .replace('"../../../bounded-json"', `"${asModuleUrl(boundedSource, "bounded-json.ts")}"`)
    .replace('"../../../noaa-satellite"', `"${asModuleUrl(source, "noaa-satellite.ts")}"`)
    .replace('"next/server"', `"data:text/javascript,${encodeURIComponent(nextStub)}"`), "noaa-satellite-route.ts");
  const { GET } = await import(routeUrl);
  const originalFetch = globalThis.fetch;
  const recent = new Date(Date.now() - 5 * 60_000).toISOString();
  const xml = `<WMS_Capabilities><Layer><Name>goes_visible_imagery</Name><Dimension name="time">${recent}</Dimension></Layer></WMS_Capabilities>`;
  const origins = [];
  globalThis.fetch = async (url, options) => {
    origins.push(String(url));
    assert.equal(options.redirect, "manual");
    if (origins.length === 2) assert.match(options.headers["User-Agent"], /^KansasFrontierMatrixExplorer\//);
    return origins.length === 1 ? new Response("Unavailable", { status: 503 }) : new Response(xml, { headers: { "content-type": "text/xml" } });
  };
  try {
    const response = await GET();
    assert.equal(response.status, 200);
    const manifest = await response.json();
    assert.equal(manifest.product, "visible");
    assert.equal(satellite.isNoaaSatelliteManifest(manifest), true);
    assert.equal(origins.length, 2);
    assert.ok(origins[0].startsWith(satellite.NOAA_SATELLITE_SERVICE_URL));
    assert.equal(origins[1], satellite.NOAA_SATELLITE_VISIBLE_CAPABILITIES_URL);
    globalThis.fetch = async () => new Response("Unavailable", { status: 503 });
    const unavailable = await GET();
    assert.equal(unavailable.status, 502);
    assert.equal((await unavailable.json()).state, "error");
  } finally { globalThis.fetch = originalFetch; }
});

test("malformed or stale satellite catalogs stay explicit", () => {
  const stale = satellite.buildNoaaSatelliteManifest({ features: [frame(1, "ABIGC.10-minute.20260923_1900.color", "2026-09-23T18:50:00Z", "2026-09-23T18:59:00Z")] }, retrievedAt);
  assert.equal(stale.freshness, "delayed");
  assert.throws(() => satellite.buildNoaaSatelliteManifest({ features: [frame(1, "wrong", "2026-09-23T23:30:00Z", "2026-09-23T23:39:00Z")] }, retrievedAt));
  assert.throws(() => satellite.noaaSatelliteTileUrl({ kind: "geocolor", objectId: 0, observedAt: retrievedAt, validThrough: retrievedAt }));
  assert.equal(satellite.isNoaaSatelliteManifest({ ...stale, frames: [{ ...stale.frames[0], objectId: -1 }] }), false);
});

test("satellite tiles carry twice the pixels on high-DPI screens, for both GeoColor and visible frames", () => {
  const geocolor = { kind: "geocolor", objectId: 7, observedAt: "2026-09-23T23:30:00.000Z", validThrough: "2026-09-23T23:39:00.000Z" };
  const visible = { kind: "visible", observedAt: "2026-09-23T23:45:00.000Z", validThrough: null };
  assert.match(satellite.noaaSatelliteTileUrl(geocolor), /size=256%2C256/);
  assert.match(satellite.noaaSatelliteTileUrl(geocolor, 1.25), /size=256%2C256/);
  assert.match(satellite.noaaSatelliteTileUrl(geocolor, 2), /size=512%2C512/);
  assert.match(satellite.noaaSatelliteTileUrl(visible), /width=256&height=256/);
  assert.match(satellite.noaaSatelliteTileUrl(visible, 2), /width=512&height=512/);
});

for (const [product, name] of [["infrared", "ABI13"], ["water-vapor", "ABI10"]]) {
  test(`${product} keeps its own dated raster and cannot be relabeled GeoColor`, () => {
    const payload = { features: [frame(42, `${name}.10-minute.20260923_2340`, "2026-09-23T23:30:00Z", "2026-09-23T23:39:00Z")] };
    const manifest = satellite.buildNoaaSatelliteManifest(payload, retrievedAt, product);
    assert.equal(manifest.product, product);
    assert.equal(satellite.isNoaaSatelliteManifest(manifest), true);
    const url = new URL(satellite.noaaSatelliteTileUrl(manifest.frames[0]));
    assert.ok(url.href.startsWith(satellite.NOAA_SATELLITE_PRODUCTS[product].serviceUrl));
    assert.equal(JSON.parse(url.searchParams.get("mosaicRule")).lockRasterIds[0], 42);
    assert.throws(() => satellite.buildNoaaSatelliteManifest(payload, retrievedAt, "geocolor"));
    assert.equal(satellite.isNoaaSatelliteManifest({ ...manifest, source: satellite.NOAA_SATELLITE_SERVICE_URL }), false);
    assert.equal(satellite.isNoaaSatelliteManifest({ ...manifest, frames: [{ ...manifest.frames[0], kind: "geocolor" }] }), false);
  });
}

test("true color uses NOAA's official cache and never invents an observation date from the raw catalog", () => {
  const metadata = { name: "TRUE/TRUE_current", tileInfo: { rows: 256, cols: 256, spatialReference: { wkid: 102100, latestWkid: 3857 } } };
  const manifest = satellite.buildNoaaSatelliteManifest(metadata, retrievedAt, "true-color");
  assert.equal(manifest.freshness, "unknown");
  assert.equal(manifest.latestAgeSeconds, null);
  assert.equal(satellite.isNoaaSatelliteManifest(manifest), true);
  assert.equal(manifest.frames[0].observedAt, null);
  assert.equal(satellite.noaaSatelliteObservationLabel(manifest.frames[0]), "Daily composite · image date unavailable");
  assert.match(manifest.limitation, /Catalog raster dates do not verify cached-image dates/);
  assert.match(satellite.noaaSatelliteTileUrl(manifest.frames[0]), /TRUE_current\/ImageServer\/tile\/\{z\}\/\{y\}\/\{x\}/);
  assert.throws(() => satellite.buildNoaaSatelliteManifest({ features: [{ attributes: { objectid: 1, name: "TRUE.daily.20240624.color" } }] }, retrievedAt, "true-color"));
  assert.throws(() => satellite.buildNoaaSatelliteManifest({ ...metadata, tileInfo: {} }, retrievedAt, "true-color"));
  assert.equal(satellite.isNoaaSatelliteManifest({ ...manifest, frames: [{ ...manifest.frames[0], observedAt: retrievedAt }] }), false);
  assert.equal(satellite.isNoaaSatelliteManifest({ ...manifest, freshness: "current" }), false);
  assert.throws(() => satellite.noaaSatelliteTileUrl({ ...manifest.frames[0], observedAt: retrievedAt }));
});

test("product API rejects unknown products and never substitutes visible imagery for infrared, water vapor or true color", async () => {
  const routeSource = await readFile(new URL("../app/api/noaa-satellite/frames/route.ts", import.meta.url), "utf8");
  const boundedSource = await readFile(new URL("../app/bounded-json.ts", import.meta.url), "utf8");
  const routeUrl = asModuleUrl(routeSource
    .replace('"../../../bounded-json"', `"${asModuleUrl(boundedSource, "bounded-json.ts")}"`)
    .replace('"../../../noaa-satellite"', `"${asModuleUrl(source, "noaa-satellite.ts")}"`)
    .replace('"next/server"', `"data:text/javascript,${encodeURIComponent('export const NextResponse = { json: (value, options) => Response.json(value, options) };')}"`), "route.ts");
  const { GET } = await import(routeUrl);
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async url => { requests.push(new URL(url)); return new Response("Unavailable", { status: 503 }); };
  try {
    for (const invalid of ["visible", "__proto__", "https://example.com", ""]) {
      assert.equal((await GET(new Request(`https://kfm.test/api/noaa-satellite/frames?product=${encodeURIComponent(invalid)}`))).status, 400);
    }
    assert.equal(requests.length, 0);
    for (const product of ["infrared", "water-vapor", "true-color"]) {
      const response = await GET(new Request(`https://kfm.test${satellite.noaaSatelliteFramesPath(product)}`));
      assert.equal(response.status, 502);
      assert.match((await response.json()).message, /no other product or undated image/);
      const url = requests.at(-1);
      assert.ok(url.href.startsWith(satellite.NOAA_SATELLITE_PRODUCTS[product].serviceUrl));
      assert.equal(url.searchParams.has("time"), product !== "true-color");
    }
    assert.equal(requests.length, 3, "one fixed upstream per requested product; no cross-product fallback");
  } finally { globalThis.fetch = originalFetch; }
});
