import test from 'node:test';
import assert from 'node:assert/strict';
import * as desk from '../app/labs/notebook/desk-state.mjs';
import * as notebook from '../app/labs/notebook.mjs';
import * as investigations from '../app/labs/investigation-state.mjs';
import { nativeInvestigationState,nativeSourceBindings } from '../app/labs/native-investigations.mjs';
import { componentHarness,findNode,settle } from './component-harness.mjs';
const query='PRIVATE-NOTE-SEARCH';
const memory=()=>{const values=new Map();return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};};
function browser(state={router:{entry:'retained'}}){
 const window=new EventTarget();window.location=new URL('https://example.test/labs/notebook');const writes=[];
 window.history={state,replaceState(next,_title,path){writes.push({next,path});this.state=next;if(path)window.location=new URL(path,window.location);}};
 return {window,writes};
}
function saved(storage){
 const state=nativeInvestigationState('comparison',{year:2024,compareYear:2022,place:'wichita'});
 return notebook.saveLocalInvestigation({workspace:'comparison',title:'Kept comparison',state,sourceBindings:nativeSourceBindings('comparison',state),notes:query},storage);
}
async function mount(storage,view,globals={}){
 const h=await componentHarness('app/labs/notebook/NotebookHub.jsx',{
  'next/link':{default:'a'},'../notebook.mjs':{...notebook,listLocalInvestigations:()=>notebook.listLocalInvestigations(storage)},'../investigation-state.mjs':investigations,'./desk-state.mjs':desk,
  '../NotebookTransfer.jsx':{default:'transfer'},'../NotesEditor.jsx':{default:'notes'},'../StarterInvestigations.jsx':{default:'starters'},'./notebook.module.css':{default:{}},
 },{window:view.window,queueMicrotask,requestAnimationFrame:fn=>(fn(),1),...globals});
 const render=()=>{const tree=h.render(h.exports.default,{});h.commit();return tree;};
 return {h,render};
}
const input=tree=>findNode(tree,n=>n.type==='input'&&n.props.type==='search');
const button=(tree,label)=>findNode(tree,n=>n.type==='button'&&n.props.children===label);
const open=tree=>findNode(tree,n=>n.props?.['aria-label']==='Open saved investigation Kept comparison');

test('desk state keeps only bounded controls and preserves unrelated router state without mutating it',()=>{
 const original={router:{entry:'keep'},other:42},view={query,workspace:'comparison',returnId:'local-id',notes:'DO NOT COPY',state:{secret:1}};
 const next=desk.notebookDeskHistory(original,view);
 assert.equal(next.router,original.router);assert.equal(next.other,42);assert.equal(Object.hasOwn(original,desk.NOTEBOOK_DESK_STATE_KEY),false);
 assert.deepEqual(desk.readNotebookDeskState(next),{query,workspace:'comparison',returnId:'local-id'});
 assert.deepEqual(Object.keys(next[desk.NOTEBOOK_DESK_STATE_KEY]).sort(),['query','returnId','version','workspace']);
});

test('unsupported, malformed and oversized history cannot become a workspace or a focus target',()=>{
 for(const value of [null,[],{}, {version:2,query,workspace:'comparison'},{version:1,query:5,workspace:'county'},{version:1,query:'x'.repeat(201),workspace:'county'},{version:1,query,workspace:'arbitrary'}]){
  assert.deepEqual(desk.readNotebookDeskState({[desk.NOTEBOOK_DESK_STATE_KEY]:value}),{query:'',workspace:'all'});
 }
 assert.deepEqual(desk.readNotebookDeskState({[desk.NOTEBOOK_DESK_STATE_KEY]:{version:1,query,workspace:'all',returnId:'<script>'}}),{query,workspace:'all'});
 assert.throws(()=>desk.notebookDeskHistory({}, {query:'x'.repeat(201),workspace:'all'}));
 assert.throws(()=>desk.notebookDeskHistory({}, {query,workspace:'all',returnId:'unsafe id'}));
});

test('returning to the notebook restores its search and workspace without putting note search text in a URL',async t=>{
 const storage=memory();saved(storage);const view=browser(),router=view.window.history.state.router;
 const first=await mount(storage,view);first.render();await settle();
 input(first.render()).props.onChange({target:{value:query}});button(first.render(),'Year comparison').props.onClick();let tree=first.render();
 open(tree).props.onClick?.({button:0});first.h.dispose();
 const second=await mount(storage,view);t.after(()=>second.h.dispose());second.render();await settle();tree=second.render();
 assert.equal(input(tree).props.value,query);assert.equal(button(tree,'Year comparison').props['aria-pressed'],true);assert.ok(open(tree));
 assert.equal(view.window.location.href,'https://example.test/labs/notebook');assert.equal(view.window.history.state.router,router);
 assert.doesNotMatch(open(tree).props.href,/PRIVATE|query|notes/);assert.ok(view.writes.every(write=>write.path===undefined));
});

test('a restored return target is focused once after entries load, with a heading fallback if it was removed',async t=>{
 for(const removed of [false,true]){
  const storage=memory(),entry=saved(storage),view=browser(desk.notebookDeskHistory({router:'keep'},{query,workspace:'comparison',returnId:entry.id}));
  if(removed)notebook.deleteLocalInvestigation(entry.id,storage);
  let linkFocus=0,headingFocus=0;const tasks=[];
  const m=await mount(storage,view,{requestAnimationFrame:fn=>(tasks.push(fn),tasks.length)});t.after(()=>m.h.dispose());m.render();await settle();const tree=m.render();
  findNode(tree,n=>n.props?.id==='saved-title').props.ref.current={focus(){headingFocus++;},scrollIntoView(){}};
  if(!removed)open(tree).props.ref?.({isConnected:true,getClientRects:()=>[1],focus(){linkFocus++;},scrollIntoView(){}});
  for(const task of tasks.splice(0))task();m.render();for(const task of tasks.splice(0))task();
  assert.equal(linkFocus,removed?0:1);assert.equal(headingFocus,removed?1:0);
 }
});

test('a first edit before restoration settles retains the validated incoming workspace and wins over the delayed restore',async t=>{
 const storage=memory();saved(storage);const view=browser(desk.notebookDeskHistory({router:'keep'},{query:'Earlier search',workspace:'comparison'}));
 const m=await mount(storage,view);t.after(()=>m.h.dispose());const tree=m.render();
 input(tree).props.onChange({target:{value:query}});await settle();const after=m.render();
 assert.equal(input(after).props.value,query);assert.equal(button(after,'Year comparison').props['aria-pressed'],true);assert.ok(open(after));
 assert.deepEqual(desk.readNotebookDeskState(view.window.history.state),{query,workspace:'comparison'});
});

test('blocked history writes keep filtering and opening usable without changing notebook bytes',async t=>{
 const storage=memory();saved(storage);const before=storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),view=browser();view.window.history.replaceState=()=>{throw new Error('History unavailable');};
 const m=await mount(storage,view);t.after(()=>m.h.dispose());m.render();await settle();
 input(m.render()).props.onChange({target:{value:query}});button(m.render(),'Year comparison').props.onClick();const tree=m.render();
 assert.equal(input(tree).props.value,query);assert.ok(open(tree));assert.doesNotThrow(()=>open(tree).props.onClick({button:0}));
 assert.equal(storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),before);assert.equal(view.window.location.search,'');
});

test('modified opens do not replace the existing return target or interfere with opening a separate tab',async t=>{
 const storage=memory();saved(storage);const state=desk.notebookDeskHistory({router:'keep'},{query,workspace:'comparison',returnId:'previous-entry'}),view=browser(state);
 const m=await mount(storage,view);t.after(()=>m.h.dispose());m.render();await settle();const tree=m.render();
 for(const event of [{button:1},{button:0,metaKey:true},{button:0,ctrlKey:true},{button:0,shiftKey:true}])open(tree).props.onClick(event);
 assert.equal(view.window.history.state,state);assert.equal(view.writes.length,0);
});

test('a queued return cannot steal focus from another control or run after its notebook unmounts',async t=>{
 for(const unmounted of [false,true]){
  const storage=memory(),entry=saved(storage),view=browser(desk.notebookDeskHistory(null,{query,workspace:'comparison',returnId:entry.id}));let focused=0;const tasks=[];
  const m=await mount(storage,view,{document:{body:{},activeElement:{}},requestAnimationFrame:fn=>(tasks.push(fn),tasks.length)});
  m.render();await settle();const tree=m.render();open(tree).props.ref({isConnected:true,getClientRects:()=>[1],focus(){focused++;},scrollIntoView(){}});
  if(unmounted)m.h.dispose();else t.after(()=>m.h.dispose());
  for(const task of tasks.splice(0))task();assert.equal(focused,0);
 }
});
