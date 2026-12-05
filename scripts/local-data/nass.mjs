// A bounded, read-only view of the existing Kansas Quick Stats intake. This does
// not download NASS data or create an index. The named index must be reviewed and
// installed separately on the pipeline PC before this dataset can answer.
import {only,int,text,fail} from './query.mjs';

// Kansas's current county ANSI identifiers are the odd codes 001 through 209.
// Checked against the existing public Labs county reference in the tests.
export const KANSAS_COUNTY_FIPS=Object.freeze(Array.from({length:105},(_,i)=>'20'+String(2*i+1).padStart(3,'0')));
const COUNTIES=new Set(KANSAS_COUNTY_FIPS);
const TABLE='kfm_nass_quickstats',SOURCE_ID='usda-nass-quickstats';
export const NASS_WHEAT_MAX_RECORDS=1000;
export const NASS_WHEAT_FILTERS=Object.freeze({
 source_desc:'SURVEY',sector_desc:'CROPS',group_desc:'FIELD CROPS',commodity_desc:'WHEAT',class_desc:'WINTER',
 prodn_practice_desc:'ALL PRODUCTION PRACTICES',util_practice_desc:'ALL UTILIZATION PRACTICES',
 domain_desc:'TOTAL',domaincat_desc:'NOT SPECIFIED',agg_level_desc:'COUNTY',
 state_fips_code:'20',state_alpha:'KS',freq_desc:'ANNUAL',reference_period_desc:'YEAR',
});
const METRICS=Object.freeze([
 Object.freeze({key:'yieldBuPerAcre',statistic:'YIELD',unit:'BU / ACRE'}),
 Object.freeze({key:'plantedAcres',statistic:'AREA PLANTED',unit:'ACRES'}),
 Object.freeze({key:'harvestedAcres',statistic:'AREA HARVESTED',unit:'ACRES'}),
]);
const FIXED_WHERE=Object.entries(NASS_WHEAT_FILTERS).map(([key,value])=>`${key}='${value}'`).join(' AND ')
 +" AND ((statisticcat_desc='YIELD' AND unit_desc='BU / ACRE') OR (statisticcat_desc IN ('AREA PLANTED','AREA HARVESTED') AND unit_desc='ACRES'))";
const INDEX_COLUMNS=['year','county_ansi','statisticcat_desc','unit_desc','file_id','row_number'];
export const NASS_WHEAT_INDEX=Object.freeze({
 name:'kfm_nass_wheat_county_year_v1',namedOnly:true,
 sql:`CREATE INDEX IF NOT EXISTS kfm_nass_wheat_county_year_v1 ON ${TABLE}(${INDEX_COLUMNS.join(',')}) WHERE ${FIXED_WHERE}`,
});
const failReady=()=>Object.assign(new Error('DATASET_NOT_READY'),{code:'DATASET_NOT_READY'});
const string=v=>v===null||v===undefined?null:String(v);
const compactSql=s=>s.trim().replace(/\s+/g,' ').replace(/;$/,'');
const calendarDate=(year,month,date)=>year>=1700&&year<=2100&&month>=1&&month<=12&&date>=1&&date<=new Date(Date.UTC(year,month,0)).getUTCDate();
function time(value){
 if(typeof value!=='string'||value.length>100)return null;
 const iso=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-](\d{2}):(\d{2}))$/.exec(value);
 if(iso)return calendarDate(+iso[1],+iso[2],+iso[3])&&+iso[4]<24&&+iso[5]<60&&+iso[6]<60&&+(iso[7]??0)<24&&+(iso[8]??0)<60?value:null;
 // Provider Last-Modified is often an HTTP date. A round trip also checks the
 // calendar date and weekday rather than accepting Date.parse normalization.
 if(!/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(value))return null;
 const parsed=new Date(value);
 return Number.isFinite(parsed.getTime())&&parsed.toUTCString()===value?parsed.toISOString():null;
}
function sourceUrl(value){
 if(typeof value!=='string'||value.length>4096)return null;
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?value:null;}catch{return null;}
}

/** Provider codes are evidence, not numbers. In particular (Z) must not become 0. */
export function nassValue(raw){
 const reportedText=string(raw),token=reportedText?.trim()??'';
 const statuses={'(D)':'suppressed','(S)':'insufficient_reports','(NA)':'not_available','(X)':'not_applicable','(Z)':'below_half_unit'};
 if(!token)return {reportedText,value:null,status:'unreported'};
 if(statuses[token])return {reportedText,value:null,status:statuses[token]};
 // Fully validate comma grouping; parseFloat and generic Number coercion would
 // silently accept malformed values or turn missing text into zero.
 if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(token))return {reportedText,value:null,status:'invalid'};
 const value=Number(token.replaceAll(',',''));
 return Number.isFinite(value)&&value<=Number.MAX_SAFE_INTEGER
  ?{reportedText,value,status:'reported'}:{reportedText,value:null,status:'invalid'};
}

function ready(db){
 const columns=table=>new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(row=>row.name));
 const present=columns(TABLE),sources=columns('kfm_sql_sources');
 const required=['file_id','row_number',...Object.keys(NASS_WHEAT_FILTERS),'year','county_ansi','county_name','statisticcat_desc','unit_desc','value','cv_pct','load_time','short_desc'];
 if(required.some(name=>!present.has(name))||['file_id','source_id','source_url','sha256','state','receipt_json'].some(name=>!sources.has(name)))throw failReady();
 const sourceKey=db.prepare('PRAGMA table_info(kfm_sql_sources)').all().filter(row=>row.pk);
 if(sourceKey.length!==1||sourceKey[0].name!=='file_id')throw failReady();
 // A matching index name alone does not prove an index has the bounded shape.
 // Refuse a differently defined or partial index instead of scanning a broad
 // commodity/year slice or returning false gaps from an incompatible predicate.
 const index=db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name=? AND tbl_name=?").get(NASS_WHEAT_INDEX.name,TABLE);
 const columnsInIndex=db.prepare(`PRAGMA index_info(${NASS_WHEAT_INDEX.name})`).all().map(row=>row.name);
 const where=index?.sql?.match(/\bWHERE\s+([\s\S]+)$/i)?.[1];
 if(!where||compactSql(where)!==compactSql(FIXED_WHERE)||columnsInIndex.join(',')!==INDEX_COLUMNS.join(','))throw failReady();
}

function provenance(row){
 // Every displayed value must retain an exact completed capture identity.
 const url=sourceUrl(row.source_url);
 if(row.source_id!==SOURCE_ID||row.source_state!=='complete'||!url||!/^[a-fA-F0-9]{64}$/.test(row.sha256??''))throw failReady();
 let receipt={};try{const parsed=JSON.parse(row.receipt_json);if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))receipt=parsed;}catch{}
 const rawDate=typeof receipt.file_date==='string'&&/^\d{8}$/.test(receipt.file_date)?receipt.file_date:null;
 const dated=rawDate&&calendarDate(+rawDate.slice(0,4),+rawDate.slice(4,6),+rawDate.slice(6))?rawDate:null;
 return {sourceId:row.source_id,sourceUrl:url,sha256:row.sha256,
  retrievedAt:time(receipt.retrieved_at),modifiedAt:time(receipt.last_modified),
  fileDate:dated?`${dated.slice(0,4)}-${dated.slice(4,6)}-${dated.slice(6)}`:null};
}

function metric(records,unit){
 if(!records.length)return {unit,value:null,status:'missing',reportedText:null,records};
 if(records.length!==1)return {unit,value:null,status:'duplicate',reportedText:null,records};
 const {value,status,reportedText}=records[0];
 return {unit,value,status,reportedText,records};
}

/** SQL is fixed except for placeholders; the indexed scope is one harvest year. */
export function nassWheatSql(query){
 const counties=query.county?[query.county]:KANSAS_COUNTY_FIPS;
 return {sql:`SELECT n.file_id,n.row_number,n.county_ansi,n.county_name,n.year,n.statisticcat_desc,n.unit_desc,
 n.value,n.cv_pct,n.load_time,n.short_desc,s.source_id,s.source_url,s.sha256,s.state AS source_state,s.receipt_json
 FROM ${TABLE} n INDEXED BY ${NASS_WHEAT_INDEX.name}
 LEFT JOIN kfm_sql_sources s ON s.file_id=n.file_id
 WHERE ${FIXED_WHERE} AND n.year=? AND n.county_ansi IN (${counties.map(()=>'?').join(',')})
 ORDER BY n.county_ansi,n.statisticcat_desc,n.unit_desc,n.file_id,n.row_number LIMIT ?`,
 params:[query.year,...counties.map(fips=>fips.slice(2)),NASS_WHEAT_MAX_RECORDS+1]};
}

export const nassWheat={
 id:'nass-wheat',db:'observations',title:'Kansas county winter wheat estimates',
 freshness:{sources:[SOURCE_ID]},indexes:[NASS_WHEAT_INDEX],
 source:Object.freeze({provider:'USDA National Agricultural Statistics Service, Quick Stats',url:'https://www.nass.usda.gov/datasets',
  coverage:'One requested harvest year across Kansas counties, or one county. SURVEY annual WINTER wheat, all production and utilization practices, total domain. Yield in BU / ACRE; planted and harvested area in ACRES.',
  notes:'Reads existing local captures only. No matching published record is not zero or proof that no wheat was grown. County estimates may be withheld, unavailable, or unpublished. (D), (S), (NA), (X), and (Z) remain explicit; (Z) is less than half the displayed rounding unit, not zero. Multiple matching records are retained without selecting a winner. Provider load time, capture time, and harvest year have different meanings. USDA NASS estimates are public domain; acknowledge USDA NASS.'}),
 params:{year:'harvest year, 1900–2100 (required)',county:'exact five-digit Kansas county FIPS; omit to inspect all 105 counties for that year'},
 parse(input){
  only(input,['year','county']);
  const year=int(input.year,{min:1900,max:2100,required:true}),county=text(input.county,/^20\d{3}$/);
  if(county!==null&&!COUNTIES.has(county))throw fail();
  return {year,county};
 },
 run(db,query){
  ready(db);
  const statement=nassWheatSql(query);
  let selected;
  try{selected=db.prepare(statement.sql).all(...statement.params);}catch{throw failReady();}
  // This protects both duplicate preservation and the response budget. A capped
  // slice must never look like a complete county series.
  if(selected.length>NASS_WHEAT_MAX_RECORDS)throw failReady();
  const counties=query.county?[query.county]:KANSAS_COUNTY_FIPS;
  const grouped=new Map(counties.map(fips=>[fips,{names:new Set(),records:new Map(METRICS.map(({key})=>[key,[]]))}]));
  for(const record of selected){
   const fips='20'+record.county_ansi,county=grouped.get(fips);
   const definition=METRICS.find(entry=>entry.statistic===record.statisticcat_desc&&entry.unit===record.unit_desc);
   if(!county||!definition||record.year!==query.year)throw failReady();
   const name=string(record.county_name);if(name)county.names.add(name);
   county.records.get(definition.key).push({fileId:record.file_id,rowNumber:record.row_number,countyName:name,...nassValue(record.value),
    cvPct:string(record.cv_pct),loadTime:string(record.load_time),shortDescription:string(record.short_desc),provenance:provenance(record)});
  }
  const rows=counties.map(countyFips=>{
   const county=grouped.get(countyFips),values=Object.fromEntries(METRICS.map(({key,unit})=>[key,metric(county.records.get(key),unit)]));
   const all=Object.values(values),records=all.flatMap(value=>value.records),captures=new Set(records.map(record=>record.fileId));
   const captureStatus=captures.size===0?'unavailable':captures.size===1?'single_capture':'mixed_captures';
   const status=all.some(value=>value.status==='duplicate')?'duplicate':all.some(value=>value.status==='suppressed')?'suppressed':
    !records.length?'missing':all.every(value=>value.status==='reported')&&captureStatus==='single_capture'?'compatible':'incomplete';
   return {countyFips,countyName:county.names.size===1?[...county.names][0]:null,year:query.year,status,captureStatus,...values};
  });
  const states=['compatible','incomplete','suppressed','duplicate','missing'];
  const metricCoverage=Object.fromEntries(METRICS.map(({key})=>[key,Object.fromEntries(
   ['reported','missing','unreported','suppressed','insufficient_reports','not_available','not_applicable','below_half_unit','invalid','duplicate']
    .map(status=>[status,rows.filter(row=>row[key].status===status).length]))]));
  return {total:rows.length,rows,selectedYear:query.year,filters:NASS_WHEAT_FILTERS,
   coverage:{expectedCounties:counties.length,countiesWithRecords:rows.filter(row=>row.status!=='missing').length,
    matchedRecords:selected.length,countyStatuses:Object.fromEntries(states.map(status=>[status,rows.filter(row=>row.status===status).length])),metrics:metricCoverage},
   limitation:'Coverage describes exact comparable records in the local capture for the requested harvest year, not farm presence, current growing conditions, or statewide intake completeness.'};
 },
};
