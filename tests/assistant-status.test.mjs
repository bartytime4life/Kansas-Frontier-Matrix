import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import * as surfaces from '../app/assistant-surfaces.mjs';
import ts from 'typescript';
import {readFile} from 'node:fs/promises';
import {componentHarness,findNode,settle} from './component-harness.mjs';
import {COUNTY_SEATS_SOURCE,countySeatAnswer} from '../server/kansas-county-seats.mjs';
const investigation=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(await readFile(new URL('../app/assistant-investigation.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
const responseContract=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(await readFile(new URL('../app/assistant/response-contract.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
const boundedJson=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(await readFile(new URL('../app/bounded-json.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));

async function workspace(fetch,props={},fields={},extra={}){
 const polls=[];
 const h=await componentHarness(new URL('../app/assistant/workspace.tsx',import.meta.url),{'./workspace.module.css':{default:{}},'../assistant-surfaces.mjs':surfaces,'../assistant-investigation':investigation,'../bounded-json':boundedJson,'./response-contract':responseContract},{fetch,Response,TextEncoder,crypto:{randomUUID},FormData:class {get(name){return fields[name]??null;}},document:{hidden:false,addEventListener(){},removeEventListener(){}},queueMicrotask,setInterval:fn=>{polls.push(fn);return polls.length;},clearInterval:()=>{},...extra});
 const render=(next=props)=>{const tree=h.render(h.exports.default,next);h.commit();return tree;};
 render();await settle();
 return {h,polls,render};
}
const ready=()=>Response.json({configured:true,online:true,ready:true,evidenceSearchAvailable:true,requiresLogin:false});
const text=node=>[node?.props?.children].flat(Infinity).map(value=>typeof value==='string'?value:typeof value==='object'?text(value):'').join(' ');
const status=tree=>findNode(tree,node=>node.props?.role==='status');
const send=tree=>findNode(tree,node=>node.type==='button'&&node.props.children==='Send');
const message=tree=>findNode(tree,node=>node.type==='textarea');
const alert=tree=>findNode(tree,node=>node.props?.role==='alert');
const lifecycleFocus=(record='one')=>({title:'Synthetic '+record,detail:'Synthetic source context',context:{version:1,frame:2026,view:'2D',layers:[],selection:{kind:'knowledge',recordId:record}}});
const deferred=()=>{let resolve,reject;const promise=new Promise((done,fail)=>{resolve=done;reject=fail;});return {promise,resolve,reject};};

async function contractQuestion(view,prompt='Keep this question tied to its own response.'){
 message(view.render()).props.onChange({target:{value:prompt}});
 await findNode(view.render(),node=>node.type==='form').props.onSubmit({preventDefault(){},currentTarget:{}});
 view.render();await settle();await settle();return view.render();
}

test('AI response contract: malformed readiness cannot enable Send and recovery retains the draft',async()=>{
 for(const invalid of [
  {configured:'false',online:'true',ready:'true'},
  {configured:false,online:false,ready:true},
  {configured:true,online:true,ready:true,evidenceSearchAvailable:'true'},
  {configured:true,online:true,ready:true,requiresLogin:true},
 ]){
  let recovered=false;
  const view=await workspace(async()=>recovered?ready():Response.json(invalid));
  try{
   message(view.render()).props.onChange({target:{value:'Keep the unsent draft.'}});
   let tree=view.render();assert.equal(alert(tree)?.props['data-ai-error'],'AI_RESPONSE_INVALID');assert.equal(send(tree).props.disabled,true);
   recovered=true;await view.polls[0]();await settle();tree=view.render();
   assert.equal(alert(tree),undefined);assert.equal(message(tree).props.value,'Keep the unsent draft.');assert.equal(send(tree).props.disabled,false);
  }finally{view.h.dispose();}
 }
});

test('AI response contract: a different job ID cannot end the accepted question or enter its history',async()=>{
 const timers=[];let reads=0,posts=0;
 const view=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(url.endsWith('/cancel'))return Response.json({cancelled:true});
  if(options.method==='POST'){posts++;return Response.json({id:'contract-owned'});}
  return Response.json({id:++reads===1?'other-job':'contract-owned',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',interpretation:reads===1?'WRONG_JOB_CONTENT':'OWNED_REPLY'}});
 },{},{},{setTimeout:callback=>(timers.push(callback),timers.length),clearTimeout(){}});
 try{
  let tree=await contractQuestion(view);assert.match(text(tree),/accepted question is retained/i);assert.doesNotMatch(text(tree),/WRONG_JOB_CONTENT/);assert.equal(posts,1);
  assert.equal(timers.length,1);await timers.shift()();await settle();tree=view.render();
  assert.equal(alert(tree),undefined);assert.match(text(tree),/OWNED_REPLY/);assert.equal(posts,1);
 }finally{view.h.dispose();}
});

test('AI response contract: unknown states, inconsistent results and malformed render fields stay out of turns',async()=>{
 for(const patch of [
  {state:'invented-terminal'}, {state:'running'}, {result:null},
  {result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',interpretation:{private:'invalid'}}},
  {result:{outcome:'ANSWER',reasonCode:'UNVERIFIED_AI_DISCUSSION',answer:'UNSUPPORTED_FACT'}},
  {result:{outcome:'ABSTAIN',reasonCode:'NO_RELEASED_EVIDENCE',citations:[{title:'Unsafe',evidenceRef:'x',url:'javascript:alert(1)'}]}},
 ]){
  const view=await workspace(async(url,options)=>url.endsWith('/status')?ready():url.endsWith('/cancel')?Response.json({cancelled:true}):options.method==='POST'?Response.json({id:'contract-shape'}):Response.json({id:'contract-shape',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'NO_RELEASED_EVIDENCE'},...patch}),{},{},{setTimeout:()=>1,clearTimeout(){}});
  try{const tree=await contractQuestion(view);assert.match(text(tree),/accepted question is retained/i);assert.equal(findNode(tree,node=>node.type?.name==='DiscussionText'),undefined);assert.doesNotMatch(text(tree),/UNSUPPORTED_FACT/);}
  finally{view.h.dispose();}
 }
});

test('AI response contract: a mismatched fresh export read cannot copy another response',async()=>{
 const copied=[];let reads=0;
 const view=await workspace(async(url,options)=>url.endsWith('/status')?ready():url.endsWith('/cancel')?Response.json({cancelled:true}):options.method==='POST'?Response.json({id:'synthetic-export'}):Response.json(++reads===1?exportJob():{...exportJob(),id:'different-export',result:{...exportJob().result,sourceSummary:'OTHER_JOB_EXPORT'}}),{},{},{navigator:{clipboard:{async writeText(value){copied.push(value);}}}});
 try{
  let tree=await contractQuestion(view);await findNode(tree,node=>node.type==='button'&&node.props.children==='Copy investigation').props.onClick();await settle();tree=view.render();
  assert.deepEqual(copied,[]);assert.match(text(tree),/could not be saved/i);assert.doesNotMatch(text(tree),/OTHER_JOB_EXPORT/);
 }finally{view.h.dispose();}
});

test('AI response contract: a mismatched source recheck cannot inspect a different reply',async()=>{
 let reads=0,inspected=0;
 const view=await workspace(async(url,options)=>url.endsWith('/status')?ready():url.endsWith('/cancel')?Response.json({cancelled:true}):options.method==='POST'?Response.json({id:'synthetic-export'}):Response.json(++reads===1?exportJob():{...exportJob(),id:'different-recheck'}),{focus:lifecycleFocus(),onInspectSources(){inspected++;return true;}});
 try{
  let tree=await contractQuestion(view);await findNode(tree,node=>node.type==='button'&&node.props.children==='Inspect source in Evidence').props.onClick({currentTarget:{}});await settle();tree=view.render();
  assert.equal(inspected,0);assert.match(text(tree),/could not be rechecked/i);
 }finally{view.h.dispose();}
});

test('AI response contract: malformed cancellation never claims that the server request ended',async()=>{
 const pending=deferred();
 const view=await workspace(async(url,options)=>url.endsWith('/status')?ready():url.endsWith('/cancel')?Response.json({cancelled:'false'}):options.method==='POST'?Response.json({id:'cancel-shape'}):pending.promise);
 try{
  let tree=await contractQuestion(view);await findNode(tree,node=>node.type==='button'&&node.props.children==='Stop').props.onClick();await settle();tree=view.render();
  assert.match(text(tree),/cancellation could not be confirmed/i);assert.doesNotMatch(text(tree),/had already ended/i);
 }finally{pending.resolve(Response.json({id:'cancel-shape',state:'cancelled',deadline:0,result:null}));view.h.dispose();}
});

test('AI response contract: an invalid admission deadline retains the draft and cancels its known opaque ID',async()=>{
 const cancelled=[];let reads=0;
 const view=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(url.endsWith('/cancel')){cancelled.push(url);return Response.json({cancelled:true});}
  if(options.method==='POST')return Response.json({id:'invalid-deadline',deadline:'not-a-number'});
  reads++;return Response.json({id:'invalid-deadline',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'NO_RELEASED_EVIDENCE'}});
 });
 try{
  const tree=await contractQuestion(view,'Retain this draft after an invalid admission.');
  assert.equal(message(tree).props.value,'Retain this draft after an invalid admission.');assert.deepEqual(cancelled,['/api/ai/jobs/invalid-deadline/cancel']);assert.equal(reads,0);
  assert.match(text(tree),/AI response could not be verified/i);
 }finally{view.h.dispose();}
});

test('AI response contract: a malformed late admission is still cancelled after context change or unmount',async()=>{
 for(const unmount of [false,true]){
  const admission=deferred(),cancelled=[];let reads=0;
  const view=await workspace(async(url,options)=>{
   if(url.endsWith('/status'))return ready();
   if(url.endsWith('/cancel')){cancelled.push(url);return Response.json({cancelled:true});}
   if(options.method==='POST')return admission.promise;
   reads++;throw Error('An invalid admission must not start polling.');
  },{focus:lifecycleFocus()});
  try{
   message(view.render()).props.onChange({target:{value:'Keep this obsolete question.'}});
   const submitted=findNode(view.render(),node=>node.type==='form').props.onSubmit({preventDefault(){},currentTarget:{}});
   if(unmount)view.h.dispose();else view.render({focus:lifecycleFocus('two')});
   admission.resolve(Response.json({id:'late-invalid',deadline:'invalid'}));await submitted;await settle();
   assert.deepEqual(cancelled,['/api/ai/jobs/late-invalid/cancel']);assert.equal(reads,0);
   if(!unmount){const tree=view.render({focus:lifecycleFocus('two')});assert.doesNotMatch(text(tree),/AI response could not be verified/i);assert.equal(message(tree).props.value,'Keep this obsolete question.');}
  }finally{admission.resolve(ready());if(!unmount)view.h.dispose();}
 }
});

test('AI response contract: the existing request timeout cancels an unfinished successful body',async()=>{
 const budget=new AbortController();let cancelled=0,reads=0;
 const body=new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode('{"configured":true,"online":true,"ready":true}'));},cancel(){cancelled++;}});
 const view=await workspace(async()=>{reads++;return new Response(body);},{},{},{AbortSignal:{timeout(milliseconds){assert.equal(milliseconds,12000);return budget.signal;},any:signals=>AbortSignal.any(signals)}});
 try{
  assert.equal(reads,1);assert.equal(cancelled,0);
  assert.equal(send(view.render()).props.disabled,true,'a complete JSON prefix without body completion is not accepted');
  budget.abort(new DOMException('Synthetic request timeout','TimeoutError'));await settle();await settle();
  const tree=view.render();assert.equal(alert(tree)?.props['data-ai-error'],'AI_STATUS_TIMEOUT');assert.equal(cancelled,1);assert.equal(send(tree).props.disabled,true);
 }finally{budget.abort();view.h.dispose();}
});

test('AI response contract: oversized successful JSON is bounded before readiness can be accepted',async()=>{
 for(const declared of [true,false]){
  const payload=JSON.stringify({configured:true,online:true,ready:true,padding:'x'.repeat(200_000)});let cancelled=0;
  const bytes=new TextEncoder().encode(payload),body=new ReadableStream({start(controller){for(let offset=0;offset<bytes.length;offset+=16000)controller.enqueue(bytes.subarray(offset,offset+16000));controller.close();},cancel(){cancelled++;}});
  const view=await workspace(async()=>new Response(body,{headers:declared?{'Content-Length':String(bytes.length)}:{}}));
  try{await settle();await settle();const tree=view.render();assert.equal(alert(tree)?.props['data-ai-error'],'AI_RESPONSE_INVALID');assert.equal(cancelled,1);assert.equal(send(tree).props.disabled,true);}
  finally{view.h.dispose();}
 }
});

test('place discovery does not start the AI model and returning to Find stops readiness checks',async()=>{
 const requests=[],discovery={query:'',items:[],status:'Ready',busy:false,onQuery(){},onChoose(){}};
 const {h,polls,render}=await workspace(async url=>{requests.push(url);return ready();},{discovery});
 try{
  let tree=render();assert.equal(text(status(tree)),'Places & layers · no AI required');assert.equal(requests.length,0);
  findNode(tree,node=>node.type==='button'&&node.props.children==='Ask').props.onClick();render();await settle();
  tree=render();assert.deepEqual(requests,['/api/ai/status']);assert.equal(text(status(tree)),'AI model ready');
  findNode(tree,node=>node.type==='button'&&node.props.children==='Find').props.onClick();render();await settle();
  await polls[0]();assert.equal(requests.length,1,'a stale timer cannot restart AI after returning to Find');
 }finally{h.dispose();}
});

test('slow model readiness checks never overlap even when several polling ticks pass',async()=>{
 const first=deferred();let requests=0;
 const {h,polls,render}=await workspace(async()=>++requests===1?first.promise:ready());
 try{
  assert.equal(requests,1);await polls[0]();await polls[0]();assert.equal(requests,1);
  first.resolve(ready());await settle();assert.equal(text(status(render())),'AI model ready');
  await polls[0]();assert.equal(requests,2,'the next completed cycle can refresh readiness');
 }finally{first.resolve(ready());h.dispose();}
});

test('cold model startup is described as starting while the map and evidence remain available',async()=>{
 const {h,render}=await workspace(async()=>Response.json({configured:true,online:true,ready:false,evidenceSearchAvailable:true}));
 try{
  const tree=render();assert.equal(text(status(tree)),'Loading model…');
  assert.match(text(tree),/model is starting/i);assert.doesNotMatch(text(tree),/AI discussion is unavailable/);
 }finally{h.dispose();}
});

test('non-JSON AI failures expose only bounded HTTP diagnostics and preserve the question draft',async()=>{
 const {h,render}=await workspace(async()=>new Response('<html>PRIVATE_INTERNAL_ERROR_BODY</html>',{status:503,headers:{'Content-Type':'text/html'}}));
 try{
  let tree=render();message(tree).props.onChange({target:{value:'Keep this unsent question.'}});tree=render();
  assert.equal(alert(tree).props['data-ai-error'],'AI_RESPONSE_INVALID');assert.equal(alert(tree).props['data-http-status'],503);
  assert.doesNotMatch(text(tree),/PRIVATE_INTERNAL_ERROR_BODY|<html>/);assert.equal(message(tree).props.value,'Keep this unsent question.');
  assert.equal(send(tree).props.disabled,true);
 }finally{h.dispose();}
});

test('readiness diagnostics never disclose arbitrary exception text and clear after recovery',async()=>{
 let connected=false;
 const {h,polls,render}=await workspace(async()=>{if(!connected)throw new Error('PRIVATE_ERROR_WITH_INTERNAL_URL');return ready();});
 try{
  let tree=render();assert.equal(alert(tree).props['data-ai-error'],'AI_CONNECTION_UNAVAILABLE');assert.equal(alert(tree).props['data-http-status'],undefined);
  assert.doesNotMatch(text(tree),/PRIVATE_ERROR_WITH_INTERNAL_URL/);
  connected=true;await polls[0]();tree=render();assert.equal(alert(tree),undefined);assert.equal(text(status(tree)),'AI model ready');
 }finally{h.dispose();}
});

test('entering Find aborts a pending readiness read and its late completion stays obsolete',async()=>{
 const first=deferred(),signals=[],discovery={query:'',items:[],status:'Ready',busy:false,onQuery(){},onChoose(){}};
 const {h,polls,render}=await workspace(async(_url,options)=>{signals.push(options.signal);return signals.length===1?first.promise:ready();},{discovery});
 try{
  findNode(render(),node=>node.type==='button'&&node.props.children==='Ask').props.onClick();render();await settle();assert.equal(signals.length,1);
  findNode(render(),node=>node.type==='button'&&node.props.children==='Find').props.onClick();render();assert.equal(signals[0].aborted,true);
  first.resolve(Response.json({reasonCode:'AI_ORIGIN_HOLD'},{status:503}));await settle();await polls[0]();assert.equal(signals.length,1);
  findNode(render(),node=>node.type==='button'&&node.props.children==='Ask').props.onClick();render();await settle();
  const tree=render();assert.equal(signals.length,2);assert.equal(alert(tree),undefined);assert.equal(text(status(tree)),'AI model ready');
 }finally{first.resolve(ready());h.dispose();}
});

test('A to B to A cannot resurrect a late accepted question and its opaque job is cancelled',async()=>{
 const admission=deferred(),cancelled=[],focus=lifecycleFocus();
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(url.endsWith('/cancel')){cancelled.push(url);return Response.json({cancelled:true});}
  if(options.method==='POST')return admission.promise;
  return Response.json({id:'late-admission',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',interpretation:'OBSOLETE_REPLY'}});
 },{focus});
 try{
  let tree=render();message(tree).props.onChange({target:{value:'Preserve this question draft.'}});tree=render();
  const submitted=findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
  render({focus:lifecycleFocus('two')});await settle();render({focus});await settle();
  admission.resolve(Response.json({id:'late-admission'}));await submitted;tree=render();await settle();tree=render();
  assert.deepEqual(cancelled,['/api/ai/jobs/late-admission/cancel']);
  assert.doesNotMatch(text(tree),/OBSOLETE_REPLY/);
  assert.equal(message(tree).props.value,'Preserve this question draft.');
 }finally{h.dispose();}
});

test('accepting a question never erases a newer draft typed while admission was pending',async()=>{
 const admission=deferred();
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(url.endsWith('/cancel'))return Response.json({cancelled:true});
  if(options.method==='POST')return admission.promise;
  return Response.json({id:'draft-preserving',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'NO_RELEASED_EVIDENCE'}});
 });
 try{
  let tree=render();message(tree).props.onChange({target:{value:'First submitted question.'}});tree=render();
  const submitted=findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
  tree=render();message(tree).props.onChange({target:{value:'Keep this next unsent draft.'}});render();
  admission.resolve(Response.json({id:'draft-preserving'}));await submitted;tree=render();assert.equal(message(tree).props.value,'Keep this next unsent draft.');
 }finally{h.dispose();}
});

test('a result read already in flight cannot revive a request after A to B to A',async()=>{
 const response=deferred(),focus=lifecycleFocus();let reads=0,cancellations=0;
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(url.endsWith('/cancel')){cancellations++;return Response.json({cancelled:true});}
  if(options.method==='POST')return Response.json({id:'old-read'});
  reads++;return response.promise;
 },{focus});
 try{
  let tree=render();message(tree).props.onChange({target:{value:'Explain the original selection.'}});tree=render();
  await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
  render();await settle();assert.equal(reads,1);
  render({focus:lifecycleFocus('two')});await settle();render({focus});await settle();
  response.resolve(Response.json({id:'old-read',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',interpretation:'OBSOLETE_POLL_REPLY'}}));
  await settle();tree=render();
  assert.equal(cancellations,1);assert.doesNotMatch(text(tree),/OBSOLETE_POLL_REPLY/);
 }finally{h.dispose();}
});

test('Stop remains available during admission and cancellation is claimed only after acknowledgement',async()=>{
 const admission=deferred(),cancellation=deferred();
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(url.endsWith('/cancel'))return cancellation.promise;
  if(options.method==='POST')return admission.promise;
  throw new Error('A stopped question must not begin polling');
 },{focus:lifecycleFocus()});
 try{
  let tree=render();message(tree).props.onChange({target:{value:'Stop this pending request.'}});tree=render();
  const submitted=findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
  tree=render();const stop=findNode(tree,node=>node.type==='button'&&node.props.children==='Stop');assert.ok(stop);assert.equal(stop.props.disabled,false);stop.props.onClick();
  tree=render();assert.match(text(tree),/not yet confirmed/i);assert.doesNotMatch(text(tree),/Question cancelled\./);
  admission.resolve(Response.json({id:'stop-before-accept'}));await settle();tree=render();assert.doesNotMatch(text(tree),/Question cancelled\./);
  cancellation.resolve(Response.json({cancelled:true}));await submitted;await settle();tree=render();assert.match(text(tree),/cancellation confirmed/i);
 }finally{h.dispose();}
});

test('public chat never requests an account service or renders login controls',async()=>{
 const requests=[];
 const {h,polls,render}=await workspace(async url=>{requests.push(url);return ready();});
 try{
  await polls[0]();let tree=render();assert.ok(requests.length>=2);assert.ok(requests.every(url=>url==='/api/ai/status'));assert.doesNotMatch(text(tree),/sign in|sign out|administrator|invitation|password/i);assert.equal(findNode(tree,node=>node.type==='input'&&node.props.type==='password'),undefined);assert.equal(text(status(tree)),'AI model ready');
  assert.equal(findNode(tree,node=>node.type==='select'&&node.props.name==='depth').props.defaultValue,'expanded');
  message(tree).props.onChange({target:{value:'Suggest a fictional story.'}});
  tree=render();assert.equal(send(tree).props.disabled,false);
  assert.equal(findNode(tree,node=>node.type==='section'&&node.props['aria-label']==='Account controls'),undefined);
 }finally{h.dispose();}
});

test('a limited reply offers continuation only for the latest turn with unchanged source context',async()=>{
 let sequence=0;
 const focus={context:{version:1,frame:2026,view:'2D',layers:[],selection:null},title:'Map view',detail:'Display context'};
 const {h,render}=await workspace(async(url,options)=>{
  if(url.includes('/api/pc-ai/'))return Response.json({configured:false,account:null});
  if(url.endsWith('/status'))return ready();
  if(options.method==='POST')return Response.json({id:'synthetic-job-'+(++sequence)});
  return Response.json({id:url.split('/').at(-1),state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',answer:null,interpretation:'Synthetic partial reply.',outputLimited:true,followUpQuestion:'Would you like a practical example?'}});
 },{focus});
 try{
  let tree=render();message(tree).props.onChange({target:{value:'Explain map context.'}});tree=render();
  await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
  tree=render();await settle();tree=render();const next=findNode(tree,node=>node.type==='button'&&node.props.children==='Continue reply');assert.equal(next.props.disabled,false);next.props.onClick();
  tree=render();assert.match(message(tree).props.value,/Finish the explanation/);assert.match(text(tree),/Would you like a practical example\?/);
  message(tree).props.onChange({target:{value:'Explain a second topic.'}});tree=render();
  await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
  tree=render();await settle();tree=render();
  assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children==='Continue reply').props.disabled,true);
  assert.ok(findNode(tree,node=>node.type==='button'&&node.props.children==='Continue reply'&&node.props.disabled===false));
  tree=render({focus:{...focus,context:{...focus.context,frame:2025}}});
  assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children==='Continue reply').props.disabled,true);
  assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children==='Continue reply'&&node.props.disabled===false),undefined);
   tree=render({focus});assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children==='Continue reply'&&node.props.disabled===false),undefined,'returning to the same serialized context does not revive an earlier generation');
 }finally{h.dispose();}
});

test('hiding and reopening unchanged chat preserves completed compatible follow-ups',async()=>{
 const focus=lifecycleFocus();
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(options.method==='POST')return Response.json({id:'compatible-completed'});
  return Response.json({id:'compatible-completed',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',interpretation:'Synthetic limited reply.',outputLimited:true}});
 },{focus});
 try{
  let tree=render();message(tree).props.onChange({target:{value:'Explain this selected source.'}});tree=render();
  await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});render();await settle();tree=render();
  const continuation=tree=>findNode(tree,node=>node.type==='button'&&node.props.children==='Continue reply');
  assert.equal(continuation(tree).props.disabled,false);
  render({focus,active:false});tree=render({focus,active:true});assert.equal(continuation(tree).props.disabled,false);
  render({focus:lifecycleFocus('other')});tree=render({focus});assert.equal(continuation(tree).props.disabled,true,'a real context A to B to A still invalidates the older follow-up');
 }finally{h.dispose();}
});

test('failed status becomes a visible error, keeps the draft, and recovers on retry',async()=>{
 let connected=false;
 const {h,polls,render}=await workspace(async url=>url.includes('/api/pc-ai/')?Response.json({configured:false,account:null}):connected?ready():Response.json({reasonCode:'AI_UNAVAILABLE'},{status:503}));
 try{
  let tree=render();assert.equal(text(status(tree)),'AI connection unavailable');
  assert.match(text(alert(tree)),/Could not connect/);
  message(tree).props.onChange({target:{value:'Keep this draft.'}});
  tree=render();assert.equal(send(tree).props.disabled,true);assert.equal(message(tree).props.value,'Keep this draft.');
  connected=true;polls[0]();await settle();tree=render();
  assert.equal(text(status(tree)),'AI model ready');assert.equal(alert(tree),undefined);
  assert.equal(message(tree).props.value,'Keep this draft.');assert.equal(send(tree).props.disabled,false);
 }finally{h.dispose();}
});

test('origin holds show an owner setup message without exposing raw server errors',async()=>{
 const {h,render}=await workspace(async url=>url.includes('/api/pc-ai/')?Response.json({configured:false,account:null}):Response.json({reasonCode:'AI_ORIGIN_HOLD'},{status:503}));
 try{
  const tree=render();assert.match(text(alert(tree)),/site owner/);
  assert.doesNotMatch(text(tree),/AI_ORIGIN_HOLD/);assert.equal(send(tree).props.disabled,true);
 }finally{h.dispose();}
});

test('evidence mode stays usable when the model is offline and switching modes preserves the draft',async()=>{
 const {h,render}=await workspace(async url=>url.includes('/api/pc-ai/')?Response.json({configured:false,account:null}):Response.json({configured:true,online:false,ready:false,evidenceSearchAvailable:true,requiresLogin:false}));
 try{
  let tree=render();assert.equal(text(status(tree)),'AI unavailable');
  assert.match(text(tree),/Choose Find evidence/);
  message(tree).props.onChange({target:{value:'Find river records.'}});
  tree=render();assert.equal(send(tree).props.disabled,true);
  findNode(tree,node=>node.type==='button'&&node.props.children==='Evidence').props.onClick();
  tree=render();assert.equal(text(status(tree)),'Evidence search available');
  assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children==='Search').props.disabled,false);
  assert.equal(message(tree).props.value,'Find river records.');
  assert.match(text(tree),/Released records · no model required/);
  findNode(tree,node=>node.type==='button'&&node.props.children==='Ask').props.onClick();
  tree=render();assert.equal(send(tree).props.disabled,true);assert.equal(message(tree).props.value,'Find river records.');
 }finally{h.dispose();}
});

test('evidence search fails closed when its capability is missing or the runtime is disabled',async()=>{
 for(const chatStatus of [{configured:true,online:true,ready:true},{configured:false,online:false,ready:false,evidenceSearchAvailable:true}]){
  const {h,render}=await workspace(async url=>url.includes('/api/pc-ai/')?Response.json({configured:false,account:null}):Response.json(chatStatus));
  try{
   let tree=render();message(tree).props.onChange({target:{value:'Find river records.'}});
   const evidence=findNode(tree,node=>node.type==='button'&&node.props.children==='Evidence');
   if(chatStatus.evidenceSearchAvailable!==true){assert.equal(evidence,undefined,'unavailable capability has no action');}
   else{evidence.props.onClick();tree=render();assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children==='Search').props.disabled,true);}
  }finally{h.dispose();}
 }
});


test('selection context is visible without sign-in and changing samples preserves the draft',async()=>{
 const focus={context:{version:1,frame:2026,view:'2D',layers:[],selection:{kind:'subsurface',tileId:'tile-160-255',recordId:'core-one',intervalIndex:1}},title:'Synthetic sample one',detail:'10–40 ft · synthetic shale · source context'};
 const {h,render}=await workspace(async url=>url.includes('/api/pc-ai/')?Response.json({configured:false,account:null}):ready(),{focus});
 try{
  let tree=render();assert.match(text(tree),/Synthetic sample one/);assert.doesNotMatch(text(tree),/No login needed|No account is needed for chat/);
  assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children==='Log in'),undefined);
  message(tree).props.onChange({target:{value:'Explain this interval.'}});
  tree=render({focus:{...focus,title:'Synthetic sample two',detail:'20–30 ft · synthetic sand'}});
  assert.match(text(tree),/Synthetic sample two/);assert.equal(message(tree).props.value,'Explain this interval.');
  assert.equal(send(tree).props.disabled,false);
  assert.equal(findNode(tree,node=>node.type==='section'&&node.props['aria-label']==='Account controls'),undefined);
 }finally{h.dispose();}
});

test('a submitted question carries the current selected interval without account credentials',async()=>{
 const focus={context:{version:1,frame:2026,view:'2D',layers:[],selection:{kind:'subsurface',tileId:'tile-160-255',recordId:'core-one',intervalIndex:1}},title:'Synthetic sample one',detail:'Synthetic shale'};let sent;
 const {h,render}=await workspace(async(url,options)=>{
  if(url.includes('/api/pc-ai/'))return Response.json({configured:false,account:null});
  if(url.endsWith('/status'))return ready();
  if(options.method==='POST'){sent=JSON.parse(options.body);return Response.json({id:'synthetic-job'});}
  return Response.json({id:'synthetic-job',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'SOURCE_CONTEXT_ONLY',answer:null,interpretation:null,sourceSummary:'Synthetic source: collection date not established.'}});
 },{focus});
 try{
  let tree=render();message(tree).props.onChange({target:{value:'Explain this selected interval.'}});tree=render();
  await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
  assert.deepEqual(JSON.parse(JSON.stringify(sent.context)),focus.context);assert.equal(sent.question,'Explain this selected interval.');
  assert.equal(Object.hasOwn(sent,'password'),false);assert.equal(Object.hasOwn(sent,'role'),false);
  tree=render();await settle();tree=render();assert.match(text(tree),/SOURCE CONTEXT/);assert.match(text(tree),/Source summary · not admitted evidence/);assert.match(text(tree),/collection date not established/);assert.doesNotMatch(text(tree),/Generated discussion · unverified/);
 }finally{h.dispose();}
});

test('the visitor question supplies search terms and status retry never resubmits an accepted job',async()=>{
 const focus={title:'Selected source title',detail:'Synthetic only',context:{version:1,frame:2026,view:'Page',surface:'knowledge-record',layers:[],selection:{kind:'knowledge',recordId:'synthetic-one'}}};
 let posts=0,reads=0,sent;
 const {h,render}=await workspace(async(url,options)=>{
  assert.equal(url.includes('/api/pc-ai/'),false);
  if(url.endsWith('/status'))return ready();
  if(options.method==='POST'){posts++;sent=JSON.parse(options.body);return Response.json({id:'synthetic-job'});}
  reads++;if(reads===1)throw Error('interrupted');
  return Response.json({id:'synthetic-job',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',interpretation:'Synthetic only'}});
 },{focus});
 try{
  let tree=render();message(tree).props.onChange({target:{value:'What limits this observation?'}});tree=render();
  await findNode(tree,n=>n.type==='form'&&n.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
  tree=render();await settle();tree=render();
  assert.equal(sent.term,'What limits this observation?');assert.equal(posts,1);assert.equal(message(tree).props.value,'');
  message(tree).props.onChange({target:{value:'Keep the next draft.'}});tree=render();
  findNode(tree,n=>n.type==='button'&&n.props.children==='Retry status').props.onClick();tree=render();await settle();tree=render();
  assert.equal(posts,1);assert.equal(reads,2);assert.equal(message(tree).props.value,'Keep the next draft.');assert.match(text(tree),/Synthetic only/);
 }finally{h.dispose();}
});

test('read pressure honors Retry-After and retries the accepted job without losing the next draft',async()=>{
 let posts=0,reads=0;const timers=[];
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(options.method==='POST'){posts++;return Response.json({id:'synthetic-job'});}
  if(++reads===1)return Response.json({reasonCode:'AI_READ_RATE_LIMIT'},{status:429,headers:{'Retry-After':'60'}});
  return Response.json({id:'synthetic-job',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'SOURCE_CONTEXT_ONLY',sourceSummary:'Synthetic source summary only.'}});
 },{}, {},{setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length;},clearTimeout:()=>{}});
 try{
  let tree=render();message(tree).props.onChange({target:{value:'Explain this record.'}});tree=render();
  await findNode(tree,n=>n.type==='form'&&n.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
  tree=render();await settle();tree=render();assert.match(text(alert(tree)),/source checks are busy.*accepted question is retained/);
  assert.equal(timers.at(-1).ms,60000);assert.equal(posts,1);
  message(tree).props.onChange({target:{value:'Keep this next draft.'}});tree=render();
  await timers.at(-1).fn();await settle();tree=render();
  assert.equal(posts,1);assert.equal(reads,2);assert.equal(message(tree).props.value,'Keep this next draft.');assert.match(text(tree),/Synthetic source summary only/);
 }finally{h.dispose();}
});

test('successful cancellation remains usable when follow-up result reads are throttled',async()=>{
 let reads=0,posts=0,cancels=0;
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(url.endsWith('/cancel')){cancels++;return Response.json({cancelled:true});}
  if(options.method==='POST'){posts++;return Response.json({id:'synthetic-job'});}
  if(++reads>2)return Response.json({reasonCode:'AI_READ_RATE_LIMIT'},{status:429,headers:{'Retry-After':'60'}});
  return Response.json({id:'synthetic-job',state:'running',deadline:Date.now()+60000,result:null});
 });
 try{
  let tree=render();message(tree).props.onChange({target:{value:'Explain this record.'}});tree=render();
  await findNode(tree,n=>n.type==='form'&&n.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
  tree=render();await settle();tree=render();
  message(tree).props.onChange({target:{value:'Keep my next draft.'}});tree=render();const beforeCancel=reads;
  await findNode(tree,n=>n.type==='button'&&n.props.children==='Stop').props.onClick();tree=render();
  assert.equal(cancels,1);assert.equal(posts,1);assert.equal(reads,beforeCancel,'successful cancellation must not depend on another read');
  assert.equal(findNode(tree,n=>n.type==='button'&&n.props.children==='Stop'),undefined);
  assert.equal(send(tree).props.disabled,false);assert.equal(message(tree).props.value,'Keep my next draft.');
 }finally{h.dispose();}
});

test('a selected sample can resolve a source summary while inference is offline, without enabling ordinary discussion',async()=>{
 const focus={context:{version:1,frame:2026,view:'Underground',layers:[],selection:{kind:'subsurface',recordId:'synthetic-core'}},title:'Synthetic core',detail:'Original source'};
 let payload;
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return Response.json({configured:true,online:false,ready:false,evidenceSearchAvailable:true,requiresLogin:false});
  if(options.method==='POST'){payload=JSON.parse(options.body);return Response.json({id:'source-job'});}
  return Response.json({id:'source-job',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'SOURCE_CONTEXT_ONLY',answer:null,interpretation:null,sourceSummary:'Synthetic recorded interval; collection date unknown.',followUpQuestion:'Would you like to inspect its original intervals?'}});
 },{focus},{mode:'explore',depth:'expanded'});
 try{
  let tree=render();assert.equal(text(status(tree)),'Source summary available');assert.match(text(tree),/do not require the AI model/);
  message(tree).props.onChange({target:{value:'Explain this source.'}});tree=render();assert.equal(send(tree).props.disabled,false);
  await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
  tree=render();await settle();tree=render();assert.deepEqual(payload.context,focus.context);assert.match(text(tree),/Source summary · not admitted evidence/);assert.match(text(tree),/collection date unknown/);
  tree=render({focus:{...focus,context:{...focus.context,selection:null}}});message(tree).props.onChange({target:{value:'General discussion.'}});tree=render({focus:{...focus,context:{...focus.context,selection:null}}});
  assert.equal(text(status(tree)),'AI unavailable');assert.equal(send(tree).props.disabled,true);
 }finally{h.dispose();}
});

test('a withheld repeated continuation explains the limit and leaves no enabled continuation button',async()=>{
 let sequence=0;
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(options.method==='POST')return Response.json({id:'turn-'+(++sequence)});
  return Response.json({id:url.split('/').at(-1),state:'completed',deadline:0,result:sequence===1?{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',answer:null,interpretation:'Synthetic limited explanation.',outputLimited:true}:{outcome:'ABSTAIN',reasonCode:'MODEL_CONTINUATION_REPEATED',answer:null,interpretation:null,followUpQuestion:'Would you like to ask a narrower question?'}});
 });
 try{
  let tree=render();message(tree).props.onChange({target:{value:'Explain the display.'}});tree=render();
  await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});tree=render();await settle();tree=render();
  findNode(tree,node=>node.type==='button'&&node.props.children==='Continue reply').props.onClick();tree=render();
  await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});tree=render();await settle();tree=render();
  assert.match(text(tree),/duplicate was withheld/);assert.match(text(tree),/Ask a narrower question/);
  assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children==='Continue reply'&&node.props.disabled===false),undefined);
 }finally{h.dispose();}
});

test('a repeated ordinary follow-up explains withholding and offers no duplicate draft or continuation',async()=>{
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(options.method==='POST')return Response.json({id:'repeated-followup'});
  return Response.json({id:'repeated-followup',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'MODEL_FOLLOWUP_REPEATED',answer:null,interpretation:null}});
 });
 try{
  let tree=render();message(tree).props.onChange({target:{value:'That did not answer my date question.'}});tree=render();
  await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});tree=render();await settle();tree=render();
  assert.match(text(tree),/instead of answering the follow-up/);assert.match(text(tree),/duplicate was withheld/);
  for(const label of ['Continue reply','Copy draft outline'])assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children===label),undefined);
 }finally{h.dispose();}
});

const exportFocus={title:'Synthetic selected interval',detail:'Original source context',context:{version:1,frame:2026,view:'2D',layers:[],selection:{kind:'subsurface',tileId:'tile-160-255',recordId:'synthetic-one',intervalIndex:1}}};
const exportJob=()=>({id:'synthetic-export',state:'completed',deadline:0,checkedAt:'2026-10-18T06:00:00Z',sourceRevision:'sha256:'+'a'.repeat(64),releaseId:null,result:{outcome:'ABSTAIN',reasonCode:'SOURCE_CONTEXT_ONLY',answer:null,interpretation:null,sourceSummary:'Synthetic interval: 10–40 ft. Not admitted evidence.'},context:{label:'synthetic-one',boundary:'KGS source context, not admitted evidence',references:[{label:'KGS original',url:'https://www.kgs.ku.edu/',role:'SOURCE_CONTEXT'}]}});
async function submitExportQuestion(render){
 let tree=render();message(tree).props.onChange({target:{value:'Explain the selected interval.'}});tree=render();
 await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
 render();await settle();return render();
}
test('a reply from the county seat list is shown in full, says that no AI wrote it and links its map',async()=>{
 const all=countySeatAnswer('List all county seats in Kansas.');
 for(const reply of [countySeatAnswer('What is the county seat of Finney County?'),all]){
  const {h,render}=await workspace(async(url,options)=>{
   if(url.endsWith('/status'))return ready();
   if(options.method==='POST')return Response.json({id:'synthetic-list'});
   return Response.json({id:'synthetic-list',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'CHECKED_LIST_ONLY',answer:null,interpretation:null,sourceSummary:reply},
    context:{label:'Kansas county seats',boundary:'Checked reference list; not admitted evidence',references:[{label:'Synthetic map title',url:COUNTY_SEATS_SOURCE.url,role:'SOURCE_CONTEXT'}]}});
  },{focus:exportFocus,onInspectSources:()=>true});
  try{
   const tree=await submitExportQuestion(render),words=text(tree);
   assert.match(words,/CHECKED LIST · NOT WRITTEN BY AI/);assert.match(words,/About: +Kansas county seats +· +Checked reference list/);
   assert.doesNotMatch(words,/AI DISCUSSION|Source summary · not admitted evidence|Read full source summary/);
   if(reply===all){let rows=0;findNode(tree,node=>{if(node.type==='li'&&/ County: /.test(text(node)))rows++;return false;});assert.equal(rows,105,'nothing is cut off');}
   else assert.ok(words.includes(reply));
   assert.equal(findNode(tree,node=>node.type==='a'&&node.props.href===COUNTY_SEATS_SOURCE.url)?.props.children,'Synthetic map title');
   assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children==='Inspect source in Evidence'),undefined,'the list has no record on the map to open');
  }finally{h.dispose();}
 }
});
/** The panel after one question that got this result. */
async function answered(result,context,check){
 const {h,render}=await workspace(async(url,options)=>url.endsWith('/status')?ready():Response.json(options.method==='POST'?{id:'synthetic-county'}
  :{id:'synthetic-county',state:'completed',deadline:0,result:{outcome:'ABSTAIN',answer:null,interpretation:null,...result},context}),{focus:exportFocus,onInspectSources:()=>true});
 try{check(await submitExportQuestion(render));}finally{h.dispose();}
}
const count=(tree,match)=>{let found=0;findNode(tree,node=>{if(match(node))found++;return false;});return found;};
test('a comparison and a fixed note say that no AI wrote them, and link the pages with the figures',async()=>{
 const references=[{label:'Map and ranking: winter wheat',url:'/counties?by=wheat#county-atlas',role:'SITE_PAGE'},{label:'Sumner County’s crops',url:'/counties/sumner#county-crops',role:'SITE_PAGE'}];
 for(const [reasonCode,label] of [['CHECKED_LIST_ONLY','CHECKED LIST · NOT WRITTEN BY AI'],['SITE_NOTE','SITE NOTE · NOT WRITTEN BY AI']])
  await answered({reasonCode,sourceSummary:'Sumner County grew the most winter wheat in 2025: 12,358,000 bushels.\n\n- 71 of the 105 counties have a figure.'},{label:'Kansas counties compared',boundary:'Not admitted evidence',references},tree=>{
   const words=text(tree);assert.ok(words.includes(label),words);assert.match(words,/12,358,000 bushels/);assert.match(words,/See it on this website/);assert.doesNotMatch(words,/AI DISCUSSION|Sources & citations|Checked facts/);
   for(const {label:name,url} of references){const link=findNode(tree,node=>node.type==='a'&&node.props.href===url);assert.ok(text(link).startsWith(name));assert.match(text(link),/opens in a new tab/);assert.equal(link.props.target,'_blank');}
   assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children==='Inspect source in Evidence'),undefined);
  });
});
test('checked facts stand under a reply from the AI, also where the reply is held back, and link the county’s page',async()=>{
 const cards=['Finney','Ford','Gray'].map(name=>({title:name+' County',url:'/counties/'+name.toLowerCase(),label:`Open ${name} County’s page`,rows:[['County seat','A town in '+name],['Cattle on January 1, 2026','260,000, 4th of 105 counties']]}));
 for(const result of [{reasonCode:'UNVERIFIED_AI_DISCUSSION',interpretation:'A reply that the AI wrote.'},{reasonCode:'MODEL_OUTPUT_UNQUALIFIED'}])
  await answered({...result,checkedFacts:cards},null,tree=>{
   const panel=findNode(tree,node=>node.type==='section'&&node.props['aria-label']==='Checked facts'),words=text(panel);
   assert.match(words,/Checked facts · not written by AI/);assert.match(words,/Where the AI says something else, go by these/);assert.match(words,/A town in Gray/);
   assert.equal(count(panel,node=>node.type==='details'&&node.props.open===true),2,'the first two are open');assert.equal(count(panel,node=>node.type==='details'),3);
   assert.equal(count(panel,node=>node.type==='dt'),6);for(const {url} of cards)assert.equal(findNode(panel,node=>node.type==='a'&&node.props.href===url)?.props.target,'_blank');
   assert.equal(/AI DISCUSSION · UNVERIFIED/.test(text(tree)),result.reasonCode==='UNVERIFIED_AI_DISCUSSION');
  });
 await answered({reasonCode:'UNVERIFIED_AI_DISCUSSION',interpretation:'A reply about no county.'},null,tree=>assert.equal(findNode(tree,node=>node.props?.['aria-label']==='Checked facts'),undefined));
});
test('copy rechecks the existing job, uses its submitted selection after focus changes, and omits unrelated history',async()=>{
 let reads=0,posts=0,copied='';
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(options.method==='POST'){posts++;return Response.json({id:'synthetic-export'});}
  reads++;return Response.json(exportJob());
 },{focus:exportFocus},{},{navigator:{clipboard:{writeText:async value=>{copied=value;}}}});
 try{
  let tree=await submitExportQuestion(render);const initialReads=reads;
  tree=render({focus:{...exportFocus,context:{...exportFocus.context,frame:2025,selection:{...exportFocus.context.selection,intervalIndex:0}}}});
  findNode(tree,node=>node.type==='button'&&node.props.children==='Copy investigation').props.onClick();
  for(let attempt=0;attempt<20;attempt++){
   await new Promise(resolve=>setImmediate(resolve));tree=render();
   if(/Investigation copied\./.test(text(tree)))break;
  }
  assert.equal(reads,initialReads+1);assert.equal(posts,1);assert.match(copied,/10–40 ft/);assert.match(copied,/Map display year: 2026/);assert.match(copied,/intervalIndex.*1/);assert.doesNotMatch(copied,/Map display year: 2025/);assert.match(text(tree),/Investigation copied\. Sources rechecked; draft only, not published\./);
 }finally{h.dispose();}
});
test('withdrawal at export replaces cached source text and produces a withheld draft; failed rechecks copy nothing',async()=>{
 for(const failure of ['withdrawn','offline']){
  let exporting=false,copied='';
  const {h,render}=await workspace(async(url,options)=>{
   if(url.endsWith('/status'))return ready();
   if(options.method==='POST')return Response.json({id:'synthetic-export'});
   if(exporting&&failure==='offline')return Response.json({reasonCode:'AI_READ_BUSY'},{status:429,headers:{'Retry-After':'2'}});
   return Response.json(exporting?{...exportJob(),context:null,sourceRevision:null,result:{outcome:'ABSTAIN',reasonCode:'RELEASE_CHANGED',answer:null,interpretation:null}}:exportJob());
  },{focus:exportFocus},{},{navigator:{clipboard:{writeText:async value=>{copied=value;}}}});
  try{
   let tree=await submitExportQuestion(render);exporting=true;
   findNode(tree,node=>node.type==='button'&&node.props.children==='Copy investigation').props.onClick();await settle();tree=render();
   if(failure==='withdrawn'){assert.match(copied,/RELEASE_CHANGED/);assert.doesNotMatch(copied,/10–40 ft/);assert.doesNotMatch(text(tree),/Synthetic interval: 10–40 ft/);}
   else{assert.equal(copied,'');assert.match(text(alert(tree)),/Sources must be rechecked first/);assert.match(text(tree),/Explain the selected interval/);}
  }finally{h.dispose();}
 }
});
test('JSON download contains only the checked investigation and never resubmits or invokes inference',async()=>{
 const urls=[],anchors=[];let posts=0;
 class DownloadUrl extends URL{static createObjectURL(blob){urls.push(blob);return 'blob:synthetic';}static revokeObjectURL(){}}
 const document={hidden:false,addEventListener(){},removeEventListener(){},body:{append(){}},createElement(){const anchor={click(){anchors.push(this);},remove(){}};return anchor;}};
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(options.method==='POST'){posts++;return Response.json({id:'synthetic-export'});}
  return Response.json(exportJob());
 },{focus:exportFocus},{},{URL:DownloadUrl,Blob,document});
 try{
  const tree=await submitExportQuestion(render);findNode(tree,node=>node.type==='button'&&node.props.children==='Download investigation JSON').props.onClick();await settle();
  assert.equal(posts,1);assert.equal(anchors[0].download,'kfm-investigation-draft.json');
  const draft=JSON.parse(await urls[0].text());assert.equal(draft.status,'DRAFT');assert.equal(draft.scope.selection.intervalIndex,1);assert.equal(draft.result.answer,null);assert.match(draft.result.sourceSummary,/10–40 ft/);
 }finally{h.dispose();}
});

test('obsolete export and recheck completions cannot unlock a newer admission or publish a stale copy',async()=>{
 for(const action of ['Copy investigation','Recheck sources']){
  const oldRead=deferred(),admission=deferred();let reads=0,posts=0,copied='';
  const {h,render}=await workspace(async(url,options)=>{
   if(url.endsWith('/status'))return ready();
   if(url.endsWith('/cancel'))return Response.json({cancelled:true});
   if(options.method==='POST'){posts++;return posts===1?Response.json({id:'synthetic-export'}):admission.promise;}
   reads++;return reads===1?Response.json(exportJob()):oldRead.promise;
  },{focus:exportFocus},{},{navigator:{clipboard:{writeText:async value=>{copied=value;}}}});
  try{
   let tree=await submitExportQuestion(render);const operation=findNode(tree,node=>node.type==='button'&&node.props.children===action).props.onClick();
   tree=render({focus:lifecycleFocus('new-source')});await settle();tree=render({focus:lifecycleFocus('new-source')});
   message(tree).props.onChange({target:{value:'Keep the new request busy.'}});tree=render({focus:lifecycleFocus('new-source')});
   const submitted=findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
   assert.equal(posts,2,'scope change releases the obsolete read without waiting for a signal-ignoring transport');
   oldRead.resolve(Response.json(exportJob()));await operation;await settle();tree=render({focus:lifecycleFocus('new-source')});
   assert.equal(copied,'');assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children==='Copy investigation').props.disabled,true,'obsolete finally must preserve newer busy ownership');
   h.dispose();admission.resolve(Response.json({id:'new-admission'}));await submitted;
  }finally{h.dispose();}
 }
});

test('closing the active panel aborts old polls and late failures cannot add alerts or schedule retries',async()=>{
 const oldRead=deferred(),scheduled=[],focus=lifecycleFocus();let signal,cancels=0;
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(url.endsWith('/cancel')){cancels++;return Response.json({cancelled:true});}
  if(options.method==='POST')return Response.json({id:'closing-job'});
  signal=options.signal;return oldRead.promise;
 },{focus},{},{setTimeout:(callback,delay)=>{scheduled.push(delay);return scheduled.length;},clearTimeout:()=>{}});
 try{
  let tree=render();message(tree).props.onChange({target:{value:'Explain this source.'}});tree=render();
  await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});render();await settle();
  render({focus,active:false});assert.equal(signal.aborted,true);await settle();
  oldRead.reject(new Error('OBSOLETE_NETWORK_FAILURE'));await settle();tree=render({focus,active:false});
  assert.equal(cancels,1);assert.equal(alert(tree),undefined);assert.deepEqual(scheduled,[]);
 }finally{h.dispose();}
});

test('unmounting before admission still cancels a late observable ID without restoring the question',async()=>{
 const admission=deferred(),cancelled=[];
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(url.endsWith('/cancel')){cancelled.push(url);return Response.json({cancelled:true});}
  if(options.method==='POST')return admission.promise;
  throw new Error('Unmounted admission must not be polled');
 });
 let tree=render();message(tree).props.onChange({target:{value:'Explain this before unmount.'}});tree=render();
 const submitted=findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
 h.dispose();admission.resolve(Response.json({id:'unmounted-admission'}));await submitted;assert.deepEqual(cancelled,['/api/ai/jobs/unmounted-admission/cancel']);
});

test('failed cancellation reports uncertainty while suppressing the old response',async()=>{
 const oldRead=deferred();
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(url.endsWith('/cancel'))throw new Error('Synthetic unreachable cancellation');
  if(options.method==='POST')return Response.json({id:'uncertain-cancel'});
  return oldRead.promise;
 });
 try{
  let tree=render();message(tree).props.onChange({target:{value:'Explain the old source.'}});tree=render();
  await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});tree=render();await settle();
  await findNode(tree,node=>node.type==='button'&&node.props.children==='Stop').props.onClick();
  oldRead.resolve(Response.json({id:'uncertain-cancel',state:'completed',result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',interpretation:'OBSOLETE_CANCEL_REPLY'}}));await settle();tree=render();
  assert.match(text(tree),/cancellation could not be confirmed/i);assert.doesNotMatch(text(tree),/OBSOLETE_CANCEL_REPLY|cancellation confirmed\./i);
 }finally{h.dispose();}
});

test('the same composer discovers explicit county and city results while hosted inference is unavailable',async()=>{
 const queries=[],choices=[];let jobs=0;
 const discovery={query:'Ellsworth',items:[{id:'county:synthetic-ellsworth',kind:'county',title:'Ellsworth County',subtitle:'Synthetic county source context'},{id:'city:synthetic-ellsworth',kind:'city',title:'Ellsworth city',subtitle:'Synthetic city source context'}],status:'County search has limited coverage.',busy:false,onQuery:query=>queries.push(query),onChoose:id=>choices.push(id)};
 const {h,render}=await workspace(async(url,options)=>{if(options.method==='POST')jobs++;return Response.json({configured:false,online:false,ready:false,evidenceSearchAvailable:false,requiresLogin:false});},{discovery});
 try{
  let tree=render();message(tree).props.onChange({target:{value:'Ellsworth'}});tree=render();await settle();tree=render();
  assert.equal(findNode(tree,node=>node.type==='button'&&node.props.type!=='button'&&node.props.children==='Find').props.disabled,false);
  await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
  assert.equal(jobs,0);assert.deepEqual(choices,[]);assert.ok(queries.includes('Ellsworth'));assert.match(text(tree),/Ellsworth County/);assert.match(text(tree),/Ellsworth city/);assert.match(text(tree),/limited coverage/);
  findNode(tree,node=>node.type==='button'&&text(node).includes('Ellsworth County')).props.onClick();tree=render();assert.deepEqual(choices,['county:synthetic-ellsworth']);assert.equal(message(tree).props.value,'');
 }finally{h.dispose();}
});

test('a newer composer query cannot display or activate a preceding discovery snapshot',async()=>{
 const choices=[],queries=[];
 const discovery={query:'Old county',items:[{id:'county:old',kind:'county',title:'Old county',subtitle:'Synthetic earlier result'}],status:'',busy:false,onQuery:value=>queries.push(value),onChoose:id=>choices.push(id)};
 const {h,render}=await workspace(async()=>ready(),{discovery});
 try{
  let tree=render();message(tree).props.onChange({target:{value:'New county'}});tree=render();
  assert.equal(findNode(tree,node=>node.type==='button'&&text(node).includes('Old county')),undefined);assert.match(text(tree),/Updating search…/);assert.equal(message(tree).props['aria-busy'],true);assert.deepEqual(choices,[]);assert.ok(queries.includes('New county'));
 }finally{h.dispose();}
});

test('Enter submits once while Shift, modifiers and composition keep the multiline draft',async()=>{
 const {h,render}=await workspace(async()=>ready());
 try{
  const field=message(render());let submissions=0,prevented=0;
  const event=extra=>({key:'Enter',shiftKey:false,ctrlKey:false,altKey:false,metaKey:false,nativeEvent:{isComposing:false,keyCode:13},preventDefault(){prevented++;},currentTarget:{form:{requestSubmit(){submissions++;}}},...extra});
  field.props.onKeyDown(event({}));assert.equal(submissions,1);assert.equal(prevented,1);
  for(const modifier of ['shiftKey','ctrlKey','altKey','metaKey'])field.props.onKeyDown(event({[modifier]:true}));
  field.props.onKeyDown(event({nativeEvent:{isComposing:true,keyCode:13}}));field.props.onKeyDown(event({nativeEvent:{isComposing:false,keyCode:229}}));
  field.props.onCompositionStart();field.props.onKeyDown(event({}));field.props.onCompositionEnd();
  assert.equal(submissions,1);assert.equal(prevented,1);field.props.onKeyDown(event({}));assert.equal(submissions,2);
 }finally{h.dispose();}
});

test('New investigation clears only tab history and starts a distinct server-history partition with the same map scope',async()=>{
 let sequence=0;const requests=[],focus=lifecycleFocus();
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(url.endsWith('/cancel'))return Response.json({cancelled:true});
  if(options.method==='POST'){requests.push(JSON.parse(options.body));return Response.json({id:'conversation-'+requests.length});}
  return Response.json({id:url.split('/').at(-1),state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'NO_RELEASED_EVIDENCE'}});
 },{focus},{},{crypto:{randomUUID:()=>`00000000-0000-4000-8000-${String(++sequence).padStart(12,'0')}`}});
 try{
  let tree=render();message(tree).props.onChange({target:{value:'Earlier investigation question.'}});tree=render();await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});render();await settle();tree=render();
  findNode(tree,node=>node.type==='button'&&node.props.children==='New chat').props.onClick();tree=render();assert.doesNotMatch(text(tree),/Earlier investigation question/);assert.match(text(tree),/held in this tab only/);assert.match(text(tree),/existing expiry/);
  message(tree).props.onChange({target:{value:'New investigation question.'}});tree=render();await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
  assert.equal(requests.length,2);assert.notEqual(requests[0].investigationId,requests[1].investigationId);assert.match(requests[0].investigationId,/^[a-f0-9-]{36}$/);assert.deepEqual(requests[0].context,requests[1].context);
 }finally{h.dispose();}
});

test('a browser without UUID support cannot promise a fresh server conversation',async()=>{
 const {h,render}=await workspace(async()=>ready(),{}, {},{crypto:undefined});
 try{const tree=render(),reset=findNode(tree,node=>node.type==='button'&&node.props.children==='New chat');assert.equal(reset.props.disabled,true);assert.match(reset.props.title,/requires a supported secure browser/);assert.equal(send(tree).props.disabled,true);assert.match(text(tree),/secure investigation session is unavailable/);}finally{h.dispose();}
});

test('server history partitions rotate on material A to B to A changes, preserving same-context follow-ups and hide/reopen',async()=>{
 let sequence=0;const requests=[],focus=lifecycleFocus();
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(url.endsWith('/cancel'))return Response.json({cancelled:true});
  if(options.method==='POST'){requests.push(JSON.parse(options.body));return Response.json({id:'partition-'+requests.length});}
  return Response.json({id:url.split('/').at(-1),state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'NO_RELEASED_EVIDENCE'}});
 },{focus},{},{crypto:{randomUUID:()=>`00000000-0000-4000-8000-${String(++sequence).padStart(12,'0')}`}});
 const submit=async current=>{let tree=render({focus:current});message(tree).props.onChange({target:{value:'Explain this scoped question.'}});tree=render({focus:current});await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});render({focus:current});await settle();render({focus:current});};
 try{
  await submit(focus);await submit(focus);render({focus,active:false});render({focus,active:true});await submit(focus);
  assert.equal(requests[0].investigationId,requests[1].investigationId);assert.equal(requests[0].investigationId,requests[2].investigationId);
  await submit(lifecycleFocus('other'));await submit(focus);
  assert.notEqual(requests[0].investigationId,requests[3].investigationId);assert.notEqual(requests[0].investigationId,requests[4].investigationId);assert.notEqual(requests[3].investigationId,requests[4].investigationId);
 }finally{h.dispose();}
});

test('mission drafts use the same composer without autosend and ordinary rerenders preserve edits',async()=>{
 const queries=[];let jobs=0;const discovery={query:'',items:[],status:'County search is not ready.',busy:false,onQuery:value=>queries.push(value),onChoose(){}};
 const {h,render}=await workspace(async(url,options)=>{if(options.method==='POST')jobs++;return ready();},{discovery,draftRequest:{id:1,value:'Ellsworth',intent:'find'}});
 try{
  let tree=render();await settle();tree=render();assert.equal(message(tree).props.value,'Ellsworth');assert.equal(jobs,0);
  message(tree).props.onChange({target:{value:'My edited search'}});tree=render({discovery,draftRequest:{id:1,value:'Ellsworth',intent:'find'}});assert.equal(message(tree).props.value,'My edited search');
  tree=render({discovery,draftRequest:{id:2,value:'What is the source limitation?',intent:'explore'}});await settle();tree=render({discovery,draftRequest:{id:2,value:'What is the source limitation?',intent:'explore'}});assert.equal(message(tree).props.value,'What is the source limitation?');assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children==='Ask').props['aria-pressed'],true);assert.equal(jobs,0);assert.ok(queries.includes(''));
 }finally{h.dispose();}
});

test('Inspect rechecks the clicked turn then uses its submitted context rather than a newer selection',async()=>{
 const inspected=[];let withdrawn=false;
 const {h,render}=await workspace(async(url,options)=>{
  if(url.endsWith('/status'))return ready();
  if(options.method==='POST')return Response.json({id:'synthetic-export'});
  return Response.json(withdrawn?{...exportJob(),context:null,result:{outcome:'ABSTAIN',reasonCode:'RELEASE_CHANGED'}}:exportJob());
 },{focus:exportFocus,onInspectSources:context=>{inspected.push(context);return true;}});
 try{
  await submitExportQuestion(render);const nextProps={focus:lifecycleFocus('different'),onInspectSources:context=>{inspected.push(context);return true;}};let tree=render(nextProps);
  const inspect=()=>findNode(tree,node=>node.type==='button'&&node.props.children==='Inspect source in Evidence');await inspect().props.onClick({currentTarget:{id:'invoking-inspect-button'}});await settle();tree=render(nextProps);
  assert.deepEqual(JSON.parse(JSON.stringify(inspected)),[exportFocus.context]);withdrawn=true;await inspect().props.onClick({currentTarget:{id:'invoking-inspect-button'}});await settle();tree=render(nextProps);assert.equal(inspected.length,1);assert.match(text(tree),/could not be rechecked/);
 }finally{h.dispose();}
});

test('Jump to latest is offered after upward scrolling and moves only on explicit activation',async()=>{
 const {h,render}=await workspace(async(url,options)=>url.endsWith('/status')?ready():options.method==='POST'?Response.json({id:'scroll-turn'}):Response.json({id:'scroll-turn',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'NO_RELEASED_EVIDENCE'}}));
 try{
  let tree=render(),scrolls=0;const body=findNode(tree,node=>typeof node.props?.onScroll==='function');body.props.ref.current={scrollTop:100,scrollTo(){scrolls++;},getBoundingClientRect:()=>({bottom:400})};const log=findNode(tree,node=>node.props?.role==='log');log.props.ref.current={getBoundingClientRect:()=>({bottom:900})};
  message(tree).props.onChange({target:{value:'Create a visible thread.'}});tree=render();await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});render();await settle();tree=render();
  const before=scrolls;findNode(tree,node=>typeof node.props?.onScroll==='function').props.onScroll();tree=render();assert.equal(scrolls,before);const jump=findNode(tree,node=>node.type==='button'&&node.props.children==='Jump to latest');assert.ok(jump);jump.props.onClick();tree=render();assert.equal(scrolls,before+1);assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children==='Jump to latest'),undefined);
 }finally{h.dispose();}
});

test('Stop and pending-panel hide isolate unseen completed server history even when cancellation is too late',async()=>{
 for(const action of ['stop','hide']){
  const oldRead=deferred(),requests=[];const focus=lifecycleFocus();
  const {h,render}=await workspace(async(url,options)=>{
   if(url.endsWith('/status'))return ready();
   if(url.endsWith('/cancel'))return Response.json({cancelled:false});
   if(options.method==='POST'){requests.push(JSON.parse(options.body));return Response.json({id:'hidden-history-'+requests.length});}
   if(url.endsWith('hidden-history-1'))return oldRead.promise;
   return Response.json({id:'hidden-history-2',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'NO_RELEASED_EVIDENCE'}});
  },{focus});
  try{
   let tree=render();message(tree).props.onChange({target:{value:'An earlier question with an unseen completed answer.'}});tree=render();await findNode(tree,n=>n.type==='form'&&n.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});render();await settle();tree=render();
   if(action==='stop')await findNode(tree,n=>n.type==='button'&&n.props.children==='Stop').props.onClick();
   else {render({focus,active:false});await settle();render({focus,active:true});}
   await settle();tree=render();message(tree).props.onChange({target:{value:'A separate question after superseding that work.'}});tree=render();await findNode(tree,n=>n.type==='form'&&n.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
   assert.equal(requests.length,2);assert.notEqual(requests[0].investigationId,requests[1].investigationId,action+' must not inherit a hidden completion');
   oldRead.resolve(Response.json({id:'hidden-history-1',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',interpretation:'UNSEEN_COMPLETION'}}));await settle();tree=render();assert.doesNotMatch(text(tree),/UNSEEN_COMPLETION/);
  }finally{h.dispose();}
 }
});

test('readiness says that AI answers and never names the model, even when a server does',async()=>{
 for(const names of [{},{provider:'home-ollama',model:'qwen3:8b · KFM home compute (local Ollama)',modelLabel:'qwen3:8b'},{modelLabel:'<img src=x>'}]){
  const {h,render}=await workspace(async()=>Response.json({configured:true,online:true,ready:true,evidenceSearchAvailable:true,requiresLogin:false,...names}),{mode:'explore'});
  try{
   await settle();const tree=render({mode:'explore'});
   assert.equal(text(status(tree)),'AI model ready');assert.doesNotMatch(text(tree),/qwen|ollama|home compute|<img/i);
  }finally{h.dispose();}
 }
});


test('map chat can open directly in Ask while explicit place discovery retains its mode',async()=>{
 const discovery={query:'',items:[],status:'Ready',busy:false,onQuery(){},onChoose(){}};
 const {h,render}=await workspace(async()=>ready(),{discovery,initialMode:'explore'});
 try{
  const tree=render();assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children==='Ask').props['aria-pressed'],true);
  assert.equal(text(status(tree)),'AI model ready');
 }finally{h.dispose();}
});
