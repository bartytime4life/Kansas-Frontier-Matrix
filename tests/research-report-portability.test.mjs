import test from 'node:test';
import assert from 'node:assert/strict';
import {
 REPORT_IMPORT_BYTES,previewAttachment,sourceOverviewAttachment,newResearchReport,validateReport,
 saveResearchReport,listResearchReports,addReportAttachment,moveReportAttachment,readResearchReportBackup,
 restoreResearchReportBackup,rememberWorkingResearchReport,readWorkingResearchReport,clearWorkingResearchReport,
 recoverWorkingResearchReport,researchReportHTML,researchReportJSON,researchReportMarkdown,
} from '../app/labs/research-reports.mjs';
import {renderReportChart} from '../app/labs/research-report-visuals.mjs';

function storage(){const values=new Map();return {values,getItem:key=>values.get(key)??null,setItem:(key,v)=>values.set(key,v),removeItem:key=>values.delete(key)};}
function sample(){const climate=previewAttachment('climate-stripes'),fossil=sourceOverviewAttachment('fossil-period','permian','age');return {...addReportAttachment(newResearchReport(climate),fossil),title:'Kansas source-linked study',question:'What can the reported values support?',observations:'A dated review of different source contexts.',interpretation:'Keep temperature and fossil ages separate.',limitations:'The source selections are bounded.'};}

test('a downloaded KFM JSON report round-trips as a separate unsaved draft without changing source receipts',()=>{
 const original=sample(),parsed=readResearchReportBackup(researchReportJSON(original));assert.deepEqual(parsed,validateReport(original));
 const restored=restoreResearchReportBackup(parsed);assert.notEqual(restored.id,original.id);assert.equal(restored.title,original.title);assert.equal(restored.question,original.question);assert.deepEqual(restored.attachments,original.attachments);assert.equal(restored.importReceipt.originalCreatedAt,original.createdAt);assert.equal(restored.importReceipt.originalUpdatedAt,original.updatedAt);
 const local=storage(),savedOriginal=saveResearchReport(original,local,null),savedCopy=saveResearchReport(restored,local,null);assert.equal(listResearchReports(local).length,2);assert.deepEqual(listResearchReports(local).find(r=>r.id===savedOriginal.id),savedOriginal);assert.deepEqual(savedCopy.attachments,savedOriginal.attachments);
 assert.throws(()=>saveResearchReport({...savedOriginal,title:'Should not overwrite'},local,null),/already uses this identifier/);assert.equal(listResearchReports(local).find(r=>r.id===savedOriginal.id).title,original.title);
 const exported=researchReportHTML(savedCopy);assert.match(exported,/Imported local draft/);assert.match(exported,/not independently reverified/);assert.match(researchReportMarkdown(savedCopy),/Imported local draft/);assert.deepEqual(readResearchReportBackup(researchReportJSON(savedCopy)).importReceipt,savedCopy.importReceipt);
});

test('backup import rejects oversized, unsupported and invalid source structures before persistence',()=>{
 const original=sample(),wrap=report=>JSON.stringify({format:'kfm-research-reports-v1',status:'personal-draft-not-published',report});
 for(const bad of ['not JSON','{}',JSON.stringify({format:'kfm-research-reports-v1',status:'published',report:original}),wrap({...original,attachments:[{...original.attachments[0],labUrl:'/arbitrary-route'}]}),wrap({...original,attachments:[{...original.attachments[0],sourceUrl:'javascript:invalid'}]}),wrap({...original,importReceipt:{importedAt:'not a date'}})])assert.throws(()=>readResearchReportBackup(bad),/not a supported KFM research report backup/);
 assert.throws(()=>readResearchReportBackup(' '.repeat(REPORT_IMPORT_BYTES+1)),/no larger than 2 MB/);
});

test('tab-local working copies recover the exact unsaved narrative and preserve a matching saved baseline',()=>{
 const local=storage(),session=storage(),saved=saveResearchReport(sample(),local,null),edited={...saved,title:'Unsaved changed title',observations:'Unsaved observation'};
 const receipt=rememberWorkingResearchReport(edited,saved,session),held=readWorkingResearchReport(session);assert.equal(held.capturedAt,receipt.capturedAt);assert.equal(held.baseUpdatedAt,saved.updatedAt);assert.deepEqual(held.report,validateReport(edited));assert.equal(listResearchReports(local)[0].title,saved.title);
 const reopened=recoverWorkingResearchReport(held,listResearchReports(local));assert.equal(reopened.copied,false);assert.equal(reopened.draft.id,saved.id);assert.equal(reopened.baseline.updatedAt,saved.updatedAt);assert.equal(reopened.draft.observations,'Unsaved observation');
 const committed=saveResearchReport(reopened.draft,local,reopened.baseline.updatedAt);clearWorkingResearchReport(committed.id,session);assert.equal(readWorkingResearchReport(session),null);assert.equal(listResearchReports(local)[0].title,'Unsaved changed title');
});

test('conflicted or deleted originals recover as new drafts; unrelated and unreadable recovery slots are not overwritten',()=>{
 const local=storage(),session=storage(),saved=saveResearchReport(sample(),local,null),edited={...saved,title:'Working title'};rememberWorkingResearchReport(edited,saved,session);
 const newer=saveResearchReport({...saved,title:'Other tab saved title'},local,saved.updatedAt),held=readWorkingResearchReport(session),restored=recoverWorkingResearchReport(held,listResearchReports(local));
 assert.equal(restored.copied,true);assert.notEqual(restored.draft.id,saved.id);assert.equal(restored.baseline,null);assert.deepEqual(restored.draft.attachments,saved.attachments);assert.equal(listResearchReports(local)[0].title,newer.title);
 assert.throws(()=>rememberWorkingResearchReport(newResearchReport(null,'Another draft'),null,session),/Another unsaved working copy/);
 clearWorkingResearchReport('unrelated-id',session);assert.equal(readWorkingResearchReport(session).report.id,saved.id);
 rememberWorkingResearchReport(restored.draft,null,session,held.report.id);assert.equal(readWorkingResearchReport(session).report.id,restored.draft.id);
 const recoveredDeleted=recoverWorkingResearchReport(held,[]);assert.equal(recoveredDeleted.copied,true);assert.notEqual(recoveredDeleted.draft.id,saved.id);
 const key=[...session.values.keys()][0];session.setItem(key,'corrupt');assert.throws(()=>rememberWorkingResearchReport(restored.draft,null,session),/unreadable and has not been changed/);assert.equal(session.getItem(key),'corrupt');
});

test('a new unsaved draft is recoverable without creating a saved copy, and section reordering preserves receipts',()=>{
 const session=storage(),draft=sample();rememberWorkingResearchReport(draft,null,session);const restored=recoverWorkingResearchReport(readWorkingResearchReport(session),[]);assert.equal(restored.draft.id,draft.id);assert.equal(restored.baseline,null);
 const first=draft.attachments[0],second=draft.attachments[1],moved=moveReportAttachment(draft,second.id,-1);assert.deepEqual(moved.attachments,[second,first]);assert.deepEqual(draft.attachments,[first,second]);assert.deepEqual(moveReportAttachment(moved,second.id,-1),moved);assert.throws(()=>moveReportAttachment(draft,'missing',1));assert.throws(()=>moveReportAttachment(draft,first.id,2));
 const html=researchReportHTML(moved);assert.ok(html.indexOf('href="#source-1"')<html.indexOf('href="#source-2"'));assert.ok(html.indexOf(second.title)<html.indexOf(first.title));assert.deepEqual(JSON.parse(researchReportJSON(moved)).report.attachments.map(a=>a.id),[second.id,first.id]);
});

const chart=(kind,values,label='Source figure')=>({kind,label,unit:'native units',values});
const markCount=(html,mark)=>(html.match(new RegExp(`data-mark="${mark}"`,'g'))||[]).length;
test('static signed bar figures distinguish a reported zero from a missing position and show numeric axes',()=>{
 const html=renderReportChart(chart('bars',[{label:'Category A',value:-5},{label:'Category B',value:0},{label:'Category C',value:null},{label:'Category D',value:10}]));
 assert.equal(markCount(html,'bar'),2);assert.equal(markCount(html,'zero'),1);assert.match(html,/>0<\/text>/);assert.match(html,/>-5<\/text>/);assert.match(html,/>10<\/text>/);assert.match(html,/Not supplied/);assert.match(html,/3 reported · 1 missing/);assert.match(html,/Exact plotted values/);
});

test('static line figures preserve null gaps, constant values and extreme finite coordinates',()=>{
 const html=renderReportChart(chart('line',[{label:'2020',value:7},{label:'2021',value:null},{label:'2022',value:7},{label:'2023',value:7}]));
 assert.equal(markCount(html,'point'),3);const path=html.match(/data-mark="series" d="([^"]+)"/)[1];assert.equal((path.match(/M/g)||[]).length,2);assert.equal((path.match(/L/g)||[]).length,1);
 const ys=[...html.matchAll(/data-mark="point" cx="[^"]+" cy="([^"]+)"/g)].map(m=>Number(m[1]));assert.equal(new Set(ys).size,1);assert.ok(ys[0]>24&&ys[0]<204);assert.match(html,/Missing positions break the line/);
 const extreme=renderReportChart(chart('line',[{label:'A',value:-Number.MAX_VALUE},{label:'B',value:0},{label:'C',value:Number.MAX_VALUE}]));assert.doesNotMatch(extreme,/="(?:NaN|Infinity|-Infinity)"|[ML](?:NaN|Infinity)/);assert.equal(markCount(extreme,'point'),3);
});

test('constant climate stripes are neutral, missing stripes stay blank and range bounds preserve the age direction',()=>{
 const stripes=renderReportChart(chart('stripes',[{label:'2020',value:8},{label:'2021',value:null},{label:'2022',value:8}]));assert.equal(markCount(stripes,'stripe'),2);assert.equal((stripes.match(/fill="rgb\(224,232,227\)"/g)||[]).length,2);assert.match(stripes,/Constant reported value/);assert.match(stripes,/blank positions are missing/);
 const range=renderReportChart(chart('range',[{label:'Source A',value:250,high:300},{label:'Source B',value:240,high:240}]));assert.match(range,/OLDER \/ UPPER/);assert.match(range,/YOUNGER \/ LOWER/);assert.match(range,/Older \/ upper/);assert.match(range,/<td>250<\/td><td>300<\/td>/);assert.doesNotMatch(range,/="(?:NaN|Infinity)"/);
 const empty=renderReportChart(chart('bars',[{label:'Missing',value:null}]));assert.match(empty,/No quantified values/);assert.match(empty,/Not supplied/);assert.doesNotMatch(empty,/<svg/);
});

test('the print-ready report uses a self-contained navigable document with escaped labels and exact source tables',()=>{
 const report={...sample(),title:'<em>Personal draft</em>',question:'A <tag> in user text'},html=researchReportHTML(report);
 assert.match(html,/Content-Security-Policy/);assert.match(html,/aria-label="Report contents"/);assert.match(html,/id="narrative-question"/);assert.match(html,/id="source-1"/);assert.match(html,/id="source-2"/);assert.match(html,/Attached source sections/);assert.match(html,/&lt;em&gt;Personal draft&lt;\/em&gt;/);assert.doesNotMatch(html,/<script|<em>Personal draft<\/em>/);assert.match(html,/data-chart-kind="range"/);assert.match(html,/Exact plotted values/);assert.match(html,/Retained query receipts/);
});
