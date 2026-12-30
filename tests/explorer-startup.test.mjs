import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import vm from 'node:vm';
import { componentHarness } from './component-harness.mjs';

const topics = await componentHarness('app/layer-workspaces.ts', {});
const startup = await componentHarness('app/explorer-startup.ts', { './layer-workspaces': topics.exports });
const destination = search => startup.exports.hasExplorerDestination(new URLSearchParams(search));

test('all catalogue subjects and existing tool links are intentional destinations', () => {
  for (const topic of topics.exports.TOPIC_STRUCTURE) {
    assert.equal(destination(`topic=${topic.id}`), true, topic.id);
    for (const resource of topic.resources) {
      if (resource.href.startsWith('/?')) assert.equal(destination(resource.href.slice(2)), true, resource.href);
    }
  }
});

test('source-status compatibility, explicit views and shared URLs bypass welcome', () => {
  for (const search of ['panel=layers', 'layers=sources', 'maptab=localAtlas', 'topic=all', 'layerView=imagery', 'layerView=selected', 'mapui=open', 'tm=comparison', 'kfm-chat=1', 'c=-98.2,38.6&z=7&t=2026', 'f=shared-record']) {
    assert.equal(destination(search), true, search);
  }
});

test('plain startup and unrelated or invalid query values name nothing to look at', () => {
  for (const search of ['', 'utm_source=topics', 'topic=', 'topic=unknown', 'topic=__proto__', 'mapui=closed', 'panel=unknown', 'panel=', 'maptab=measure', 'layerView=unknown', 'c=,', 'c=no,38', 'c=1,2,3']) {
    assert.equal(destination(search), false, search);
  }
  assert.equal(startup.exports.hasExplorerDestination(new URLSearchParams('c=-98,38&mapui=closed'), new URLSearchParams()), false, 'automatically saved default camera is not an explicit destination');
});

test('the address opens the map itself; only a link that asks for the welcome, or history that had it open, shows it', async () => {
  const page = await readFile('app/page.tsx', 'utf8');
  const source = page.slice(page.indexOf('      const hasDestination = hasExplorerDestination('), page.indexOf('      setStarterPanelOpen(', page.indexOf('  const restoreExplorerFromUrl')));
  assert.ok(source.includes('setGuideOpen'), 'execute the production decision, not a copied model');
  const decide = (search, restored, current = null, focused = false, savedWelcome = null) => {
    let open = current, focusReturns = 0;
    vm.runInNewContext(ts.transpile(source), {
      savedWelcome, params: new URLSearchParams(search), hasExplorerDestination: startup.exports.hasExplorerDestination, asksForWelcome: startup.exports.asksForWelcome,
      URLSearchParams, window: { location: { search } },
      explorerRestoredRef: { current: restored }, setGuideOpen: value => { open = typeof value === 'function' ? value(open) : value; }, setWelcomeSourcesOpen: () => {},
      document: { activeElement: { closest: () => focused }, querySelector: () => ({ focus: () => { focusReturns++; } }) },
    });
    return { open, focusReturns };
  };
  assert.equal(decide('', false).open, false, 'the plain address is the map');
  assert.equal(decide('welcome=1', false).open, true, 'a link can ask for the welcome');
  for (const search of ['welcome=0', 'welcome=', 'welcome=yes']) assert.equal(decide(search, false).open, false, search);
  assert.equal(decide('welcome=1&topic=water', false).open, false, 'the welcome never covers something the address names');
  assert.equal(decide('topic=government', true, false, false, true).open, true, 'Back returns to a welcome the visitor had open');
  assert.equal(decide('topic=government', true, true, false, false).open, false, 'a saved destination remains the map');
  assert.deepEqual(decide('topic=water', false), { open: false, focusReturns: 0 });
  assert.deepEqual(decide('mapui=open', true, true, true), { open: false, focusReturns: 1 });
  assert.equal(decide('welcome=1', false, false).open, false, 'late initial restoration cannot reopen a dismissed welcome');
  assert.equal(decide('', false, true).open, true, 'late initial restoration cannot override a deliberate opening');
  assert.equal(decide('', true, false).open, false, 'history never opens the welcome by itself');
  assert.equal(decide('', true, true).open, true, 'plain history does not close a welcome opened by hand');
});

test('the welcome mounts only when open and forwards deliberate actions', async () => {
  const calls = [];
  const h = await componentHarness('app/explorer-guide.tsx', { './living-welcome/welcome.jsx': { default: 'living-welcome' } });
  const props = { open: true, onClose: () => calls.push(['close']),
    onSearch: value => calls.push(['search', value]), onTopic: value => calls.push(['topic', value]), onAction() {} };
  try {
    const view = h.render(h.exports.ExplorerGuide, props);
    assert.equal(view.type, 'living-welcome');
    assert.deepEqual(calls, []);
    view.props.onSearch('Ellsworth'); view.props.onTopic('water'); view.props.onClose();
    assert.deepEqual(calls, [['search', 'Ellsworth'], ['topic', 'water'], ['close']]);
    assert.equal(h.render(h.exports.ExplorerGuide, { ...props, open: false }), null);
  } finally { h.dispose(); }
});


test('restoring a map clears source status and does not serialize that panel into the previous entry', async () => {
 const page = await readFile('app/page.tsx', 'utf8');
 const start=page.indexOf('      const restoredMapUtilityView = params.get("maptab");',page.indexOf('  const restoreExplorerFromUrl'));
 const source=page.slice(start,page.indexOf('      const nextMapUtilityView:',start));
 const run=(query,topic='government',topics=['government'],comparisonOpen=false)=>{
  const state={status:true,left:true,mode:'layers'};
  vm.runInNewContext(ts.transpile(source),{params:new URLSearchParams(query),restoredTopic:topic,restoredTopics:topics,
   restoredDroughtComparison:{open:comparisonOpen},
   setSourceStatusOpen:v=>state.status=v,setLeftOpen:v=>state.left=v,setLeftPanelMode:v=>state.mode=v});
  return state;
 };
 assert.deepEqual(run('topics=government&layerView=selected'),{status:false,left:false,mode:'layers'});
 assert.deepEqual(run('topics=government&layers=sources'),{status:true,left:true,mode:'layers'});
 assert.deepEqual(run('topic=government','government',[]),{status:false,left:true,mode:'layers'},'direct topic links still open the catalog');
 assert.deepEqual(run('maptab=localAtlas'),{status:true,left:true,mode:'layers'},'legacy source-status navigation remains supported');
 assert.deepEqual(run('topic=agriculture','agriculture',[],true),{status:false,left:false,mode:'layers'},'the shared comparison takes precedence over the default Layers opening');
 assert.deepEqual(run('topic=agriculture&layers=sources','agriculture',[],true),{status:true,left:true,mode:'layers'},'explicit source status still opens');
 assert.deepEqual(run('topic=agriculture&panel=layers','agriculture',[],true),{status:false,left:true,mode:'layers'},'explicit Layers still opens');
});


test('library return opens editable Layers without source status or a saved welcome preference', async () => {
 const page = await readFile('app/page.tsx', 'utf8');
 const start = page.indexOf('      const restoredMapUtilityView = params.get("maptab");', page.indexOf('  const restoreExplorerFromUrl'));
 assert.ok(start >= 0, 'execute the actual URL restoration');
 const end = page.indexOf('      const nextMapUtilityView:', start);
 assert.ok(end > start);
 const source = page.slice(start, end);
 for (const [query, expected] of [['panel=layers', true], ['panel=unknown', false], ['', false]]) {
  const state = {status: true, left: false, mode: 'search'};
  vm.runInNewContext(ts.transpile(source), {
   params: new URLSearchParams(query), restoredTopic: 'all', restoredTopics: [], restoredDroughtComparison: {open:false},
   setSourceStatusOpen: value => state.status = value,
   setLeftOpen: value => state.left = value,
   setLeftPanelMode: value => state.mode = value,
  });
  assert.equal(state.left, expected, query);
  assert.equal(state.status, false, 'Layers is not the source-status dialog');
  assert.equal(state.mode, expected ? 'layers' : 'search', query);
  assert.equal(destination(query), expected, 'destination and restoration agree');
 }
 const library = await readFile('app/data-library/library.tsx', 'utf8');
 assert.match(library, /href="\/\?panel=layers"/, 'exercise the destination used by the library');
});

test('shared native-detail camera zooms round-trip through the actual URL restore block',async()=>{
 const page=await readFile('app/page.tsx','utf8'),camera=await componentHarness('app/terrain-camera.ts',{});
 const start=page.indexOf('      const restoredView: ViewState = {'),end=page.indexOf('      const restoredCameraRedaction',start),source=ts.transpile(page.slice(start,end)+'\nresult=restoredView;');assert.ok(start>0&&end>start);
 for(const globe of [false,true])for(const zoom of [17.5,18,20,30,-2]){
  const scope={params:new URLSearchParams({z:String(zoom)}),center:[-96.585,39.09],restoringGlobe:globe,KANSAS_VIEW:{zoom:7,bearing:0,pitch:0},TERRAIN_DETAIL_MAX_ZOOM:camera.exports.TERRAIN_DETAIL_MAX_ZOOM,clamp:(n,min,max)=>Math.min(max,Math.max(min,n)),parseNumber:(value,fallback)=>value===null?fallback:Number(value),result:null};
  vm.runInNewContext(source,scope);assert.equal(scope.result.zoom,Math.min(camera.exports.TERRAIN_DETAIL_MAX_ZOOM,Math.max(globe?0:4,zoom)),'restoration and the runtime must share their ceiling');
 }
 camera.dispose();
});
