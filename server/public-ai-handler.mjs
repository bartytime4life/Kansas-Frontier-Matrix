import {hostedAiOriginAllowed} from './hosted-ai-origins.mjs';
// Public chat owns only short-lived anonymous jobs; it has no user accounts.
import {randomBytes,createHash} from 'node:crypto';
import {localQwenAnswerHasOverPreciseLocation} from '../scripts/qwen-local-contract.mjs';
import {isSensitiveQwenQuestion} from '../scripts/local-qwen-bridge.mjs';
import {hasRepeatedPhrase,repeatsPriorReply,PUBLIC_AI_JOB_MS,PUBLIC_AI_MAX_LIFETIME_MS,CONTINUE_REPLY} from './hosted-ai.mjs';
import {INFERENCE_BUDGETS} from '../scripts/home-inference/budgets.mjs';
import {generalDiscussionQuestion,blockedDiscussionRequest} from './public-discussion-scope.mjs';
import {validAssistantContext} from './assistant-context.mjs';
import {createAiReadBuffer,isAiReadPressure} from './ai-read-buffer.mjs';
import {HOME_PROVIDER,homeInferenceConfig,getHomeInferenceModel} from './home-inference.mjs';
import {CLIENT_ADDRESS_HEADER,clientAddressKey} from './client-address.mjs';
import {selectedCounty} from './kansas-county-seats.mjs';
import {countyReply,countyFactsFor} from './kansas-county-chat.mjs';
// Hourly accepted jobs: per visitor address (from the edge), per guest cookie, and site-wide.
export const PUBLIC_AI_ADDRESS_LIMIT=10,PUBLIC_AI_GUEST_LIMIT=10,PUBLIC_AI_GLOBAL_LIMIT=30;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Vary':'Cookie','Cross-Origin-Resource-Policy':'same-origin'};
const reply=(body,status=200,extra={})=>Response.json(body,{status,headers:{...headers,...extra}});
const envelope=(outcome,reasonCode)=>({outcome,reasonCode,answer:null,evidenceRefs:[],interpretation:null});
const token=()=>randomBytes(32).toString('base64url');
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const text=(x,max)=>typeof x==='string'&&x.length>0&&Buffer.byteLength(x)<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(x);
const investigationId=x=>typeof x==='string'&&x.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x);
const date=x=>x===''||/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const sensitiveScope=value=>isSensitiveQwenQuestion(value)||/\b(?:dna|living person|rare species|archaeological site|critical infrastructure)\b/i.test(value);
// Context is data, not a question. A source's "not safety guidance" warning
// must not reject a harmless story. Protected subjects/precision remain held.
const protectedContext=value=>/\b(?:dna|living person|rare species|archaeological site|critical infrastructure)\b/i.test(value)||localQwenAnswerHasOverPreciseLocation(value);
/** A reply that opens by saying there is no data, such as "There is no available data on wells in Thomas County." */
const NO_DATA=(()=>{
 const data='(?:data|figures?|records?|information|measurements?|statistics)\\b',near='(?:(?!(?:in|that|which|who|from|of|about|because|but)\\b)[\\w’\'-]+ ){0,5}',missing='(?:(?:is|are|was|were) (?:not |un)(?:currently )?(?:available|provided|included|recorded|specified)|(?:is|are) unavailable)';
 return new RegExp(`\\b(?:there (?:is|are)|i have|we have|has|have|with) no ${near}${data}|\\b(?:(?:do|does) not|don[’']t|doesn[’']t|cannot|can[’']t|unable to) (?:currently |directly )?(?:have|contain|include|provide|access|specify|show) ${near}${data}|^no ${near}${data}[^.,;]{0,60}\\b(?:available|provided|included|recorded|specified|found)\\b|\\b${data}[^.,;]{0,60}\\b${missing}\\b`,'i');
})();
export const saysNoData=value=>NO_DATA.test(value.trim().slice(0,240));
async function body(request){
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')??''))throw new Error('INVALID_REQUEST');
 const reader=request.body?.getReader();if(!reader)throw new Error('INVALID_REQUEST');
 const chunks=[];let bytes=0,timer;
 const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('BODY_TIMEOUT')),5000);});
 try{while(true){const part=await Promise.race([reader.read(),timeout]);if(part.done)break;bytes+=part.value.length;if(bytes>8192)throw new Error('REQUEST_TOO_LARGE');chunks.push(Buffer.from(part.value));}
  const value=JSON.parse(Buffer.concat(chunks).toString());if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('INVALID_REQUEST');return value;
 }finally{clearTimeout(timer);await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export function createPublicAiHandler({origin,resolveEvidence,resolveContext=async()=>{throw new Error('CONTEXT_UNAVAILABLE');},resolveAnswer=null,model,clock=Date.now}){
 // addresses holds only accepted jobs, so the global limit also bounds its size.
 const sessions=new Map(),jobs=new Map(),addresses=new Map();let requests=[],draining=false,addressReported=false;
 const reads=createAiReadBuffer({clock});
 const cookie=request=>(request.headers.get('cookie')??'').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-kfm_ai_guest='))?.slice(20)??'';
 const cleanup=()=>{
  const now=clock();requests=requests.filter(t=>t>now-3600000);
  for(const [key,times]of addresses){const recent=times.filter(t=>t>now-3600000);if(recent.length)addresses.set(key,recent);else addresses.delete(key);}
  for(const [key,value]of sessions){if((value.lastAccepted??value.created)<=now-3600000)sessions.delete(key);else value.history=(value.history??[]).filter(item=>item.at>now-900000);}
  for(const [key,job]of jobs){
   if(job.deadline<=now&&['preparing','queued','running'].includes(job.state)){job.abort?.abort();job.state='expired';job.finished=clock();job.packet=null;job.result=null;job.question='';job.query=null;job.context=null;}
   // Accepted work may outlive the result-retention period under load.
   // Retain terminal results for 15 minutes after they finish.
   if(!['preparing','queued','running'].includes(job.state)){
    job.finished??=now;
    if(job.finished<=now-INFERENCE_BUDGETS.retentionMs)jobs.delete(key);
   }
  }
 };
 const cleanupTimer=setInterval(cleanup,30000);cleanupTimer.unref?.();
 const packet=async query=>{
  let timer;const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('EVIDENCE_WITHHELD')),8000);});
  let value;try{value=await Promise.race([reads.run(()=>resolveEvidence(query)),timeout]);}finally{clearTimeout(timer);}
  if(!value)return null;
  if(!Array.isArray(value.evidence)||value.evidence.length>40||!/^sha256:[a-f0-9]{64}$/.test(value.releaseId??'')||Buffer.byteLength(JSON.stringify(value))>24000)throw new Error('EVIDENCE_WITHHELD');
  for(const fact of value.evidence){
   if(!fact||Object.keys(fact).some(k=>!['evidenceRef','text','status','title','url'].includes(k))||!text(fact.evidenceRef,240)||!text(fact.text,800)||!text(fact.title,200)||fact.status!=='documented')throw new Error('EVIDENCE_WITHHELD');
   const url=new URL(fact.url,origin);if(url.origin!==origin||!url.pathname.startsWith('/knowledge/record')||url.username||url.password)throw new Error('EVIDENCE_WITHHELD');
  }
  return value.evidence.length||value.truncated?{releaseId:value.releaseId,evidence:value.evidence,truncated:Boolean(value.truncated)}:null;
 };
 const contextFingerprint=value=>digest({key:value.key,prompt:value.prompt,sourceSummary:value.sourceSummary,releaseId:value.releaseId,references:value.references});
 const readContext=async (selector,referenceTime)=>{
  let timer;try{
   const value=await Promise.race([reads.run(()=>resolveContext(selector,{referenceTime})),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('CONTEXT_UNAVAILABLE')),5000);})]);
   if(!value||!text(value.prompt,2400)||!text(value.label,240)||!text(value.boundary,240))throw new Error('CONTEXT_UNAVAILABLE');
   if(value.sourceSummary!==undefined&&(!text(value.sourceSummary,4096)||isSensitiveQwenQuestion(value.sourceSummary)||localQwenAnswerHasOverPreciseLocation(value.sourceSummary)))throw new Error('CONTEXT_UNAVAILABLE');
   if(value.references!==undefined&&(!Array.isArray(value.references)||value.references.length>4||value.references.some(ref=>{
    if(!ref||!text(ref.label,240)||!text(ref.url,1500)||!['SOURCE_CONTEXT','RELEASED_RECORD'].includes(ref.role))return true;
    try{const url=new URL(ref.url,origin);return url.protocol!=='https:'||Boolean(url.username||url.password)||(ref.role==='RELEASED_RECORD'?(url.origin!==origin||url.pathname!=='/knowledge/record'):!(url.hostname==='kgs.ku.edu'||url.hostname.endsWith('.kgs.ku.edu')));}catch{return true;}
   })))throw new Error('CONTEXT_UNAVAILABLE');
   return value;
  }finally{clearTimeout(timer);}
 };
 /** What this website's own records say, and its closest pages. A fault here only means that the AI is asked as before. */
 const siteReply=(question,options)=>{
  if(!resolveAnswer||question===CONTINUE_REPLY)return null;
  try{return resolveAnswer(question,options);}catch{console.error(JSON.stringify({event:'public_ai_site_answer_failed'}));return null;}
 };
 // A resolved catalog record can change or be denied without having a link or
 // release ID. Recheck every resolved context, not just citation-bearing ones.
 // A reply from the website's own tables stands on them and not on the map, and they change only when the site does.
 const freshContext=async job=>{if(!job.context||job.lookedUp)return true;try{return contextFingerprint(await readContext(job.contextSelector,job.created))===job.contextFingerprint;}catch(error){if(isAiReadPressure(error))throw error;return false;}};
 const fresh=async job=>{const value=await packet(job.query);return Boolean(value&&digest(value)===job.evidenceDigest);};
 const recheckResult=job=>{
  // Share only overlapping checks, never reuse a previously successful snapshot.
  if(!job.recheck)job.recheck=Promise.resolve().then(async()=>{
   const result=job.result;if(!result)return;
   const checks=await Promise.allSettled([result.outcome==='ANSWER'||result.citations?.length?fresh(job):true,freshContext(job)]);
   // A known withdrawal wins even if another source check is temporarily busy.
   const failed=checks.some(check=>check.status==='fulfilled'?!check.value:!isAiReadPressure(check.reason));
   if(!failed){
    const pressure=checks.find(check=>check.status==='rejected');if(pressure)throw pressure.reason;
    return;
   }
   job.result=envelope('ABSTAIN','RELEASE_CHANGED');job.context=null;
  }).finally(()=>{job.recheck=null;});
  return job.recheck;
 };
 const evidenceResult=async job=>{
  if(!await fresh(job))return envelope('ABSTAIN','RELEASE_CHANGED');
  // Deterministic discovery does not require inference or factual selection.
  // Keep the answer withheld and expose only the rechecked reader's links.
  return {...envelope('ABSTAIN','EVIDENCE_MODEL_UNQUALIFIED'),citations:job.packet.evidence.slice(0,4).map(fact=>({evidenceRef:fact.evidenceRef,title:fact.title,url:fact.url})),truncated:job.packet.truncated||job.packet.evidence.length>4};
 };
 const completeEvidence=async job=>{
  job.state='running';
  try{
   const result=await evidenceResult(job);
   if(job.state==='running'&&clock()<job.deadline){job.state='completed';job.finished=clock();job.result=result;}
   else if(job.state==='running'){job.state='expired';job.finished=clock();job.result=null;}
  }catch(error){
   if(job.state==='running'){
    job.state=clock()<job.deadline?'completed':'expired';job.finished=clock();
    job.result=job.state==='completed'?envelope(isAiReadPressure(error)?'ERROR':'ABSTAIN',isAiReadPressure(error)?'AI_READ_BUSY':'EVIDENCE_WITHHELD'):null;
   }
  }finally{job.question='';if(!job.result?.citations?.length){job.packet=null;job.query=null;}}
 };
 const drain=async()=>{
  if(draining)return;draining=true;
  try{while(true){
   cleanup();const job=[...jobs.values()].find(j=>j.state==='queued');if(!job)break;
   if(!model.ready){job.state='completed';job.finished=clock();job.result=envelope('ERROR','MODEL_UNAVAILABLE');job.packet=null;job.question='';job.query=null;continue;}
   job.state='running';job.deadline=Math.min(job.created+PUBLIC_AI_MAX_LIFETIME_MS,clock()+PUBLIC_AI_JOB_MS);job.abort=new AbortController();const timer=setTimeout(()=>job.abort.abort(),Math.max(1,job.deadline-clock()));timer.unref?.();
   try{
    if(job.mode==='explore'){
     if(!await freshContext(job)){job.result=envelope('ABSTAIN','RELEASE_CHANGED');job.context=null;continue;}
     if(job.state!=='running'||job.abort.signal.aborted)continue;
     const session=sessions.get(job.owner);
     const turns=(session?.history??[]).filter(item=>item.contextKey===job.contextKey),previous=turns.at(-1),continuing=job.question===CONTINUE_REPLY;
     if(continuing&&!previous?.outputLimited){job.result=envelope('ABSTAIN','MODEL_CONTINUATION_UNAVAILABLE');continue;}
     const history=turns.map(({question,reply})=>({question,reply}));
     // The model's memory of Kansas counties is poor, so checked facts travel with a question about one. The visitor sees
     // the same facts under the reply, also when the reply itself is held back.
     const facts=continuing?previous.facts:countyFactsFor(job.question,{selected:selectedCounty(job.contextSelector),earlier:previous?.facts,before:turns.at(-2)?.facts,now:clock()});
     job.facts=facts.cards;
     const repeats=value=>hasRepeatedPhrase(value,continuing?previous.question:job.question,facts.counties.length+facts.towns.length);
     const discussion=await model.discuss(job.question,{style:job.style,depth:job.depth,context:job.context?.prompt??'',facts:facts.text,history},job.abort.signal);
     if(job.state!=='running'||job.abort.signal.aborted)continue;
     const output=discussion?.text;
     if(!text(output,16384)||repeats(output)||/https?:\/\/|www\.|\bkfm:/i.test(output)||localQwenAnswerHasOverPreciseLocation(output))job.result=envelope('ABSTAIN','MODEL_OUTPUT_UNQUALIFIED');
     else if(repeatsPriorReply(output,history.at(-1)?.reply)){
      const continuation=job.question===CONTINUE_REPLY;
      job.result={...envelope('ABSTAIN',continuation?'MODEL_CONTINUATION_REPEATED':'MODEL_FOLLOWUP_REPEATED'),followUpQuestion:continuation?'Would you like to ask a narrower question or inspect the original source records?':'The model repeated the earlier reply. Would you like to ask a narrower question or inspect the original source records?'};
     }
     else{
      // A URL, precise location or repetition may cross fragment boundaries.
      const joined=continuing?previous.reply+output:output;
      if(!text(joined,16384)){job.result=envelope('ABSTAIN','MODEL_CONTEXT_LIMIT');continue;}
      if(repeats(joined)||/https?:\/\/|www\.|\bkfm:/i.test(joined)||localQwenAnswerHasOverPreciseLocation(joined)){job.result=envelope('ABSTAIN','MODEL_OUTPUT_UNQUALIFIED');continue;}
      // The AI does not know what this website holds. Where it only says that it has nothing, the closest pages are the better reply.
      if(job.pages?.length&&saysNoData(output)){job.result=envelope('ABSTAIN','SITE_PAGES_ONLY');continue;}
      job.result={...envelope('ABSTAIN','UNVERIFIED_AI_DISCUSSION'),interpretation:output,followUpQuestion:'Would you like a deeper explanation, a practical example, or help exploring the relevant map layers?',contextLimited:Boolean(discussion.contextTrimmed),outputLimited:Boolean(discussion.outputLimited)};
      if(session)session.history=[...(continuing?turns.slice(0,-1):turns),{question:continuing?previous.question:job.question,reply:joined,facts,comparison:null,outputLimited:Boolean(discussion.outputLimited),contextKey:job.contextKey,at:clock()}].slice(-2);
     }
    }
   }catch(error){if(job.state==='running')job.result=envelope(error.code==='MODEL_CONTEXT_LIMIT'?'ABSTAIN':'ERROR',isAiReadPressure(error)?'AI_READ_BUSY':error.code==='MODEL_CONTEXT_LIMIT'?'MODEL_CONTEXT_LIMIT':'MODEL_UNAVAILABLE');}
   finally{clearTimeout(timer);if(job.facts?.length&&job.result?.outcome==='ABSTAIN'&&/^(?:UNVERIFIED_AI_DISCUSSION$|MODEL_)/.test(job.result.reasonCode))job.result.checkedFacts=job.facts;job.facts=null;if(job.state==='running'){job.state=job.abort.signal.aborted?'expired':'completed';job.finished=clock();if(job.state==='expired')job.result=null;}job.abort=null;job.question='';if(!job.result?.citations?.length){job.packet=null;job.query=null;}}
  }}finally{draining=false;}
 };
 return async request=>{
  cleanup();const path=new URL(request.url).pathname.replace(/^\/api\/ai\//,'');
  if(!['GET','POST'].includes(request.method))return reply({reasonCode:'METHOD_DENIED'},405);
  if(new URL(request.url).origin!==origin)return reply({reasonCode:'AI_ORIGIN_HOLD'},503);
  if(request.method==='POST'&&(request.headers.get('origin')!==origin||request.headers.get('sec-fetch-site')==='cross-site'))return reply({reasonCode:'ORIGIN_DENIED'},403);
  // Visitors learn that AI answers, never which model it is or where it runs.
  if(path==='status'&&request.method==='GET')return reply({configured:true,online:model.online,ready:model.ready,evidenceSearchAvailable:true,requiresLogin:false});
  let guest=cookie(request),session=sessions.get(digest(guest)),extra={};
  try{
   if(path==='jobs'&&request.method==='POST'){
    const value=await body(request);
    if(Object.keys(value).some(k=>!['question','term','place','start','end','mode','style','depth','context','investigationId'].includes(k))||!text(value.question,4096)||!text(value.term,120))throw new Error('INVALID_REQUEST');
    if(value.investigationId!==undefined&&!investigationId(value.investigationId))throw new Error('INVALID_REQUEST');
    if(value.context!==undefined&&!validAssistantContext(value.context))throw new Error('INVALID_REQUEST');
    const mode=value.mode??'evidence',style=value.style??'plain',depth=value.depth??'brief';
    if(!['explore','evidence'].includes(mode)||!['plain','technical'].includes(style)||!['brief','expanded'].includes(depth))throw new Error('INVALID_REQUEST');
    const query={term:value.term,place:value.place??'',start:value.start??'',end:value.end??''};
    if(typeof query.place!=='string'||query.place.length>160||!date(query.start)||!date(query.end)||query.start&&query.end&&query.start>query.end)throw new Error('INVALID_REQUEST');
    if(requests.length>=PUBLIC_AI_GLOBAL_LIMIT)throw new Error('GLOBAL_RATE_LIMIT');
    // Set only by the Node delivery layer; without it, guest and global limits still apply.
    const address=clientAddressKey(request.headers.get(CLIENT_ADDRESS_HEADER)),addressKey=address&&digest(['address',address]);
    const addressTimes=addressKey?(addresses.get(addressKey)??[]).filter(t=>t>clock()-3600000):[];
    // Once per process, so the owner can confirm the edge address arrives. Never logs the address.
    if(!addressReported){addressReported=true;console.info(JSON.stringify({event:'public_ai_client_address',keyed:Boolean(addressKey)}));}
    if(addressTimes.length>=PUBLIC_AI_ADDRESS_LIMIT)throw new Error('ADDRESS_RATE_LIMIT');
    if(!session){
     if(sessions.size>=100)throw new Error('QUEUE_FULL');
     guest=token();session={created:clock(),requests:[],history:[]};sessions.set(digest(guest),session);
     extra={'Set-Cookie':'__Host-kfm_ai_guest='+guest+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=3600'};
    }
    session.requests=session.requests.filter(t=>t>clock()-3600000);
    if(session.requests.length>=PUBLIC_AI_GUEST_LIMIT)throw new Error('USER_RATE_LIMIT');
    if([...jobs.values()].some(j=>j.owner===digest(guest)&&['preparing','queued','running'].includes(j.state)))throw new Error('USER_BUSY');
    const pending=[...jobs.values()].filter(j=>['preparing','queued','running'].includes(j.state)).length;
    if(pending>=INFERENCE_BUDGETS.publicSlots)throw new Error('QUEUE_FULL');
    const now=clock(),job={id:token(),owner:digest(guest),question:value.question,query,mode,style,depth,state:'preparing',created:now,deadline:now+(mode==='explore'?(pending+1)*PUBLIC_AI_JOB_MS:90000),packet:null,result:null};
    jobs.set(job.id,job);requests.push(now);session.requests.push(now);
    if(addressKey)addresses.set(addressKey,[...addressTimes,now]);
    // A job accepted near the old cookie expiry still owns its full run and
    // result window. Refresh the same capability, without resetting rate counts.
    session.lastAccepted=now;
    extra={'Set-Cookie':'__Host-kfm_ai_guest='+guest+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=3600'};
    const prepare=async()=>{try{
     const general=mode==='explore'?generalDiscussionQuestion(value.question):null;
     const derivedGeneralTerm=general&&value.question.trim().startsWith(value.term.trim());
     const sensitive=mode==='explore'
      ? (!general&&blockedDiscussionRequest(value.question))||(!derivedGeneralTerm&&blockedDiscussionRequest(value.term))||blockedDiscussionRequest(query.place)
      : sensitiveScope(query.place+' '+(value.context?JSON.stringify(value.context):'')+' '+value.question+' '+value.term);
     // Standalone definitions do not need the currently selected record. Resolve
     // only the public page frame; never read or transmit that record, and keep
     // its conversation partition separate. Other questions retain source gates.
     const contextSelector=general&&value.context?{...value.context,layers:[],selection:null}:value.context;
     if(!sensitive&&value.context){
      const context=await readContext(contextSelector,job.created);
      if(job.state!=='preparing'||clock()>=job.deadline){if(job.state==='preparing')job.state='expired';job.finished=clock();job.context=null;job.question='';job.query=null;return;}
      job.context=context;
      if(protectedContext(job.context.prompt))throw new Error('POLICY_WITHHELD');
      job.contextSelector=contextSelector;job.contextFingerprint=contextFingerprint(job.context);
     }
     const contextKey=job.context?digest({selector:contextSelector,source:job.contextFingerprint}):'no-context';
     // An untrusted, ephemeral partition hint only. Guest ownership, source
     // rechecks and budgets stay authoritative; omitted IDs retain legacy history.
     job.contextKey=value.investigationId===undefined?contextKey:digest({investigationId:value.investigationId.toLowerCase(),context:contextKey});
     const evidence=sensitive||mode==='explore'?null:await packet(query);
     if(job.state!=='preparing'||clock()>=job.deadline){if(job.state==='preparing')job.state='expired';job.finished=clock();job.context=null;job.question='';job.query=null;return;}
     const owner=sessions.get(job.owner),turns=(owner?.history??[]).filter(item=>item.contextKey===job.contextKey);
     const found=!sensitive&&mode==='explore'?countyReply(value.question,{selected:selectedCounty(contextSelector),earlier:turns.at(-1),before:turns.at(-2)?.facts,now:clock()}):null;
     // A question that stands on the selected record is not one that a search of the whole website can answer.
     const about=!sensitive&&mode==='explore'&&!general&&contextSelector?.selection?.kind!=='subsurface'&&(!found||found.reason==='SITE_NOTE')?siteReply(value.question,{county:selectedCounty(contextSelector)?.county??null,follows:turns.length>0}):null;
     if(about?.answer&&(!found||about.answer.leads&&!found.facts.elsewhere)){
      const {text:words,label,references}=about.answer,facts=countyFactsFor(value.question,{selected:selectedCounty(contextSelector),now:clock()});
      if(owner)owner.history=[...turns,{question:value.question,reply:words,facts,comparison:null,outputLimited:false,contextKey:job.contextKey,at:clock()}].slice(-2);
      job.context={key:'kfm-site-answer',label,boundary:'From the records on this website; not admitted evidence',references};job.lookedUp=true;job.contextFingerprint=digest([job.context,words]);
      job.state='completed';job.finished=clock();job.result={...envelope('ABSTAIN','SITE_ANSWER'),sourceSummary:words};job.question='';job.query=null;
      return;
     }
     if(found){
      // Looked up, never generated. The conversation keeps it, so that the next question can go on from it.
      if(owner)owner.history=[...turns,{question:value.question,reply:found.text,facts:found.facts,comparison:found.comparison,outputLimited:false,contextKey:job.contextKey,at:clock()}].slice(-2);
      job.context=found.context;job.lookedUp=true;job.contextFingerprint=digest([found.context,found.text]);
      job.state='completed';job.finished=clock();job.result={...envelope('ABSTAIN',found.reason),sourceSummary:found.text,followUpQuestion:found.followUp};job.question='';job.query=null;
      return;
     }
     if(!sensitive&&mode==='explore'&&contextSelector?.selection?.kind==='subsurface'){
      // Only the server-resolved, rechecked source can supply this summary.
      job.state='completed';job.finished=clock();job.result=job.context?.sourceSummary?{...envelope('ABSTAIN','SOURCE_CONTEXT_ONLY'),sourceSummary:job.context.sourceSummary,followUpQuestion:'Would you like to inspect the original source intervals or compare nearby wells and aquifer ranges?'}:envelope('ABSTAIN','CONTEXT_UNAVAILABLE');job.question='';job.query=null;
     }
     else if(!sensitive&&mode==='explore'){job.pages=about?.pages??[];job.state='queued';void drain();}
     else if(!evidence?.evidence.length){
      const reason=sensitive?'POLICY_WITHHELD':evidence?.truncated?'EVIDENCE_SEARCH_INCOMPLETE':'NO_RELEASED_EVIDENCE';
      job.state='completed';job.finished=clock();job.result=envelope(sensitive?'DENY':'ABSTAIN',reason);job.question='';job.query=null;
     }
     else{
      job.packet=evidence;job.evidenceDigest=digest(evidence);
      // Return the opaque job promptly; do not queue discovery behind inference.
      void completeEvidence(job);
     }
    }catch(error){if(job.state!=='preparing'||clock()>=job.deadline){if(job.state==='preparing')job.state='expired';job.finished=clock();job.context=null;job.question='';job.query=null;return;}const code=isAiReadPressure(error)?'AI_READ_BUSY':['CONTEXT_UNAVAILABLE','CONTEXT_TIME_MISMATCH','POLICY_WITHHELD'].includes(error.message)?error.message:'EVIDENCE_WITHHELD';job.state='completed';job.finished=clock();job.result=envelope(code==='POLICY_WITHHELD'?'DENY':code==='AI_READ_BUSY'?'ERROR':'ABSTAIN',code);job.question='';job.packet=null;job.query=null;job.context=null;}};
    void prepare();
    return reply({id:job.id,deadline:job.deadline},202,extra);
   }
   const match=/^jobs\/([A-Za-z0-9_-]{43})(\/cancel)?$/.exec(path);
   if(match){
    if(!session)return reply({reasonCode:'SESSION_REQUIRED'},401);
    const job=jobs.get(match[1]);if(!job||job.owner!==digest(guest))return reply({reasonCode:'JOB_NOT_FOUND'},404);
    if(match[2]&&request.method==='POST'){
     const value=await body(request);if(Object.keys(value).length)throw new Error('INVALID_REQUEST');
     const cancelled=['preparing','queued','running'].includes(job.state);if(cancelled){job.state='cancelled';job.finished=clock();job.abort?.abort();job.packet=null;job.result=null;job.context=null;job.question='';job.query=null;}
     return reply({cancelled});
    }
    if(!match[2]&&request.method==='GET'){
     const release=reads.admit(session);
     try{
      if(job.result)await recheckResult(job);
      cleanup();
      if(!sessions.has(job.owner))return reply({reasonCode:'SESSION_REQUIRED'},401);
      if(jobs.get(job.id)!==job)return reply({reasonCode:'JOB_NOT_FOUND'},404);
      // Use current state after awaiting: cancellation/withdrawal never reverses.
      const reusable=job.result&&job.result.outcome==='ABSTAIN'&&job.result.reasonCode!=='RELEASE_CHANGED';
      const contextReleaseId=reusable?job.context?.releaseId??null:null,evidenceReleaseId=reusable?job.packet?.releaseId??null:null;
      return reply({id:job.id,state:job.state,mode:job.mode,deadline:job.deadline,result:job.result,
       checkedAt:new Date(clock()).toISOString(),
       sourceRevision:reusable&&(job.context?.key||job.packet)?'sha256:'+digest({context:job.context?job.contextFingerprint:null,evidence:job.packet?job.evidenceDigest:null}):null,
       releaseId:contextReleaseId&&evidenceReleaseId&&contextReleaseId!==evidenceReleaseId?null:contextReleaseId??evidenceReleaseId,
       contextReleaseId,evidenceReleaseId,...(job.pages?.length&&['queued','running','completed'].includes(job.state)&&job.result?.outcome!=='DENY'?{pages:job.pages}:{}),
       context:job.context?{label:job.context.label,boundary:job.context.boundary,references:job.context.references??[]}:null});
     }finally{release();}
    }
   }
   return reply({reasonCode:'ROUTE_NOT_FOUND'},404);
  }catch(error){
   if(isAiReadPressure(error))return reply({reasonCode:error.message},429,{'Retry-After':String(error.retryAfter)});
   const code=['INVALID_REQUEST','BODY_TIMEOUT','REQUEST_TOO_LARGE','GLOBAL_RATE_LIMIT','ADDRESS_RATE_LIMIT','USER_RATE_LIMIT','USER_BUSY','QUEUE_FULL'].includes(error.message)?error.message:'AI_UNAVAILABLE';
   return reply({reasonCode:code},['GLOBAL_RATE_LIMIT','ADDRESS_RATE_LIMIT','USER_RATE_LIMIT','QUEUE_FULL'].includes(code)?429:code==='AI_UNAVAILABLE'?503:400,extra);
  }
 };
}
let runtime,providerWarned=false;
// The paired home provider is the only inference source. Missing or retired
// selections fail closed; no local model process or alternate provider exists.
export function selectAiProvider(env=process.env){
 const provider=env.KFM_AI_PROVIDER;
 if(!provider)return {provider:null,reasonCode:'AI_PROVIDER_NOT_CONFIGURED'};
 if(provider==='hosted-qwen3')return {provider:null,reasonCode:'AI_PROVIDER_RETIRED'};
 if(provider===HOME_PROVIDER){try{return {provider,config:homeInferenceConfig(env)};}catch(error){return {provider,reasonCode:error.code??'AI_PROVIDER_CONFIG_INVALID'};}}
 return {provider:null,reasonCode:'AI_PROVIDER_UNKNOWN'};
}
/** @param {any} resolveEvidence @param {any} resolveContext @param {any} [resolveAnswer] */
export function publicAiRuntime(resolveEvidence,resolveContext,resolveAnswer=null){
 const origin=process.env.KFM_HOSTED_AI_ORIGIN;
 const valid=process.env.KFM_HOSTED_AI==='1'&&hostedAiOriginAllowed(origin);
 const selected=valid?selectAiProvider():null;
 if(selected?.reasonCode&&!providerWarned){providerWarned=true;console.warn('[KFM public AI] '+selected.reasonCode);}
 if(!valid||selected.reasonCode)return async request=>reply({configured:false,online:false,ready:false,evidenceSearchAvailable:false,requiresLogin:false,reasonCode:'HOSTED_AI_NOT_CONFIGURED'},new URL(request.url).pathname==='/api/ai/status'?200:503);
 if(!runtime)runtime=createPublicAiHandler({origin,resolveEvidence:query=>resolveEvidence(query,origin),resolveContext,resolveAnswer,model:getHomeInferenceModel(selected.config)});
 return runtime;
}
