import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {componentHarness,findNode,settle} from './component-harness.mjs';
import * as model from '../app/labs/soil-profile/soil-model.mjs';
import * as guides from '../app/labs/guided-report-model.mjs';
import * as reports from '../app/labs/research-reports.mjs';
import * as catalog from '../app/labs/record-catalog.mjs';
import * as studies from '../app/labs/source-studies.mjs';
import * as overviews from '../app/labs/source-overviews.mjs';
import manifest from '../app/labs/soil-profile/snapshot-manifest.json' with {type:'json'};

const snapshots=new Map();for(const descriptor of manifest.stations){const bytes=await readFile('public'+descriptor.url);assert.equal(createHash('sha256').update(bytes).digest('hex'),descriptor.sha256);snapshots.set(descriptor.id,model.validateSoilSnapshot(JSON.parse(bytes),descriptor));}
const text=node=>typeof node==='string'||typeof node==='number'?String(node):node&&typeof node==='object'?[node.props?.children].flat(Infinity).map(text).join(''):'';
const button=(tree,label)=>findNode(tree,n=>n.type==='button'&&text(n)===label);
const clone=value=>JSON.parse(JSON.stringify(value));
const descriptor=id=>manifest.stations.find(s=>s.id===id);
const initial='?station=53974&year=2025&month=0&depth=20&variable=moisture&date=2025-07-15&compare=1';
const guarded=initial+'&reportStudy=pairs&primarySnapshot='+descriptor('53974').sha256+'&otherSnapshot='+descriptor('03067').sha256;
function storage(){const data=new Map();return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};}
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}

async function setup(t,search=initial){
 const requests=[],calls=[],downloads=[],blobs=[],focus=[],listeners=new Map();let failDownload=false,pairHarness=null,pairKey=null,pairTree=null,mainTree=null;
 const window={location:new URL('https://kfm.test/labs/soil-profile'+search),history:{state:null,replaceState(state,_title,url){this.state=state;window.location=new URL(url,window.location);}},addEventListener(name,fn){const set=listeners.get(name)??new Set();set.add(fn);listeners.set(name,set);},removeEventListener(name,fn){listeners.get(name)?.delete(fn);},dispatchEvent(event){for(const fn of listeners.get(event.type)??[])fn(event);}};
 class DownloadURL extends URL{static createObjectURL(blob){if(failDownload)throw Error('Unavailable');blobs.push(blob);return 'blob:test/'+blobs.length;}static revokeObjectURL(){}}
 const document={body:{append(){}},createElement(){const link={click(){downloads.push({filename:link.download,blob:blobs.at(-1)});},remove(){}};return link;}};
 const imports={
  'next/link':{default:'a'},'../../science/science-nav':{default:'science-nav'},'../NativeScienceNotebook.jsx':{default:'notebook'},'../guided-report-actions.jsx':{default:'guided-actions'},
  '../guided-report-model.mjs':{...guides,soilPairGuideReport(...args){calls.push(args);return guides.soilPairGuideReport(...args);}},
  './snapshot-loader.mjs':{loadSoilSnapshot(station,{signal}){const pending=deferred();requests.push({...pending,descriptor:station,signal});return pending.promise;}},'./soil-model.mjs':model,'./soil-profile.module.css':{default:new Proxy({},{get:(_,key)=>String(key)})},
 };
 const globals={window,document,URL:DownloadURL,URLSearchParams,Blob,setTimeout:()=>1,clearTimeout(){}};
 const main=await componentHarness('app/labs/soil-profile/soil-profile.jsx',imports,globals);t.after(()=>{main.dispose();pairHarness?.dispose();});
 const target={focus(options){focus.push(['focus',options]);},scrollIntoView(options){focus.push(['scroll',options]);}};
 async function flush(){
  for(let i=0;i<3;i++){
   mainTree=main.render(main.exports.default,{manifest});main.commit();
   const node=findNode(mainTree,n=>n.type===main.exports.SoilStationPairs);
   if(!node){pairHarness?.dispose();pairHarness=null;pairKey=null;pairTree=null;}
   else{
    if(!pairHarness||pairKey!==node.props.other.id){pairHarness?.dispose();pairHarness=await componentHarness('app/labs/soil-profile/soil-profile.jsx',imports,globals);pairKey=node.props.other.id;}
    pairTree=pairHarness.render(pairHarness.exports.SoilStationPairs,node.props);const report=findNode(pairTree,n=>n.props?.id==='soil-paired-report');if(report)report.props.ref.current=target;pairHarness.commit();
   }
   await settle();
  }
  return mainTree;
 }
 await flush();return {main,requests,calls,downloads,focus,window,flush,get tree(){return mainTree;},get pair(){return pairTree;},get pairProps(){return findNode(mainTree,n=>n.type===main.exports.SoilStationPairs)?.props;},
  action(){return findNode(pairTree,n=>n.type==='guided-actions');},setFailDownload:value=>{failDownload=value;},
  async ready(index){requests[index].resolve(snapshots.get(requests[index].descriptor.id));return flush();},
  async readyBoth(){await this.ready(0);return this.ready(1);},
  async field(value,next){findNode(mainTree,n=>n.type==='select'&&String(n.props.value)===String(value)).props.onChange({target:{value:next}});return flush();},
  async toggle(open){findNode(mainTree,n=>n.props?.onToggle).props.onToggle(open);return flush();},
 };
}

test('soil replay options are bounded, optional and retain exact fingerprints without changing baseline selections',async t=>{
 const ui=await setup(t,''),parse=ui.main.exports.soilSelection,link=ui.main.exports.soilLink,baseline=parse(manifest,'');assert.equal(Object.hasOwn(baseline,'reportStudy'),false);assert.equal(Object.hasOwn(baseline,'primarySnapshot'),false);
 const chosen=parse(manifest,guarded);assert.equal(chosen.reportStudy,'pairs');assert.equal(chosen.primarySnapshot,descriptor('53974').sha256);assert.deepEqual(clone(parse(manifest,new URL(link(ui.window.location.href,chosen)).search)),clone(chosen));
 for(const bad of ['pairs&reportStudy=pairs','events','__proto__'])assert.equal(Object.hasOwn(parse(manifest,'?reportStudy='+bad),'reportStudy'),false);
 for(const bad of ['bad','A'.repeat(64),'a'.repeat(64)+'&primarySnapshot='+'a'.repeat(64)]){assert.equal(Object.hasOwn(parse(manifest,'?primarySnapshot='+bad),'primarySnapshot'),false);assert.match(ui.main.exports.soilReplayNotice('?primarySnapshot='+bad,descriptor('53974'),descriptor('03067')),/This link is damaged/);}
});

test('paired report and canonical JSON capture exact current settings, sparse support and both source identities',async t=>{
 const ui=await setup(t,guarded);await ui.readyBoth();assert.equal(ui.action().props.ready,true);assert.equal(ui.focus.length,2);assert.match(text(ui.tree),/Raw 0\.\d{3} · reported/,'the file rows keep the source’s own tokens');
 const first=ui.action().props.capture();assert.equal(first.view.settings.station,'53974');assert.equal(first.view.settings.depth,20);assert.equal(first.sourceBindings.length,4);assert.match(first.scope,/Manhattan 6 SSW minus Oakley 19 SSW/);assert.equal(first.chart.values.length,12);assert.equal(ui.calls.at(-1)[0],snapshots.get('53974'));assert.equal(ui.calls.at(-1)[2],snapshots.get('03067'));
 button(ui.pair,'Download both stations (JSON)').props.onClick();const json=JSON.parse(await ui.downloads[0].blob.text());assert.equal(json.schema,'kfm.soil-station-pairs/v1');assert.equal(json.pairedDays,329);assert.equal(json.medianDifference,0.213);assert.equal(json.primary.snapshot.sha256,descriptor('53974').sha256);assert.equal(json.other.snapshot.sha256,descriptor('03067').sha256);
 await ui.field(20,'50');const sparse=ui.action().props.capture();assert.equal(sparse.view.settings.depth,50);assert.equal(sparse.chart.values[0].value,null,'unpaired January is not plotted as zero');assert.notEqual(sparse.chart.values.at(-1).value,null);assert.equal(ui.focus.length,2,'changing depth does not repeatedly reveal the report');
 await ui.field(0,'2');await ui.field('moisture','temperature');await ui.field(2025,'2024');const month=ui.action().props.capture();assert.equal(month.view.settings.year,2024);assert.equal(month.chart.values.length,29);assert.equal(month.chart.unit,'°C');assert.ok(month.chart.values.some(p=>p.value===null));assert.equal(ui.requests.length,2,'new settings reuse the same two verified six-year snapshots');
 ui.setFailDownload(true);button(ui.pair,'Download both stations (JSON)').props.onClick();await ui.flush();assert.match(text(ui.pair),/comparison download could not be created/);
});

test('malformed and mismatched requested fingerprints hold the real report handler until current files are explicitly chosen',async t=>{
 const ui=await setup(t,initial+'&reportStudy=pairs&primarySnapshot=malformed');await ui.readyBoth();assert.equal(ui.action().props.ready,false);assert.match(text(ui.pair),/This link is damaged/);
 await ui.field(20,'50');assert.equal(ui.window.location.search.includes('malformed'),false);assert.equal(ui.action().props.ready,false,'normalizing an unrelated control cannot silently release a malformed replay hold');
 const session=storage(),navigations=[],action=await componentHarness('app/labs/guided-report-actions.jsx',{'./research-reports.mjs':{...reports,queueReportAttachment:a=>reports.queueReportAttachment(a,session)},'./guided-report-model.mjs':guides,'./record-research.css':{}},{window:{location:{assign:url=>navigations.push(url)}}});t.after(()=>action.dispose());
 let controls=action.render(action.exports.default,ui.action().props);button(controls,'Add to a report').props.onClick();assert.equal(navigations.length,0);assert.equal(reports.readQueuedReportAttachment(session),null,'a held action never queues a current report as an exact older replay');
 button(ui.pair,'Download both stations (JSON)').props.onClick();const current=JSON.parse(await ui.downloads[0].blob.text());assert.equal(current.primary.snapshot.sha256,descriptor('53974').sha256);assert.equal(current.settings.depth,50);
 button(ui.pair,'Use today’s records').props.onClick();await ui.flush();assert.equal(ui.action().props.ready,true);assert.equal(new URLSearchParams(ui.window.location.search).get('primarySnapshot'),descriptor('53974').sha256);
 controls=action.render(action.exports.default,ui.action().props);button(controls,'Add to a report').props.onClick();assert.equal(navigations.at(-1),'/labs/reports?attach=1');assert.equal(reports.readQueuedReportAttachment(session).view.settings.primarySnapshot,descriptor('53974').sha256);
 const mismatched=await setup(t,guarded.replace(descriptor('03067').sha256,'0'.repeat(64)));await mismatched.readyBoth();assert.equal(mismatched.action().props.ready,false);assert.match(text(mismatched.pair),/records have changed since this link was made/);
});

test('late and failed secondary reads, closure and station reversal never enable a stale comparison report',async t=>{
 const ui=await setup(t,initial+'&reportStudy=pairs');await ui.ready(0);assert.equal(ui.action(),undefined);assert.equal(ui.focus.length,0);
 await ui.toggle(false);assert.equal(ui.requests[1].signal.aborted,true);await ui.ready(1);assert.equal(ui.pair,null);assert.equal(ui.focus.length,0);
 await ui.toggle(true);assert.equal(ui.action(),undefined);ui.requests[2].reject(Error('Offline'));await ui.flush();assert.match(text(ui.pair),/could not be loaded/);assert.equal(ui.action(),undefined);
 button(ui.pair,'Try again').props.onClick();await ui.flush();await ui.ready(3);assert.equal(ui.action().props.ready,true);assert.equal(ui.focus.length,2);
 await ui.field('53974','03067');assert.equal(ui.pair,null,'the primary station switch removes the old comparison immediately');await ui.ready(4);assert.equal(ui.action(),undefined);await ui.ready(5);const reversed=ui.action().props.capture();assert.equal(reversed.view.settings.station,'03067');assert.match(reversed.scope,/Oakley 19 SSW minus Manhattan 6 SSW/);assert.equal(ui.focus.length,2,'station reversal does not repeat the entry focus');
});

test('the Agriculture collection binds the real paired-soil marks while preserving the plain pollen tool',async t=>{
 const h=await componentHarness('app/labs/record-cards.jsx',{'./record-catalog.mjs':catalog,'./record-figures.jsx':{getRecordPreview:()=>null,RecordThumbnail:'figure',FigureMarks:'svg'},'./source-studies.mjs':studies,'./source-overviews.mjs':overviews,'./research-reports.mjs':{startBiodiversityReport:reports.startBiodiversityReport},'./record-research.css':{}});t.after(()=>h.dispose());const family=catalog.familyForStory('harvest'),tree=h.render(h.exports.RecordCard,{family});assert.equal(catalog.RECORD_COUNTS.families,21);assert.equal(catalog.RECORD_COUNTS.instruments,34);assert.deepEqual(family.tools.map(t=>t.id).sort(),['flint-hills-fires','harvest-history','harvest-since-1866','soil-station-pairs']);const tool=family.tools.find(t=>t.id==='soil-station-pairs'),link=findNode(tree,n=>n.props?.['data-research-tool']==='soil-station-pairs');assert.equal(link.props.href,tool.href);assert.equal(findNode(link,n=>n.type==='svg').props.chart,tool.preview);assert.ok(tool.detail.includes(tool.retainedAt.slice(0,10)));assert.match(text(link),/329\/365 paired dates/);assert.equal(catalog.familyForStory('ice-age-prairie').tools[0].href,'/labs/pollen-core');
});
