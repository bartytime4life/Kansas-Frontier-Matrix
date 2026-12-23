import {createHash} from 'node:crypto';
import {BIODIVERSITY_LENSES,SPECIES_KINGDOMS,archiveStudy} from '../../app/labs/source-studies.mjs';
import {buildStudyFigures} from '../../app/labs/source-analysis.mjs';
import {gbifQuery,projectSpecies} from '../../server/record-research.mjs';

const digest=v=>createHash('sha256').update(typeof v==='string'?v:JSON.stringify(v)).digest('hex');
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
export const GBIF_BACKBONE='d7dddbf4-2cf0-4f39-9b2a-bb099caae36c';
export const taxonomyURL=selection=>`https://api.gbif.org/v1/species/${SPECIES_KINGDOMS[selection].key}`;
function read(c,url,capturedAt){
 if(!object(c)||c.url!==url||!date(c.retrievedAt)||Date.parse(c.retrievedAt)>Date.parse(capturedAt)||typeof c.raw!=='string'||Buffer.byteLength(c.raw)>100000||digest(c.raw)!==c.sha256)throw Error('Invalid biodiversity response receipt.');
 return JSON.parse(c.raw);
}
/** Add only three independently scoped public class aggregates. Older retained
 * selections keep their own values, clocks and hashes; no source is re-dated. */
export function expandBiodiversityOverviews(existing,capture){
 if(existing?.format!=='kfm-public-source-overviews-v1'||!object(existing.entries))throw Error('Invalid existing overview library.');
 for(const value of Object.values(existing.entries)){
  const {overviewSha256,...record}=value;
  if(digest(record)!==overviewSha256)throw Error('Existing source context fingerprint mismatch.');
 }
 if(capture?.format!=='kfm-biodiversity-capture-v1'||!date(capture.capturedAt)||!object(capture.reads)||Object.keys(capture.reads).length!==3||!BIODIVERSITY_LENSES.every(s=>Object.hasOwn(capture.reads,s)))throw Error('Expected the three fixed biodiversity captures.');
 const entries={...existing.entries};
 for(const selection of BIODIVERSITY_LENSES){
  const group=SPECIES_KINGDOMS[selection],c=capture.reads[selection],aggregate=read(c.aggregate,gbifQuery(selection),capture.capturedAt),taxon=read(c.taxonomy,taxonomyURL(selection),capture.capturedAt);
  if(taxon.key!==group.key||taxon.nubKey!==group.key||taxon.scientificName!==group.scientificName||taxon.rank!==group.rank||taxon.classKey!==group.key||taxon.kingdomKey!==1||taxon.kingdom!=='Animalia'||taxon.taxonomicStatus!=='ACCEPTED'||taxon.datasetKey!==GBIF_BACKBONE||!date(taxon.lastInterpreted))throw Error('GBIF Backbone class identity mismatch.');
  const reply=projectSpecies(aggregate,{kingdom:selection},c.aggregate.retrievedAt),rows=reply.rows;
  if(rows.some(r=>r.count===null)||rows.reduce((n,r)=>n+r.count,0)!==reply.total)throw Error('Biodiversity facets do not fully reconcile.');
  const bindings=[{label:'GBIF annual aggregate response',url:c.aggregate.url,sha256:c.aggregate.sha256,retrievedAt:c.aggregate.retrievedAt},{label:`GBIF Backbone class identity · ${group.scientificName}`,url:c.taxonomy.url,sha256:c.taxonomy.sha256,retrievedAt:c.taxonomy.retrievedAt}];
  const record={study:'species',selection,provider:archiveStudy('species').provider,sourceUrl:c.aggregate.url,retrievedAt:c.aggregate.retrievedAt,capturedAt:capture.capturedAt,
   scope:`${reply.scope} Six annual counts reconcile to ${reply.total.toLocaleString('en-US')} indexed occurrence records. This is a literal provider state label, not a coordinate-clipped Kansas inventory.`,note:archiveStudy('species').note,
   readings:[{url:c.aggregate.url,capturedAt:capture.capturedAt,retrievedAt:c.aggregate.retrievedAt,cacheState:'provider-read',sourceRowCount:6,selected:6,sourceHashes:[c.aggregate.sha256],safeProjectionSha256:digest(rows)}],
   charts:buildStudyFigures('species',rows,selection),primaryChartId:'years',sourceHashes:bindings.map(b=>b.sha256),sourceBindings:bindings,
   taxonomy:{key:group.key,scientificName:group.scientificName,rank:group.rank,kingdom:'Animalia',datasetKey:GBIF_BACKBONE,lastInterpreted:taxon.lastInterpreted,sourceUrl:c.taxonomy.url,retrievedAt:c.taxonomy.retrievedAt,sourceSha256:c.taxonomy.sha256}};
  entries['species:'+selection]={...record,overviewSha256:digest(record)};
 }
 return {format:existing.format,entries};
}
