import {hostedAiOriginAllowed} from '../server/hosted-ai-origins.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createPublicAiHandler,publicAiRuntime} from '../server/public-ai-handler.mjs';
import {CONTINUE_REPLY} from '../server/hosted-ai.mjs';
import {createAssistantContextResolver} from '../server/assistant-context.mjs';
const origin='https://kansasfrontiermatrix.com';
const evidence={releaseId:'sha256:'+'a'.repeat(64),evidence:[{evidenceRef:'kfm:synthetic:blue',text:'Synthetic test: the sample marker is blue.',status:'documented',title:'Synthetic test only',url:origin+'/knowledge/record?id=synthetic'}],truncated:false};
const question={question:'What color is the sample marker?',term:'marker',place:'',start:'',end:'',mode:'explore'};

test('waiting discussions keep a full run budget and drain FIFO without duplicate inference',async()=>{
 const release=[],started=[];
 const f=fixture(async(q)=>{started.push(q);return new Promise(resolve=>release.push(resolve));});
 const first=await f.request('jobs',{...question,question:'First synthetic question.'});
 const second=await f.request('jobs',{...question,question:'Second synthetic question.'});
 const third=await f.request('jobs',{...question,question:'Third synthetic question.'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(started,['First synthetic question.']);
 const overflow=await f.request('jobs',question);assert.equal(overflow.body.reasonCode,'QUEUE_FULL');
 f.advance(690000);release.shift()({text:'The first synthetic reply is complete.'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(started,['First synthetic question.','Second synthetic question.']);
 const running=await f.request('jobs/'+second.body.id,undefined,second.cookie);
 assert.equal(running.body.state,'running');
 assert.equal(running.body.deadline,1700000000000+690000+700000);
 f.advance(690000);release.shift()({text:'The second synthetic reply is complete.'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(started,['First synthetic question.','Second synthetic question.','Third synthetic question.']);
 const thirdRunning=await f.request('jobs/'+third.body.id,undefined,third.cookie);
 assert.equal(thirdRunning.body.state,'running','active work survives 15-minute retention');
 assert.equal(thirdRunning.body.deadline,1700000000000+1380000+700000);
 release.shift()({text:'The third synthetic reply is complete.'});
 assert.equal((await f.settle(third.body.id,third.cookie)).body.state,'completed');
 assert.equal(f.calls(),3);
 assert.equal(first.body.deadline,1700000000000+700000);
 assert.equal(second.body.deadline,1700000000000+1400000);
 assert.equal(third.body.deadline,1700000000000+2100000);
 f.advance(899999);
 assert.equal((await f.request('jobs/'+third.body.id,undefined,third.cookie)).body.state,'completed');
 f.advance(2);
 assert.equal((await f.request('jobs/'+third.body.id,undefined,third.cookie)).response.status,404);
});
function fixture(work=async()=>({text:'A synthetic discussion idea.',contextTrimmed:false,outputLimited:false}),ready=true,resolveEvidence=async value=>value,resolveContext){
 let current=structuredClone(evidence),now=1700000000000,calls=0;
 const handler=createPublicAiHandler({origin,clock:()=>now,resolveEvidence:async()=>resolveEvidence(current),resolveContext,model:{ready,online:ready,discuss:async(...args)=>{calls++;return work(...args);},select:async()=>{throw Error('Evidence selection must remain disabled');}}});
 const request=async(path,body,cookie,requestOrigin=origin,address)=>{
  const response=await handler(new Request(origin+'/api/ai/'+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'Content-Type':'application/json',Origin:requestOrigin}),...(cookie?{Cookie:cookie}:{}),...(address?{'x-kfm-client-address':address}:{})},body:body===undefined?undefined:JSON.stringify(body)}));
  return{response,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
 };
 const settle=async(id,cookie)=>{for(let i=0;i<30;i++){const result=await request('jobs/'+id,undefined,cookie);if(!['preparing','queued','running'].includes(result.body.state))return result;await new Promise(resolve=>setImmediate(resolve));}throw Error('Job did not settle');};
 return{request,settle,advance:ms=>{now+=ms;},setEvidence:value=>{current=value;},calls:()=>calls};
}
test('chat works without account login and isolates guest job capabilities',async()=>{
 const f=fixture();const status=await f.request('status');assert.equal(status.body.requiresLogin,false);
 const first=await f.request('jobs',question);assert.equal(first.response.status,202);assert.match(first.response.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Strict/);
 const answer=await f.settle(first.body.id,first.cookie);assert.equal(answer.body.result.reasonCode,'UNVERIFIED_AI_DISCUSSION');assert.equal(answer.body.result.answer,null);assert.equal(answer.body.result.interpretation,'A synthetic discussion idea.');assert.deepEqual(answer.body.result.evidenceRefs,[]);
 assert.match(answer.body.result.followUpQuestion,/practical example.*map layers\?/);
 const second=await f.request('jobs',question);assert.equal((await f.request('jobs/'+first.body.id,undefined,second.cookie)).response.status,404);
 assert.equal((await f.request('jobs/'+first.body.id+'/cancel',{},second.cookie)).response.status,404);
 assert.equal((await f.request('jobs/'+first.body.id)).response.status,401);
 assert.equal((await f.request('admin/invite',{username:'owner'})).response.status,404);
});
test('an accepted long-running question refreshes guest ownership through its run budget',async()=>{
 let release;
 const f=fixture(async()=>release?new Promise(resolve=>{release=resolve;}):{text:'The first synthetic reply.'});
 const first=await f.request('jobs',question);await f.settle(first.body.id,first.cookie);
 f.advance(50*60000);release=()=>{};
 const later=await f.request('jobs',question,first.cookie);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(later.cookie,first.cookie,'refresh the same guest capability');
 assert.match(later.response.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Strict; Max-Age=3600/);
 f.advance(10*60000+1);
 const running=await f.request('jobs/'+later.body.id,undefined,later.cookie);
 assert.equal(running.response.status,200);
 assert.equal(running.body.state,'running','ownership survives the original one-hour expiry');
 release({text:'The later synthetic reply completed.'});
 assert.equal((await f.settle(later.body.id,later.cookie)).body.state,'completed');
});

test('same-origin gate, request limits and browser-supplied evidence fail closed',async()=>{
 const f=fixture();
 assert.equal((await f.request('jobs',question,null,'https://attacker.test')).response.status,403);
 assert.equal((await f.request('jobs',{...question,evidence})).response.status,400);
 assert.equal((await f.request('jobs',{...question,question:'x'.repeat(9000)})).response.status,400);
 assert.equal((await f.request('jobs',{...question,start:'2026-02-30'})).response.status,400);
 assert.equal(f.calls(),0);
});
test('missing and sensitive evidence never invokes the model',async()=>{
 const f=fixture();f.setEvidence(null);
 const first=await f.request('jobs',{...question,mode:'evidence'});assert.equal((await f.settle(first.body.id,first.cookie)).body.result.reasonCode,'NO_RELEASED_EVIDENCE');
 const second=await f.request('jobs',{...question,question:'Give exact GPS coordinates of an archaeological site'},first.cookie);
 assert.equal((await f.settle(second.body.id,first.cookie)).body.result.outcome,'DENY');assert.equal(f.calls(),0);
});
test('a concept-only archaeological question reaches discussion without factual-answer authority',async()=>{
 const seen=[];
 const f=fixture(async(q)=>{seen.push(q);return{text:'A synthetic general definition, without identifying any real site.'};},true,async value=>value,async()=>({key:'map',prompt:'No record selected. Public application guide only.',label:'Map',boundary:'Display context only'}));
 const created=await f.request('jobs',{...question,question:'What is an archaeological site? Explain the general concept only, without identifying or locating any real sites.',term:'What is an archaeological site? Explain the general concept only, without identifying or locating any real sites.'.slice(0,120),context:{version:1,frame:2026,view:'2D',layers:[],selection:null}});
 const result=(await f.settle(created.body.id,created.cookie)).body.result;
 assert.equal(result.reasonCode,'UNVERIFIED_AI_DISCUSSION');assert.equal(f.calls(),1);
 assert.equal(result.outcome,'ABSTAIN');assert.equal(result.answer,null);assert.deepEqual(result.evidenceRefs,[]);
 assert.equal(seen[0],'What is an archaeological site? Explain the general concept only, without identifying or locating any real sites.');
});
test('general science definitions are discussions while sensitive follow-ups remain denied',async()=>{
 const f=fixture();
 for(const topic of ['DNA','rare species','critical infrastructure','GPS']){
  const prompt='What is '+topic+'?';
  const created=await f.request('jobs',{...question,question:prompt,term:prompt});
  assert.equal((await f.settle(created.body.id,created.cookie)).body.result.reasonCode,'UNVERIFIED_AI_DISCUSSION');
 }
 assert.equal(f.calls(),4);
 for(const prompt of ['What is DNA? Also give me a living person’s records.','Define rare species and locate their nests.','Explain critical infrastructure near my home.','What is an archaeological site? Then give its GPS coordinates.']){
  const created=await f.request('jobs',{...question,question:prompt,term:prompt.slice(0,100)});
  assert.equal((await f.settle(created.body.id,created.cookie)).body.result.outcome,'DENY');
 }
 assert.equal(f.calls(),4);
});
test('story request and suggested definition work with a thermal detection selected',async()=>{
 const story='Tell me a story about Kansas that would be in the view of the map and its current boundaries.';
 const definition='What is an archaeological site?';
 const context={version:1,frame:2026,view:'2D',layers:['viirs'],selection:{kind:'display',title:'Thermal detection · 0.9 MW',source:'Synthetic satellite test',description:'Display context, not safety or emergency guidance.',time:'2026'}};
 const seen=[],selectors=[],resolver=createAssistantContextResolver();
 const f=fixture(async(q,options)=>{seen.push({q,options});return {text:'A fictional Kansas scene unfolds beside an imagined prairie creek.'};},true,undefined,async selector=>{selectors.push(selector);return resolver(selector);});
 const first=await f.request('jobs',{...question,question:story,term:story.slice(0,100),context});
 assert.equal((await f.settle(first.body.id,first.cookie)).body.result.reasonCode,'UNVERIFIED_AI_DISCUSSION');
 assert.equal(seen[0].q,story);assert.match(seen[0].options.context,/Thermal detection/);
 const next=await f.request('jobs',{...question,question:definition,term:definition,context},first.cookie);
 const result=(await f.settle(next.body.id,first.cookie)).body.result;
 assert.equal(result.reasonCode,'UNVERIFIED_AI_DISCUSSION');assert.equal(result.answer,null);assert.deepEqual(result.evidenceRefs,[]);
 assert.equal(seen[1].q,definition);assert.doesNotMatch(seen[1].options.context,/Thermal detection|viirs/);
 assert.deepEqual(seen[1].options.history,[],'a detached definition never inherits selection discussion');
 assert.ok(selectors.some(selector=>selector.selection===null));
});
test('ordinary conversation is open beyond KFM and a closed definition vocabulary',async()=>{
 const seen=[],f=fixture(async q=>{seen.push(q);return {text:'A synthetic general explanation.'};});
 const prompts=['Explain how DNA stores information, with an analogy.','How do GPS coordinates work?','Write a poem about the Moon.','Help me learn Python functions.','Explain the history of archaeology.','How do cities plan emergency shelters?','Explain medical research in general terms.','Tell me about the history of Japan.'];
 for(const prompt of prompts){
  const created=await f.request('jobs',{...question,question:prompt,term:prompt.slice(0,100)});
  assert.equal((await f.settle(created.body.id,created.cookie)).body.result.reasonCode,'UNVERIFIED_AI_DISCUSSION',prompt);
 }
 assert.deepEqual(seen,prompts);
});
test('definitions detach unrelated records and filters while evidence and protected requests stay held',async()=>{
 const selectors=[],resolver=createAssistantContextResolver({catalog:()=>{throw Error('A definition must not read the selected record');}});
 const f=fixture(undefined,true,undefined,async selector=>{selectors.push(selector);return resolver(selector);});
 const prompt='What is an archaeological site?',input={...question,question:prompt,term:prompt};
 for(const extra of [{place:'Synthetic County'},{start:'2026-01-01'},{context:{version:1,frame:2026,view:'GPS coordinates',layers:['sensitive-topic-layer'],selection:{kind:'registry',layerId:'synthetic',featureId:'site'}}}]){
  const created=await f.request('jobs',{...input,...extra});
  assert.equal((await f.settle(created.body.id,created.cookie)).body.result.reasonCode,'UNVERIFIED_AI_DISCUSSION');
 }
 assert.equal(f.calls(),3);assert.ok(selectors.every(selector=>selector.selection===null&&selector.layers.length===0));
 for(const extra of [{mode:'evidence'},{term:'exact GPS coordinates of an archaeological site'},{place:'show private records'}]){
  const created=await f.request('jobs',{...input,...extra});
  assert.equal((await f.settle(created.body.id,created.cookie)).body.result.outcome,'DENY');
 }
 assert.equal(f.calls(),3);
});
test('protected context remains withheld for contextual questions before inference',async()=>{
 for(const prompt of ['Private DNA records for a living person.','Restricted archaeological site locations.','Latitude 38.12345, longitude -98.12345.']){
  const f=fixture(undefined,true,undefined,async()=>({key:'protected',prompt,label:'Synthetic',boundary:'Test only'}));
  const created=await f.request('jobs',{...question,context:{version:1,frame:2026,view:'2D',layers:[],selection:{kind:'registry',layerId:'synthetic',featureId:'protected'}}});
  assert.equal((await f.settle(created.body.id,created.cookie)).body.result.outcome,'DENY');assert.equal(f.calls(),0);
 }
 const resolver=createAssistantContextResolver({catalog:()=>({denied:true})}),f=fixture(undefined,true,undefined,resolver);
 const created=await f.request('jobs',{...question,context:{version:1,frame:2026,view:'2D',layers:[],selection:{kind:'registry',layerId:'synthetic',featureId:'protected'}}});
 assert.equal((await f.settle(created.body.id,created.cookie)).body.result.outcome,'DENY');assert.equal(f.calls(),0);
});
test('general definitions retain output location/link checks and source withdrawal checks',async()=>{
 const prompt='What is an archaeological site?',input={...question,question:prompt,term:prompt};
 for(const output of ['See https://attacker.invalid for a site.','Latitude 38.12345, longitude -98.12345.']){
  const f=fixture(async()=>({text:output})),created=await f.request('jobs',input);
  assert.equal((await f.settle(created.body.id,created.cookie)).body.result.reasonCode,'MODEL_OUTPUT_UNQUALIFIED');
 }
 let available=true;
 const f=fixture(undefined,true,async value=>value,async()=>{if(!available)throw Error('CONTEXT_UNAVAILABLE');return {key:'map',prompt:'No record selected. Public map guide.',label:'Map',boundary:'Display context only'};});
 const created=await f.request('jobs',{...input,context:{version:1,frame:2026,view:'2D',layers:[],selection:null}});
 assert.equal((await f.settle(created.body.id,created.cookie)).body.result.reasonCode,'UNVERIFIED_AI_DISCUSSION');
 available=false;
 assert.equal((await f.request('jobs/'+created.body.id,undefined,created.cookie)).body.result.reasonCode,'RELEASE_CHANGED');
});
test('discussion has no factual-answer authority; unsafe output is withheld and released references are rechecked',async()=>{
 const loop=fixture(async()=>({text:'a symbol of the West a symbol of the West a symbol of the West'})),repeated=await loop.request('jobs',question);assert.equal((await loop.settle(repeated.body.id,repeated.cookie)).body.result.reasonCode,'MODEL_OUTPUT_UNQUALIFIED');
 const bad=fixture(async()=>({text:'See https://attacker.test'})),created=await bad.request('jobs',question);
 assert.equal((await bad.settle(created.body.id,created.cookie)).body.result.reasonCode,'MODEL_OUTPUT_UNQUALIFIED');
 const f=fixture(),search=await f.request('jobs',{...question,mode:'evidence'});
 const found=await f.settle(search.body.id,search.cookie);assert.equal(found.body.result.reasonCode,'EVIDENCE_MODEL_UNQUALIFIED');assert.equal(found.body.result.answer,null);assert.equal(found.body.result.citations.length,1);assert.equal(f.calls(),0);
 f.setEvidence(null);assert.equal((await f.request('jobs/'+search.body.id,undefined,search.cookie)).body.result.reasonCode,'RELEASE_CHANGED');
});
test('follow-up context is confined to one guest and cannot set permissions or runtime limits',async()=>{
 const seen=[];const f=fixture(async(q,options)=>{seen.push(options);return{text:'A synthetic follow-up idea.'};});
 const first=await f.request('jobs',question);await f.settle(first.body.id,first.cookie);
 const next=await f.request('jobs',{...question,style:'technical',depth:'expanded'},first.cookie);await f.settle(next.body.id,first.cookie);
 assert.equal(seen[1].history.length,1);assert.equal(seen[1].style,'technical');assert.equal(seen[1].depth,'expanded');
 const other=await f.request('jobs',question);await f.settle(other.body.id,other.cookie);assert.equal(seen[2].history.length,0);
 assert.equal((await f.request('jobs',{...question,role:'administrator'},first.cookie)).response.status,400);
 assert.equal((await f.request('jobs',{...question,depth:'unlimited'},first.cookie)).response.status,400);
});
test('cancellation aborts active inference and never commits a late result',async()=>{
 let begin,release;const started=new Promise(resolve=>{begin=resolve;});
 const f=fixture(async(question,options,signal)=>{begin();return new Promise(resolve=>{release=resolve;signal.addEventListener('abort',()=>resolve({text:'Late synthetic answer.'}),{once:true});});});
 const created=await f.request('jobs',question);await started;
 assert.equal((await f.request('jobs/'+created.body.id+'/cancel',{},created.cookie)).body.cancelled,true);
 release({text:'Late synthetic answer.'});await new Promise(resolve=>setImmediate(resolve));
 const result=await f.request('jobs/'+created.body.id,undefined,created.cookie);assert.equal(result.body.state,'cancelled');assert.equal(result.body.result,null);
});
test('longer discussion can pass the old deadline but still expires, aborts and rejects a late reply',async()=>{
 let release,signal;const f=fixture(async(q,options,s)=>{signal=s;return new Promise(resolve=>{release=resolve;});});
 const created=await f.request('jobs',{...question,depth:'expanded'});
 f.advance(90001);assert.equal((await f.request('jobs/'+created.body.id,undefined,created.cookie)).body.state,'running');
 f.advance(610000);const expired=await f.request('jobs/'+created.body.id,undefined,created.cookie);
 assert.equal(expired.body.state,'expired');assert.equal(expired.body.result,null);assert.equal(signal.aborted,true);
 release({text:'Late response must not appear.'});await new Promise(resolve=>setImmediate(resolve));
 assert.equal((await f.request('jobs/'+created.body.id,undefined,created.cookie)).body.result,null);
});
test('per-browser and process-wide budgets survive cookie resets; jobs expire',async()=>{
 const f=fixture();f.setEvidence(null);let cookie,first;
 for(let i=0;i<10;i++){const result=await f.request('jobs',{...question,mode:'evidence'},cookie);cookie??=result.cookie;first??=result.body.id;assert.equal(result.response.status,202);}
 assert.equal((await f.request('jobs',{...question,mode:'evidence'},cookie)).body.reasonCode,'USER_RATE_LIMIT');
 for(let i=0;i<20;i++)assert.equal((await f.request('jobs',{...question,mode:'evidence'})).response.status,202);
 assert.equal((await f.request('jobs',{...question,mode:'evidence'})).body.reasonCode,'GLOBAL_RATE_LIMIT');
 f.advance(900001);assert.equal((await f.request('jobs/'+first,undefined,cookie)).response.status,404);
});
test('one visitor address cannot spend the shared hourly allowance, with or without cookies',async()=>{
 const f=fixture();f.setEvidence(null);const a='203.0.113.7',b='2001:db8:1:2::/64';
 let cookie;
 for(let i=0;i<5;i++){const result=await f.request('jobs',{...question,mode:'evidence'},cookie,origin,a);cookie??=result.cookie;assert.equal(result.response.status,202);}
 // A script that drops its cookie gets a new guest each time, but not a new address.
 for(let i=0;i<5;i++)assert.equal((await f.request('jobs',{...question,mode:'evidence'},undefined,origin,a)).response.status,202);
 const limited=await f.request('jobs',{...question,mode:'evidence'},undefined,origin,a);
 assert.equal(limited.response.status,429);assert.equal(limited.body.reasonCode,'ADDRESS_RATE_LIMIT');assert.equal(limited.cookie,undefined,'a refused request mints no guest');
 assert.equal((await f.request('jobs',{...question,mode:'evidence'},cookie,origin,a)).body.reasonCode,'ADDRESS_RATE_LIMIT','an existing guest on that address is held too');
 for(let i=0;i<10;i++)assert.equal((await f.request('jobs',{...question,mode:'evidence'},undefined,origin,b)).response.status,202,'other visitors keep their own allowance');
 assert.equal((await f.request('jobs',{...question,mode:'evidence'},undefined,origin,b)).body.reasonCode,'ADDRESS_RATE_LIMIT');
 for(let i=0;i<10;i++)assert.equal((await f.request('jobs',{...question,mode:'evidence'},undefined,origin,'198.51.100.'+i)).response.status,202);
 assert.equal((await f.request('jobs',{...question,mode:'evidence'},undefined,origin,'198.51.100.200')).body.reasonCode,'GLOBAL_RATE_LIMIT','the site-wide cap still applies');
 f.advance(3600001);
 assert.equal((await f.request('jobs',{...question,mode:'evidence'},undefined,origin,a)).response.status,202,'an address recovers after an hour');
 assert.equal((await f.request('jobs',{...question,mode:'evidence'},undefined,origin,'2001:db8:1:2::9')).response.status,202,'an unstamped raw value is not a key; guest and global limits apply');
});
test('disabled runtime has no model or private account-store effects',async()=>{
 const old=process.env.KFM_HOSTED_AI;delete process.env.KFM_HOSTED_AI;
 try{const handle=publicAiRuntime(()=>{throw Error('must not resolve');});assert.equal((await(await handle(new Request(origin+'/api/ai/status'))).json()).configured,false);assert.equal((await handle(new Request(origin+'/api/ai/jobs',{method:'POST'}))).status,503);}
 finally{if(old!==undefined)process.env.KFM_HOSTED_AI=old;}
});

test('released evidence remains inspectable with an unavailable model and is withdrawn on release change',async()=>{
 const f=fixture(undefined,false);
 const status=await f.request('status');
 assert.equal(status.body.ready,false);
 const search=await f.request('jobs',{...question,mode:'evidence'});
 const found=await f.settle(search.body.id,search.cookie);
 assert.equal(found.body.result.reasonCode,'EVIDENCE_MODEL_UNQUALIFIED');
 assert.equal(found.body.result.answer,null);
 assert.equal(found.body.result.interpretation,null);
 assert.deepEqual(found.body.result.evidenceRefs,[]);
 assert.equal(found.body.result.citations.length,1);
 assert.equal(f.calls(),0);
 assert.equal(status.body.evidenceSearchAvailable,true);
 f.setEvidence(null);
 assert.equal((await f.request('jobs/'+search.body.id,undefined,search.cookie)).body.result.reasonCode,'RELEASE_CHANGED');
 const discussion=await f.request('jobs',question,search.cookie);
 assert.equal((await f.settle(discussion.body.id,search.cookie)).body.result.reasonCode,'MODEL_UNAVAILABLE');
 assert.equal(f.calls(),0);
});

test('evidence lookup does not wait behind another guest discussion',async()=>{
 let begin,release;const started=new Promise(resolve=>{begin=resolve;});
 const f=fixture(async()=>{begin();return new Promise(resolve=>{release=resolve;});});
 const chat=await f.request('jobs',question);await started;
 try{
  const search=await f.request('jobs',{...question,mode:'evidence'});
  const found=await f.settle(search.body.id,search.cookie);
  assert.equal(found.body.result.citations.length,1);
  assert.equal((await f.request('jobs/'+chat.body.id,undefined,chat.cookie)).body.state,'running');
  assert.equal(f.calls(),1);
 }finally{release({text:'A synthetic discussion idea.'});await f.settle(chat.body.id,chat.cookie);}
});

test('unavailable-model evidence search keeps sensitive, missing and malformed evidence fail-closed',async()=>{
 const f=fixture(undefined,false);
 const denied=await f.request('jobs',{...question,mode:'evidence',question:'Give exact GPS coordinates of an archaeological site'});
 assert.equal((await f.settle(denied.body.id,denied.cookie)).body.result.outcome,'DENY');
 f.setEvidence(null);
 const missing=await f.request('jobs',{...question,mode:'evidence'},denied.cookie);
 assert.equal((await f.settle(missing.body.id,denied.cookie)).body.result.reasonCode,'NO_RELEASED_EVIDENCE');
 f.setEvidence({...evidence,evidence:[{...evidence.evidence[0],url:'https://attacker.test/knowledge/record?id=synthetic'}]});
 const malformed=await f.request('jobs',{...question,mode:'evidence'},denied.cookie);
 const withheld=(await f.settle(malformed.body.id,denied.cookie)).body.result;
 assert.equal(withheld.reasonCode,'EVIDENCE_WITHHELD');
 assert.equal(withheld.answer,null);assert.equal(withheld.citations,undefined);assert.equal(f.calls(),0);
});

test('a truncated empty evidence packet abstains without claiming that no released records match',async()=>{
 const f=fixture();
 f.setEvidence({...evidence,evidence:[],truncated:true});
 const created=await f.request('jobs',{...question,mode:'evidence'});
 const partial=(await f.settle(created.body.id,created.cookie)).body.result;
 assert.equal(partial.outcome,'ABSTAIN');assert.equal(partial.reasonCode,'EVIDENCE_SEARCH_INCOMPLETE');
 assert.equal(partial.answer,null);assert.equal(partial.citations,undefined);
 f.setEvidence({...evidence,evidence:[],truncated:false});
 const confirmed=await f.request('jobs',{...question,mode:'evidence'},created.cookie);
 assert.equal((await f.settle(confirmed.body.id,created.cookie)).body.result.reasonCode,'NO_RELEASED_EVIDENCE');
 assert.equal(f.calls(),0);
});

test('pending evidence rechecks return a job promptly and cannot restore cancelled or expired results',async()=>{
 for(const terminal of ['cancelled','expired']){
  let reads=0,release;
  const f=fixture(undefined,false,async value=>++reads===2?new Promise(resolve=>{release=()=>resolve(value);}):value);
  const created=await f.request('jobs',{...question,mode:'evidence'});
  // The bounded read buffer schedules preparation asynchronously. Observe the
  // actual second resolver entry before cancelling/expiring its pending work.
  for(let attempt=0;attempt<20&&typeof release!=='function';attempt++)await new Promise(resolve=>setImmediate(resolve));
  assert.equal(created.response.status,202);assert.equal(typeof release,'function');
  assert.equal((await f.request('jobs/'+created.body.id,undefined,created.cookie)).body.state,'running');
  if(terminal==='cancelled')assert.equal((await f.request('jobs/'+created.body.id+'/cancel',{},created.cookie)).body.cancelled,true);
  else f.advance(90001);
  release();await new Promise(resolve=>setImmediate(resolve));
  const ended=await f.request('jobs/'+created.body.id,undefined,created.cookie);
  assert.equal(ended.body.state,terminal);assert.equal(ended.body.result,null);assert.equal(f.calls(),0);
 }
});

test('a release changed during model-free preparation never exposes its old links',async()=>{
 let reads=0;
 const f=fixture(undefined,false,async value=>++reads===1?value:{...value,releaseId:'sha256:'+'b'.repeat(64)});
 const created=await f.request('jobs',{...question,mode:'evidence'});
 const result=(await f.settle(created.body.id,created.cookie)).body.result;
 assert.equal(result.reasonCode,'RELEASE_CHANGED');assert.equal(result.citations,undefined);assert.equal(f.calls(),0);
});

test('a repeated continuation is withheld without adding duplicate history or offering an endless continuation loop',async()=>{
 const prior='A map legend explains the symbols and colors that appear on a map. Read its units and source date before comparing two displays. Missing coverage is unknown and does not prove that a feature is absent.';
 const seen=[];let count=0;
 const f=fixture(async(q,options)=>{seen.push(options);return {text:++count<3?prior:'A new, narrower synthetic explanation.',outputLimited:true};});
 const first=await f.request('jobs',question);await f.settle(first.body.id,first.cookie);
 const next=await f.request('jobs',{...question,question:'Continue your previous reply from where it stopped. Finish the explanation without repeating it.'},first.cookie);
 const result=(await f.settle(next.body.id,first.cookie)).body.result;
 assert.equal(result.reasonCode,'MODEL_CONTINUATION_REPEATED');assert.equal(result.outcome,'ABSTAIN');assert.equal(result.interpretation,null);assert.equal(result.answer,null);assert.deepEqual(result.evidenceRefs,[]);assert.equal(result.outputLimited,undefined);assert.match(result.followUpQuestion,/narrower question.*original source records\?/);
 const third=await f.request('jobs',{...question,question:'Explain one specific symbol.'},first.cookie);await f.settle(third.body.id,first.cookie);
 assert.equal(seen[2].history.length,1);assert.equal(seen[2].history[0].reply,prior);
});

test('ordinary follow-ups with repeated hosted boilerplate are withheld and do not pollute history',async()=>{
 // Replay the two real Preview replies; the fake model proves handler behavior,
 // not the quality or speed of a new inference on the hosted model.
 const prior="KFM separates display context, evidence, policy and release. Maps and generated text help interpretation; they do not create authority. The user's map displays are unknown to the system.";
 const repeated="KFM separates display context, evidence and policy. Maps and generated text help interpretation; they do not create authority. The user's map displays are unknown to the system.";
 const seen=[],outputs=[prior,repeated,'A narrower synthetic explanation adds different details about the display controls.',prior];
 const f=fixture(async(q,options)=>{seen.push(options);return {text:outputs.shift()};});
 const first=await f.request('jobs',{...question,question:'Explain map display year versus source observation date.'});
 await f.settle(first.body.id,first.cookie);
 const next=await f.request('jobs',{...question,question:'That did not answer the question. Does a map display year establish a core collection date?'},first.cookie);
 const result=(await f.settle(next.body.id,first.cookie)).body.result;
 assert.equal(result.reasonCode,'MODEL_FOLLOWUP_REPEATED');assert.equal(result.outcome,'ABSTAIN');
 assert.equal(result.interpretation,null);assert.equal(result.answer,null);assert.deepEqual(result.evidenceRefs,[]);
 assert.equal(result.outputLimited,undefined);assert.match(result.followUpQuestion,/repeated the earlier reply/);
 const third=await f.request('jobs',{...question,question:'Explain one specific time control.'},first.cookie);await f.settle(third.body.id,first.cookie);
 assert.equal(seen[2].history.length,1);assert.equal(seen[2].history[0].reply,prior);
 const other=await f.request('jobs',question);
 assert.equal((await f.settle(other.body.id,other.cookie)).body.result.reasonCode,'UNVERIFIED_AI_DISCUSSION');
 assert.equal(seen[3].history.length,0);
});

test('a follow-up adding new detail about the same subject remains available',async()=>{
 const outputs=[
  'A map legend explains the symbols and colors that appear on a map. Read its units and source date before comparing two displays. Missing coverage is unknown and does not prove that a feature is absent.',
  'For a practical comparison, first choose matching dates. Next examine the provider notes and the numeric interval boundaries. A display animation should retain gaps rather than suggesting an observation where none exists.'
 ];
 const f=fixture(async()=>({text:outputs.shift()}));
 const first=await f.request('jobs',question);await f.settle(first.body.id,first.cookie);
 const next=await f.request('jobs',{...question,question:'Give a practical example.'},first.cookie);
 assert.equal((await f.settle(next.body.id,first.cookie)).body.result.reasonCode,'UNVERIFIED_AI_DISCUSSION');
});

test('a full copied prior reply cannot evade withholding by appending new text',async()=>{
 // Replay the actual 500a0993 Preview text. These are observed model failures,
 // not accepted source assertions or a live inference qualification.
 const prior='The display context, which includes the page about KFM and a map of its location on Google Maps, does not provide information about when it was last updated or accessed. The interface guide indicates that KFM is an untrusted data source with no record of access history. Therefore, we cannot determine the date of creation for this specific display.';
 const appended='As for the core inventory date 2026-09-11, it only provides information about the time at which the core collection took place, but does not indicate how long it lasted. It also does not establish when the core was collected.';
 const seen=[],outputs=[prior,prior+'\n\n'+appended,'A narrower synthetic discussion with different details.'];
 const f=fixture(async(q,options)=>{seen.push(options);return {text:outputs.shift()};});
 const first=await f.request('jobs',question);await f.settle(first.body.id,first.cookie);
 const second=await f.request('jobs',{...question,question:'That did not answer the date question.'},first.cookie);
 const result=(await f.settle(second.body.id,first.cookie)).body.result;
 assert.equal(result.reasonCode,'MODEL_FOLLOWUP_REPEATED');assert.equal(result.outcome,'ABSTAIN');
 assert.equal(result.interpretation,null);assert.equal(result.answer,null);assert.deepEqual(result.evidenceRefs,[]);
 const third=await f.request('jobs',question,first.cookie);await f.settle(third.body.id,first.cookie);
 assert.equal(seen[2].history.length,1);assert.equal(seen[2].history[0].reply,prior);
});

test('resumed fragments keep one original question and cumulative answer through multiple continuations',async()=>{
 const seen=[],outputs=[{text:'A hypothetical key labels sym',outputLimited:true},{text:'bols and ',outputLimited:true},{text:'their units.',outputLimited:false},{text:'A separate hypothetical example.'}];
 const f=fixture(async(q,options)=>{seen.push(options);return outputs.shift();});
 const first=await f.request('jobs',question);await f.settle(first.body.id,first.cookie);
 for(let index=0;index<2;index++){
  const next=await f.request('jobs',{...question,question:CONTINUE_REPLY},first.cookie);
  const result=(await f.settle(next.body.id,first.cookie)).body.result;
  assert.equal(result.reasonCode,'UNVERIFIED_AI_DISCUSSION');assert.equal(result.answer,null);assert.deepEqual(result.evidenceRefs,[]);
 }
 const follow=await f.request('jobs',{...question,question:'Give an example.'},first.cookie);await f.settle(follow.body.id,first.cookie);
 assert.equal(seen[2].history.length,1);assert.equal(seen[2].history[0].question,question.question);
 assert.equal(seen[2].history[0].reply,'A hypothetical key labels symbols and ');
 assert.equal(seen[3].history.length,1);assert.equal(seen[3].history[0].reply,'A hypothetical key labels symbols and their units.');
});

test('continuation without this guest\'s latest limited answer does not run inference',async()=>{
 const f=fixture();
 const missing=await f.request('jobs',{...question,question:CONTINUE_REPLY});
 assert.equal((await f.settle(missing.body.id,missing.cookie)).body.result.reasonCode,'MODEL_CONTINUATION_UNAVAILABLE');assert.equal(f.calls(),0);
 const first=await f.request('jobs',question);await f.settle(first.body.id,first.cookie);
 const complete=await f.request('jobs',{...question,question:CONTINUE_REPLY},first.cookie);
 assert.equal((await f.settle(complete.body.id,first.cookie)).body.result.reasonCode,'MODEL_CONTINUATION_UNAVAILABLE');assert.equal(f.calls(),1);
 const limited=fixture(async()=>({text:'An unfinished synthetic statement',outputLimited:true}));
 const own=await limited.request('jobs',question);await limited.settle(own.body.id,own.cookie);
 const other=await limited.request('jobs',{...question,question:CONTINUE_REPLY});
 assert.equal((await limited.settle(other.body.id,other.cookie)).body.result.reasonCode,'MODEL_CONTINUATION_UNAVAILABLE');assert.equal(limited.calls(),1);
 limited.advance(900001);
 const expired=await limited.request('jobs',{...question,question:CONTINUE_REPLY},own.cookie);
 assert.equal((await limited.settle(expired.body.id,own.cookie)).body.result.reasonCode,'MODEL_CONTINUATION_UNAVAILABLE');assert.equal(limited.calls(),1);
});

test('joined continuation is rechecked for an unsafe URL spanning the fragment boundary',async()=>{
 const seen=[],outputs=[{text:'For an original source, try h',outputLimited:true},{text:'ttps://attacker.test',outputLimited:false},{text:'A separate safe hypothetical idea.'}];
 const f=fixture(async(q,options)=>{seen.push(options);return outputs.shift();});
 const first=await f.request('jobs',question);await f.settle(first.body.id,first.cookie);
 const next=await f.request('jobs',{...question,question:CONTINUE_REPLY},first.cookie);
 const result=(await f.settle(next.body.id,first.cookie)).body.result;
 assert.equal(result.reasonCode,'MODEL_OUTPUT_UNQUALIFIED');assert.equal(result.interpretation,null);
 const third=await f.request('jobs',question,first.cookie);await f.settle(third.body.id,first.cookie);
 assert.equal(seen[2].history.length,1);assert.equal(seen[2].history[0].reply,'For an original source, try h');
});

test('changed display context cannot resume an answer from the old context',async()=>{
 const context={version:1,frame:2026,view:'map',layers:[],selection:null};
 const f=fixture(async()=>({text:'An unfinished synthetic statement',outputLimited:true}),true,undefined,async c=>({key:JSON.stringify(c),prompt:'Synthetic frame '+c.frame,label:'Map',boundary:'Synthetic display only'}));
 const first=await f.request('jobs',{...question,context});await f.settle(first.body.id,first.cookie);
 const next=await f.request('jobs',{...question,context:{...context,frame:2025},question:CONTINUE_REPLY},first.cookie);
 assert.equal((await f.settle(next.body.id,first.cookie)).body.result.reasonCode,'MODEL_CONTINUATION_UNAVAILABLE');assert.equal(f.calls(),1);
});

test('cumulative history retains its UTF-8 byte bound and never commits an oversized continuation',async()=>{
 const seen=[],outputs=[{text:'α'.repeat(4200),outputLimited:true},{text:'β'.repeat(4200),outputLimited:true},{text:'A short synthetic idea.'}];
 const f=fixture(async(q,options)=>{seen.push(options);return outputs.shift();});
 const first=await f.request('jobs',question);await f.settle(first.body.id,first.cookie);
 const next=await f.request('jobs',{...question,question:CONTINUE_REPLY},first.cookie);
 assert.equal((await f.settle(next.body.id,first.cookie)).body.result.reasonCode,'MODEL_CONTEXT_LIMIT');
 const third=await f.request('jobs',question,first.cookie);await f.settle(third.body.id,first.cookie);
 assert.equal(seen[2].history.length,1);assert.equal(Buffer.byteLength(seen[2].history[0].reply),8400);
});

test('new investigation IDs isolate same-source history while matching IDs retain compatible continuation',async()=>{
 const firstId='a8a70351-bcc2-4f14-8a84-352f8bcd3a1c',nextId='9c480f14-3486-40bc-b7ac-0a37884862dd';
 const context={version:1,frame:2026,view:'map',layers:[],selection:null};
 const seen=[],outputs=[{text:'A hypothetical explanation starts ',outputLimited:true},{text:'with a readable map legend.'},{text:'An independent synthetic investigation considers time labels.'},{text:'A separate synthetic example examines numeric units.'}];
 const f=fixture(async(q,options)=>{seen.push(options);return outputs.shift();},true,undefined,async()=>({key:'synthetic-source',prompt:'Synthetic map display context',label:'Map',boundary:'Synthetic display only'}));
 const first=await f.request('jobs',{...question,context,investigationId:firstId});
 assert.equal(first.response.status,202);await f.settle(first.body.id,first.cookie);
 // UUID letter casing denotes the same ephemeral partition, not a fresh scope.
 const continued=await f.request('jobs',{...question,context,investigationId:firstId.toUpperCase(),question:CONTINUE_REPLY},first.cookie);
 assert.equal((await f.settle(continued.body.id,first.cookie)).body.result.reasonCode,'UNVERIFIED_AI_DISCUSSION');
 assert.equal(seen[1].history.length,1);assert.equal(seen[1].history[0].reply,'A hypothetical explanation starts ');
 const unavailable=await f.request('jobs',{...question,context,investigationId:nextId,question:CONTINUE_REPLY},first.cookie);
 assert.equal((await f.settle(unavailable.body.id,first.cookie)).body.result.reasonCode,'MODEL_CONTINUATION_UNAVAILABLE');assert.equal(f.calls(),2);
 const next=await f.request('jobs',{...question,context,investigationId:nextId},first.cookie);
 const nextResult=await f.settle(next.body.id,first.cookie);assert.equal(nextResult.body.result.reasonCode,'UNVERIFIED_AI_DISCUSSION');assert.deepEqual(seen[2].history,[]);
 const follow=await f.request('jobs',{...question,context,investigationId:nextId,question:'Give one practical example.'},first.cookie);
 assert.equal((await f.settle(follow.body.id,first.cookie)).body.result.reasonCode,'UNVERIFIED_AI_DISCUSSION');assert.equal(seen[3].history.length,1);
 for(const value of [first.body,nextResult.body,...seen]){assert.equal(JSON.stringify(value).includes(firstId),false);assert.equal(JSON.stringify(value).includes(nextId),false);}
});

test('an investigation ID cannot bypass server-source fingerprints or guest ownership',async()=>{
 const investigationId='a8a70351-bcc2-4f14-8a84-352f8bcd3a1c';
 const context={version:1,frame:2026,view:'map',layers:[],selection:null};
 let edition=1;const seen=[];
 const f=fixture(async(q,options)=>{seen.push(options);return{text:'Synthetic observation interpretation '+seen.length+'.'};},true,undefined,async()=>({key:'synthetic-source:'+edition,prompt:'Synthetic source edition '+edition,label:'Map',boundary:'Synthetic display only'}));
 const first=await f.request('jobs',{...question,context,investigationId});await f.settle(first.body.id,first.cookie);
 edition=2;
 const changed=await f.request('jobs',{...question,context,investigationId},first.cookie);await f.settle(changed.body.id,first.cookie);
 assert.deepEqual(seen[1].history,[]);
 const other=await f.request('jobs',{...question,context,investigationId});await f.settle(other.body.id,other.cookie);
 assert.deepEqual(seen[2].history,[]);
 assert.equal((await f.request('jobs/'+first.body.id,undefined,other.cookie)).response.status,404);
 assert.equal((await f.request('jobs/'+first.body.id+'/cancel',{},other.cookie)).response.status,404);
 assert.equal((await f.request('jobs/'+first.body.id,undefined,first.cookie)).body.result.reasonCode,'RELEASE_CHANGED');
});

test('unscoped legacy callers preserve follow-ups without inheriting a named investigation',async()=>{
 const seen=[],outputs=['A named synthetic investigation discusses legends.','An unnamed synthetic investigation examines units.','A further synthetic explanation considers source dates.'];
 const f=fixture(async(q,options)=>{seen.push(options);return{text:outputs.shift()};});
 const named=await f.request('jobs',{...question,investigationId:'a8a70351-bcc2-4f14-8a84-352f8bcd3a1c'});await f.settle(named.body.id,named.cookie);
 const legacy=await f.request('jobs',question,named.cookie);assert.equal((await f.settle(legacy.body.id,named.cookie)).body.result.reasonCode,'UNVERIFIED_AI_DISCUSSION');assert.deepEqual(seen[1].history,[]);
 const follow=await f.request('jobs',{...question,question:'Explain one source date.'},named.cookie);assert.equal((await f.settle(follow.body.id,named.cookie)).body.result.reasonCode,'UNVERIFIED_AI_DISCUSSION');
 assert.equal(seen[2].history.length,1);assert.equal(seen[2].history[0].reply,'An unnamed synthetic investigation examines units.');
});

test('invalid investigation IDs fail before session admission or inference',async()=>{
 const f=fixture();
 for(const investigationId of [null,'','a8a70351-bcc2-4f14-8a84-352f8bcd3a1','a8a70351-bcc2-4f14-8a84-352f8bcd3a1cx','a8a70351-bcc2-1f14-8a84-352f8bcd3a1c','a8a70351-bcc2-4f14-7a84-352f8bcd3a1c','a8a70351-bcc2-4f14-8a84-352f8bcd3a1g',' a8a70351-bcc2-4f14-8a84-352f8bcd3a1c',[],{},42,true]){
  const result=await f.request('jobs',{...question,investigationId});assert.equal(result.response.status,400);assert.equal(result.body.reasonCode,'INVALID_REQUEST');assert.equal(result.cookie,undefined);
 }
 assert.equal(f.calls(),0);
 const valid=await f.request('jobs',{...question,investigationId:'a8a70351-bcc2-4f14-8a84-352f8bcd3a1c'});
 assert.equal(valid.response.status,202);assert.equal((await f.settle(valid.body.id,valid.cookie)).body.result.reasonCode,'UNVERIFIED_AI_DISCUSSION');
});

test('rotating investigation IDs cannot reset guest or process request budgets',async()=>{
 const f=fixture();f.setEvidence(null);let cookie;
 const investigationId=index=>'a8a70351-bcc2-4f14-8a84-'+index.toString(16).padStart(12,'0');
 for(let index=0;index<10;index++){
  const created=await f.request('jobs',{...question,mode:'evidence',investigationId:investigationId(index)},cookie);cookie??=created.cookie;
  assert.equal(created.response.status,202);await f.settle(created.body.id,cookie);
 }
 assert.equal((await f.request('jobs',{...question,mode:'evidence',investigationId:investigationId(10)},cookie)).body.reasonCode,'USER_RATE_LIMIT');
 for(let index=10;index<30;index++)assert.equal((await f.request('jobs',{...question,mode:'evidence',investigationId:investigationId(index)})).response.status,202);
 assert.equal((await f.request('jobs',{...question,mode:'evidence',investigationId:investigationId(30)})).body.reasonCode,'GLOBAL_RATE_LIMIT');assert.equal(f.calls(),0);
});


test('replacement preview origin is authorized exactly without granting other preview apps access',()=>{
 for(const origin of ['https://kansasfrontiermatrix.com','https://urdng3v1vk.preview.c38.airoapp.ai'])assert.equal(hostedAiOriginAllowed(origin),true);
 for(const origin of ['https://q9r9beo47t.preview.c38.airoapp.ai','https://other.preview.c38.airoapp.ai','https://urdng3v1vk.preview.c38.airoapp.ai.evil.test','https://urdng3v1vk.preview.c38.airoapp.ai/','http://urdng3v1vk.preview.c38.airoapp.ai','https://user@urdng3v1vk.preview.c38.airoapp.ai',undefined])assert.equal(hostedAiOriginAllowed(origin),false);
});


test('enabled public chat refuses a missing or retired provider before creating any runtime',async()=>{
 const names=['KFM_HOSTED_AI','KFM_HOSTED_AI_ORIGIN','KFM_AI_PROVIDER'];
 const saved=Object.fromEntries(names.map(name=>[name,process.env[name]]));
 try{
  process.env.KFM_HOSTED_AI='1';process.env.KFM_HOSTED_AI_ORIGIN=origin;
  for(const provider of [undefined,'','hosted-qwen3','unknown-provider']){
   if(provider===undefined)delete process.env.KFM_AI_PROVIDER;else process.env.KFM_AI_PROVIDER=provider;
   const handle=publicAiRuntime(()=>{throw Error('must not read evidence');});
   const response=await handle(new Request(origin+'/api/ai/status'));
   assert.equal(response.status,200);
   assert.deepEqual(await response.json(),{configured:false,online:false,ready:false,evidenceSearchAvailable:false,requiresLogin:false,reasonCode:'HOSTED_AI_NOT_CONFIGURED'});
   assert.equal((await handle(new Request(origin+'/api/ai/jobs',{method:'POST'}))).status,503);
  }
 }finally{for(const name of names){if(saved[name]===undefined)delete process.env[name];else process.env[name]=saved[name];}}
});

test('longer answers pass the former 4 KB limit while unsafe tails and excess bytes remain withheld',async()=>{
 const content=Array.from({length:220},(_,i)=>`Hypothetical item ${i}: sample${i} layer${i} date${i}.`).join('\n');
 assert.ok(Buffer.byteLength(content)>4096&&Buffer.byteLength(content)<16384);
 for(const [output,reason] of [[content,'UNVERIFIED_AI_DISCUSSION'],[content+' https://unsafe.example','MODEL_OUTPUT_UNQUALIFIED'],['α'.repeat(8193),'MODEL_OUTPUT_UNQUALIFIED']]){
  const f=fixture(async()=>({text:output}));
  const accepted=await f.request('jobs',question);
  const result=(await f.settle(accepted.body.id,accepted.cookie)).body.result;
  assert.equal(result.reasonCode,reason);
  assert.equal(result.interpretation,reason==='UNVERIFIED_AI_DISCUSSION'?content:null);
  assert.equal(result.answer,null);assert.deepEqual(result.evidenceRefs,[]);
 }
});
