// Recreate the safe fixed Cheyenne Bottoms projection from the independently
// inspected NOAA GPD raw and Fossil 70 text extracts. No raw records or site
// coordinates are written to the application. Hashes describe these extracts,
// not an asserted byte-for-byte download from the provider.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {POLLEN_FORMAT,POLLEN_SOURCE,validatePollenCoreShape} from '../app/labs/pollen-core/pollen-model.mjs';
const hash=text=>createHash('sha256').update(text).digest('hex');
const requireValue=(condition,message)=>{if(!condition)throw Error(message);};
const number=s=>{requireValue(/^\d+(?:\.\d+)?$/.test(s),'Unexpected GPD numeric token');const n=Number(s);requireValue(Number.isFinite(n),'Non-finite GPD value');return n;};
export function parsePollenExtract(text,harmonized=false){
 requireValue(typeof text==='string'&&text.length<200000,'Unexpected GPD input size');
 const lines=text.replaceAll('\r\n','\n').split('\n'),start=lines.findIndex(l=>/^\s*\d+\s+\d+\s*$/.test(l)),header=lines.slice(0,start).join('\n');
 requireValue(start>0&&header.includes('# GPD ASCII Format')&&/# Site name:\s+Cheyenne Bottoms\s*$/m.test(header)&&/# Place:\s+USA:Kansas\s*$/m.test(header)&&header.includes('Unconformity at')&&header.includes('588 cm')&&header.includes('incorporation of old')&&header.includes('NAPD 1')&&header.includes('Top 218 cm of core was spoil deposits'),'Different source or missing chronological cautions');
 requireValue(header.includes(harmonized?'# Counts - <Fossil 70> Pollen Types':'# Raw Counts - All Pollen Types')&&header.includes(harmonized?'# 27 Mar 00':'# 23 Mar 00'),'Unexpected pollen source format or edition');
 const [variables,levels]=lines[start].trim().split(/\s+/).map(Number);requireValue(variables===(harmonized?71:90)&&levels===100,'Unexpected GPD dimensions');
 const defs=lines.slice(start+1,start+1+variables).map((line,i)=>{const m=/^\s*(\d+)\s+(\S+)\s+([ABFQXZ-])\s+(.+)$/.exec(line);requireValue(m&&Number(m[1])===i+1,'Unexpected GPD variable definition');return {code:m[2],group:m[3],label:m[4]};});
 const grassCode=harmonized?'Poaae.ud':'Poaae',grass=defs.findIndex(d=>d.code===grassCode&&d.group==='B'&&d.label.startsWith('Poaceae')),art=defs.findIndex(d=>d.code==='Art'&&d.group==='B'&&d.label==='Artemisia');
 requireValue(grass>=0&&art>=0&&new Set(defs.map(d=>d.code)).size===variables,'Missing or repeated pollen definitions');
 const trees=defs.flatMap((d,i)=>d.group==='A'?[i]:[]),herbs=defs.flatMap((d,i)=>d.group==='B'?[i]:[]);requireValue(trees.length>0&&herbs.length>0,'Missing denominator codes');
 let cursor=start+1+variables;const samples=[];
 for(let j=0;j<levels;j++){
  const fields=lines[cursor++]?.split(',').map(s=>s.trim());requireValue(fields?.length===3&&fields[0]&&fields[2]&&fields[1]==='','Unexpected level header');
  const depthCm=number(fields[0]),modelAgeBp=number(fields[2]),values=[];
  for(let k=0;k<Math.ceil(variables/10);k++){
   const tokens=lines[cursor++]?.trim().split(/\s+/);requireValue(tokens?.length===Math.min(10,variables-k*10),'Truncated or shifted GPD level');values.push(...tokens.map(number));
  }
  requireValue(values.length===variables&&[...trees,...herbs].every(i=>Number.isSafeInteger(values[i])),'Non-integer pollen count');
  const treeCount=trees.reduce((a,i)=>a+values[i],0),herbCount=herbs.reduce((a,i)=>a+values[i],0),grassCount=values[grass],artCount=values[art];
  samples.push({depthCm,modelAgeBp,counts:{trees:treeCount,grass:grassCount,artemisia:artCount,otherHerbs:herbCount-grassCount-artCount},denominator:treeCount+herbCount});
 }
 requireValue(lines.slice(cursor).every(l=>!l.trim()),'Unexpected trailing GPD records');
 const dateSection=header.split('# Radiocarbon dates:')[1]?.split('# Dating notes:')[0];requireValue(dateSection&&header.includes('rejects DIC-3313'),'Missing source dating controls or rejection note');
 const controls=dateSection.split('\n').flatMap(line=>{const m=/^#\s+(\d+(?:\.\d+)?)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+\S+\s+.+$/.exec(line);return m?[{depthCm:number(m[1]),thicknessCm:number(m[2]),ageBp:number(m[3]),sdOlder:number(m[4]),sdYounger:number(m[5]),usedInModel:m[6]!=='DIC-3313'}]:[];});
 requireValue(controls.length===6,'Incomplete dating controls');return {samples,controls};
}
export function preparePollenCore(raw,harmonized,capturedAt){
 const a=parsePollenExtract(raw),b=parsePollenExtract(harmonized,true);
 requireValue(JSON.stringify(a.samples)===JSON.stringify(b.samples),'Raw and harmonized pollen projections disagree');requireValue(JSON.stringify(a.controls)===JSON.stringify(b.controls),'Raw and harmonized dating controls disagree');
 const payload={format:POLLEN_FORMAT,capturedAt,source:POLLEN_SOURCE,extracts:[{id:'raw',url:POLLEN_SOURCE.rawUrl,bytes:Buffer.byteLength(raw),sha256:hash(raw)},{id:'fossil70',url:POLLEN_SOURCE.harmonizedUrl,bytes:Buffer.byteLength(harmonized),sha256:hash(harmonized)}],samples:a.samples,controls:a.controls,crossCheck:{levels:a.samples.length,denominators:a.samples.length,groupVectors:a.samples.length,datingControls:a.controls.length}};
 return validatePollenCoreShape({...payload,projectionSha256:hash(JSON.stringify(payload))});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [rawPath,harmonizedPath,capturedAt]=process.argv.slice(2);requireValue(rawPath&&harmonizedPath&&capturedAt,'Usage: node scripts/prepare-pollen-core.mjs RAW_TEXT FOSSIL70_TEXT CAPTURE_PROCESSED_AT');
 const snapshot=preparePollenCore(readFileSync(rawPath,'utf8'),readFileSync(harmonizedPath,'utf8'),capturedAt);
 writeFileSync(new URL('../app/labs/pollen-core/pollen-core.json',import.meta.url),JSON.stringify(snapshot,null,2)+'\n');
 console.log(`Derived ${snapshot.samples.length} pollen levels and ${snapshot.controls.length} dating controls; ${snapshot.projectionSha256}`);
}
