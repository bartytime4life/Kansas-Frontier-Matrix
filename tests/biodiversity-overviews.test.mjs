import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import artifact from '../app/labs/source-overviews.json' with {type:'json'};
import {BIODIVERSITY_LENSES,SPECIES_KINGDOMS,sourceStudyHref} from '../app/labs/source-studies.mjs';
import {buildStudyFigures} from '../app/labs/source-analysis.mjs';
import {getStudyOverview,overviewChart} from '../app/labs/source-overviews.mjs';
import {newBiodiversityReport,startBiodiversityReport,listResearchReports,researchReportHTML,researchReportJSON,readResearchReportBackup} from '../app/labs/research-reports.mjs';
import {gbifQuery,parseRecordResearchQuery,createResearchRecordsReader,projectSpecies} from '../server/record-research.mjs';
import {expandBiodiversityOverviews,taxonomyURL,GBIF_BACKBONE} from '../scripts/lib/biodiversity-overviews.mjs';
const stamp='2026-12-08T16:30:00Z',hash=v=>createHash('sha256').update(typeof v==='string'?v:JSON.stringify(v)).digest('hex');
const raw=(url,body)=>{const text=JSON.stringify(body);return {url,retrievedAt:stamp,raw:text,sha256:hash(text)};};
const aggregate=()=>({limit:0,results:[],count:21,facets:[{field:'YEAR',counts:Array.from({length:6},(_,i)=>({name:String(2020+i),count:i+1}))}]});
function capture(){return {format:'kfm-biodiversity-capture-v1',capturedAt:stamp,reads:Object.fromEntries(BIODIVERSITY_LENSES.map(selection=>{const g=SPECIES_KINGDOMS[selection];return [selection,{aggregate:raw(gbifQuery(selection),aggregate()),taxonomy:raw(taxonomyURL(selection),{key:g.key,nubKey:g.key,classKey:g.key,scientificName:g.scientificName,rank:g.rank,kingdomKey:1,kingdom:'Animalia',taxonomicStatus:'ACCEPTED',datasetKey:GBIF_BACKBONE,lastInterpreted:'2023-08-22T00:00:00Z'})}];}))};}
test('three public class figures retain real annual values, taxonomy identities and independent response receipts',()=>{
 const totals={birds:4715043,mammals:18213,insects:97002};
 for(const selection of BIODIVERSITY_LENSES){
  const group=SPECIES_KINGDOMS[selection],o=getStudyOverview('species',selection),chart=overviewChart(o),rows=chart.values.map(p=>({year:Number(p.label),count:p.value}));
  assert.equal(chart.values.reduce((n,p)=>n+p.value,0),totals[selection]);assert.deepEqual(rows.map(r=>r.year),[2020,2021,2022,2023,2024,2025]);
  assert.equal(o.taxonomy.key,group.key);assert.equal(o.taxonomy.rank,'CLASS');assert.equal(o.taxonomy.datasetKey,GBIF_BACKBONE);assert.equal(o.taxonomy.sourceUrl,taxonomyURL(selection));
  assert.ok(Date.parse(o.taxonomy.lastInterpreted)<Date.parse(o.taxonomy.retrievedAt));assert.equal(o.readings[0].url,gbifQuery(selection));assert.equal(o.readings[0].safeProjectionSha256,hash(rows));
  assert.equal(o.sourceBindings.length,2);assert.ok(o.sourceBindings.every(b=>o.sourceHashes.includes(b.sha256)));assert.match(chart.label,new RegExp(group.scientificName));assert.match(o.note,/not counts of organisms/);
 }
});
test('additive derivation verifies raw bytes, taxonomy and complete facets, preserving older independent contexts',()=>{
 const c=capture(),next=expandBiodiversityOverviews(artifact,c);
 for(const[key,value]of Object.entries(artifact.entries))if(!BIODIVERSITY_LENSES.some(s=>key==='species:'+s))assert.deepEqual(next.entries[key],value,key);
 assert.deepEqual(expandBiodiversityOverviews(next,c),next,'repeated derivation is deterministic');
 for(const mutation of [
  x=>x.reads.birds.aggregate.raw+=' ',
  x=>x.reads.birds.aggregate.url+='&decimalLatitude=38',
  x=>{const b=JSON.parse(x.reads.birds.taxonomy.raw);b.key=359;x.reads.birds.taxonomy=raw(taxonomyURL('birds'),b);},
  x=>{const b=aggregate();b.count++;x.reads.mammals.aggregate=raw(gbifQuery('mammals'),b);},
  x=>{const b=aggregate();b.results=[{decimalLatitude:38}];x.reads.insects.aggregate=raw(gbifQuery('insects'),b);},
  x=>x.reads.birds.taxonomy.retrievedAt='2027-01-01T00:00:00Z',
 ]){const bad=capture();mutation(bad);assert.throws(()=>expandBiodiversityOverviews(artifact,bad));}
 const invalid=structuredClone(artifact);invalid.entries['species:plants'].scope+=' changed';assert.throws(()=>expandBiodiversityOverviews(invalid,c),/fingerprint/);
});
test('fixed classes preserve legacy routes, native year/count charts and missing versus zero semantics',()=>{
 for(const selection of BIODIVERSITY_LENSES){
  assert.deepEqual(parseRecordResearchQuery('?study=species&kingdom='+selection),{study:'species',kingdom:selection});assert.equal(sourceStudyHref('species',selection),'/labs/source-records?study=species&kingdom='+selection);
  const url=new URL(gbifQuery(selection));assert.equal(url.searchParams.get('taxonKey'),String(SPECIES_KINGDOMS[selection].key));assert.equal(url.searchParams.get('limit'),'0');assert.equal(url.searchParams.get('country'),'US');assert.equal(url.searchParams.get('stateProvince'),'Kansas');
  const a={limit:0,results:[],count:3,facets:[{field:'YEAR',counts:[{name:'2023',count:2}]}]},reply=projectSpecies(a,{kingdom:selection},stamp);
  assert.equal(reply.rows[0].count,null);assert.match(buildStudyFigures('species',reply.rows,selection)[0].label,new RegExp(SPECIES_KINGDOMS[selection].scientificName));assert.match(reply.scope,/GBIF Backbone taxon/);
  assert.equal(projectSpecies({...a,count:2},{kingdom:selection},stamp).rows[0].count,0);
 }
 assert.equal(parseRecordResearchQuery('?study=species&kingdom=birds&taxonKey=99'),null);assert.equal(parseRecordResearchQuery('?study=species&kingdom=raptors'),null);
});
test('provider cache and failure state cannot substitute a successful different class read',async()=>{
 const seen=[],reader=createResearchRecordsReader({archiveRead:async()=>{throw Error('not archive');},clock:()=>new Date(stamp),fetcher:async url=>{const u=new URL(url);seen.push(u);return u.searchParams.get('taxonKey')==='359'?new Response('unavailable',{status:503}):Response.json(aggregate());}});
 const read=s=>reader(new Request('https://kansasfrontiermatrix.com/api/research-records?study=species&kingdom='+s));
 const birds=await(await read('birds')).json();assert.equal(birds.selection,'birds');assert.equal((await read('mammals')).status,503);const insects=await(await read('insects')).json();assert.equal(insects.selection,'insects');assert.notEqual(birds.projectionSha256,insects.projectionSha256);
 assert.deepEqual(seen.map(u=>u.searchParams.get('taxonKey')),['212','359','216']);
});
test('three-group report preserves separate figures, taxonomy bindings, exact values and browser-local save behavior',()=>{
 const report=newBiodiversityReport();assert.equal(report.attachments.length,3);assert.equal(report.observations,'');assert.equal(report.interpretation,'');assert.match(report.limitations,/independent retained reads/);
 for(const[at,selection]of BIODIVERSITY_LENSES.entries()){const a=report.attachments[at],o=getStudyOverview('species',selection);assert.equal(a.projectionSha256,o.overviewSha256);assert.equal(a.labUrl,sourceStudyHref('species',selection));assert.deepEqual(a.sourceBindings,o.sourceBindings);assert.deepEqual(a.chart.values,overviewChart(o).values);}
 const json=researchReportJSON(report),html=researchReportHTML(report);assert.deepEqual(readResearchReportBackup(json).attachments,report.attachments);for(const selection of BIODIVERSITY_LENSES){const o=getStudyOverview('species',selection);assert.ok(html.includes(o.taxonomy.sourceUrl));assert.ok(html.includes(o.taxonomy.sourceSha256));assert.ok(html.includes(o.overviewSha256));}
 const memory=new Map(),storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)};assert.match(startBiodiversityReport(storage),/^\/labs\/reports\?id=/);assert.equal(listResearchReports(storage)[0].attachments.length,3);
 assert.throws(()=>startBiodiversityReport({getItem:()=>null,setItem:()=>{throw Error('storage unavailable');}}),/storage unavailable/);
});
