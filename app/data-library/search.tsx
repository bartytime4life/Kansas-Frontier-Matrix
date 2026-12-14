'use client';
import {Suspense,useCallback,useEffect,useLayoutEffect,useRef,useState,type FormEvent} from 'react';
import {fetchArchive,type ArchiveAnswer} from '../archive-layer-data';
import {PageAssistant} from '../site-assistant';
import styles from './library.module.css';

// The archive-search dataset (scripts/local-data/texts.mjs): ranked FTS5 hits over newspaper OCR
// pages and archive texts, with the title's place of publication and hits by year and title.
type Source='newspapers'|'texts';
type Hit={id:string;source:Source;title:string|null;snippet:string|null;rank:number|null;issueDate?:string|null;place?:string|null;lccn?:string;sequence?:number|null;pageUrl?:string|null;
 identifier?:string;creator?:string|null;year?:number|null;part?:number|null;itemUrl?:string|null};
type Facets={years:{year:number|null;hits:number}[];titles:{id:string;title:string|null;place:string|null;hits:number}[]};
// The relay's validated envelope (fetchArchive), read with this dataset's row shape.
type SearchAnswer={total:number|null;count:number;rows:Hit[];generatedAt:string;source:{notes:string};cache?:ArchiveAnswer['cache'];totalCapped?:boolean;facets?:Facets};
const OPEN='⟦',CLOSE='⟧',PAGE=20,MAX_OFFSET=1000;
const YEAR=/^\d{4}$/;
const NEWSPAPER_TITLE=/^[a-z]{2}\d{8}$/i;
const ARCHIVE_TEXT_TITLE=/^[A-Za-z0-9._-]{1,100}$/;
type SearchQuery={q:string;source:Source;from:string;to:string;title:string};
type SearchRequest={query:SearchQuery;offset:number;previous:number[];titleRevision?:number};
type SearchPage=SearchRequest&{answer:SearchAnswer;focusResults:boolean;focusRevision:number;focusEpoch:number};
const SEARCH_PROMPT='Enter a word or phrase. Years and title are optional.';
function resultSummary({answer,query,offset}:Pick<SearchPage,'answer'|'query'|'offset'>){
 const {rows,total,totalCapped}=answer;
 if(!rows.length)return total===0
  ?'No matches in this selection. Try another spelling or fewer filters. Scanning errors can hide matches.'
  :'No further matches were returned on this page. Go back or narrow the search.';
 if(total===1&&!totalCapped&&offset===0)return query.source==='newspapers'?'1 matching page':'1 matching text part';
 const unit=query.source==='newspapers'?'page':'text part';
 const count=total===null?'Total unavailable':`${total.toLocaleString()}${totalCapped?'+':''} ${unit}s`;
 return `${count} · Showing ${offset+1}–${offset+rows.length} by relevance.`;
}
const emptyQuery=():SearchQuery=>({q:'',source:'newspapers',from:'',to:'',title:''});
const queryKey=(query:SearchQuery,ambiguous=false)=>JSON.stringify([query.q.trim(),query.source,query.from,query.to,query.title,ambiguous]);
const queryPeriod=(query:SearchQuery)=>query.from&&query.to?`${query.from}–${query.to}`:query.from?`${query.from} onward`:query.to?`through ${query.to}`:'all loaded years';
function exactArchivePhrase(query:string){
 const words=query.trim().split(/\s+/);
 if(words.length<2||words.length>8||words.some(word=>
  !/^[\p{L}\p{N}'’-]{1,40}$/u.test(word)||!/[\p{L}\p{N}]/u.test(word)||/^(AND|OR|NOT)$/i.test(word)))return null;
 const phrase='"'+words.join(' ')+'"';
 return phrase.length<=200?phrase:null;
}
function searchTitle(source:Source,value:string){
 if(source==='newspapers')return NEWSPAPER_TITLE.test(value)?value.toLowerCase():'';
 const identifier=value.trim();
 return ARCHIVE_TEXT_TITLE.test(identifier)?identifier:'';
}
export function readArchiveSearchSelection(search:string):{query:SearchQuery;ambiguous:boolean}{
 const params=new URLSearchParams(search),keys=['q','source','from','to','title'];
 const one=(key:string)=>params.getAll(key).length===1?params.get(key)!:'';
 const source:Source=one('source')==='texts'?'texts':'newspapers';
 return {query:{q:one('q').slice(0,200),source,from:YEAR.test(one('from'))?one('from'):'',to:YEAR.test(one('to'))?one('to'):'',title:searchTitle(source,one('title'))},ambiguous:keys.some(key=>params.getAll(key).length>1)};
}
/** Accepted filters only; retain the independent collection finder state. */
export function archiveSearchLocation(search:string,query:SearchQuery){
 const params=new URLSearchParams(search);params.set('q',query.q);params.set('source',query.source);
 for(const [key,value] of [['from',query.from],['to',query.to],['title',searchTitle(query.source,query.title)]]){if(value)params.set(key,value);else params.delete(key);}
 return `/data-library?${params}#archive-text-search`;
}

/** Matched terms arrive between ⟦ and ⟧; render them as <mark> without interpreting anything else. */
export function Snippet({text}:{text:string|null}){
 if(!text)return <em>No snippet available.</em>;
 const parts=text.split(OPEN);
 return <>{parts.map((part,index)=>{
  if(index===0)return <span key={index}>{part}</span>;
  const end=part.indexOf(CLOSE);
  return end<0?<span key={index}>{part}</span>:<span key={index}><mark>{part.slice(0,end)}</mark>{part.slice(end+1)}</span>;
 })}</>;
}

/** Hits by decade, from the gateway's hits by year; undated items are reported separately. */
export function decades(years:Facets['years']){
 const byDecade=new Map<number,number>();let undated=0;
 for(const y of years){if(y.year===null||!Number.isFinite(y.year)){undated+=y.hits;continue;}const d=Math.floor(y.year/10)*10;byDecade.set(d,(byDecade.get(d)??0)+y.hits);}
 const list=[...byDecade].sort((a,b)=>a[0]-b[0]).map(([decade,hits])=>({decade,hits}));
 return {decades:list,undated,max:Math.max(1,...list.map(d=>d.hits))};
}

/** loadedThrough: the day the newest newspaper-page file and the newest archive-text file were retrieved, when the catalog reports them. */
export default function ArchiveSearch({loadedThrough}:{loadedThrough?:{newspapers:string|null;texts:string|null}}={}){
 const [draft,setDraft]=useState<SearchQuery>(emptyQuery),{q,source,from,to}=draft;
 // The URL and a still-pending explicit query can differ until a successful
 // read writes its address. Back must restore the URL even if that write failed.
 const draftRef=useRef(draft),initialized=useRef(false),observedURL=useRef<string|null>(null),activeQuery=useRef<string|null>(null);
 const visit=useRef(0),[navigation,setNavigation]=useState(0),draftRevision=useRef(0),locationEpoch=useRef(0);
 const [page,setPage]=useState<SearchPage|null>(null),[retry,setRetry]=useState<SearchRequest|null>(null);
 const [searchReady,setSearchReady]=useState(false);
 const [status,setStatus]=useState(SEARCH_PROMPT),[busy,setBusy]=useState(false),[formError,setFormError]=useState('');
 const request=useRef<AbortController|null>(null),generation=useRef(0),queryInput=useRef<HTMLInputElement>(null);
 const sourceInput=useRef<HTMLSelectElement>(null),fromInput=useRef<HTMLInputElement>(null),toInput=useRef<HTMLInputElement>(null);
 const section=useRef<HTMLElement>(null),searchHeading=useRef<HTMLHeadingElement>(null),resultsHeading=useRef<HTMLHeadingElement>(null);
 useLayoutEffect(()=>{
  if(!page?.focusResults||page.focusRevision!==draftRevision.current||page.focusEpoch!==locationEpoch.current)return;
  const active=typeof document==='undefined'?null:document.activeElement;
  if(active&&active!==document.body&&!section.current?.contains(active))return;
  resultsHeading.current?.focus({preventScroll:true});resultsHeading.current?.scrollIntoView({block:'start',behavior:'auto'});
 },[page]);
 const run=useCallback(async(search:SearchRequest,focusResults:boolean,owner:number,writeLocation=true)=>{
  if(owner!==visit.current)return;
  const asked={...search.query,q:search.query.q.trim()};
  let invalid='';
  if(!asked.q)invalid='Type a word or a "quoted phrase" to search.';
  else if(asked.from&&!YEAR.test(asked.from)||asked.to&&!YEAR.test(asked.to))invalid='Years are four digits, for example 1893.';
  else if(asked.from&&asked.to&&asked.from>asked.to)invalid='From year must be earlier than or the same as To year.';
  if(invalid){setFormError(invalid);return;}
  const attempt={...search,query:asked};
  const focusRevision=draftRevision.current,focusEpoch=locationEpoch.current;activeQuery.current=queryKey(asked);
  request.current?.abort();const controller=new AbortController();request.current=controller;const version=++generation.current;
  setBusy(true);setRetry(null);setFormError('');setStatus('Searching the archive on the pipeline PC…');
  const timer=setTimeout(()=>{
   if(version!==generation.current||request.current!==controller)return;
   generation.current++;request.current=null;controller.abort();setBusy(false);setRetry(attempt);setStatus('The archive did not respond in time. Retry when the PC is available.');
  },25000);
  try{
   const result=await fetchArchive('archive-search',{q:asked.q,source:asked.source,facets:'1',limit:String(Math.min(PAGE,MAX_OFFSET-search.offset)),offset:String(search.offset),...(asked.from?{from:asked.from}:{}),...(asked.to?{to:asked.to}:{}),...(asked.title?{title:asked.title}:{})},controller.signal) as unknown as SearchAnswer;
   controller.signal.throwIfAborted();
   if(version!==generation.current)return;
   // A title facet refines the accepted page. Mirror only that field into
   // an unchanged draft, never into another collection or a later edit.
   if(attempt.titleRevision===draftRevision.current&&draftRef.current.source===asked.source){
    const updated={...draftRef.current,title:asked.title};
    draftRef.current=updated;setDraft(updated);
   }
   setPage({...attempt,answer:result,focusResults,focusRevision,focusEpoch});
   try{
    // A background linked query must not replace an explicit collection/hash destination.
    const active=typeof document==='undefined'?null:document.activeElement;
    const readingElsewhere=active&&active!==document.body&&!section.current?.contains(active);
    if(writeLocation&&!readingElsewhere&&focusEpoch===locationEpoch.current&&(focusResults||!new URLSearchParams(location.search).has('collection')&&(!location.hash||location.hash==='#archive-text-search'))){history.replaceState(history.state,'',archiveSearchLocation(location.search,asked));observedURL.current=queryKey(asked);}
   }catch{/* Reading remains available when history writes are blocked. */}
   setStatus(resultSummary({...attempt,answer:result}));
  }catch(error){if(version===generation.current){setRetry(attempt);setStatus(controller.signal.aborted?'The archive did not respond in time. Retry when the PC is available.':error instanceof Error?error.message:'Archive unavailable.');}}
  finally{clearTimeout(timer);if(version===generation.current){setBusy(false);request.current=null;}}
 },[]);
 const readEarlyDraft=useCallback(()=>{
  // Each field starts at its server default. Capture native edits before URL
  // restoration changes the inputs, and keep them as an unsent search draft.
  const early:Partial<SearchQuery>={};
  if(queryInput.current?.value)early.q=queryInput.current.value.slice(0,200);
  if(sourceInput.current?.value==='texts')early.source='texts';
  if(fromInput.current?.value)early.from=fromInput.current.value.slice(0,4);
  if(toInput.current?.value)early.to=toInput.current.value.slice(0,4);
  return early;
 },[]);
 function incomingDraft(){
  if(initialized.current)return draftRef.current;
  const incoming=readArchiveSearchSelection(location.search),query={...incoming.query,...readEarlyDraft()};
  if(incoming.ambiguous||query.source!==incoming.query.source)query.title='';
  initialized.current=true;observedURL.current=queryKey(incoming.query,incoming.ambiguous);draftRef.current=query;setDraft(query);return query;
 }
 function editDraft(patch:Partial<SearchQuery>){
  if(navigation!==visit.current)return;
  const current=incomingDraft(),next={...current,...patch};if(patch.source&&patch.source!==current.source)next.title='';
  draftRevision.current++;draftRef.current=next;setDraft(next);
 }
 function cancel(){if(navigation!==visit.current||!request.current)return;generation.current++;request.current.abort();request.current=null;activeQuery.current=page?queryKey(page.query):null;setBusy(false);setRetry(null);setStatus('Search cancelled. No new results were applied.');queryInput.current?.focus();}
 function searchDraft(words:string){
  if(navigation!==visit.current)return;
  void run({query:{...incomingDraft(),q:words},offset:0,previous:[]},true,navigation);
 }
 function refineWords(words:string){
  if(navigation!==visit.current)return;
  queryInput.current?.focus();editDraft({q:words});searchDraft(words);
 }
 function clearFilters(){
  if(navigation!==visit.current)return;
  editDraft({from:'',to:'',title:''});
  setFormError('');editSearch();
 }
 function submit(event:FormEvent){event.preventDefault();if(navigation===visit.current)searchDraft(incomingDraft().q);}
 function editSearch(){if(navigation!==visit.current)return;draftRevision.current++;queryInput.current?.focus({preventScroll:true});queryInput.current?.scrollIntoView({block:'center',behavior:'auto'});}
 function filterTitle(value:string){if(page)void run({query:{...page.query,title:value},offset:0,previous:[],titleRevision:draftRevision.current},true,navigation);}
 const retireVisit=useCallback(()=>{visit.current++;generation.current++;request.current?.abort();request.current=null;},[]);
 useEffect(()=>{
  let current=true;
  const early=readEarlyDraft();
  const restore=(arrival=false)=>{
   if(!current)return;
   // An unrelated collection visit can keep this read while retiring its
   // pending focus/address write. Only this panel's query identity restarts it.
   if(!arrival)locationEpoch.current++;
   const incoming=readArchiveSearchSelection(location.search),key=queryKey(incoming.query,incoming.ambiguous);
   if(initialized.current&&key===observedURL.current&&(activeQuery.current===null||activeQuery.current===key))return;
   const query=arrival?{...incoming.query,...early}:{...incoming.query};
   if(incoming.ambiguous||query.source!==incoming.query.source)query.title='';
   retireVisit();const owner=visit.current;setNavigation(owner);initialized.current=true;observedURL.current=key;activeQuery.current=null;draftRevision.current++;draftRef.current=query;setDraft(query);
   setPage(null);setRetry(null);setBusy(false);setFormError('');setStatus(SEARCH_PROMPT);
   if(incoming.ambiguous){setFormError('This link repeats a search filter. The title filter was cleared. Review the words, collection and years before searching.');return;}
   if(arrival&&Object.keys(early).length){setStatus('Review your search terms, then choose Search.');return;}
   if(!incoming.query.q.trim())return;
   const params=new URLSearchParams(location.search);
   if(arrival&&!params.has('collection')&&(!location.hash||location.hash==='#archive-text-search')){searchHeading.current?.focus({preventScroll:true});searchHeading.current?.scrollIntoView({block:'start',behavior:'auto'});}
   void run({query:incoming.query,offset:0,previous:[]},false,owner,false);
  };
  const pop=()=>restore();window.addEventListener('popstate',pop);
  queueMicrotask(()=>{
   if(!current)return;
   if(!initialized.current)restore(true);
   setSearchReady(true);
  });
  return()=>{current=false;window.removeEventListener('popstate',pop);retireVisit();};
 },[run,retireVisit,readEarlyDraft]);
 const answer=page?.answer,offset=page?.offset??0,title=page?.query.title??'';
 const facets=answer?.facets,decadeChart=facets?decades(facets.years):null;
 const total=answer?.total??0,nextOffset=offset+(answer?.rows.length??0),canNext=!!answer?.rows.length&&nextOffset<total&&nextOffset<MAX_OFFSET;
 const draftChanged=page&&(q.trim()!==page.query.q||source!==page.query.source||from!==page.query.from||to!==page.query.to||draft.title!==page.query.title);
 const period=page?queryPeriod(page.query):'all loaded years';
 const titleLabel=facets?.titles.find(item=>item.id===title)?.title||title;
 const resultCount=page?resultSummary(page):'';
 const hasFacets=!!answer?.total&&!!(facets?.years.length||facets?.titles.length);
 const datedYears=facets?.years.filter(y=>y.year!==null&&Number.isFinite(y.year))??[];
 const exactPhrase=exactArchivePhrase(q);
 // Only reverse phrases that the plain-word shortcut can recreate.
 const accepted=page?.query.q??'';
 const words=accepted.slice(1,-1);
 const simplePhrase=accepted.startsWith('"')&&exactArchivePhrase(words)===accepted;
 const matchMode=simplePhrase?'Exact phrase':exactArchivePhrase(accepted)?'All words in any order':null;
 const collectionName=source==='newspapers'?'Kansas newspapers':'public-domain Kansas texts';
 const assistantQuestion=q.trim()
  ?`Help me refine these archive search terms for ${collectionName}: ${JSON.stringify(q.trim())}. Suggest an exact phrase, alternate wording, and a way to narrow the results.`
  :`How should I turn a topic, place, or event into useful search terms for ${collectionName}?`;
 return <section ref={section} className={styles.search} aria-labelledby="archive-search-title">
  <h2 ref={searchHeading} tabIndex={-1} id="archive-search-title">Search the texts</h2>
  <p>Search digitized Kansas newspapers and public-domain texts. For a name or place, use a quoted phrase so the words match together.</p>
  <form id="archive-search-form" className={styles.searchForm} onSubmit={submit} aria-describedby={formError?"archive-search-error":undefined}>
   <label className={styles.grow}>Words or phrase<input ref={queryInput} type="search" value={q} onChange={e=>editDraft({q:e.target.value.slice(0,200)})} placeholder='tornado · "dust storm" · grasshopper*' maxLength={200} required/></label>
   <label>Collection<select ref={sourceInput} value={source} onChange={e=>editDraft({source:e.target.value as Source})}><option value="newspapers">Newspaper pages</option><option value="texts">Archive texts</option></select></label>
   <label>From year<input ref={fromInput} type="text" inputMode="numeric" value={from} onChange={e=>editDraft({from:e.target.value})} placeholder="1864" maxLength={4} pattern="\d{4}"/></label>
   <label>To year<input ref={toInput} type="text" inputMode="numeric" value={to} onChange={e=>editDraft({to:e.target.value})} placeholder="1960" maxLength={4} pattern="\d{4}"/></label>
  </form>
  {(draft.title||from||to)&&<div id="archive-draft-filters" className={styles.filterBar}>
   <span>Years: {queryPeriod(draft)}{draft.title?` · Title: ${draft.title===title&&source===page?.query.source?titleLabel:draft.title}`:''}</span>
   <button type="button" disabled={busy||!searchReady} onClick={clearFilters}>Clear filters</button>
  </div>}
  <div className={styles.searchActions}>
   <button type="submit" form="archive-search-form" disabled={!searchReady||busy}>Search</button>
   {exactPhrase&&<button type="button" disabled={busy} onClick={()=>refineWords(exactPhrase)}>Match exact phrase</button>}
   {busy&&<button type="button" onClick={cancel}>Cancel search</button>}
   <Suspense fallback={null}><PageAssistant inlineQuestion={assistantQuestion}/></Suspense>
  </div>
  {formError&&<p id="archive-search-error" className={styles.note} role="alert">{formError}</p>}
  <p className={page?.focusResults&&!draftChanged&&status===resultCount?styles.announceOnly:undefined} role="status" aria-live="polite" aria-atomic="true">{searchReady?status:'Preparing archive search…'}</p>
  {retry&&!busy&&<>
   <p id="archive-retry-summary" className={styles.note}>Retry searches {JSON.stringify(retry.query.q)} · {retry.query.source==='newspapers'?'Newspaper pages':'Archive texts'} · {queryPeriod(retry.query)}{retry.query.title?` · Title: ${retry.query.title}`:''}. Unsent form edits are not included. Use Search to apply the current form.</p>
   <button type="button" aria-describedby="archive-retry-summary" onClick={()=>{if(navigation!==visit.current)return;queryInput.current?.focus();void run(retry,true,navigation);}}>Retry last search</button>
  </>}
  {page&&(busy||retry||draftChanged)&&<p className={styles.note}>{busy?'Searching. Previous results remain below until the new search finishes.':retry?'The last search failed. Previous results remain below.':"Form changes have not been applied. Search to update the results below."}</p>}
  <details className={styles.searchHelp}>
   <summary>Search tips and archive coverage</summary>
   <ul>
    <li><code>barton county</code> finds both words anywhere on the same page. <code>&quot;barton county&quot;</code> finds them together in that order.</li>
    <li><code>&quot;barton county&quot; OR &quot;great bend&quot;</code> includes either phrase. Add <code>AND flood</code> to a phrase to require a topic on the same page.</li>
    <li>Try a newspaper title, year range, alternate spelling, or prefix such as <code>grasshopp*</code>. Scanning errors can hide matches.</li>
   </ul>
   {loadedThrough&&(loadedThrough.newspapers||loadedThrough.texts)&&<p>Most recent additions reported: {loadedThrough.newspapers?`newspaper pages ${loadedThrough.newspapers}`:'newspaper load date unavailable'}, {loadedThrough.texts?`archive texts ${loadedThrough.texts}`:'text load date unavailable'}. Coverage varies by title and year.</p>}
   <a href="/labs/newspaper-pulse">Compare word coverage in Newspaper Pulse →</a>
  </details>
  {answer&&page&&<section className={styles.searchLayout} data-facets={hasFacets} aria-labelledby="archive-results-title" aria-describedby={answer.cache?.state==='stale'?'archive-results-cached':undefined} aria-busy={busy}>
   <div className={styles.hits}>
    <h3 ref={resultsHeading} tabIndex={-1} id="archive-results-title" aria-describedby="archive-result-count archive-result-scope">Results for {/^"[^"]+"$/.test(page.query.q)?page.query.q:`“${page.query.q}”`}</h3>
    {answer.cache?.state==='stale'&&<p id="archive-results-cached" className={styles.note}>Showing cached results. The archive could not refresh this page.</p>}
    <p id="archive-result-count" className={styles.resultCount}>{resultCount}</p>
    <p id="archive-result-scope" className={styles.resultScope}>{page.query.source==='newspapers'?'Newspaper pages':'Archive texts'} · {period}{matchMode&&` · ${matchMode}`}{title?` · Title: ${titleLabel}`:''}</p>
    <div className={styles.resultActions}>
     <button type="button" onClick={editSearch}>Edit search</button>
     {simplePhrase&&answer.total===0&&!answer.rows.length&&!draftChanged&&!busy&&!retry&&
      <button type="button" onClick={()=>refineWords(words)}>Search words in any order</button>}
     {answer.total===0&&!draftChanged&&(from||to)
      ?<button type="button" disabled={busy} onClick={clearFilters}>Edit without filters</button>
      :title&&<button type="button" disabled={busy} onClick={()=>filterTitle('')}>Show all titles</button>}
     {hasFacets&&datedYears.length>0&&<a href="#archive-year-counts">Browse years ↓</a>}
     {hasFacets&&!!facets?.titles.length&&<a href="#archive-title-filters">Browse titles ↓</a>}
    </div>
    {answer.rows.map(hit=><article className={styles.hit} key={hit.id}>
     <h4>{hit.title??(hit.source==='newspapers'?hit.lccn:hit.identifier)}</h4>
     <p className={styles.meta}>{hit.source==='newspapers'
      ?<>{hit.issueDate} · {hit.place??'place not recorded'} · page {hit.sequence??'?'}</>
      :<>{hit.year??'year not recorded'}{hit.creator?` · ${hit.creator}`:''} · part {hit.part??'?'}</>}</p>
     <p className={styles.snippet}><Snippet text={hit.snippet}/></p>
     <p className={styles.meta}>{hit.source==='newspapers'
      ?hit.pageUrl&&<a href={hit.pageUrl} target="_blank" rel="noopener noreferrer">Open this page at the Library of Congress ↗</a>
      :hit.itemUrl&&<a href={hit.itemUrl} target="_blank" rel="noopener noreferrer">Open this item at the Internet Archive ↗</a>}</p>
    </article>)}
    <div className={styles.actions}>
     <a href={archiveSearchLocation('',page.query)}>Link to this search</a>
     <div className={styles.paging} hidden={!page.previous.length&&!canNext}>
      <button type="button" disabled={busy||!page.previous.length} onClick={()=>void run({query:page.query,offset:page.previous.at(-1)!,previous:page.previous.slice(0,-1)},true,navigation)}>Previous</button>
      <button type="button" disabled={busy||!canNext} onClick={()=>void run({query:page.query,offset:nextOffset,previous:[...page.previous,offset]},true,navigation)}>Next</button>
     </div>
     {answer.total!==null&&nextOffset>=MAX_OFFSET&&<small>The first {MAX_OFFSET.toLocaleString()} ranked hits are browsable; narrow the search to reach the rest.</small>}
    </div>
    <p className={styles.meta}>Response generated {answer.generatedAt}. {answer.source.notes}</p>
   </div>
   {hasFacets&&facets&&decadeChart&&<aside className={styles.facets} aria-label="Hits by decade and title">
    {datedYears.length>0&&<>
    <h3 id="archive-year-counts" tabIndex={-1}>Hits by decade</h3>
    <ol className={styles.decades}>{decadeChart.decades.map(d=><li key={d.decade}><span>{d.decade}s</span><i style={{width:`${Math.round(100*d.hits/decadeChart.max)}%`}} aria-hidden="true"/><b>{d.hits.toLocaleString()}</b></li>)}</ol>
    <details className={styles.yearCounts} key={queryKey(page.query)}>
     <summary>View counts by year</summary>
     <table>
      <caption>Years with matches for {page.query.q}</caption>
      <thead><tr><th scope="col">Year</th><th scope="col">{page.query.source==='newspapers'?'Pages':'Text parts'}</th></tr></thead>
      <tbody>{datedYears.map(y=><tr key={y.year}><th scope="row">{y.year}</th><td>{y.hits.toLocaleString()}</td></tr>)}</tbody>
     </table>
    </details>
    {answer.totalCapped&&<p className={styles.meta}>The summary total is capped. Year counts include all matches with a recorded year.</p>}
    </>}
    {decadeChart.undated>0&&<p className={styles.meta}>{decadeChart.undated.toLocaleString()} without a recorded year.</p>}
    <p className={styles.meta}>Counts are matching {page.query.source==='newspapers'?'pages':'text parts'} in the loaded archive. Coverage and scanning quality vary. A missing year does not rule out an event.</p>
    {facets.titles.length>0&&<>
    <h3 id="archive-title-filters" tabIndex={-1}>{facets.titles.length>12?'Top 12 titles':'By title'}</h3>
    <ul className={styles.titles}>{facets.titles.slice(0,12).map(t=><li key={t.id}><button type="button" disabled={busy} aria-pressed={title===t.id} onClick={()=>filterTitle(title===t.id?'':t.id)}><span>{t.title??t.id}</span>{t.place&&<small>{t.place}</small>}<b>{t.hits.toLocaleString()}</b></button></li>)}</ul>
    </>}
   </aside>}
  </section>}
 </section>;
}
