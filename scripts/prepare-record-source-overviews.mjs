// Derive bounded study figures from an operator-verified, already public,
// *sanitized* source capture. The capture itself stays outside the repository.
// This script never promotes archive rows or provider records to story bundles.
// A capture is only input to the figure, not an admission or release receipt.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {archiveStudy,FOSSIL_PERIODS,SPECIES_KINGDOMS,RECORD_PAGE_LIMIT,RAIL_STUDY_BBOX} from '../app/labs/source-studies.mjs';
import {pbdbPeriodQuery,gbifQuery,railStudyQuery} from '../server/record-research.mjs';
import {buildStudyFigures,sourceNumber} from '../app/labs/source-analysis.mjs';
const path=process.argv[2];
if(!path)throw new Error('Supply an operator-verified sanitized capture JSON path.');
const input=JSON.parse(readFileSync(path,'utf8'));
if(input.format!=='kfm-public-source-capture-input-v1')throw new Error('Unexpected capture format.');
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const scalar=v=>v===null||typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v.length<=150;
const origin='https://kansasfrontiermatrix.com';
const archiveURL=collection=>origin+'/api/local-data/recovered-observations?'+new URLSearchParams({collection,limit:String(RECORD_PAGE_LIMIT)});
const entries={};
function check(c,url,keys,kind){
 if(!c||c.kind!==kind||c.sourceRequest!==url||!date(c.capturedAt)||!date(c.retrievedAt)||Date.parse(c.retrievedAt)>Date.parse(c.capturedAt)||
   !Array.isArray(c.rows)||c.rows.length===0||c.rows.length>RECORD_PAGE_LIMIT||c.sourceRowCount!==c.rows.length||
   !c.rows.every(r=>r&&typeof r==='object'&&Object.keys(r).every(k=>keys.includes(k)&&scalar(r[k])))||
   !Array.isArray(c.sourceHashes)||c.sourceHashes.length>20||!c.sourceHashes.every(sha))throw new Error('Invalid sanitized capture: '+url);
 return {url,capturedAt:c.capturedAt,retrievedAt:c.retrievedAt,cacheState:c.cacheState??'provider-read',sourceRowCount:c.sourceRowCount,
  selected:c.selected??c.rows.length,sourceHashes:c.sourceHashes,safeProjectionSha256:digest(c.rows)};
}
function entry(study,selection,scope,readings,charts,primaryChartId,sourceUrl=null){
 const spec=archiveStudy(study),key=selection?study+':'+selection:study;
 if(!charts.length||!charts.some(c=>c.id===primaryChartId))throw new Error('No observed chart '+key);
 const latest=readings.reduce((a,b)=>Date.parse(a.capturedAt)>Date.parse(b.capturedAt)?a:b);
 const record={study,selection,provider:spec.provider,sourceUrl:sourceUrl||readings[0].url,retrievedAt:latest.retrievedAt,capturedAt:latest.capturedAt,
  scope,note:spec.note,readings,charts,primaryChartId,sourceHashes:[...new Set(readings.flatMap(r=>r.sourceHashes))]};
 entries[key]={...record,overviewSha256:digest(record)};
 return entries[key];
}
const archiveKeys={
 'ice-age-prairie':['datasettype','agerange_units','ageold','ageyoung'],
 'shifting-lines':['start_date','end_date'],
 'treaty-lands':['cessdate1'],
 'kansans':['first_kansas_start','last_kansas_end','kansas_terms'],
 'black-gold':['year','month','product'],
 'harvest':['commodity_desc','year','statisticcat_desc','unit_desc','agg_level_desc'],
 'ice-age-radiocarbon':['age','error','material','method','period'],
 'congress-terms':['type','start','end','state','party'],
};
const primary={'ice-age-prairie':'age','shifting-lines':'time','treaty-lands':'time','kansans':'time','black-gold':'time','harvest':'groups','ice-age-radiocarbon':'age','congress-terms':'groups'};
for(const [study,keys] of Object.entries(archiveKeys)){
 const c=input.archive[study],spec=archiveStudy(study);
 if(c.collection!==spec.collection||c.study!==study)throw new Error('Archive identity mismatch.');
 const r=check(c,archiveURL(spec.collection),keys,'archive');
 entry(study,null,`First ${r.sourceRowCount} archived public record rows in import-identity order. This is a retained selection, not a representative sample of all Kansas records.`,[r],buildStudyFigures(study,c.rows),primary[study]);
}
{
 const c=input.provider.rail,[west,south,east,north]=RAIL_STUDY_BBOX;
 const url=origin+'/api/local-data/near-observations?'+new URLSearchParams(railStudyQuery());
 // The verified capture used literal commas in its bbox URL.
 const equivalent=new URL(url);if(new URL(c.sourceRequest).origin!==equivalent.origin||new URL(c.sourceRequest).pathname!==equivalent.pathname||
  JSON.stringify(Object.fromEntries(new URL(c.sourceRequest).searchParams))!==JSON.stringify(Object.fromEntries(equivalent.searchParams)))throw new Error('Rail query mismatch.');
 const r=check(c,c.sourceRequest,['in_op_by','miles'],'spatial-archive'),q=c.query;
 if(c.study!=='iron-horse'||c.collection!==archiveStudy('iron-horse').collection||q.collection!==c.collection||q.limit!==20||q.offset!==0||q.name!==null||q.bbox.west!==west||q.bbox.south!==south||q.bbox.east!==east||q.bbox.north!==north||c.selected!==c.rows.length||!Number.isSafeInteger(c.total)||c.total<c.sourceRowCount)throw new Error('Rail sample scope mismatch.');
 entry('iron-horse',null,`First ${c.selected} Kansas-labelled historical rail segment records from a fixed central-Kansas regional window. Extents touch the window; lengths are source segment lengths, not lengths clipped to the window or statewide totals.`,[r],buildStudyFigures('iron-horse',c.rows),'length');
}
const periodReads=[],periodValues=[];
for(const [selection,period] of Object.entries(FOSSIL_PERIODS)){
 const c=input.provider['fossil-'+selection],r=check(c,pbdbPeriodQuery(selection),['early_interval','late_interval','max_ma','min_ma','n_occs'],'provider-sample');
 if(c.period!==period.label||c.selected!==c.rows.length||c.rows.some(row=>{const older=sourceNumber(row.max_ma),younger=sourceNumber(row.min_ma);return older===null||younger===null||younger<0||older<younger||older<period.younger-.0001||younger>period.older+.0001;}))throw new Error('Fossil scope mismatch.');
 const scope=`PBDB Kansas, US, ${period.label} query · first ${r.selected} provider collection records. This is a bounded provider selection; gaps and recording effort do not establish fossil absence.`;
 const charts=buildStudyFigures('fossil-period',c.rows,selection);
 entry('fossil-period',selection,scope,[r],charts,'age');
 if(selection==='cretaceous')entry('inland-sea',null,scope,[r],charts,'age');
 periodReads.push(r);periodValues.push({label:period.label,value:Math.min(...c.rows.map(row=>sourceNumber(row.min_ma))),high:Math.max(...c.rows.map(row=>sourceNumber(row.max_ma)))});
}
entry('deep-time-column',null,'Four separate PBDB Kansas, US, period-filtered first-page selections (20 collection records each). Envelopes are the smallest younger and largest older ages reported within each returned selection. They are not period boundaries or a continuous history.',periodReads,[{id:'age',label:'Age envelopes of four Kansas fossil selections',kind:'range',unit:'Ma before present',values:periodValues,method:'Each bar joins the youngest and oldest reported bound among the first 20 collections in its named period query. The selections are separate; their counts, ages, and spans are not summed. Older ages are on the left.'}],'age','https://paleobiodb.org/');
for(const [selection,kingdom] of Object.entries(SPECIES_KINGDOMS)){
 // The original mixed archive capture contains the two kingdom selections.
 // Class captures have a separate additive workflow with verified taxonomy.
 if(kingdom.rank!=='KINGDOM')continue;
 const c=input.provider['species-'+selection],r=check(c,gbifQuery(selection),['year','count'],'provider-aggregate');
 if(c.selection!==selection||c.rows.length!==6||new Set(c.rows.map(row=>row.year)).size!==6||c.rows.some(row=>!Number.isInteger(row.year)||row.year<2020||row.year>2025||!Number.isSafeInteger(row.count)||row.count<0)||c.rows.reduce((n,row)=>n+row.count,0)!==c.total)throw new Error('GBIF facet reconciliation failed.');
 entry('species',selection,`${kingdom.label} · provider year facets, Kansas stateProvince, US · 2020–2025. The six returned facet counts reconcile to ${c.total.toLocaleString('en-US')} indexed occurrence records. Recording and index effort are not abundance or population.`,[r],buildStudyFigures('species',c.rows,selection),'years');
}
const artifact={format:'kfm-public-source-overviews-v1',entries};
// Preserve independently captured class contexts, with their own clocks/hashes.
const prior=JSON.parse(readFileSync('app/labs/source-overviews.json','utf8'));
for(const [selection,group] of Object.entries(SPECIES_KINGDOMS))if(group.rank==='CLASS'){
 const key='species:'+selection,value=prior.entries?.[key];
 if(!value)continue;
 const {overviewSha256,...record}=value;
 if(digest(record)!==overviewSha256)throw Error('Existing class context fingerprint mismatch.');
 entries[key]=value;
}
writeFileSync('app/labs/source-overviews.json',JSON.stringify(artifact,null,2)+'\n');
console.log('Derived',Object.keys(entries).length,'retained source contexts; raw rows remain outside the application.');
