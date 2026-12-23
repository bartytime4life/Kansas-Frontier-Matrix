// Pure study figures shared by the live desk and retained source-context plates.
// Counts are counts of returned records, never inferred abundance or totals of
// incompatible units. Numeric strings retain missing and suppression codes.
import {SPECIES_KINGDOMS} from './source-studies.mjs';
export function sourceNumber(value){
 if(typeof value==='number')return Number.isFinite(value)?value:null;
 if(typeof value!=='string'||!/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(value.trim()))return null;
 const n=Number(value);return Number.isFinite(n)?n:null;
}
export function sourceYear(value){
 if(typeof value==='number'&&Number.isInteger(value)&&value>=1000&&value<=2200)return value;
 if(typeof value!=='string')return null;
 const text=value.trim();const iso=/^(\d{4})(?:-\d{2}(?:-\d{2})?(?:T.*)?|$)/.exec(text),dmy=/^\d{1,2}\s+\d{1,2}\s+(\d{4})(?:\s+\d{1,2}:\d{2}:\d{2})?$/.exec(text);const year=Number((iso||dmy)?.[1]);
 return Number.isInteger(year)&&year>=1000&&year<=2200?year:null;
}
const safeLabel=v=>v===null||v===undefined||v===''?'Not supplied':String(v).slice(0,100);
export function countGroups(rows,keyOf,{chronological=false,limit=12}={}){
 const counts=new Map();for(const row of rows){const key=keyOf(row),label=safeLabel(key);counts.set(label,(counts.get(label)||0)+1);}
 const entries=[...counts].map(([label,value])=>({label,value}));
 entries.sort(chronological?(a,b)=>a.label==='Not supplied'?1:b.label==='Not supplied'?-1:a.label.localeCompare(b.label,undefined,{numeric:true}):(a,b)=>b.value-a.value||a.label.localeCompare(b.label));
 if(entries.length<=limit)return entries;
 const shown=entries.slice(0,limit-1),rest=entries.slice(limit-1).reduce((n,r)=>n+r.value,0);return [...shown,{label:'Other returned rows',value:rest}];
}
const chart=(id,label,unit,values,method,kind='bars')=>({id,label,unit,values,method,kind});
function years(rows,key,decades=false){return countGroups(rows,r=>{const y=sourceYear(r[key]);return y===null?null:decades?`${Math.floor(y/10)*10}s`:String(y);},{chronological:true,limit:20});}
function intervals(rows,older,younger,labelOf){return rows.map((row,i)=>({older:sourceNumber(row[older]),younger:sourceNumber(row[younger]),label:safeLabel(labelOf(row,i))})).filter(r=>r.older!==null&&r.younger!==null&&r.older>=r.younger&&r.younger>=0).sort((a,b)=>b.older-a.older||b.younger-a.younger||a.label.localeCompare(b.label)).map(r=>({label:r.label,value:r.younger,high:r.older}));}
const ordinal=(label,i)=>`${label} ${String(i+1).padStart(2,'0')}`;
function grouped(rows,key,label,method='Counts within the displayed source rows, not counts of unique people, events or sites.'){return chart('groups',label,'source records',countGroups(rows,r=>r[key]),method);}
function timeline(rows,key,label,method,decades=true){return chart('time',label,'source records',years(rows,key,decades),method);}
export function buildStudyFigures(study,rows,selection=null){
 if(!Array.isArray(rows)||!rows.length)return [];
 let figures=[];
 if(['deep-time-column','inland-sea','fossil-period'].includes(study)){
  const bounds=intervals(rows,'max_ma','min_ma',(r,i)=>`${safeLabel(r.early_interval)} · ${String(i+1).padStart(2,'0')}`);
  const counts=rows.map((r,i)=>({label:ordinal('Collection',i),value:sourceNumber(r.n_occs)}));
  figures=[chart('age','Reported collection age intervals','Ma before present',bounds,'Each row spans the provider’s younger and older reported ages; no age midpoint, location, abundance or continuous history is inferred. Older ages are on the left. Missing or inconsistent bounds are omitted.','range'),grouped(rows,'early_interval','Older named intervals'),chart('occurrences','Recorded occurrences per returned collection','occurrence records',counts,'Counts are source fields on individual displayed collection records; not abundance and not summed across overlapping collections.')];
 }else if(study==='ice-age-prairie'){
  const units=new Map();for(const r of rows){const unit=safeLabel(r.agerange_units);if(unit==='Not supplied')continue;if(!units.has(unit))units.set(unit,[]);units.get(unit).push(r);}
  const chosen=[...units].sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0]))[0];
  figures=[grouped(rows,'datasettype','Returned paleoecological dataset types','Counts within this source selection. Different dataset types and recording effort do not establish a vegetation transition.')];
  if(chosen)figures.push(chart('age','Reported dataset age ranges',chosen[0],intervals(chosen[1],'ageold','ageyoung',(r,i)=>`${safeLabel(r.datasettype)} · ${i+1}`),'Only the most represented supplied age-unit context in this selection is shown. Older and younger source bounds are not converted, calibrated or pooled.','range'));
 }else if(study==='ice-age-radiocarbon'){
  const bounds=rows.flatMap((r,i)=>{const age=sourceNumber(r.age),error=sourceNumber(r.error);return age!==null&&error!==null&&error>=0?[{label:ordinal('Date',i),value:age-error,high:age+error}]:[];}).sort((a,b)=>b.high-a.high);
  figures=[chart('age','Reported radiocarbon dates ± stated error','source-reported years',bounds,'Arithmetic spans from the source age and stated error; not a calibrated date, confidence interval or population reconstruction.','range'),grouped(rows,'material','Recorded dated-material classes')];
 }else if(study==='iron-horse'){
  const miles=rows.map((r,i)=>({label:ordinal('Segment',i),value:sourceNumber(r.miles)})).filter(r=>r.value!==null&&r.value>=0).sort((a,b)=>b.value-a.value);
  figures=[chart('length','Reported segment lengths','source miles',miles,'Individual source segment lengths in the fixed-area sample, ordered by the reported value. No total railroad mileage, unique route count, or construction date is inferred.'),timeline(rows,'in_op_by','Operation-by benchmarks','Benchmark counts, not construction or abandonment dates.',false)];
 }else if(study==='shifting-lines'){
  figures=[timeline(rows,'start_date','Recorded starts by decade','Counts of administrative chronology rows by source start decade; neither parcel title nor a historical boundary area.'),timeline(rows,'end_date','Recorded ends by decade','Counts of source end dates. A missing end date is not inferred to mean the present.')];
 }else if(study==='treaty-lands'){
  figures=[timeline(rows,'cessdate1','Recorded cession dates by decade','Counts of dates in this historical compilation selection, not legal or political boundaries, extent or sovereign status.')];
 }else if(study==='kansans'){
  figures=[timeline(rows,'first_kansas_start','Recorded Kansas service starts by decade','Counts of returned public officeholder records by first Kansas service start, not unique offices or a complete list of people.'),chart('terms','Kansas terms stated per record','reported terms',rows.map((r,i)=>({label:ordinal('Office record',i),value:sourceNumber(r.kansas_terms)})),'Individual source-reported counts; not a career estimate beyond the record.')];
 }else if(study==='congress-terms'){
  figures=[grouped(rows,'type','Reported terms by chamber'),timeline(rows,'start','Recorded term starts by decade','Counts of returned term records, not unique officeholders.')];
 }else if(study==='black-gold'){
  figures=[chart('time','Reported production records by month','source records',countGroups(rows,r=>{const y=sourceYear(r.year),m=sourceNumber(r.month);return y!==null&&Number.isInteger(m)&&m>=1&&m<=12?`${y}-${String(m).padStart(2,'0')}`:null;},{chronological:true,limit:20}),'Counts of returned reporting rows by source month. These are not amounts of oil or gas, operating wells, or statewide totals.'),grouped(rows,'product','Recorded product codes')];
 }else if(study==='harvest'){
  figures=[grouped(rows,'commodity_desc','Returned crop and commodity records','Record counts across the displayed selection, not crop quantities. Geographic levels, statistics and units differ.'),timeline(rows,'year','Reference years by decade','Counts of published statistical record rows, not production or survey completeness.'),{...grouped(rows,'unit_desc','Native statistical units'),id:'units'}];
 }else if(study==='species'){
  const group=SPECIES_KINGDOMS[selection??'plants'];
  if(!group)return [];
  figures=[chart('years',`${group.scientificName} · indexed occurrence records by year`,'occurrence records',rows.toSorted((a,b)=>Number(a.year)-Number(b.year)).map(r=>({label:String(r.year),value:sourceNumber(r.count)})),'Provider year facets for one fixed kingdom or class and the literal Kansas state label, US, 2020–2025. Recording effort and index changes are not population or abundance trends. Classes are subsets of Animals; these totals must not be added to that parent.')];
 }else if(study==='research-literature'){
  figures=[timeline(rows,'year','Returned publication years','Counts of displayed bibliography matches, not all publications or scientific findings.',false)];
 }
 return figures.filter(f=>f.values.length&&f.values.some(p=>p.value!==null&&Number.isFinite(p.value)));
}

// NASS values are published as strings, including correctly grouped thousands
// and non-numeric disclosure/rounding codes. Do not turn a code such as (D)
// or (Z) into a numeric observation, or silently round oversized integers.
export function nassReportedValue(value){
 if(typeof value==='string'){
  const s=value.trim();if(!/^[-+]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(s))return null;
  value=Number(s.replaceAll(',',''));
 }
 return typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=Number.MAX_SAFE_INTEGER?value:null;
}
export function harvestValueFigures(rows){
 const groups=new Map();
 for(const [i,row] of rows.entries()){
  const fields=[row.commodity_desc,row.statisticcat_desc,row.unit_desc,row.agg_level_desc];
  if(fields.some(field=>typeof field!=='string'||!field.trim())||fields[2].length>100)continue;
  const label='Reported values · '+fields.join(' · ');if(label.length>180)continue;
  const key=JSON.stringify(fields);if(!groups.has(key))groups.set(key,{label,unit:fields[2],values:[]});
  const area=fields[3]==='STATE'?'State row':safeLabel(row.county_name),year=sourceYear(row.year);
  groups.get(key).values.push({label:`Row ${String(i+1).padStart(2,'0')} · ${area.slice(0,70)} · ${year??'Year not supplied'}`,value:nassReportedValue(row.value)});
 }
 return [...groups].filter(([,g])=>g.values.some(p=>p.value!==null)).map(([key,g])=>chart('harvest-values:'+key,g.label,g.unit,g.values,'Individual returned statistics with the same named commodity, statistic, native unit and geographic level. Records may still differ in programs, domains, reference periods or geography; no total, mean, yield comparison or time trend is calculated. A null mark means a value was not quantified (including source disclosure/rounding codes); the exact returned table retains the original code. Row numbers refer to the filtered table.'));
}
// Current-source tools can add view-specific figures without silently changing
// the dated, fingerprinted retained overview plates or their reproduction.
export function buildSourceViewFigures(study,rows,selection=null){
 const figures=buildStudyFigures(study,rows,selection);
 if(study!=='harvest'||!Array.isArray(rows))return figures;
 // The first figure is a real reported-value context, not a count of rows.
 // Order by displayed support to make the default deterministic; this does
 // not imply a representative sample or comparable statistical programs.
 const native=harvestValueFigures(rows).sort((a,b)=>b.values.length-a.values.length||a.label.localeCompare(b.label));
 return native.concat(figures);
}
