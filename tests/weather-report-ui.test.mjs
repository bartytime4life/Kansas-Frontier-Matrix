import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {componentHarness,findNode,settle} from './component-harness.mjs';
import * as model from '../app/labs/heat-and-rain/climate-model.mjs';
import * as events from '../app/labs/heat-and-rain/climate-events.mjs';
import * as guides from '../app/labs/guided-report-model.mjs';
import * as reports from '../app/labs/research-reports.mjs';
import manifest from '../app/labs/heat-and-rain/snapshot-manifest.json' with {type:'json'};

const snapshots=new Map();for(const descriptor of manifest.stations){const bytes=await readFile('public'+descriptor.url);assert.equal(createHash('sha256').update(bytes).digest('hex'),descriptor.sha256);snapshots.set(descriptor.id,model.validateSnapshot(JSON.parse(bytes),descriptor));}
const text=node=>typeof node==='string'||typeof node==='number'?String(node):node&&typeof node==='object'?[node.props?.children].flat(Infinity).map(text).join(''):'';
const button=(tree,label)=>findNode(tree,n=>n.type==='button'&&text(n)===label);
const child=(tree,component)=>findNode(tree,n=>n.type===component);
const clone=value=>JSON.parse(JSON.stringify(value));
function storage(){const data=new Map();return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};}
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}

async function setup(t,search=''){
 const requests=[],calls=[],downloads=[],blobs=[],navigations=[],listeners=new Map(),focus={events:[],corn:[]};let failDownload=false;
 const window={location:new URL('https://kfm.test/labs/heat-and-rain'+search),history:{state:null,replaceState(state,_title,url){this.state=state;window.location=new URL(url,window.location);}},addEventListener(name,fn){const set=listeners.get(name)??new Set();set.add(fn);listeners.set(name,set);},removeEventListener(name,fn){listeners.get(name)?.delete(fn);},dispatchEvent(event){for(const fn of listeners.get(event.type)??[])fn(event);},matchMedia:()=>({matches:true})};
 window.location.assign=url=>navigations.push(url);
 class DownloadURL extends URL{static createObjectURL(blob){if(failDownload)throw Error('Unavailable');blobs.push(blob);return 'blob:test/'+blobs.length;}static revokeObjectURL(){}}
 const document={body:{append(){}},createElement(){const link={click(){downloads.push({filename:link.download,blob:blobs.at(-1)});},remove(){}};return link;}};
 const imports={
  'next/link':{default:'a'},'../../science/science-nav':{default:'science-nav'},'../NativeScienceNotebook.jsx':{default:'notebook'},'../guided-report-actions.jsx':{default:'guided-actions'},
  '../guided-report-model.mjs':{...guides,climateEventGuideReport(...args){calls.push({study:'events',args});return guides.climateEventGuideReport(...args);},cornHeatGuideReport(...args){calls.push({study:'corn',args});return guides.cornHeatGuideReport(...args);}},
  './snapshot-loader.mjs':{loadClimateSnapshot(descriptor,{signal}){const pending=deferred();requests.push({...pending,descriptor,signal});return pending.promise;}},'./climate-model.mjs':model,'./climate-events.mjs':events,'./heat-and-rain.module.css':{default:new Proxy({},{get:(_,key)=>String(key)})},
 };
 const globals={window,document,URL:DownloadURL,URLSearchParams,Blob,setTimeout:()=>1,clearTimeout(){}};
 const h=await componentHarness('app/labs/heat-and-rain/heat-and-rain.jsx',imports,globals,'\nexport {ThresholdForm};');t.after(()=>h.dispose());
 const headings=Object.fromEntries(['events','corn'].map(study=>[study,{focus(options){focus[study].push(['focus',options]);},scrollIntoView(options){focus[study].push(['scroll',options]);}}]));
 const draw=()=>{const tree=h.render(h.exports.default,{manifest});for(const [study,name] of [['events','ClimateEventPanel'],['corn','CornHeatPanel']]){const panel=child(tree,h.exports[name]);if(panel)panel.props.headingRef.current=headings[study];}h.commit();return tree;};
 const flush=async()=>{let tree;for(let i=0;i<3;i++){tree=draw();await settle();}return tree;};await flush();
 return {h,calls,requests,downloads,navigations,focus,window,draw,flush,setFailDownload:value=>{failDownload=value;},
  async ready(index=0){requests[index].resolve(snapshots.get(requests[index].descriptor.id));return flush();},
  async panel(name,props){const panel=await componentHarness('app/labs/heat-and-rain/heat-and-rain.jsx',imports,globals,'\nexport {ThresholdForm};');t.after(()=>panel.dispose());return {draw(next=props){const tree=panel.render(panel.exports[name],next);panel.commit();return tree;}};},
 };
}

test('reportStudy is an optional strict scalar and round-trips without changing ordinary links',async t=>{
 const ui=await setup(t),parse=ui.h.exports.climateSelection,link=ui.h.exports.climateLink,baseline=parse(manifest,'');assert.equal(Object.hasOwn(baseline,'reportStudy'),false);await ui.ready();assert.equal(ui.focus.events.length+ui.focus.corn.length,0,'ordinary entries keep their existing focus');
 for(const study of ['events','corn']){const selection=parse(manifest,'?year=2024&reportStudy='+study);assert.equal(selection.reportStudy,study);const url=new URL(link('https://kfm.test/labs/heat-and-rain?unrelated=yes',selection));assert.deepEqual(clone(parse(manifest,url.search)),clone(selection));}
 for(const bad of ['anything','__proto__','events&reportStudy=corn','events&reportStudy=events'])assert.equal(Object.hasOwn(parse(manifest,'?reportStudy='+bad),'reportStudy'),false);
 assert.equal(new URL(link('https://kfm.test/labs/heat-and-rain',{...baseline,reportStudy:'anything'})).searchParams.has('reportStudy'),false);
});

test('event report captures applied thresholds across all runs, then the actual report action queues the scoped attachment',async t=>{
 const ui=await setup(t,'?station=USW00003928&year=2025&event=heat&eventDays=2&reportStudy=events');let tree=await ui.ready();
 const panel=()=>child(tree,ui.h.exports.ClimateEventPanel);const props=panel().props;assert.equal(ui.focus.events.length,2);assert.equal(ui.focus.corn.length,0);
 const thresholdNode=findNode(tree,n=>n.type?.name==='ThresholdForm'),threshold=await ui.panel('ThresholdForm',thresholdNode.props);let form=threshold.draw();findNode(form,n=>n.type==='input'&&n.props.name==='heat').props.onChange({target:{value:'102.2'}});form=threshold.draw();
 const original=props.captureReport();assert.equal(original.view.settings.heat,32.2,'unsubmitted threshold text is not report input');assert.equal(original.table.rows.length,9,'the report includes all nine ranked runs beyond the six-row screen page');
 props.onPage(1);tree=await ui.flush();const later=panel().props.captureReport();assert.deepEqual(later.chart,original.chart,'paging does not redefine the applied investigation');
 findNode(form,n=>n.type==='form').props.onSubmit({preventDefault(){}});tree=await ui.flush();const applied=panel().props.captureReport();assert.equal(applied.view.settings.heat,39);assert.equal(ui.calls.at(-1).args[0],panel().props.analysis);assert.equal(ui.calls.at(-1).args[1].id,'USW00003928');assert.equal(ui.calls.at(-1).args[2].reportStudy,'events');assert.equal(ui.focus.events.length,2,'threshold and page edits do not steal focus again');
 const rendered=await ui.panel('ClimateEventPanel',panel().props),actions=child(rendered.draw(),'guided-actions');assert.equal(actions.props.id,'applied-weather-events-report');assert.match(actions.props.description,/20 longest runs/);
 const session=storage(),action=await componentHarness('app/labs/guided-report-actions.jsx',{'./research-reports.mjs':{...reports,queueReportAttachment:attachment=>reports.queueReportAttachment(attachment,session)},'./guided-report-model.mjs':guides,'./record-research.css':{}},{window:{location:{assign:url=>ui.navigations.push(url)}}});t.after(()=>action.dispose());
 const actionTree=action.render(action.exports.default,actions.props);button(actionTree,'Add selection to report').props.onClick();assert.equal(ui.navigations.at(-1),'/labs/reports?attach=1');const queued=reports.readQueuedReportAttachment(session);assert.equal(queued.title,'Weather runs · WICHITA');assert.equal(queued.view.settings.heat,39);assert.equal(queued.view.settings.reportStudy,'events');assert.equal(queued.sourceBindings[0].sha256,ui.requests[0].descriptor.sha256);
});

test('corn report and JSON use only the calculated window, independent of month and pending date edits',async t=>{
 const ui=await setup(t,'?station=USW00003928&year=2024&month=2&units=imperial&cornFrom=2024-02-28&cornTo=2024-03-02&reportStudy=corn');let tree=await ui.ready();const panel=()=>child(tree,ui.h.exports.CornHeatPanel);const props=panel().props;
 assert.equal(ui.focus.corn.length,2);assert.equal(ui.focus.events.length,0);const rendered=await ui.panel('CornHeatPanel',props);let panelTree=rendered.draw();
 const draft={cornFrom:{value:'2024-04-01'},cornTo:{value:'2024-04-03'}};const before=props.captureReport();assert.equal(before.view.settings.cornFrom,'2024-02-28');assert.equal(before.view.settings.cornTo,'2024-03-02');assert.equal(before.view.settings.expectedDays,4);assert.equal(before.chart.unit,'°F·days');
 button(panelTree,'Download the heat totals (JSON)').props.onClick();let receipt=JSON.parse(await ui.downloads[0].blob.text());assert.equal(receipt.selection.from,'2024-02-28');assert.equal(receipt.selection.to,'2024-03-02');assert.equal(receipt.support.expectedDays,4);assert.equal(receipt.snapshot.sha256,ui.requests[0].descriptor.sha256);
 findNode(panelTree,n=>n.type==='form').props.onSubmit({preventDefault(){},currentTarget:{elements:draft}});tree=await ui.flush();const after=panel().props.captureReport();assert.equal(after.view.settings.cornFrom,'2024-04-01');assert.equal(after.view.settings.cornTo,'2024-04-03');assert.equal(after.view.settings.expectedDays,3);assert.equal(ui.window.location.search.includes('month=2'),true,'applying a GDD window does not rewrite the main month');assert.equal(ui.focus.corn.length,2);
 panelTree=rendered.draw(panel().props);button(panelTree,'Download the heat totals (JSON)').props.onClick();receipt=JSON.parse(await ui.downloads[1].blob.text());assert.equal(receipt.selection.from,'2024-04-01');assert.equal(receipt.selection.displayUnits,'imperial');assert.equal(receipt.source.sha256,ui.requests[0].descriptor.source.sha256);
 const actions=child(panelTree,'guided-actions');assert.equal(actions.props.id,'applied-corn-gdd-report');assert.match(actions.props.description,/Adds the dates, the heat total for each month/);
 ui.setFailDownload(true);button(panelTree,'Download the heat totals (JSON)').props.onClick();tree=await ui.flush();assert.match(panel().props.downloadError,/could not create the download/);
});

test('delayed, superseded and failed station loads cannot reveal or capture a study from the previous station',async t=>{
 const ui=await setup(t,'?station=USW00003928&year=2025&reportStudy=corn');let tree=ui.draw();assert.equal(child(tree,ui.h.exports.CornHeatPanel),undefined);assert.equal(ui.focus.corn.length,0);
 const station=findNode(tree,n=>n.type==='select'&&n.props.value==='USW00003928');station.props.onChange({target:{value:'USW00013985'}});tree=await ui.flush();assert.equal(ui.requests[0].signal.aborted,true);
 await ui.ready(0);tree=ui.draw();assert.equal(child(tree,ui.h.exports.CornHeatPanel),undefined,'a late old-station result never enables report capture');assert.equal(ui.focus.corn.length,0);
 ui.requests[1].reject(Error('Station snapshot unavailable.'));tree=await ui.flush();assert.equal(child(tree,ui.h.exports.ClimateEventPanel),undefined);assert.equal(child(tree,ui.h.exports.CornHeatPanel),undefined);assert.equal(ui.focus.corn.length,0);assert.match(text(tree),/The station’s records could not be read/);
 button(tree,'Try again').props.onClick();tree=await ui.flush();tree=await ui.ready(2);assert.equal(child(tree,ui.h.exports.CornHeatPanel).props.captureReport().view.settings.station,'USW00013985');assert.equal(ui.focus.corn.length,2,'only the successfully verified requested study is revealed');
});
