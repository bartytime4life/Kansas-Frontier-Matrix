import test from 'node:test';
import assert from 'node:assert/strict';
import { modelUrl } from '../scripts/lib/typescript-model.mjs';
import { componentHarness, findNode, settle } from './component-harness.mjs';
const library=await import(await modelUrl('app/recovered-collections.ts')),model=await import(await modelUrl('app/data-library/collection-browser.ts'));
const first=library.RECOVERED_COLLECTIONS.find(c=>c.geometry),second=library.RECOVERED_COLLECTIONS.find(c=>!c.geometry);
const css={default:new Proxy({},{get:(_target,key)=>String(key)})};
const text=node=>node==null||typeof node==='boolean'?'':typeof node!=='object'?String(node):[node.props?.children].flat(Infinity).map(text).join(' ').replace(/\s+/g,' ');
const input=tree=>findNode(tree,n=>n.type==='input'&&n.props.type==='search');
const mapped=tree=>findNode(tree,n=>n.type==='input'&&n.props.type==='checkbox');
const button=(tree,label)=>findNode(tree,n=>n.type==='button'&&text(n).trim()===label);
const collectionTitle=tree=>text(findNode(findNode(tree,n=>n.props?.['aria-label']==='Collection records'),n=>n.type==='h2'));
const answer=collection=>({dataset:`recovered-${collection.database}`,collection:collection.id,total:1,count:1,rows:[{id:'synthetic-'+collection.id,values:{name:'Synthetic retained record'}}],hasMore:false,nextCursor:null,generatedAt:'2026-12-01T00:00:00Z',source:{provider:'Synthetic fixture',notes:'No provider read',coverage:'Synthetic only'}});
async function fixture(t,{search='',startup=true,historyFails=false}={}){
 const calls=[],timers=new Map(),updates=[],focus=[],location={search,hash:'#collections'},window=new EventTarget();let nextTimer=0;
 const history={state:{router:'keep'},replaceState(owner,_title,path){assert.equal(owner,this.state);if(historyFails)throw Error('History blocked');updates.push(path);const url=new URL(path,'https://example.test');location.search=url.search;location.hash=url.hash;}};Object.assign(window,{location,history});
 const h=await componentHarness('app/data-library/library.tsx',{'next/link':{default:'a'},'../recovered-collections':library,'../archive-layer-data':{rowLabel:row=>row.values.name,textValue:String,fetchArchive:(dataset,query,signal)=>new Promise((resolve,reject)=>calls.push({dataset,query,signal,resolve,reject}))},'./search':{default:'archive-search'},'./freshness':{fetchCatalogFreshness:async()=>null,freshnessLine:()=>'',loadedThrough:()=>null},'./library.module.css':css,'./collection-browser.module.css':css,'../collection-metadata-panel':{default:'metadata'},'../collection-metadata':{labUrl:()=>'/data-lab'},'./collection-browser':model,'./scroll-boundary':{bindCollectionScrollBoundary(){}}},{window,location,history,URLSearchParams,setTimeout(fn,ms){const id=++nextTimer;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id)});t.after(()=>h.dispose());
 const render=()=>{const tree=h.render(h.exports.default,{});input(tree).props.ref.current={focus:()=>focus.push('finder')};const heading=findNode(tree,n=>n.type==='h2'&&n.props.className==='heading');if(heading)heading.props.ref.current={focus:()=>focus.push(heading.props.children),scrollIntoView(){}};findNode(tree,n=>n.props?.id==='archive-comparison-heading').props.ref.current={focus:()=>focus.push('comparison')};h.commit();return tree;};
 const flush=()=>{for(const[id,timer]of timers)if(timer.ms===0){timers.delete(id);timer.fn();}};
 render();if(startup)flush();await settle();render();
 return {h,render,calls,updates,focus,location,history,window,flush,timers,back(search){location.search=search;window.dispatchEvent(new Event('popstate'));return render();},choose(collection){findNode(render(),n=>n.type==='button'&&findNode(n,c=>c.type==='strong'&&c.props.children===collection.title)).props.onClick();return render();}};
}

test('the collection URL reader validates one explicit identity and bounded filters independently of text-search state',()=>{
 assert.deepEqual(model.readCollectionSelection(`?collection=${first.id}&find=+Wélls+&mapped=1&q=PRIVATE-OCR`,library.RECOVERED_COLLECTIONS),{id:first.id,find:' Wélls ',mappedOnly:true});
 for(const query of [`?collection=unknown`,`?collection=${first.id}&collection=${second.id}`,'?collection='])assert.equal(model.readCollectionSelection(query,library.RECOVERED_COLLECTIONS).id,'');
 assert.deepEqual(model.readCollectionSelection('?find=x&find=y&mapped=1&mapped=1',library.RECOVERED_COLLECTIONS),{id:'',find:'',mappedOnly:false});
 assert.equal(model.readCollectionSelection('?find='+encodeURIComponent('x\u0000'+ 'z'.repeat(100)),library.RECOVERED_COLLECTIONS).find,'x'+'z'.repeat(79));
 const cleared=new URL(model.collectionLocation(`?collection=${first.id}&q=dust&source=texts&from=1890`,'#collections','','',false),'https://example.test');assert.equal(cleared.searchParams.has('collection'),false);assert.equal(cleared.searchParams.get('q'),'dust');
});

test('Back and Forward restore collection and filters without writing history, reading records or taking focus',async t=>{
 const f=await fixture(t,{search:`?collection=${first.id}&find=first&mapped=1`});assert.equal(collectionTitle(f.render()),first.title);
 const beforeFocus=[...f.focus];let tree=f.back(`?collection=${second.id}&find=second`);assert.equal(collectionTitle(tree),second.title);assert.equal(input(tree).props.value,'second');assert.equal(mapped(tree).props.checked,false);
 tree=f.back(`?collection=${first.id}&mapped=1`);assert.equal(collectionTitle(tree),first.title);assert.equal(input(tree).props.value,'');assert.equal(mapped(tree).props.checked,true);
 assert.equal(f.calls.length,0);assert.deepEqual(f.updates,[]);assert.deepEqual(f.focus,beforeFocus);
});

test('restoring a different or absent collection retires a read and held old callbacks cannot start it again',async t=>{
 const f=await fixture(t,{search:`?collection=${first.id}`}),held=button(f.render(),'Read first page');held.props.onClick();assert.equal(f.calls.length,1);
 f.back(`?collection=${second.id}`);assert.equal(f.calls[0].signal.aborted,true);held.props.onClick();assert.equal(f.calls.length,1,'the old rendered action has lost ownership');
 f.calls[0].resolve(answer(first));await settle();assert.equal(collectionTitle(f.render()),second.title);assert.equal(button(f.render(),'Download this page · JSON'),undefined);
 button(f.render(),'Read first page').props.onClick();assert.equal(f.calls.length,2);f.back('?find=no-selection');assert.equal(f.calls[1].signal.aborted,true);f.calls[1].reject(Error('Late old failure'));await settle();
 assert.equal(collectionTitle(f.render()),'Every collection has a place here');assert.doesNotMatch(text(f.render()),/Late old failure/);assert.equal(f.calls.length,2);
});

test('filter-only history retains a valid loaded page, map selection and source-bound pinned records',async t=>{
 const f=await fixture(t,{search:`?collection=${first.id}`});button(f.render(),'Read first page').props.onClick();f.calls[0].resolve(answer(first));await settle();
 button(f.render(),'Add to map selection').props.onClick();button(f.render(),'Pin for comparison').props.onClick();
 const tree=f.back(`?collection=${first.id}&find=no-catalog-match&mapped=1`);assert.equal(input(tree).props.value,'no-catalog-match');assert.ok(button(tree,'Download this page · JSON'));assert.match(text(tree),/1 record pinned|1 of 4 records|1 records pinned/);assert.match(text(tree),/collection selected/);assert.equal(f.calls.length,1);
 f.back(`?collection=${second.id}`);assert.equal(button(f.render(),'Download this page · JSON'),undefined);assert.match(text(f.render()),/Synthetic retained record/,'pinned record snapshot remains separate from the newly selected collection');
});

test('early filter edits preserve the incoming collection and other filter before startup restoration settles',async t=>{
 const f=await fixture(t,{search:`?collection=${first.id}&find=old&mapped=1&q=dust&source=texts&from=1890`,startup:false});input(f.render()).props.onChange({target:{value:'new question'}});f.flush();const tree=f.render();
 assert.equal(collectionTitle(tree),first.title);assert.equal(input(tree).props.value,'new question');assert.equal(mapped(tree).props.checked,true);assert.equal(f.calls.length,0);
 const params=new URLSearchParams(f.location.search);assert.equal(params.get('q'),'dust');assert.equal(params.get('source'),'texts');assert.equal(params.get('from'),'1890');assert.equal(f.location.hash,'#collections');
});

test('early deliberate collection choices preserve incoming filters and retain heading focus',async t=>{
 const f=await fixture(t,{search:`?collection=${first.id}&find=County&mapped=1`,startup:false});f.choose(second);f.flush();const tree=f.render();
 assert.equal(collectionTitle(tree),second.title);assert.equal(input(tree).props.value,'County');assert.equal(mapped(tree).props.checked,true);assert.equal(f.calls.length,0);assert.deepEqual(f.focus,[second.title]);
});

test('blocked history writes leave early edits and later restoration usable',async t=>{
 const f=await fixture(t,{search:`?collection=${first.id}&mapped=1`,startup:false,historyFails:true});input(f.render()).props.onChange({target:{value:'new'}});f.flush();assert.equal(input(f.render()).props.value,'new');assert.equal(mapped(f.render()).props.checked,true);
 f.back(`?collection=${second.id}&find=restored`);assert.equal(collectionTitle(f.render()),second.title);assert.equal(input(f.render()).props.value,'restored');assert.equal(f.calls.length,0);
});

test('a queued startup restore cannot mutate a disposed collection browser',async t=>{
 const f=await fixture(t,{search:`?collection=${first.id}`,startup:false}),timer=[...f.timers.values()].find(t=>t.ms===0),before=text(f.render());f.h.dispose();timer.fn();assert.equal(text(f.render()),before);f.back(`?collection=${second.id}`);assert.equal(text(f.render()),before);assert.equal(f.calls.length,0);
});

test('returning to the same collection cannot revive an old retry cursor or a retired request',async t=>{
 const f=await fixture(t,{search:`?collection=${first.id}`});button(f.render(),'Read first page').props.onClick();f.calls[0].resolve({...answer(first),hasMore:true,nextCursor:'old-page-cursor'});await settle();
 button(f.render(),'Next records').props.onClick();button(f.render(),'Cancel read').props.onClick();const heldRetry=button(f.render(),'Retry page');assert.ok(heldRetry);
 f.back(`?collection=${second.id}`);f.back(`?collection=${first.id}`);heldRetry.props.onClick();assert.equal(f.calls.length,2,'an earlier visit cannot start a cursor read in a later visit to the same ID');
 f.calls[1].resolve(answer(first));await settle();assert.equal(button(f.render(),'Download this page · JSON'),undefined);
 button(f.render(),'Read first page').props.onClick();assert.equal(f.calls.length,3);assert.equal(f.calls[2].query.after,undefined);f.calls[2].resolve(answer(first));await settle();assert.ok(button(f.render(),'Download this page · JSON'));
});

test('a filter-only restoration keeps a still-owned pending read for the same collection',async t=>{
 const f=await fixture(t,{search:`?collection=${first.id}`});button(f.render(),'Read first page').props.onClick();f.back(`?collection=${first.id}&find=changed`);
 assert.equal(f.calls[0].signal.aborted,false);assert.equal(f.calls.length,1);f.calls[0].resolve(answer(first));await settle();assert.equal(input(f.render()).props.value,'changed');assert.ok(button(f.render(),'Download this page · JSON'));
});

test('a newer passive restoration cancels a not-yet-committed deliberate focus move',async t=>{
 const f=await fixture(t);findNode(f.render(),n=>n.type==='button'&&findNode(n,c=>c.type==='strong'&&c.props.children===first.title)).props.onClick();f.back(`?collection=${second.id}`);
 assert.equal(collectionTitle(f.render()),second.title);assert.deepEqual(f.focus,[]);assert.equal(f.calls.length,0);
});
