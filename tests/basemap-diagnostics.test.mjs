import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const compile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function harness(search='?basemapTrace=1') {
  const health={};vm.runInNewContext(compile(readFileSync('app/basemap-health.ts','utf8')),{exports:health});
  const exports={},bindings=new Map(),dom=new Map(),navigation=new Map();
  const spec={type:'raster-dem',tiles:['https://example.invalid/private?token=secret']};
  const source={serialize:()=>spec};
  const state={generation:1,basemap:'midnight'};
  const view={west:-102.1,east:-94.6,south:36.9,north:40.1,zoom:6};
  const window={location:{search},innerWidth:1440,innerHeight:900,addEventListener:(n,f)=>navigation.set(n,f),removeEventListener:n=>navigation.delete(n)};
  const document={hidden:false,addEventListener:(n,f)=>dom.set(n,f),removeEventListener:n=>dom.delete(n)};
  const map={on:(n,f)=>bindings.set(n,f),off:n=>bindings.delete(n),getSource:()=>source,getStyle:()=>({sources:{'basemap-relief-dem':spec,'private-token-secret':spec}}),
    getBounds:()=>({getWest:()=>view.west,getEast:()=>view.east,getSouth:()=>view.south,getNorth:()=>view.north}),getZoom:()=>view.zoom};
  vm.runInNewContext(compile(readFileSync('app/basemap-diagnostics.ts','utf8')),{exports,require:()=>health,window,document,URLSearchParams,performance:{now:()=>100}});
  return {window,document,map,bindings,dom,navigation,view,state,source,start:()=>exports.installBasemapDiagnostics(map,()=>({...state})),spec};
}
test('diagnostic opt-in is local, bounded, redacted, retains first failure and cleans every listener',()=>{
  const h=harness(),stop=h.start();
  const e={sourceId:'basemap-relief-dem',source:h.spec,tile:{state:'errored',tileID:{canonical:{z:6,x:14,y:24}}},error:{status:503,message:'private token secret'}};
  h.bindings.get('error')(e);
  for(let i=0;i<520;i++)h.bindings.get('sourcedata')({...e,tile:{...e.tile,state:'loaded'}});
  h.bindings.get('error')({...e,sourceId:'private-token-secret'});
  h.navigation.get('popstate')();h.dom.get('visibilitychange')();
  const trace=h.window.__kfmBasemapTrace.snapshot();
  assert.equal(trace.events.length,512);assert.ok(trace.droppedEvents>0);assert.equal(trace.firstFailure.status,503);
  assert.equal(trace.firstFailure.source,'basemap-relief-dem');assert.equal(trace.firstFailure.tile,1);
  assert.doesNotMatch(JSON.stringify(trace),/private|secret|example.invalid|canonical|"x"|"y"/);
  trace.firstFailure.viewport[0]=0;assert.equal(h.window.__kfmBasemapTrace.snapshot().firstFailure.viewport[0],1440);
  stop();assert.equal(h.bindings.size,0);assert.equal(h.dom.size,0);assert.equal(h.navigation.size,0);assert.equal(h.window.__kfmBasemapTrace,undefined);
});
test('no diagnostics listeners or exposed trace exist without explicit opt-in',()=>{
  const h=harness('');h.start()();assert.equal(h.bindings.size,0);assert.equal(h.dom.size,0);assert.equal(h.navigation.size,0);assert.equal(h.window.__kfmBasemapTrace,undefined);
});
test('diagnostic collection failures are counted without breaking the map event handler',()=>{
  const h=harness();h.start();h.map.getStyle=()=>{throw new Error('lost style');};
  assert.doesNotThrow(()=>h.bindings.get('error')({}));assert.equal(h.window.__kfmBasemapTrace.snapshot().collectorErrors,1);
});

const tileFailure=h=>({sourceId:'basemap-relief-dem',source:h.spec,tile:{state:'errored',tileID:{canonical:{z:6,x:14,y:24}}},error:{status:503}});

test('a retained failure can leave and return to the view without rewriting its first observation',()=>{
  const h=harness();h.start();h.bindings.get('error')(tileFailure(h));
  const initial=h.window.__kfmBasemapTrace.snapshot();
  assert.equal(initial.firstFailure.viewRelation,'intersects');
  assert.equal(initial.firstFailureView.scope,'current');
  assert.equal(initial.firstFailureView.relation,'intersects');
  Object.assign(h.view,{west:5,east:15,south:45,north:55});
  const moved=h.window.__kfmBasemapTrace.snapshot();
  assert.equal(moved.firstFailureView.relation,'outside');
  assert.deepEqual(moved.firstFailure,initial.firstFailure,'the original failure stays immutable');
  Object.assign(h.view,{west:-102.1,east:-94.6,south:36.9,north:40.1});
  assert.equal(h.window.__kfmBasemapTrace.snapshot().firstFailureView.relation,'intersects');
  assert.doesNotMatch(JSON.stringify(moved),/private|secret|example.invalid|canonical|"(?:x|y|west|east|south|north|zoom)"/);
});

test('a replaced style or same-named source cannot make the first failure current again',()=>{
  for(const replace of [h=>h.state.generation++,h=>h.map.getSource=()=>({serialize:()=>h.spec}),h=>h.source.serialize=()=>({...h.spec,tiles:['https://example.invalid/replacement']})]){
    const h=harness();h.start();h.bindings.get('error')(tileFailure(h));replace(h);
    const trace=h.window.__kfmBasemapTrace.snapshot();
    assert.equal(trace.firstFailureView.scope,'different');
    assert.equal(trace.firstFailureView.relation,'unknown');
    assert.equal(trace.firstFailure.status,503);
  }
});

test('missing tile, source provenance or usable bounds stays unknown without losing the failure',()=>{
  for(const change of [e=>delete e.tile,e=>delete e.source,e=>e.sourceId='private-token-secret',e=>e.tile.tileID.wrap=NaN,e=>e.tile.tileID.overscaledZ=Infinity]){
    const h=harness();h.start();const e=tileFailure(h);change(e);h.bindings.get('error')(e);
    const trace=h.window.__kfmBasemapTrace.snapshot();
    assert.equal(trace.firstFailure.viewRelation,'unknown');
    assert.equal(trace.firstFailureView.relation,'unknown');
    assert.equal(trace.firstFailure.status,503);
  }
  for(const badBounds of [()=>{throw new Error('bounds unavailable');},()=>({getWest:()=>NaN,getEast:()=>1,getSouth:()=>2,getNorth:()=>3}),()=>({getWest:()=>10,getEast:()=>-10,getSouth:()=>2,getNorth:()=>3})]){
    const h=harness();h.start();h.bindings.get('error')(tileFailure(h));h.map.getBounds=badBounds;
    const trace=h.window.__kfmBasemapTrace.snapshot();
    assert.equal(trace.firstFailureView.relation,'unknown');
    assert.equal(trace.firstFailure.status,503);
  }
});

test('first-failure view sampling is opt-in and absent before any failure',()=>{
  const h=harness();h.start();assert.equal(h.window.__kfmBasemapTrace.snapshot().firstFailureView,null);
  const disabled=harness('');disabled.map.getBounds=()=>{throw new Error('must not inspect a disabled trace');};
  disabled.start()();assert.equal(disabled.window.__kfmBasemapTrace,undefined);
});
