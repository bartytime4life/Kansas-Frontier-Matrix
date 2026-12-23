import test from 'node:test';
import assert from 'node:assert/strict';
import { componentHarness, findNode, settle } from './component-harness.mjs';
const text=n=>n==null||typeof n==='boolean'?'':typeof n!=='object'?String(n):[n.props?.children].flat(Infinity).map(text).join(' ').replace(/\s+/g,' ');
const button=(tree,label)=>findNode(tree,n=>n.type==='button'&&text(n).trim()===label);
const field=(tree,label)=>findNode(tree,n=>n.type==='label'&&n.props.children[0]===label).props.children[1];
const result=tree=>findNode(tree,n=>n.props?.id==='archive-results-title');
const response=(q,total=3)=>({count:1,total,rows:[{id:q,source:'newspapers',title:'Synthetic '+q,snippet:'Synthetic OCR only'}],generatedAt:'2026-12-01T00:00:00Z',source:{notes:'Synthetic test'},facets:{years:[],titles:[]}});
async function fixture(t,{search='',flush=true,historyFails=false}={}){
 const location={search,hash:'#archive-text-search'},window=new EventTarget(),calls=[],writes=[],microtasks=[],timers=new Map(),focus=[];let timerId=0;
 const history={state:{router:'retained'},replaceState(owner,_title,path){assert.equal(owner,this.state);if(historyFails)throw Error('History blocked');writes.push(path);const u=new URL(path,'https://example.test');location.search=u.search;location.hash=u.hash;}};Object.assign(window,{location,history});
 const body={},document={body,activeElement:body},queryInput={focus(){focus.push('input');document.activeElement=queryInput;},scrollIntoView(){}},heading={focus(){focus.push('heading');document.activeElement=heading;},scrollIntoView(){}},results={focus(){focus.push('results');document.activeElement=results;},scrollIntoView(){}};
 const h=await componentHarness('app/data-library/search.tsx',{'../archive-layer-data':{fetchArchive:(dataset,query,signal)=>new Promise((resolve,reject)=>calls.push({dataset,query,signal,resolve,reject}))},'../site-assistant':{PageAssistant:'assistant'},'./library.module.css':{default:{}}},{window,location,history,document,URLSearchParams,queueMicrotask:fn=>microtasks.push(fn),setTimeout(fn,ms){const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id)});t.after(()=>h.dispose());
 const render=()=>{const tree=h.render(h.exports.default,{});field(tree,'Words or phrase').props.ref.current=queryInput;findNode(tree,n=>n.props?.id==='archive-search-title').props.ref.current=heading;findNode(tree,n=>n.type==='section'&&n.props['aria-labelledby']==='archive-search-title').props.ref.current={contains:n=>[queryInput,heading,results].includes(n)};const r=result(tree);if(r)r.props.ref.current=results;h.commit();return tree;};
 const flushTasks=()=>{for(const fn of microtasks.splice(0))fn();};render();if(flush)flushTasks();await settle();render();
 return {h,render,location,history,window,calls,writes,focus,document,queryInput,timers,flush:flushTasks,back(search){location.search=search;window.dispatchEvent(new Event('popstate'));return render();},edit(label,value){field(render(),label).props.onChange({target:{value}});return render();},submit(){findNode(render(),n=>n.type==='form').props.onSubmit({preventDefault(){}});return render();},async answer(index,q,total=3){calls[index].resolve(response(q,total));await settle();return render();}};
}

test('Back restores the whole text query, retires old work, and replays at the first page without writing history or moving focus',async t=>{
 const f=await fixture(t,{search:'?q=tornado&source=newspapers&from=1890&to=1900&title=sn12345678'});assert.equal(f.calls.length,1);const initialFocus=[...f.focus];
 f.back('?q=prairie&source=texts&from=1901&to=1910&title=Prairie.1900');assert.equal(f.calls[0].signal.aborted,true);assert.equal(f.calls.length,2);
 assert.deepEqual({...f.calls[1].query},{q:'prairie',source:'texts',from:'1901',to:'1910',title:'Prairie.1900',facets:'1',limit:'20',offset:'0'});
 assert.equal(field(f.render(),'Words or phrase').props.value,'prairie');assert.equal(field(f.render(),'Collection').props.value,'texts');assert.equal(field(f.render(),'From year').props.value,'1901');
 await f.answer(1,'prairie');await f.answer(0,'obsolete');assert.match(text(result(f.render())),/prairie/);assert.doesNotMatch(text(f.render()),/Synthetic obsolete/);assert.deepEqual(f.writes,[]);assert.deepEqual(f.focus,initialFocus);
});

test('Back to a query-free URL clears text results, retry and old actions without a replacement read',async t=>{
 const f=await fixture(t,{search:'?q=tornado'});await f.answer(0,'tornado');const held=button(f.render(),'Next');f.back('?collection=observations-ahcb-changes&find=county');
 assert.equal(field(f.render(),'Words or phrase').props.value,'');assert.equal(result(f.render()),undefined);assert.equal(button(f.render(),'Retry last search'),undefined);held.props.onClick();assert.equal(f.calls.length,1);
});

test('collection-only history retains text drafts, page position and a still-owned request',async t=>{
 const f=await fixture(t,{search:'?q=tornado&source=newspapers&find=old'});await f.answer(0,'tornado',8);button(f.render(),'Next').props.onClick();f.edit('Words or phrase','UNSENT-DRAFT');
 f.back('?q=tornado&source=newspapers&collection=observations-ahcb-changes&find=new');assert.equal(f.calls.length,2);assert.equal(f.calls[1].signal.aborted,false);assert.equal(field(f.render(),'Words or phrase').props.value,'UNSENT-DRAFT');
 await f.answer(1,'tornado',8);assert.match(text(result(f.render())),/tornado/);assert.equal(f.calls[1].query.offset,'1');assert.deepEqual(f.writes,[]);
});

test('early typing preserves other incoming controls and wins over the queued linked search',async t=>{
 const f=await fixture(t,{search:'?q=old&source=texts&from=1890&to=1900&title=Prairie.1900',flush:false});f.edit('Words or phrase','new question');f.flush();assert.equal(f.calls.length,0);assert.equal(field(f.render(),'Words or phrase').props.value,'new question');assert.equal(field(f.render(),'Collection').props.value,'texts');assert.equal(field(f.render(),'From year').props.value,'1890');
 f.submit();assert.equal(f.calls.length,1);assert.equal(f.calls[0].query.q,'new question');assert.equal(f.calls[0].query.title,'Prairie.1900');
});

test('a submission before linked restoration uses the incoming controls and does not start a second background search',async t=>{
 const f=await fixture(t,{search:'?q=prairie&source=texts&from=1900',flush:false});f.submit();assert.equal(f.calls.length,1);assert.equal(f.calls[0].query.source,'texts');assert.equal(f.calls[0].query.from,'1900');f.flush();assert.equal(f.calls.length,1);
});

test('timeout releases the form and retry before an abort-ignoring transport settles',async t=>{
 const f=await fixture(t,{search:'?q=tornado'}),timer=[...f.timers.values()].find(x=>x.ms===25000);timer.fn();assert.equal(f.calls[0].signal.aborted,true);assert.equal(button(f.render(),'Search').props.disabled,false);assert.ok(button(f.render(),'Retry last search'));
 button(f.render(),'Retry last search').props.onClick();assert.equal(f.calls.length,2);await f.answer(1,'current');await f.answer(0,'obsolete');assert.match(text(f.render()),/Synthetic current/);assert.doesNotMatch(text(f.render()),/Synthetic obsolete/);
});

test('restored visits reject an earlier retry or cancel even after returning to the same query',async t=>{
 const f=await fixture(t,{search:'?q=tornado'}),heldCancel=button(f.render(),'Cancel search');f.back('?q=prairie');f.back('?q=tornado');assert.equal(f.calls.length,3);heldCancel.props.onClick();assert.equal(f.calls[2].signal.aborted,false);
 f.calls[2].reject(Error('Synthetic failure'));await settle();const heldRetry=button(f.render(),'Retry last search');f.back('?q=weather');f.back('?q=tornado');heldRetry.props.onClick();assert.equal(f.calls.length,5);
});

test('newer typing keeps focus when the previously submitted query finishes',async t=>{
 const f=await fixture(t);f.edit('Words or phrase','tornado');f.submit();f.document.activeElement=f.queryInput;f.edit('Words or phrase','prairie');await f.answer(0,'tornado');assert.match(text(result(f.render())),/tornado/);assert.equal(field(f.render(),'Words or phrase').props.value,'prairie');assert.equal(f.document.activeElement,f.queryInput);assert.equal(f.focus.includes('results'),false);
});

test('repeated own URL fields cannot auto-run an ambiguous search and queued restore is retired on unmount',async t=>{
 const f=await fixture(t,{search:'?q=tornado&q=prairie&source=texts'});assert.equal(f.calls.length,0);assert.match(text(f.render()),/repeat|more than one/i);
 const g=await fixture(t,{search:'?q=prairie',flush:false});g.h.dispose();g.flush();g.back('?q=tornado');assert.equal(g.calls.length,0);
});

test('a metadata history move retires the pending result focus and address write while keeping its read',async t=>{
 const f=await fixture(t,{search:'?q=tornado'});await f.answer(0,'tornado');button(f.render(),'Next').props.onClick();const before=[...f.focus];f.location.hash='#collections';f.back('?q=tornado&collection=observations-ahcb-changes');await f.answer(1,'tornado');
 assert.equal(f.calls.length,2);assert.equal(f.calls[1].signal.aborted,false);assert.deepEqual(f.focus,before);assert.deepEqual(f.writes,[]);assert.equal(f.location.hash,'#collections');
});

test('an old timeout cannot cancel a restored query and invalid restored years do not retain old results',async t=>{
 const f=await fixture(t,{search:'?q=tornado'}),timer=[...f.timers.values()].find(x=>x.ms===25000);f.back('?q=prairie');timer.fn();assert.equal(f.calls[1].signal.aborted,false);await f.answer(1,'prairie');
 f.back('?q=weather&from=2000&to=1900');assert.equal(f.calls.length,2);assert.equal(result(f.render()),undefined);assert.match(text(findNode(f.render(),n=>n.props?.role==='alert')),/From year/);f.edit('To year','2010');f.submit();assert.equal(f.calls[2].query.to,'2010');
});

test('failed history writes leave search usable and later Back still restores the actual URL query',async t=>{
 const f=await fixture(t,{search:'?q=tornado',historyFails:true});await f.answer(0,'tornado');f.edit('Words or phrase','prairie');f.submit();await f.answer(1,'prairie');assert.match(text(result(f.render())),/prairie/);assert.equal(f.location.search,'?q=tornado');
 f.back('?q=tornado');assert.equal(f.calls.length,3);await f.answer(2,'tornado');assert.match(text(result(f.render())),/tornado/);assert.equal(field(f.render(),'Words or phrase').props.value,'tornado');
});

test('URL decoding keeps the existing query limit and source-specific title rules and refuses repeated filters',async t=>{
 const f=await fixture(t),read=f.h.exports.readArchiveSearchSelection;
 assert.equal(read('?q='+encodeURIComponent('x'.repeat(220))).query.q.length,200);
 assert.equal(read('?q=rain&source=newspapers&title=SN12345678').query.title,'sn12345678');assert.equal(read('?q=rain&source=texts&title=Prairie.1900').query.title,'Prairie.1900');assert.equal(read('?q=rain&source=texts&title=%00bad').query.title,'');
 for(const key of ['q','source','from','to','title'])assert.equal(read('?q=rain&'+key+'=a&'+key+'=b').ambiguous,true,key);
});

test('an explicit collection focus keeps its destination when an earlier text read finishes',async t=>{
 const f=await fixture(t,{search:'?q=tornado'});await f.answer(0,'tornado');f.submit();f.document.activeElement={collectionHeading:true};f.location.search='?q=tornado&collection=observations-ahcb-changes';f.location.hash='#collections';const focus=[...f.focus];await f.answer(1,'tornado');
 assert.ok(result(f.render()));assert.deepEqual(f.writes,[]);assert.equal(f.location.hash,'#collections');assert.deepEqual(f.focus,focus);
});

test('recovering an ambiguous link cannot silently retain its hidden title filter, including before queued restoration',async t=>{
 for(const flush of [true,false]){
  const f=await fixture(t,{search:'?q=tornado&q=prairie&source=texts&from=1890&to=1900&title=Prairie.1900',flush});
  assert.equal(f.calls.length,0);f.edit('Words or phrase','reviewed terms');f.flush();f.submit();
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].query.q,'reviewed terms');assert.equal(f.calls[0].query.source,'texts');assert.equal(f.calls[0].query.from,'1890');assert.equal(f.calls[0].query.title,undefined);
 }
});

test('retry describes the failed query and retains its filters after unsent form edits',async t=>{
 const f=await fixture(t,{search:'?q=prairie&source=texts&from=1890&to=1900&title=Prairie.1900'});f.calls[0].reject(Error('Synthetic unavailable'));await settle();
 f.edit('Words or phrase','tornado');f.edit('Collection','newspapers');f.edit('From year','1920');
 const summary=findNode(f.render(),n=>n.props?.id==='archive-retry-summary');assert.match(text(summary),/"prairie".*Archive texts.*1890–1900.*Title: Prairie\.1900/);assert.doesNotMatch(text(summary),/tornado|1920/);assert.match(text(summary),/Unsent form edits are not included/);
 const retry=button(f.render(),'Retry last search');assert.equal(retry.props['aria-describedby'],'archive-retry-summary');retry.props.onClick();
 assert.deepEqual({...f.calls[1].query},{q:'prairie',source:'texts',from:'1890',to:'1900',title:'Prairie.1900',facets:'1',limit:'20',offset:'0'});
});

test('a held exact-phrase action cannot move focus or search after a different history visit',async t=>{
 const f=await fixture(t,{search:'?q=barton+county'});await f.answer(0,'barton county');const held=button(f.render(),'Match exact phrase');
 f.back('?q=prairie');f.document.activeElement={otherReadingRegion:true};const before=[...f.focus],active=f.document.activeElement;held.props.onClick();
 assert.equal(f.calls.length,2);assert.equal(f.document.activeElement,active);assert.deepEqual(f.focus,before);assert.equal(field(f.render(),'Words or phrase').props.value,'prairie');
});

test('an unavailable linked search exposes its title and lets the reader clear filters without changing the retry or collection',async t=>{
 const f=await fixture(t,{search:'?q=Barton%20County&source=texts&title=Prairie.1900&from=1890&to=1900&find=river&mapped=1'});
 f.calls[0].reject(Error('Synthetic outage'));await settle();
 const scope=findNode(f.render(),n=>n.props?.id==='archive-draft-filters');
 assert.match(text(scope),/Prairie\.1900/);
 f.edit('Words or phrase','Great Bend');
 button(f.render(),'Clear filters').props.onClick();
 assert.equal(f.document.activeElement,f.queryInput);
 assert.equal(f.calls.length,1);assert.deepEqual(f.writes,[]);
 assert.equal(field(f.render(),'From year').props.value,'');assert.equal(field(f.render(),'To year').props.value,'');
 assert.match(text(findNode(f.render(),n=>n.props?.id==='archive-retry-summary')),/Prairie\.1900/);
 f.submit();
 assert.deepEqual({...f.calls[1].query},{source:'texts',q:'Great Bend',facets:'1',offset:'0',limit:'20'});
 await f.answer(1,'Great Bend');
 const params=new URLSearchParams(f.location.search);
 assert.equal(params.get('find'),'river');assert.equal(params.get('mapped'),'1');
 for(const key of ['title','from','to'])assert.equal(params.has(key),false);
});

test('a previous visit cannot clear the current filters or move focus',async t=>{
 const f=await fixture(t,{search:'?q=ice&from=1890'});await f.answer(0,'ice');
 const clear=button(f.render(),'Clear filters').props.onClick;
 f.back('?q=rain&from=1930');const focus=[...f.focus];clear();
 assert.deepEqual(f.focus,focus);assert.equal(field(f.render(),'From year').props.value,'1930');assert.equal(f.calls.length,2);
});
