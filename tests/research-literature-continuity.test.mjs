import test from 'node:test';
import assert from 'node:assert/strict';
import retained from '../app/labs/literature-context.json' with {type:'json'};
import { getRetainedLiterature, validateRetainedLiterature } from '../app/labs/literature-context.mjs';
import { SOURCE_STUDIES, LITERATURE_TOPICS, sourceStudyHref, literatureIndexUrl } from '../app/labs/source-studies.mjs';
import { createResearchRecordsReader, parseRecordResearchQuery, projectLiterature, projectCrossrefLiterature } from '../server/record-research.mjs';
import { validateResearchRead, verifyResearchProjection, loadResearchRead, researchReadKey, rememberResearchRead, visibleResearchRead, researchRowsCsv } from '../app/labs/source-records/read-model.mjs';
import { captureRecordAttachment, newResearchReport, researchReportHTML, researchReportJSON, researchReportMarkdown } from '../app/labs/research-reports.mjs';

const stamp='2026-12-08T02:00:00.000Z';
const req=search=>new Request('https://kansasfrontiermatrix.com/api/research-records'+search);
const item=(title,identifier='10.1234/example',extra={})=>({type:'journal-article',title:[title],DOI:identifier,'container-title':['Journal metadata'],published:{'date-parts':[[2021]]},...extra});
const crossref=(items,total=1000)=>({status:'ok','message-type':'work-list',message:{'total-results':total,items}});
const epmc=(result,hitCount=result.length)=>({hitCount,resultList:{result}});
const topic='research-literature';

test('literature index requests have a fixed bounded query keyspace and canonical routes',()=>{
 assert.deepEqual(parseRecordResearchQuery('?study=research-literature'),{study:topic,topic:'prairie',index:'auto'});
 assert.deepEqual(parseRecordResearchQuery('?study=research-literature&topic=fossils&index=crossref'),{study:topic,topic:'fossils',index:'crossref'});
 for(const bad of ['?study=research-literature&index=other','?study=research-literature&index=crossref&index=auto','?study=research-literature&index=__proto__','?study=species&index=crossref','?study=research-literature&query=free','?study=research-literature&index=crossref&rows=99'])assert.equal(parseRecordResearchQuery(bad),null);
 const url=new URL(literatureIndexUrl('prairie','crossref'));assert.equal(url.origin,'https://api.crossref.org');assert.equal(url.pathname,'/works');assert.equal(url.searchParams.get('rows'),'12');assert.equal(url.searchParams.get('filter'),'type:journal-article');assert.equal(url.searchParams.get('select'),'DOI,title,container-title,published,type');
 assert.equal(sourceStudyHref(topic,'prairie','crossref'),'/labs/source-records?study=research-literature&topic=prairie&index=crossref');
 assert.throws(()=>literatureIndexUrl('anything','crossref'));assert.throws(()=>literatureIndexUrl('prairie','anything'));
});

test('Crossref returns separately scoped title-screened DOI metadata, not raw or combined index counts',async()=>{
 const raw=crossref([item('Kansas fossil collection'),item('Arkansas fossil collection','10.1234/elsewhere'),item('Kansas fossil duplicate','10.1234/EXAMPLE'),item('Kansas title without DOI',null),item('Fossil ecology outside the region','10.1234/other'),item('Kansas fossil in another period','10.1234/second',{abstract:'not delivered',author:[{name:'not delivered'}],published:{'date-parts':[[]]}})]);
 const r=projectCrossrefLiterature(raw,{topic:'fossils',index:'auto'},stamp);
 assert.equal(r.provider,'Crossref');assert.equal(r.index,'crossref');assert.equal(r.requestedIndex,'auto');assert.equal(r.loaded,6);assert.equal(r.rows.length,2);assert.equal(r.total,1000);assert.equal(r.rows[1].year,null);assert.equal(r.rows[1].pmid,null);
 assert.match(r.scope,/Europe PMC was unavailable/);assert.match(r.scope,/not a count of relevant publications/);assert.doesNotMatch(JSON.stringify(r.rows),/Arkansas|abstract|author|duplicate/);
 assert.equal(await verifyResearchProjection(validateResearchRead(r,topic,'fossils','auto')),r);
 assert.throws(()=>validateResearchRead(r,topic,'fossils','europe-pmc'));
 assert.throws(()=>projectCrossrefLiterature(crossref([item('Kansas fossil','10.1234/x',{type:'book'})]),{topic:'fossils',index:'crossref'},stamp));
 const empty=projectCrossrefLiterature(crossref([item('Elsewhere','10.1234/x')]),{topic:'fossils',index:'crossref'},stamp);assert.equal(empty.loaded,1);assert.deepEqual(empty.rows,[]);
});

test('Europe PMC preserves usable metadata positions without turning missing titles into a total',()=>{
 const r=projectLiterature(epmc([{title:'Grassland ecology metadata',pubYear:'2024',pmid:'123'},{title:' '},{journalTitle:'Missing title'}],30),{topic:'prairie',index:'europe-pmc'},stamp);
 assert.equal(r.loaded,3);assert.equal(r.rows.length,1);assert.equal(r.total,30);assert.match(r.scope,/Positions without a usable title were omitted/);
 assert.throws(()=>projectLiterature(epmc([{journalTitle:'No title'}]),{topic:'prairie'},stamp),/no usable titles/);
 assert.equal(projectLiterature(epmc([],0),{topic:'prairie'},stamp).total,0);
});

test('automatic lookup fails over only on a failed primary, and explicit requests share only the actual index receipt',async()=>{
 let now=Date.parse(stamp),bothUnavailable=false;const calls=[];
 const reader=createResearchRecordsReader({archiveRead:async()=>{throw Error('No archive')},clock:()=>new Date(now),fetcher:async(url,init)=>{
  calls.push(url.hostname);assert.equal(init.redirect,'manual');assert.ok(init.signal);
  if(url.hostname==='www.ebi.ac.uk'||bothUnavailable)return Response.json({}, {status:503});
  return Response.json(crossref([item('Konza Prairie vegetation metadata')]));
 }});
 const auto=await(await reader(req('?study=research-literature'))).json();assert.deepEqual(calls,['www.ebi.ac.uk','api.crossref.org']);assert.equal(auto.index,'crossref');assert.equal(auto.requestedIndex,'auto');assert.equal(auto.cache,'live');assert.equal(auto.retrievedAt,stamp);
 const cached=await(await reader(req('?study=research-literature'))).json();assert.equal(cached.cache,'fresh');assert.equal(cached.retrievedAt,stamp);assert.equal(calls.length,2);await verifyResearchProjection(cached);
 const explicit=await(await reader(req('?study=research-literature&index=crossref'))).json();assert.equal(explicit.requestedIndex,'crossref');assert.equal(calls.length,2);assert.equal(explicit.cache,'fresh');assert.equal(explicit.retrievedAt,auto.retrievedAt);assert.deepEqual(explicit.rows,auto.rows);assert.doesNotMatch(explicit.scope,/Europe PMC was unavailable/);await verifyResearchProjection(explicit);
 const primary=await reader(req('?study=research-literature&index=europe-pmc'));assert.equal(primary.status,503);assert.equal((await primary.json()).reason,'PUBLICATION_INDEX_UNAVAILABLE');assert.equal(calls.length,3);
 now+=16*60_000;bothUnavailable=true;const stale=await(await reader(req('?study=research-literature'))).json();assert.equal(stale.cache,'stale');assert.equal(stale.retrievedAt,stamp);assert.equal(stale.index,'crossref');assert.deepEqual(stale.rows,auto.rows);await verifyResearchProjection(stale);
});

test('concurrent automatic and explicit readers reuse the same in-flight actual index and preserve request-specific fingerprints',async()=>{
 const calls=[];let releaseAlternate;const hold=new Promise(resolve=>{releaseAlternate=resolve;});
 const reader=createResearchRecordsReader({archiveRead:async()=>{throw Error()},clock:()=>new Date(stamp),fetcher:async url=>{calls.push(url.hostname);if(url.hostname==='www.ebi.ac.uk')return Response.json({}, {status:503});await hold;return Response.json(crossref([item('Konza Prairie research metadata')]));}});
 const explicit=reader(req('?study=research-literature&index=crossref')),automatic=reader(req('?study=research-literature'));
 // Complete only the shared Crossref read; both callers can then use it.
 releaseAlternate();const responses=await Promise.all([explicit,automatic]);assert.ok(responses.every(r=>r.ok));const [a,b]=await Promise.all(responses.map(r=>r.json()));
 assert.deepEqual(calls.toSorted(),['api.crossref.org','www.ebi.ac.uk']);assert.equal(a.index,b.index);assert.equal(a.retrievedAt,b.retrievedAt);assert.deepEqual(a.rows,b.rows);assert.notEqual(a.projectionSha256,b.projectionSha256);assert.equal(a.requestedIndex,'crossref');assert.equal(b.requestedIndex,'auto');await Promise.all([verifyResearchProjection(a),verifyResearchProjection(b)]);
});

test('explicit primary recovery takes precedence over a cached automatic alternate, including a genuine zero',async()=>{
 let available=false,now=Date.parse(stamp);const calls=[];const reader=createResearchRecordsReader({archiveRead:async()=>{throw Error()},clock:()=>new Date(now),fetcher:async url=>{calls.push(url.hostname);return url.hostname==='www.ebi.ac.uk'?(available?Response.json(epmc([],0)):Response.json({}, {status:503})):Response.json(crossref([item('Konza Prairie literature metadata')]));}});
 const old=await(await reader(req('?study=research-literature'))).json();assert.equal(old.index,'crossref');available=true;now+=60_000;
 const primary=await(await reader(req('?study=research-literature&index=europe-pmc'))).json();assert.equal(primary.total,0);assert.equal(primary.cache,'live');
 const next=await(await reader(req('?study=research-literature'))).json();assert.equal(next.index,'europe-pmc');assert.equal(next.requestedIndex,'auto');assert.equal(next.retrievedAt,primary.retrievedAt);assert.equal(next.total,0);assert.equal(next.cache,'fresh');assert.deepEqual(calls,['www.ebi.ac.uk','api.crossref.org','www.ebi.ac.uk']);await verifyResearchProjection(next);
});

test('automatic waiter can fall back while a longer explicit primary is still pending',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let release;const hold=new Promise(resolve=>{release=resolve;});const calls=[];
 const reader=createResearchRecordsReader({archiveRead:async()=>{throw Error()},clock:()=>new Date(stamp),fetcher:async url=>{calls.push(url.hostname);if(url.hostname==='www.ebi.ac.uk'){await hold;return Response.json(epmc([],0));}return Response.json(crossref([item('Konza Prairie literature metadata')]));}});
 const explicit=reader(req('?study=research-literature&index=europe-pmc')),automatic=reader(req('?study=research-literature'));
 t.mock.timers.tick(5_500);const result=await(await automatic).json();assert.equal(result.index,'crossref');assert.deepEqual(calls,['www.ebi.ac.uk','api.crossref.org']);
 release();const original=await(await explicit).json();assert.equal(original.index,'europe-pmc');assert.equal(original.total,0);assert.equal((await(await reader(req('?study=research-literature'))).json()).index,'europe-pmc');
});

test('stale index retention expires without refreshing the capture or borrowing from another topic or index',async()=>{
 let now=Date.parse(stamp),offline=false;const reader=createResearchRecordsReader({archiveRead:async()=>{throw Error()},clock:()=>new Date(now),fetcher:async url=>{if(offline||url.hostname==='www.ebi.ac.uk')return Response.json({}, {status:503});return Response.json(crossref([item('Konza Prairie literature metadata')]));}});
 const first=await(await reader(req('?study=research-literature&index=crossref'))).json();offline=true;now+=16*60_000;
 const old=await(await reader(req('?study=research-literature'))).json();assert.equal(old.cache,'stale');assert.equal(old.retrievedAt,first.retrievedAt);assert.equal(old.index,'crossref');assert.equal((await reader(req('?study=research-literature&index=europe-pmc'))).status,503);assert.equal((await reader(req('?study=research-literature&topic=water'))).status,503);await verifyResearchProjection(old);
 now=Date.parse(stamp)+24*60*60_000;assert.equal((await reader(req('?study=research-literature'))).status,503);assert.equal((await reader(req('?study=research-literature&index=crossref'))).status,503);
});

test('a valid primary zero is not replaced or supplemented with another index',async()=>{
 const calls=[];const reader=createResearchRecordsReader({archiveRead:async()=>{throw Error()},clock:()=>new Date(stamp),fetcher:async url=>{calls.push(url.hostname);return Response.json(epmc([],0));}});
 const r=await(await reader(req('?study=research-literature&topic=water'))).json();assert.equal(r.provider,'Europe PMC');assert.equal(r.total,0);assert.deepEqual(r.rows,[]);assert.deepEqual(calls,['www.ebi.ac.uk']);
});

test('all five captured real Crossref bibliographies are checked, bounded and traceable',async()=>{
 assert.equal(await validateRetainedLiterature(),5);assert.equal(getRetainedLiterature('unknown'),null);
 const counts=Object.fromEntries(Object.keys(LITERATURE_TOPICS).map(k=>[k,getRetainedLiterature(k).rows.length]));
 assert.deepEqual(counts,{prairie:9,water:12,soils:12,climate:8,fossils:5});
 for(const [key,reply] of Object.entries(retained.entries)){assert.equal(reply.index,'crossref');assert.equal(reply.retrievedAt,retained.capturedAt);assert.equal(reply.loaded,12);assert.equal(reply.sourceUrl,literatureIndexUrl(key,'crossref'));assert.ok(reply.rows.every(row=>row.doi&&row.pmid===null));}
 const changed=structuredClone(retained);changed.entries.prairie.rows[0].title='Altered title';await assert.rejects(validateRetainedLiterature(changed),/fingerprint/);
});

test('the client verifies the exact projected receipt and accepts only known failure messages',async()=>{
 const reply=getRetainedLiterature('prairie');
 const read=await loadResearchRead(topic,{selection:'prairie',index:'crossref',fetcher:async path=>{assert.equal(path,'/api/research-records?study=research-literature&topic=prairie&index=crossref');return Response.json(reply);}});assert.deepEqual(read,reply);
 const altered=structuredClone(reply);altered.rows[0].title='Altered title';await assert.rejects(loadResearchRead(topic,{selection:'prairie',index:'crossref',fetcher:async()=>Response.json(altered)}),/fingerprint/);
 await assert.rejects(loadResearchRead(topic,{fetcher:async()=>Response.json({format:'kfm-research-records-v1',study:topic,state:'unavailable',reason:'PUBLICATION_INDEX_UNAVAILABLE'}, {status:503})}),/publication index lookup did not return a usable response/);
 await assert.rejects(loadResearchRead(topic,{fetcher:async()=>Response.json({format:'kfm-research-records-v1',study:topic,state:'unavailable',reason:'Untrusted server text'}, {status:503})}),/The source is unavailable for this request/);
});

test('a failed refresh keeps only the exact session view, bounded in memory, and never rewrites the receipt',()=>{
 const reply=getRetainedLiterature('prairie'),a=researchReadKey(topic,'prairie',null,'crossref'),b=researchReadKey(topic,'soils',null,'crossref'),c=researchReadKey(topic,'prairie',null,'europe-pmc');
 let reads=rememberResearchRead(new Map(),a,reply);assert.deepEqual(visibleResearchRead({reply},reads,a),{reply,context:'current'});
 assert.deepEqual(visibleResearchRead(null,reads,a),{reply,context:'last-successful'});assert.deepEqual(visibleResearchRead({error:'offline'},reads,a),{reply,context:'last-successful'});
 assert.deepEqual(visibleResearchRead({error:'offline'},reads,b,getRetainedLiterature('soils')),{reply:getRetainedLiterature('soils'),context:'retained-bibliography'});
 assert.deepEqual(visibleResearchRead({error:'offline'},reads,c),{reply:null,context:null});
 assert.notEqual(researchReadKey('harvest',null,null),researchReadKey('harvest',null,'["file",1]'));
 for(let i=0;i<9;i++)reads=rememberResearchRead(reads,String(i),reply);assert.equal(reads.size,8);assert.equal(reads.has(a),false);
});

test('a retained or last-successful report and CSV preserve the selected index, date, receipt and display boundary',()=>{
 const reply=getRetainedLiterature('fossils'),rows=reply.rows.slice(0,2),a=captureRecordAttachment(topic,reply,rows,'Kansas',null,'retained-bibliography');
 assert.equal(a.provider,'Crossref');assert.equal(a.projectionSha256,reply.projectionSha256);assert.equal(a.retrievedAt,retained.capturedAt);assert.match(a.scope,/Dated retained Crossref bibliography/);assert.match(a.note,/not an equivalent title\/abstract search/);assert.match(a.labUrl,/topic=fossils&index=crossref$/);
 const draft=newResearchReport(a);assert.match(researchReportHTML(draft),/Dated retained Crossref bibliography/);assert.match(researchReportMarkdown(draft),/index=crossref/);assert.equal(JSON.parse(researchReportJSON(draft)).report.attachments[0].table.rows.length,2);
 assert.match(researchRowsCsv(reply,rows,SOURCE_STUDIES[topic],'retained-bibliography'),/Dated retained Crossref bibliography/);
 const previous=captureRecordAttachment(topic,reply,rows,'',null,'last-successful');assert.match(previous.scope,/Last successful response in this session/);assert.equal(previous.projectionSha256,reply.projectionSha256);
});
