import {createHash} from 'node:crypto';
import {archiveStudy, RECORD_PAGE_LIMIT, SPECIES_KINGDOMS, LITERATURE_TOPICS, FOSSIL_PERIODS, RAIL_STUDY_BBOX, RAIL_STUDY_MAX_OFFSET} from '../app/labs/source-studies.mjs';
import {boundedStoryText} from '../app/living-welcome/stories/story-bundle.mjs';

const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const count=v=>Number.isSafeInteger(v)&&v>=0;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/i.test(v);
const date=v=>typeof v==='string'&&v.length<=40&&Number.isFinite(Date.parse(v));
const scalar=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&v.trim()?v.trim().slice(0,900):null;
const age=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v.trim())?Number(v):null;
const cursor=v=>{
  if(typeof v!=='string'||v.length>1200)return false;
  try{const a=JSON.parse(v);return Array.isArray(a)&&a.length===2&&a.every(x=>typeof x==='number'&&Number.isSafeInteger(x)||typeof x==='string'&&x.length<=512&&!/[\u0000-\u001f\u007f]/.test(x));}catch{return false;}
};
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const format='kfm-research-records-v1';
const failure=(study,reason,status=503)=>json({format,study,state:'unavailable',reason},status);
const finish=base=>({...base,projectionSha256:hash(base)});

export function parseRecordResearchQuery(search){
  const p=new URLSearchParams(search), study=p.get('study'), spec=archiveStudy(study);
  if(!spec||[...p.keys()].some(k=>p.getAll(k).length!==1))return null;
  if(study==='iron-horse'){const after=p.get('after');if([...p.keys()].some(k=>!['study','after'].includes(k))||after!==null&&(!/^[1-9]\d{0,2}$/.test(after)||Number(after)>RAIL_STUDY_MAX_OFFSET||Number(after)%RECORD_PAGE_LIMIT!==0))return null;return {study,after};}
  if(spec.collection){if([...p.keys()].some(k=>!['study','after'].includes(k))||p.has('after')&&!cursor(p.get('after')))return null;return {study,after:p.get('after')};}
  if(study==='inland-sea')return [...p.keys()].every(k=>k==='study')?{study}:null;
  if(study==='fossil-period'){const period=p.get('period')??'carboniferous';if([...p.keys()].some(k=>!['study','period'].includes(k))||!Object.hasOwn(FOSSIL_PERIODS,period))return null;return {study,period};}
  if(study==='species'){const kingdom=p.get('kingdom')??'plants';if([...p.keys()].some(k=>!['study','kingdom'].includes(k))||!Object.hasOwn(SPECIES_KINGDOMS,kingdom))return null;return {study,kingdom};}
  if(study==='research-literature'){const topic=p.get('topic')??'prairie';if([...p.keys()].some(k=>!['study','topic'].includes(k))||!Object.hasOwn(LITERATURE_TOPICS,topic))return null;return {study,topic};}
  return null;
}

/** Exactly one bounded, already-public archive page. Projection happens before
 * browser delivery, not in a client that has received withheld fields. */
export function projectArchivePage(reply,query){
  const spec=archiveStudy(query.study);
  if(query.study==='iron-horse'||!spec?.collection||!object(reply)||reply.dataset!=='recovered-observations'||reply.collection!==spec.collection||
      !object(reply.query)||reply.query.collection!==spec.collection||reply.query.limit!==RECORD_PAGE_LIMIT||JSON.stringify(reply.query.after??null)!==JSON.stringify(query.after?JSON.parse(query.after):null)||
      !Array.isArray(reply.rows)||reply.rows.length>RECORD_PAGE_LIMIT||reply.count!==reply.rows.length||
      reply.total!==null||typeof reply.hasMore!=='boolean'||(reply.hasMore?!cursor(reply.nextCursor)||reply.nextCursor===query.after:reply.nextCursor!==null)||!date(reply.generatedAt))throw new Error('Archive response did not match the requested page.');
  const rows=[], hashes=new Set();
  for(const item of reply.rows){
    if(!object(item)||!object(item.values))throw new Error('Invalid archive row.');
    const v=item.values;
    const row=Object.fromEntries(spec.columns.map(c=>[c.key,scalar(v[c.key])]));
    rows.push(row);
    if(sha(item.provenance?.sha256))hashes.add(item.provenance.sha256.toLowerCase());
  }
  const cacheState=object(reply.cache)?reply.cache.state:reply.cache;
  const cacheAt=object(reply.cache)&&date(reply.cache.at)?reply.cache.at:null;
  return finish({format,study:query.study,state:'ready',kind:'archive',provider:spec.provider,sourceUrl:spec.sourceUrl,collection:spec.collection,
    retrievedAt:reply.generatedAt,cache:['live','fresh','stale'].includes(cacheState)?cacheState:'unknown',cacheAt,
    sourceHashes:[...hashes].slice(0,RECORD_PAGE_LIMIT),loaded:reply.rows.length,rows,hasMore:reply.hasMore,nextCursor:reply.nextCursor,
    scope:'One archive record page in import-identity order; not a full collection or a spatial/chronological sample.',note:spec.note});
}

export function railStudyQuery(){
  return {collection:archiveStudy('iron-horse').collection,bbox:RAIL_STUDY_BBOX.join(','),limit:String(RECORD_PAGE_LIMIT),offset:'0'};
}
export function projectRailPage(reply,query){
  const spec=archiveStudy('iron-horse'),offset=Number(query.after??0),[west,south,east,north]=RAIL_STUDY_BBOX,b=reply?.query?.bbox;
  if(!object(reply)||reply.dataset!=='near-observations'||reply.collection!==spec.collection||
    reply.query?.collection!==spec.collection||reply.query?.limit!==RECORD_PAGE_LIMIT||reply.query?.offset!==offset||reply.query?.name!==null||
    !object(b)||b.west!==west||b.south!==south||b.east!==east||b.north!==north||
    !Array.isArray(reply.rows)||reply.rows.length>RECORD_PAGE_LIMIT||reply.count!==reply.rows.length||
    !count(reply.total)||reply.total<offset+reply.rows.length||typeof reply.totalCapped!=='boolean'||!date(reply.generatedAt))throw new Error('Rail response did not match the fixed area.');
  const rows=[],hashes=new Set();
  for(const item of reply.rows){
    if(!object(item)||!object(item.values))throw new Error('Invalid rail row.');
    if(!['kansas','ks'].includes(String(item.values.statenam).trim().toLowerCase()))continue;
    rows.push(Object.fromEntries(spec.columns.map(c=>[c.key,scalar(item.values[c.key])])));
    if(sha(item.provenance?.sha256))hashes.add(item.provenance.sha256.toLowerCase());
  }
  const cacheState=object(reply.cache)?reply.cache.state:reply.cache;
  const cacheAt=object(reply.cache)&&date(reply.cache.at)?reply.cache.at:null;
  const next=offset+RECORD_PAGE_LIMIT,hasMore=reply.rows.length===RECORD_PAGE_LIMIT&&reply.total>next&&next<=RAIL_STUDY_MAX_OFFSET;
  return finish({format,study:'iron-horse',state:'ready',kind:'archive',provider:spec.provider,sourceUrl:spec.sourceUrl,collection:spec.collection,retrievedAt:reply.generatedAt,cache:['live','fresh','stale'].includes(cacheState)?cacheState:'unknown',cacheAt,sourceHashes:[...hashes],loaded:reply.rows.length,rows,hasMore,nextCursor:hasMore?String(next):null,scope:'Fixed central-Kansas regional window; segment extents that touch the window, in import-identity order. Only Kansas-labelled rows are selected. Bounded paging, not statewide coverage or system mileage.',note:spec.note});
}
export function pbdbPeriodQuery(period){
  if(!Object.hasOwn(FOSSIL_PERIODS,period))throw new Error('Unknown fixed period.');
  return 'https://paleobiodb.org/data1.2/colls/list.json?'+new URLSearchParams({cc:'US',state:'Kansas',interval:FOSSIL_PERIODS[period].label,limit:'20',show:'loc,time,strat',vocab:'pbdb'});
}
export function pbdbCretaceousQuery(){return pbdbPeriodQuery('cretaceous');}
export function projectFossilPeriod(reply,query,retrievedAt){
 const period=query.study==='inland-sea'?'cretaceous':query.period,spec=archiveStudy(query.study),bounds=Object.hasOwn(FOSSIL_PERIODS,period)?FOSSIL_PERIODS[period]:null;
 if(!bounds||!['inland-sea','fossil-period'].includes(query.study)||!object(reply)||!Array.isArray(reply.records)||reply.records.length>RECORD_PAGE_LIMIT)throw new Error('Unexpected collection response.');
 const rows=reply.records.map(record=>{const older=age(record?.max_ma),younger=age(record?.min_ma);if(!object(record)||record.cc!=='US'||String(record.state).trim().toLowerCase()!=='kansas'||older===null||younger===null||older<younger||younger<0||older<bounds.younger-.0001||younger>bounds.older+.0001)throw new Error('Collection does not match the Kansas period query.');return Object.fromEntries(spec.columns.map(c=>[c.key,scalar(record[c.key])]));});
 return finish({format,study:query.study,state:'ready',kind:'provider',selection:query.study==='inland-sea'?null:period,provider:spec.provider,sourceUrl:pbdbPeriodQuery(period),retrievedAt,cache:'live',sourceHashes:[],loaded:rows.length,rows,hasMore:false,nextCursor:null,scope:`First page (up to 20) of PBDB collections labelled Kansas, US, with ${bounds.label} age overlap. The query is not a complete collection inventory.`,note:spec.note});
}
export function projectCretaceous(reply,retrievedAt){return projectFossilPeriod(reply,{study:'inland-sea'},retrievedAt);}
export function gbifQuery(kingdom){
  const key=SPECIES_KINGDOMS[kingdom]?.key;
  if(!key)throw new Error('Unknown broad kingdom.');
  return 'https://api.gbif.org/v1/occurrence/search?'+new URLSearchParams({country:'US',stateProvince:'Kansas',taxonKey:String(key),limit:'0',facet:'year',facetLimit:'6',year:'2020,2025'});
}
export function projectSpecies(reply,query,retrievedAt){
  if(!object(reply)||reply.limit!==0||!Array.isArray(reply.results)||reply.results.length!==0||!count(reply.count)||!Array.isArray(reply.facets)||reply.facets.length!==1||String(reply.facets[0]?.field).toUpperCase()!=='YEAR'||!Array.isArray(reply.facets[0]?.counts)||reply.facets[0].counts.length>6)throw new Error('Unexpected provider aggregate.');
  const byYear=new Map();
  for(const entry of reply.facets[0].counts){const year=Number(entry.name);if(!Number.isInteger(year)||year<2020||year>2025||!count(entry.count)||byYear.has(year))throw new Error('Unexpected year facet.');byYear.set(year,entry.count);}
  const sum=[...byYear.values()].reduce((s,v)=>s+v,0);
  if(!Number.isSafeInteger(sum)||sum>reply.count)throw new Error('Inconsistent provider count.');
  const complete=sum===reply.count;
  return finish({format,study:'species',state:'ready',kind:'provider',selection:query.kingdom,provider:'GBIF',sourceUrl:gbifQuery(query.kingdom),retrievedAt,cache:'live',sourceHashes:[],loaded:6,
    rows:Array.from({length:6},(_,i)=>({year:2020+i,count:byYear.get(2020+i)??(complete?0:null)})),total:reply.count,hasMore:false,nextCursor:null,
    scope:`${SPECIES_KINGDOMS[query.kingdom].label} · indexed occurrence records, stateProvince=Kansas · 2020–2025. ${complete?'Returned year facets reconcile to the provider total.':'Unreturned year facets remain missing.'}`,note:archiveStudy('species').note});
}
export function literatureQuery(topic){
  if(!Object.hasOwn(LITERATURE_TOPICS,topic))throw new Error('Unknown literature topic.');
  return 'https://www.ebi.ac.uk/europepmc/webservices/rest/search?'+new URLSearchParams({query:LITERATURE_TOPICS[topic].query,format:'json',resultType:'lite',pageSize:'12'});
}
export function projectLiterature(reply,query,retrievedAt){
  const result=reply?.resultList?.result;
  if(!object(reply)||!count(reply.hitCount)||!Array.isArray(result)||result.length>12||result.length>reply.hitCount||result.some(v=>!object(v)||typeof v.title!=='string'))throw new Error('Invalid publication-index response.');
  const rows=result.map(v=>({title:scalar(v.title),year:/^\d{4}$/.test(String(v.pubYear))?Number(v.pubYear):null,journal:scalar(v.journalTitle),doi:typeof v.doi==='string'&&/^10\.\d{4,9}\/[^\s<>]{1,220}$/.test(v.doi)?v.doi:null,pmid:/^\d{1,12}$/.test(String(v.pmid))?String(v.pmid):null}));
  return finish({format,study:'research-literature',state:'ready',kind:'provider',selection:query.topic,provider:'Europe PMC',sourceUrl:literatureQuery(query.topic),retrievedAt,cache:'live',sourceHashes:[],loaded:rows.length,rows,total:reply.hitCount,hasMore:false,nextCursor:null,scope:`${LITERATURE_TOPICS[query.topic].label} · ${rows.length} displayed bibliography matches of ${reply.hitCount} indexed results.`,note:archiveStudy('research-literature').note});
}

// Only generated fixed HTTPS requests are allowed. No user URL, API key, header,
// redirect, arbitrary taxonomy, or arbitrary search query enters this reader.
async function publicProviderJSON(url,fetcher){
  const parsed=new URL(url);
  if(!['https://api.gbif.org/v1/occurrence/search','https://www.ebi.ac.uk/europepmc/webservices/rest/search','https://paleobiodb.org/data1.2/colls/list.json'].includes(parsed.origin+parsed.pathname)||parsed.username||parsed.password||parsed.hash)throw new Error('Invalid source endpoint.');
  const signal=AbortSignal.timeout(12_000);
  const response=await fetcher(parsed,{signal,redirect:'manual',headers:{Accept:'application/json','User-Agent':'KansasFrontierMatrix/1.0 (public research context)'}});
  if(!response.ok){void response.body?.cancel().catch(()=>{});throw new Error('Provider unavailable.');}
  return JSON.parse(await boundedStoryText(response,256_000,{signal}));
}

/** @param {{archiveRead:(request: Request)=>Promise<Response>, fetcher?:typeof fetch, clock?:()=>Date}} options */
export function createResearchRecordsReader({archiveRead,fetcher=fetch,clock=()=>new Date()}){
  // This keyspace is fixed (two kingdoms, five bibliography presets and four fossil periods).
  // Coalesce refreshes and cache the projected receipt, never raw provider rows.
  const cache=new Map(),pending=new Map();
  async function provider(query){
    const key=query.study+':'+(query.kingdom??query.topic??query.period),now=clock().getTime(),hit=cache.get(key);
    if(hit&&now-hit.at<15*60_000)return finish({...hit.value,cache:'fresh',projectionSha256:undefined});
    if(pending.has(key))return pending.get(key);
    const trip=(async()=>{
      try{
        const data=await publicProviderJSON(query.study==='species'?gbifQuery(query.kingdom):query.study==='inland-sea'?pbdbCretaceousQuery():query.study==='fossil-period'?pbdbPeriodQuery(query.period):literatureQuery(query.topic),fetcher),retrievedAt=clock().toISOString();
        const value=query.study==='species'?projectSpecies(data,query,retrievedAt):['inland-sea','fossil-period'].includes(query.study)?projectFossilPeriod(data,query,retrievedAt):projectLiterature(data,query,retrievedAt);
        cache.set(key,{value,at:clock().getTime()});return value;
      }catch(error){if(hit&&now-hit.at<24*60*60_000)return finish({...hit.value,cache:'stale',projectionSha256:undefined});throw error;}
    })().finally(()=>pending.delete(key));
    pending.set(key,trip);return trip;
  }
  return async request=>{
    const query=parseRecordResearchQuery(new URL(request.url).search);
    if(request.method!=='GET')return json({format,state:'unavailable',reason:'METHOD_NOT_ALLOWED'},405);
    if(!query)return json({format,state:'unavailable',reason:'INVALID_STUDY_REQUEST'},400);
    try{
      const spec=archiveStudy(query.study);
      if(!spec.collection)return json(await provider(query));
      const rail=query.study==='iron-horse',url=new URL(rail?'/api/local-data/near-observations':'/api/local-data/recovered-observations',request.url);
      if(rail){url.search=new URLSearchParams({...railStudyQuery(),offset:query.after??'0'}).toString();}
      else{url.searchParams.set('collection',spec.collection);url.searchParams.set('limit',String(RECORD_PAGE_LIMIT));if(query.after)url.searchParams.set('after',query.after);}
      const response=await archiveRead(new Request(url,{signal:request.signal,headers:{Accept:'application/json'}}));
      if(!response.ok){void response.body?.cancel().catch(()=>{});return failure(query.study,response.status===404?'ARCHIVE_NOT_CONFIGURED':'ARCHIVE_UNAVAILABLE');}
      const reply=JSON.parse(await boundedStoryText(response,3_000_000,{signal:request.signal}));
      return json(rail?projectRailPage(reply,query):projectArchivePage(reply,query));
    }catch{return failure(query.study,'SOURCE_READ_UNAVAILABLE');}
  };
}
