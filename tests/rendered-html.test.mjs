import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import typescriptCompiler from "typescript";

const buildClockSource = await readFile(new URL("../app/build-clock.ts", import.meta.url), "utf8");
const buildClockJavascript = typescriptCompiler.transpileModule(buildClockSource, {
  compilerOptions: { module: typescriptCompiler.ModuleKind.ESNext, target: typescriptCompiler.ScriptTarget.ES2022 },
  fileName: "build-clock.ts",
}).outputText;
const buildClockUrl = `data:text/javascript;base64,${Buffer.from(buildClockJavascript).toString("base64")}`;
const withBuildClock = (source) => source.replace('from "./build-clock";', `from "${buildClockUrl}";`);

// Accept additional/reordered CSS classes, but never a substring of a token.
// Works on literal JSX className attributes and on the emitted HTML classes.
function classPosition(markup, token) {
  return [...markup.matchAll(/\b(?:className|class)="([^"]*)"/g)]
    .find((match) => match[1].split(/[\t\n\f\r ]+/).includes(token))?.index ?? -1;
}

function assertHeaderWorkflowOrder(markup) {
  const topbar = classPosition(markup, "topbar");
  const headerStart = topbar < 0 ? -1 : markup.lastIndexOf("<header", topbar);
  const headerEnd = markup.indexOf("</header>", headerStart);
  const mapControls = classPosition(markup, "map-chrome-dock");
  assert.ok(headerStart >= 0 && headerEnd > headerStart, "global header must exist");
  assert.ok(mapControls > headerStart && mapControls < headerEnd, "map controls must share the global header");
  for (const [name, token] of [["Find", "atlas-scope-control"], ["Ask", "welcome-ai-entry"]]) {
    const entry = classPosition(markup, token);
    assert.ok(entry > headerStart && entry < mapControls, `${name} must precede map actions in DOM order`);
  }
}

test("header workflow order accepts class tokens and rejects missing or misplaced entries", () => {
  const find = '<button class="welcome-header-find atlas-scope-control extra">Find a county or place</button>';
  const ask = '<button class="extra welcome-ai-entry">Ask AI</button>';
  const controls = '<nav class="extra map-chrome-dock">Map controls</nav>';
  const header = (content) => `<header class="topbar">${content}</header>`;
  const valid = header(find + ask + controls);
  assertHeaderWorkflowOrder(valid);
  assertHeaderWorkflowOrder('<header class="unrelated">Other panel</header>' + valid);
  assertHeaderWorkflowOrder(valid.replaceAll('class=', 'className='));
  assertHeaderWorkflowOrder(valid.replace(" atlas-scope-control ", "\t atlas-scope-control\n "));
  for (const entry of [find, ask, controls]) {
    assert.throws(() => assertHeaderWorkflowOrder(valid.replace(entry, "")));
  }
  for (const token of ["atlas-scope-control", "welcome-ai-entry", "map-chrome-dock"]) {
    assert.throws(() => assertHeaderWorkflowOrder(valid.replace(token, `${token}-lookalike`)));
  }
  assert.throws(() => assertHeaderWorkflowOrder(header(ask + controls + find)), /Find must precede/);
  assert.throws(() => assertHeaderWorkflowOrder(header(find + controls + ask)), /Ask must precede/);
  assert.throws(() => assertHeaderWorkflowOrder(find + header(ask + controls)), /Find must precede/);
  assert.throws(() => assertHeaderWorkflowOrder(ask + header(find + controls)), /Ask must precede/);
  assert.throws(() => assertHeaderWorkflowOrder(header(find + ask) + controls), /map controls must share/);
});

test("renders the map-first Kansas explorer shell", async () => {
  const handlerUrl = new URL("../dist/server/index.js", import.meta.url);
  handlerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: handler } = await import(handlerUrl.href);

  const response = await handler(new Request("http://localhost/", {
    headers: { accept: "text/html", "x-forwarded-host": "untrusted.example", "x-forwarded-proto": "http" },
  }));

  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /^text\/html\b/i,
  );
  const html = await response.text();
  const preloads = [...html.matchAll(/<link\b[^>]*>/g)]
    .map(([link]) => link)
    .filter(link => link.includes('rel="modulepreload"'));
  assert.ok(!preloads.some(link => /\/assets\/field-decision-tools-(?!loader-)[^"]+\.js/.test(link)),
    "Explorer startup leaves the farm planning implementation for Agriculture tools");
  assert.ok(!preloads.some(link => /\/assets\/(?:report-story-workspaces-|scientific-report-)[^"]+\.js/.test(link)),
    "Explorer startup leaves the editors and report renderer for Reports and Stories");
  assertHeaderWorkflowOrder(html);
  assert.match(html, /https:\/\/kansasfrontiermatrix\.com\/og-guided\.png/);
  assert.doesNotMatch(html, /untrusted\.example/);
  // Icons stay on this deployment; only social-card images use the canonical host.
  assert.match(html, /<link rel="icon" href="\/favicon\.svg" type="image\/svg\+xml"\/>/);
  assert.match(html, /<link rel="shortcut icon" href="\/favicon\.ico"\/>/);
  assert.doesNotMatch(html, /<link[^>]*rel="(?:shortcut )?icon"[^>]*href="https?:/);
  assert.match(html, /Kansas Frontier Matrix Explorer/i);
  const buildYear = Math.max(2026, new Date().getUTCFullYear());
  assert.match(html, new RegExp(`Map time · <strong>${buildYear}</strong>`));
  assert.match(html, /Layer Catalog/i);
  assert.match(html, /MapLibre/i);
  assert.match(html, /Reports/i);
  assert.match(html, /Browse/i);
  assert.match(html, /NASA THERMAL CONTEXT · NOT KFM EVIDENCE/);
  assert.match(html, /Provider-default daily raster; its exact UTC image date is unresolved/);
  assert.match(html, /One checked UTC image day; each returned point keeps its own acquisition time/);
  assert.doesNotMatch(html, /id="earth-engine-context-controls"|Installed Earth Engine snapshots are visual display context, not KFM evidence/);
  assert.match(html, /<nav[^>]+aria-label="Layer views"/);
  for (const label of ["Browse", "On map", "Imagery"]) assert.ok(html.includes(label), `Missing layer view: ${label}`);
  assert.match(html, /<select[^>]+aria-label="Layer topic"/);
  for (const label of ["Water &amp; watersheds", "Terrain &amp; elevation", "Weather &amp; climate", "Hazards &amp; disasters", "Places &amp; boundaries", "Agriculture &amp; soils", "Transportation &amp; movement", "Aquifers &amp; groundwater"]) assert.ok(html.includes(`>${label}</option>`), `Missing discoverable topic: ${label}`);
  for (const label of ["Full archive → latest", "KDOT Kansas Bridges · historic designation", "KDOT Kansas Bridges · recorded closed", "KDOT Kansas historical roads · 1918", "BLM Kansas oil and gas leases · authorized", "BLM Kansas oil and gas leases · closed", "KDOT Kansas roads and highways", "KDOT Kansas active railroads", "KDOT Kansas abandoned railroads", "FEMA Kansas mapped flood hazard zones"]) assert.ok(html.includes(label), `Missing discoverable layer control: ${label}`);
  assert.doesNotMatch(html, /Hydrology context<|Watershed &amp; storage context<|demonstration · selected/i);
  assert.match(html, /<button[^>]+class="status-header-action"[^>]*aria-haspopup="dialog"[^>]*aria-expanded="false"/);
  assert.doesNotMatch(html, /id="repository-briefing"|Inspect KFM boundaries|Grounded changes, not release claims/,
    "the closed Status briefing is absent from the initial HTML and hydration response");
});

test("centers the primary workflow on map-scoped custom reports", async () => {
  const source = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const mapInterface = await readFile(new URL("../app/map-interface.ts", import.meta.url), "utf8");
  const about = await readFile(new URL("../app/about/page.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");

  assert.match(mapInterface, /"report"/);
  assert.match(source, /kfm-custom-map-report-v1/);
  assert.match(source, /report: "Build a report from the current map, time, layers, and selection\."/);
  assert.match(source, /Build from the map you are using/);
  assert.match(source, /Map extent/);
  assert.match(source, /Visible layers/);
  assert.match(source, /onClick=\{\(\) => downloadCustomReport\("html"\)\}>Download report \.html/);
  assert.match(source, /onClick=\{\(\) => downloadCustomReport\("json"\)\}>Report data \.json/);
  assert.match(source, /setReportLayerIds\(activeLayers\.map/);
  assert.match(source, /const \[leftOpen, setLeftOpen\] = useState\(false\)/);
  assert.match(source, /const \[leftPanelMode, setLeftPanelMode\] = useState<LeftPanelMode>\("layers"\)/);
  assert.match(source, /const KANSAS_VIEW: ViewState = \{ center: \[-98\.38, 38\.48\], zoom: 5\.45, bearing: 0, pitch: 0 \}/);
  assert.match(source, /const \[scenePreset, setScenePreset\] = useState<ScenePresetId>\("overview-2d"\)/);
  assert.match(source, /restoredScene[^\n]+\? restoredScene : "overview-2d"/);
  assert.match(source, /const defaultReportLayerIds = LAYER_REGISTRY\.filter\(\(layer\) => defaultVisibility\[layer\.id\]\)/);
  assert.match(about, /Start with a question, finish with a report/);
  assert.match(about, /What the labels mean/);
  assert.match(about, /className="kfm-look about-page"/);
  assert.match(css, /\.report-builder-grid/);
});

test("adds bounded smoke, water, elevation, tile, and scene navigation features", async () => {
  const ts = await import("typescript");
  const explorerSource = await readFile(new URL("../app/explorer-data.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const runtime = await readFile(new URL("../app/map-runtime.ts", import.meta.url), "utf8");
  const mapInterface = await readFile(new URL("../app/map-interface.ts", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const compiled = ts.transpileModule(withBuildClock(explorerSource), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: "explorer-data.ts",
  }).outputText;
  const explorer = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

  assert.equal(explorer.LAYER_REGISTRY.length, 0);
  assert.match(runtime, /setElevationExaggeration/);
  assert.match(runtime, /type: "color-relief"/);
  assert.match(runtime, /"color-relief-color"/);
  assert.match(runtime, /applySceneEnvironment/);
  assert.match(runtime, /setSky/);
  assert.match(runtime, /setLight/);
  assert.match(runtime, /lngLatToTile/);
  assert.match(page, /aria-label="Verified map representations"/);
  assert.match(page, /onClick=\{\(\) => chooseMapMenuRepresentation\("terrain"\)\}/);
  assert.match(page, /<summary>Terrain tools, sources &amp; rendering<\/summary>/);
  assert.match(page, /aria-label="Renderer capability status"/);
  assert.match(page, /HMS smoke · Shake stations · hazard overlays/);
  assert.match(page, /setVerticalFieldOfView/);
  assert.match(page, /Orbit started · drag, scroll or press a key to take back the camera/, "orbit announces how to interrupt the camera motion");
  assert.match(page, /External DEM; not KFM evidence/);
  assert.match(page, /new mapLibre\.NavigationControl/);
  assert.match(page, /new mapLibre\.FullscreenControl/);
  assert.match(page, /aria-label="Unified map controls"/);
  assert.match(page, /SOURCE CONNECTIONS/);
  assert.match(page, /querySourceFeatures/);
  assert.match(page, /params\.set\("scene"/);
  assert.match(page, /params\.set\("zscale"/);
  assert.match(page, /params\.set\("sky"/);
  assert.match(page, /params\.set\("fov"/);
  assert.match(mapInterface, /Terrain \+ hillshade[\s\S]*CONTEXT ONLY/);
  assert.match(page, /3D SOURCE LEDGER/);
  assert.match(page, /TERRAIN INVESTIGATION/);
  assert.match(page, /unexaggeratedTerrainElevation\(map, coordinate\)/);
  assert.match(page, /Renderer preview only—not analytical elevation or report evidence/);
  assert.match(css, /\.terrain-profile-preview/);
  assert.match(page, /TERRAIN SCENE PASSPORT/);
  assert.match(page, /TOPOGRAPHIC HEIGHT/);
  assert.match(page, /Provider heights only/);
  assert.match(page, /role="switch" aria-checked=\{structures3DEnabled\}/);
  assert.match(page, /className="official-context-catalog"/);
  assert.match(page, /className="official-context-row"/);
  assert.match(page, /Lock for report/);
  assert.match(page, /unexaggeratedTerrainElevation\(map, \[event\.lngLat\.lng, event\.lngLat\.lat\]\)/);
  assert.match(page, /colorRampMeters/);
  assert.match(page, /Vertical datum, analytical spacing, and KFM source admission are not asserted/);
  assert.match(css, /\.terrain-scene-passport/);
  assert.match(css, /\.scene-structures-control/);
  assert.match(page, /STRUCTURE_3D_SOURCE/);
  assert.match(runtime, /ACTIVE_TERRAIN_SOURCE/);
  assert.match(runtime, /LIBERTY_STRUCTURES_3D_LAYER_ID = "building-3d"/);
  assert.match(runtime, /layer\?\.type !== "fill-extrusion"/);
  assert.match(runtime, /neither duplicates the layer nor invents a client-side height/);
  assert.match(mapInterface, /Offline \/ PMTiles[\s\S]*HOLD/);
  assert.match(css, /\.scene-preset-grid/);
  assert.match(css, /\.renderer-capability-list/);
  assert.match(css, /\.source-connection-card/);
});

test("keeps representation switching atomic across 2D, terrain, and globe", async () => {
  const source = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(source, /map\?\.stop\(\)/);
  assert.match(source, /scenePresetRef\.current = nextScenePreset/);
  assert.match(source, /setTerrainPresentation\(map, false, 1\)[\s\S]+map\.setProjection[\s\S]+setTerrainPresentation\(map, true, verticalExaggerationRef\.current\)/);
  assert.match(source, /map\.triggerRepaint\(\)/);
});

test("adds a MapLibre area-of-interest workflow and browser-local camera history", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const runtime = await readFile(new URL("../app/map-runtime.ts", import.meta.url), "utf8");
  const mapInterface = await readFile(new URL("../app/map-interface.ts", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");

  assert.match(runtime, /kfm-analysis-area/);
  assert.match(runtime, /buildAnalysisAreaData/);
  assert.match(runtime, /updateAnalysisAreaSource/);
  assert.match(page, /"ANALYSIS_AREA"/);
  assert.match(page, /captureAnalysisArea/);
  assert.match(page, /Locked the current MapLibre viewport as the report area of interest/);
  assert.match(page, /params\.set\("aoi"/);
  assert.match(page, /cameraHistoryRef/);
  assert.match(page, /travelCameraHistory/);
  assert.match(page, /Previous view/);
  assert.match(page, /boxZoomEnd/);
  assert.match(page, /Capture report area/);
  assert.match(page, /Shift-drag locked a browser-local MapLibre report area/);
  assert.match(page, /compatible_record_count/);
  assert.match(css, /\.analysis-area-card/);
  assert.match(mapInterface, /Terrain \+ hillshade[\s\S]*CONTEXT ONLY/);
  assert.match(mapInterface, /Offline \/ PMTiles[\s\S]*HOLD/);
});

test("adds a no-upload KML and GeoJSON inspection preview without admission effects", async () => {
  const ts = await import("typescript");
  const importSource = await readFile(new URL("../app/import-preview.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const runtime = await readFile(new URL("../app/map-runtime.ts", import.meta.url), "utf8");
  const mapInterface = await readFile(new URL("../app/map-interface.ts", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const javascript = ts.transpileModule(importSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: "import-preview.ts",
  }).outputText;
  const imports = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);
  const preview = imports.buildLocalImportPreview({
    fileName: "test.geojson",
    fileSizeBytes: 480,
    inspectedAt: "2026-08-30T18:30:00.000Z",
    supportedBounds: { west: -104.8, south: 34.8, east: -92, north: 42.2 },
    text: JSON.stringify({
      type: "FeatureCollection",
      attribution: "Synthetic test fixture",
      features: [{
        type: "Feature",
        id: "preview-1",
        properties: { name: "Preview point", observed_time: "2026-08-30" },
        geometry: { type: "Point", coordinates: [-98.4, 38.5] },
      }],
    }),
  });

  assert.equal(preview.featureCount, 1);
  assert.equal(preview.coverage, "WITHIN_KANSAS_CONTEXT");
  assert.equal(preview.renderAllowed, true);
  assert.deepEqual(preview.temporalFields, ["observed_time"]);
  const previewAudit = imports.importPreviewAudit(preview);
  assert.equal(previewAudit.bounds, "WITHHELD_LOCAL_GEOMETRY");
  assert.doesNotMatch(JSON.stringify(previewAudit), /-98\.4|38\.5/);
  assert.equal(previewAudit.effects, "NO_UPLOAD_NO_EXACT_BOUNDS_NO_SOURCE_ADMISSION_NO_REPORT_DATA_NO_PUBLICATION");

  const invalidPreview = imports.buildLocalImportPreview({
    fileName: "invalid-structures.geojson",
    fileSizeBytes: 600,
    inspectedAt: "2026-08-31T05:30:00.000Z",
    supportedBounds: { west: -104.8, south: 34.8, east: -92, north: 42.2 },
    text: JSON.stringify({ type: "FeatureCollection", features: [
      { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [[-98, 38]] } },
      { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[-98, 38]] } },
      { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-99, 37], [-98, 37], [-98, 38], [-99, 38]]] } },
    ] }),
  });
  assert.equal(invalidPreview.featureCount, 0);
  assert.equal(invalidPreview.invalidFeatureCount, 3);
  assert.equal(invalidPreview.renderAllowed, false);

  const largeCoordinates = Array.from({ length: 150_000 }, (_, index) => [-98.5 + (index % 2) * 0.1, 38.5]);
  const largeText = JSON.stringify({ type: "MultiPoint", coordinates: largeCoordinates });
  assert.ok(Buffer.byteLength(largeText) < imports.IMPORT_PREVIEW_MAX_BYTES);
  const largePreview = imports.buildLocalImportPreview({
    fileName: "large.geojson",
    fileSizeBytes: Buffer.byteLength(largeText),
    inspectedAt: "2026-08-31T05:31:00.000Z",
    supportedBounds: { west: -104.8, south: 34.8, east: -92, north: 42.2 },
    text: largeText,
  });
  assert.deepEqual(largePreview.bounds, [-98.5, 38.5, -98.4, 38.5]);

  const kmlPreview = imports.buildLocalImportPreview({
    fileName: "local.kml",
    fileSizeBytes: 800,
    inspectedAt: "2026-08-31T05:32:00.000Z",
    supportedBounds: { west: -104.8, south: 34.8, east: -92, north: 42.2 },
    text: `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2" xmlns:atom="http://www.w3.org/2005/Atom"><Document><atom:author><atom:name>Synthetic fixture</atom:name></atom:author><NetworkLink><Link><href>https://example.invalid/held.kml</href></Link></NetworkLink><Placemark><name>Local point</name><description><![CDATA[<b>not HTML</b>]]></description><ExtendedData><SchemaData><SimpleData name="owner">Synthetic owner</SimpleData></SchemaData></ExtendedData><Point><coordinates>-98.4,38.5</coordinates></Point></Placemark></Document></kml>`,
  });
  assert.equal(kmlPreview.featureCount, 1);
  assert.equal(kmlPreview.unsupportedElementCount, 1);
  assert.equal(kmlPreview.externalReferenceCount, 1);
  assert.equal(kmlPreview.attribution, "Synthetic fixture");
  assert.deepEqual(kmlPreview.sensitivitySignals, ["owner"]);

  const disguisedGeometryPreview = imports.buildLocalImportPreview({
    fileName: "disguised-geometry.kml",
    fileSizeBytes: 700,
    inspectedAt: "2026-08-31T05:33:00.000Z",
    supportedBounds: { west: -104.8, south: 34.8, east: -92, north: 42.2 },
    text: `<?xml version="1.0"?><kml><Document><Placemark><name>No geometry</name><description><![CDATA[<Point><coordinates>-98.4,38.5</coordinates></Point>]]></description><!-- <LineString><coordinates>-99,38 -98,39</coordinates></LineString> --></Placemark></Document></kml>`,
  });
  assert.equal(disguisedGeometryPreview.featureCount, 0);
  assert.equal(disguisedGeometryPreview.bounds, null);
  assert.equal(disguisedGeometryPreview.renderAllowed, false);

  const malformedCoordinatePreview = imports.buildLocalImportPreview({
    fileName: "malformed-coordinates.kml",
    fileSizeBytes: 500,
    inspectedAt: "2026-08-31T05:34:00.000Z",
    supportedBounds: { west: -104.8, south: 34.8, east: -92, north: 42.2 },
    text: `<?xml version="1.0"?><kml><Document><Placemark><name>Broken line</name><LineString><coordinates>-99,38 malformed -98,39</coordinates></LineString></Placemark></Document></kml>`,
  });
  assert.equal(malformedCoordinatePreview.featureCount, 0);
  assert.equal(malformedCoordinatePreview.renderAllowed, false);

  assert.throws(() => imports.buildLocalImportPreview({
    fileName: "comment-spliced-tag.kml",
    fileSizeBytes: 420,
    inspectedAt: "2026-08-31T05:35:00.000Z",
    supportedBounds: { west: -104.8, south: 34.8, east: -92, north: 42.2 },
    text: `<?xml version="1.0"?><kml><Document><Placemark><name>Broken point</name><Poi<!-- synthetic separator -->nt><coordinates>-98.4,38.5</coordinates></Point></Placemark></Document></kml>`,
  }), /outside tag markup/);

  assert.match(importSource, /kmlMarkupForInspection/);
  assert.match(importSource, /positions\.some\(\(position\) => position === null\)/);
  assert.match(importSource, /KML/);
  assert.match(importSource, /NetworkLink/);
  assert.doesNotMatch(importSource, /DOMParser|Math\.min\(\.\.\.positions/);
  assert.match(page, /LOCAL IMPORT PREVIEW/);
  assert.match(page, /Temporary Places, KFM-style/);
  assert.match(page, /accept="\.kml,\.geojson,\.json/);
  assert.match(page, /importInspectionGenerationRef/);
  assert.match(page, /inspectionGeneration !== importInspectionGenerationRef\.current/);
  assert.match(page, /locationDerivedViewRef\.current = true;\s*setLocationCameraRedacted\(true\)/);
  assert.match(page, /const redactWorkspaceCamera = locationCameraRedacted \|\| locationDerivedViewRef\.current/);
  assert.match(page, /updateImportPreviewSource/);
  assert.match(runtime, /kfm-import-preview/);
  assert.match(mapInterface, /External data admission[\s\S]*HOLD/);
  assert.match(css, /\.import-dropzone/);
  assert.match(css, /\.import-check-list/);
});

test("retired demonstration layers stay out of the catalog and temporal comparison keeps its scope", async () => {
  const explorerSource = await readFile(new URL("../app/explorer-data.ts", import.meta.url), "utf8");
  const temporalSource = await readFile(new URL("../app/temporal-comparison.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const mapInterface = await readFile(new URL("../app/map-interface.ts", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");

  assert.doesNotMatch(explorerSource, /Kansas demonstration extent|id: "kansas-extent"/);
  assert.doesNotMatch(mapInterface, /county-starter-points|kansas-extent/);
  assert.doesNotMatch(page, /COUNTY_STARTER_LAYER|county-starter-slice/);
  assert.match(page, /TIME A \/ TIME B CATALOG AVAILABILITY/);
  assert.match(page, /matchesReportRecord/);
  assert.match(page, /params\.set\("times"/);
  assert.match(temporalSource, /CATALOG_AVAILABILITY_NOT_OBSERVED_CHANGE/);
  assert.match(temporalSource, /recordFilter/);
  assert.match(mapInterface, /Repository Sites consumer[\s\S]*NULL RUNTIME \/ HOLD/);
  assert.match(css, /\.temporal-compare-lab/);
});

test("uses the existing social card with canonical registered-origin metadata", async () => {
  const layout = await readFile(new URL("../app/layout.tsx", import.meta.url), "utf8");
  const socialCard = await readFile(new URL("../public/og-guided.png", import.meta.url));

  assert.doesNotMatch(layout, /x-forwarded-host/);
  assert.match(layout, /new URL\(PUBLIC_SITE_ORIGIN\)/);
  assert.match(layout, /new URL\("\/og-guided\.png", metadataBase\)/);
  assert.match(layout, /real MapLibre Kansas vector context/);
  assert.ok(socialCard.byteLength > 100_000);
});

test("keeps Focus Mode fail closed and share state complete", async () => {
  const source = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const focus = await readFile(new URL("../app/focus-mode.ts", import.meta.url), "utf8");

  assert.match(source, /focusResultForState/);
  assert.match(focus, /GEOMETRY_IS_NOT_EVIDENCE/);
  assert.match(focus, /TIME_SCOPE_MISMATCH/);
  assert.match(source, /Outcomes cannot be manually overridden/);
  assert.match(source, /kfm-focus-session-receipt-v1/);
  assert.match(source, /Apply explicit change/);
  assert.match(source, /context_is_evidence: false/);
  assert.match(source, /aria-controls={`drawer-panel-/);
  assert.doesNotMatch(source, /setFocusScenario|className="focus-scenarios"/);
  assert.match(source, /params\.set\("proj", projection\)/);
  assert.match(source, /params\.set\("order", layerOrder\.join\(","\)\)/);
  assert.match(source, /params\.set\("focusStage", focusStage\)/);
  assert.match(source, /params\.set\("focusIntent", focusIntent\)/);
  assert.match(source, /params\.set\("ws", currentWorkspace\)/);
  assert.match(source, /params\.get\("privacy"\) === "location-camera-redacted"/);
  assert.match(source, /window\.addEventListener\("popstate", handlePopState\)/);
  assert.match(source, /WebGL2 is unavailable in this browser/);
  assert.match(source, /const restoringGlobe = params\.get\("proj"\) === "globe"/);
  assert.match(source, /clamp\(parseNumber\(params\.get\("z"\), KANSAS_VIEW\.zoom\), restoringGlobe \? 0 : 4, TERRAIN_DETAIL_MAX_ZOOM\)/);
  assert.match(source, /value === null \|\| value\.trim\(\) === ""/);
  assert.match(source, /params\.has\("l"\)/);
  assert.match(source, /LAYER_REGISTRY\.map\(\(layer\) => `\$\{layer\.id\}:\$\{\(opacity/);
  assert.match(source, /const params = buildExplorerParams\(\)/);
  assert.doesNotMatch(source, /window\.history\.pushState/);
});

test("adds device-local Places trails and focused map controls", async () => {
  const ts = await import("typescript");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const placesSource = await readFile(new URL("../app/places-trail.ts", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const javascript = ts.transpileModule(placesSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: "places-trail.ts",
  }).outputText;
  const places = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);

  assert.match(page, /leftPanelMode !== "places"/);
  assert.match(page, /className=\{`place-trail-list \$\{[^}]+\}`\} aria-label="Saved investigation places"/);
  assert.doesNotMatch(page, /MAP WORKBENCH|Map Workbench|map-tool-group-workbench|secondary-tools|More map tools/);
  assert.match(page, /<ExplorerControlsNavigation value=\{mapUtilityView\}/);
  assert.match(await readFile(new URL("../app/explorer-controls-navigation.tsx", import.meta.url), "utf8"), /Advanced tools/);
  assert.doesNotMatch(await readFile(new URL("../app/explorer-controls-navigation.tsx", import.meta.url), "utf8"), /\["localAtlas", "Local atlas"\]/);
  assert.match(page, /onClick=\{clearSelection\} disabled=\{!selected\}>Clear selection/);
  assert.match(page, /mapUtilityView === "import"/);
  assert.match(page, /onClick=\{openMapSettings\}>Style/);
  assert.match(page, /Google Earth–inspired, KFM-governed/);
  assert.match(page, /locationCameraRedacted \|\| locationDerivedViewRef\.current/);
  assert.match(css, /\.place-trail-list/);
  assert.match(css, /\.catalog-group-heading/);

  const stops = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.deepEqual(places.reorderPlaceStops(stops, "b", -1).map((stop) => stop.id), ["b", "a", "c"]);
  assert.deepEqual(places.reorderPlaceStops(stops, "a", -1).map((stop) => stop.id), ["a", "b", "c"]);
  assert.equal(places.nextPlaceStopIndex(3, 2, 1), 0);
  assert.equal(places.nextPlaceStopIndex(3, 0, -1), 2);
  assert.equal(places.normalizePlaceStopName("  Flint   Hills  ", 1), "Flint Hills");
  assert.equal(places.normalizePlaceStopName("", 2), "Kansas place 2");
});

test("resolves Focus outcomes and temporal scope with fail-closed precedence", async () => {
  const ts = await import("typescript");
  const source = await readFile(new URL("../app/focus-mode.ts", import.meta.url), "utf8");
  const javascript = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: "focus-mode.ts",
  }).outputText;
  const focus = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);

  const expected = {
    ANSWER: "ANSWER",
    CORRECTED: "ANSWER",
    MISSING_EVIDENCE: "ABSTAIN",
    SOURCE_STALE: "ABSTAIN",
    GENERALIZED_GEOMETRY: "ABSTAIN",
    SUPERSEDED: "ABSTAIN",
    DENIED_BY_POLICY: "DENY",
    RESTRICTED_ACCESS: "DENY",
    ERROR: "ERROR",
  };
  for (const [state, outcome] of Object.entries(expected)) {
    assert.equal(focus.focusResultForState(state, false).outcome, outcome, state);
  }

  assert.equal(focus.focusResultForState("ANSWER", true).code, "TIME_SCOPE_MISMATCH");
  assert.equal(focus.focusResultForState("DENIED_BY_POLICY", true).outcome, "DENY");
  assert.equal(focus.focusResultForState("ERROR", true).outcome, "ERROR");
  assert.equal(focus.isFeatureTimeMismatch({ mode: "exact" }, 2026, 2024), true);
  assert.equal(focus.isFeatureTimeMismatch({ mode: "exact" }, 2026, 2026), false);
  assert.equal(focus.isFeatureTimeMismatch({ mode: "through" }, 1910, 1885), true);
  assert.equal(focus.isFeatureTimeMismatch({ mode: "through" }, 1885, 1910), false);
  assert.equal(focus.isFeatureTimeMismatch(undefined, 2026, 1885), false);

  const mismatchActions = focus.buildFocusActionProposals({
    state: "ANSWER",
    timeMismatch: true,
    activeYear: 2024,
    featureYear: 2026,
    currentCenter: [-98.4, 38.5],
    focusCenter: [-95.7, 39.0],
  });
  assert.equal(mismatchActions[0].kind, "SET_TIME");
  assert.equal(mismatchActions[0].targetYear, 2026);
  const deniedActions = focus.buildFocusActionProposals({
    state: "DENIED_BY_POLICY",
    timeMismatch: true,
    activeYear: 2024,
    featureYear: 2026,
    currentCenter: [-98.4, 38.5],
    focusCenter: [-95.7, 39.0],
  });
  assert.equal(deniedActions.some((action) => action.kind === "SET_TIME"), false);
});

test("keeps repository updates pinned and boundary-labeled", async () => {
  const updates = await readFile(new URL("../app/repository-updates.ts", import.meta.url), "utf8");
  const identity = await readFile(new URL("../app/site-identity.ts", import.meta.url), "utf8");

  assert.match(identity, /bb08d3e9b92e9251c193debab6567be843136070/);
  assert.match(updates, /SITE_IDENTITY\.repositoryCommit/);
  assert.match(updates, /separate source histories/);
  assert.match(updates, /Local geodata inspection now fails closed on malformed or stale input/);
  assert.match(updates, /Historical county starter slice retired from the Site/);
  assert.match(updates, /Time A \/ Time B comparison preserves report scope/);
  assert.match(updates, /repository main and this separately versioned Site now pin maplibre-gl 6\.9\.0/);
  assert.match(updates, /521 commits after the prior Site evidence pin/);
  assert.match(updates, /Planning scenarios now have a strict review projection/);
  assert.match(updates, /Accessibility guidance now separates targets from proof/);
  assert.match(updates, /The executable API checkpoint is intentionally negative-only/);
  assert.match(updates, /Consent metadata is normalized; the fixture-first boundary remains/);
  assert.match(updates, /Hydrology dashboard boundary is now repository-grounded/);
  assert.match(updates, /The retained GeoParquet 1\.1 CRS fixture was corrected/);
  assert.match(updates, /This Site remains a separate synthetic demonstration and is not KFM runtime-readiness evidence/);
  assert.match(updates, /no county lifecycle readiness, release, or publication state/);
  assert.match(updates, /HOLD is not a fifth client-facing runtime outcome/);
  assert.match(updates, /PUBLISHED → PUBLISHED_SUPERSEDED/);
  assert.match(updates, /HOLD_CURRENT_RELEASE/);
});

test("replays the strict planning-scenario fixture and finite negative states", async () => {
  const ts = await import("typescript");
  const source = await readFile(new URL("../app/planning-scenario.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: "planning-scenario.ts",
  }).outputText;
  const scenario = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

  assert.deepEqual(Object.keys(scenario.PLANNING_SCENARIO_REVIEWS), ["held", "missing", "denied", "error"]);
  assert.equal(scenario.PLANNING_SCENARIO_REVIEWS.held.outcome, "ABSTAIN");
  assert.equal(scenario.PLANNING_SCENARIO_REVIEWS.held.inputs.length, 3);
  assert.equal(scenario.PLANNING_SCENARIO_REVIEWS.held.assumptions.length, 3);
  assert.equal(scenario.PLANNING_SCENARIO_REVIEWS.held.equityQuestions.length, 2);
  assert.equal(scenario.PLANNING_SCENARIO_REVIEWS.denied.evidenceRefs.length, 0);
  assert.equal(scenario.PLANNING_SCENARIO_REVIEWS.error.scenarioStatus, null);
  assert.match(page, /FIXTURE-ONLY · TEXT-FIRST REVIEW/);
  assert.match(page, /Evidence resolved <b>FALSE/);
  assert.match(page, /performs no transport, source retrieval, scenario computation/);
  assert.match(css, /\.planning-scenario-review/);
  assert.doesNotMatch(source, /\bfetch\s*\(/);
  assert.doesNotMatch(source, /localStorage|sessionStorage/);
});

test("imports the complete repository feature catalog without maturity inflation", async () => {
  const ts = await import("typescript");
  const featureSource = await readFile(new URL("../app/feature-catalog.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(featureSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: "feature-catalog.ts",
  }).outputText;
  const catalog = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

  assert.equal(catalog.FEATURE_CATALOG.length, 38);
  assert.equal(new Set(catalog.FEATURE_CATALOG.map((feature) => feature.id)).size, 38);
  assert.equal(new Set(catalog.FEATURE_CATALOG.map((feature) => feature.area)).size, 6);
  assert.deepEqual(
    Object.fromEntries(["VERIFIED_SLICE", "FIXTURE_FIRST", "DOCUMENTED", "HOLD"].map((maturity) => [maturity, catalog.FEATURE_CATALOG.filter((feature) => feature.maturity === maturity).length])),
    { VERIFIED_SLICE: 4, FIXTURE_FIRST: 26, DOCUMENTED: 7, HOLD: 1 },
  );
  assert.equal(catalog.FEATURE_CATALOG.some((feature) => feature.id === "story-player" && feature.maturity === "FIXTURE_FIRST"), true);
  assert.equal(catalog.FEATURE_CATALOG.every((feature) => feature.path && feature.summary), true);
});

test("keeps the MapLibre Workbench complete, bounded, and responsive", async () => {
  const source = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const mapInterface = await readFile(new URL("../app/map-interface.ts", import.meta.url), "utf8");
  const mapPerformance = await readFile(new URL("../app/map-performance.ts", import.meta.url), "utf8");
  const exportCenter = await readFile(new URL("../app/export-center.ts", import.meta.url), "utf8");
  const explorerData = await readFile(new URL("../app/explorer-data.ts", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const prepareMapLibreAssets = await readFile(new URL("../scripts/prepare-maplibre-assets.mjs", import.meta.url), "utf8");
  const buildScript = await readFile(new URL("../scripts/build-verified.sh", import.meta.url), "utf8");
  const installScript = await readFile(new URL("../scripts/install-ci.sh", import.meta.url), "utf8");
  const tsconfig = await readFile(new URL("../tsconfig.json", import.meta.url), "utf8");

  assert.match(source, /id="map-utility-panel"/);
  const controlNavigation = await readFile(new URL("../app/explorer-controls-navigation.tsx", import.meta.url), "utf8");
  assert.match(source, /<ExplorerControlsNavigation value=\{mapUtilityView\}/);
  for (const [key, title] of [["scene", "Appearance"], ["measure", "Measure"], ["inspect", "Inspect records"], ["compare", "Compare"], ["report", "Reports"], ["export", "Export"], ["import", "Import a file"], ["connections", "Sources"], ["history", "Historic maps"], ["diagnostics", "Diagnostics"]]) {
    assert.ok(controlNavigation.includes(`["${key}", "${title}"]`), `Missing named control route: ${title}`);
  }
  assert.match(controlNavigation, /<summary>Advanced tools/);
  assert.match(source, /kfm-map-context-receipt-v1/);
  assert.match(source, /kfm-map-diagnostics-v1/);
  assert.match(exportCenter, /kfm-public-safe-map-export-v2/);
  assert.match(source, /Preview trust before download/);
  assert.match(source, /Renderer-neutral runtime seam/);
  assert.match(source, /location-camera-redacted/);
  assert.match(source, /WITHHELD_BROWSER_LOCATION/);
  assert.match(source, /Screen measurement — not survey, cadastral, legal, or evidence/);
  assert.match(source, /Go to coordinates/);
  assert.match(source, /Current viewport only/);
  assert.match(source, /Visible layers only/);
  assert.match(source, /copyMapCenter/);
  assert.match(source, /fitIndexedFeatures/);
  assert.match(source, /SUPPORTED_CONTEXT_BOUNDS/);
  assert.match(source, /site_package: "6\.9\.0"/);
  assert.match(source, /setWorkerUrl\(MAPLIBRE_WORKER_URL\)/);
  assert.match(source, /getWorkerUrl\(\) !== MAPLIBRE_WORKER_URL/);
  assert.match(source, /getVersion\(\)/);
  assert.match(source, /MAPLIBRE_RUNTIME_ASSET_URLS/);
  assert.match(source, /if \(!response\.ok\) throw new Error/);
  assert.match(source, /map\.on\("idle"/);
  assert.match(source, /sampleMapRuntimeHealth\(/);
  assert.match(mapPerformance, /map\.areTilesLoaded\(\)/);
  assert.match(mapPerformance, /map\.getSource\(id\)\?\.loaded\(\)/);
  assert.match(source, /MapLibre \{EXPECTED_MAPLIBRE_VERSION\} runtime proof/);
  assert.match(source, /SAME_ORIGIN_CONFIGURED/);
  assert.match(prepareMapLibreAssets, /maplibre-gl-worker\.mjs/);
  assert.match(prepareMapLibreAssets, /maplibre-gl-shared\.mjs/);
  assert.match(buildScript, /exec bash "\$\{script_dir\}\/sites-env\.sh"/);
  assert.match(installScript, /exec bash "\$\{script_dir\}\/sites-env\.sh"/);
  assert.match(tsconfig, /"target": "ES2022"/);
  assert.match(source, /YEAR BY YEAR · 1800 TO/);
  assert.match(source, /Every calendar year is selectable; a year with no compatible records stays empty/);
  assert.match(source, /TIMELINE_JUMPS/);
  assert.match(explorerData, /-4_540_000_000/);
  assert.match(explorerData, /-541_000_000/);
  assert.match(explorerData, /-11_700/);
  assert.match(source, /mapQueryCandidates/);
  assert.match(source, /selected && !selectedTimeMismatch && !selectedLayerHidden/);
  assert.match(source, /SELECTED LAYERS/);
  assert.match(mapInterface, /Renderer architecture[\s\S]*ACCEPTED/);
  assert.match(mapInterface, /MapRuntimePort \+ Null runtime[\s\S]*VERIFIED SLICE/);
  assert.match(mapInterface, /Dependency compatibility[\s\S]*SITE 6\.9\.0 \/ REPO 6\.9\.0/);
  assert.match(mapInterface, /Concrete MapLibre adapter[\s\S]*VERIFIED SLICE/);
  assert.match(mapInterface, /Browser readiness[\s\S]*BOUNDED FIXTURE/);
  assert.match(css, /\.map-utility-panel\[data-open="true"\]/);
  assert.match(css, /\.mobile-hidden-control/);
  assert.match(css, /grid-template-columns: repeat\(5,1fr\)/);
  assert.doesNotMatch(css, /\.map-tool-rail > button:nth-child/);
});

test("resolves exact, through-time, and untimed Map Workbench availability", async () => {
  const ts = await import("typescript");
  const source = await readFile(new URL("../app/map-interface.ts", import.meta.url), "utf8");
  const javascript = ts.transpileModule(withBuildClock(source), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: "map-interface.ts",
  }).outputText;
  const mapInterface = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);

  const exact = { temporal: { mode: "exact", years: [2024, 2026] } };
  const through = { temporal: { mode: "through", years: [1885, 1910] } };
  assert.equal(mapInterface.isLayerAvailableAtTime(exact, 2024), true);
  assert.equal(mapInterface.isLayerAvailableAtTime(exact, 2025), false);
  assert.equal(mapInterface.isLayerAvailableAtTime(through, 1880), false);
  assert.equal(mapInterface.isLayerAvailableAtTime(through, 1900), true);
  assert.equal(mapInterface.isLayerAvailableAtTime({}, 1880), true);

  const layer = {
    temporal: { mode: "through", years: [1885, 1910] },
    data: { features: [
      { properties: { fid: "vintage-1885", year: 1885 } },
      { properties: { fid: "vintage-1910", year: 1910 } },
    ] },
  };
  assert.equal(mapInterface.inspectableFeatureId(layer, 1880), null);
  assert.equal(mapInterface.inspectableFeatureId(layer, 1900), "vintage-1885");
  assert.equal(mapInterface.inspectableFeatureId(layer, 2026), "vintage-1910");
});

test("keeps source discovery separate from admission and map ranges explicit", async () => {
  const sources = await readFile(new URL("../app/source-intelligence.ts", import.meta.url), "utf8");
  const runtime = await readFile(new URL("../app/map-runtime.ts", import.meta.url), "utf8");

  assert.match(sources, /Source discovery is not source admission/);
  assert.match(sources, /KFM Full Atlas Seed Cards/);
  assert.match(sources, /sourceCount: 12/);
  assert.match(sources, /DEFER DEPENDENCY/);
  assert.match(sources, /National Flood Hazard Layer/);
  assert.match(runtime, /attribution: record\.attribution/);
  assert.match(runtime, /setLayerZoomRange\(renderer\.id, record\.minZoom, record\.maxZoom\)/);
});

test("keeps every top-level external map carrier in a display-only disclosure registry", async () => {
  const ts = await import("typescript");
  const source = await readFile(new URL("../app/external-context-sources.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const runtime = await readFile(new URL("../app/map-runtime.ts", import.meta.url), "utf8");
  const terrain = await readFile(new URL("../app/terrain-sources.ts", import.meta.url), "utf8");
  const javascript = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: "external-context-sources.ts",
  }).outputText;
  const registry = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);

  assert.equal(registry.EXTERNAL_CONTEXT_SOURCES.length, 6);
  assert.equal(new Set(registry.EXTERNAL_CONTEXT_SOURCES.map((record) => record.id)).size, 6);
  assert.equal(registry.EXTERNAL_CONTEXT_SOURCES.every((record) => record.requestUrl.startsWith("https://")), true);
  assert.equal(registry.EXTERNAL_CONTEXT_SOURCES.every((record) => record.sourceUrl.startsWith("https://")), true);
  assert.equal(registry.EXTERNAL_CONTEXT_SOURCES.every((record) => record.attribution.length > 0 && record.fallback.length > 0), true);
  assert.equal(registry.EXTERNAL_CONTEXT_SOURCES.every((record) => record.evidenceRole === "DISPLAY_CONTEXT_ONLY"), true);
  assert.equal(registry.EXTERNAL_CONTEXT_SOURCES.every((record) => record.exportEffect === "ATTRIBUTION_ONLY"), true);
  assert.match(runtime, /externalContextSource\("openfreemap-liberty"\)/);
  assert.match(runtime, /externalContextSource\("esri-world-imagery"\)/);
  const aerial = registry.externalContextSource("kansas-ng911-2024");
  assert.deepEqual(aerial.activatesWhen, ["kansas-aerial", "photoreal"], "the Field view and the photo-real 3D view draw the 2024 aerial");
  assert.equal(aerial.requestMode, "OPT_IN_NETWORK");
  assert.match(aerial.requestUrl, /NG911_2024_1ft_Natural_Color/);
  assert.match(aerial.requestUrl, /interpolation=RSP_NearestNeighbor/);
  assert.match(aerial.boundary, /February–April/);
  assert.match(aerial.boundary, /independent of map time/);
  assert.match(runtime, /externalContextSource\("openstreetmap-standard"\)/);
  assert.match(runtime, /externalContextSource\("usgs-national-map-topo"\)/);
  assert.match(terrain, /externalContextSource\("aws-mapzen-terrarium"\)/);
  assert.match(terrain, /TERRARIUM_RENDER_MAX_ZOOM = 11/);
  assert.match(terrain, /deeper map zooms deliberately overzoom the clean z11 DEM/);
  assert.match(terrain, /maxZoom: TERRARIUM_RENDER_MAX_ZOOM/);
  assert.match(page, /Browser-requested display carriers/);
  assert.match(page, /NO REQUEST FROM CURRENT VIEW/);
});

test("connects bounded official context sources without admitting evidence", async () => {
  const ts = await import("typescript");
  const registrySource = await readFile(new URL("../app/live-context.ts", import.meta.url), "utf8");
  const radarSource = await readFile(new URL("../app/noaa-radar.ts", import.meta.url), "utf8");
  const satelliteSource = await readFile(new URL("../app/noaa-satellite.ts", import.meta.url), "utf8");
  const lightningSource = await readFile(new URL("../app/lightning-data.ts", import.meta.url), "utf8");
  const route = await readFile(new URL("../app/api/live-context/route.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const compile = (source, fileName) => ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName,
  }).outputText;
  const radarUrl = `data:text/javascript;base64,${Buffer.from(compile(radarSource, "noaa-radar.ts")).toString("base64")}`;
  const satelliteUrl = `data:text/javascript;base64,${Buffer.from(compile(satelliteSource, "noaa-satellite.ts")).toString("base64")}`;
  const lightningUrl = `data:text/javascript;base64,${Buffer.from(compile(lightningSource, "lightning-data.ts")).toString("base64")}`;
  const performanceSource = await readFile(new URL("../app/map-performance.ts", import.meta.url), "utf8");
  const performanceUrl = `data:text/javascript;base64,${Buffer.from(compile(performanceSource, "map-performance.ts")).toString("base64")}`;
  const globeSource = await readFile(new URL("../app/globe-context.ts", import.meta.url), "utf8");
  const globeUrl = `data:text/javascript;base64,${Buffer.from(compile(globeSource, "globe-context.ts")).toString("base64")}`;
  const mapKeysUrl = `data:text/javascript;base64,${Buffer.from(compile(await readFile(new URL("../app/map-keys.ts", import.meta.url), "utf8"), "map-keys.ts")).toString("base64")}`;
  const hdUrl = `data:text/javascript;base64,${Buffer.from(compile(await readFile(new URL("../app/hd-rasters.ts", import.meta.url), "utf8"), "hd-rasters.ts")).toString("base64")}`;
  const fireSource = (await readFile(new URL("../app/fire-detection-style.ts", import.meta.url), "utf8")).replace('from "./map-performance";', `from "${performanceUrl}";`).replace('from "./globe-context";', `from "${globeUrl}";`).replace('from "./map-keys";', `from "${mapKeysUrl}";`);
  const fireUrl = `data:text/javascript;base64,${Buffer.from(compile(fireSource, "fire-detection-style.ts")).toString("base64")}`;
  const prismsUrl = `data:text/javascript;base64,${Buffer.from(compile(await readFile(new URL("../app/population-prisms.ts", import.meta.url), "utf8"), "population-prisms.ts")).toString("base64")}`;
  const reviewedUrl = `data:text/javascript;base64,${Buffer.from(compile((await readFile(new URL("../app/reviewed-snapshot-layers.ts", import.meta.url), "utf8")).replaceAll('from "./map-keys";', `from "${mapKeysUrl}";`), "reviewed-snapshot-layers.ts")).toString("base64")}`;
  // This metadata test imports a data URL; provide no-op map render helpers here.
  const compositionUrl = `data:text/javascript;base64,${Buffer.from("export const balanceMapFills=()=>{}; export const balanceMapRasters=()=>{}; export const composeMapLayers=()=>{}; export const requestFillOpacity=()=>{}; export const requestRasterOpacity=()=>{};").toString("base64")}`;
  const bridgeUrl = `data:text/javascript;base64,${Buffer.from(compile(await readFile(new URL("../app/kansas-bridge-records.ts", import.meta.url), "utf8"), "kansas-bridge-records.ts")).toString("base64")}`;
  const referenceUrl = `data:text/javascript;base64,${Buffer.from(compile((await readFile(new URL("../app/kansas-reference-layers.ts", import.meta.url), "utf8")).replace('from "./kansas-bridge-records";', `from "${bridgeUrl}";`).replace('from "./map-keys";', `from "${mapKeysUrl}";`), "kansas-reference-layers.ts")).toString("base64")}`;
  const aquiferUrl = `data:text/javascript;base64,${Buffer.from(compile(await readFile(new URL("../app/aquifer-layers.ts", import.meta.url), "utf8"), "aquifer-layers.ts")).toString("base64")}`;
  const civicUrl = `data:text/javascript;base64,${Buffer.from(compile(await readFile(new URL("../app/civic-districts.ts", import.meta.url), "utf8"), "civic-districts.ts")).toString("base64")}`;
  const deflockUrl = `data:text/javascript;base64,${Buffer.from(compile(await readFile(new URL("../app/deflock.ts", import.meta.url), "utf8"), "deflock.ts")).toString("base64")}`;
  const kdotBridgesUrl = `data:text/javascript;base64,${Buffer.from(compile(await readFile(new URL("../app/kdot-bridges.ts", import.meta.url), "utf8"), "kdot-bridges.ts")).toString("base64")}`;
  const turbinesUrl = `data:text/javascript;base64,${Buffer.from(compile(await readFile(new URL("../app/wind-turbines.ts", import.meta.url), "utf8"), "wind-turbines.ts")).toString("base64")}`;
  const discoveryUrl = `data:text/javascript;base64,${Buffer.from(compile((await readFile(new URL("../app/kansas-discovery-layers.ts", import.meta.url), "utf8")).replace('from "./kdot-bridges";', `from "${kdotBridgesUrl}";`).replace('from "./wind-turbines";', `from "${turbinesUrl}";`), "kansas-discovery-layers.ts")).toString("base64")}`;
  const contextClustersUrl = `data:text/javascript;base64,${Buffer.from(compile((await readFile(new URL("../app/context-clusters.ts", import.meta.url), "utf8")).replace('from "./kdot-bridges";', `from "${kdotBridgesUrl}";`), "context-clusters.ts")).toString("base64")}`;
  const javascript = compile(withBuildClock(registrySource).replace('from "./civic-districts";', `from "${civicUrl}";`).replace('from "./deflock";', `from "${deflockUrl}";`).replace('from "./aquifer-layers";', `from "${aquiferUrl}";`).replace('from "./kansas-reference-layers";', `from "${referenceUrl}";`).replace('from "./kansas-discovery-layers";', `from "${discoveryUrl}";`).replace('from "./kdot-bridges";', `from "${kdotBridgesUrl}";`).replace('from "./wind-turbines";', `from "${turbinesUrl}";`).replace('from "./context-clusters";', `from "${contextClustersUrl}";`).replace('from "./noaa-radar";', `from "${radarUrl}";`).replace('from "./noaa-satellite";', `from "${satelliteUrl}";`).replace('from "./lightning-data";', `from "${lightningUrl}";`).replace('from "./map-performance";', `from "${performanceUrl}";`).replace('from "./map-layer-composition";', `from "${compositionUrl}";`).replace('from "./globe-context";', `from "${globeUrl}";`).replace('from "./fire-detection-style";', `from "${fireUrl}";`).replace('from "./population-prisms";', `from "${prismsUrl}";`).replace('from "./reviewed-snapshot-layers";', `from "${reviewedUrl}";`).replace('from "./map-keys";', `from "${mapKeysUrl}";`).replace('from "./hd-rasters";', `from "${hdUrl}";`), "live-context.ts");
  const registry = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);

  assert.deepEqual(registry.OFFICIAL_CONTEXT_SOURCES.map((record) => record.id), [
    "census-congress-119", "deflock-alpr", "blm-mlrs-leases-authorized", "blm-mlrs-leases-closed",
    "kdot-bridges-state", "kdot-bridges-local", "kdot-bridges-historic", "kdot-bridges-old", "kdot-bridges-closed", "kdot-roads-1918",
    "kdot-roads", "kdot-rail-active", "kdot-rail-abandoned", "fema-flood-zones",
    "kgs-aquifer-alluvial", "kgs-aquifer-dakota", "kgs-aquifer-glacial-drift", "kgs-aquifer-high-plains", "kgs-aquifer-ozark", "kgs-aquifer-osage", "kgs-aquifer-flint-hills",
    "kgs-water-table", "kgs-saturated-thickness", "kgs-depth-to-water", "kgs-monitoring-wells",
    "noaa-spc-fire-weather", "noaa-cpc-drought-outlook", "usgs-padus-lands", "nrcs-ssurgo-soils", "uswtdb-wind-turbines",
    "nps-nrhp-places", "nps-historic-trails", "nps-trail-places", "kdwp-wildlife-areas", "kdwp-wiha-access",
    "fema-disaster-declarations",
    "blm-plss-townships",
    "blm-plss-sections",
    "blm-plss-intersected",
    "census-counties",
    "usgs-streamflow",
    "noaa-nwps-gauges",
    "usgs-3dhp-hydrography",
    "usgs-wbd-watersheds",
    "noaa-nwm-analysis",
    "noaa-nwm-short-range",
    "usgs-earthquakes",
    "noaa-hms-smoke",
    "nasa-firms-active-fire",
    "nasa-gibs-fire-points",
    "nifc-fire-reports",
    "noaa-goes-geocolor",
    "raspberry-shake-stations",
    "usgs-3dep-hillshade",
    "usgs-3dep-slope",
    "nws-alerts",
    "nws-forecast-wind",
    "nws-radar",
    "noaa-lightning-density",
    "nasa-lightning-climatology",
  ]);
  // No provider layer is drawn on every map by default (counties, running water and fire start
  // off; fire is a Hazard watch starter); Find a county still reads the county payload.
  assert.deepEqual(registry.OFFICIAL_CONTEXT_SOURCES.filter((record) => record.defaultVisibility).map((record) => record.id), []);
  const explorer = await readFile("app/page.tsx", "utf8");
  assert.match(explorer, /const searchNeedsCounties = \(id: OfficialContextId\) => id === "census-counties" && !officialPayloadsRef\.current\["census-counties"\];/);
  assert.match(explorer, /if \(source\.apiPath && \(officialVisibilityRef\.current\[source\.id\] \|\| searchNeedsCounties\(source\.id\)\)\) void refreshOfficialContext/, "first entry loads the hidden county payload for search");
  assert.match(registry.OFFICIAL_CONTEXT_BY_ID["nifc-fire-reports"].boundary, /working dataset[\s\S]*not a perimeter/i);
  // Every category map opens with its starters drawn: each starter's display zoom is reached by
  // the opening camera, and no regional raster starts on a globe, where rasters are hidden.
  const categoryMaps = {};
  new Function("exports", ts.transpileModule(await readFile(new URL("../app/category-maps.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(categoryMaps);
  for (const [topic, look] of Object.entries(categoryMaps.CATEGORY_MAPS)) for (const id of look.starters) {
    const source = registry.OFFICIAL_CONTEXT_BY_ID[id];
    assert.ok((source.minDisplayZoom ?? 0) <= look.camera.zoom, `${topic}: ${id} draws from zoom ${source.minDisplayZoom}, but the map opens at ${look.camera.zoom}`);
    assert.ok(!(look.scene === "globe" && ["OPERATIONAL_WMS", "HISTORICAL_RASTER"].includes(source.kind)), `${topic}: ${id} is a regional raster, hidden on the globe`);
  }
  assert.equal(registry.OFFICIAL_CONTEXT_SOURCES.every((record) => record.evidenceRole === "EXTERNAL_CONTEXT_ONLY"), true);
  assert.equal(registry.OFFICIAL_CONTEXT_SOURCES.filter((record) => record.domain === "Living waters").length, 6);
  assert.match(registry.OFFICIAL_CONTEXT_BY_ID["usgs-streamflow"].serviceUrl, /^https:\/\/api\.waterdata\.usgs\.gov\/ogcapi\/v1\//);
  assert.match(registry.OFFICIAL_CONTEXT_BY_ID["usgs-3dhp-hydrography"].mapUrl, /^https:\/\/3dhp\.nationalmap\.gov\/[\s\S]*usgs_3dhp_all\/MapServer\/export/);
  assert.match(registry.OFFICIAL_CONTEXT_BY_ID["usgs-wbd-watersheds"].mapUrl, /wbd\/MapServer\/export/);
  assert.match(registry.OFFICIAL_CONTEXT_BY_ID["noaa-nwm-analysis"].boundary, /does not advertise a selectable time axis/i);
  assert.match(registry.OFFICIAL_CONTEXT_BY_ID["noaa-nwm-short-range"].boundary, /modeled maximum over a forecast window/i);
  assert.match(registry.OFFICIAL_CONTEXT_BY_ID["noaa-hms-smoke"].apiPath, /feed=noaa-hms-smoke/);
  assert.match(registry.OFFICIAL_CONTEXT_BY_ID["noaa-hms-smoke"].boundary, /fire perimeter[\s\S]*surface PM2\.5/i);
  assert.match(registry.OFFICIAL_CONTEXT_BY_ID["nasa-firms-active-fire"].mapUrl, /^https:\/\/gibs\.earthdata\.nasa\.gov\/wms\/epsg3857\/best\/wms\.cgi\?[\s\S]*LAYERS=VIIRS_NOAA20_Thermal_Anomalies_375m_All/);
  assert.doesNotMatch(registry.OFFICIAL_CONTEXT_BY_ID["nasa-firms-active-fire"].mapUrl, /^https?:\/\/firms\.modaps\.eosdis\.nasa\.gov(?:\/|$)/);
  assert.match(registry.OFFICIAL_CONTEXT_BY_ID["nasa-firms-active-fire"].boundary, /not a rolling 24-hour FIRMS feed[\s\S]*not a mapped perimeter/i);
  assert.match(registry.OFFICIAL_CONTEXT_BY_ID["nasa-firms-active-fire"].fallback, /blank tile[\s\S]*never[\s\S]*all-clear/i);
  assert.equal(registry.OFFICIAL_CONTEXT_TEMPORAL_SUPPORT["nasa-firms-active-fire"].axis, "provider-current-mosaic");
  assert.match(registry.OFFICIAL_CONTEXT_BY_ID["raspberry-shake-stations"].serviceUrl, /^https?:\/\/stationview\.raspberryshake\.org(?:\/|$)/);
  assert.match(registry.OFFICIAL_CONTEXT_BY_ID["raspberry-shake-stations"].boundary, /not realtime/i);
  assert.match(registry.OFFICIAL_CONTEXT_BY_ID["usgs-3dep-slope"].mapUrl, /^\/api\/terrain-tile\?kind=slope&z=\{z\}&x=\{x\}&y=\{y\}$/);
  assert.match(page, /Browse/);
  assert.match(page, /Operational sources have their own observation clocks/);
  assert.match(page, /Refresh \$\{officialRefreshPlan\.count\} selected/);
  assert.match(page, /Search layers, places, providers/);
  assert.match(page, /params\.set\("ctx"/);
  assert.match(page, /params\.set\("ctxo"/);
  assert.match(page, /zero mapped features[\s\S]*not an all-clear/i);
  assert.match(page, /governance issue #3393/);
  const countySource = await readFile(new URL("../app/county-baseline.ts", import.meta.url), "utf8");
  assert.match(route, /countyBaseline\("2020"\)/);
  assert.match(countySource, /STATE='20'/);
  assert.match(countySource, /POP100,HU100/);
  assert.match(route, /state_code/);
  assert.match(route, /datetime/);
  assert.match(route, /^const USGS_EARTHQUAKE_URL = "https:\/\/earthquake\.usgs\.gov\/fdsnws\/event\/1\/query";$/m);
  assert.match(route, /NOAA HMS smoke publications/);
  assert.match(route, /^const RASPBERRY_SHAKE_STATION_URL = "https:\/\/data\.raspberryshake\.org\/fdsnws\/station\/1\/query";$/m);
  assert.match(route, /MAX_RASPBERRY_SHAKE_STATIONS = 250/);
  assert.match(route, /normalizedFdsnHeader/);
  assert.match(route, /FDSN archive is delayed by at least 30 minutes/);
  assert.match(route, /minlatitude/);
  assert.match(route, /maxlongitude/);
  assert.match(route, /KansasFrontierMatrixExplorer\/1\.0/);
  assert.match(route, /MAX_NWS_ZONE_REQUESTS = 36/);
  assert.match(route, /forecast\|county\|fire/);
  assert.match(route, /KSZ\|KSC/);
  assert.match(route, /Unknown live-context feed/);
  assert.doesNotMatch(route, /searchParams\.get\("url"\)/);
  assert.match(css, /\.official-context-catalog/);
  assert.match(css, /\.official-connection-ledger/);
});

test("adds bounded exact-time streamflow, NOAA hydrology roles, and a gap-aware River Pulse workbench", async () => {
  const streamflow = await readFile(new URL("../app/streamflow.ts", import.meta.url), "utf8");
  const usgsRoute = await readFile(new URL("../app/api/hydrology/streamflow/route.ts", import.meta.url), "utf8");
  const noaaHydrology = await readFile(new URL("../app/noaa-hydrology.ts", import.meta.url), "utf8");
  const noaaRoute = await readFile(new URL("../app/api/hydrology/noaa/route.ts", import.meta.url), "utf8");
  const observatory = await readFile(new URL("../app/hydrology-observatory.tsx", import.meta.url), "utf8");
  const livingAtlas = await readFile(new URL("../app/living-atlas.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");

  assert.match(usgsRoute, /USGS_API_ORIGIN = "https:\/\/api\.waterdata\.usgs\.gov"/);
  assert.match(usgsRoute, /OGC_ROOT = "\/ogcapi\/v1\/collections"/);
  assert.match(usgsRoute, /latest-continuous\/items/);
  assert.match(usgsRoute, /continuous\/items/);
  assert.match(usgsRoute, /daily\/items/);
  assert.match(usgsRoute, /monitoring-locations\/items/);
  assert.match(usgsRoute, /ALLOWED_UPSTREAM_PATHS/);
  assert.match(usgsRoute, /NETWORK_STATION_CAP = 512/);
  assert.match(usgsRoute, /geographicallySpread/);
  assert.match(usgsRoute, /Network mode supports only range=24h and parameter 00060/);
  assert.match(usgsRoute, /const statisticId = daily \? "00003" : null/);
  assert.match(usgsRoute, /view uses USGS daily values with statistic 00003 \(daily mean\)/i);
  assert.doesNotMatch(usgsRoute, /searchParams\.get\("url"\)/);

  assert.match(streamflow, /STREAMFLOW_MAX_DISPLAY_FRAMES = 96/);
  assert.match(streamflow, /Returns a bounded sample of actual observation times; no synthetic timestamps are inserted/);
  assert.match(streamflow, /held only within the caller-declared tolerance and are never interpolated/);
  assert.match(streamflow, /Null values and time deltas larger[\s\S]*terminate a fragment instead of visually bridging missing data/);
  assert.match(streamflow, /interpolation: false/);

  assert.match(noaaRoute, /KANSAS_GAUGES_URL = `\$\{NWPS_BASE\}\/gauges\?bbox\.xmin=-102\.0517/);
  assert.match(noaaRoute, /type HydrologyMode = "network" \| "gauge" \| "reach"/);
  assert.match(noaaRoute, /OFFICIAL_NWS_OBSERVATION/);
  assert.match(noaaRoute, /OFFICIAL_NWS_FORECAST/);
  assert.match(noaaRoute, /analysis_assimilation/);
  assert.match(noaaRoute, /short_range/);
  assert.match(noaaRoute, /analysis\/assimilation is not a gauge observation/i);
  assert.match(noaaRoute, /short-range NWM output is not an official River Forecast Center forecast/i);
  assert.match(noaaRoute, /candidate === -999 \|\| candidate === -9999/);
  assert.doesNotMatch(noaaRoute, /searchParams\.get\("url"\)/);
  assert.match(noaaHydrology, /sourceRole: "OFFICIAL_NWS_OBSERVATION" \| "OFFICIAL_NWS_FORECAST"/);
  assert.match(noaaHydrology, /floodCategory: gauge\.observed\.floodCategory \?\? gauge\.forecast\.floodCategory/);

  assert.match(observatory, /aria-label="River Pulse streamflow observation controls"/);
  assert.match(observatory, /aria-label="Select an exact streamflow observation frame"/);
  assert.match(observatory, /Gauge conditions adds trend color and a logarithmic ft³\/s size scale/);
  assert.match(observatory, /Discharge is not directly comparable across differently sized basins/);
  assert.match(observatory, /Raw discharge is not a flood category/);
  assert.match(observatory, /Shading marks breaks/);
  assert.match(observatory, /Shaded breaks separate readings across missing values or intervals over/);
  assert.match(observatory, /className="river-chart-gap"/);
  assert.match(observatory, /className="river-isolated-sample"/);
  assert.match(observatory, /no value interpolation/);
  assert.match(page, /<HydrologyObservatory/);
  assert.match(page, /mode=station&range=\$\{requestedRange\}&station=\$\{encodeURIComponent\(stationId!\)\}&parameter=00060/);
  assert.match(page, /params\.set\("hydroRange"/);
  assert.match(page, /params\.set\("hydroStation"/);
  assert.match(css, /\.hydrology-observatory/);
  assert.match(css, /\.hydrology-chart-segment/);
  assert.match(livingAtlas, /Exact USGS samples \+ provider-current GIS/);
  assert.match(livingAtlas, /No gauge value is generalized to a reach or basin/);
});

test("the built hydrology adapters reject invalid query shapes before any upstream request", async () => {
  const handlerUrl = new URL("../dist/server/index.js", import.meta.url);
  handlerUrl.searchParams.set("test", `hydrology-invalid-${process.pid}-${Date.now()}`);
  const { default: handler } = await import(handlerUrl.href);
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  try {
    globalThis.fetch = async () => {
      upstreamCalls += 1;
      throw new Error("Invalid hydrology queries must not reach an upstream service.");
    };

    const usgsResponse = await handler(new Request("http://localhost/api/hydrology/streamflow?mode=network&range=1y&url=https://example.invalid"));
    assert.equal(usgsResponse.status, 400);
    const usgsError = await usgsResponse.json();
    assert.equal(usgsError.code, "USGS_STREAMFLOW_INVALID_QUERY");
    assert.equal(usgsError.interpolation, false);
    assert.equal(usgsError.evidenceRole, "EXTERNAL_CONTEXT_ONLY");

    const noaaResponse = await handler(new Request("http://localhost/api/hydrology/noaa?mode=gauge&lid=bad&url=https://example.invalid"));
    assert.equal(noaaResponse.status, 400);
    const noaaError = await noaaResponse.json();
    assert.equal(noaaError.error.code, "INVALID_LID");
    assert.equal(noaaError.recordCount, 0);
    assert.match(noaaError.limitation, /No synthetic, cached-stale, cross-source, or untimed fallback was used/);
    assert.equal(upstreamCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("adds an exact-time NOAA nowCOAST radar loop and a fail-closed control surface", async () => {
  const radar = await readFile(new URL("../app/noaa-radar.ts", import.meta.url), "utf8");
  const route = await readFile(new URL("../app/api/noaa-radar/frames/route.ts", import.meta.url), "utf8");
  const liveContext = await readFile(new URL("../app/live-context.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");

  assert.match(radar, /NOAA_RADAR_PRODUCT_ID = "conus_base_reflectivity_mosaic"/);
  assert.match(radar, /nowcoast\.noaa\.gov\/geoserver\/weather_radar\/wms\?service=WMS&version=1\.3\.0&request=GetCapabilities/);
  assert.match(radar, /rawTokens\.some\(\(value\) => value\.includes\("\/"\)\)/);
  assert.match(radar, /unsupported interval/);
  assert.match(radar, /requires an exact advertised observation timestamp/);
  assert.match(radar, /parameters\.push\(`time=\$\{encodeURIComponent\(normalized\)\}`\)/);
  assert.match(radar, /interpolation: false/);
  assert.match(route, /MAX_CAPABILITIES_BYTES = 512 \* 1024/);
  assert.match(route, /REQUEST_TIMEOUT_MS = 12_000/);
  assert.match(route, /did not match the fixed WMS contract/);
  assert.match(route, /No synthetic or untimed fallback was used/);
  assert.match(route, /"Cache-Control": "no-store"/);
  assert.doesNotMatch(route, /searchParams\.get\(|new URL\(request\.url\)/);
  assert.match(liveContext, /axis: "provider-observation-loop"/);
  assert.match(liveContext, /setNoaaRadarObservationTime/);
  assert.match(liveContext, /noaaRadarTileUrl\(observedAt\)/);
  assert.doesNotMatch([radar, route, liveContext].join("\n"), /opengeo\.ncep\.noaa\.gov|conus_bref_qcd/);

  assert.match(page, /aria-label="NOAA observed radar loop controls"/);
  assert.match(page, /aria-label="Previous NOAA radar observation"/);
  assert.match(page, /aria-label="Next NOAA radar observation"/);
  assert.match(page, /aria-label="Select an exact NOAA radar observation"/);
  assert.match(page, /aria-label="NOAA radar playback"/);
  assert.match(page, /Watch live loop/);
  assert.match(page, /Archive UTC day<input type="date"/);
  assert.match(page, /Watch selected day ↗/);
  assert.match(page, /replay=radar/);
  assert.match(page, /<option value=\{30\}>30 min<\/option><option value=\{60\}>1 hour<\/option><option value=\{120\}>2 hours<\/option><option value="all">All available<\/option>/);
  assert.match(page, /<option value=\{0\.5\}>0\.5×<\/option><option value=\{1\}>1×<\/option><option value=\{2\}>2×<\/option>/);
  assert.match(page, /Reflectivity legend \+ source/);
  assert.match(page, /noaaRadarManifestIsFresh/);
  assert.match(page, /newest NOAA radar observation is more than 15 minutes old/i);
  assert.match(page, /Each source keeps its own observation or retrieval clock; visual overlap does not establish correlation, lag, direction, or causation/);
  assert.match(page, /A settled request means MapLibre reported no source error; it does not prove complete radar coverage/);
  assert.match(page, /noaaRadarPendingFrameTimeRef/);
  assert.match(page, /noaaRadarFrameFailureRef/);
  assert.match(page, /temporalQueryRef\.current\.frame !== OFFICIAL_CONTEXT_PRESENT_FRAME[\s\S]*NOAA radar remains held outside/);
  assert.match(page, /event\.sourceId !== stagedSourceId \|\| !event\.isSourceLoaded \|\| !map\.isSourceLoaded\(stagedSourceId\)/);
  assert.match(page, /commitNoaaRadarObservationTime\(map, stagedSourceId/);
  assert.match(liveContext, /"raster-fade-duration": 0, "raster-resampling": "nearest"/);
  assert.match(page, /if \(!noaaRadarObservationTimeIsApplied\(map, observedAt\)\) return/);
  assert.match(page, /pendingRadarFrame[\s\S]*noaaRadarFrameLoadCleanupRef\.current\?\.\(\)[\s\S]*setNoaaRadarFrameLoadState\("idle"\)[\s\S]*map\.setStyle/);
  assert.match(page, /Reduced motion is active\. Automatic looping is off/);
  assert.match(page, /times remain separate from the atlas year/);
  assert.match(css, /\.noaa-radar-loop/);
  assert.match(css, /\.noaa-radar-transport/);
  assert.match(css, /\.noaa-radar-legend/);
  assert.match(css, /@media \(max-width: 760px\)[\s\S]*\.noaa-radar-loop/);
  // On phones the dock opens on its reading and transport, above the time-sweep clock; Settings holds the rest.
  assert.match(page, /data-details=\{radarDetailsOpen \? "open" : "closed"\}/);
  assert.match(page, /className="noaa-radar-details-toggle" aria-expanded=\{radarDetailsOpen\} aria-controls="noaa-radar-details"/);
  assert.match(page, /<div id="noaa-radar-details" className="noaa-radar-details">\s*<div className="noaa-radar-settings">/);
  assert.ok(page.indexOf('className="noaa-radar-error"') < page.indexOf('id="noaa-radar-details"'), 'a withheld or frozen radar notice stays in view when Settings is closed');
  assert.match(css, /\.noaa-radar-details \{ display: contents; \}/);
  assert.match(css, /@media \(max-width: 760px\)[\s\S]*\.noaa-radar-loop\[data-details="closed"\] \.noaa-radar-details \{ display: none; \}/);
  assert.match(css, /@media \(max-width: 760px\)[\s\S]*\.noaa-radar-loop \{ bottom: calc\(126px \+ env\(safe-area-inset-bottom\)\); \}/);
  // The scale and legend clear the raised dock whether Settings is closed or open.
  assert.match(css, /:has\(\.noaa-radar-loop\[data-details="closed"\]\) \{ --live-dock-clearance: calc\(min\(36dvh, 300px\) \+ 136px/);
  assert.match(css, /:has\(\.noaa-radar-loop\[data-details="open"\]\) \{ --live-dock-clearance: calc\(min\(48dvh, 440px\) \+ 136px/);
});

test("checks current GitHub main through one fixed read-only backend route", async () => {
  const route = await readFile(new URL("../app/api/repository-status/route.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const layout = await readFile(new URL("../app/layout.tsx", import.meta.url), "utf8");
  const favicon = await readFile(new URL("../app/favicon.ico/route.ts", import.meta.url), "utf8");

  assert.match(route, /api\.github\.com\/repos\/\$\{REPOSITORY\}\/branches\/\$\{REF\}/);
  assert.match(route, /READ_ONLY_PUBLIC_METADATA/);
  assert.match(route, /SITE_SOURCE_SEPARATE/);
  assert.match(route, /MAX_RESPONSE_BYTES/);
  assert.doesNotMatch(route, /searchParams\.get\("url"\)/);
  assert.match(page, /LIVE READ-ONLY GITHUB CHECK/);
  assert.match(page, /no automatic code sync or mutation/i);
  assert.match(layout, /<link rel="shortcut icon" href="\/favicon\.ico" \/>/);
  assert.match(favicon, /content-type.*image\/svg\+xml/i);
});

test("the built official-context adapter rejects unknown feeds without network access", async () => {
  const handlerUrl = new URL("../dist/server/index.js", import.meta.url);
  handlerUrl.searchParams.set("test", `official-${process.pid}-${Date.now()}`);
  const { default: handler } = await import(handlerUrl.href);
  const response = await handler(new Request("http://localhost/api/live-context?feed=arbitrary"));
  assert.equal(response.status, 400);
  assert.match(await response.text(), /fixed allowlist/i);
});

test("the built NOAA radar adapter returns explicit observations and fails closed", async () => {
  const handlerUrl = new URL("../dist/server/index.js", import.meta.url);
  handlerUrl.searchParams.set("test", `radar-${process.pid}-${Date.now()}`);
  const { default: handler } = await import(handlerUrl.href);
  const originalFetch = globalThis.fetch;
  const upstreamCalls = [];
  const capabilitiesUrl = "https://nowcoast.noaa.gov/geoserver/weather_radar/wms?service=WMS&version=1.3.0&request=GetCapabilities";
  const baseTime = Math.floor(Date.now() / 240_000) * 240_000;
  const expectedFrames = [-2, -1, 0].map((offset) => new Date(baseTime + offset * 240_000).toISOString());
  const xml = `<?xml version="1.0"?><WMS_Capabilities><Capability><Layer><Layer><Name>conus_base_reflectivity_mosaic</Name><Dimension name="time" default="${expectedFrames[2]}">${expectedFrames[2]},${expectedFrames[0]},${expectedFrames[1]}</Dimension></Layer></Layer></Capability></WMS_Capabilities>`;
  try {
    globalThis.fetch = async (input) => {
      upstreamCalls.push(String(input));
      return new Response(xml, { headers: { "content-type": "application/xml" } });
    };
    const readyResponse = await handler(new Request("http://localhost/api/noaa-radar/frames?url=https://example.invalid/untimed"));
    assert.equal(readyResponse.status, 200);
    const manifest = await readyResponse.json();
    assert.deepEqual(manifest.frames, expectedFrames);
    assert.equal(manifest.interpolation, false);
    assert.equal(manifest.evidenceRole, "EXTERNAL_CONTEXT_ONLY");
    assert.deepEqual(upstreamCalls, [capabilitiesUrl]);

    globalThis.fetch = async () => new Response("Unavailable", { status: 503, headers: { "content-type": "text/plain" } });
    const errorResponse = await handler(new Request("http://localhost/api/noaa-radar/frames?case=upstream-error"));
    assert.equal(errorResponse.status, 502);
    assert.equal(errorResponse.headers.get("cache-control"), "no-store");
    const error = await errorResponse.json();
    assert.equal(error.state, "error");
    assert.equal(error.code, "NOAA_RADAR_UNAVAILABLE");
    assert.equal(error.message, "NOAA radar frames are temporarily unavailable. No synthetic or untimed fallback was used.");
    assert.equal("frames" in error, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("the built official-context adapter joins dated Census population and bounds USGS earthquakes", async () => {
  const handlerUrl = new URL("../dist/server/index.js", import.meta.url);
  handlerUrl.searchParams.set("test", `official-data-${process.pid}-${Date.now()}`);
  const { default: handler } = await import(handlerUrl.href);
  const originalFetch = globalThis.fetch;
  const upstreamCalls = [];
  globalThis.fetch = async (input) => {
    const url = input instanceof Request ? input.url : String(input);
    const parsedUrl = new URL(url);
    upstreamCalls.push(url);
    if (parsedUrl.hostname === "tigerweb.geo.census.gov") return new Response(JSON.stringify({
      type: "FeatureCollection",
      features: Array.from({ length: 105 }, (_, i) => ({ type: "Feature", geometry: { type: "Polygon", coordinates: [[[-98, 38], [-97, 38], [-97, 39], [-98, 39], [-98, 38]]] }, properties: { GEOID: `20${String(i * 2 + 1).padStart(3, "0")}`, BASENAME: `Fixture county ${i}`, STATE: "20", POP100: 6118, HU100: 2400, AREALAND: 2589988.110336, AREAWATER: 0 } })),
    }), { headers: { "content-type": "application/json" } });
    if (parsedUrl.hostname === "api.census.gov") return new Response(JSON.stringify([
      ["NAME", "DP05_0001E", "state", "county"],
      ["Ellsworth County, Kansas", "6118", "20", "053"],
    ]), { headers: { "content-type": "application/json" } });
    if (parsedUrl.hostname === "earthquake.usgs.gov") return new Response(JSON.stringify({
      type: "FeatureCollection",
      metadata: { count: 1 },
      features: [{ type: "Feature", id: "us-test", geometry: { type: "Point", coordinates: [-98.1, 38.7, 5.4] }, properties: { title: "M 2.1 - central Kansas", place: "central Kansas", mag: 2.1, magType: "ml", time: Date.now() - 86400000, updated: Date.now() - 86100000, status: "reviewed", type: "earthquake", url: "https://earthquake.usgs.gov/earthquakes/eventpage/us-test" } }],
    }), { headers: { "content-type": "application/json" } });
    throw new Error(`Unexpected upstream request: ${url}`);
  };
  try {
    const countyResponse = await handler(new Request("http://localhost/api/live-context?feed=census-counties"));
    assert.equal(countyResponse.status, 200);
    const countyPayload = await countyResponse.json();
    assert.equal(countyPayload.state, "ready");
    assert.equal(countyPayload.data.features[0].properties.populationEstimate, 6118);
    assert.equal(countyPayload.data.features[0].properties.populationEstimateYear, 2020);
    assert.equal(countyPayload.data.features.length, 105);
    assert.equal(countyPayload.data.features[0].properties.housingUnits, 2400);
    assert.equal(upstreamCalls.some((url) => new URL(url).hostname === "api.census.gov"), false);

    const earthquakeResponse = await handler(new Request("http://localhost/api/live-context?feed=usgs-earthquakes"));
    assert.equal(earthquakeResponse.status, 200);
    const earthquakePayload = await earthquakeResponse.json();
    assert.equal(earthquakePayload.featureCount, 1);
    assert.equal(earthquakePayload.data.features[0].properties.magnitude, 2.1);
    assert.equal(earthquakePayload.data.features[0].properties.depthKilometers, 5.4);
    assert.equal(upstreamCalls.some((url) => url.includes("eventtype=earthquake")), true);
    assert.equal(upstreamCalls.some((url) => url.includes("minlatitude=36.9") && url.includes("maxlongitude=-94.5")), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("reviews and redacts public-safe exports before download", async () => {
  const ts = await import("typescript");
  const validator = ts.transpileModule(await readFile(new URL("../app/research-context.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const validatorUrl = `data:text/javascript;base64,${Buffer.from(validator).toString("base64")}`;
  const source = (await readFile(new URL("../app/export-center.ts", import.meta.url), "utf8"))
    .replace('from "./research-context";', `from "${validatorUrl}";`);
  const javascript = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: "export-center.ts",
  }).outputText;
  const exports = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);
  const temporalSweep = { mode: "snapshot", frame: 2026, rangeStart: 1885, rangeEnd: 2026, windowStart: 2026, stepRule: "available-events", interpolation: false };

  const protectedReview = exports.buildPublicSafeExport({
    exportedAt: "2026-08-24T18:30:00.000Z",
    locationCameraRedacted: true,
    view: { center: [-97.5, 38.5], zoom: 7, bearing: 0, pitch: 0 },
    projection: "mercator",
    basemap: "midnight",
    layerOrder: ["planning"],
    temporalSweep,
    workspace: "trust",
    layers: [{ id: "planning", title: "Planning", opacity: 1, attribution: "Site fixture", releaseState: "HELD", generalization: "Generalized", correction: "NONE" }],
    selection: {
      featureId: "protected-1",
      title: "Protected fixture",
      layerId: "planning",
      evidenceState: "DENIED_BY_POLICY",
      evidenceReference: "fixture:protected-1",
      temporalScope: "2026 fixture",
      sourceYear: 2026,
      temporalMode: "exact",
      sourceTime: "2026",
      releaseTime: "UNRELEASED",
      lastUpdate: "2026-08-24",
      reviewState: "HELD",
      releaseState: "HELD",
      correctionState: "NONE",
      geometry: { type: "Point", coordinates: [-97.5, 38.5] },
      generalization: "Generalized",
    },
  });

  assert.equal(protectedReview.payload.format, "kfm-public-safe-map-export-v2");
  assert.equal(protectedReview.payload.map.center, "WITHHELD_BROWSER_LOCATION");
  assert.equal(protectedReview.payload.selection.geometry, "WITHHELD_BY_POLICY");
  assert.equal(protectedReview.withheldFeatureCount, 1);
  assert.equal(protectedReview.downloadAllowed, true);

  const blockedReview = exports.buildPublicSafeExport({
    ...protectedReview.payload,
    exportedAt: "2026-08-24T18:31:00.000Z",
    locationCameraRedacted: false,
    view: { center: [-97.5, 38.5], zoom: 7, bearing: 0, pitch: 0 },
    projection: "mercator",
    basemap: "midnight",
    layerOrder: ["planning"],
    temporalSweep,
    workspace: "trust",
    layers: [{ id: "planning", title: "Planning", opacity: 1, attribution: "", releaseState: "HELD", generalization: "Generalized", correction: "NONE" }],
    selection: null,
  });
  assert.equal(blockedReview.downloadAllowed, false);
  assert.equal(blockedReview.checks.find((check) => check.id === "attribution").state, "BLOCK");
});

test("binds a governed temporal sweep to map filters, live-source holds, comparison, stories, and exports", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const runtime = await readFile(new URL("../app/map-runtime.ts", import.meta.url), "utf8");
  const liveContext = await readFile(new URL("../app/live-context.ts", import.meta.url), "utf8");
  const exportCenter = await readFile(new URL("../app/export-center.ts", import.meta.url), "utf8");
  const workspaceModel = await readFile(new URL("../app/workspace-model.ts", import.meta.url), "utf8");
  const snapshotMap = await readFile(new URL("../app/snapshot-map.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");

  assert.match(page, /Explore the map by year/);
  assert.match(page, /applyTemporalRegistryFilters/);
  assert.match(page, /selection\.kind !== "registry"[\s\S]+filter === "ALL"/);
  assert.match(page, /officialContextIdForSelection/);
  assert.match(page, /data-committed=\{step === temporalQuery\.frame\}/);
  assert.match(page, /aria-label="Preview time before committing; every year from 1800 is selectable"/);
  assert.match(runtime, /setRegistryFilter\(map, renderer\.id, filter\)/);
  assert.match(liveContext, /OFFICIAL_CONTEXT_TEMPORAL_SUPPORT/);
  assert.match(liveContext, /supportedFrames\.includes\(frame\)/);
  assert.match(exportCenter, /sweepMode: input\.temporalSweep\.mode/);
  assert.match(exportCenter, /interpolation: input\.temporalSweep\.interpolation/);
  assert.match(workspaceModel, /temporalSweep\?: Readonly/);
  assert.match(snapshotMap, /temporalQueryForSnapshot/);
  assert.match(snapshotMap, /applyRegistryState\([\s\S]+query\.frame[\s\S]+query\)/);
  assert.match(css, /\.timeline-sweep-setup/);
});

test("keeps the global header and map controls in one responsive toolbar", async () => {
  const [page, css, toolbar] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
    readFile(new URL("../app/map-toolbar.tsx", import.meta.url), "utf8"),
  ]);

  assert.equal((page.match(/<header\b[^>]*className="topbar">/g) ?? []).length, 1);
  assert.equal((page.match(/<nav className="map-chrome-dock" aria-label="Map view and controls">/g) ?? []).length, 1);
  assert.doesNotMatch(page, /className="top-context"/);
  assert.doesNotMatch(page, /className="mission-band map-command-bar"/);
  assert.doesNotMatch(page, /<nav className="map-view-mode-strip"/);
  assert.doesNotMatch(page, /<nav className="map-control-strip"/);
  assertHeaderWorkflowOrder(page);
  assert.doesNotMatch(page, /className="mobile-primary-tabs"|className="header-workflows"/);
  assert.match(page, /className="header-overflow-panel"[\s\S]*className="header-overflow-workspaces"[\s\S]*>Map<\/button>[\s\S]*>Reports<\/button>[\s\S]*>Stories<\/button>[\s\S]*className="share-action"[\s\S]*>Share current view<\/button>[\s\S]*className="about-action" href="\/about">About<\/Link>/);
  assert.match(page, /const closeHeaderOverflow = useCallback[\s\S]*summary\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(page, /openPrimaryWorkspace\("reports"\); closeHeaderOverflow\(event\.currentTarget\)/);
  assert.match(page, /openPrimaryWorkspace\("stories"\); closeHeaderOverflow\(event\.currentTarget\)/);
  assert.match(page, /closeHeaderOverflow\(event\.currentTarget\); shareView\(event\.currentTarget\)/);
  assert.match(page, /className="map-dock-context sr-only"[^>]*><strong>\{selectedLabel\}<\/strong><small>\{temporalScopeLabel\}/);
  assert.match(page, /className="map-dock-menu-representations" role="group" aria-label="Map representation"/);
  assert.doesNotMatch(page, /className="map-dock-representations"/);
  assert.match(page, /aria-label="Underground Logs & sections" title="Underground Logs & sections"[\s\S]*?<b>Underground<\/b><span className="sr-only">Logs &amp; sections<\/span>/);
  for (const label of ["Underground", "2D", "Terrain 3D", "Globe", "Compare", "Time", "Layers", "Places"]) {
    assert.match(page, new RegExp(`>${label}(?:\\s|<)`));
  }
  for (const label of ["Style &amp; basemap", "Map controls", "Kansas historic maps", "Source status", "Live controls", "Today’s baseline"]) {
    assert.match(page, new RegExp(`>${label}(?:\\s|<)`));
  }
  assert.match(toolbar, /aria-label="Source recovery and original files"/);
  assert.match(page, /className="layer-panel-explore"[\s\S]*?openMapUtility\("history"\); }}>Kansas historic maps<\/button>/);
  assert.match(page, /className="timeline-primary-actions"><Link href="\/observatory">Provider history ↗<\/Link>/);
  assert.doesNotMatch(page, /className="map-dock-basemap map-dock-wide-only"/);
  assert.doesNotMatch(page, /className="map-dock-action map-dock-wide-only"/);
  assert.match(page, /QUICK_LIVE_CONTEXT_IDS\.map/);
  assert.match(page, /mapUtilityView === "scene"[\s\S]*?<RenderQualityControl value=\{renderQuality\} onChange=\{chooseRenderQuality\} \/>/);
  assert.doesNotMatch(page, /className="qwen-header-action"/);
  assert.match(page, /className="welcome-ai-entry qwen-header-entry"/);
  assert.doesNotMatch(page, /className="qwen-map-launch"/);
  assert.doesNotMatch(page, /["'`]\/api\/qwen/);
  assert.match(page, /else if \(qwenOpen\) closeQwenCompanion\(\);/);
  assert.match(page, /id="qwen-map-panel"[^>]*role="dialog"/);
  assert.match(page, /<AssistantWorkspace\b/);
  assert.doesNotMatch(page, /LOCAL_QWEN_BRIDGE|LOCAL ONLY · NO HOSTED FALLBACK/);
  assert.match(css, /--global-header-height:\s*54px/);
  assert.match(css, /--mobile-header-height:\s*54px/);
  assert.match(css, /--topbar:\s*var\(--global-header-height\)/);
  assert.match(css, /--map-dock-height:\s*0px/);
  assert.match(css, /grid-template-areas:\s*"brand search map actions"/);
  assert.match(css, /\.map-chrome-dock\s*\{[^}]*height:\s*44px/s);
  assert.match(css, /\.map-dock-representations > button,[\s\S]*?min-height:\s*44px/);
  assert.match(css, /\.qwen-panel\s*\{[^}]*top:\s*calc\(var\(--map-overlay-top\) \+ 8px\)/s);
  assert.match(css, /@media \(min-width: 1800px\) \{[\s\S]*?\.map-dock-map-menu \{ display: block; \}/);
  assert.match(page, /className="map-dock-menu-representations"[\s\S]*?\{mapRepresentationControls\(\)\}/);
  assert.match(page, /className="map-dock-menu-quick" role="group" aria-label="Quick map controls"/);
  assert.match(css, /\.header-overflow-workspaces \{ display: grid;/);
  assert.doesNotMatch(css, /map-command-bar|map-view-mode-strip|map-control-strip/);
});

test("keeps the complete function inventory three-axis and runtime seam fail closed", async () => {
  const ts = await import("typescript");
  const registrySource = await readFile(new URL("../app/function-registry.ts", import.meta.url), "utf8");
  const seamSource = await readFile(new URL("../app/runtime-seam.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const compile = (source, fileName) => ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName,
  }).outputText;
  const registry = await import(`data:text/javascript;base64,${Buffer.from(compile(registrySource, "function-registry.ts")).toString("base64")}`);
  const seam = await import(`data:text/javascript;base64,${Buffer.from(compile(seamSource, "runtime-seam.ts")).toString("base64")}`);

  assert.equal(registry.FUNCTION_REGISTRY.some((record) => record.title === "Export" && record.maturity === "IMPLEMENTED"), true);
  assert.equal(registry.FUNCTION_REGISTRY.some((record) => record.title === "Compare" && record.state === "GATED"), true);
  assert.equal(registry.MAP_FUNCTIONS.length, 20);
  assert.equal(registry.SITE_EXTENSION_FUNCTIONS.length, 9);
  assert.equal(registry.OPERATIONAL_HANDOFFS.length, 6);
  assert.equal(registry.FUNCTION_REGISTRY.length, 35);
  assert.equal(new Set(registry.FUNCTION_REGISTRY.map((record) => record.id)).size, 35);
  assert.equal(registry.MAP_FUNCTIONS.every((record) => record.inventory === "MAP FUNCTION MATRIX"), true);
  assert.equal(registry.MAP_FUNCTIONS.some((record) => record.id === "hover-summary" && record.maturity === "NOT IMPLEMENTED"), true);
  assert.equal(registry.MAP_FUNCTIONS.some((record) => record.id === "story-node" && record.state === "BOUNDED"), true);
  assert.equal(registry.functionsForGroup("OPERATIONAL_HANDOFF").every((record) => record.action === "COPY_HANDOFF"), true);
  assert.equal(seam.runtimeSeamStepForSelection(null).state, "ABSTAINED");
  assert.equal(seam.runtimeSeamStepForSelection("DENIED_BY_POLICY").state, "DENIED");
  assert.equal(seam.runtimeSeamStepForSelection("SOURCE_STALE").state, "STALE");
  assert.equal(seam.runtimeSeamStepForSelection("ERROR").state, "ERROR");
  assert.equal(seam.runtimeSeamStepForSelection("ANSWER").state, "READY");
  assert.match(page, /Function and interface navigator/);
  assert.match(page, /record\.action === "OPEN_TIMELINE"/);
  assert.match(page, /All 38 repository feature families/);
  assert.match(page, /Compose/);
  assert.match(page, /<Link className="about-action"/);
});

test("keeps the feature, connection, action, and coding registries aligned", async () => {
  const features = await readFile(new URL("../app/site-features.ts", import.meta.url), "utf8");
  const connections = await readFile(new URL("../app/site-connections.ts", import.meta.url), "utf8");
  const actions = await readFile(new URL("../app/site-actions.ts", import.meta.url), "utf8");
  const architecture = await readFile(new URL("../app/site-architecture.ts", import.meta.url), "utf8");
  const registry = await readFile(new URL("../app/site-registry.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const docs = await readFile(new URL("../docs/SITE_FEATURE_CONNECTION_ACTION_MAP.md", import.meta.url), "utf8");

  assert.match(features, /id: "earthquake-seismic-context"/);
  assert.match(features, /id: "hydrology-river-pulse"/);
  assert.match(features, /id: "smoke-weather-context"/);
  assert.match(features, /id: "held-raspberry-waveform-bridge"/);
  assert.match(connections, /CONNECTION_CODE_PATHS/);
  // Standard feeds such as earthquakes and Raspberry Shake are derived from their apiPath
  // (checked at runtime in kansas-discovery-layers.test.mjs); exceptions stay explicit.
  assert.match(connections, /STANDARD_FEED_CODE_PATHS/);
  assert.match(connections, /const connectionFeed = /);
  assert.match(connections, /"usgs-streamflow"/);
  assert.match(connections, /"noaa-hms-smoke"/);
  assert.match(actions, /id: "toggle-context-group"/);
  assert.match(actions, /id: "refresh-streamflow"/);
  assert.match(actions, /id: "refresh-radar-frames"/);
  assert.match(actions, /id: "open-provider-source"/);
  assert.match(architecture, /id: "registry-and-alignment"/);
  assert.match(architecture, /route: "\/api\/live-context"/);
  assert.match(registry, /SITE_REGISTRY_VERSION = "kfm-site-registry-v1"/);
  assert.match(registry, /validateSiteRegistry/);
  assert.match(page, /officialReadyCount/);
  assert.match(docs, /Alignment contract/);
  assert.match(docs, /Held ideas intentionally scaffolded/);
});

test("keeps layer controls direct and source clocks in progressive detail", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/map-layers.css", import.meta.url), "utf8");

  assert.match(page, /type LeftPanelMode = "views" \| "layers" \| "live"/);
  assert.match(page, /aria-label="Layer views"/);
  assert.match(page, /Browse/);
  assert.match(page, /Search layers, places, providers/);
  assert.match(page, /className="layer-map-time"/);
  assert.match(page, /Change time/);
  assert.match(page, /className="official-context-catalog"[^>]*hidden=\{layerCatalogView === "local"\}/);
  assert.match(page, /className="local-layer-settings" hidden=\{!earthEngineContext\.enabled \|\| layerCatalogView === "official"/);
  assert.match(page, /className="visibility-switch"/);
  assert.match(page, /className="official-context-options"/);
  assert.match(page, /className="layer-task-links"/);
  assert.match(page, /<TopicSelect label="Layer topic"/);
  assert.match(page, /openMapUtility\("scene", event.currentTarget\)/);
  const openMapSettings = page.slice(page.indexOf("const openMapSettings = useCallback"), page.indexOf("const openEarthEngineLayers = useCallback"));
  assert.doesNotMatch(openMapSettings, /setLayerCatalogView\("local"\)/);
  assert.match(page, /className="reviewed-imagery-section"/);
  assert.doesNotMatch(page, /aria-label="Open installed Earth Engine layers"/);
  assert.match(page, /source-time-control/);
  assert.match(css, /\.layer-panel \[hidden\] \{ display: none !important; \}/);
  assert.match(css, /\.layer-panel\[data-panel-mode="layers"\] \.layer-catalog-body,[\s\S]*overflow-y: auto/);
  assert.match(css, /\.layer-panel \.visibility-switch \{ width: 44px; height: 44px; \}/);
  assert.match(css, /@media \(max-width: 760px\)/);
});

test("carries governed map context into creation workflows and checked source portals", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const sources = await readFile(new URL("../app/source-intelligence.ts", import.meta.url), "utf8");
  const workspaceModel = await readFile(new URL("../app/workspace-model.ts", import.meta.url), "utf8");
  const workspaces = await readFile(new URL("../app/report-story-workspaces.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");

  assert.match(page, /Map context ready/);
  assert.match(page, /Create evidence report/);
  assert.match(page, /Create guided story/);
  assert.match(page, /Inspect connected sources/);
  assert.match(page, /DRAFT · NOT PUBLISHED/);
  assert.match(page, /setReportLayerIds\(activeLayers\.map/);
  assert.match(sources, /sourceUrl: string/);
  assert.match(sources, /checkedAt: string/);
  assert.match(sources, /SourceAdmissionState/);
  for (const state of ["candidate", "context-only", "admitted", "held", "quarantined", "denied"]) {
    assert.match(sources, new RegExp(`"${state}"`));
  }
  assert.match(sources, /(?:^|["'\s(])https:\/\/kgs\.ku\.edu\/data-and-maps(?:$|["'\s)])/);
  assert.match(sources, /(?:^|["'\s(])https:\/\/www\.ksdot\.gov\/about\/our-organization\/divisions\/planning-and-development\/kansas-maps-and-gis-resources(?:$|["'\s)])/);
  for (const type of ["SourceDescriptor", "EvidenceRecord", "TemporalExtent", "MapSnapshot", "ReportDraft", "StoryScene", "PolicyDecision", "TrustState"]) {
    assert.match(workspaceModel, new RegExp(`(?:interface|type) ${type}`));
  }
  assert.match(workspaceModel, /Trust in the map/);
  assert.match(workspaceModel, /Protected detail fails closed/);
  assert.match(workspaces, /Export Markdown/);
  assert.match(workspaces, /onClick=\{\(\) => exportReport\("json"\)\}>Export report JSON/);
  assert.match(workspaces, /DRAFT · NOT PUBLISHED/);
  assert.match(workspaces, /localStorage/);
  assert.match(css, /\.map-context-card/);
  assert.match(css, /\.source-admission-legend/);
  assert.match(css, /\.source-candidate-card footer a/);
});
