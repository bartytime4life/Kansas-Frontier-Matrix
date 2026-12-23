import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';

// Run the actual page selection constructor, export assembly and exporter.
// These fixtures are invented records; no network, admission or release occurs.
const read = path => readFile(new URL('../app/' + path, import.meta.url), 'utf8');
const tree = ts.createSourceFile('page.tsx', await read('page.tsx'), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
const compile = source => ts.transpileModule(source, { fileName: 'captured.tsx', compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
} }).outputText;
function evaluate(expression, scope = {}) {
  return new Function(...Object.keys(scope), compile('return (' + expression + ');'))(...Object.values(scope));
}
function declaration(name, ast = tree) {
  let result;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === name) result = node.initializer;
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.ok(result, 'capture actual declaration: ' + name);
  return result.getText(ast);
}
const execute = (name, scope = {}) => evaluate(declaration(name), scope);
async function loadModule(path, imports = {}) {
  const exports = {};
  new Function('exports', 'require', compile(await read(path)))(exports, name => {
    assert.ok(Object.hasOwn(imports, name), 'unexpected runtime dependency: ' + name);
    return imports[name];
  });
  return exports;
}
const civic = await loadModule('civic-districts.ts');
const history = await loadModule('civic-history.ts', { './civic-districts': civic });
const research = await loadModule('research-context.ts');
const temporal = await loadModule('temporal-sweep.ts');
const exporter = await loadModule('export-center.ts', { './research-context': research });
const liveText = await read('live-context.ts');
const liveTree = ts.createSourceFile('live-context.ts', liveText, ts.ScriptTarget.ES2022, true);
function liveSource(id) {
  let result;
  function visit(node) {
    if (ts.isObjectLiteralExpression(node) && node.properties.some(property =>
      ts.isPropertyAssignment(property) && property.name.getText(liveTree) === 'id' && property.initializer.text === id)) result = node;
    ts.forEachChild(node, visit);
  }
  visit(liveTree);
  assert.ok(result, 'use the connected source contract: ' + id);
  return evaluate(result.getText(liveTree), { POPULATION_PRISM_LAYER_ID: 'population-prisms' });
}
const countySource = liveSource('census-counties');
const externalSource = liveSource('usgs-earthquakes');
const categoriesText = await read('layer-workspaces.ts');
const categories = evaluate(declaration('OFFICIAL_SOURCE_CATEGORY',
  ts.createSourceFile('layer-workspaces.ts', categoriesText, ts.ScriptTarget.ES2022, true)));
const baseLayer = execute('BASEMAP_CONTEXT_LAYER');
const sources = [countySource, externalSource, civic.CIVIC_SOURCE];
const identity = execute('officialContextIdForSelection', { OFFICIAL_CONTEXT_SOURCES: sources });
const held = execute('officialSelectionIsHeld', {
  officialContextIdForSelection: identity, CIVIC_ID: civic.CIVIC_ID,
  civicRecordMatchesDay: history.civicRecordMatchesDay, OFFICIAL_CONTEXT_PRESENT_FRAME: 2026,
});
const contextScope = {
  ...civic, ...history, BASEMAP_CONTEXT_LAYER: baseLayer, OFFICIAL_SOURCE_CATEGORY: categories,
  OFFICIAL_CONTEXT_BY_SOURCE_ID: Object.fromEntries(sources.map(source => [source.sourceId, source])),
  stringContextProperty: execute('stringContextProperty'), numberContextProperty: execute('numberContextProperty'),
  // Attribute presentation is outside this export; source and time use real helpers.
  drawerArtifactAttributes: () => [],
};
contextScope.officialContextSummary = execute('officialContextSummary', contextScope);
contextScope.officialContextTime = execute('officialContextTime', contextScope);
const construct = execute('buildBasemapContext', contextScope);
const geometry = { type: 'Point', coordinates: [-98.23, 38.71] };
const county = () => construct({ source: countySource.sourceId, id: '20053', geometry,
  properties: { name: 'Ellsworth County', populationEstimate: 6376, retrievedAt: '2026-11-29T12:00:00Z' } }, ...geometry.coordinates);
const registry = () => {
  const selected = county();
  return { ...selected, kind: 'registry', featureId: 'registry-1988', layerId: 'registry-history',
    layer: { ...selected.layer, id: 'registry-history', attribution: 'Registry fixture credit',
      sourceTime: 'Declared 1988 record', temporal: { mode: 'through' } },
    properties: { ...selected.properties, year: 1988, title: 'Registry fixture', sourceOrganization: 'Registry provider',
      citation: 'EvidenceRef:registry-1988', rights: 'Fixture reuse terms', evidenceState: 'CORRECTED',
      reviewState: 'FIXTURE_REVIEW', correctionState: 'CORRECTED_FIXTURE', uncertainty: 'Fixture limitation' } };
};
function assembly(selected = county(), options = {}) {
  const {
    frame = 2026, buildCurrent = true, civicDay = '2026-11-29', candidates = [], sourceList = sources,
    activeLayers = [], locationCameraRedacted = false, locationDerivedViewRef = { current: false },
  } = options;
  const scope = {
    useCallback: callback => callback, activeLayers, selected, basemap: 'midnight', currentWorkspace: 'trust',
    layerOrder: activeLayers.map(layer => layer.id), locationCameraRedacted, locationDerivedViewRef,
    opacity: {}, projection: 'mercator', temporalMode: 'snapshot', temporalStepRule: 'available-events',
    temporalQuery: { mode: 'snapshot', frame, rangeStart: 1800, rangeEnd: 2026, windowStart: frame },
    view: { center: [-97.5, 38.5], zoom: 7, bearing: 0, pitch: 0 },
  };
  scope.selectedTimeMismatch = execute('selectedTimeMismatch', {
    ...scope, selectedIsHeldOfficialContext: held(selected, frame, buildCurrent, civicDay),
    isFeatureAvailableForTemporalQuery: temporal.isFeatureAvailableForTemporalQuery,
  });
  scope.exportSelectionProvenance = execute('exportSelectionProvenance', {
    ...civic, ...history, officialContextIdForSelection: identity, OFFICIAL_CONTEXT_SOURCES: sourceList,
    SOURCE_CANDIDATES: candidates, researchSourceUrl: research.researchSourceUrl,
  });
  let assembled;
  scope.buildPublicSafeExport = input => { assembled = input; return exporter.buildPublicSafeExport(input); };
  const build = execute('buildExportReview', scope);
  return { build, review: build('2026-11-29T14:00:00Z'), get input() { return assembled; }, scope };
}
const attributionCheck = review => review.checks.find(check => check.id === 'attribution');
let inspector;
function findInspector(node) {
  if (ts.isJsxElement(node) && node.openingElement.attributes.properties.some(attribute =>
    attribute.name?.getText(tree) === 'className' && attribute.initializer?.text === 'map-control-group temporal-axis-inspector')) inspector = node;
  ts.forEachChild(node, findInspector);
}
findInspector(tree);
assert.ok(inspector, 'capture the export temporal-axis inspector');
function inspectorHtml(review, selected) {
  return renderToStaticMarkup(evaluate(inspector.getText(tree), {
    require: () => jsxRuntime, exports: {}, exportReview: review, selected, temporalScopeLabel: '2026',
    temporalMode: 'snapshot', temporalStepRule: 'available-events',
  }));
}

test('Census selection exports its 2020 provenance independently of map 2026 and zero catalog layers', () => {
  const selected = county(), { review } = assembly(selected);
  const payload = JSON.parse(JSON.stringify(review.payload));
  assert.equal(payload.format, 'kfm-public-safe-map-export-v2');
  assert.equal(payload.authority, 'SITE_LOCAL_DEMONSTRATION');
  assert.equal(payload.publicEffect, 'DOWNLOAD_ONLY');
  assert.equal(payload.temporalQuery.activeYear, 2026);
  assert.equal(payload.temporalQuery.featureOrSourceYear, 2020);
  assert.equal(payload.selection.sourceYear, 2020);
  assert.equal(payload.selection.sourceOrganization, countySource.organization);
  assert.equal(payload.selection.sourceUrl, countySource.sourceUrl);
  assert.equal(payload.selection.attribution, countySource.attribution);
  assert.equal(payload.selection.rights, selected.properties.rights);
  assert.ok(payload.selection.limitations.includes(countySource.boundary));
  assert.ok(payload.selection.limitations.includes(selected.properties.uncertainty));
  assert.deepEqual(payload.layers, []);
  assert.equal(review.downloadAllowed, true);
  assert.equal(attributionCheck(review).state, 'PASS');
  assert.match(attributionCheck(review).detail, /exported catalog layer/);
  assert.doesNotMatch(attributionCheck(review).detail, /visible layer/i);
  assert.equal(selected.properties.year, 2026, 'map/renderer year remains unchanged');
  assert.match(review.checks.find(check => check.id === 'time').detail, /map year 2026; feature\/source year 2020/);
  assert.match(inspectorHtml(review, selected), /Feature \/ source year<\/dt><dd>2020<\/dd>/);
  assert.equal(payload.selection.evidenceState, 'MISSING_EVIDENCE');
  assert.equal(payload.selection.reviewState, 'NOT_KFM_REVIEWED');
  assert.equal(payload.trust.evidencePolicyReviewReleaseMutation, false);
});

test('registry records retain a non-current declared year and their evidence/review/correction posture', () => {
  const selected = registry(), { review } = assembly(selected);
  assert.equal(review.payload.temporalQuery.activeYear, 2026);
  assert.equal(review.payload.temporalQuery.featureOrSourceYear, 1988);
  assert.equal(review.payload.selection.sourceOrganization, 'Registry provider');
  assert.equal(review.payload.selection.sourceUrl, null);
  assert.equal(review.payload.selection.evidenceReference, selected.properties.citation);
  for (const key of ['evidenceState', 'reviewState', 'releaseState', 'correctionState']) {
    assert.equal(review.payload.selection[key], selected.properties[key]);
  }
  assert.match(inspectorHtml(review, selected), /Feature \/ source year<\/dt><dd>1988<\/dd>/);
});

test('external and basemap source years stay unknown despite prose dates, retrieval time and display year', () => {
  for (const source of [externalSource.sourceId, 'unregistered-vector-source']) {
    const selected = construct({ source, id: 'external-fixture', geometry,
      properties: { name: 'Unknown source year', retrievedAt: '2026-11-29T12:00:00Z' } }, ...geometry.coordinates);
    selected.properties.temporalScope = '2021 source, published 2024, range 1850–2026';
    selected.layer = { ...selected.layer, sourceTime: '1850–2026 archive retrieved 2026' };
    const { review } = assembly(selected);
    assert.equal(review.payload.temporalQuery.featureOrSourceYear, null);
    assert.equal(review.payload.selection.sourceYear, null);
    assert.equal(review.payload.selection.sourceUrl, source === externalSource.sourceId ? externalSource.sourceUrl : null);
    assert.equal(selected.properties.year, 2026);
    assert.match(review.checks.find(check => check.id === 'time').detail, /feature\/source year UNKNOWN/);
    assert.match(inspectorHtml(review, selected), /Feature \/ source year<\/dt><dd>UNKNOWN<\/dd>/);
  }
});

test('civic exports use actual checked effective-record metadata, including the historical source credit', () => {
  for (const [congress, day, expected] of [[119, null, 2025], [82, '1952-06-01', 1952]]) {
    const properties = { name: 'District fixture', congressNumber: congress, sourceDay: day,
      termStart: history.civicTermStart(congress), termEndExclusive: history.civicTermStart(congress + 1) };
    const selected = construct({ source: civic.CIVIC_SOURCE.sourceId, id: 'district', geometry, properties }, ...geometry.coordinates);
    const { review } = assembly(selected, { frame: day ? 1952 : 2026, civicDay: day ?? '2026-11-29' });
    const source = history.civicSourceForRecord(properties);
    assert.equal(review.payload.selection.sourceYear, expected);
    assert.equal(review.payload.selection.sourceUrl, source.sourceUrl);
    assert.equal(review.payload.selection.sourceOrganization, source.organization);
    assert.equal(review.payload.selection.attribution, source.attribution);
  }
  const selected = construct({ source: civic.CIVIC_SOURCE.sourceId, id: 'unknown-district', geometry,
    properties: { name: 'No checked metadata' } }, ...geometry.coordinates);
  const h = assembly(selected);
  assert.equal(h.scope.exportSelectionProvenance(selected).sourceYear, null);
  assert.equal(h.review.payload.selection, null, 'unchecked civic record stays held');
});

test('missing or whitespace selected attribution blocks with zero or attributed catalog layers', () => {
  for (const attribution of [undefined, null, '', ' \n\t ']) {
    for (const withCatalog of [false, true]) {
      const selected = county();
      selected.layer = { ...selected.layer, attribution };
      const { review } = assembly(selected, { activeLayers: withCatalog ? [baseLayer] : [] });
      assert.equal(attributionCheck(review).state, 'BLOCK');
      assert.equal(review.downloadAllowed, false);
    }
  }
});

test('an exported catalog layer without attribution still blocks with or without a selection', () => {
  for (const attribution of [undefined, '', ' \t\n']) {
    for (const selected of [null, county()]) {
      const { review } = assembly(selected, { activeLayers: [{ ...baseLayer, attribution }] });
      assert.equal(attributionCheck(review).state, 'BLOCK');
      assert.equal(review.downloadAllowed, false);
    }
  }
});

test('source URLs use the existing validator and never manufacture a URL from an EvidenceRef', () => {
  for (const url of ['https://www.census.gov/source', 'http://example.org/source', 'javascript:alert(1)',
    'data:text/plain,private', 'file:///private', 'https://user:secret@example.org/', 'not-a-url',
    'https://example.org/' + 'x'.repeat(2048), undefined]) {
    for (const kind of ['registry', 'official']) {
      const selected = kind === 'registry' ? registry() : county();
      const { review } = assembly(selected, {
        candidates: [{ layerId: selected.layerId, sourceUrl: url }],
        sourceList: [{ ...countySource, sourceUrl: url }, externalSource, civic.CIVIC_SOURCE],
      });
      assert.equal(JSON.parse(JSON.stringify(review.payload)).selection.sourceUrl, research.researchSourceUrl(url));
      assert.equal(review.payload.selection.sourceYear, kind === 'registry' ? 1988 : 2020);
    }
  }
  const selected = registry();
  selected.properties.citation = 'https://example.org/evidence-is-not-a-source-url';
  assert.equal(assembly(selected).review.payload.selection.sourceUrl, null);
});

test('the exporter independently validates URLs even when a caller bypasses page validation', () => {
  const { input } = assembly(county());
  for (const sourceUrl of ['https://www.census.gov/source', 'http://example.org/source', 'javascript:alert(1)',
    'https://user:secret@example.org/', 'https://example.org/' + 'x'.repeat(2048), undefined]) {
    const review = exporter.buildPublicSafeExport({ ...input, selection: { ...input.selection, sourceUrl } });
    assert.equal(JSON.parse(JSON.stringify(review.payload)).selection.sourceUrl, research.researchSourceUrl(sourceUrl));
    assert.equal(review.downloadAllowed, true, 'unknown URL is disclosed as null, not invented or promoted');
  }
});

test('actual time holds and mismatches omit selected geometry and provenance before export', () => {
  const exact = registry(); exact.layer.temporal = { mode: 'exact' };
  for (const [selected, options] of [[county(), { frame: 2025 }], [county(), { buildCurrent: false }], [exact, {}]]) {
    selected.properties.sourceOrganization = 'OMIT_SOURCE_SENTINEL';
    selected.properties.lastUpdate = 'OMIT_UPDATE_SENTINEL';
    selected.properties.reviewState = 'OMIT_REVIEW_SENTINEL';
    selected.properties.correctionState = 'OMIT_CORRECTION_SENTINEL';
    selected.layer.sourceTime = 'OMIT_TIME_SENTINEL';
    selected.layer.releaseTime = 'OMIT_RELEASE_SENTINEL';
    const h = assembly(selected, options);
    assert.equal(h.scope.selectedTimeMismatch, true);
    assert.equal(h.input.selection, null);
    assert.equal(h.review.payload.selection, null);
    assert.equal(h.review.payload.temporalQuery.featureOrSourceYear, null);
    assert.doesNotMatch(JSON.stringify(h.review.payload), /OMIT_|coordinates/);
    const html = inspectorHtml(h.review, selected);
    assert.match(html, /Feature \/ source year<\/dt><dd>NO SELECTION<\/dd>/);
    assert.doesNotMatch(html, /OMIT_/);
    assert.equal(h.review.downloadAllowed, true);
  }
});

test('protected or restricted selections redact geometry and every new source field, with explicit reasons', () => {
  for (const [evidenceState, releaseState] of [['DENIED_BY_POLICY', 'HELD'], ['RESTRICTED_ACCESS', 'HELD'], ['MISSING_EVIDENCE', 'RESTRICTED']]) {
    for (const locationCameraRedacted of [false, true]) {
      const selected = registry();
      Object.assign(selected.properties, { evidenceState, releaseState, sourceOrganization: 'PRIVATE_SOURCE_SENTINEL',
        rights: 'PRIVATE_RIGHTS_SENTINEL', uncertainty: 'PRIVATE_LIMITATION_SENTINEL' });
      selected.layer.attribution = 'PRIVATE_ATTRIBUTION_SENTINEL';
      const { review, scope } = assembly(selected, { locationCameraRedacted,
        candidates: [{ layerId: selected.layerId, sourceUrl: 'https://example.org/private?lng=-98.23&lat=38.71' }] });
      const output = review.payload.selection;
      for (const key of ['sourceYear', 'sourceOrganization', 'sourceUrl', 'attribution', 'rights', 'limitations']) assert.equal(output[key], null);
      assert.equal(output.geometry, 'WITHHELD_BY_POLICY');
      assert.equal(output.sourceMetadataRedactionReason, 'WITHHELD_BY_POLICY');
      assert.equal(review.payload.temporalQuery.featureOrSourceYear, null);
      assert.deepEqual(review.payload.map.center, locationCameraRedacted ? 'WITHHELD_BROWSER_LOCATION' : scope.view.center);
      assert.equal(review.payload.map.zoom, locationCameraRedacted ? 'WITHHELD' : scope.view.zoom);
      assert.equal(review.checks.find(check => check.id === 'camera').state, locationCameraRedacted ? 'REDACTED' : 'PASS');
      assert.equal(review.withheldFeatureCount, 1);
      assert.equal(review.downloadAllowed, true);
      assert.equal(output.evidenceState, evidenceState);
      assert.equal(output.releaseState, releaseState);
      assert.doesNotMatch(JSON.stringify(review.payload), /PRIVATE_|example\.org\/private|-98\.23|38\.71/);
      assert.match(inspectorHtml(review, selected), /Feature \/ source year<\/dt><dd>WITHHELD<\/dd>/);
    }
  }
});

test('immediate camera privacy redacts new source metadata without bypassing public attribution review', () => {
  const locationDerivedViewRef = { current: false };
  const h = assembly(county(), { locationDerivedViewRef });
  assert.equal(h.review.payload.selection.sourceYear, 2020);
  locationDerivedViewRef.current = true;
  const review = h.build('2026-11-29T14:01:00Z');
  assert.equal(review.payload.map.center, 'WITHHELD_BROWSER_LOCATION');
  assert.equal(review.payload.selection.sourceUrl, null);
  assert.equal(review.payload.selection.sourceMetadataRedactionReason, 'WITHHELD_BROWSER_LOCATION');
  const selected = county(); selected.layer.attribution = ' ';
  assert.equal(assembly(selected, { locationDerivedViewRef }).review.downloadAllowed, false);
});

test('legacy protected inputs may omit additive fields while public inputs still require selected attribution', () => {
  const selected = registry(); selected.properties.evidenceState = 'DENIED_BY_POLICY';
  const { input } = assembly(selected, { activeLayers: [baseLayer] });
  for (const key of ['sourceOrganization', 'sourceUrl', 'attribution', 'rights', 'limitations']) delete input.selection[key];
  const review = exporter.buildPublicSafeExport(input);
  assert.equal(review.downloadAllowed, true);
  assert.equal(review.payload.selection.sourceUrl, null);
  assert.equal(review.payload.selection.geometry, 'WITHHELD_BY_POLICY');
  input.selection = { ...input.selection, evidenceState: 'MISSING_EVIDENCE' };
  assert.equal(exporter.buildPublicSafeExport(input).downloadAllowed, false);
});

test('no selection remains allowed and claims no source URL or year', () => {
  const { review } = assembly(null);
  assert.equal(review.downloadAllowed, true);
  assert.equal(review.payload.selection, null);
  assert.equal(review.payload.temporalQuery.featureOrSourceYear, null);
  assert.equal(review.checks.find(check => check.id === 'selection').state, 'NOTICE');
  assert.match(inspectorHtml(review, null), /Feature \/ source year<\/dt><dd>NO SELECTION<\/dd>/);
});
