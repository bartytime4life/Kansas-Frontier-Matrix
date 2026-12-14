import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {DATASETS} from '../scripts/local-data/datasets.mjs';
import {TIGER_LAYERS} from '../scripts/local-data/tiger.mjs';

async function compile(path,modules={}) {
 const exports={};new Function('exports','require',ts.transpileModule(await readFile(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports,id=>{if(id in modules)return modules[id];throw Error(id);});return exports;
}
const recovered=await compile('app/recovered-collections.ts',{'../scripts/local-data/recovered-catalog.json':{default:JSON.parse(await readFile('scripts/local-data/recovered-catalog.json','utf8'))},'./recovered-topics.mjs':await import('../app/recovered-topics.mjs')});
const catalog=await compile('app/archive-layer-catalog.ts',{'./recovered-collections':recovered});
const data=await compile('app/archive-layer-data.ts',{'./bounded-json':await compile('app/bounded-json.ts')});
const get=id=>catalog.archiveLayer('archive-'+id);
const polygon={type:'Polygon',coordinates:[[[-99,38],[-98,38],[-98,39],[-99,38]]]};
const answer=(dataset,rows,extra={})=>({format:'kfm-local-data-v1',dataset,total:rows.length,count:rows.length,rows,source:{provider:'Fixture',coverage:'Synthetic test only',notes:'Not observations'},generatedAt:'2026-11-03T12:00:00Z',...extra});

test('archive errors distinguish slow and busy queries without echoing an upstream message',async()=>{
 const signal=new AbortController().signal;
 await assert.rejects(data.fetchArchive('archive-search',{},signal,async()=>Response.json({reasonCode:'QUERY_TIMEOUT',hint:'untrusted detail'},{status:503})),/Narrow the date range/);
 await assert.rejects(data.fetchArchive('archive-search',{},signal,async()=>Response.json({reasonCode:'QUERY_BUSY'},{status:503})),/data service is busy/);
 await assert.rejects(data.fetchArchive('archive-search',{},signal,async()=>new Response('<html>upstream failure</html>',{status:503})),/Archive service unavailable/);
});

test('every existing public dataset and TIGER layer has an explicit map use or accuracy hold',()=>{
 assert.deepEqual(Object.keys(catalog.ARCHIVE_DATASET_USES).sort(),[...DATASETS.keys()].sort());
 assert.deepEqual(catalog.ARCHIVE_LAYERS.filter(l=>l.kind==='tiger').map(l=>l.reference),TIGER_LAYERS);
 assert.equal(new Set(catalog.ARCHIVE_LAYERS.map(l=>l.id)).size,catalog.ARCHIVE_LAYERS.length);
 assert.match(catalog.ARCHIVE_DATASET_USES['nwm-streamflow'],/hold.*v3.1.*v3.0/);
 assert.equal(catalog.ARCHIVE_LAYERS.some(l=>l.dataset==='nwm-streamflow'),false);
 assert.deepEqual(catalog.normalizeArchiveSelection(['bad','archive-wind','archive-wind']),['archive-wind']);
});
test('annual county wheat estimates have a tabular use without inventing a map layer or readiness',()=>{
 const dataset=DATASETS.get('nass-wheat');
 assert.deepEqual(dataset.parse({county:'20009',year:'2023'}),{county:'20009',year:2023});
 const use=catalog.ARCHIVE_DATASET_USES['nass-wheat'];
 assert.match(use,/tabular.*county.*harvest-year.*annual SURVEY winter-wheat/);
 assert.match(use,/no map geometry/);
 assert.match(use,/reader.*index.*captures require verification/);
 assert.equal(catalog.ARCHIVE_LAYERS.some(layer=>layer.dataset==='nass-wheat'),false);
});
test('all layer queries conform to the gateway allowlist and its bounded geographic contract',()=>{
 for(const layer of catalog.ARCHIVE_LAYERS){const q=data.archiveQuery(layer,data.archiveArea([-98.5,38.5]),'2026-09','ppt');assert.doesNotThrow(()=>DATASETS.get(layer.dataset).parse(q),layer.id);}
 assert.throws(()=>data.archiveArea([0,0]));assert.throws(()=>data.archiveQuery(get('prism'),'','2026-13','ppt'));
});
test('invalid positions and malformed geometries are withheld, including nulls and unclosed rings',()=>{
 for(const geometry of [null,{type:'Point',coordinates:[null,38]},{type:'Point',coordinates:['-98',38]},{type:'Point',coordinates:[190,38]},{type:'Point',coordinates:[-98,NaN]},{type:'LineString',coordinates:[[-98,38]]},{type:'Polygon',coordinates:[[[-99,38],[-98,38],[-98,39],[-97,38]]]}]) assert.equal(data.validArchiveGeometry(geometry),null);
 assert.deepEqual(data.validArchiveGeometry({type:'Point',coordinates:[-98,38,5]}),{type:'Point',coordinates:[-98,38]});
 assert.deepEqual(data.validArchiveGeometry(polygon),polygon);
});
test('storm begin points are not converted into invented tracks or county centres',()=>{
 const rows=[{eventId:1,type:'Tornado',location:{begin:{lat:38,lon:-98},end:{lat:39,lon:-97}}},{eventId:2,type:'Hail',area:{name:'Example'},location:{begin:{lat:null,lon:null}}},{eventId:1,type:'Tornado',location:{begin:{lat:38,lon:-98}}}];
 const result=data.archiveFeatures(get('storms'),rows);
 assert.equal(result.collection.features.length,1);assert.equal(result.collection.features[0].geometry.type,'Point');assert.equal(result.unlocated,1);assert.equal(result.duplicate,1);
 assert.equal(rows.length,3,'unlocated source records remain available');
});
test('alerts without provider polygons stay unlocated and station nulls never become zero coordinates',()=>{
 assert.equal(data.archiveFeatures(get('alerts'),[{id:'a',geometry:null,properties:{areaDesc:'Kansas'}}]).unlocated,1);
 assert.equal(data.archiveFeatures(get('ghcn'),[{id:'x',lat:null,lon:null}]).collection.features.length,0);
 assert.equal(data.archiveFeatures(get('ghcn'),[{id:'placeholder',lat:0,lon:0}]).unlocated,1);
 assert.equal(data.archiveFeatures(get('water'),[{site:'USGS-07144100',geometry:{type:'Point',coordinates:[0,0]}}]).unlocated,1);
});
test('PRISM uses exact county identities and distinguishes zero, missing cells and absent geometry',()=>{
 const rows=[{county:{geoid:'20001'},mean:0,validCells:5,unit:'mm',period:'2026-09'},{county:{geoid:'20003'},mean:null,validCells:0,unit:'mm',period:'2026-09'},{county:{geoid:'20005'},mean:9,validCells:5}];
 const result=data.archiveFeatures(get('prism'),rows,new Map([['20001',polygon],['20003',polygon]]));
 assert.deepEqual(result.collection.features.map(f=>f.properties.value),[0,null]);assert.equal(result.missingValues,1);assert.equal(result.unlocated,1);
 assert.equal(result.collection.features[0].properties.period,'2026-09');
 assert.deepEqual(result.eligibility,['usable','usable','unlocated']);
});
test('drilldowns use exact station identifiers and keep local-standard-time ASOS separate',()=>{
 for(const [layer,row] of [[get('ghcn'),{id:'USW00003928'}],[get('wind'),{id:'ICT'}],[get('water'),{site:'USGS-07144100'}]])
  for(const detail of data.archiveDetails(layer,row,'2020-01-01','2020-01-31'))assert.doesNotThrow(()=>DATASETS.get(detail.dataset).parse(detail.query));
 assert.equal(data.archiveDetails(get('wind'),{id:'ICT'},'2020-01-01','2020-01-31').at(-1).query.station,'KICT');
 assert.equal(data.archiveDetails(get('wind'),{id:'13K'},'2020-01-01','2020-01-31').some(d=>d.dataset==='asos-5min'),false);
 assert.equal(data.archiveDetails(get('reaches'),{featureId:1},'2020-01-01','2020-01-31').length,0,'unverified NWM cross-version join is withheld');
});
test('bounded reads retain stale metadata and reject unexpected datasets and malformed counts',async()=>{
 const controller=new AbortController();
 const rows=[{id:'x',lat:38,lon:-98}];
 const response=await data.fetchArchive('ghcn-stations',{},controller.signal,async()=>Response.json(answer('ghcn-stations',rows,{cache:{state:'stale',at:'2026-11-01T00:00:00Z'}})));
 assert.equal(response.cache.state,'stale');
 for(const value of [answer('wrong',rows),answer('ghcn-stations',rows,{count:5}),answer('ghcn-stations',rows,{total:0})])await assert.rejects(data.fetchArchive('ghcn-stations',{},controller.signal,async()=>Response.json(value)));
 await assert.rejects(data.fetchArchive('ghcn-stations',{},controller.signal,async()=>new Response('<html>Unavailable</html>',{status:503})),/Archive service unavailable/);
});
test('spatial replies retain a boolean count-cap flag and reject missing or malformed qualifications',async()=>{
 const rows=[{id:'[1,1]',values:{name:'Fixture'}}],query={collection:'observations-faa-obstacles',bbox:'-99,38,-98,39',limit:'50'};
 for(const totalCapped of [true,false]){
  const result=await data.fetchArchive('near-observations',query,new AbortController().signal,async()=>Response.json(answer('near-observations',rows,{total:10000,totalCapped,collection:query.collection})));
  assert.equal(result.totalCapped,totalCapped);
 }
 for(const totalCapped of [undefined,null,'false',0])await assert.rejects(data.fetchArchive('near-observations',query,new AbortController().signal,async()=>Response.json(answer('near-observations',rows,{total:10000,totalCapped,collection:query.collection}))),/Incomplete archive response/);
 await assert.rejects(data.fetchArchive('near-observations',query,new AbortController().signal,async()=>Response.json(answer('near-observations',rows,{totalCapped:false,collection:'different-collection'}))),/Unexpected archive collection/);
});
test('oversized geometry responses reduce page size without dropping the original filter or offset',async()=>{
 const requests=[];
 const result=await data.fetchArchive('tiger-features',{layer:'county',geometry:'1',limit:'20',offset:'40'},new AbortController().signal,async url=>{
  const q=new URL(url,'http://localhost').searchParams;requests.push(Object.fromEntries(q));
  return Number(q.get('limit'))>5?Response.json({reasonCode:'REPLY_TOO_LARGE'},{status:413}):Response.json(answer('tiger-features',[{id:'20001',geometry:polygon}]));
 });
 assert.deepEqual(requests.map(q=>q.limit),['20','10','5']);assert.ok(requests.every(q=>q.offset==='40'&&q.layer==='county'));assert.equal(result.count,1);
});
test('county joins page by actual returned counts and reject non-Kansas IDs',async()=>{
 const offsets=[];const shapes=await data.countyShapes(new AbortController().signal,async url=>{
  const offset=Number(new URL(url,'http://localhost').searchParams.get('offset'));offsets.push(offset);
  const rows=offset===0?[{id:'20001',geometry:polygon},{id:'31001',geometry:polygon}]:[{id:'20003',geometry:polygon}];
  return Response.json(answer('tiger-features',rows,{total:3}));
 });
 assert.deepEqual(offsets,[0,2]);assert.deepEqual([...shapes.keys()],['20001','20003']);
});
test('aborted reads never dispatch another request',async()=>{
 const controller=new AbortController();controller.abort();let calls=0;
 await assert.rejects(data.fetchArchive('wind-stations',{},controller.signal,async()=>{calls++;return Response.json({});}));assert.equal(calls,0);
});

const views=await compile('app/archive-layer-view.ts',{'./archive-layer-catalog':catalog});
test('shared archive queries preserve applied dates and redact a location-derived search area',()=>{
 const value={month:'2026-09',variable:'ppt',from:'2020-01-01',to:'2020-01-31',area:'-99,38,-98,39'};
 const saved={'archive-ghcn':value,'archive-prism':{...value,area:''},bad:value};
 const selected=['archive-ghcn','archive-prism','bad'];
 const normal=views.parseArchiveViews(views.serializeArchiveViews(selected,saved,false));
 assert.deepEqual(normal,{'archive-ghcn':value,'archive-prism':{...value,area:''}});
 const redacted=views.parseArchiveViews(views.serializeArchiveViews(selected,saved,true));
 assert.equal(redacted['archive-ghcn'].area,'');assert.equal(redacted['archive-ghcn'].from,'2020-01-01');
 for(const bad of ['{','[]',JSON.stringify({'archive-ghcn':['2026-13','ppt','2020-01-01','2020-01-02','']}),JSON.stringify({'archive-ghcn':['2026-09','ppt','2020-02-30','2020-03-02','']}),JSON.stringify({'archive-ghcn':['2026-09','ppt','2020-01-01','2020-01-02','0,0,100,100']})])assert.deepEqual(views.parseArchiveViews(bad),{});
});

import {componentHarness,findNode,settle} from './component-harness.mjs';
const pause=()=>new Promise(resolve=>setTimeout(resolve,5));
const nodeText=node=>Array.isArray(node)?node.map(nodeText).join(''):node&&typeof node==='object'?nodeText(node.props?.children):String(node??'');
async function rowHarness(fetchArchive,globals={}){
 const sources=new Map(),layers=new Map(),events=new Map(),saves=[];
 const map={getStyle:()=>({layers:[...layers.values()]}),queryRenderedFeatures:()=>[],getCenter:()=>({lng:-98.5,lat:38.5}),getSource:id=>sources.get(id),getLayer:id=>layers.get(id),addSource:(id,v)=>sources.set(id,v),addLayer:v=>layers.set(v.id,v),removeLayer:id=>layers.delete(id),removeSource:id=>sources.delete(id),on:(e,id,fn)=>events.set(e+id,fn),off:(e,id)=>events.delete(e+id),once:(e,fn)=>fn(),triggerRepaint:()=>{}};
 const harness=await componentHarness('app/archive-layer-control.tsx',{'./archive-layer-catalog':catalog,'./archive-layer-data':{...data,fetchArchive},'./archive-layer-view':views,'./archive-layer-control.module.css':{default:{}}},globals,'\nexports.TestRow=ArchiveLayerRow;');
 const props={layer:get('ghcn'),mapRef:{current:map},styleReady:false,selected:['archive-ghcn'],shown:new Set(['archive-ghcn']),onChange:()=>{},onInspect:()=>{},pickingEnabled:()=>true,views:{},onView:(id,view)=>saves.push([id,view])};
 const render=()=>{const node=harness.render(harness.exports.TestRow,props);harness.commit();return node;};
 return {harness,props,render,sources,layers,events,saves,map};
}
test('a restored archive selection waits for the map and removes all geometry on deselection',async()=>{
 const calls=[];const h=await rowHarness(async(_id,q)=>{calls.push(q);return answer('ghcn-stations',[{id:'USW00003928',lat:38,lon:-98,name:'Fixture'}]);});
 h.render();await pause();assert.equal(calls.length,0);
 h.props.styleReady=true;h.render();await pause();await settle();h.render();h.render();
 assert.equal(calls.length,1);assert.equal(h.sources.size,1);assert.equal(h.layers.size,3);
 h.props.styleReady=false;h.render();assert.equal(h.sources.size,0);
 h.props.styleReady=true;h.render();await pause();h.render();assert.equal(calls.length,1,'style changes redraw without querying again');assert.equal(h.layers.size,3);
 h.props.selected=[];h.render();assert.equal(h.sources.size,0);assert.equal(h.layers.size,0);await pause();h.render();h.harness.dispose();assert.equal(h.events.size,0);
});
test('late archive replies cannot recreate layers after deselection',async()=>{
 let resolve,signal;const h=await rowHarness((_id,_q,s)=>{signal=s;return new Promise(r=>resolve=r);});
 h.props.styleReady=true;h.render();await pause();assert.ok(signal);
 h.props.selected=[];h.render();await pause();assert.equal(signal.aborted,true);
 resolve(answer('ghcn-stations',[{id:'USW00003928',lat:38,lon:-98}]));await settle();const tree=h.render();
 assert.equal(h.sources.size,0);assert.equal(h.saves.length,0);assert.ok(findNode(tree,n=>n.type==='small'&&n.props.children==='Not selected'));h.harness.dispose();
});
test('recovered map layers ask for the map area, page by offset and keep displayed records when the next read fails',async()=>{
 const collection='observations-faa-obstacles',id='archive-records-'+collection,calls=[];
 const row=n=>({id:JSON.stringify([1,n]),values:{geometry_geojson:JSON.stringify({type:'Point',coordinates:[-98,38]})}});
 const h=await rowHarness(async(_id,q)=>{calls.push(q);if(calls.length===3)throw Error('Temporary outage');const rows=[row(calls.length)];return answer('near-observations',rows,{total:3,collection});});
 h.props.layer=catalog.archiveLayer(id);h.props.selected=[id];h.props.shown=new Set([id]);h.props.styleReady=true;
 h.render();await pause();await settle();h.render();let tree=h.render();
 assert.equal(catalog.archiveLayer(id).dataset,'near-observations');
 assert.equal(calls[0].collection,collection);assert.match(calls[0].bbox,/^-?\d+\.\d{5},-?\d+\.\d{5},-?\d+\.\d{5},-?\d+\.\d{5}$/);assert.equal(calls[0].limit,'50');assert.equal(calls[0].after,undefined);
 await findNode(tree,n=>n.type==='button'&&n.props.children==='Load next page').props.onClick();await settle();h.render();tree=h.render();
 assert.equal(calls[1].offset,'1');assert.equal(calls[1].bbox,calls[0].bbox);assert.equal(calls[1].after,undefined);
 assert.equal(h.sources.get('kfm-'+id).data.features.length,2);
 await findNode(tree,n=>n.type==='button'&&n.props.children==='Load next page').props.onClick();await settle();h.render();h.render();
 assert.equal(calls[2].offset,'2');assert.equal(h.sources.get('kfm-'+id).data.features.length,2);h.harness.dispose();
});

test('failed archive refresh retains the active feature and the applied query',async()=>{
 let calls=0;
 const h=await rowHarness(async()=>{
  if(++calls>1)throw Error('Archive service unavailable.');
  return answer('ghcn-stations',[{id:'USW00003928',name:'Synthetic station',lat:38,lon:-98}]);
 });
 h.props.styleReady=true;h.render();await pause();await settle();
 let tree=h.render();
 findNode(tree,n=>n.type==='select').props.onChange({target:{value:'USW00003928'}});
 tree=h.render();
 findNode(tree,n=>n.type==='button'&&n.props.children==='Load around map centre').props.onClick();
 await settle();tree=h.render();
 assert.equal(h.sources.get('kfm-archive-ghcn').data.features.length,1);
 assert.match(nodeText(tree),/Previously loaded records are still displayed/);
 assert.equal(findNode(tree,n=>n.type==='h4').props.children,'Synthetic station');
 assert.equal(h.saves.length,1);
 h.harness.dispose();
});

test('later archive pages keep earlier cache provenance and stop after an empty page',async()=>{
 let calls=0;
 const h=await rowHarness(async()=>{
  calls++;
  const rows=calls===3?[]:[{id:`example-${calls}`,lat:38,lon:-98}];
  return answer('ghcn-stations',rows,{total:calls===3?1:5,cache:{state:calls===1?'stale':'live',at:'2026-11-03T12:00:00Z'}});
 });
 h.props.styleReady=true;h.render();await pause();await settle();let tree=h.render();
 for(let i=0;i<2;i++){
  findNode(tree,n=>n.type==='button'&&n.props.children==='Load next page').props.onClick();
  await settle();tree=h.render();
 }
 assert.match(nodeText(tree),/At least one page uses a retained cache response/);
 assert.match(nodeText(tree),/2 records loaded. Matching counts changed between pages/);
 assert.match(nodeText(tree),/No further records returned/);
 assert.ok(!findNode(tree,n=>n.type==='button'&&n.props.children==='Load next page'));
 assert.equal(h.sources.get('kfm-archive-ghcn').data.features.length,2);
 h.harness.dispose();
});
test('capped archive totals display as lower bounds across pages and retained failures; exact and unknown totals remain distinct',async()=>{
 const collection='observations-faa-obstacles',id='archive-records-'+collection;
 for(const [total,totalCapped,label] of [[10000,true,'10,000+'],[10000,false,'10,000'],[null,undefined,null]]){
  let calls=0;
  const h=await rowHarness(async()=>{
   calls++;if(calls===3)throw Error('Temporary outage');
   return answer('near-observations',[{id:`[1,${calls}]`,values:{geometry_geojson:JSON.stringify({type:'Point',coordinates:[-98,38]})}}],{total,totalCapped,hasMore:true,collection});
  });
  try{
   h.props.layer=catalog.archiveLayer(id);h.props.selected=[id];h.props.shown=new Set([id]);h.props.styleReady=true;
   h.render();await pause();await settle();h.render();let tree=h.render();
   const expected=n=>label?`${n} of ${label} matching records loaded`:`${n} records loaded; this is a page of the archive`;
   assert.ok(nodeText(tree).includes(expected(1)),nodeText(tree));
   await findNode(tree,n=>n.type==='button'&&n.props.children==='Load next page').props.onClick();await settle();h.render();tree=h.render();
   assert.ok(nodeText(tree).includes(expected(2)));
   await findNode(tree,n=>n.type==='button'&&n.props.children==='Load next page').props.onClick();await settle();h.render();tree=h.render();
   assert.ok(nodeText(tree).includes(expected(2)),'failed next page retains the qualified count');
  }finally{h.harness.dispose();}
 }
});
test('shared area and climate controls restore before the first acquisition',async()=>{
 const calls=[];const h=await rowHarness(async(_id,q)=>{calls.push(q);return answer('ghcn-stations',[]);});
 h.props.views={'archive-ghcn':{month:'2026-09',variable:'ppt',from:'2020-01-01',to:'2020-01-31',area:'-100,38,-99,39'}};
 h.props.styleReady=true;h.render();await pause();await settle();const tree=h.render();
 assert.equal(calls[0].bbox,'-100,38,-99,39');assert.equal(findNode(tree,n=>n.type==='input'&&n.props.type==='date').props.value,'2020-01-01');assert.equal(h.saves[0][1].area,'-100,38,-99,39');h.harness.dispose();
});

test('multiple archive layers share two relay slots and cancelled queued reads never dispatch',async()=>{
 const pending=[],calls=[];
 const fetcher=(url)=>{calls.push(url);return new Promise(resolve=>pending.push(()=>resolve(Response.json(answer('wind-stations',[])))));};
 const first=data.fetchArchive('wind-stations',{},new AbortController().signal,fetcher);
 const second=data.fetchArchive('wind-stations',{},new AbortController().signal,fetcher);
 const cancel=new AbortController();const third=data.fetchArchive('wind-stations',{},cancel.signal,fetcher);const rejected=assert.rejects(third);
 await settle();assert.equal(calls.length,2);cancel.abort();await rejected;
 const fourth=data.fetchArchive('wind-stations',{},new AbortController().signal,fetcher);await settle();assert.equal(calls.length,2);
 pending.shift()();await first;await settle();assert.equal(calls.length,3);
 pending.shift()();pending.shift()();await Promise.all([second,fourth]);
});

test('only the topmost archive feature owns inspection, leaving other selected layers accessible',async()=>{
 const h=await rowHarness(async()=>answer('ghcn-stations',[{id:'USW00003928',lat:38,lon:-98}]));
 const inspected=[];h.props.onInspect=id=>inspected.push(id);h.props.styleReady=true;h.render();await pause();await settle();h.render();h.render();
 const id='kfm-archive-ghcn-point',feature={source:'kfm-archive-ghcn',layer:{id},properties:{key:'USW00003928'}},event={point:{x:0,y:0},features:[feature]};
 h.map.queryRenderedFeatures=()=>[{source:'other-visible-layer',layer:{id:'other'}},feature];h.events.get('click'+id)(event);assert.equal(inspected.length,0);
 h.map.queryRenderedFeatures=()=>[feature];h.events.get('click'+id)(event);assert.deepEqual(inspected,['archive-ghcn']);h.harness.dispose();
});

test('picking a new map feature cancels readings tied to the previous feature',async()=>{
 let finish,signal;
 const h=await rowHarness(async(id,q,s)=>{
  if(id==='ghcn-stations')return answer(id,[{id:'USW00003928',lat:38,lon:-98},{id:'USW00003936',lat:39,lon:-98}]);
  signal=s;
  return new Promise(resolve=>{finish=()=>resolve(answer(id,[{value:137}]));});
 });
 h.props.styleReady=true;h.render();await pause();await settle();let tree=h.render();
 findNode(tree,n=>n.type==='select').props.onChange({target:{value:'USW00003928'}});
 tree=h.render();
 findNode(tree,n=>n.type==='button'&&/daily/i.test(nodeText(n))).props.onClick();
 assert.ok(signal);
 const id='kfm-archive-ghcn-point';
 const feature={source:'kfm-archive-ghcn',layer:{id},properties:{key:'USW00003936'}};
 h.map.queryRenderedFeatures=()=>[feature];
 h.events.get('click'+id)({point:{x:0,y:0},features:[feature]});
 assert.equal(signal.aborted,true);
 finish();await settle();tree=h.render();
 assert.equal(findNode(tree,n=>n.type==='h4').props.children,'USW00003936');
 assert.doesNotMatch(nodeText(tree),/Loading records|137/);
 h.harness.dispose();
});

test('a repeated ID on another page keeps its own value and provenance while the map keeps the first feature',async t=>{
 const collection='observations-ahcb-county-versions',id='archive-records-'+collection;
 const row=(depth,receipt)=>({id:'[1,2]',values:{name:'Synthetic county',depth,geometry_geojson:JSON.stringify({type:'Point',coordinates:[-98,38]})},provenance:{receipt}});
 const rows=[row(10,'first-source'),row(34,'second-source'),{id:'row-1',values:{depth:50}}];
 const h=await rowHarness(async(_,q)=>answer('near-observations',[rows[Number(q.offset??0)]],{total:3,collection}));
 t.after(()=>h.harness.dispose());
 Object.assign(h.props,{layer:catalog.archiveLayer(id),selected:[id],shown:new Set([id]),styleReady:true});
 h.render();await pause();await settle();h.render();let tree=h.render();
 const selector=()=>findNode(tree,n=>n.type==='select');
 const choose=i=>{selector().props.onChange({target:{value:selector().props.children[1][i].props.value}});tree=h.render();};
 const next=async()=>{findNode(tree,n=>n.type==='button'&&n.props.children==='Load next page').props.onClick();await settle();h.render();tree=h.render();};
 choose(0);await next();assert.match(nodeText(tree),/first-source/);
 choose(1);assert.match(nodeText(tree),/second-source/);assert.doesNotMatch(nodeText(tree),/first-source/);
 assert.match(nodeText(tree),/depth34/);assert.match(nodeText(tree),/repeats an earlier identifier/);
 const options=selector().props.children[1];
 assert.notEqual(nodeText(options[0]),nodeText(options[1]));
 await next();assert.match(nodeText(tree),/second-source/);
 assert.equal(new Set(selector().props.children[1].map(o=>o.props.value)).size,3);
 assert.equal(h.sources.get('kfm-'+id).data.features.length,1);
 const point='kfm-'+id+'-point',feature={source:'kfm-'+id,layer:{id:point},properties:{key:'[1,2]'}};
 h.map.queryRenderedFeatures=()=>[feature];h.events.get('click'+point)({point:{x:0,y:0},features:[feature]});
 tree=h.render();assert.match(nodeText(tree),/first-source/);assert.doesNotMatch(nodeText(tree),/second-source/);
 choose(2);assert.match(nodeText(findNode(tree,n=>n.type==='h4')),/Record 3/);
});

test('a blank source key cannot select the placeholder or hide a row',async t=>{
 const h=await rowHarness(async()=>answer('ghcn-stations',[{id:'',name:'Synthetic blank',lat:38,lon:-98}]));
 t.after(()=>h.harness.dispose());h.props.styleReady=true;h.render();await pause();await settle();h.render();
 const select=findNode(h.render(),n=>n.type==='select');
 const value=select.props.children[1][0].props.value;
 assert.notEqual(value,'');select.props.onChange({target:{value}});
 assert.equal(nodeText(findNode(h.render(),n=>n.type==='h4')),'Synthetic blank');
 select.props.onChange({target:{value:''}});assert.equal(findNode(h.render(),n=>n.type==='h4'),undefined);
});

test('loaded geometry breakdown partitions rows once and identifies omitted records in the selector',async t=>{
 const rows=[{id:'a',name:'Valid',lat:38,lon:-98},{id:'b',name:'Missing',lat:null,lon:null},{id:'b',name:'Repeated',lat:38,lon:-98},{id:'c',name:'Valid 2',lat:39,lon:-97}];
 const h=await rowHarness(async()=>answer('ghcn-stations',rows,{total:10000,totalCapped:true}));
 t.after(()=>h.harness.dispose());h.props.styleReady=true;h.render();await pause();await settle();h.render();
 const tree=h.render(),group=findNode(tree,n=>n.props?.['aria-label']==='Geometry of loaded records');
 assert.ok(group);assert.match(nodeText(tree),/4 of 10,000\+ matching records loaded/);
 assert.match(nodeText(group),/Usable geometry2/);assert.match(nodeText(group),/No usable geometry1/);assert.match(nodeText(group),/Repeated ID1/);
 const bar=findNode(group,n=>n.props?.['aria-hidden']==='true');
 assert.deepEqual(Array.from(bar.props.children,n=>n.props.style.flexGrow),[2,1,1]);
 const select=findNode(tree,n=>n.type==='select'),options=select.props.children[1];
 assert.match(nodeText(options[1]),/No usable geometry/);assert.match(nodeText(options[2]),/Repeated ID/);
 select.props.onChange({target:{value:options[1].props.value}});
 assert.match(nodeText(h.render()),/This row has no usable geometry/);
 assert.equal(h.sources.get('kfm-archive-ghcn').data.features.length,2);
});

test('the display limit is explained only when more records are indicated',async t=>{
 for(const [total,hasMore,limited] of [[1000,false,false],[1001,false,true],[null,true,true]]){
  const rows=Array.from({length:1000},(_,i)=>({id:String(i),lat:38,lon:-98}));
  const h=await rowHarness(async()=>answer('ghcn-stations',rows,{total,hasMore}));
  t.after(()=>h.harness.dispose());h.props.styleReady=true;h.render();await pause();await settle();const tree=h.render();
  assert.equal(nodeText(tree).includes('1,000-record display limit'),limited);
  assert.equal(findNode(tree,n=>n.type==='button'&&n.props.children==='Load next page'),undefined);
 }
});

test('empty archive pages never show a geometry split or a display limit warning',async t=>{
 const h=await rowHarness(async()=>answer('ghcn-stations',[]));
 t.after(()=>h.harness.dispose());h.props.styleReady=true;h.render();await pause();await settle();const tree=h.render();
 assert.equal(findNode(tree,n=>n.props?.['aria-label']==='Geometry of loaded records'),undefined);
 assert.doesNotMatch(nodeText(tree),/display limit/);
});

const redrawButton=tree=>findNode(tree,n=>n.type==='button'&&nodeText(n)==='Retry map drawing');
const layerLabel=tree=>nodeText(findNode(tree,n=>n.type==='small'));
test('failed repaint releases partial listeners and retries only the map with the selected record intact',async t=>{
 let reads=0,oldFrame;
 const h=await rowHarness(async()=>{reads++;return answer('ghcn-stations',[{id:'s',name:'Fixture',lat:38,lon:-98}],{cache:{state:'stale'}});});
 t.after(()=>h.harness.dispose());h.props.styleReady=true;
 h.map.once=(_,fn)=>{oldFrame=fn;};h.map.triggerRepaint=()=>{throw Error('Synthetic draw failure');};
 h.render();await pause();h.render();await pause();let tree=h.render();
 assert.match(layerLabel(tree),/Map drawing failed/);
 assert.equal(h.events.size,0);assert.equal(h.layers.size,0);assert.equal(h.sources.size,0);
 oldFrame();assert.match(layerLabel(h.render()),/Map drawing failed/);
 findNode(tree,n=>n.type==='select').props.onChange({target:{value:'s'}});
 h.map.once=(_,fn)=>fn();h.map.triggerRepaint=()=>{};
 redrawButton(h.render()).props.onClick();h.render();tree=h.render();
 assert.match(layerLabel(tree),/Displayed/);assert.equal(redrawButton(tree),undefined);
 assert.equal(nodeText(findNode(tree,n=>n.type==='h4')),'Fixture');
 assert.match(nodeText(tree),/retained cache/);assert.equal(reads,1);assert.equal(h.saves.length,1);
 assert.equal(h.events.size,3);assert.equal(h.layers.size,3);
});

test('style replacement waits for its own idle and ignores a retired callback',async t=>{
 const frames=[];const h=await rowHarness(async()=>answer('ghcn-stations',[{id:'s',lat:38,lon:-98}]));
 t.after(()=>h.harness.dispose());h.props.styleReady=true;h.map.once=(_,fn)=>frames.push(fn);
 h.render();await pause();h.render();frames[0]();assert.match(layerLabel(h.render()),/Displayed/);
 h.props.styleReady=false;h.render();h.props.styleReady=true;h.render();
 frames[0]();assert.match(layerLabel(h.render()),/Preparing map/);
 frames[1]();assert.match(layerLabel(h.render()),/Displayed/);
});

test('a slow map offers manual recovery without claiming failure or requesting a second page',async t=>{
 let slow,frame,reads=0;
 const h=await rowHarness(async()=>{reads++;return answer('ghcn-stations',[{id:'s',lat:38,lon:-98}]);},
  {setTimeout:(fn,ms)=>ms===10000?(slow=fn,0):setTimeout(fn,ms)});
 t.after(()=>h.harness.dispose());h.props.styleReady=true;h.map.once=(_,fn)=>{frame=fn;};
 h.render();await pause();h.render();assert.equal(typeof slow,'function');slow();
 const tree=h.render();assert.ok(redrawButton(tree));assert.match(layerLabel(tree),/Still preparing/);
 assert.equal(reads,1);frame();slow();assert.equal(redrawButton(h.render()),undefined);
 assert.match(layerLabel(h.render()),/Displayed/);
});

const monthlyScale=(values,units=[],periods=[])=>data.prismScale(values.map((value,i)=>({
 value,unit:units[i]??'mm',period:periods[i]??'2026-09'
})),'2026-09','#88b8ed');

test('PRISM shows one matching swatch for equal values including zero and skips missing cells',()=>{
 const scale=monthlyScale([0,null,0]);
 assert.deepEqual(scale.stops,[{color:'#88b8ed',label:'0.00'}]);
 assert.equal(scale.color,scale.stops[0].color);
 assert.equal(scale.unit,'mm');
 assert.equal(monthlyScale([null]).stops.length,0);
 assert.equal(monthlyScale([3]).stops.length,1);
});

test('PRISM legend endpoints follow the actual paint stops even for tiny differences',()=>{
 for(const pair of [[-2,4],[1.001,1.002],[0,0.00001],[-0.003,0.004]]){
  const {color,stops}=monthlyScale([pair[1],null,pair[0]]);
  assert.deepEqual(color.slice(-4),[pair[0],stops[0].color,pair[1],stops[1].color]);
  assert.notEqual(stops[0].label,stops[1].label);
  assert.deepEqual(stops.map(s=>Number(s.label)),pair);
 }
});

test('PRISM withholds incomparable fills without guessing units or the requested month',()=>{
 for(const scale of [monthlyScale([1,2],['mm','in']),monthlyScale([1],[' ']),monthlyScale([1],[],['2026-08']),monthlyScale([1],[],[''])]){
  assert.equal(scale.stops.length,0);
  assert.match(scale.notice,/Fill withheld/);
 }
});

async function climateRow(fetcher) {
 const h=await rowHarness(fetcher);
 const id='archive-prism';
 Object.assign(h.props,{layer:get('prism'),selected:[id],shown:new Set([id]),styleReady:true,
  views:{[id]:{...views.defaultArchiveView(),month:'2025-08',variable:'ppt'}}});
 h.render();await pause();await settle();h.render();
 return h;
}
const climateSummary=tree=>nodeText(findNode(tree,n=>n.type==='small'));
const climateButton=(tree,label)=>findNode(tree,n=>n.type==='button'&&n.props.children===label);
const changeMonth=(tree,value)=>findNode(tree,n=>n.props?.type==='month').props.onInput({currentTarget:{value}});

test('PRISM edits and reset keep the loaded period and measure without fetching or changing shared state',async()=>{
 let calls=0;
 const h=await climateRow(async()=>{calls++;return answer('prism-county',[]);});
 try{
  let tree=h.render();
  assert.match(climateSummary(tree),/2025-08 · Precipitation/);
  findNode(tree,n=>n.type==='select').props.onChange({target:{value:'tmax'}});
  tree=h.render();
  assert.match(climateSummary(tree),/Changes pending/);
  changeMonth(tree,'2025-09');
  tree=h.render();
  assert.match(climateSummary(tree),/2025-08 · Precipitation/);
  climateButton(tree,'Restore loaded settings').props.onClick();
  tree=h.render();
  assert.equal(findNode(tree,n=>n.props?.type==='month').props.value,'2025-08');
  assert.equal(findNode(tree,n=>n.type==='select').props.value,'ppt');
  assert.doesNotMatch(nodeText(tree),/Changes pending|Restore loaded settings/);
  assert.equal(calls,1);assert.equal(h.saves.length,1);
 }finally{h.harness.dispose();}
});

test('PRISM failed requests and edits during refresh cannot relabel the accepted result',async()=>{
 let calls=0,resolve;
 const h=await climateRow(async()=>{
  if(++calls===2)throw Error('Fixture unavailable');
  if(calls===3)return new Promise(r=>resolve=r);
  return answer('prism-county',[]);
 });
 try{
  changeMonth(h.render(),'2025-09');
  climateButton(h.render(),'Load selected data').props.onClick();
  await settle();let tree=h.render();
  assert.match(nodeText(tree),/The previous climate result is still available/);
  assert.match(climateSummary(tree),/2025-08 · Precipitation.*Changes pending/);
  assert.equal(h.saves.length,1);
  climateButton(tree,'Load selected data').props.onClick();
  assert.match(climateSummary(h.render()),/2025-08 · Precipitation/);
  changeMonth(h.render(),'2025-10');
  resolve(answer('prism-county',[]));await settle();tree=h.render();
  assert.match(climateSummary(tree),/2025-09 · Precipitation.*Changes pending/);
  assert.equal(h.saves.at(-1)[1].month,'2025-09');
  changeMonth(tree,'2025-09');
  assert.doesNotMatch(climateSummary(h.render()),/Changes pending/);
 }finally{h.harness.dispose();}
});

test('storm archive requires two ordered calendar days within relay bounds',()=>{
 for(const [from,to] of [['','2025-01-01'],['2025-01-01',''],['2025-02-29','2025-03-01'],['2025-02-03','2025-02-02'],['1949-12-31','1950-01-01'],['2100-12-31','2101-01-01']]){
  assert.ok(views.stormDateError(from,to));
 }
 assert.equal(views.stormDateError('1950-01-01','2100-12-31'),'');
 assert.equal(views.stormDateError('2024-02-29','2024-02-29'),'');
});

test('storm edits cannot broaden requests, change loaded paging dates or replace the shared view',async()=>{
 const calls=[],id='archive-storms';
 const h=await rowHarness(async(_id,q)=>{
  calls.push(q);
  return answer('storm-events',[{eventId:calls.length,location:{begin:{lat:38,lon:-98}}}],{total:2});
 });
 try{
  Object.assign(h.props,{layer:get('storms'),selected:[id],shown:new Set([id]),styleReady:true,
   views:{[id]:{...views.defaultArchiveView(),from:'2024-02-29',to:'2024-03-01'}}});
  h.render();await pause();await settle();let tree=h.render();
  const first=t=>findNode(t,n=>n.props?.type==='date');
  first(tree).props.onInput({currentTarget:{value:''}});
  tree=h.render();
  const load=findNode(tree,n=>n.props?.children==='Load selected data');
  assert.equal(load.props.disabled,true);
  load.props.onClick();await settle();
  assert.equal(calls.length,1);
  assert.match(nodeText(tree),/Enter both storm dates/);
  assert.match(nodeText(findNode(tree,n=>n.type==='small')),/2024-02-29 through 2024-03-01.*Changes pending/);
  findNode(tree,n=>n.props?.children==='Load next page').props.onClick();
  await settle();tree=h.render();
  assert.deepEqual([calls[1].from,calls[1].to,calls[1].offset],['2024-02-29','2024-03-01','1']);
  findNode(tree,n=>n.props?.children==='Restore loaded dates').props.onClick();
  tree=h.render();
  assert.equal(first(tree).props.value,'2024-02-29');
  assert.doesNotMatch(nodeText(tree),/Changes pending|Enter both storm dates/);
  assert.equal(calls.length,2);assert.equal(h.saves.length,1);
 }finally{h.harness.dispose();}
});
