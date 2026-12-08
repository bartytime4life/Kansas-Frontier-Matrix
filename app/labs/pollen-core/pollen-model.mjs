// The Cheyenne Bottoms record is a historical archive, not a live observation
// or a statewide reconstruction. Only broad pollen counts and age controls
// are retained; no coordinates, raw taxa, lab identifiers or site records.
export const POLLEN_FORMAT='kfm-pollen-core-context-v1';
export const POLLEN_CORE_ROUTE='/labs/pollen-core';
export const POLLEN_SOURCE=Object.freeze({
 provider:'NOAA NCEI · North American Pollen Database',
 site:'Cheyenne Bottoms, central Kansas',
 rawUrl:'https://ncei.noaa.gov/pub/data/paleo/pollen/asciifiles/fossil/ascfiles/gpd/cheyenne.txt',
 harmonizedUrl:'https://ncei.noaa.gov/pub/data/paleo/pollen/asciifiles/fossil/f70files/gpd/cheyenne_f70.txt',
 citation:'Fredlund, G. G. (1995). Late Quaternary Pollen Record from Cheyenne Bottoms, Kansas. Quaternary Research 43, 67–79.',
 doi:'https://doi.org/10.1006/qres.1995.1007',
 archiveDate:'2000-03-23',chronology:'NAPD 1',topCm:218,breakCm:588,
});
export const POLLEN_GROUPS=Object.freeze([
 {id:'trees',label:'Trees & shrubs',short:'Trees / shrubs',color:'#a5c78a'},
 {id:'grass',label:'Grass (Poaceae)',short:'Grass',color:'#72d1c2'},
 {id:'artemisia',label:'Artemisia',short:'Artemisia',color:'#c4b1e3'},
 {id:'otherHerbs',label:'Other herbs',short:'Other herbs',color:'#e6bc78'},
]);
export const POLLEN_ZONES=Object.freeze({all:{label:'All measured levels'},upper:{label:'Above the sediment break'},lower:{label:'Below the sediment break'}});
export const POLLEN_REPORT_SCOPES=Object.freeze({level:'Selected level',section:'Selected core section',chronology:'Reported dating controls'});
export const POLLEN_COUNT_METHOD='The denominator is the sum of source A-coded tree/shrub and B-coded herb pollen counts at each level. Grass (Poaceae) and Artemisia are named subsets of B; other herbs are the remainder. Spores, aquatics, unknown or reworked types and ancillary sediment measurements are excluded. Shares describe counted pollen in this denominator, not plant cover, biomass or climate.';
export const POLLEN_AGE_LIMIT='The source reports NAPD 1 modeled ages in years BP, not calibrated calendar dates. It notes old-carbon bias in bulk sediments, a rejected radiocarbon date and an unconformity at 588 cm. Above 218 cm is spoil deposit, not part of this measured marsh record. No interpolation across the unconformity, calibrated age model, duration estimate, or regional vegetation reconstruction is made here.';
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const integer=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const date=v=>typeof v==='string'&&v.length<=40&&Number.isFinite(Date.parse(v));
const fail=()=>{throw Error('Invalid retained pollen source receipt.');};

export function validatePollenCoreShape(snapshot){
 if(!exact(snapshot,['format','capturedAt','source','extracts','samples','controls','crossCheck','projectionSha256'])||snapshot.format!==POLLEN_FORMAT||!date(snapshot.capturedAt)||JSON.stringify(snapshot.source)!==JSON.stringify(POLLEN_SOURCE)||!sha(snapshot.projectionSha256))fail();
 if(!Array.isArray(snapshot.extracts)||snapshot.extracts.length!==2||!snapshot.extracts.every((e,i)=>exact(e,['id','url','bytes','sha256'])&&e.id===['raw','fossil70'][i]&&e.url===[POLLEN_SOURCE.rawUrl,POLLEN_SOURCE.harmonizedUrl][i]&&integer(e.bytes,1,200000)&&sha(e.sha256)))fail();
 if(!exact(snapshot.crossCheck,['levels','denominators','groupVectors','datingControls'])||snapshot.crossCheck.levels!==100||snapshot.crossCheck.denominators!==100||snapshot.crossCheck.groupVectors!==100||snapshot.crossCheck.datingControls!==6)fail();
 if(!Array.isArray(snapshot.samples)||snapshot.samples.length!==100||!Array.isArray(snapshot.controls)||snapshot.controls.length!==6)fail();
 let priorDepth=0,priorAge=-1,upper=0,lower=0;
 for(const sample of snapshot.samples){
  if(!exact(sample,['depthCm','modelAgeBp','counts','denominator'])||!integer(sample.depthCm,218,1919)||sample.depthCm<=priorDepth||!integer(sample.modelAgeBp,0,40000)||sample.modelAgeBp<priorAge||!exact(sample.counts,POLLEN_GROUPS.map(g=>g.id))||!Object.values(sample.counts).every(v=>integer(v,0,100000))||!integer(sample.denominator,1,100000)||Object.values(sample.counts).reduce((a,b)=>a+b,0)!==sample.denominator||sample.depthCm===POLLEN_SOURCE.breakCm)fail();
  if(sample.depthCm<POLLEN_SOURCE.breakCm)upper++;else lower++;
  priorDepth=sample.depthCm;priorAge=sample.modelAgeBp;
 }
 if(upper!==20||lower!==80||snapshot.samples[0].depthCm!==218||snapshot.samples[0].modelAgeBp!==0||snapshot.samples.at(-1).depthCm!==1919||snapshot.samples.at(-1).modelAgeBp!==29736)fail();
 let controlDepth=0,rejected=0;
 for(const c of snapshot.controls){
  if(!exact(c,['depthCm','thicknessCm','ageBp','sdOlder','sdYounger','usedInModel'])||!integer(c.depthCm,218,1919)||c.depthCm<=controlDepth||!integer(c.thicknessCm,0,1000)||!integer(c.ageBp,0,50000)||!integer(c.sdOlder,0,10000)||!integer(c.sdYounger,0,10000)||c.sdYounger>c.ageBp||typeof c.usedInModel!=='boolean')fail();
  if(!c.usedInModel){rejected++;if(c.depthCm!==1256)fail();}controlDepth=c.depthCm;
 }
 if(rejected!==1)fail();
 return snapshot;
}
export async function validatePollenCore(snapshot){
 validatePollenCoreShape(snapshot);const {projectionSha256,...payload}=snapshot;
 const bytes=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload))),actual=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
 if(actual!==projectionSha256)throw Error('Retained pollen projection fingerprint did not match.');return snapshot;
}
const inZone=(depth,zone)=>zone==='upper'?depth<POLLEN_SOURCE.breakCm:zone==='lower'?depth>POLLEN_SOURCE.breakCm:true;
export const pollenRows=(snapshot,zone='all')=>snapshot.samples.filter(s=>inZone(s.depthCm,zone));
export const pollenControls=(snapshot,zone='all')=>snapshot.controls.filter(c=>inZone(c.depthCm,zone));
export const pollenShare=(row,group)=>row&&row.denominator>0&&Object.hasOwn(row.counts,group)?100*row.counts[group]/row.denominator:null;
export const pollenRound=v=>Math.round(v*100)/100;
export function pollenStats(rows){
 if(!rows.length)return {levels:0,minimumCount:null,maximumCount:null,groups:[]};
 return {levels:rows.length,minimumCount:Math.min(...rows.map(r=>r.denominator)),maximumCount:Math.max(...rows.map(r=>r.denominator)),groups:POLLEN_GROUPS.map(g=>{
  const v=rows.map(r=>pollenShare(r,g.id)).filter(Number.isFinite).sort((a,b)=>a-b),n=v.length,mid=Math.floor(n/2);
  return {...g,n,min:v[0]??null,median:n?(n%2?v[mid]:(v[mid-1]+v[mid])/2):null,max:v.at(-1)??null};
 })};
}
export function pollenSelection(snapshot,input={}){
 input=input||{};
 const zone=Object.hasOwn(POLLEN_ZONES,input.zone)?input.zone:'all',group=POLLEN_GROUPS.some(g=>g.id===input.group)?input.group:'trees',reportScope=Object.hasOwn(POLLEN_REPORT_SCOPES,input.reportScope)?input.reportScope:'level',rows=pollenRows(snapshot,zone),depthCm=rows.some(r=>r.depthCm===input.depthCm)?input.depthCm:rows[0].depthCm;
 return {zone,group,depthCm,reportScope};
}
export function pollenCoreHref(settings){
 const {zone,group,depthCm,reportScope,snapshotSha256}=settings||{};
 if(!Object.hasOwn(POLLEN_ZONES,zone)||!POLLEN_GROUPS.some(g=>g.id===group)||!integer(depthCm,218,1919)||!inZone(depthCm,zone)||depthCm===POLLEN_SOURCE.breakCm||!Object.hasOwn(POLLEN_REPORT_SCOPES,reportScope)||!sha(snapshotSha256))return null;
 return POLLEN_CORE_ROUTE+'?'+new URLSearchParams({zone,group,depth:String(depthCm),report:reportScope,snapshot:snapshotSha256});
}
export function pollenSelectionFromSearch(snapshot,search){
 const p=new URLSearchParams(search),single=k=>p.getAll(k).length===1?p.get(k):null,depth=single('depth'),requestedSnapshot=single('snapshot');
 const input={zone:single('zone'),group:single('group'),depthCm:depth&&/^\d{3,4}$/.test(depth)?Number(depth):null,reportScope:single('report')},selection=pollenSelection(snapshot,input);
 return {selection,notice:p.has('snapshot')&&requestedSnapshot!==snapshot.projectionSha256?'The linked capture differs from the retained source in this build. Its exact report remains intact; this is a separate current retained view.':p.has('depth')&&input.depthCm!==selection.depthCm?'The requested level is not in this retained section. Showing its first measured level.':''};
}
export function pollenCsv(snapshot,selection){
 const rows=pollenRows(snapshot,pollenSelection(snapshot,selection).zone),cols=['Depth (cm)','NAPD 1 modeled age (yr BP)','A+B pollen denominator',...POLLEN_GROUPS.flatMap(g=>[g.label+' count',g.label+' percent of A+B']),'Archived section','Projection SHA-256','Extraction processed at','Source URL'];
 const cell=v=>'"'+String(v??'').replaceAll('"','""')+'"';
 return [cols,...rows.map(r=>[r.depthCm,r.modelAgeBp,r.denominator,...POLLEN_GROUPS.flatMap(g=>[r.counts[g.id],pollenShare(r,g.id).toFixed(6)]),r.depthCm<POLLEN_SOURCE.breakCm?'above sediment break':'below sediment break',snapshot.projectionSha256,snapshot.capturedAt,POLLEN_SOURCE.rawUrl])].map(r=>r.map(cell).join(',')).join('\r\n');
}
export function pollenExportJSON(snapshot,selection){return JSON.stringify({format:'kfm-pollen-core-export-v1',status:'retained-provider-context-not-admitted',selection:pollenSelection(snapshot,selection),method:POLLEN_COUNT_METHOD,ageLimit:POLLEN_AGE_LIMIT,snapshot},null,2);}
