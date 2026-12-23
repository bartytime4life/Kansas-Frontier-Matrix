import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { componentHarness, findNode } from './component-harness.mjs';
const code = ts.transpileModule(await readFile('app/river-pulse-visuals.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { riverSignalGroups, nearestRiverSample } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('network segments partition gauges without counting zero as flowing or stale as measured', () => {
  const values = [{ value: 5, trend: 'rising' }, { value: 3, trend: 'falling' }, { value: 9, trend: 'steady' }, { value: 2, trend: 'unknown' }, { value: 0, trend: 'falling' }, { value: 4, missing: true, trend: 'rising' }, { value: null }];
  const groups = riverSignalGroups({ features: values.map((properties, i) => ({ properties: { ...properties, stationId: String(i) } })) });
  assert.deepEqual(groups.map(g => g.stations.length), [1, 1, 1, 1, 1, 2]);
  assert.equal(new Set(groups.flatMap(g => g.stations)).size, values.length);
  assert.ok(riverSignalGroups(null).every(g => g.stations.length === 0));
});

test('sample inspection chooses actual nulls and boundaries without interpolation', () => {
  const values = [0, 15, 60].map((minute, i) => ({ observedAt: new Date(Date.UTC(2026, 9, 4, 0, minute)).toISOString(), value: i === 1 ? null : i }));
  const origin = Date.parse(values[0].observedAt);
  assert.equal(nearestRiverSample(values, origin + 15 * 60000), 1);
  assert.equal(nearestRiverSample(values, origin + 30 * 60000), 1);
  assert.equal(nearestRiverSample(values, origin - 60000), 0);
  assert.equal(nearestRiverSample(values, origin + 100 * 60000), 2);
  assert.equal(nearestRiverSample([], origin), -1);
  assert.equal(nearestRiverSample(values, NaN), -1);
});

const moduleUrl = source => `data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64')}`;
const moduleFor = async (file, replacements = {}) => {
  let source = await readFile(file, 'utf8');
  for (const [name, url] of Object.entries(replacements)) source = source.replaceAll(`"${name}"`, JSON.stringify(url));
  return import(moduleUrl(source));
};
const streamflow = await moduleFor('app/streamflow.ts');
const waterContext = await moduleFor('app/water-flow-context.ts', {
  './water-flow-motion': moduleUrl(await readFile('app/water-flow-motion.ts', 'utf8')),
});
const riverVisuals = { riverSignalGroups, nearestRiverSample };
const harnessFor = () => componentHarness('app/hydrology-observatory.tsx', {
  './river-network-signal': { RiverNetworkSignal: 'river-network-signal' },
  './river-pulse-visuals': riverVisuals,
  './water-terrain-profile': { WaterTerrainProfile: 'water-terrain-profile' },
  './water-flow-context': waterContext,
  './streamflow': streamflow,
});
const emptyProps = onClose => ({
  bundle: null, state: 'idle', error: null, frame: null, frameIndex: 0, playing: false,
  speed: 1, range: '24h', selectedStationId: null, reducedMotion: false,
  downstreamState: 'idle', downstreamPathCount: 0, onClose,
  onRefresh() {}, onTogglePlay() {}, onStep() {}, onSeek() {}, onJumpLatest() {},
  onSpeed() {}, onRange() {}, onSelectStation() {}, onShowDirection() {},
});

test('River Pulse always offers a named enabled close button, including loading and unavailable states', async () => {
  const h = await harnessFor();
  let closed = 0;
  for (const state of ['idle', 'loading', 'ready', 'partial', 'empty', 'stale', 'error']) {
    const tree = h.render(h.exports.HydrologyObservatory, { ...emptyProps(() => closed++), state });
    const close = findNode(tree, node => node.type === 'button' && node.props['aria-label'] === 'Close River Pulse');
    assert.ok(close, state);
    assert.equal(close.props.type, 'button');
    assert.ok(!close.props.disabled, state);
    assert.ok(findNode(tree, node => node.type === 'header' && findNode(node, child => child === close)));
    close.props.onClick();
  }
  assert.equal(closed, 7);
});

test('Escape dismisses from any panel control without leaking to the map; playback keys stay local', async () => {
  const h = await harnessFor();
  let closed = 0, toggled = 0;
  const props = { ...emptyProps(() => closed++), state: 'ready', frameTimes: ['2026-10-22T00:00:00Z', '2026-10-22T00:15:00Z'], onTogglePlay: () => toggled++ };
  const tree = h.render(h.exports.HydrologyObservatory, props);
  for (const target of [tree, { type: 'button' }, { type: 'select' }, { type: 'input' }]) {
    let prevented = false, stopped = false;
    tree.props.onKeyDown({ key: 'Escape', target, currentTarget: tree, preventDefault: () => prevented = true, stopPropagation: () => stopped = true });
    assert.equal(prevented, true); assert.equal(stopped, true);
  }
  assert.equal(closed, 4);
  tree.props.onKeyDown({ key: ' ', target: {}, currentTarget: tree, preventDefault: () => assert.fail('child control owns Space') });
  assert.equal(toggled, 0);
  tree.props.onKeyDown({ key: ' ', target: tree, currentTarget: tree, preventDefault() {} });
  assert.equal(toggled, 1);
});

test('the wired dismiss action hides controls, pauses all live playback and returns map focus without changing observations', async () => {
  const source = await readFile('app/page.tsx', 'utf8');
  const ast = ts.createSourceFile('page.tsx', source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  let callback, closeAttribute;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'closeLiveInstrument') callback = node.initializer.arguments[0].getText(ast);
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(ast) === 'HydrologyObservatory') closeAttribute = node.attributes.properties.find(attr => attr.name?.getText(ast) === 'onClose')?.initializer?.expression?.getText(ast);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.equal(closeAttribute, 'closeLiveInstrument');
  assert.ok(callback);
  const mutations = [], frames = [];
  const names = ['setInstrumentOpen', 'setStreamflowPlaying', 'setNoaaRadarPlaying', 'setLightningPlaying'];
  const run = new Function(...names, 'window', 'mapContainerRef', `return (${ts.transpileModule(callback, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText.trim().replace(/;$/, '')})`)(
    ...names.map(name => value => mutations.push([name, value])),
    { requestAnimationFrame: fn => frames.push(fn) },
    { current: { focus: options => mutations.push(['focus', options.preventScroll]) } },
  );
  run();
  assert.deepEqual(mutations, names.map(name => [name, false]));
  assert.equal(frames.length, 1);
  frames[0]();
  assert.deepEqual(mutations.at(-1), ['focus', true]);
});

test('map Escape cancels an active measurement before dismissing live controls or evidence', async () => {
  const source=await readFile('app/page.tsx','utf8');
  const ast=ts.createSourceFile('page.tsx',source,ts.ScriptTarget.ES2022,true,ts.ScriptKind.TSX);
  let handler;
  function visit(node) {
    if(ts.isVariableDeclaration(node) && node.name.getText(ast)==='handleEscape') handler=node.initializer.getText(ast);
    ts.forEachChild(node,visit);
  }
  visit(ast);assert.ok(handler);
  const calls=[];
  const scope={repositoryOpen:false,workspaceDetailsRef:{current:null},sourceStatusOpen:false,qwenOpen:false,mapContextOpen:false,helpOpen:false,mapUtilityOpen:false,
    liveDockVisible:true,glmFlashesEnabled:false,isCompact:false,rightOpen:true,
    measureModeRef:{current:'distance'},measurementGeometryModeRef:{current:'distance'},measureCoordinatesRef:{current:[[0,0]]},
    sourceTransectSessionRef:{current:true},setSourceTransectSession:value=>calls.push(['source session',value]),setSourceTransectNotice:value=>calls.push(['placement notice',value]),
    mapRef:{current:{doubleClickZoom:{enable:()=>calls.push('zoom enabled')},isStyleLoaded:()=>false}},
    setMeasureCoordinateCount:value=>calls.push(['count',value]),setMeasureMode:value=>calls.push(['mode',value]),
    setMeasurementGeometryMode:value=>calls.push(['geometry',value]),setMeasurement:value=>calls.push(['message',value]),
    closeLiveInstrument:()=>calls.push('dock dismissed'),closeRightPanel:()=>calls.push('evidence dismissed'),
  };
  const javascript=ts.transpileModule(handler,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText.trim().replace(/;$/,'');
  const run=new Function('scope',`with(scope){return (${javascript})}`)(scope);
  const event={key:'Escape',defaultPrevented:false,target:{closest:()=>null}};
  run(event);
  assert.equal(scope.measureModeRef.current,null);assert.equal(scope.measurementGeometryModeRef.current,null);
  assert.equal(scope.sourceTransectSessionRef.current,false);assert.deepEqual(calls.filter(row=>Array.isArray(row)&&row[0]==='source session'),[['source session',false]]);assert.deepEqual(calls.filter(row=>Array.isArray(row)&&row[0]==='placement notice'),[['placement notice','']]);
  assert.deepEqual(scope.measureCoordinatesRef.current,[]);assert.ok(calls.includes('zoom enabled'));
  assert.ok(!calls.includes('dock dismissed'));assert.ok(!calls.includes('evidence dismissed'));
  run(event);assert.equal(calls.at(-1),'dock dismissed');assert.ok(!calls.includes('evidence dismissed'));
});


test('map display changes only presentation and keeps source measurements and selection intact', () => {
  const feature = { type: 'Feature', geometry: { type: 'Point', coordinates: [-98, 38] }, properties: { stationId: 'gauge', value: 0, missing: false, observedAt: '2026-10-23T00:00:00Z', trend: 'steady' } };
  const frame = { type: 'FeatureCollection', features: [feature] };
  const bundle = { retrievedAt: '2026-10-23T00:05:00Z', observations: [{}], state: 'ready', source: {}, limitation: 'context', truncated: false };
  const quiet = streamflow.streamflowContextPayload(bundle, frame, '2026-10-23T00:00:00Z', 'gauge');
  const conditions = streamflow.streamflowContextPayload(bundle, frame, '2026-10-23T00:00:00Z', 'gauge', 'conditions');
  assert.equal(quiet.data.features[0].properties.gaugeConditions, false);
  assert.equal(conditions.data.features[0].properties.gaugeConditions, true);
  assert.equal(quiet.data.features[0].properties.selected, true);
  const stripDisplay = payload => { const properties = { ...payload.data.features[0].properties }; delete properties.gaugeConditions; return properties; };
  assert.deepEqual(stripDisplay(quiet), stripDisplay(conditions));
  assert.equal(feature.properties.gaugeConditions, undefined);
  assert.equal(streamflow.streamflowContextPayload(bundle, null, null, 'gauge').featureCount, 0);
});

test('presentation controls announce their state and do not seek or select a station', async () => {
  const h = await harnessFor();
  const changes = [];
  const props = { ...emptyProps(() => {}), mapDisplay: 'rivers', onMapDisplay: mode => changes.push(mode), onSeek: () => assert.fail('no seek'), onSelectStation: () => assert.fail('no station change') };
  const tree = h.render(h.exports.HydrologyObservatory, props);
  const group = findNode(tree, node => node.props?.['aria-label'] === 'River Pulse map display');
  const rivers = findNode(group, node => node.type === 'button' && node.props['aria-pressed'] === true);
  const conditions = findNode(group, node => node.type === 'button' && node.props['aria-pressed'] === false);
  assert.ok(rivers); assert.ok(conditions);
  conditions.props.onClick(); rivers.props.onClick();
  assert.deepEqual(changes, ['conditions', 'rivers']);
  const details = findNode(tree, node => node.type === 'details' && node.props.className === 'river-network-details');
  assert.ok(details); assert.ok(!details.props.open);
});

test('isolated readings stay visible, inspection retains source metadata and a trailing null stays missing', async t => {
  const h = await harnessFor();
  t.after(() => h.dispose());
  const stationId = 'USGS-06864500';
  const makeProps = (values, daily = false) => {
    const observations = values.map((value, i) => ({
      stationId, value, observedAt: new Date(Date.UTC(2026, 8, 1, 0, i * (daily ? 2880 : 15))).toISOString(),
      qualifiers: ['e'], lastModified: '2026-09-10T10:30:00Z', unit: 'ft^3/s', approvalStatus: 'Provisional',
      statisticId: daily ? '00003' : null, parameterCode: '00060',
    }));
    const bundle = { query: { mode: 'historical-series' }, source: 'https://api.waterdata.usgs.gov/ogcapi/v1/collections/' + (daily ? 'daily' : 'continuous'),
      stations: [{ stationId, name: 'Example gauge', drainageArea: 52, huc: '00123456' }], observations };
    const frame = streamflow.buildStreamflowFrame(bundle, observations.at(-1).observedAt, 30);
    return { ...emptyProps(() => {}), state: 'ready', selectedStationId: stationId, bundle, frame };
  };
  const byClass = (tree, name) => findNode(tree, n => n.props?.className === name);
  const render = props => h.render(h.exports.HydrologyObservatory, props);
  const props = makeProps([0, null, 1.23456, null]);
  const tree = render(props);
  assert.ok(byClass(tree, 'river-isolated-sample'));
  assert.ok(byClass(tree, 'river-chart-gap'));
  assert.ok(!byClass(tree, 'hydrology-chart-latest'));
  assert.match(findNode(tree, n => n.type === 'desc').props.children, /2 missing values.*latest not reported/);
  assert.equal(findNode(tree, n => n.type === 'a').props.href, 'https://waterdata.usgs.gov/monitoring-location/' + stationId + '/');
  const inspector = node => findNode(node, n => n.props?.['aria-label'] === 'Inspect exact station sample');
  inspector(tree).props.onChange({ target: { value: '2' } });
  const selected = render(props);
  assert.match(inspector(selected).props['aria-valuetext'], /1.23456 ft³\/s.*Provisional/);
  assert.match(JSON.stringify(byClass(selected, 'river-sample-probe').props.children), /Qualifiers e.*USGS modified/);
  const single = render(makeProps([0]));
  assert.equal(byClass(single, 'river-isolated-sample').props.cx, 320);
  assert.equal(byClass(single, 'hydrology-chart-latest').props.cx, 320);
  const daily = render(makeProps([10, 20], true));
  assert.ok(byClass(daily, 'river-chart-gap'));
  assert.match(inspector(daily).props['aria-valuetext'], /2026-09-03/);
});

const sampleInspector = tree => findNode(tree, n => n.props?.['aria-label'] === 'Inspect exact station sample');
const probePanel = tree => findNode(tree, n => n.props?.className === 'river-sample-probe');
const frameSlider = tree => findNode(tree, n => n.props?.['aria-label'] === 'Select an exact streamflow observation frame');
const probeButton = tree => findNode(probePanel(tree), n => n.type === 'button');

async function gaugePlayback(t, values) {
  const h = await harnessFor();
  t.after(() => h.dispose());
  const stationId = 'USGS-07146500';
  const at = minutes => new Date(Date.UTC(2026, 8, 1, 12, minutes)).toISOString();
  const observations = values.map((value, i) => ({
    stationId, observedAt: at(i * 15), value, unit: 'ft3/s', statisticId: '00000',
    qualifiers: ['e'], lastModified: at(150), approvalStatus: 'Provisional', parameterCode: '00060',
  }));
  // A second gauge supplies frames before and after this station's records.
  const other = 'USGS-06864500';
  const bundle = {
    stations: [stationId, other].map(stationId => ({ stationId, name: 'Synthetic gauge' })),
    source: 'https://api.waterdata.usgs.gov/ogcapi/v1/collections/continuous',
    query: { mode: 'recent-series' },
    observations: [...observations, ...[-15, 90].map(minutes => ({
      ...observations[0], stationId: other, observedAt: at(minutes), value: 3, approvalStatus: 'Approved',
    }))],
  };
  return (minutes, refresh = false) => {
    const input = refresh ? { ...bundle, observations: bundle.observations.map(row => ({ ...row })) } : bundle;
    const frame = streamflow.buildStreamflowFrame(input, at(minutes), 30);
    const frameTimes = streamflow.streamflowExactFrames(input);
    return h.render(h.exports.HydrologyObservatory, {
      ...emptyProps(() => {}), bundle: input, frame, frameTimes, frameIndex: frameTimes.indexOf(at(minutes)),
      selectedStationId: stationId, state: 'ready', onSeek: () => assert.fail('sample inspection moved the map'),
    });
  };
}

test('a frame before the first local reading never selects a future sample by default', async t => {
  const render = await gaugePlayback(t, [0, 45]);
  const early = render(-15);
  assert.equal(sampleInspector(early)?.props['aria-valuetext'], undefined);
  assert.match(JSON.stringify(probePanel(early)), /No sample at this frame/);
  assert.ok(!findNode(early, n => n.props?.className === 'river-probe-dot'));
  probeButton(early).props.onClick();
  assert.match(sampleInspector(render(-15)).props['aria-valuetext'], /0 ft³\/s/);
});

test('an expired reading is absent from the map probe and the provisional reporting count', async t => {
  const render = await gaugePlayback(t, [0, 45]);
  const late = render(90);
  assert.match(frameSlider(late).props['aria-valuetext'], /1 reporting, 1 missing, 0 provisional/);
  assert.ok(!sampleInspector(late));
  assert.match(JSON.stringify(probePanel(late)), /too old/);
  assert.match(JSON.stringify(findNode(late, n => n.props?.className === 'river-reading-meta')), /Last sample/);
});

test('manual inspection stays distinct during playback and can rejoin the map without seeking', async t => {
  const render = await gaugePlayback(t, [0, null, 45]);
  const zero = render(0);
  assert.match(frameSlider(zero).props['aria-valuetext'], /2 reporting, 0 missing, 1 provisional/);
  assert.match(sampleInspector(zero).props['aria-valuetext'], /0 ft³\/s/);
  sampleInspector(zero).props.onChange({ target: { value: '2' } });
  const pinned = render(15);
  assert.match(sampleInspector(pinned).props['aria-valuetext'], /Pinned.*45 ft³\/s/);
  assert.equal(probeButton(pinned).props.children, 'Follow map');
  probeButton(pinned).props.onClick();
  const missing = render(15);
  assert.match(sampleInspector(missing).props['aria-valuetext'], /not reported/);
  assert.match(frameSlider(missing).props['aria-valuetext'], /1 reporting, 1 missing, 0 provisional/);
  assert.match(sampleInspector(render(30)).props['aria-valuetext'], /45 ft³\/s/);
});

test('an all-null series keeps source dates, qualifiers and revision times available without a plot', async t => {
  const render = await gaugePlayback(t, [null, null]);
  const tree = render(0);
  assert.ok(!findNode(tree, n => n.props?.className === 'hydrology-chart'));
  assert.ok(sampleInspector(tree));
  assert.match(JSON.stringify(probePanel(tree)), /Qualifiers e.*USGS modified/);
  sampleInspector(tree).props.onChange({ target: { value: '1' } });
  assert.equal(sampleInspector(render(0)).props.value, 1);
});

test('replacement rows at identical times clear the previous pin, including across a gap', async t => {
  const render = await gaugePlayback(t, [0, 45]);
  sampleInspector(render(0)).props.onChange({ target: { value: '1' } });
  assert.match(sampleInspector(render(-15)).props['aria-valuetext'], /Pinned.*45 ft³/);
  assert.ok(!sampleInspector(render(-15, true)));
});
