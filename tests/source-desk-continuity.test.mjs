import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceLocation, sourceLocationHref, initialSourceView, advanceSourceView, previousSourceView, sourceHistoryState, createSourceViewJournal, SOURCE_VIEW_HISTORY_KEY } from '../app/labs/source-records/view-history.mjs';
import { SOURCE_STUDIES } from '../app/labs/source-studies.mjs';
import { buildStudyFigures, buildSourceViewFigures, nassReportedValue } from '../app/labs/source-analysis.mjs';
import { filterResearchRows, sourceViewSummary, researchRowsCsv } from '../app/labs/source-records/read-model.mjs';
import { captureRecordAttachment, newResearchReport, researchReportJSON, researchReportHTML, researchReportMarkdown } from '../app/labs/research-reports.mjs';
import { projectArchivePage } from '../server/record-research.mjs';

test('source-desk history binds the exact study, selection, index and page without serializing controls or cursors in browser history',()=>{
 const location=sourceLocation('?study=harvest'),first=initialSourceView(location),cursor='["qa-import-identity",20]',second={...advanceSourceView(first,cursor),filter:'private research filter',chartId:'units',contextChartId:'groups'};
 const journal=createSourceViewJournal();journal.remember('first',first);journal.remember('second',second);
 const state=sourceHistoryState({framework:'preserved'},'second');assert.deepEqual(state,{framework:'preserved',[SOURCE_VIEW_HISTORY_KEY]:'second'});assert.doesNotMatch(JSON.stringify(state),/private research|qa-import/);
 assert.equal(sourceLocationHref(location),'/labs/source-records?study=harvest');assert.deepEqual(journal.restore('first',location),first);assert.deepEqual(journal.restore('second',location),second);
 const restored=journal.restore('second',location);restored.cursors.push('not a stored cursor');restored.location.study='other';assert.deepEqual(journal.restore('second',location),second,'stored entry is isolated from later mutable state');
 assert.equal(journal.restore('second',sourceLocation('?study=deep-time-column')),null);
 assert.equal(advanceSourceView(second,cursor),null,'a repeating page cursor cannot create a loop');assert.deepEqual(previousSourceView(second).cursors,[null]);assert.deepEqual(previousSourceView(second,true).cursors,[null]);assert.equal(previousSourceView(first),null);
});

test('history restores only a matching fixed selection, bounds retained entries, and refuses cyclic or oversized page chains',()=>{
 const loc=sourceLocation('?study=research-literature&topic=water&index=crossref'),journal=createSourceViewJournal();
 assert.deepEqual(loc,{study:'research-literature',selection:'water',index:'crossref'});assert.equal(sourceLocation('?study=research-literature&topic=water&topic=fossils&index=crossref&index=auto').selection,'prairie');assert.equal(sourceLocation('?study=research-literature&index=constructor').index,'auto');assert.equal(sourceLocation('?study=__proto__').study,null);
 journal.remember('literature',initialSourceView(loc));assert.equal(journal.restore('literature',sourceLocation('?study=research-literature&topic=water&index=europe-pmc')),null);assert.equal(journal.restore('literature',sourceLocation('?study=research-literature&topic=fossils&index=crossref')),null);assert.equal(advanceSourceView(initialSourceView(loc),'abc'),null);
 const archive=initialSourceView(sourceLocation('?study=harvest'));assert.equal(advanceSourceView(archive,'x'.repeat(1201)),null);
 for(let i=0;i<17;i++)journal.remember(String(i),archive);assert.equal(journal.restore('0',archive.location),null);assert.ok(journal.restore('16',archive.location));
 journal.remember('deep',{...archive,cursors:[null,...Array.from({length:256},(_,i)=>String(i))]});assert.equal(journal.restore('deep',archive.location),null);
});

const crop=(commodity,statistic,unit,level,value,county='NESS',year=2000)=>({commodity_desc:commodity,statisticcat_desc:statistic,unit_desc:unit,agg_level_desc:level,value,county_name:county,year});
const crops=[crop('SORGHUM','AREA HARVESTED','ACRES','COUNTY','36,000'),crop('SORGHUM','AREA HARVESTED','ACRES','COUNTY','0','SHERIDAN'),crop('SORGHUM','AREA HARVESTED','ACRES','COUNTY','(D)','FRANKLIN'),crop('SORGHUM','AREA HARVESTED','OPERATIONS','COUNTY','51'),crop('SORGHUM','AREA HARVESTED','ACRES','STATE','1,000',null),crop('SORGHUM','YIELD','BU / ACRE','COUNTY','42.5'),crop('HAY','YIELD','TONS / ACRE','COUNTY','2.4'),crop('SORGHUM','AREA HARVESTED',null,'COUNTY','100')];

test('native agricultural value charts preserve comma-grouped quantities, reported zero, source codes and distinct statistical contexts',()=>{
 for(const [raw,n] of [['1,458,000',1458000],['36,000',36000],['0',0],['2.4',2.4],['-1,000.5',-1000.5],['(D)',null],['(Z)',null],['(NA)',null],['3,60',null],['1,00,000',null],['',null],['9e5',null],['9007199254740992',null],[undefined,null]])assert.equal(nassReportedValue(raw),n,String(raw));
 const figures=buildSourceViewFigures('harvest',crops),native=figures.filter(c=>c.id.startsWith('harvest-values:'));
 assert.equal(native.length,5);const acres=native.find(c=>c.label.includes('ACRES · COUNTY')&&c.label.includes('AREA HARVESTED'));
 assert.equal(figures[0],acres,'the most represented native value context is the initial figure, not the count of records');
 assert.deepEqual(acres.values.map(p=>p.value),[36000,0,null]);assert.equal(acres.unit,'ACRES');assert.match(acres.method,/no total, mean/);assert.match(acres.method,/disclosure\/rounding codes/);
 assert.deepEqual(native.find(c=>c.label.includes('OPERATIONS')).values.map(p=>p.value),[51]);assert.deepEqual(native.find(c=>c.label.includes('ACRES · STATE')).values.map(p=>p.value),[1000]);
 assert.ok(buildStudyFigures('harvest',crops).every(c=>!c.id.startsWith('harvest-values:')),'dated retained figure reproduction is unchanged');assert.equal(buildSourceViewFigures('harvest',[crops[2]]).filter(c=>c.id.startsWith('harvest-values:')).length,0);
});

test('source view denominators, field coverage, page position and exact value figure survive CSV and report export without cursor disclosure',()=>{
 const collection=SOURCE_STUDIES.harvest.collection,stamp='2026-12-08T02:00:00Z',cursor='["qa-import-identity",20]';
 const reply=projectArchivePage({dataset:'recovered-observations',collection,query:{collection,after:JSON.parse(cursor),limit:20},count:crops.length,total:null,rows:crops.map(values=>({values})),hasMore:true,nextCursor:'["qa-import-identity",40]',generatedAt:stamp,cache:'live'},{study:'harvest',after:cursor});
 const visible=filterResearchRows(reply.rows,'sorghum area harvested acres county'),figure=buildSourceViewFigures('harvest',visible).find(c=>c.id.startsWith('harvest-values:'));
 const summary=sourceViewSummary(reply,visible,SOURCE_STUDIES.harvest,{page:2,filter:'sorghum area harvested acres county',chart:figure});assert.equal(summary.archivePage,2);assert.equal(summary.returnedPositions,8);assert.equal(summary.qualifiedRows,8);assert.equal(summary.displayedRows,3);assert.equal(summary.fieldCoverage.find(c=>c.field==='value').supplied,3,'zero and a reported suppression code are supplied fields, not necessarily quantified');
 const full=sourceViewSummary(reply,reply.rows,SOURCE_STUDIES.harvest);assert.equal(full.fieldCoverage.find(c=>c.field==='county_name').notSupplied,1);assert.equal(full.fieldCoverage.find(c=>c.field==='unit_desc').notSupplied,1);
 const attachment=captureRecordAttachment('harvest',reply,visible,summary.filter,figure.id,'last-successful',2);assert.equal(attachment.view.settings.archivePage,2);assert.equal(attachment.view.settings.displayedRows,3);assert.equal(attachment.view.settings.figure,figure.label);assert.equal(attachment.projectionSha256,reply.projectionSha256);assert.deepEqual(attachment.chart.values.map(p=>p.value),[36000,0,null]);assert.equal(attachment.table.rows.at(-1).at(-1),'(D)');assert.equal(attachment.labUrl,'/labs/source-records?study=harvest');assert.match(attachment.view.description,/initial page/);
 const report=newResearchReport(attachment),html=researchReportHTML(report),json=researchReportJSON(report),md=researchReportMarkdown(report),csv=researchRowsCsv(reply,visible,SOURCE_STUDIES.harvest,'last-successful',summary);
 assert.match(html,/Open study for a new read/);assert.match(md,/Loaded archive page 2/);assert.match(csv,/Qualified rows before filter/);assert.match(csv,/"36,000"/);assert.match(csv,/"\(D\)"/);assert.equal(JSON.parse(json).report.attachments[0].view.settings.archivePage,2);
 for(const exported of [html,json,md,csv])assert.doesNotMatch(exported,/qa-import-identity/);
});
