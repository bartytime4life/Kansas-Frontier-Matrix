import {archiveStudy,RECORD_PAGE_LIMIT,studySelectionKey} from '../source-studies.mjs';
import {boundedStoryText,withStoryDeadline} from '../../living-welcome/stories/story-bundle.mjs';
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const scalar=v=>v===null||typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v.length<=900;
export function validateResearchRead(reply,study,selection=null){
 const spec=archiveStudy(study),keys=spec?.columns.map(c=>c.key)||[];
 if(!spec||!object(reply)||reply.format!=='kfm-research-records-v1'||reply.state!=='ready'||reply.study!==study||(spec.collection?reply.collection!==spec.collection||reply.kind!=='archive':reply.selection!==selection||reply.kind!=='provider')||!Array.isArray(reply.rows)||reply.rows.length>RECORD_PAGE_LIMIT||!Number.isSafeInteger(reply.loaded)||reply.loaded<reply.rows.length||reply.loaded>RECORD_PAGE_LIMIT||!hash(reply.projectionSha256)||typeof reply.retrievedAt!=='string'||!Number.isFinite(Date.parse(reply.retrievedAt))||!['live','fresh','stale','unknown'].includes(reply.cache)||typeof reply.scope!=='string'||reply.scope.length>1200||typeof reply.provider!=='string'||typeof reply.sourceUrl!=='string'||!Array.isArray(reply.sourceHashes)||reply.sourceHashes.length>RECORD_PAGE_LIMIT||!reply.sourceHashes.every(hash)||typeof reply.hasMore!=='boolean'||(reply.hasMore?typeof reply.nextCursor!=='string'||reply.nextCursor.length>1200:reply.nextCursor!==null)||!reply.rows.every(row=>object(row)&&Object.keys(row).length===keys.length&&keys.every(key=>Object.hasOwn(row,key)&&scalar(row[key]))))throw new Error('Source response could not be verified for this study.');
 const u=new URL(reply.sourceUrl);if(u.protocol!=='https:'||u.username||u.password)throw new Error('Unexpected source reference.');
 if(['species','research-literature'].includes(study)&&(!Number.isSafeInteger(reply.total)||reply.total<0))throw new Error('Unexpected provider count.');
 return reply;
}
export async function loadResearchRead(study,{after,selection,signal}={}){
 const p=new URLSearchParams({study});if(after)p.set('after',after);const key=studySelectionKey(study);if(key&&selection)p.set(key,selection);
 return withStoryDeadline(async controller=>{const response=await fetch(`/api/research-records?${p}`,{signal:controller,headers:{Accept:'application/json'},cache:'no-store'});if(!response.ok){void response.body?.cancel().catch(()=>{});throw new Error('The source is unavailable for this request. Try again or open the provider documentation.');}const reply=JSON.parse(await boundedStoryText(response,256_000,{signal:controller}));return validateResearchRead(reply,study,selection);},{signal});
}
export function filterResearchRows(rows,query){const terms=query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);return rows.filter(row=>terms.every(term=>Object.values(row).filter(v=>v!==null).map(String).join(' ').toLocaleLowerCase().includes(term)));}
export function researchRowsCsv(reply,rows,spec){
 const cell=v=>{if(v==null)return '';let s=String(v);if(typeof v==='string'&&/^\s*[=+\-@\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 const heading=[...spec.columns.map(c=>c.label),'Source','Retrieved at','Scope','Read projection SHA-256'];
 return [heading,...rows.map(row=>[...spec.columns.map(c=>row[c.key]),reply.provider,reply.retrievedAt,reply.scope,reply.projectionSha256])].map(row=>row.map(cell).join(',')).join('\r\n');
}
