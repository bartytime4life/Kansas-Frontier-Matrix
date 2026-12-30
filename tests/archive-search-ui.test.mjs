import assert from 'node:assert/strict';
import test from 'node:test';
import { componentHarness, findNode, settle } from './component-harness.mjs';

const button=(tree,text)=>findNode(tree,n=>n.type==='button'&&n.props.children===text);
const status=tree=>findNode(tree,n=>n.props?.role==='status').props.children;
const resultTitle=tree=>findNode(tree,n=>n.props?.id==='archive-results-title');
const field=(tree,name)=>findNode(tree,n=>n.type==='label'&&n.props.children[0]===name).props.children[1];
const PageAssistant=()=>null;
function response(count=2,total=35,source='newspapers'){
 return {count,total,rows:Array.from({length:count},(_,id)=>({id:String(id),source,title:'Synthetic Gazette',snippet:'Synthetic OCR',issueDate:'1893-01-01'})),
  generatedAt:'2026-11-10T00:00:00Z',source:{notes:'Synthetic UI test only'},facets:{years:[{year:1893,hits:total}],titles:[{id:'sn12345678',title:'Synthetic Gazette',hits:total}]}};
}
async function fixture(search='',globals={}){
 const pending=[],calls=[];
 const window=globals.window??new EventTarget();
 const h=await componentHarness('app/data-library/search.tsx',{
  '../archive-layer-data':{fetchArchive:(dataset,query,signal)=>{calls.push({dataset,query,signal});return new Promise((resolve,reject)=>pending.push({resolve,reject}));}},
  '../site-assistant':{PageAssistant},
  './library.module.css':{default:new Proxy({},{get:(_t,key)=>key})},
 },{window,location:{search},URLSearchParams,queueMicrotask,...globals});
 const dispose=h.dispose;h.dispose=()=>{dispose();for(const item of pending)item.resolve(response());};
 const render=()=>{const tree=h.render(h.exports.default,{});globals.mount?.(tree);h.commit();return tree;};
 let tree=render();await settle();tree=render();
 return {h,pending,calls,render,get tree(){return tree;},refresh(){tree=render();return tree;},
  change(name,value){field(tree,name).props.onChange({target:{value}});tree=render();},
  submit(){findNode(tree,n=>n.type==='form').props.onSubmit({preventDefault(){}});tree=render();},
  click(text){button(tree,text).props.onClick();tree=render();},
  async answer(value=response()){pending.shift().resolve(value);await settle();tree=render();},
  async fail(){pending.shift().reject(new Error('Synthetic archive outage'));await settle();tree=render();},
 };
}

test('draft edits do not relabel results, title facets or pagination',async()=>{
 const f=await fixture();try{
  f.change('Words or phrase','tornado');f.change('From year','1890');f.change('To year','1899');f.submit();await f.answer();
  f.change('Words or phrase','prairie');f.change('Collection','texts');f.change('From year','1895');
  assert.equal(f.calls.length,1,'drafts do not contact the provider');
  const title=resultTitle(f.tree).props.children.join('');assert.equal(title,'Results for “tornado”');
  assert.ok(findNode(f.tree,n=>n.type==='p'&&JSON.stringify(n.props.children??'').includes('Form changes have not been applied')));
  assert.ok(findNode(f.tree,n=>n.type==='p'&&JSON.stringify(n.props.children??'').includes('Counts are matching')&&n.props.children.includes('pages')));
  f.click('Next');assert.deepEqual({...f.calls.at(-1).query},{q:'tornado',source:'newspapers',facets:'1',limit:'20',offset:'2',from:'1890',to:'1899'});
  await f.answer();
  findNode(f.tree,n=>n.type==='button'&&n.props['aria-pressed']===false).props.onClick();f.refresh();
  assert.equal(f.calls.at(-1).query.q,'tornado');assert.equal(f.calls.at(-1).query.source,'newspapers');
  assert.equal(f.calls.at(-1).query.title,'sn12345678');assert.equal(f.calls.at(-1).query.offset,'0');await f.answer();
  f.submit();assert.equal(f.calls.at(-1).query.q,'prairie');assert.equal(f.calls.at(-1).query.source,'texts');assert.equal(f.calls.at(-1).query.title,undefined);await f.answer(response(1,1,'texts'));
 }finally{f.h.dispose();}
});

test('short pages advance by returned rows and Previous retraces actual page starts',async()=>{
 const f=await fixture();try{
  f.change('Words or phrase','tornado');f.submit();await f.answer(response(3));
  f.click('Next');assert.equal(f.calls.at(-1).query.offset,'3');await f.answer(response(2));
  f.click('Next');assert.equal(f.calls.at(-1).query.offset,'5');await f.answer(response(4));
  f.click('Previous');assert.equal(f.calls.at(-1).query.offset,'3');await f.answer(response(2));
  f.click('Previous');assert.equal(f.calls.at(-1).query.offset,'0');await f.answer(response(3));
  assert.equal(button(f.tree,'Previous').props.disabled,true);
 }finally{f.h.dispose();}
});

test('an exact-phrase refinement uses supported OCR syntax and retains the year and title filters',async()=>{
 const f=await fixture('?q=barton%20county&source=newspapers&from=1890&to=1910&title=sn12345678');
 try{
  await f.answer();f.click('Match exact phrase');
  assert.deepEqual({...f.calls.at(-1).query},{q:'"barton county"',source:'newspapers',from:'1890',to:'1910',title:'sn12345678',offset:'0',limit:'20',facets:'1'});
  await f.answer();assert.equal(field(f.tree,'Words or phrase').props.value,'"barton county"');
  assert.equal(resultTitle(f.tree).props.children.join(''),'Results for "barton county"');
  for(const q of ['barton','barton OR county','barton* county','"barton county"','barton, county','a b c d e f g h i']){
   f.change('Words or phrase',q);assert.equal(button(f.tree,'Match exact phrase'),undefined,q);
  }
 }finally{f.h.dispose();}
});

test('editing results returns to the search field and the AI draft uses only current input',async()=>{
 const f=await fixture('?q=barton%20county');try{
  await f.answer();f.change('Words or phrase','Great Bend');
  const calls=[],input=field(f.tree,'Words or phrase');
  input.props.ref.current={focus:options=>calls.push(['focus',options.preventScroll]),scrollIntoView:options=>calls.push(['scroll',options.block])};
  f.click('Edit search');assert.deepEqual(calls,[['focus',true],['scroll','center']]);
  const draft=findNode(f.tree,n=>n.type===PageAssistant).props.inlineQuestion;
  assert.match(draft,/"Great Bend"/);assert.doesNotMatch(draft,/barton county|Synthetic OCR|Synthetic Gazette/);
  const form=findNode(f.tree,n=>n.type==='form');
  assert.equal(button(f.tree,'Search').props.form,form.props.id);
  assert.equal(findNode(form,n=>n.type===PageAssistant),undefined);
  assert.equal(f.calls.length,1);
 }finally{f.h.dispose();}
});

test('the first 1000 hits are a real boundary, including a one-row final page',async()=>{
 const f=await fixture();try{
  f.change('Words or phrase','tornado');f.submit();await f.answer(response(20,2000));
  while(Number(f.calls.at(-1).query.offset)<980){f.click('Next');await f.answer(response(20,2000));}
  f.click('Previous');await f.answer(response(19,2000));
  f.click('Next');assert.equal(f.calls.at(-1).query.offset,'979');await f.answer(response(20,2000));
  f.click('Next');assert.equal(f.calls.at(-1).query.offset,'999');assert.equal(f.calls.at(-1).query.limit,'1');
  await f.answer(response(1,2000));assert.equal(button(f.tree,'Next').props.disabled,true);assert.match(status(f.tree),/Showing 1,?000–1,?000/);
 }finally{f.h.dispose();}
});

test('year validation explains reversed ranges before any network request',async()=>{
 const f=await fixture();try{
  f.change('Words or phrase','tornado');f.change('From year','1900');f.change('To year','1890');f.submit();
  assert.equal(f.calls.length,0);assert.match(findNode(f.tree,n=>n.props?.role==='alert').props.children,/From year/);
  f.change('From year','18');f.submit();assert.equal(f.calls.length,0);assert.match(findNode(f.tree,n=>n.props?.role==='alert').props.children,/four digits/);
  f.change('From year','1890');f.submit();assert.equal(f.calls.length,1);await f.answer();assert.equal(findNode(f.tree,n=>n.props?.role==='alert'),undefined);
 }finally{f.h.dispose();}
});

test('Cancel releases the form, focuses the query, and rejects a late completion',async()=>{
 const f=await fixture();try{
  f.change('Words or phrase','tornado');f.submit();await f.answer();
  let focused=0;field(f.tree,'Words or phrase').props.ref.current={focus:()=>focused++};
  f.change('Words or phrase','prairie');f.submit();const signal=f.calls.at(-1).signal;
  f.click('Cancel search');assert.equal(signal.aborted,true);assert.equal(focused,1);assert.equal(button(f.tree,'Search').props.disabled,false);
  await f.answer(response(1,1,'texts'));assert.equal(resultTitle(f.tree).props.children.join(''),'Results for “tornado”');
  assert.match(status(f.tree),/cancelled/);assert.equal(button(f.tree,'Retry last search'),undefined);
 }finally{f.h.dispose();}
});

test('Retry uses the failed request rather than unsent form edits and retains prior results',async()=>{
 const f=await fixture();try{
  f.change('Words or phrase','tornado');f.submit();await f.answer();
  f.click('Next');const failed={...f.calls.at(-1).query};await f.fail();
  assert.ok(resultTitle(f.tree));assert.equal(button(f.tree,'Search').props.disabled,false);
  let focused=0;field(f.tree,'Words or phrase').props.ref.current={focus:()=>focused++};
  f.change('Words or phrase','prairie');f.change('Collection','texts');f.click('Retry last search');assert.equal(focused,1);assert.deepEqual({...f.calls.at(-1).query},failed);
  await f.answer();assert.equal(button(f.tree,'Retry last search'),undefined);
 }finally{f.h.dispose();}
});

test('newer searches and unmount discard obsolete responses',async()=>{
 const f=await fixture();
 f.change('Words or phrase','tornado');f.submit();f.change('Words or phrase','prairie');f.submit();
 assert.equal(f.calls[0].signal.aborted,true);
 f.pending[1].resolve(response(1,1));await settle();f.refresh();assert.equal(resultTitle(f.tree).props.children.join(''),'Results for “prairie”');
 f.pending[0].resolve(response(2,2));f.pending.splice(0,2);await settle();f.refresh();assert.equal(resultTitle(f.tree).props.children.join(''),'Results for “prairie”');
 f.submit();f.h.dispose();assert.equal(f.calls.at(-1).signal.aborted,true);await f.answer();
 assert.equal(button(f.tree,'Retry last search'),undefined);
});

test('deep links initialize the submitted query and zero-row pages never report an inverted range',async()=>{
 const f=await fixture('?q=prairie&source=texts&from=1890&to=1900');try{
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].query.source,'texts');assert.equal(f.calls[0].query.from,'1890');
  await f.answer(response(0,0,'texts'));assert.match(status(f.tree),/No matches/);assert.equal(button(f.tree,'Next').props.disabled,true);
  f.submit();await f.answer(response(0,5,'texts'));assert.doesNotMatch(status(f.tree),/Showing 1–0/);assert.match(status(f.tree),/No further matches/);
 }finally{f.h.dispose();}
});

test('linked searches preserve valid newspaper and book titles and reject malformed title inputs',async()=>{
 const valid=await fixture('?q=railroad&source=newspapers&from=1900&to=1900&title=SN84029386');
 const foreign=await fixture('?q=railroad&source=texts&title=%00invalid');
 const book=await fixture('?q=prairie&source=texts&title=prairie_1900');
 const invalid=await fixture('?q=railroad&source=newspapers&title=unrecognized');
 try{
  assert.equal(valid.calls[0].query.title,'sn84029386');
  assert.equal(foreign.calls[0].query.title,undefined);
  assert.equal(book.calls[0].query.title,'prairie_1900');
  assert.equal(invalid.calls[0].query.title,undefined);
 }finally{valid.h.dispose();foreign.h.dispose();book.h.dispose();invalid.h.dispose();}
});

test('archive text links retain valid case-sensitive IDs and omit filters rejected by the archive',async()=>{
 const validTitle='Prairie.1900_Text-1',maxLengthTitle='x'.repeat(100);
 const cases=[['not an identifier',undefined],['x'.repeat(101),undefined],['prairie%1900',undefined],['prérié',undefined],
  [validTitle,validTitle],[' '+validTitle+' ',validTitle],[maxLengthTitle,maxLengthTitle]];
 for(const [title,expected] of cases){
  const f=await fixture('?q=prairie&source=texts&title='+encodeURIComponent(title));
  try{
   assert.equal(f.calls[0].query.title,expected,title);
   const shared=new URL(f.h.exports.archiveSearchLocation('',{q:'prairie',source:'texts',from:'',to:'',title}),'https://example.test');
   assert.equal(shared.searchParams.get('title'),expected??null,title);
  }finally{f.h.dispose();}
 }
});

test('a response arriving after the timeout stays unapplied and can be retried',async()=>{
 let expire;
 const f=await fixture('',{setTimeout:callback=>{expire=callback;return 1;},clearTimeout(){}});
 try{
  f.change('Words or phrase','tornado');f.submit();expire();await f.answer();
  assert.equal(resultTitle(f.tree),undefined);assert.match(status(f.tree),/did not answer\. Please try again later/);
  f.click('Retry last search');await f.answer();assert.ok(resultTitle(f.tree));
 }finally{f.h.dispose();}
});


test('only accepted search filters update a reloadable address while preserving collection browsing',async()=>{
 const location={search:'?find=climate&mapped=1',hash:''},writes=[],history={state:{retained:'router'},replaceState(state,_title,url){writes.push({state,url});const u=new URL(url,'https://example.test');location.search=u.search;location.hash=u.hash;}};
 const f=await fixture('',{location,history});try{
  f.change('Words or phrase','dust storm');f.change('From year','1900');f.change('To year','1920');f.submit();
  assert.equal(writes.length,0,'pending searches do not change the reload target');await f.answer();
  const link=new URL(writes.at(-1).url,'https://example.test');
  assert.equal(link.hash,'#archive-text-search');assert.equal(link.searchParams.get('q'),'dust storm');assert.equal(link.searchParams.get('from'),'1900');assert.equal(link.searchParams.get('to'),'1920');
  assert.equal(link.searchParams.get('find'),'climate');assert.equal(link.searchParams.get('mapped'),'1');assert.equal(writes.at(-1).state,history.state);
  f.change('Words or phrase','prairie');assert.equal(writes.length,1,'drafts do not replace the accepted query');
  f.submit();await f.fail();assert.equal(writes.length,1,'failures retain the accepted address');
  f.submit();f.click('Cancel search');await f.answer();assert.equal(writes.length,1,'cancelled late responses cannot rewrite history');
 }finally{f.h.dispose();}
});

function focusFixture(){
 const events=[],body={},outside={},document={body,activeElement:body};
 const result={focus(){events.push('results focus');document.activeElement=result;},scrollIntoView(){events.push('results scroll');}};
 const heading={focus(){events.push('search focus');document.activeElement=heading;},scrollIntoView(){events.push('search scroll');}};
 return {events,document,outside,globals:{document,mount(tree){
  const section=findNode(tree,n=>n.type==='section'&&n.props['aria-labelledby']==='archive-search-title');if(section.props.ref)section.props.ref.current={contains:active=>active!==outside};
  const title=findNode(tree,n=>n.props?.id==='archive-search-title');if(title.props.ref)title.props.ref.current=heading;
  const results=resultTitle(tree);if(results?.props.ref)results.props.ref.current=result;
 }}};
}

test('successful page navigation exposes the new results; failed and cancelled work does not move focus',async()=>{
 const focus=focusFixture(),f=await fixture('',focus.globals);try{
  f.change('Words or phrase','tornado');f.submit();await f.answer();
  assert.deepEqual(focus.events,['results focus','results scroll']);assert.equal(resultTitle(f.tree).props.tabIndex,-1);
  f.click('Next');assert.equal(focus.events.length,2);await f.answer();assert.equal(focus.events.length,4);
  f.click('Next');await f.fail();assert.equal(focus.events.length,4);
  f.submit();f.click('Cancel search');await f.answer();assert.equal(focus.events.length,4);
  f.submit();focus.document.activeElement=focus.outside;await f.answer();assert.equal(focus.events.length,4,'a reader who moved elsewhere keeps focus');
 }finally{f.h.dispose();}
});

test('a linked search exposes its form on arrival without a later background focus jump',async()=>{
 const focus=focusFixture(),f=await fixture('?q=prairie&source=texts',focus.globals);try{
  assert.deepEqual(focus.events,['search focus','search scroll']);await f.answer();assert.equal(focus.events.length,2);
 }finally{f.h.dispose();}
 const collectionFocus=focusFixture(),c=await fixture('?q=prairie&collection=bulk-newspaper-pages',collectionFocus.globals);try{
  assert.deepEqual(collectionFocus.events,[],'an explicit collection deep link remains the destination');
 }finally{c.h.dispose();}
});


test('reusable search links retain the accepted title and safely encode the query',async()=>{
 const f=await fixture();try{
  const query={q:'prairie & "Kansas"',source:'texts',from:'1890',to:'1900',title:'prairie_1900'};
  const u=new URL(f.h.exports.archiveSearchLocation('?find=climate&title=old',query),'https://example.test');
  assert.equal(u.pathname,'/data-library');assert.equal(u.hash,'#archive-text-search');
  for(const [key,value] of Object.entries(query))assert.equal(u.searchParams.get(key),value);
  assert.equal(u.searchParams.get('find'),'climate');
 }finally{f.h.dispose();}
});

test('a stale relay response stays visibly marked through a failed refresh',async()=>{
 const f=await fixture();
 try{
  f.change('Words or phrase','barton county');f.submit();
  const cached=()=>findNode(f.tree,n=>n.props?.id==='archive-results-cached');
  await f.answer({...response(),cache:{state:'stale',at:'2026-11-10T00:00:00Z'}});
  assert.equal(cached()?.props.children,'These are saved results. The archive could not be reached for newer ones.');
  assert.equal(findNode(f.tree,n=>n.props?.['aria-labelledby']==='archive-results-title').props['aria-describedby'],'archive-results-cached');
  f.submit();await f.fail();
  assert.ok(cached(),'the retained result keeps its own cache status');
  f.click('Retry last search');
  await f.answer({...response(),cache:{state:'fresh',at:'2026-11-10T00:02:00Z'}});
  assert.equal(cached(),undefined);
 }finally{f.h.dispose();}
});

test('a title chosen from the results can be cleared without resubmitting it from the previous page',async()=>{
 const f=await fixture('?q=Barton%20County&from=1890');try{
  await f.answer();findNode(f.tree,n=>n.type==='button'&&n.props['aria-pressed']===false).props.onClick();await f.answer();
  assert.equal(f.calls[1].query.title,'sn12345678');
  f.click('Clear filters');assert.equal(f.calls.length,2);
  assert.match(findNode(f.tree,n=>n.props?.id==='archive-result-scope').props.children.join(''),/Synthetic Gazette/);
  f.click('Match exact phrase');
  assert.deepEqual({...f.calls[2].query},{q:'"Barton County"',source:'newspapers',offset:'0',limit:'20',facets:'1'});
  await f.answer(response(1,1));assert.equal(button(f.tree,'Clear filters'),undefined);
 }finally{f.h.dispose();}
});

test('focused results explain filtered misses, page gaps and capped counts even after an outage',async()=>{
 const f=await fixture('?q=Barton%20County&title=sn12345678');try{
  const count=()=>findNode(f.tree,n=>n.props?.id==='archive-result-count')?.props.children;
  await f.answer(response(0,0));assert.match(count(),/No matches/);
  assert.match(resultTitle(f.tree).props['aria-describedby'],/archive-result-count/);
  assert.equal(findNode(f.tree,n=>n.type==='aside'),undefined);
  f.submit();await f.answer(response(0,12));assert.match(count(),/No further matches/);
  f.submit();await f.answer({...response(1,10000),totalCapped:true});assert.match(count(),/10,?000\+ pages/);
  f.submit();await f.fail();assert.match(count(),/10,?000\+ pages/);assert.match(status(f.tree),/unavailable/);
 }finally{f.h.dispose();}
});

test('Barton County recovers the pinned fictional page through the actual SQLite search reader',async t=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {archiveSearch}=await import('../scripts/local-data/texts.mjs');
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec(`
  CREATE TABLE kfm_newspaper_titles(file_id,row_number,lccn,title,place,location_json);
  CREATE TABLE kfm_newspaper_pages(page_rowid INTEGER PRIMARY KEY,lccn,issue_date,edition,sequence,page_url,ocr_text,char_count);
  INSERT INTO kfm_newspaper_titles VALUES
   (1,1,'sn00000001','Prairie Ledger · Fixture','Great Bend, Kansas',null),
   (1,2,'sn00000002','Plains Journal · Fixture','Ellinwood, Kansas',null);
  INSERT INTO kfm_newspaper_pages VALUES
   (1,'sn00000001','1891-01-02',1,3,'https://www.loc.gov/fixture/1','The Barton County fair opens on Monday.',39),
   (2,'sn00000002','1902-10-20',1,4,'https://www.loc.gov/fixture/2','The Barton family came to the county fair.',42);
  CREATE VIRTUAL TABLE kfm_newspaper_pages_fts USING fts5(ocr_text,content='kfm_newspaper_pages',content_rowid='page_rowid');
  INSERT INTO kfm_newspaper_pages_fts(rowid,ocr_text) SELECT page_rowid,ocr_text FROM kfm_newspaper_pages;
 `);
 const f=await fixture('?q=Barton%20County&source=newspapers&from=1900&title=sn00000002');t.after(()=>f.h.dispose());
 const cache=new Map();
 async function read(){
  const result=archiveSearch.run(db,archiveSearch.parse(f.calls.at(-1).query),{cache});
  await f.answer({...result,count:result.rows.length,generatedAt:'2026-12-14T12:00:00Z',source:{notes:'Synthetic in-memory records'}});
  return result.rows.map(row=>row.id);
 }
 assert.deepEqual(await read(),['page:2']);
 f.click('Match exact phrase');assert.deepEqual(await read(),[]);
 assert.match(status(f.tree),/No matches/);
 f.click('Search words in any order');assert.deepEqual(await read(),['page:2']);
 f.click('Match exact phrase');assert.deepEqual(await read(),[]);
 f.click('Clear filters');assert.equal(f.calls.length,4);
 f.submit();assert.deepEqual(await read(),['page:1']);
 assert.equal(findNode(f.tree,n=>n.type==='article').props.children[0].props.children,'Prairie Ledger · Fixture');
 assert.equal(findNode(f.tree,n=>n.type==='a'&&n.props.target==='_blank').props.href,'https://www.loc.gov/fixture/1');
});

test('a facet response cannot put a title back into a newer draft',async()=>{
 const f=await fixture('?q=Barton%20County');try{
  await f.answer();
  findNode(f.tree,n=>n.type==='button'&&n.props['aria-pressed']===false).props.onClick();
  f.change('Words or phrase','Great Bend');await f.answer();
  assert.equal(button(f.tree,'Clear filters'),undefined);
  f.submit();assert.equal(f.calls.at(-1).query.title,undefined);
  assert.equal(f.calls.at(-1).query.q,'Great Bend');
 }finally{f.h.dispose();}
});

test('a filtered miss offers a broader draft while the accepted link still describes the miss',async()=>{
 const f=await fixture('?q=Great%20Bend&from=1900&title=sn12345678');try{
  await f.answer(response(0,0));f.click('Edit without filters');
  assert.equal(f.calls.length,1);assert.equal(field(f.tree,'From year').props.value,'');
  assert.equal(button(f.tree,'Edit without filters'),undefined);
  const link=findNode(f.tree,n=>n.type==='a'&&n.props.children==='Link to this search');
  assert.match(link.props.href,/title=sn12345678/);assert.match(link.props.href,/from=1900/);
  f.submit();assert.equal(f.calls[1].query.q,'Great Bend');
  assert.equal(f.calls[1].query.from,undefined);assert.equal(f.calls[1].query.title,undefined);
 }finally{f.h.dispose();}
});

test('an exact miss can search all words without losing the selected book or years',async t=>{
 const f=await fixture('?q=%22Great+Bend%22&source=texts&title=Book.1&from=1900&to=1910');t.after(()=>f.h.dispose());
 await f.answer(response(0,0,'texts'));
 assert.equal(f.calls.length,1);
 f.click('Search words in any order');
 assert.deepEqual({...f.calls.at(-1).query},{q:'Great Bend',source:'texts',title:'Book.1',from:'1900',to:'1910',offset:'0',limit:'20',facets:'1'});
 await f.fail();assert.equal(resultTitle(f.tree).props.children.join(''),'Results for "Great Bend"');
 f.click('Retry last search');await f.answer(response(1,1,'texts'));
 assert.match(findNode(f.tree,n=>n.props?.id==='archive-result-scope').props.children.join(''),/All words in any order/);
 assert.equal(button(f.tree,'Search words in any order'),undefined);
});

test('phrase recovery skips operators, complex syntax, unknown totals and newer edits',async t=>{
 const f=await fixture();t.after(()=>f.h.dispose());
 for(const q of ['"land OR water"','"salt"','"great bend" AND river','"great bend*"','"a b c d e f g h i"','great bend']){
  f.change('Words or phrase',q);f.submit();await f.answer(response(0,0));
  assert.equal(button(f.tree,'Search words in any order'),undefined,q);
 }
 f.change('Words or phrase','"great bend"');f.submit();await f.answer(response(0,null));
 assert.equal(button(f.tree,'Search words in any order'),undefined);
 f.submit();await f.answer(response(0,0));
 assert.ok(button(f.tree,'Search words in any order'));
 f.change('From year','1901');assert.equal(button(f.tree,'Search words in any order'),undefined);
});

test('annual counts follow the accepted collection, separate undated parts and skip absent years',async t=>{
 const f=await fixture('?q=river&source=texts');t.after(()=>f.h.dispose());
 const result=response(1,10,'texts');
 result.facets={years:[{year:null,hits:3},{year:1891,hits:2},{year:1899,hits:5}],titles:[]};
 await f.answer(result);f.change('Collection','newspapers');
 const table=findNode(f.tree,n=>n.type==='table');
 assert.ok(table);
 assert.equal(findNode(table,n=>n.type==='th'&&n.props.scope==='col'&&n.props.children==='Text parts').props.children,'Text parts');
 assert.deepEqual(Array.from(findNode(table,n=>n.type==='tbody').props.children,row=>row.props.children.map(cell=>cell.props.children).join('=')),['1891=2','1899=5']);
 assert.ok(findNode(f.tree,n=>n.props?.href==='#archive-year-counts'));
 assert.ok(findNode(f.tree,n=>n.type==='p'&&n.props.children?.[0]==='3'&&n.props.children[1].includes('without a recorded year')));
 assert.equal(f.calls.length,1);
});

test('undated-only results have no empty chart or year shortcut',async t=>{
 const f=await fixture('?q=river&source=texts');t.after(()=>f.h.dispose());
 const result=response(1,3,'texts');
 result.facets={years:[{year:null,hits:3}],titles:[]};await f.answer(result);
 assert.equal(findNode(f.tree,n=>n.type==='ol'),undefined);
 assert.equal(findNode(f.tree,n=>n.props?.href==='#archive-year-counts'),undefined);
 assert.ok(findNode(f.tree,n=>n.type==='p'&&n.props.children?.[0]==='3'));
});

test('the archive distinguishes a capped total from all matches counted by year',async t=>{
 const {archiveSearch,TOTAL_CAP}=await import('../scripts/local-data/texts.mjs');
 assert.match(archiveSearch.source.notes,/Year counts include all matching/);
 const f=await fixture('?q=flood');t.after(()=>f.h.dispose());
 const result=response(1,TOTAL_CAP);result.totalCapped=true;
 result.facets={years:[{year:1920,hits:TOTAL_CAP+5}],titles:[]};await f.answer(result);
 assert.ok(findNode(f.tree,n=>n.type==='p'&&String(n.props.children).includes('summary total is capped')));
 assert.ok(findNode(f.tree,n=>n.type==='td'&&n.props.children===(TOTAL_CAP+5).toLocaleString()));
});
