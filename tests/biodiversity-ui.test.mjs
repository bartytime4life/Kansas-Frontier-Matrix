import test from 'node:test';
import assert from 'node:assert/strict';
import {componentHarness,findNode,settle} from './component-harness.mjs';
import * as studies from '../app/labs/source-studies.mjs';
import * as overviews from '../app/labs/source-overviews.mjs';
import * as reports from '../app/labs/research-reports.mjs';
import * as catalog from '../app/labs/record-catalog.mjs';
import * as registry from '../app/living-welcome/stories/registry.mjs';
import * as analysis from '../app/labs/source-analysis.mjs';
import * as reads from '../app/labs/source-records/read-model.mjs';
import * as history from '../app/labs/source-records/view-history.mjs';
import * as literature from '../app/labs/literature-context.mjs';
import {projectSpecies} from '../server/record-research.mjs';

const text=node=>typeof node==='string'||typeof node==='number'?String(node):node&&typeof node==='object'?[node.props?.children].flat(Infinity).map(text).join(''):'';
function nodes(node,predicate){const found=[];function visit(n){if(!n||typeof n!=='object')return;if(predicate(n))found.push(n);[n.props?.children].flat(Infinity).forEach(visit);}visit(node);return found;}
const button=(tree,label)=>findNode(tree,node=>node.type==='button'&&text(node)===label);
const clone=value=>JSON.parse(JSON.stringify(value));
function storage(){const values=new Map();return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};}
const figures={getRecordPreview:()=>null,RecordThumbnail:'record-thumbnail',FigureMarks:'figure-marks',ReportFigure:'report-figure',formatRecordValue:value=>value??'—'};
function environment(url){
 const timers=new Map(),listeners=new Map(),locations=[];let serial=0;
 const window={location:new URL(url),confirm:()=>true,setTimeout(fn,delay){const id=++serial;timers.set(id,{fn,delay});return id;},clearTimeout(id){timers.delete(id);},addEventListener(name,fn){listeners.set(name,fn);},removeEventListener(name){listeners.delete(name);}};
 window.location.assign=value=>locations.push(value);
 window.history={state:null,replaceState(state,_title,value){this.state=state;if(value)window.location=new URL(value,window.location);},pushState(state,_title,value){this.state=state;window.location=new URL(value,window.location);}};
 return {window,locations,listeners,runInitial(){for(const [id,timer] of [...timers])if(timer.delay===0){timers.delete(id);timer.fn();}}};
}

test('one Species card links three distinct retained group figures and saves only on its explicit report action',async t=>{
 const local=storage(),env=environment('https://kfm.test/labs');let fail=false;
 const h=await componentHarness('app/labs/record-cards.jsx',{
  './record-catalog.mjs':catalog,'./record-figures.jsx':figures,'./source-studies.mjs':studies,'./source-overviews.mjs':overviews,
  './research-reports.mjs':{startBiodiversityReport(){if(fail)throw Error('Storage is full.');return reports.startBiodiversityReport(local);}},'./record-research.css':{},
 },{window:env.window});t.after(()=>h.dispose());
 const speciesCard=h.render(h.exports.RecordCard,{family:catalog.RECORD_FAMILIES.find(f=>f.id==='species')});assert.ok(findNode(speciesCard,n=>n.type===h.exports.BiodiversityLenses),'the actual Species collection renders the group actions');
 const otherCard=h.render(h.exports.RecordCard,{family:catalog.RECORD_FAMILIES.find(f=>f.id==='river-memory')});assert.equal(findNode(otherCard,n=>n.type===h.exports.BiodiversityLenses),undefined,'unrelated collections retain their own lenses');
 const render=()=>{const tree=h.render(h.exports.BiodiversityLenses);h.commit();return tree;};let tree=render();
 assert.equal(catalog.RECORD_FAMILIES.filter(f=>f.id==='species').length,1);assert.equal(catalog.RECORD_COUNTS.instruments,34);
 assert.equal(reports.listResearchReports(local).length,0,'rendering the card never creates a draft');
 const links=nodes(tree,n=>n.type==='a'&&n.props['data-biodiversity-lens']);assert.equal(links.length,3);
 for(const [index,group] of studies.BIODIVERSITY_LENSES.entries()){
  const link=links[index],overview=overviews.getStudyOverview('species',group),chart=overviews.overviewChart(overview),mark=findNode(link,n=>n.type==='figure-marks');
  assert.equal(link.props.href,`/labs/source-records?study=species&kingdom=${group}`);assert.match(text(link),new RegExp(studies.SPECIES_KINGDOMS[group].scientificName));
  assert.ok(text(link).includes(overview.capturedAt.slice(0,10)));assert.match(text(link),/Reports from 2020 to 2025/);assert.deepEqual(mark.props.chart,chart);
  assert.equal(chart.values.length,6);assert.doesNotMatch(text(link),/population|top taxa|county map/);
  assert.equal(nodes(link,n=>n.type==='a'||n.type==='button').length,1,'group links contain no nested interactive controls');
 }
 button(tree,'Birds, mammals & insects report ↗').props.onClick();assert.equal(reports.listResearchReports(local).length,1);assert.equal(env.locations[0],'/labs/reports?id='+reports.listResearchReports(local)[0].id);
 assert.deepEqual(reports.listResearchReports(local)[0].attachments.map(a=>a.labUrl),studies.BIODIVERSITY_LENSES.map(group=>studies.sourceStudyHref('species',group)));
 fail=true;button(tree,'Birds, mammals & insects report ↗').props.onClick();tree=render();assert.match(text(tree),/Storage is full/);assert.equal(env.locations.length,1,'failed persistence does not navigate');
});

async function studio(t,{recovery=false}={}){
 const local=storage(),session=storage(),env=environment('https://kfm.test/labs/reports');
 const held=reports.newResearchReport(null,'Earlier unsaved investigation');if(recovery)reports.rememberWorkingResearchReport(held,null,session);
 const model={...reports,listResearchReports:()=>reports.listResearchReports(local),readWorkingResearchReport:()=>reports.readWorkingResearchReport(session),rememberWorkingResearchReport:(draft,baseline)=>reports.rememberWorkingResearchReport(draft,baseline,session),clearWorkingResearchReport:id=>reports.clearWorkingResearchReport(id,session)};
 const h=await componentHarness('app/labs/reports/report-studio.jsx',{'next/link':{default:'a'},'../../living-welcome/stories/registry.mjs':registry,'../record-figures.jsx':figures,'../source-studies.mjs':studies,'../source-overviews.mjs':overviews,'../research-reports.mjs':model,'../record-research.css':{}},{window:env.window,document:{addEventListener(){},removeEventListener(){}},URLSearchParams});t.after(()=>h.dispose());
 const draw=()=>{const tree=h.render(h.exports.default);h.commit();return tree;};draw();env.runInitial();draw();await settle();
 return {draw,env,local,session,held};
}
const overviewPicker=tree=>findNode(tree,n=>n.type==='select'&&n.props['aria-label']==='Choose a source overview');
const sourceSections=tree=>nodes(tree,n=>n.props?.attachment&&n.props?.position!==undefined);
test('the actual report picker adds all five group-specific overviews without aliasing them to Plants',async t=>{
 const ui=await studio(t);let tree=ui.draw();
 const options=nodes(overviewPicker(tree),n=>n.type==='option'&&n.props.value.startsWith('species:'));
 assert.deepEqual(options.map(n=>n.props.value),Object.keys(studies.SPECIES_KINGDOMS).map(group=>'species:'+group));
 for(const [group,metadata] of Object.entries(studies.SPECIES_KINGDOMS)){
  assert.ok(options.some(option=>text(option).includes(metadata.label)));
  overviewPicker(tree).props.onChange({target:{value:'species:'+group}});tree=ui.draw();button(tree,'Add overview').props.onClick();tree=ui.draw();
  const attachment=sourceSections(tree).at(-1).props.attachment;
  assert.equal(attachment.labUrl,studies.sourceStudyHref('species',group));assert.ok(attachment.title.includes(metadata.label));const expected=overviews.overviewChart(overviews.getStudyOverview('species',group));assert.equal(attachment.chart.label,expected.label);assert.equal(attachment.chart.unit,expected.unit);assert.deepEqual(attachment.chart.values,clone(expected.values));
 }
 assert.equal(sourceSections(tree).length,5);assert.equal(reports.listResearchReports(ui.local).length,0,'picker edits remain unsaved');
 assert.ok(nodes(overviewPicker(tree),n=>n.type==='option'&&n.props.value==='climate-stripes').length,'existing non-biodiversity choices remain');
});

test('the report starter guards dirty edits, creates three independent unsaved sections and preserves an older recovery copy',async t=>{
 const ui=await studio(t,{recovery:true});let tree=ui.draw();
 const title=()=>findNode(tree,n=>n.type==='input'&&n.props.maxLength===140);
 title().props.onChange({target:{value:'Keep my draft'}});tree=ui.draw();let confirmations=0;ui.env.window.confirm=()=>{confirmations++;return false;};
 button(tree,'Birds, mammals & insects report').props.onClick();tree=ui.draw();assert.equal(confirmations,1);assert.equal(title().props.value,'Keep my draft');assert.equal(sourceSections(tree).length,0);
 ui.env.window.confirm=()=>true;button(tree,'Birds, mammals & insects report').props.onClick();tree=ui.draw();
 const attachments=sourceSections(tree).map(n=>n.props.attachment);assert.equal(attachments.length,3);assert.equal(new Set(attachments.map(a=>a.projectionSha256)).size,3);
 assert.deepEqual(attachments.map(a=>a.labUrl),studies.BIODIVERSITY_LENSES.map(group=>studies.sourceStudyHref('species',group)));assert.ok(attachments.every(a=>a.receipts.length===1&&a.sourceBindings.length===2));
 assert.equal(reports.listResearchReports(ui.local).length,0);assert.equal(reports.readWorkingResearchReport(ui.session).report.id,ui.held.id,'starting a new draft never erases the previous unresolved recovery');
 const narrative=nodes(tree,n=>n.type==='textarea');assert.equal(narrative[1].props.value,'');assert.equal(narrative[2].props.value,'');assert.match(text(tree),/Recover unsaved work/);
});

test('actual Source Desk group changes keep failed Mammalia reads separate from successful Aves and retain correct taxonomy clocks',async t=>{
 const env=environment('https://kfm.test/data-library?show=outside&study=species&kingdom=birds'),requests=[];
 const h=await componentHarness('app/labs/source-records/source-records.jsx',{
  'next/link':{default:'a'},'../../living-welcome/stories/registry.mjs':registry,'../source-studies.mjs':studies,'../record-catalog.mjs':catalog,'../source-overviews.mjs':overviews,'../literature-context.mjs':literature,'../source-analysis.mjs':analysis,'../record-figures.jsx':figures,'../research-reports.mjs':reports,
  './read-model.mjs':{...reads,loadResearchRead(study,options){return new Promise((resolve,reject)=>requests.push({study,...options,resolve,reject}));}},'./view-history.mjs':history,'../record-research.css':{},
 },{window:env.window,URLSearchParams,crypto:globalThis.crypto});t.after(()=>h.dispose());
 const draw=()=>{const tree=h.render(h.exports.default);h.commit();return tree;};const flush=async()=>{let tree;for(let i=0;i<3;i++){tree=draw();await settle();}return tree;};
 let tree=await flush();const picker=()=>findNode(tree,n=>n.type==='select'&&n.props['aria-label']==='Biodiversity group');
 assert.equal(picker().props.value,'birds');assert.equal(requests[0].selection,'birds');
 const reply=projectSpecies({limit:0,count:21,results:[],facets:[{field:'YEAR',counts:Array.from({length:6},(_,i)=>({name:String(2020+i),count:i+1}))}]},{study:'species',kingdom:'birds'},'2026-12-08T16:35:00.000Z');requests[0].resolve(reply);tree=await flush();
 assert.equal(findNode(tree,n=>n.props?.['data-source-context']==='current')!==undefined,true);
 picker().props.onChange({target:{value:'mammals'}});tree=await flush();assert.equal(requests[1].selection,'mammals');assert.equal(env.window.location.search,'?show=outside&study=species&kingdom=mammals');
 assert.equal(findNode(tree,n=>n.props?.['data-source-context']),undefined,'a new group never borrows a previous group’s loaded values');
 requests[1].reject(Error('The selected provider read failed.'));tree=await flush();assert.match(text(tree),/Source temporarily unavailable/);assert.equal(findNode(tree,n=>n.props?.['data-source-context']),undefined);
 const context=findNode(tree,n=>n.props?.overview);assert.equal(context.props.overview.selection,'mammals');assert.match(text(tree),/Mammals \(Mammalia\).*taxonomic class/);
 picker().props.onChange({target:{value:'birds'}});tree=await flush();assert.equal(findNode(tree,n=>n.props?.['data-source-context']==='last-successful')!==undefined,true,'only the exact Aves receipt can be reused on return');
 const taxonomy=overviews.getStudyOverview('species','birds').taxonomy,detail=h.render(h.exports.TaxonomyDetails,{taxonomy});assert.match(text(detail),/Taxonomy interpreted/);assert.ok(text(detail).includes(taxonomy.lastInterpreted));assert.ok(text(detail).includes(taxonomy.retrievedAt));assert.match(text(detail),/not observation freshness/);assert.equal(findNode(detail,n=>n.type==='a').props.href,taxonomy.sourceUrl);
});
