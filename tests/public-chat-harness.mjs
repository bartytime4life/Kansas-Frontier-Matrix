// The public chat's real request handler with a stand-in for the model, and the browser's own check of every reply.
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {createAssistantContextResolver} from '../server/assistant-context.mjs';
import {createPublicAiHandler} from '../server/public-ai-handler.mjs';

const contract=await readFile(new URL('../app/assistant/response-contract.ts',import.meta.url),'utf8');
export const {validateAIResponse}=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(contract,
 {compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
export const origin='https://kansasfrontiermatrix.com';

/** The browser's snapshot of a county clicked on the map, as app/page.tsx sends it. */
export const picked=county=>({version:1,frame:2026,view:'2D',surface:'map',layers:[],selection:{kind:'display',title:county,source:'U.S. Census Bureau',
 description:county+' is shown from the 2020 Census county baseline. The 2020 Census population count is 38,470.',time:'2020 Census geography, population and housing baseline'}});

/** One visitor's chat. `calls` holds what the model was given, and `wait` moves the clock, as the chat takes few questions an hour. */
export function chat(discuss=async()=>({text:'A synthetic explanation.'}),ready=true,resolveAnswer=undefined){
 const calls=[];let now=Date.now(),cookie;
 const handler=createPublicAiHandler({origin,clock:()=>now,resolveContext:createAssistantContextResolver(),resolveEvidence:async()=>null,resolveAnswer,
  model:{ready,online:ready,discuss:async(question,options)=>{calls.push({question,...options});return discuss(question,options);}}});
 const request=async(path,body)=>{
  const response=await handler(new Request(origin+'/api/ai/'+path,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json',Origin:origin}:{}),...(cookie?{Cookie:cookie}:{})},body:body&&JSON.stringify(body)}));
  cookie=response.headers.get('set-cookie')?.split(';')[0]??cookie;return validateAIResponse(path,await response.json(),origin);
 };
 const ask=async(question,extra={})=>{
  const {id}=await request('jobs',{question,term:question.slice(0,40),mode:'explore',...extra});
  for(let n=0;n<50;n++){const job=await request('jobs/'+id);if(job.state==='completed')return job;await new Promise(resolve=>setImmediate(resolve));}
  throw Error('The question did not finish.');
 };
 return {ask,request,calls,wait:milliseconds=>{now+=milliseconds;}};
}
