import test from 'node:test';
import assert from 'node:assert/strict';
import core from '../app/labs/pollen-core/pollen-core.json' with {type:'json'};
import {POLLEN_SOURCE,POLLEN_GROUPS,POLLEN_COUNT_METHOD,POLLEN_AGE_LIMIT,validatePollenCore,validatePollenCoreShape,pollenRows,pollenControls,pollenShare,pollenStats,pollenRound,pollenSelection,pollenCoreHref,pollenSelectionFromSearch,pollenCsv,pollenExportJSON} from '../app/labs/pollen-core/pollen-model.mjs';
import {preparePollenCore,parsePollenExtract} from '../scripts/prepare-pollen-core.mjs';
import {pollenCoreAttachment,newResearchReport,addReportAttachment,researchReportHTML,researchReportMarkdown,researchReportJSON,readResearchReportBackup,validateReport} from '../app/labs/research-reports.mjs';
import {RECORD_COUNTS,RECORD_FAMILIES,RECORD_SUPPORTING_TOOLS,recordRoute,matchesRecordFamily} from '../app/labs/record-catalog.mjs';
import {atlasScienceDirectory} from '../app/science/atlas-directory.mjs';

test('the real NOAA pollen projection retains exactly the reconciled broad counts and chronology, not raw site records',async()=>{
 assert.equal(await validatePollenCore(core),core);assert.equal(core.samples.length,100);assert.deepEqual(core.crossCheck,{levels:100,denominators:100,groupVectors:100,datingControls:6});
 assert.deepEqual(core.samples[0],{depthCm:218,modelAgeBp:0,counts:{trees:14,grass:18,artemisia:4,otherHerbs:330},denominator:366});
 assert.deepEqual(core.samples.at(-1),{depthCm:1919,modelAgeBp:29736,counts:{trees:9,grass:4,artemisia:8,otherHerbs:5},denominator:26});
 assert.equal(pollenRows(core,'upper').length,20);assert.equal(pollenRows(core,'upper').at(-1).depthCm,578);assert.equal(pollenRows(core,'upper').at(-1).modelAgeBp,10719);assert.equal(pollenRows(core,'lower')[0].depthCm,602);assert.equal(pollenRows(core,'lower')[0].modelAgeBp,23862);assert.equal(pollenRows(core,'lower').length,80);
 assert.equal(core.controls.filter(c=>c.usedInModel).length,5);assert.deepEqual(core.controls.find(c=>!c.usedInModel),{depthCm:1256,thicknessCm:64,ageBp:30220,sdOlder:810,sdYounger:740,usedInModel:false});
 for(const r of core.samples)assert.ok(Math.abs(POLLEN_GROUPS.reduce((sum,g)=>sum+pollenShare(r,g.id),0)-100)<1e-9);
 assert.doesNotMatch(JSON.stringify(core),/"(?:lat|lng|longitude|latitude|siteid|taxonid|labnumber|coordinates|geometry)"|DIC-3313|Tx-6737/);
 assert.match(POLLEN_COUNT_METHOD,/not plant cover/);assert.match(POLLEN_AGE_LIMIT,/old-carbon/);assert.match(POLLEN_AGE_LIMIT,/No interpolation across/);
});
test('the verified snapshot contract rejects edited counts, omitted levels, raw fields and changed dating support',async()=>{
 const changed=structuredClone(core);changed.samples[0].counts.trees++;changed.samples[0].counts.otherHerbs--;await assert.rejects(validatePollenCore(changed),/fingerprint/);
 for(const modify of [s=>s.samples.pop(),s=>{s.samples[0].denominator=0;},s=>{s.samples[0].latitude=0;},s=>{s.samples[1].depthCm=s.samples[0].depthCm;},s=>{s.controls.find(c=>!c.usedInModel).usedInModel=true;},s=>{s.extracts[0].url='https://example.invalid/not-source';}]){const s=structuredClone(core);modify(s);assert.throws(()=>validatePollenCoreShape(s),/Invalid retained pollen/);}
});
test('sample-level statistics independently match the checked source arithmetic without pooling depth or time',()=>{
 const all=pollenStats(core.samples),upper=pollenStats(pollenRows(core,'upper')),lower=pollenStats(pollenRows(core,'lower'));
 assert.equal(all.minimumCount,26);assert.equal(all.maximumCount,500);assert.equal(all.levels,100);
 // Independently recomputed as exact rational medians before rounding.
 const rounded=stats=>stats.groups.map(g=>pollenRound(g.median));assert.deepEqual(rounded(upper),[3.64,8.01,3.25,84.66]);assert.deepEqual(rounded(lower),[21.87,15.75,26.72,33.03]);assert.deepEqual(rounded(all),[19.52,14.04,25.16,35.28]);
 assert.equal(pollenShare({counts:{trees:0},denominator:5},'trees'),0);assert.equal(pollenShare({counts:{trees:0},denominator:0},'trees'),null);assert.equal(pollenShare(core.samples[0],'not-a-group'),null);
});
test('named pollen view controls and capture mismatch handling keep the route bounded',()=>{
 const selection={zone:'lower',group:'grass',depthCm:602,reportScope:'chronology'},settings={...selection,snapshotSha256:core.projectionSha256};const href=pollenCoreHref(settings);assert.equal(new URL(href,'https://kansasfrontiermatrix.com').pathname,'/labs/pollen-core');assert.deepEqual(pollenSelectionFromSearch(core,href.split('?')[1]),{selection,notice:''});
 assert.equal(pollenCoreHref({...settings,depthCm:578}),null);assert.equal(pollenCoreHref({...settings,group:'__proto__'}),null);assert.equal(pollenCoreHref({...settings,snapshotSha256:'not-a-hash'}),null);
 assert.equal(pollenSelection(core,{zone:'upper',depthCm:602}).depthCm,218);assert.equal(pollenSelectionFromSearch(core,'?zone=lower&depth=578').selection.depthCm,602);assert.match(pollenSelectionFromSearch(core,'?zone=lower&depth=578').notice,/not in this retained section/);assert.match(pollenSelectionFromSearch(core,href.split('?')[1].replace(core.projectionSha256,'a'.repeat(64))).notice,/linked capture differs/);
});
test('free CSV and JSON retain the selected levels, exact counts and whole snapshot receipt',async()=>{
 const selection={zone:'upper',group:'trees',depthCm:578,reportScope:'level'},csv=pollenCsv(core,selection);const lines=csv.split('\r\n');assert.equal(lines.length,21);assert.match(lines[0],/A\+B pollen denominator/);assert.match(lines.at(-1),/^"578","10719","337"/);assert.ok(lines.every((line,i)=>i===0||line.includes(core.projectionSha256)));
 const exported=JSON.parse(pollenExportJSON(core,selection));assert.deepEqual(exported.selection,selection);assert.equal(exported.snapshot.samples.length,100);assert.equal(await validatePollenCore(exported.snapshot),exported.snapshot);assert.equal(exported.status,'retained-provider-context-not-admitted');assert.doesNotMatch(csv+JSON.stringify(exported),/"latitude"|"longitude"|DIC-3313/);
});
test('all three scoped pollen report captures preserve source receipts and reopen the exact named view',()=>{
 const base={zone:'lower',group:'artemisia',depthCm:602,reportScope:'level'},level=pollenCoreAttachment(base),section=pollenCoreAttachment({...base,reportScope:'section'}),chron=pollenCoreAttachment({...base,reportScope:'chronology'}),row=core.samples.find(r=>r.depthCm===602);
 assert.equal(level.story,'ice-age-prairie');assert.deepEqual(level.table.rows.map(r=>r[1]),POLLEN_GROUPS.map(g=>row.counts[g.id]));assert.deepEqual(level.chart.values.map(v=>v.value),POLLEN_GROUPS.map(g=>pollenRound(pollenShare(row,g.id))));assert.equal(level.view.settings.denominator,225);assert.equal(level.view.settings.modelAgeBp,23862);
 assert.equal(section.table.rows.length,4);assert.equal(section.view.settings.levels,80);assert.match(section.chart.method,/Independent medians/);assert.match(section.scope,/need not sum/);
 assert.equal(chron.table.rows.length,pollenControls(core,'lower').length);const rejected=chron.chart.values.find(r=>r.label.includes('rejected'));assert.deepEqual(rejected,{label:'1256 cm · rejected',value:29480,high:31030});
 let report=newResearchReport(level);for(const a of [section,chron])report=addReportAttachment(report,a);
 for(const a of report.attachments){assert.equal(a.projectionSha256,core.projectionSha256);assert.equal(a.sourceUrl,POLLEN_SOURCE.rawUrl);assert.deepEqual(a.sourceHashes,core.extracts.map(e=>e.sha256));assert.match(a.sourceBindings[0].label,/inspected text extraction/);assert.equal(pollenCoreHref(a.view.settings),a.labUrl);assert.match(a.note,/not calibrated calendar dates/);}
 const html=researchReportHTML(report),md=researchReportMarkdown(report),json=researchReportJSON(report);assert.match(html,/Reported radiocarbon age/);assert.match(html,/1256 cm · rejected/);assert.match(html,/inspected text extraction SHA-256/);assert.match(md,/pollen-core\?zone=lower/);assert.deepEqual(readResearchReportBackup(json).attachments,report.attachments);
 assert.throws(()=>validateReport({...report,attachments:[{...level,labUrl:null}]}),/Unknown pollen report view/);assert.throws(()=>validateReport({...report,attachments:[{...level,labUrl:'/labs/source-records?study=ice-age-prairie'}]}),/Unknown pollen report view/);assert.throws(()=>validateReport({...report,attachments:[{...level,projectionSha256:'b'.repeat(64)}]}),/Unknown pollen report view/);
});

// Controlled schema fixture made from the public grouped counts, not the
// raw 90 taxon columns. The actual extracts are checked independently when
// generating the retained artifact.
function fixture(harmonized=false,alter=false){
 const n=harmonized?71:90,defs=[`1 Tree A Trees`,`2 ${harmonized?'Poaae.ud':'Poaae'} B Poaceae`,`3 Art B Artemisia`,'4 Herb B Other herbs',...Array.from({length:n-4},(_,i)=>`${i+5} anc${i} - Ancillary fixture field`)];
 const header=['# GPD ASCII Format',harmonized?'# 27 Mar 00':'# 23 Mar 00',harmonized?'# Counts - <Fossil 70> Pollen Types':'# Raw Counts - All Pollen Types','# Site name:      Cheyenne Bottoms','# Place:          USA:Kansas','# Top 218 cm of core was spoil deposits','# Radiocarbon dates:',...core.controls.map(c=>`# ${c.depthCm} ${c.thicknessCm} ${c.ageBp} ${c.sdOlder} ${c.sdYounger} ${c.usedInModel?'QA'+c.depthCm:'DIC-3313'} L fixture`),'# Dating notes: incorporation of old carbon; Fredlund rejects DIC-3313.','# Chron name: NAPD 1','# Unconformity at 588 cm',`${n} 100`,...defs];
 const rows=core.samples.flatMap((r,i)=>{const values=[r.counts.trees,r.counts.grass+(alter&&i===0?1:0),r.counts.artemisia,r.counts.otherHerbs,...Array(n-4).fill(0)];return [`${r.depthCm}, , ${r.modelAgeBp}`,...Array.from({length:Math.ceil(n/10)},(_,j)=>values.slice(j*10,j*10+10).map(v=>v.toFixed(1)).join(' '))];});return [...header,...rows,''].join('\n');
}
test('fixed GPD parser rejects shifted, incomplete or disagreeing extracts before producing a receipt',async()=>{
 const raw=fixture(),harm=fixture(true),made=preparePollenCore(raw,harm,core.capturedAt);assert.deepEqual(made.samples,core.samples);assert.deepEqual(made.controls,core.controls);await validatePollenCore(made);
 assert.throws(()=>preparePollenCore(raw,fixture(true,true),core.capturedAt),/projections disagree/);assert.throws(()=>parsePollenExtract(raw.replace('# Place:          USA:Kansas','# Place:          Other')),/Different source/);assert.throws(()=>parsePollenExtract(raw.replace('90 100','90 99')),/dimensions/);assert.throws(()=>parsePollenExtract(raw.trimEnd().slice(0,-4)),/Truncated|numeric/);
});
test('the pollen lab is one supporting tool, not a new home card or replacement of the original archive route',()=>{
 assert.equal(RECORD_COUNTS.instruments,34);assert.equal(RECORD_COUNTS.families,21);assert.equal(recordRoute('ice-age-prairie'),'/labs/source-records?study=ice-age-prairie');assert.equal(Object.values(RECORD_SUPPORTING_TOOLS).flat().filter(tool=>tool.id==='pollen-core').length,1);const family=RECORD_FAMILIES.find(f=>f.id==='ice-age-prairie');assert.equal(family.tools.length,1);assert.equal(family.tools[0].href,'/labs/pollen-core');assert.equal(matchesRecordFamily(family,{query:'Cheyenne Bottoms pollen'}),true);assert.equal(atlasScienceDirectory([]).filter(e=>e.href==='/labs/pollen-core').length,1);
});
