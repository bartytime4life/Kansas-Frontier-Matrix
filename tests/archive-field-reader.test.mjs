import test from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {componentHarness,findNode,settle} from './component-harness.mjs';
import {modelUrl} from '../scripts/lib/typescript-model.mjs';
const archive=await import(await modelUrl('app/archive-layer-data.ts'));
const text=n=>n==null||typeof n==='boolean'?'':typeof n!=='object'?String(n):[n.props?.children].flat(Infinity).map(text).join(' ').replace(/\s+/g,' ');
const button=(tree,label)=>findNode(tree,n=>n.type==='button'&&text(n).trim()===label);
const body=(start=0,characters=70000)=>({format:'kfm-local-data-v1',dataset:'recovered-bulk',collection:'bulk-newspaper-pages',total:null,count:1,rows:[{id:'[1,2]',values:{text:'x'.repeat(Math.min(32768,Math.max(0,characters-start)))}}],hasMore:false,nextCursor:null,fieldChunk:{field:'text',start,characters,nextStart:start+32768<characters?start+32768:null},generatedAt:'2026-12-01T12:00:00Z',source:{provider:'Synthetic archive',notes:'Synthetic only',coverage:'One test field'},cache:{state:'stale',at:'2026-11-30T00:00:00Z'}});
const digest=(algorithm,bytes)=>createHash(algorithm).update(bytes).digest().buffer;
async function fixture(t,hash=digest){
 const calls=[],timers=new Map();let nextTimer=0;
 const h=await componentHarness('app/data-library/library.tsx',{'next/link':{default:'a'},'../recovered-collections':{},'../archive-layer-data':{textValue:String,fetchArchive:(dataset,query,signal)=>new Promise((resolve,reject)=>calls.push({dataset,query,signal,resolve,reject}))},'./search':{},'./freshness':{},'./library.module.css':{default:{}},'../collection-metadata-panel':{},'../collection-metadata':{},'./collection-browser':{},'./collection-browser.module.css':{default:{}},'./scroll-boundary':{}},{TextEncoder,crypto:{subtle:{digest:hash}},setTimeout(fn,ms){const id=++nextTimer;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id)},'\nexport {RecordField};');t.after(()=>h.dispose());
 let props={value:{longField:true,preview:'Synthetic preview'},id:'bulk-newspaper-pages',database:'bulk',record:'[1,2]',field:'text',revision:{edition:1}};
 const render=()=>{const tree=h.render(h.exports.RecordField,props);h.commit();return tree;};render();
 return {h,calls,timers,render,change(patch){props={...props,...patch};return render();},click(label){const b=button(render(),label);assert.ok(b,label);b.props.onClick();return render();},async finish(index,value){calls[index].resolve(value);await settle();return render();},async fail(index){calls[index].reject(Error('Synthetic failure'));await settle();return render();}};
}
test('a refreshed record response clears its earlier part and retires pending work even when record identity is unchanged',async t=>{
 const f=await fixture(t);f.click('Open full field');await f.finish(0,body());f.click('Next part');const held=button(f.render(),'Next part');
 let tree=f.change({revision:{edition:2}});assert.equal(f.calls[1].signal.aborted,true);assert.equal(findNode(tree,n=>n.type==='pre'),undefined);held.props.onClick();assert.equal(f.calls.length,2);
 await f.finish(1,body(32768));assert.equal(findNode(f.render(),n=>n.type==='pre'),undefined);f.click('Open full field');assert.equal(f.calls[2].query.start,'0');
});
test('a changed preview or record hides old text and A-B-A cannot revive an earlier action',async t=>{
 const f=await fixture(t);f.click('Open full field');await f.finish(0,body());const held=button(f.render(),'Next part');
 f.change({record:'[3,4]'});f.change({record:'[1,2]'});held.props.onClick();assert.equal(f.calls.length,1);assert.equal(findNode(f.render(),n=>n.type==='pre'),undefined);
 f.click('Open full field');await f.finish(1,body());f.change({value:{longField:true,preview:'Changed source preview'}});assert.equal(findNode(f.render(),n=>n.type==='pre'),undefined);
});
test('Previous and explicit Retry use the displayed source and exact failed part without collecting prior parts',async t=>{
 const f=await fixture(t);f.click('Open full field');await f.finish(0,body());f.click('Next part');await f.finish(1,body(32768));f.click('Next part');await f.finish(2,body(65536));
 f.click('Previous part');assert.equal(f.calls[3].query.start,'32768');await f.fail(3);assert.equal(findNode(f.render(),n=>n.type==='pre').props.children.length,4464);
 f.click('Retry part');assert.equal(f.calls[4].query.start,'32768');assert.equal(f.calls[4].query.record,'[1,2]');await f.finish(4,body(32768));assert.equal(findNode(f.render(),n=>n.type==='pre').props.children.length,32768);
 assert.equal(f.calls.every(c=>c.dataset==='recovered-bulk'&&c.query.collection==='bulk-newspaper-pages'&&c.query.field==='text'),true);
});
test('Cancel releases a pending part, retains labelled previous text and enables an exact retry before transport settles',async t=>{
 const f=await fixture(t);f.click('Open full field');await f.finish(0,body());f.click('Next part');f.click('Cancel field read');assert.equal(f.calls[1].signal.aborted,true);assert.ok(findNode(f.render(),n=>n.type==='pre'));
 assert.match(text(f.render()),/previous|earlier/i);f.click('Retry part');assert.equal(f.calls[2].query.start,'32768');await f.finish(2,body(32768));await f.finish(1,body(32768));assert.match(text(f.render()),/Characters 32769/);
});
test('field text retains retrieval/cache context and states that one part is not the full field or an immutable snapshot',async t=>{
 const f=await fixture(t);f.click('Open full field');await f.finish(0,body());const value=text(f.render());assert.match(value,/Synthetic archive/);assert.match(value,/2026-12-01T12:00:00Z/);assert.match(value,/not observation time/i);assert.match(value,/stale/);assert.match(value,/one part|part at a time/i);assert.match(value,/snapshot|change between/i);
});
test('a timeout retires its timer and a held cancel cannot cancel the retry of a refreshed field',async t=>{
 const f=await fixture(t);f.click('Open full field');const timer=[...f.timers.values()].find(t=>t.ms===25000);const held=button(f.render(),'Cancel field read');assert.ok(held);timer.fn();assert.equal(f.calls[0].signal.aborted,true);
 f.change({revision:{edition:2}});f.click('Open full field');held.props.onClick();timer.fn();assert.equal(f.calls[1].signal.aborted,false);await f.finish(0,body());assert.equal(findNode(f.render(),n=>n.type==='pre'),undefined);
});
test('the real response boundary binds a field to the requested record and coherent Unicode character range',async()=>{
 const get=(value,query={})=>archive.fetchArchive('recovered-bulk',{collection:'bulk-newspaper-pages',record:'[1,2]',field:'text',start:'0',...query},new AbortController().signal,async()=>Response.json(value));
 assert.equal((await get(body())).fieldChunk.start,0);
 const unicode=body(0,32769);unicode.rows[0].values.text='🌻'.repeat(32768);assert.equal((await get(unicode)).fieldChunk.nextStart,32768);
 for(const patch of [
  b=>{b.rows[0].id='[9,9]';},b=>{b.fieldChunk.characters=-1;},b=>{b.fieldChunk.nextStart=null;},b=>{b.rows[0].values.text='short';},b=>{b.rows.push(structuredClone(b.rows[0]));b.count=2;},b=>{b.rows[0].values.text={longField:true,preview:'not full text'};},b=>{b.rows[0].values={other:'wrong field'};}
 ]){const b=body();patch(b);await assert.rejects(get(b));}
});
test('shortened or missing fields retain the last successful labelled part without an inverted range',async t=>{
 const f=await fixture(t);f.click('Open full field');await f.finish(0,body());f.click('Next part');await f.finish(1,body(32768,20));
 assert.equal(findNode(f.render(),n=>n.type==='pre').props.children.length,32768);assert.match(text(f.render()),/Field unavailable/);assert.doesNotMatch(text(f.render()),/Characters 32769–20/);
 f.click('Retry part');const missing=body(32768,0);missing.rows=[];missing.count=0;await f.finish(2,missing);assert.equal(findNode(f.render(),n=>n.type==='pre').props.children.length,32768);assert.match(text(f.render()),/previous successful part/);
});
test('switching a long field to an ordinary zero retires its request without replacing zero or updating after unmount',async t=>{
 const f=await fixture(t);f.click('Open full field');f.change({value:0});assert.equal(f.calls[0].signal.aborted,true);await f.finish(0,body());assert.equal(text(f.render()),'0');assert.equal(button(f.render(),'Open full field'),undefined);
 const g=await fixture(t);g.click('Open full field');g.h.dispose();await g.fail(0);assert.match(text(g.render()),/Loading field/);assert.doesNotMatch(text(g.render()),/Field unavailable/);assert.equal(g.timers.size,0);
});
test('field contracts accept equivalent tuple whitespace but refuse changed primitive types, offsets and cursors',async()=>{
 const get=(value,query={})=>archive.fetchArchive('recovered-bulk',{collection:'bulk-newspaper-pages',record:'[ 1, 2 ]',field:'text',start:'0',...query},new AbortController().signal,async()=>Response.json(value));
 assert.equal((await get(body())).rows[0].id,'[1,2]');
 for(const [change,query]of [
  [b=>{b.rows[0].id='["1",2]';},{}],[b=>{b.fieldChunk.start=1;},{}],[b=>{b.fieldChunk.field='other';},{}],[b=>{b.hasMore=true;b.nextCursor='unexpected';},{}],[b=>{b.rows[0].id='{}';},{record:'{}'}],[b=>{b.fieldChunk.start=-1;},{start:'-1'}]
 ]){const b=body();change(b);await assert.rejects(get(b,query));}
});

test('a valid part with a changed length cannot silently replace the displayed text or its source',async t=>{
 const f=await fixture(t);f.click('Open full field');await f.finish(0,body());
 const checked=async(start,characters)=>{
  const result=body(start,characters);result.source.provider='Changed response';
  return archive.fetchArchive('recovered-bulk',{collection:result.collection,field:'text',record:'[1,2]',start:String(start)},new AbortController().signal,async()=>Response.json(result));
 };
 f.click('Next part');let tree=await f.finish(1,await checked(32768,80000));
 assert.match(text(tree),/length changed/i);assert.match(text(tree),/Characters 1 – 32768 of 70000/);
 assert.match(text(tree),/Synthetic archive/);assert.doesNotMatch(text(tree),/Changed response/);
 f.click('Retry part');assert.equal(f.calls[2].query.start,'32768');
 tree=await f.finish(2,await checked(32768,50000));
 assert.match(text(tree),/length changed/i);assert.equal(f.calls.length,3);
 f.click('Open full field');assert.equal(f.calls[3].query.start,'0');
 tree=await f.finish(3,await checked(0,50000));
 assert.match(text(tree),/Characters 1 – 32768 of 50000/);assert.match(text(tree),/Changed response/);
 assert.equal(button(tree,'Retry part'),undefined);
});

test('Previous returning to offset zero still checks length and only accepted parts reset scrolling',async t=>{
 const f=await fixture(t);f.click('Open full field');let tree=await f.finish(0,body());
 const scroller={scrollTop:500,scrollLeft:9};
 findNode(tree,n=>n.type==='pre').props.ref.current=scroller;
 f.click('Next part');tree=await f.finish(1,body(32768));
 assert.equal(scroller.scrollTop,0);assert.equal(scroller.scrollLeft,0);
 scroller.scrollTop=350;
 f.click('Previous part');tree=await f.finish(2,body(0,65000));
 assert.match(text(tree),/length changed/i);assert.match(text(tree),/Characters 32769 – 65536 of 70000/);
 assert.equal(scroller.scrollTop,350);
 f.click('Retry part');assert.equal(f.calls[3].query.start,'0');
 tree=await f.finish(3,body());assert.equal(scroller.scrollTop,0);
 assert.match(text(tree),/Characters 1 – 32768 of 70000/);
});

test('a same-length change on return keeps the later text and source until explicit restart',async t=>{
 const f=await fixture(t);
 const edited=()=>{const b=body();b.rows[0].values.text='y'+'x'.repeat(32767);b.source.provider='Revised fixture';return b;};
 f.click('Open full field');await f.finish(0,body());f.click('Next part');await f.finish(1,body(32768));
 f.click('Previous part');let tree=await f.finish(2,edited());
 assert.match(text(tree),/text changed/i);assert.doesNotMatch(text(tree),/Revised fixture/);
 assert.match(text(tree),/Characters 32769 – 65536/);
 f.click('Retry part');tree=await f.finish(3,edited());assert.match(text(tree),/text changed/i);
 f.click('Open full field');tree=await f.finish(4,edited());assert.match(text(tree),/Revised fixture/);
 f.click('Next part');await f.finish(5,body(32768));f.click('Previous part');tree=await f.finish(6,edited());
 assert.equal(button(tree,'Retry part'),undefined);assert.equal(f.calls.length,7);
});

test('a retired digest cannot populate the next visit or replace a retry',async t=>{
 let release;
 const f=await fixture(t,()=>new Promise(resolve=>{release=resolve;}));
 f.click('Open full field');await f.finish(0,body());
 assert.ok(button(f.render(),'Cancel field read'));
 f.click('Cancel field read');release(new ArrayBuffer(32));await settle();
 assert.equal(findNode(f.render(),n=>n.type==='pre'),undefined);
 f.click('Retry part');await f.finish(1,body());f.change({revision:{edition:2}});
 release(new ArrayBuffer(32));await settle();
 assert.equal(findNode(f.render(),n=>n.type==='pre'),undefined);
});

test('a failed recheck retains the last part and a new visit clears earlier fingerprints',async t=>{
 let fail=false;
 const f=await fixture(t,(...args)=>{if(fail)throw Error('Unavailable');return digest(...args);});
 f.click('Open full field');await f.finish(0,body());f.click('Next part');await f.finish(1,body(32768));
 fail=true;f.click('Previous part');let tree=await f.finish(2,body());
 assert.match(text(tree),/could not compare/i);assert.match(text(tree),/Characters 32769 – 65536/);
 f.change({revision:{edition:2}});f.click('Open full field');tree=await f.finish(3,body());
 assert.match(text(tree),/comparison unavailable/i);assert.ok(findNode(tree,n=>n.type==='pre'));
});

test('comparison keeps only the 64 most recently accepted offsets',async t=>{
 const f=await fixture(t),size=65*32768;
 const read=async(label,index,change=false)=>{
  f.click(label);const call=f.calls.length-1;
  assert.equal(f.calls[call].query.start,String(index*32768));
  const part=body(index*32768,size);
  if(change)part.rows[0].values.text='y'.repeat(32768);
  return f.finish(call,part);
 };
 await read('Open full field',0);
 for(let i=1;i<=64;i++)await read('Next part',i);
 assert.match(text(await read('Previous part',63,true)),/text changed/i);
 await read('Retry part',63);
 for(let i=62;i>=1;i--)await read('Previous part',i);
 const first=await read('Previous part',0,true);
 assert.equal(findNode(first,n=>n.type==='pre').props.children[0],'y');
 assert.equal(button(first,'Retry part'),undefined);
});

test('a failed restart retains the comparison history and a timeout retires unfinished hashing',async t=>{
 let delayed=false,release;
 const f=await fixture(t,(...args)=>delayed?new Promise(resolve=>{release=resolve;}):digest(...args));
 f.click('Open full field');await f.finish(0,body());f.click('Next part');await f.finish(1,body(32768));
 f.click('Open full field');await f.fail(2);
 const changed=body();changed.rows[0].values.text='z'.repeat(32768);
 f.click('Retry part');assert.match(text(await f.finish(3,changed)),/text changed/i);
 delayed=true;f.click('Open full field');await f.finish(4,changed);
 const timer=[...f.timers.values()].find(timer=>timer.ms===25000);timer.fn();
 release(new ArrayBuffer(32));await settle();
 assert.match(text(f.render()),/timed out/i);
 delayed=false;f.click('Retry part');assert.match(text(await f.finish(5,changed)),/text changed/i);
});
