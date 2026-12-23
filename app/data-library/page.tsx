'use client';
import Link from 'next/link';
import {useCallback,useEffect,useEffectEvent,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {RECOVERED_COLLECTIONS,recoveredCollection,recoveredMapUrl,recoveredTopics} from '../recovered-collections';
import {fetchArchive,rowLabel,textValue,type ArchiveAnswer} from '../archive-layer-data';
import ArchiveSearch from './search';
import {fetchCatalogFreshness,freshnessLine,loadedThrough,type CatalogFreshness} from './freshness';
import styles from './library.module.css';
import CollectionMetadataPanel from '../collection-metadata-panel';
import {labUrl} from '../collection-metadata';
import {collectionLocation,readCollectionSelection,matchingCollections,comparisonKey,pinComparison,comparisonFields,comparisonCell,comparisonExport,COMPARISON_LIMIT,type ComparedRecord,type CollectionSelection} from './collection-browser';
import browserStyles from './collection-browser.module.css';
import {bindCollectionScrollBoundary} from './scroll-boundary';
import SiteFooter from '../site-footer';
function isLongField(value:unknown):value is {longField:unknown;preview:unknown}{return !!value&&typeof value==='object'&&'longField' in value&&'preview' in value;}

// Local comparison of returned text only. JSON escaping keeps lone surrogates distinct.
const REMEMBERED_PARTS=64;
async function fieldFingerprint(text:string){
 try{
  const bytes=new TextEncoder().encode(JSON.stringify(text));
  const hash=await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
 }catch{return null;}
}

function RecordField({value,id,database,record,field,revision}:{value:unknown;id:string;database:string;record:string;field:string;revision?:ArchiveAnswer}){
 // A new record-page response starts a new visit even when its row ID and
 // preview are unchanged. The opaque visit also refuses held A → B → A actions.
 const scope=useMemo(()=>({id,database,record,field,value,revision}),[id,database,record,field,value,revision]);
 const fingerprints=useRef<Map<number,string>|null>(null);
 type View={scope:object;part:ArchiveAnswer|null;unchecked?:boolean;message:string;busy:boolean;retry:number|null};
 type Flight={scope:object;controller:AbortController;start:number;timer:ReturnType<typeof setTimeout>|null};
 const [state,setState]=useState<View|null>(null),owner=useRef<object|null>(scope),request=useRef<Flight|null>(null);
 const reader=useRef<HTMLDivElement>(null),partText=useRef<HTMLPreElement>(null);
 const focusAfter=useRef<{scope:object;trigger:Element}|null>(null);
 const retire=useCallback(()=>{const flight=request.current;request.current=null;if(flight){if(flight.timer!==null)clearTimeout(flight.timer);flight.controller.abort();}},[]);
 useLayoutEffect(()=>{owner.current=scope;return()=>{if(owner.current===scope){owner.current=null;fingerprints.current=null;retire();}};},[scope,retire]);
 const view=state?.scope===scope?state:null,part=view?.part??null,busy=view?.busy??false,message=view?.message??'',retry=view?.retry??null;
 useLayoutEffect(()=>{
  // React reuses the text scroller. Only a newly accepted part starts at the top.
  if(part&&partText.current){partText.current.scrollTop=0;partText.current.scrollLeft=0;}
  const pending=focusAfter.current;if(!part||pending?.scope!==scope)return;
  focusAfter.current=null;
  // Only recover focus lost when the activated paging control disappeared.
  // A different reading region keeps focus when its response arrives.
  if(typeof document!=='undefined'&&!pending.trigger.isConnected&&document.activeElement===document.body)partText.current?.focus({preventScroll:true});
 },[part,scope]);
 function update(patch:Partial<Omit<View,'scope'>>){setState(previous=>owner.current!==scope?previous:{...(previous?.scope===scope?previous:{scope,part:null,message:'',busy:false,retry:null}),...patch});}
 async function read(start=0,restart=false){
  if(owner.current!==scope)return;
  retire();const controller=new AbortController(),flight:Flight={scope,controller,start,timer:null};request.current=flight;
  const active=typeof document==='undefined'?null:document.activeElement;
  focusAfter.current=active&&reader.current?.contains(active)?{scope,trigger:active}:null;
  update({busy:true,message:'Loading field…',retry:null});
  flight.timer=setTimeout(()=>{
   if(request.current!==flight)return;
   retire();update({busy:false,message:'Field request timed out. Retry.',retry:start});
  },25000);
  try{
   const result=await fetchArchive(`recovered-${database}`,{collection:id,record,field,start:String(start)},controller.signal);
   if(request.current!==flight||controller.signal.aborted||owner.current!==scope)return;
   const values=result.rows[0]?.values as Record<string,unknown>|undefined;
   if(!result.fieldChunk||result.rows.length!==1||typeof values?.[field]!=='string'||result.fieldChunk.start>=result.fieldChunk.characters)throw new Error('Field unavailable.');
   // Previous and Retry can also request offset zero. Only an explicit restart
   // may replace a known length. Equal lengths cannot establish equal content.
   const previous=part?.fieldChunk;
   if(!restart&&previous&&result.fieldChunk.characters!==previous.characters){
    update({message:`Field length changed from ${previous.characters} to ${result.fieldChunk.characters} characters. The new part was not shown. Choose Open full field to start again.`,retry:start});
    return;
   }
   const digest=await fieldFingerprint(values[field] as string);
   // Cancellation, timeout and visit changes also retire pending digest work.
   if(request.current!==flight||controller.signal.aborted||owner.current!==scope)return;
   const prior=restart?undefined:fingerprints.current?.get(start);
   if(prior!==undefined&&prior!==digest){
    const reason=digest===null?'Could not compare this part with the earlier read.':'The text changed since you last read this part.';
    update({message:`${reason} The new part was not shown. Choose Open full field to start again.`,retry:start});
    return;
   }
   if(restart)fingerprints.current=null;
   if(digest!==null){
    const seen=fingerprints.current??new Map<number,string>();
    fingerprints.current=seen;
    seen.delete(start);seen.set(start,digest);
    if(seen.size>REMEMBERED_PARTS)seen.delete(seen.keys().next().value!);
   }
   update({part:result,unchecked:digest===null,message:'',retry:null});
  }
  catch{if(request.current===flight&&owner.current===scope)update({message:'Field unavailable. Retry.',retry:start});}
  finally{if(flight.timer!==null)clearTimeout(flight.timer);if(request.current===flight){request.current=null;update({busy:false});}}
 }
 function cancel(){if(owner.current!==scope||request.current?.scope!==scope)return;const start=request.current.start;retire();update({busy:false,message:'Field read cancelled. Retry when ready.',retry:start});}
 const long=isLongField(value);
 if(!long)return <>{textValue(value)}</>;
 const chunk=part?.fieldChunk,content=(part?.rows[0]?.values as Record<string,unknown>|undefined)?.[field];
 return <div className={browserStyles.fieldReader} ref={reader} aria-label={`Long field ${field} for record ${record}`}>
  <p>{String(value.preview)}…</p>
  <p className={styles.meta}>Read one part at a time. This is not an immutable snapshot. When available, this browser compares revisited text against the last {REMEMBERED_PARTS} distinct parts in this visit. Open full field starts a new comparison. Page downloads and pinned comparisons keep the original preview, not this separately read text.</p>
  <div className={browserStyles.fieldActions}><button type="button" disabled={busy} onClick={()=>void read(0,true)}>Open full field</button>{(busy||retry!==null)&&<button type="button" onClick={busy?cancel:()=>{if(retry!==null)void read(retry);}}>{busy?'Cancel field read':'Retry part'}</button>}</div>
  {message&&<p role="status" aria-live="polite" aria-atomic="true">{message}</p>}
  {part&&chunk&&<>
   {(busy||retry!==null)&&<p className={styles.note}>The previous successful part remains below. {retry!==null?`Retry reads the failed part beginning at character ${retry+1}. `:''}Open full field starts again at the first part. If the record changed or is unavailable, read the record page again.</p>}
   {view?.unchecked&&<p className={styles.note}>Text comparison unavailable for this part. Its length alone cannot confirm unchanged text.</p>}
   <p>Characters {chunk.start+1}–{Math.min(chunk.characters,chunk.start+32768)} of {chunk.characters}</p>
   <pre className={browserStyles.fieldText} ref={partText} tabIndex={0} aria-label={`${field}: characters ${chunk.start+1} to ${Math.min(chunk.characters,chunk.start+32768)}`} aria-busy={busy}>{textValue(content)}</pre>
   <div className={browserStyles.fieldActions}>{chunk.start>0&&<button type="button" disabled={busy} onClick={()=>void read(Math.max(0,chunk.start-32768))}>Previous part</button>}{chunk.nextStart!==null&&<button type="button" disabled={busy} onClick={()=>void read(chunk.nextStart!)}>Next part</button>}</div>
   <p className={styles.meta}>{typeof part.source.provider==='string'?part.source.provider:'Provider not supplied'} · Retrieved {typeof part.generatedAt==='string'?part.generatedAt:'time not supplied'} · not observation time{typeof part.cache?.state==='string'?` · Cache: ${part.cache.state}${typeof part.cache.at==='string'?` · ${part.cache.at}`:''}`:''}. {typeof part.source.notes==='string'?part.source.notes:''}</p>
  </>}
 </div>;
}

export default function DataLibrary(){
 const [selection,setSelection]=useState<CollectionSelection>({id:'',find:'',mappedOnly:false}),[selected,setSelected]=useState<string[]>([]),[selectionVisit,setSelectionVisit]=useState(0);
 const {id,find:search,mappedOnly}=selection;
 const selectionRef=useRef(selection),restored=useRef(false),selectionOwner=useRef(0),pendingChoiceFocus=useRef(false);
 const [compared,setCompared]=useState<ComparedRecord[]>([]),[comparisonStatus,setComparisonStatus]=useState('');
 const comparisonHeading=useRef<HTMLHeadingElement>(null);
 const [answer,setAnswer]=useState<ArchiveAnswer|null>(null),[status,setStatus]=useState('Choose a collection to read its records.');
 const [busy,setBusy]=useState(false),[page,setPage]=useState(1);
 const [retryAfter,setRetryAfter]=useState<string|null>(null),[retainedPage,setRetainedPage]=useState(false);
 // When the PC last loaded each collection, from the public catalog; absent until the PC has answered.
 const [fresh,setFresh]=useState<CatalogFreshness|null>(null),[checkingCatalog,setCheckingCatalog]=useState(true);
 const request=useRef<AbortController|null>(null),generation=useRef(0);
 const cancelPendingRead=useCallback(()=>{generation.current++;const controller=request.current;request.current=null;controller?.abort();},[]);
 const requestCursor=useRef('');
 const finder=useRef<HTMLInputElement>(null),collectionHeading=useRef<HTMLHeadingElement>(null);
 const mapReview=useRef<HTMLDetailsElement>(null);
 function reviewMap(){
  const review=mapReview.current;if(!review)return;
  review.open=true;review.querySelector('summary')?.focus({preventScroll:true});
  (review.closest('aside')??review).scrollIntoView({block:'start'});
 }
 function removeMapChoice(key?:string){
  if(!key||selected.length===1){setSelected([]);finder.current?.focus();return;}
  const index=selected.indexOf(key);
  const buttons=mapReview.current?.querySelectorAll('button');
  (buttons?.[index+1]??buttons?.[index-1])?.focus();
  setSelected(current=>current.filter(item=>item!==key));
 }
 const libraryScroll=useRef<HTMLElement>(null),collectionScroll=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(libraryScroll.current&&collectionScroll.current)return bindCollectionScrollBoundary(collectionScroll.current,libraryScroll.current);},[]);
 const collection=recoveredCollection(id);
 const catalog=useMemo(()=>RECOVERED_COLLECTIONS.map(c=>({...c,topics:recoveredTopics(c.id)})),[]);
 const matching=useMemo(()=>matchingCollections(catalog,search,mappedOnly),[catalog,search,mappedOnly]),hasFilters=Boolean(search.trim()||mappedOnly);
 const applySelection=useCallback((next:CollectionSelection,{focus=false,reset=false}:{focus?:boolean;reset?:boolean}={})=>{
  const changed=next.id!==selectionRef.current.id;
  selectionRef.current=next;restored.current=true;pendingChoiceFocus.current=focus;setSelection(next);
  if(changed||reset){
   cancelPendingRead();selectionOwner.current++;setSelectionVisit(selectionOwner.current);
   setAnswer(null);setPage(1);setBusy(false);setRetryAfter(null);setRetainedPage(false);requestCursor.current='';
   setStatus(next.id?'Ready to read this collection.':'Choose a collection to read its records.');
  }
 },[cancelPendingRead]);
 function incomingSelection(){return restored.current?selectionRef.current:readCollectionSelection(location.search,RECOVERED_COLLECTIONS);}
 function syncLocation(next:CollectionSelection){
  try{history.replaceState(history.state,'',collectionLocation(location.search,location.hash,next.id,next.find,next.mappedOnly));}
  catch{/* Browsing remains usable when the browser cannot update history. */}
 }
 function filter(patch:Partial<CollectionSelection>){
  const next={...incomingSelection(),...patch};
  if(patch.find!==undefined)next.find=patch.find.replace(/[\u0000-\u001f\u007f]/g,'').slice(0,80);
  applySelection(next);syncLocation(next);
 }
 const adoptEarlyFind=useEffectEvent((find:string)=>filter({find}));
 function clearFilters(){filter({find:'',mappedOnly:false});finder.current?.focus();}
 // A deliberate collection choice owns focus after its content has committed.
 // Filtering and background freshness updates leave the reader's focus alone.
 useLayoutEffect(()=>{if(selectionVisit>0&&pendingChoiceFocus.current){pendingChoiceFocus.current=false;collectionHeading.current?.focus();collectionHeading.current?.scrollIntoView({block:'start',behavior:'auto'});}},[selectionVisit]);
 useEffect(()=>{
  let live=true;
  const restore=()=>{if(live)applySelection(readCollectionSelection(location.search,RECOVERED_COLLECTIONS));};
  // The server-rendered input can accept a native edit before React connects.
  const earlyFind=finder.current?.value;
  const token=setTimeout(()=>{
   if(!live||restored.current)return;
   if(earlyFind)adoptEarlyFind(earlyFind);
   else restore();
  },0);
  window.addEventListener('popstate',restore);
  return()=>{live=false;clearTimeout(token);window.removeEventListener('popstate',restore);cancelPendingRead();};
 },[applySelection,cancelPendingRead]);
 useEffect(()=>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  let active=true;
  fetchCatalogFreshness(controller.signal)
   .then(value=>{if(active)setFresh(value);})
   .catch(()=>{})
   .finally(()=>{clearTimeout(timer);if(active)setCheckingCatalog(false);});
  return()=>{active=false;clearTimeout(timer);controller.abort();};
 },[]);
 const collectionFreshness=(collectionId:string)=>fresh?.collections.get(collectionId)??null;
 function choose(next:string){
  if(!recoveredCollection(next))return;
  const chosen={...incomingSelection(),id:next};applySelection(chosen,{focus:true,reset:true});syncLocation(chosen);
 }
 async function read(after?:string){
  if(!collection||id!==selectionRef.current.id||selectionVisit!==selectionOwner.current)return;
  request.current?.abort();const controller=new AbortController();request.current=controller;const version=++generation.current;
  requestCursor.current=after??'';
  setBusy(true);setRetryAfter(null);setRetainedPage(Boolean(answer));setStatus('Reading archive records…');
  const timer=setTimeout(()=>{
   if(version!==generation.current)return;
   cancelPendingRead();setBusy(false);setRetryAfter(after??'');
   setStatus('The archive did not respond in time. Retry when the PC is available.');
  },25000);
  try{
   const result=await fetchArchive(`recovered-${collection.database}`,{collection:id,limit:'20',...(after?{after}:{})},controller.signal);
   if(version!==generation.current||controller.signal.aborted)return;
   setAnswer(result);setRetainedPage(false);setPage(n=>after?n+1:1);setStatus(result.count?`${result.count} ${result.count===1?'record':'records'} on this page. ${result.hasMore?'More pages are available.':'End of this collection.'}`:after?'No further records returned.':'No retained records returned for this collection.');
  }catch(error){if(version===generation.current){setRetryAfter(after??'');setStatus(error instanceof Error?error.message:'Archive unavailable.');}}
  finally{clearTimeout(timer);if(version===generation.current){request.current=null;setBusy(false);}}
 }
 function cancelRead(){
  if(!request.current)return;
  cancelPendingRead();setBusy(false);setRetryAfter(requestCursor.current);setStatus('Read cancelled. Retry when you are ready.');
 }
 function pin(row:ArchiveAnswer['rows'][number]){
  if(!collection||!answer)return;
  const key=comparisonKey(id,row.id);
  if(compared.some(record=>record.key===key)){setCompared(current=>current.filter(record=>record.key!==key));setComparisonStatus('Record removed from comparison.');return;}
  try{setCompared(pinComparison(compared,collection,row,answer));setComparisonStatus('Record pinned. Browse another collection or page to add a comparison.');}
  catch(error){setComparisonStatus(error instanceof Error?error.message:'Could not pin this record.');}
 }
 function removeCompared(key?:string){setCompared(current=>key?current.filter(record=>record.key!==key):[]);setComparisonStatus(key?'Record removed from comparison.':'Comparison cleared.');comparisonHeading.current?.focus();}
 function downloadComparison(){
  const url=URL.createObjectURL(new Blob([JSON.stringify(comparisonExport(compared),null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='kfm-archive-comparison.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function download(){if(!answer)return;const url=URL.createObjectURL(new Blob([JSON.stringify(answer,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=`${id}-page-${page}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <main ref={libraryScroll} className={styles.library} tabIndex={0} aria-labelledby="data-library-heading">
  <header><nav className={styles.navigation} aria-label="Data library navigation"><Link href="/?panel=layers">← Back to the map</Link><Link href="/science">Science &amp; Labs</Link><Link href="/data-lab">Record lab &amp; research stories →</Link></nav><span>KANSAS FRONTIER MATRIX</span><h1 id="data-library-heading">Explore the whole archive</h1><p>Places, measurements, history and the records behind them. Browse original fields, keep source dates in view, and combine collections on the map.</p></header>
  <div className={styles.summary}>
   <strong>{RECOVERED_COLLECTIONS.length} record collections</strong>
   <span>{RECOVERED_COLLECTIONS.filter(c=>c.geometry).length} can be mapped</span>
   <span role="status">{checkingCatalog?'Checking archive connection…':!fresh?'Archive connection status unavailable':fresh.online?'Archive relay connected':'Archive relay offline'}</span>
   {fresh?.at&&<span>{fresh.state==='stale'||!fresh.online?'Last known load dates':'Load dates checked'} <time dateTime={fresh.at}>{fresh.at.slice(0,16).replace('T',' ')} UTC</time></span>}
   <a className={styles.searchJump} href="#archive-search-title">Search newspaper and archive text ↓</a>
  </div>
  {selected.length>0&&<aside className={`${styles.tray} ${browserStyles.selectionTray}`} aria-label="Selected archive map collections">
   <div>
    <strong role="status" aria-atomic="true">{selected.length} {selected.length===1?'collection':'collections'} selected for the map</strong>
    <small>Explorer requests up to 50 records per layer in a 1° × 1° area around the map center. Coverage varies. Load more in Layers.</small>
   </div>
   <Link href={recoveredMapUrl(selected)}>Open together on map →</Link>
   <button type="button" aria-label="Clear map selection" onClick={()=>removeMapChoice()}>Clear</button>
   <details className={browserStyles.mapReview} ref={mapReview}>
    <summary>Review selected layers</summary>
    <ul>{selected.map(key=>{
     const title=recoveredCollection(key)?.title??key;
     return <li key={key}><span>{title}</span><button type="button" aria-label={`Remove ${title} from map selection`} onClick={()=>removeMapChoice(key)}>Remove</button></li>;
    })}</ul>
   </details>
  </aside>}
  <div className={styles.layout}>
   <section className={styles.catalog} aria-label="Find a collection">
    <div className={browserStyles.filters}>
     <div className={browserStyles.filterTools}><label>Find a collection<input ref={finder} type="search" value={search} onChange={e=>filter({find:e.target.value})} maxLength={80} placeholder="Wells, Census, wind speed…" aria-describedby="collection-results-summary"/></label>{hasFilters&&<button type="button" aria-label="Clear collection filters" onClick={clearFilters}>Clear</button>}</div>
     <label className={browserStyles.mapFilter}><input type="checkbox" checked={mappedOnly} onChange={e=>filter({mappedOnly:e.target.checked})}/>With map geometry</label>
     <p className={browserStyles.hint}>Search names, topics, sources and field names. Record availability is checked when you read a collection.</p>
    </div>
    <p id="collection-results-summary" role="status" aria-live="polite" aria-atomic="true">{matching.length} of {RECOVERED_COLLECTIONS.length} collections</p>
    <div ref={collectionScroll} className={styles.results}>{matching.map(c=>{const through=loadedThrough(collectionFreshness(c.id));return <button type="button" key={c.id} aria-pressed={c.id===id} onClick={()=>choose(c.id)}><strong>{c.title}</strong>{selected.includes(c.id)&&<span className={browserStyles.mapBadge}>Selected for map</span>}<small>{c.geometry?'Records + map geometry':'Records & reference tables'} · {c.database==='bulk'?'bulk archive':'observation archive'}{through?` · loaded ${through}`:''}</small></button>;})}</div>
    {!matching.length&&<div className={browserStyles.empty}><strong>No matching collections</strong><p>{mappedOnly?'Try fewer words or include collections without map geometry.':'Try fewer words, a source family or a field name.'}{collection?' Your collection choice and map selection are unchanged.':''}</p><button type="button" onClick={clearFilters}>Show all collections</button></div>}
   </section>
   <section className={styles.content} aria-label="Collection records">
    {collection?<><h2 ref={collectionHeading} className={browserStyles.heading} tabIndex={-1}>{collection.title}</h2><button type="button" className={browserStyles.back} onClick={()=>finder.current?.focus()}>Back to collection finder</button><p>Original codes, units, missing values and quality flags are preserved. Each record keeps its own date; editions can overlap. These pages are ordered by record identity, not map position.</p>
     {fresh?.at&&<p className={styles.note}>On the PC: {freshnessLine(collectionFreshness(id))} A record missing here may simply not be loaded yet.</p>}
     <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void read()}>Read first page</button>{compared.length>0&&<a className={browserStyles.mapLink} href="#archive-comparison-heading">Compare pinned records ({compared.length}) ↓</a>}{selected.length>0&&<button type="button" onClick={reviewMap}>Review selected layers ↑</button>}{selected.length>0&&<Link className={browserStyles.mapLink} href={recoveredMapUrl(selected)}>Open selected map ({selected.length}) →</Link>}{collection.geometry&&<button type="button" aria-pressed={selected.includes(id)} onClick={()=>setSelected(current=>current.includes(id)?current.filter(v=>v!==id):[...current,id])}>{selected.includes(id)?'Remove from map selection':'Add to map selection'}</button>}</div>
     <div className={styles.readFeedback}>
      <p role="status" aria-atomic="true">{status}</p>
      {retainedPage&&answer&&<p className={styles.note}>Page {page} below is the previous successful read. It stays available while you load or retry another page.</p>}
      <div className={styles.actions}>{(busy||retryAfter!==null)&&<button type="button" onClick={busy?cancelRead:()=>void read(retryAfter||undefined)}>{busy?'Cancel read':'Retry page'}</button>}{answer&&<a href="#collection-record-pages">Jump to loaded records ↓</a>}</div>
     </div>
     {!collection.geometry&&<p className={styles.note}>Available as source records. This table has no stored GeoJSON geometry; geographic joins require the matching place identity and edition.</p>}
    </>:<><h2>Every collection has a place here</h2><p>Start with a collection. Measurements and text remain useful even when they have no location to draw. Geometry collections can be selected together and opened on the map.</p><p role="status">{status}</p></>}
    {answer&&<><div className={styles.actions} id="collection-record-pages" tabIndex={-1}><strong>Page {page}</strong><button type="button" onClick={download}>Download this page · JSON</button>{answer.nextCursor&&<button type="button" disabled={busy} onClick={()=>void read(answer.nextCursor!)}>Next records</button>}</div>
     {answer.cache?.state==='stale'&&<p className={styles.note}>Cached records. The PC could not refresh this page; retained source dates still apply.</p>}
     <p className={styles.meta}>Received {answer.generatedAt}. This is retrieval time, not observation time. {answer.source.notes}</p>
     {answer.rows.map((row,index)=><details className={styles.record} key={`${id}-${page}-${String(row.id)}`}><summary>{rowLabel(row,index)}</summary><button type="button" aria-pressed={compared.some(record=>record.key===comparisonKey(id,row.id))} onClick={()=>pin(row)}>{compared.some(record=>record.key===comparisonKey(id,row.id))?'Unpin from comparison':'Pin for comparison'}</button><dl>{Object.entries((row.values??{}) as Record<string,unknown>).map(([key,value])=><div key={key}><dt>{key}</dt><dd className={isLongField(value)?browserStyles.longFieldValue:undefined}><RecordField value={value} id={id} database={collection!.database} record={String(row.id)} field={key} revision={answer}/></dd></div>)}</dl>{!!row.provenance&&<p className={styles.meta}>Source provenance: {textValue(row.provenance)}</p>}</details>)}
    </>}
    {collection&&<div className={styles.collectionDetails}><details><summary>{collection.columns.length} available fields</summary><p className={styles.fields}>{collection.columns.join(' · ')}</p></details><CollectionMetadataPanel collection={collection}/><p><Link href={labUrl(id)}>Profile records &amp; build a research brief →</Link></p></div>}
   </section>
  </div>
  <section className={browserStyles.comparison} aria-labelledby="archive-comparison-heading">
   <h2 id="archive-comparison-heading" tabIndex={-1} ref={comparisonHeading}>Compare the records</h2>
   <p>Pin up to four records while you browse. Kept only until you leave or reload this page.</p>
   {compared.length===0&&<p className={styles.meta}>Read a collection, open a record and choose “Pin for comparison”.</p>}
   <p role="status" aria-live="polite">{comparisonStatus||`${compared.length} of ${COMPARISON_LIMIT} records pinned.`}</p>
   {compared.length>0&&<>
    <p className={styles.note}>Original values: check units, dates and place identities. No automatic matching, conversion or updates.</p>
    <div className={styles.actions}><button type="button" onClick={downloadComparison}>Download comparison · JSON</button><button type="button" onClick={()=>removeCompared()}>Clear comparison</button><span>{compared.length} of {COMPARISON_LIMIT} records · original values</span></div>
    <div className={browserStyles.comparisonScroll} role="region" aria-label="Record comparison; scroll horizontally for more records" tabIndex={0}>
     <table className={browserStyles.comparisonTable}>
      <caption>Original fields and separate source context</caption>
      <thead><tr><th scope="col">Field</th>{compared.map((record,index)=><th scope="col" key={record.key}>
       <strong>{`Pin ${index+1}`}</strong>
       <small>{record.collection.title} · {String(record.row.id)}</small>
       <button type="button" aria-label={`Remove ${record.collection.title} record ${String(record.row.id)} from comparison`} onClick={()=>removeCompared(record.key)}>Remove record</button></th>)}</tr></thead>
      <tbody>
       <tr><th scope="row">Record identity</th>{compared.map((record,index)=>{
        const label=rowLabel(record.row,index),recordId=String(record.row.id);
        const identity=<><strong>{label}</strong><p>{record.collection.title}</p><div>Record ID <span>{recordId}</span></div></>;
        return <td key={record.key}>{label.length+recordId.length>120
         ?<details><summary>Full identity for pin {index+1}</summary>{identity}</details>
         :identity}</td>;
       })}</tr>
       <tr><th scope="row">Source &amp; retrieval</th>{compared.map(record=><td key={record.key}><p>{record.source.provider||'Provider not supplied'}</p><p>Retrieved {record.retrievedAt} · not observation time</p>{record.cache&&<p>Cache: {record.cache.state} · {record.cache.at}</p>}<details><summary>Source context</summary><p>{record.source.notes}</p><p>{record.source.coverage}</p><pre>{textValue(record.row.provenance)}</pre></details></td>)}</tr>
       {comparisonFields(compared).map(field=><tr key={field}><th scope="row">{field}</th>{compared.map(record=>{const {kind,value}=comparisonCell(record,field);return <td key={record.key} data-kind={kind}><small className={browserStyles.valueKind}>{kind}</small>{value.length>240?<details><summary>{value.slice(0,200)}…</summary><pre>{value}</pre></details>:value}</td>;})}</tr>)}
      </tbody>
     </table>
    </div>
    <p className={styles.meta}>“Field absent” differs from a supplied null, empty text or zero. Long fields remain marked previews. Download retains each record and its provenance; it does not certify a finding or release data.</p>
   </>}
  </section>
  <div id="archive-text-search"><ArchiveSearch loadedThrough={{newspapers:loadedThrough(collectionFreshness('bulk-newspaper-pages')),texts:loadedThrough(fresh?.datasets.get('archive-search')?.freshness)}}/></div>
  <footer><Link href="/?panel=layers">Map layers &amp; dated observation tools</Link><p>Record counts are page counts. A partial page is not statewide coverage. Provider attribution remains with the data, including <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors · ODbL</a>.</p></footer><SiteFooter />
 </main>;
}
