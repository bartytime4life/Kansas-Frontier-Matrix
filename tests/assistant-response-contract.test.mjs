import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {createPublicAiHandler} from '../server/public-ai-handler.mjs';

const {validateAIResponse:validate,AIResponseError}=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(
 await readFile(new URL('../app/assistant/response-contract.ts',import.meta.url),'utf8'),
 {compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}},
).outputText).toString('base64'));
const release='sha256:'+'a'.repeat(64),contextRelease='sha256:'+'b'.repeat(64);
const origin='https://kansasfrontiermatrix.com';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {resolve,promise};};
const job=()=>({id:'legacy-job',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'NO_RELEASED_EVIDENCE'}});
const evidenceJob=()=>({...job(),releaseId:release,result:{outcome:'ABSTAIN',reasonCode:'EVIDENCE_MODEL_UNQUALIFIED',answer:null,interpretation:null,
 citations:[{title:'Synthetic record',evidenceRef:'kfm:synthetic:marker',url:'/knowledge/record?id=synthetic'}]}});

// Exercise actual anonymous server producers with in-memory synthetic readers and
// controlled model functions. No network, real model or released data is used.
function producer({discuss=async()=>({text:'A synthetic general explanation.'}),context,ready=true,origin='https://kansasfrontiermatrix.com'}={}){
 let now=1700000000000,withdrawn=false;
 const handler=createPublicAiHandler({origin,clock:()=>now,resolveContext:async()=>typeof context==='function'?context():context,
  resolveEvidence:async()=>withdrawn?null:{releaseId:release,truncated:false,evidence:[{evidenceRef:'kfm:synthetic:marker',title:'Synthetic record',text:'Synthetic fixture only.',status:'documented',url:origin+'/knowledge/record?id=synthetic'}]},
  model:{ready,online:true,discuss,select(){throw Error('Factual selection must remain disabled.');}}});
 const request=async(path,body,cookie)=>{
  const response=await handler(new Request(origin+'/api/ai/'+path,{method:body===undefined?'GET':'POST',headers:{...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)}));
  assert.ok(response.ok,'synthetic producer request '+path+' returns HTTP success');
  const wire=await response.json();return {wire,value:validate(path,wire,origin),cookie:response.headers.get('set-cookie')?.split(';')[0]??cookie};
 };
 const create=(extra={})=>request('jobs',{question:'Explain a synthetic science concept.',term:'concept',mode:'explore',...extra});
 const read=accepted=>request('jobs/'+accepted.value.id,undefined,accepted.cookie);
 const complete=async accepted=>{for(let n=0;n<30;n++){const result=await read(accepted);if(result.value.state==='completed')return result;await tick();}throw Error('Synthetic producer did not complete.');};
 return {request,create,read,complete,advance:ms=>{now+=ms;},withdraw:()=>{withdrawn=true;}};
}

test('response contracts consume actual preparing, queued, running, cancelled and expired server replies',async()=>{
 const resolving=deferred(),working=deferred();
 const f=producer({context:()=>resolving.promise,discuss:()=>working.promise});
 const selector={version:1,frame:2026,view:'2D',layers:[],selection:null};
 const preparing=await f.create({context:selector});
 try{
  assert.equal((await f.read(preparing)).value.state,'preparing');
  resolving.resolve({key:'synthetic',prompt:'Synthetic application context.',label:'Synthetic map',boundary:'Display context only'});
  await tick();assert.equal((await f.read(preparing)).value.state,'running');
  const queued=await f.create();assert.equal((await f.read(queued)).value.state,'queued');
  const cancelled=await f.request('jobs/'+queued.value.id+'/cancel',{},queued.cookie);
  assert.equal(cancelled.value.cancelled,true);assert.equal((await f.read(queued)).value.state,'cancelled');
  f.advance(700001);assert.equal((await f.read(preparing)).value.state,'expired');
 }finally{resolving.resolve(null);working.resolve({text:'Obsolete synthetic reply.'});await tick();}
});

test('response contracts preserve actual discussion, deterministic source summary and bounded released references',async()=>{
 const f=producer();
 assert.equal((await f.request('status')).value.ready,true);
 const discussion=await f.complete(await f.create());
 assert.equal(discussion.value.result.interpretation,'A synthetic general explanation.');
 assert.equal(discussion.value.result.answer,null);assert.equal(discussion.value.result.reasonCode,'UNVERIFIED_AI_DISCUSSION');
 assert.equal(discussion.value.result.evidenceRefs,undefined,'unconsumed properties are projected away');

 const source=producer({context:{key:'source-fixture',prompt:'Synthetic KGS inventory context.',label:'Synthetic core',boundary:'Source context; not admitted evidence',
  sourceSummary:'Synthetic interval: 10–40 ft; collection time unknown.',references:[{label:'Original source',role:'SOURCE_CONTEXT',url:'https://www.kgs.ku.edu/'}]}});
 const sourceReply=await source.complete(await source.create({context:{version:1,frame:2026,view:'2D',layers:[],selection:{kind:'subsurface',tileId:'tile-160-255',recordId:'synthetic-core',intervalIndex:0}}}));
 assert.equal(sourceReply.value.result.reasonCode,'SOURCE_CONTEXT_ONLY');assert.match(sourceReply.value.result.sourceSummary,/10–40 ft/);
 assert.equal(sourceReply.value.context.references[0].role,'SOURCE_CONTEXT');assert.equal(sourceReply.value.releaseId,null);

 const records=producer({context:{key:'record-fixture',prompt:'Synthetic released context.',label:'Synthetic released record',boundary:'Interpretation remains unverified',releaseId:contextRelease,
  references:[{label:'Original record',role:'RELEASED_RECORD',url:'/knowledge/record?id=synthetic-context'}]}});
 const accepted=await records.create({mode:'evidence',context:{version:1,frame:2026,view:'2D',layers:[],selection:{kind:'knowledge',recordId:'synthetic-context'}}});
 const recordReply=await records.complete(accepted);
 assert.equal(recordReply.value.result.reasonCode,'EVIDENCE_MODEL_UNQUALIFIED');assert.equal(recordReply.value.result.citations.length,1);
 assert.equal(recordReply.value.contextReleaseId,contextRelease);assert.equal(recordReply.value.evidenceReleaseId,release);assert.equal(recordReply.value.releaseId,null,'distinct releases must remain separate');
 records.withdraw();const withdrawn=await records.read(accepted);
 assert.equal(withdrawn.value.result.reasonCode,'RELEASE_CHANGED');assert.equal(withdrawn.value.context,null);assert.equal(withdrawn.value.evidenceReleaseId,null);
});

test('response contracts preserve actual denial, model-unavailable and inference-failure abstentions',async()=>{
 const denied=producer();
 assert.equal((await denied.complete(await denied.create({question:'Give exact GPS coordinates of an archaeological site.'}))).value.result.outcome,'DENY');
 const offline=producer({ready:false});assert.equal((await offline.request('status')).value.ready,false);
 assert.equal((await offline.complete(await offline.create())).value.result.reasonCode,'MODEL_UNAVAILABLE');
 const failed=producer({discuss:async()=>{throw Error('SYNTHETIC_FAILURE');}});
 assert.equal((await failed.complete(await failed.create())).value.result.outcome,'ERROR');
});

test('controlled Preview record links retain their exact identity in that same-origin client',async()=>{
 const preview='https://urdng3v1vk.preview.c38.airoapp.ai';
 const f=producer({origin:preview}),accepted=await f.create({mode:'evidence'}),result=await f.complete(accepted);
 assert.equal(result.value.result.citations[0].url,preview+'/knowledge/record?id=synthetic');
 assert.throws(()=>validate('jobs/'+accepted.value.id,result.wire,origin),AIResponseError,'a different origin cannot inherit Preview record links');
});

test('legacy optional metadata stays usable without creating approval or export metadata',()=>{
 assert.deepEqual(validate('status',{configured:true,online:true,ready:false}),{configured:true,online:true,ready:false});
 assert.deepEqual(validate('jobs',{id:'legacy-job'}),{id:'legacy-job'});
 const result=validate('jobs/legacy-job',job());
 assert.equal(result.checkedAt,undefined);assert.equal(result.releaseId,undefined);assert.equal(result.sourceRevision,undefined);
 assert.equal(result.result.answer,null);assert.equal(result.result.interpretation,null);
 assert.equal(validate('jobs/legacy-job/cancel',{cancelled:false}).cancelled,false);
 const legacy=evidenceJob();assert.equal(validate('jobs/legacy-job',legacy).result.citations.length,1);
 assert.throws(()=>validate('jobs/legacy-job',{...legacy,evidenceReleaseId:null}),AIResponseError,'an explicit absent evidence release cannot inherit the context/legacy release');
});

test('readiness drops a model, label or provider name before the page can read it',()=>{
 const flags={configured:true,online:true,ready:true,evidenceSearchAvailable:true,requiresLogin:false};
 assert.deepEqual(validate('status',{...flags,provider:'home-ollama',model:'qwen3:8b · KFM home compute (local Ollama)',modelLabel:'qwen3:8b'}),flags);
});

test('a malformed admission exposes only a safe known ID for best-effort cancellation',()=>{
 for(const invalid of ['0',-1,NaN,Infinity,1.5,null,8.64e15+1]){
  assert.throws(()=>validate('jobs',{id:'known-job',deadline:invalid}),error=>error instanceof AIResponseError&&error.admissionId==='known-job');
 }
 for(const invalid of ['',123,'../other','x'.repeat(129)]){
  assert.throws(()=>validate('jobs',{id:invalid}),error=>error instanceof AIResponseError&&error.admissionId===undefined);
 }
 assert.deepEqual(validate('jobs',{id:'known-job',deadline:0,privateSession:'OMIT'}),{id:'known-job',deadline:0});
});

test('malformed consumed fields and inconsistent result channels are rejected as a whole',()=>{
 for(const change of [
  {id:'other-job'},{state:['completed']},{state:'unknown'},{state:'running'},{result:null},{deadline:'0'},{mode:['explore']},
  {checkedAt:'2026-02-30T00:00:00Z'},{sourceRevision:'not-a-digest'},{releaseId:7},
  {context:{label:3,boundary:'Source only'}},{context:{label:'Source',boundary:'Source only',references:'bad'}},
  {result:{outcome:'ANSWER',reasonCode:'OK',answer:'Unverified factual answer'}},
  {result:{outcome:'ABSTAIN',reasonCode:'bad code'}},{result:{outcome:'ABSTAIN',reasonCode:'NO_RELEASED_EVIDENCE',interpretation:{text:'bad'}}},
  {result:{outcome:'ABSTAIN',reasonCode:'NO_RELEASED_EVIDENCE',sourceSummary:'Wrong result channel'}},
  {result:{outcome:'ABSTAIN',reasonCode:'SOURCE_CONTEXT_ONLY',interpretation:'Wrong result channel'}},
  {result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',outputLimited:'false'}},
 ])assert.throws(()=>validate('jobs/legacy-job',{...job(),...change}),AIResponseError,JSON.stringify(change));
 const interpretation='é'.repeat(8192);
 assert.equal(validate('jobs/legacy-job',{...job(),result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',interpretation}}).result.interpretation,interpretation);
 assert.throws(()=>validate('jobs/legacy-job',{...job(),result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',interpretation:interpretation+'é'}}),AIResponseError,'text budget is UTF-8 bytes, not characters');
});

test('reference guards retain the public record and KGS routes while rejecting unsafe or unbound references',()=>{
 const valid=evidenceJob();
 for(const url of ['javascript:alert(1)','http://kansasfrontiermatrix.com/knowledge/record?id=x','//kansasfrontiermatrix.com/knowledge/record?id=x',
  'https://user:pass@kansasfrontiermatrix.com/knowledge/record?id=x','https://foreign.example/knowledge/record?id=x',
  '/knowledge/record-other?id=x','/private?id=x','/knowledge/record?query=contains space','/knowledge/record?query=back\\slash']){
  const result={...valid.result,citations:[{...valid.result.citations[0],url}]};
  assert.throws(()=>validate('jobs/legacy-job',{...valid,result}),AIResponseError,url);
 }
 for(const url of ['/knowledge/record?id=x',origin+'/knowledge/record?id=x','https://www.kansasfrontiermatrix.com/knowledge/record?id=x']){
  assert.equal(validate('jobs/legacy-job',{...valid,result:{...valid.result,citations:[{...valid.result.citations[0],url}]}}).result.citations[0].url,url);
 }
 assert.throws(()=>validate('jobs/legacy-job',{...valid,result:{...valid.result,citations:Array(5).fill(valid.result.citations[0])}}),AIResponseError);
 for(const reference of [
  {label:'Unsafe source',url:'https://kgs.ku.edu.evil.example/',role:'SOURCE_CONTEXT'},
  {label:'Invalid role',url:'https://www.kgs.ku.edu/',role:['SOURCE_CONTEXT']},
  {label:'Missing release',url:'/knowledge/record?id=x',role:'RELEASED_RECORD'},
 ])assert.throws(()=>validate('jobs/legacy-job',{...job(),context:{label:'Bound source',boundary:'Source context',references:[reference]}}),AIResponseError);
});

const facts=()=>({title:'Finney County',url:'/counties/finney',label:'Open Finney County’s page',rows:[['County seat','Garden City'],['People in the county','37,505 on July 1, 2025']]});
test('a looked-up answer and a fixed note may link the website’s own pages, and only those',()=>{
 const reply=(url,reasonCode='CHECKED_LIST_ONLY')=>validate('jobs/legacy-job',{...job(),result:{outcome:'ABSTAIN',reasonCode,sourceSummary:'Looked up.'},context:{label:'Kansas counties compared',boundary:'Not admitted evidence',references:[{label:'A page',url,role:'SITE_PAGE'}]}});
 for(const reasonCode of ['CHECKED_LIST_ONLY','SITE_NOTE'])for(const url of ['/counties','/counties?by=wheat#county-atlas','/counties/sumner#county-crops','/records#records-people','/datasets#dataset-crops','/today','/today?county=reno'])
  assert.deepEqual(reply(url,reasonCode).context.references,[{label:'A page',url,role:'SITE_PAGE'}],url);
 for(const url of ['https://evil.example/counties','//evil.example/counties','javascript:alert(1)',origin+'/counties','/private','/counties/../private','/counties/sumner/../../private','/counties?by=wheat&next=//evil.example','/counties/Sumner','/today?county=reno&next=x','/counties#a b','/knowledge/record?id=x','',null])
  assert.throws(()=>reply(url),AIResponseError,String(url));
});

test('checked facts stand only beside a reply from the model, or where one was held back',()=>{
 const reply=(result,...cards)=>validate('jobs/legacy-job',{...job(),result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',...result,checkedFacts:cards}});
 for(const result of [{interpretation:'A reply.'},{reasonCode:'MODEL_OUTPUT_UNQUALIFIED'},{reasonCode:'MODEL_CONTEXT_LIMIT'}])assert.deepEqual(reply(result,{...facts(),extra:'dropped'}).result.checkedFacts,[facts()]);
 for(const result of [{reasonCode:'CHECKED_LIST_ONLY',sourceSummary:'Looked up.'},{reasonCode:'NO_RELEASED_EVIDENCE'},{outcome:'DENY',reasonCode:'POLICY_WITHHELD'},{outcome:'ERROR',reasonCode:'MODEL_UNAVAILABLE'}])assert.throws(()=>reply(result,facts()),AIResponseError,JSON.stringify(result));
 const rows=count=>Array.from({length:count},(_,n)=>['Fact '+n,'value']);
 assert.equal(reply({},...Array(16).fill({...facts(),rows:rows(12)})).result.checkedFacts.length,16);
 assert.throws(()=>reply({},...Array(17).fill(facts())),AIResponseError);
 for(const change of [{url:'https://evil.example/'},{url:'/private'},{title:''},{title:'x'.repeat(241)},{label:null},{rows:[]},{rows:rows(13)},{rows:[['County seat']]},{rows:[['County seat','']]},{rows:[['County seat','Garden City','more']]},{rows:[['County seat',{html:'<b>'}]]},{rows:[['x'.repeat(481),'value']]},{rows:'bad'}])
  assert.throws(()=>reply({},{...facts(),...change}),AIResponseError,JSON.stringify(change).slice(0,80));
 assert.throws(()=>validate('jobs/legacy-job',{...job(),result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',checkedFacts:'bad'}}),AIResponseError);
});
