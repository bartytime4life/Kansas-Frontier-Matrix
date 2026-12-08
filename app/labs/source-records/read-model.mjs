import {archiveStudy,RECORD_PAGE_LIMIT,studySelectionKey,defaultStudySelection,literatureIndexUrl,LITERATURE_INDEXES} from '../source-studies.mjs';
import {boundedStoryText,withStoryDeadline} from '../../living-welcome/stories/story-bundle.mjs';
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const scalar=v=>v===null||typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v.length<=900;
export function validateResearchRead(reply,study,selection=null,index='auto'){
 const spec=archiveStudy(study),keys=spec?.columns.map(c=>c.key)||[];
 if(!spec||!object(reply)||reply.format!=='kfm-research-records-v1'||reply.state!=='ready'||reply.study!==study||(spec.collection?reply.collection!==spec.collection||reply.kind!=='archive':reply.selection!==selection||reply.kind!=='provider')||!Array.isArray(reply.rows)||reply.rows.length>RECORD_PAGE_LIMIT||!Number.isSafeInteger(reply.loaded)||reply.loaded<reply.rows.length||reply.loaded>RECORD_PAGE_LIMIT||!hash(reply.projectionSha256)||typeof reply.retrievedAt!=='string'||!Number.isFinite(Date.parse(reply.retrievedAt))||!['live','fresh','stale','unknown'].includes(reply.cache)||typeof reply.scope!=='string'||reply.scope.length>1200||typeof reply.provider!=='string'||typeof reply.sourceUrl!=='string'||!Array.isArray(reply.sourceHashes)||reply.sourceHashes.length>RECORD_PAGE_LIMIT||!reply.sourceHashes.every(hash)||typeof reply.hasMore!=='boolean'||(reply.hasMore?typeof reply.nextCursor!=='string'||reply.nextCursor.length>1200:reply.nextCursor!==null)||!reply.rows.every(row=>object(row)&&Object.keys(row).length===keys.length&&keys.every(key=>Object.hasOwn(row,key)&&scalar(row[key]))))throw new Error('Source response could not be verified for this study.');
 const u=new URL(reply.sourceUrl);if(u.protocol!=='https:'||u.username||u.password)throw new Error('Unexpected source reference.');
 if(['species','research-literature'].includes(study)&&(!Number.isSafeInteger(reply.total)||reply.total<0))throw new Error('Unexpected provider count.');
 if(typeof reply.note!=='string'||reply.note.length>2000)throw new Error('Unexpected source limitations.');
 if(study==='research-literature'&&(!Object.hasOwn(LITERATURE_INDEXES,index)||reply.requestedIndex!==index||!['europe-pmc','crossref'].includes(reply.index)||index!=='auto'&&reply.index!==index||reply.provider!==(reply.index==='crossref'?'Crossref':'Europe PMC')||reply.sourceUrl!==literatureIndexUrl(selection,reply.index)))throw new Error('Publication index response did not match the selected source.');
 return reply;
}
// The server's digest binds the exact sanitized receipt, including its source
// and retrieval state. Do not display a mismatched response or re-hash it in
// the UI. This is a consistency check, not a provider digital signature.
export async function verifyResearchProjection(reply){
 const {projectionSha256,...signed}=reply;
 const digest=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(signed)));
 const actual=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 if(actual!==projectionSha256)throw new Error('The source receipt fingerprint did not match the returned records.');
 return reply;
}
const failureMessages=Object.freeze({
 ARCHIVE_NOT_CONFIGURED:'The public archive connection is not available on this host.',
 ARCHIVE_UNAVAILABLE:'The archive did not return a successful source page.',
 PUBLICATION_INDEX_UNAVAILABLE:'The requested publication index lookup did not return a usable response.',
 SOURCE_READ_UNAVAILABLE:'The source did not return a usable, verified response.',
 INVALID_STUDY_REQUEST:'The requested study or source selection was not recognized.',
});
async function failedResearchRead(response,study,signal){
 try{const body=JSON.parse(await boundedStoryText(response,4_096,{signal}));if(body?.format==='kfm-research-records-v1'&&body.state==='unavailable'&&(body.study===study||body.reason==='INVALID_STUDY_REQUEST')&&Object.hasOwn(failureMessages,body.reason))return failureMessages[body.reason];}catch{if(signal.aborted)throw signal.reason;}
 return 'The source is unavailable for this request. Try again or open the provider documentation.';
}
export async function loadResearchRead(study,{after,selection,index='auto',signal,fetcher=fetch}={}){
 const p=new URLSearchParams({study});if(after)p.set('after',after);const key=studySelectionKey(study),selected=key?(selection??defaultStudySelection(study)):null;if(key&&selected)p.set(key,selected);if(study==='research-literature'&&index!=='auto')p.set('index',index);
 return withStoryDeadline(async controller=>{const response=await fetcher(`/api/research-records?${p}`,{signal:controller,headers:{Accept:'application/json'},cache:'no-store'});if(!response.ok)throw new Error(await failedResearchRead(response,study,controller));const reply=JSON.parse(await boundedStoryText(response,256_000,{signal:controller}));return verifyResearchProjection(validateResearchRead(reply,study,selected,index));},{signal});
}
export const RESEARCH_DISPLAY_CONTEXT=Object.freeze({current:'Current source response','last-successful':'Last successful response in this session — not a new read','retained-bibliography':'Dated retained Crossref bibliography — not a new read'});
export function researchReadKey(study,selection,after,index='auto'){return JSON.stringify([study,selection??null,after??null,study==='research-literature'?index:null]);}
// Keep a small in-memory history of exact study/selection/page identities.
// Never borrow a different selection's rows or persist them to browser storage.
export function rememberResearchRead(reads,key,reply){const next=new Map(reads);next.delete(key);next.set(key,reply);while(next.size>8)next.delete(next.keys().next().value);return next;}
export function visibleResearchRead(current,reads,key,retained=null){
 if(current?.reply)return {reply:current.reply,context:'current'};
 if(reads.has(key))return {reply:reads.get(key),context:'last-successful'};
 if(retained)return {reply:retained,context:'retained-bibliography'};
 return {reply:null,context:null};
}
export function filterResearchRows(rows,query){const terms=query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);return rows.filter(row=>terms.every(term=>Object.values(row).filter(v=>v!==null).map(String).join(' ').toLocaleLowerCase().includes(term)));}
// Report the denominators separately. A supplied field can be a native
// disclosure code; field coverage is not measurement or collection coverage.
export function sourceViewSummary(reply,rows,spec,{page=null,filter='',chart=null}={}){
 const archivePage=spec.collection&&Number.isSafeInteger(page)&&page>=1?page:null;
 return {archivePage,returnedPositions:reply.loaded,qualifiedRows:reply.rows.length,displayedRows:rows.length,filter:String(filter).slice(0,120),figure:chart?.label??null,fieldCoverage:spec.columns.map(c=>{const supplied=rows.filter(row=>row[c.key]!==null&&row[c.key]!==undefined&&row[c.key]!=='').length;return {field:c.key,label:c.label,supplied,notSupplied:rows.length-supplied};})};
}
export function researchRowsCsv(reply,rows,spec,context='current',summary=null){
 const cell=v=>{if(v==null)return '';let s=String(v);if(typeof v==='string'&&/^\s*[=+\-@\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 const heading=[...spec.columns.map(c=>c.label),'Source','Retrieved at','Scope','Read projection SHA-256','Display context',...(summary?['Archive page','Returned positions','Qualified rows before filter','Rows in view','Within-page filter','Selected figure']:[])];
 const selection=summary?[summary.archivePage,summary.returnedPositions,summary.qualifiedRows,summary.displayedRows,summary.filter,summary.figure]:[];
 return [heading,...rows.map(row=>[...spec.columns.map(c=>row[c.key]),reply.provider,reply.retrievedAt,reply.scope,reply.projectionSha256,RESEARCH_DISPLAY_CONTEXT[context]??RESEARCH_DISPLAY_CONTEXT.current,...selection])].map(row=>row.map(cell).join(',')).join('\r\n');
}
