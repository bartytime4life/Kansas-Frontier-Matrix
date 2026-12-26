// Summaries the pipeline PC works out from its newest data: road work, fires, drought, crime and more. The PC rebuilds one
// small SQLite file each hour (`tools/local_data/site_products.py` in the pipeline). This reader only returns
// what that file holds, and names each product's own source and dates.
import {only,int,text} from './query.mjs';

export const SITE_PRODUCTS_FORMAT='kfm-site-products-v1';
const notReady=()=>Object.assign(new Error('DATASET_NOT_READY'),{code:'DATASET_NOT_READY'});
const meta=db=>new Map(db.prepare('SELECT key,value FROM meta').all().map(row=>[row.key,row.value]));
const webAddress=value=>{try{return new URL(value).protocol==='https:'?value:null;}catch{return null;}};

/** When the PC last built the file, for the catalog's load dates. */
export function productsFreshness(db){
 const at=Date.parse(meta(db).get('built_at')??'');
 return Number.isFinite(at)?{file:null,sourceId:null,retrievedAt:new Date(at).toISOString(),modifiedAt:null}:{reason:'NO_DATES'};
}

const product=row=>({id:row.id,title:row.title,topic:row.topic,provider:row.provider,url:webAddress(row.url),cadence:row.cadence,note:row.note,
 columns:JSON.parse(row.columns_json),period:row.period,retrievedAt:row.retrieved_at,rowCount:row.row_count,stale:row.stale===1});
const findings=(db,id)=>db.prepare('SELECT label,value_json,unit,note FROM findings WHERE product_id=? ORDER BY position').all(id)
 .map(row=>({label:row.label,value:JSON.parse(row.value_json),unit:row.unit,note:row.note}));

export const kansasLatest={
 id:'kansas-latest',db:'products',title:'Latest Kansas numbers',indexes:[],freshness:{products:true},
 source:Object.freeze({provider:'Kansas and federal agencies, named with each product',url:'/latest',
  coverage:'Statewide and county summaries. Each product gives its own dates.',
  notes:'Kansas Frontier Matrix works out the findings from each agency\'s records. A product marked stale is its last good edition. Counts of records are not counts of events, wells or animals unless a product says so.'}),
 params:{product:'product ID from the list; omit it to list every product with its findings',county:'Kansas county name, for products with county rows',limit:'1-250 (250)',offset:'0-5000'},
 parse(input){
  only(input,['product','county','limit','offset']);
  const id=text(input.product,/^[a-z][a-z0-9-]{0,40}$/,{upper:false}),county=text(input.county,/^[A-Za-z]{2,20}$/,{upper:false});
  return {product:id,county,limit:int(input.limit,{min:1,max:250,fallback:250}),offset:int(input.offset,{min:0,max:5000,fallback:0})};
 },
 run(db,q){
  let builtAt;
  try{const about=meta(db);if(about.get('format')!==SITE_PRODUCTS_FORMAT)throw notReady();builtAt=about.get('built_at');}catch{throw notReady();}
  if(!q.product){
   const total=db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
   const rows=db.prepare('SELECT * FROM products ORDER BY position LIMIT ? OFFSET ?').all(q.limit,q.offset).map(row=>({...product(row),findings:findings(db,row.id)}));
   return {rows,total,builtAt};
  }
  const found=db.prepare('SELECT * FROM products WHERE id=?').get(q.product);
  if(!found)return {rows:[],total:0,builtAt,product:null,findings:[],history:[]};
  const where='product_id=?'+(q.county?' AND county=? COLLATE NOCASE':''),params=q.county?[q.product,q.county]:[q.product];
  return {
   total:db.prepare(`SELECT COUNT(*) AS n FROM product_rows WHERE ${where}`).get(...params).n,
   rows:db.prepare(`SELECT row_json FROM product_rows WHERE ${where} ORDER BY position LIMIT ? OFFSET ?`).all(...params,q.limit,q.offset).map(row=>JSON.parse(row.row_json)),
   builtAt,product:product(found),findings:findings(db,q.product),
   history:db.prepare('SELECT label,period,value FROM history WHERE product_id=? ORDER BY label,period DESC LIMIT 400').all(q.product).map(row=>({...row})),
  };
 },
};
