// PRISM county summaries in observations.sqlite. Each PRISM grid (one variable, resolution and
// period) is identified only by its source path, so the gateway reads the one range of the path index
// that holds the asked series, then only the chosen grids' county rows, through an index.
// Owner approval for public release: 2026-11-01; per-file acquisition dates are not yet verified.
import {only,text,oneOf,page,num,str,fail,day} from './query.mjs';

const VARIABLES=Object.freeze(['ppt','tmax','tmin','tmean','tdmean','vpdmin','vpdmax','soltotal','solslope','solclear','soltrans']);
const PRODUCTS=Object.freeze(['an','lt','normals','stable-201506']);
// A grid PRISM revised later is loaded again with a #sha256= suffix; the newest version is served.
const SERIES=/^time_series\/us\/(an|lt)\/(4km|800m)\/([a-z]+)\/(daily|monthly)\/\d{4}\/prism_\3_us_(?:25m|30s)_(\d{8}|\d{6}|\d{4})\.zip(?:#sha256=[0-9a-f]{12})?$/;
const NORMALS=/^normals\/us\/(4km|800m)\/([a-z]+)\/(daily|monthly)\/prism_\2_us_(?:25m|30s)_2020(\d{4}|\d{2}|)_avg_30y\.zip$/;
const STABLE=/^prior_versions\/ppt\/daily_D1_201506\/\d{4}\/PRISM_ppt_stable_4kmD1_(\d{8})_bil\.zip$/;

/** {product,resolution,variable,step,period} for one grid's source path, or null. */
export function prismGrid(path){
 let m=SERIES.exec(path);
 if(m){const d=m[5],step=d.length===8?'daily':d.length===6?'monthly':'annual';
  return {product:m[1],resolution:m[2],variable:m[3],step,period:step==='daily'?`${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6)}`:step==='monthly'?`${d.slice(0,4)}-${d.slice(4)}`:d};}
 if((m=NORMALS.exec(path))){const d=m[4],step=d.length===4?'daily':d.length===2?'monthly':'annual';
  return {product:'normals',resolution:m[1],variable:m[2],step,period:step==='daily'?`${d.slice(0,2)}-${d.slice(2)}`:step==='monthly'?d:'annual'};}
 if((m=STABLE.exec(path))){const d=m[1];return {product:'stable-201506',resolution:'4km',variable:'ppt',step:'daily',period:`${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6)}`};}
 return null;
}

function bound(v,step,end){
 if(v===undefined||v===null||v==='')return null;
 const m=/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(String(v).trim());if(!m)throw fail();
 if(+m[1]<1700||+m[1]>2100||m[2]&&(+m[2]<1||+m[2]>12)||m[3]&&(+m[3]<1||+m[3]>31))throw fail();
 if(m[3])day(m[0]);
 if(step==='annual')return m[1];
 const month=m[2]??(end?'12':'01');
 if(step==='monthly')return `${m[1]}-${month}`;
 return `${m[1]}-${month}-${m[3]??(end?String(new Date(Date.UTC(+m[1],+month,0)).getUTCDate()):'01')}`;
}

// Every grid path of one series starts with one prefix, so a series is one range of the path index.
const prefix=q=>q.product==='normals'?`normals/us/${q.resolution}/${q.variable}/`:q.product==='stable-201506'?'prior_versions/ppt/daily_D1_201506/':`time_series/us/${q.product}/${q.resolution}/${q.variable}/`;
/** {grids:[[period,grid_id]...], unit} of the asked series, in period order. */
function series(db,q){
 const from=prefix(q),list=[];let unit=null,first=Infinity;
 for(const r of db.prepare('SELECT grid_id,source_path,unit FROM kfm_prism_grids WHERE source_path>=? AND source_path<?').iterate(from,from.slice(0,-1)+'0')){
  const g=prismGrid(r.source_path);
  if(!g||g.product!==q.product||g.resolution!==q.resolution||g.variable!==q.variable||g.step!==q.step)continue;
  list.push([g.period,r.grid_id]);if(r.grid_id<first){first=r.grid_id;unit=r.unit;}
 }
 list.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:a[1]-b[1]);
 // Several versions of one period: keep the newest (highest grid id).
 return {grids:list.filter((entry,i)=>i===list.length-1||list[i+1][0]!==entry[0]),unit:str(unit)};
}
function counties(db){
 const first=db.prepare('SELECT MIN(grid_id) AS id FROM kfm_prism_grids').get().id;
 return db.prepare('SELECT DISTINCT county_geoid,county_name FROM kfm_prism_county_stats WHERE grid_id=? ORDER BY county_geoid').all(first).map(r=>({geoid:r.county_geoid,name:r.county_name}));
}

const COUNTY_SERIES='kfm_prism_county_series';
export const prismCounty={
 id:'prism-county',db:'observations',freshness:{feed:'prism'},title:'PRISM county climate summaries',
 source:Object.freeze({provider:'PRISM Group, Oregon State University',url:'https://prism.oregonstate.edu/',
  coverage:'Kansas counties (2025 TIGER), PRISM AN/LT time series 1895 onward (new 4 km and 800 m grids added daily), 1991-2020 normals and the 2015-06 stable precipitation version',
  notes:'Modeled values summarized over the PRISM cells whose centers fall in each county: not station observations or area-weighted statistics. Recent grids are provisional; when PRISM revises one, the newest version is served. Cite as: PRISM Group, Oregon State University, https://prism.oregonstate.edu. Per-file acquisition dates are not yet verified.'}),
 indexes:[{name:'kfm_prism_county_stats_grid',sql:'CREATE INDEX IF NOT EXISTS kfm_prism_county_stats_grid ON kfm_prism_county_stats(grid_id, county_geoid)'}],
 // Holds the unit too, so a series is read from this index alone. Without it the table's own path index answers.
 optionalIndexes:[{name:'kfm_prism_grids_path',sql:'CREATE INDEX IF NOT EXISTS kfm_prism_grids_path ON kfm_prism_grids(source_path, unit)'},
  // One county's values side by side: without it a long series is one separate read for each grid.
  {name:COUNTY_SERIES,sql:`CREATE INDEX IF NOT EXISTS ${COUNTY_SERIES} ON kfm_prism_county_stats(county_geoid, grid_id, county_name, mean, minimum, maximum, valid_pixels, quality_flag)`}],
 params:{variable:VARIABLES.join(', ')+' (required)',county:'county FIPS (e.g. 173 or 20173) or name; leave out for every county in one period',
  step:'daily, monthly (default) or annual',resolution:'4km (default) or 800m',product:'an (default), lt, normals or stable-201506',
  from:'YYYY, YYYY-MM or YYYY-MM-DD',to:'YYYY, YYYY-MM or YYYY-MM-DD',limit:'1-2000 (500)',offset:'0-100000'},
 parse(input){
  only(input,['variable','county','step','resolution','product','from','to','limit','offset']);
  const step=oneOf(input.step,['daily','monthly','annual'],{fallback:'monthly'}),product=oneOf(input.product,PRODUCTS,{fallback:'an'});
  const raw=text(input.county,/^(?:\d{1,3}|20\d{3})$|^[A-Z][A-Z .'-]{1,29}$/);
  const county=raw===null?null:/^20\d{3}$/.test(raw)?raw:/^\d{1,3}$/.test(raw)?'20'+raw.padStart(3,'0'):raw;
  const q={variable:oneOf(input.variable,VARIABLES,{required:true}),county,step,resolution:oneOf(input.resolution,['4km','800m'],{fallback:'4km'}),product,
   from:bound(input.from,step,false),to:bound(input.to,step,true),...page(input,{max:2000,fallback:500})};
  if(product==='normals'&&(q.from||q.to))throw fail();
  if(q.from&&q.to&&q.from>q.to)throw fail();
  // Every county at once only for a single time-series period; normals need a county.
  if(!q.county&&(product==='normals'||!q.from||q.from!==q.to))throw fail();
  return q;
 },
 run(db,q){
  const found=series(db,q),unit=found.unit;
  const grids=found.grids.filter(([p])=>(!q.from||p>=q.from)&&(!q.to||p<=q.to));
  const row=(period,r)=>({period,county:{geoid:r.county_geoid,name:r.county_name},mean:num(r.mean),min:num(r.minimum),max:num(r.maximum),validCells:num(r.valid_pixels),qualityFlag:str(r.quality_flag),unit});
  const cols='SELECT grid_id,county_geoid,county_name,mean,minimum,maximum,valid_pixels,quality_flag FROM kfm_prism_county_stats';
  if(q.county){
   const known=counties(db),county=/^\d+$/.test(q.county)?known.find(c=>c.geoid===q.county):known.find(c=>c.name.toUpperCase()===q.county);
   if(!county)return {total:0,rows:[]};
   const chosen=grids.slice(q.offset,q.offset+q.limit),period=new Map(chosen.map(([p,id])=>[id,p]));
   if(!chosen.length)return {total:grids.length,county,rows:[]};
   const side=db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name=?").get(COUNTY_SERIES)?' INDEXED BY '+COUNTY_SERIES:'';
   const rows=db.prepare(cols+side+` WHERE grid_id IN (${chosen.map(()=>'?').join(',')}) AND county_geoid=?`).all(...chosen.map(g=>g[1]),county.geoid)
    .map(r=>row(period.get(r.grid_id),r)).sort((a,b)=>a.period<b.period?-1:a.period>b.period?1:0);
   return {total:grids.length,county,unit,rows};
  }
  // One period, every county.
  const one=grids[0];if(!one)return {total:0,rows:[]};
  const all=db.prepare(cols+' WHERE grid_id=? ORDER BY county_geoid').all(one[1]).map(r=>row(one[0],r));
  return {total:all.length,unit,rows:all.slice(q.offset,q.offset+q.limit)};
 },
};
