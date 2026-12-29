import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as directory from '../app/science/science-directory.mjs';
import * as handoff from '../app/science/science-handoff.mjs';
import {componentHarness,findNode} from './component-harness.mjs';
const manifests=Object.fromEntries(await Promise.all(Object.entries({climate:'heat-and-rain',drought:'county-drought',soil:'soil-profile',air:'daily-air-quality',sunlight:'sunlight-and-sky'}).map(async([key,folder])=>[key,JSON.parse(await readFile(`app/labs/${folder}/snapshot-manifest.json`,'utf8'))])));
const entries=directory.nativeScienceDirectory(manifests),entry=id=>entries.find(e=>e.id===id),text=node=>[node?.props?.children].flat(Infinity).map(v=>typeof v==='string'?v:v&&typeof v==='object'?text(v):'').join(' ');
async function harness(t){const h=await componentHarness('app/science/science-launcher.jsx',{'next/link':{default:'a'},'./science-directory.mjs':directory,'./science-handoff.mjs':handoff,'./science.module.css':{default:{}}});t.after(()=>h.dispose());return h;}
const select=tree=>findNode(tree,n=>n.type==='select');const link=tree=>findNode(tree,n=>n.type==='a');

test('a unique name match offers an explicit labeled action without navigating or reading data',async t=>{
 const h=await harness(t),result=directory.searchScienceDirectory(entries,'Wichita rain','')[0];
 const props={...result,query:'Wichita rain',year:2024,context:''},tree=h.render(h.exports.SciencePlaceChooser,props);h.commit();
 assert.equal(select(tree).props.value,'USW00003928');assert.equal(link(tree).props.href,'/labs/heat-and-rain?station=USW00003928&year=2024');
 assert.equal(link(tree).props.prefetch,false);assert.equal(link(tree).props['aria-label'],'Open Heat & Rain at WICHITA');assert.match(text(tree),/Weather station: WICHITA/);
});

test('generic and ambiguous searches leave a choice, and native select changes only prepare a link',async t=>{
 const h=await harness(t),props={entry:entry('weather'),matchedPlaces:[],query:'NOAA',year:2024,context:''};
 let tree=h.render(h.exports.SciencePlaceChooser,props);h.commit();assert.equal(select(tree).props.value,'');assert.equal(link(tree),undefined);
 select(tree).props.onChange({target:{value:'USW00013996'}});tree=h.render(h.exports.SciencePlaceChooser,props);h.commit();assert.equal(select(tree).props.value,'USW00013996');assert.match(link(tree).props.href,/station=USW00013996/);
 tree=h.render(h.exports.SciencePlaceChooser,{...props,query:'Wichita rain',matchedPlaces:[entry('weather').places.find(p=>p.id==='USW00003928')]});h.commit();assert.equal(select(tree).props.value,'USW00003928');
 select(tree).props.onChange({target:{value:''}});tree=h.render(h.exports.SciencePlaceChooser,{...props,query:'Wichita rain',matchedPlaces:[entry('weather').places[1]]});h.commit();assert.equal(link(tree),undefined,'the visitor can clear even an automatically prepared match');
});

test('place actions retain supported context and distinguish Wichita County from the Wichita report association',async t=>{
 const h=await harness(t),result=directory.searchScienceDirectory(entries,'Wichita drought','').find(r=>r.entry.id==='drought');
 const props={...result,query:'Wichita drought',year:null,context:'/labs/county-drought?county=20173&compare=20203&from=2020&to=2024&date=2024-02-27'};
 const tree=h.render(h.exports.SciencePlaceChooser,props);h.commit();assert.match(text(tree),/Assessed county: Wichita County/);
 const p=new URL(link(tree).props.href,'https://example.test').searchParams;assert.equal(p.get('county'),'20203');assert.equal(p.has('compare'),false);assert.equal(p.get('date'),'2024-02-27');
 assert.equal(link(tree).props['aria-label'],'Open County Drought at Wichita County');
});

test('a declared place with unsupported controls cannot create an unsafe or guessed link',async t=>{
 const h=await harness(t),unsupported={id:'20055',name:'Finney County',kind:'Reporting county'},e={...entry('air'),places:[unsupported]};
 const tree=h.render(h.exports.SciencePlaceChooser,{entry:e,matchedPlaces:[unsupported],query:'Finney',year:2024,context:''});h.commit();
 assert.equal(link(tree),undefined);assert.match(text(tree),/cannot be opened from here/);assert.ok(findNode(tree,n=>n.props?.role==='status'));
});

test('the actual directory wires filtered source matches, starting year and incoming context into the chooser',async t=>{
 const window=new EventTarget(),timers=[],context='/labs/heat-and-rain?station=USW00013996&year=2024&units=imperial';window.location={search:'?q=Wichita+rain&year=2024&context='+encodeURIComponent(context),hash:''};
 window.history={state:{router:'keep'},replaceState(){throw new Error('Rendering must not write history');}};
 const h=await componentHarness('app/science/science-launcher.jsx',{'next/link':{default:'a'},'./science-directory.mjs':directory,'./science-handoff.mjs':handoff,'./science.module.css':{default:{}}},{window,setTimeout:fn=>(timers.push(fn),1),clearTimeout(){}});t.after(()=>h.dispose());
 h.render(h.exports.default,{entries});h.commit();timers[0]();const tree=h.render(h.exports.default,{entries});h.commit();
 const chooser=findNode(tree,n=>n.type===h.exports.SciencePlaceChooser);assert.equal(chooser.props.entry.id,'weather');assert.equal(chooser.props.year,2024);assert.equal(chooser.props.context,context);assert.equal(chooser.props.matchedPlaces[0].id,'USW00003928');
 assert.equal(findNode(tree,n=>n.type==='input'&&n.props.type==='search').props.value,'Wichita rain');
 const previousNavigation=chooser.props.navigation,settled=timers.length;window.dispatchEvent(new Event('popstate'));
 assert.equal(timers.length,settled+1,'a traversal schedules one deferred restoration');timers.at(-1)();
 const restored=h.render(h.exports.default,{entries});h.commit();
 assert.ok(findNode(restored,n=>n.type===h.exports.SciencePlaceChooser).props.navigation>previousNavigation,'each Back/Forward restoration supersedes a temporary choice even when the URL values match');
});

test('a remembered public place restores an explicit choice and modified opens retain ordinary tab behavior',async t=>{
 const h=await harness(t),remembered=[],props={entry:entry('soil'),matchedPlaces:[],query:'NOAA',year:2024,context:'',rememberedPlace:'soil:03067',onRemember:value=>remembered.push(value)};
 let tree=h.render(h.exports.SciencePlaceChooser,props);h.commit();assert.equal(select(tree).props.value,'03067');assert.match(link(tree).props.href,/station=03067/);
 link(tree).props.onClick({button:0,ctrlKey:true});assert.deepEqual(remembered,[]);
 link(tree).props.onClick({button:0});assert.deepEqual(remembered,['soil:03067']);
 select(tree).props.onChange({target:{value:'53974'}});tree=h.render(h.exports.SciencePlaceChooser,props);h.commit();assert.match(link(tree).props.href,/station=53974/);
});

test('explicit opens update the parent return selection, while a new search clears it without losing context',async t=>{
 const window=new EventTarget(),timers=[],writes=[],context='/labs/heat-and-rain?station=USW00013996&year=2024&units=imperial',owner={router:'retained'};
 window.location={search:'?q=NOAA&context='+encodeURIComponent(context),hash:''};window.history={state:owner,replaceState(state,_title,path){assert.equal(state,owner);writes.push(path);window.location.search=new URL(path,'https://example.test').search;}};
 const h=await componentHarness('app/science/science-launcher.jsx',{'next/link':{default:'a'},'./science-directory.mjs':directory,'./science-handoff.mjs':handoff,'./science.module.css':{default:{}}},{window,setTimeout:fn=>(timers.push(fn),1),clearTimeout(){}});t.after(()=>h.dispose());
 const render=()=>{const tree=h.render(h.exports.default,{entries});h.commit();return tree;};render();timers[0]();
 const chooser=tree=>findNode(tree,n=>n.type===h.exports.SciencePlaceChooser&&n.props.entry.id==='weather');
 chooser(render()).props.onRemember('weather:USW00003928');assert.equal(new URL(writes.at(-1),'https://example.test').searchParams.get('place'),'weather:USW00003928');
 assert.equal(chooser(render()).props.rememberedPlace,'weather:USW00003928');
 findNode(render(),n=>n.type==='input'&&n.props.type==='search').props.onChange({target:{value:'rain'}});
 assert.equal(new URL(writes.at(-1),'https://example.test').searchParams.has('place'),false);assert.equal(chooser(render()).props.context,context);
});

test('a manual place does not reappear when a visitor leaves and returns to a generic search',async t=>{
 const h=await harness(t),props={entry:entry('weather'),matchedPlaces:[],query:'NOAA',year:2024,context:''};
 const render=p=>{const tree=h.render(h.exports.SciencePlaceChooser,p);h.commit();return tree;};
 select(render(props)).props.onChange({target:{value:'USW00013996'}});
 assert.equal(select(render(props)).props.value,'USW00013996');
 assert.equal(select(render({...props,query:'rain'})).props.value,'');
 assert.equal(select(render(props)).props.value,'','returning query text is a new view, not an old uncommitted choice');
});

test('restored public places and history navigation supersede an uncommitted local choice',async t=>{
 const h=await harness(t),props={entry:entry('weather'),matchedPlaces:[],query:'NOAA',year:2024,context:'',rememberedPlace:'weather:USW00003928',navigation:0};
 const render=p=>{const tree=h.render(h.exports.SciencePlaceChooser,p);h.commit();return tree;};
 select(render(props)).props.onChange({target:{value:'USW00013996'}});
 assert.equal(select(render(props)).props.value,'USW00013996');
 assert.equal(select(render({...props,rememberedPlace:'weather:USW00013985'})).props.value,'USW00013985','the restored URL owns the selected support');
 select(render(props)).props.onChange({target:{value:'USW00013996'}});
 assert.equal(select(render({...props,navigation:1})).props.value,'USW00003928','Back restores even the same public place after an unsent edit');
});

test('starting-year edits retain a prepared place and update its native destination',async t=>{
 const h=await harness(t),props={entry:entry('weather'),matchedPlaces:[],query:'NOAA',year:2024,context:''};
 let tree=h.render(h.exports.SciencePlaceChooser,props);h.commit();select(tree).props.onChange({target:{value:'USW00013996'}});
 tree=h.render(h.exports.SciencePlaceChooser,{...props,year:2023});h.commit();
 assert.equal(select(tree).props.value,'USW00013996');assert.match(link(tree).props.href,/year=2023/);
});

test('a place-only return has a working Clear action that retains router state and unrelated URL fields',async t=>{
 const window=new EventTarget(),timers=[],owner={router:'keep'};let focused=0;
 window.location={search:'?place=soil%3A03067&retained=1',hash:'#find-a-lab'};
 window.history={state:owner,replaceState(state,_title,path){assert.equal(state,owner);const url=new URL(path,'https://example.test');window.location.search=url.search;window.location.hash=url.hash;}};
 const h=await componentHarness('app/science/science-launcher.jsx',{'next/link':{default:'a'},'./science-directory.mjs':directory,'./science-handoff.mjs':handoff,'./science.module.css':{default:{}}},{window,setTimeout:fn=>(timers.push(fn),1),clearTimeout(){}});t.after(()=>h.dispose());
 const render=()=>{const tree=h.render(h.exports.default,{entries});h.commit();return tree;};render();timers[0]();
 const tree=render(),clear=findNode(tree,n=>n.type==='button'&&text(n)==='Clear filters');
 assert.ok(clear,'a remembered place is an active filter even without query/topic/year/context');
 findNode(tree,n=>n.type==='input').props.ref.current={focus(){focused++;}};clear.props.onClick();
 assert.equal(new URLSearchParams(window.location.search).has('place'),false);assert.equal(new URLSearchParams(window.location.search).get('retained'),'1');assert.equal(window.location.hash,'#find-a-lab');assert.equal(focused,1);
 assert.equal(findNode(render(),n=>n.type===h.exports.SciencePlaceChooser).props.rememberedPlace,'');
});
