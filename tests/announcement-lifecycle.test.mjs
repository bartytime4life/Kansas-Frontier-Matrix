import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';

// Exercise the actual page callback/effect with a deterministic browser clock,
// without mocking or initializing the unrelated map/provider workspaces.
const source=await readFile('app/page.tsx','utf8');
const ast=ts.createSourceFile('page.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
let announcement,cleanupEffect;
function visit(node){
 if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name)&&node.name.text==='announce')announcement=node.initializer;
 if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==='useEffect'
   &&node.arguments[0]?.getText(ast).includes('toastTimeoutRef.current'))cleanupEffect=node.arguments[0];
 ts.forEachChild(node,visit);
}
visit(ast);assert.ok(announcement,'page announcement callback exists');
function evaluate(expression,scope){
 const code=ts.transpileModule('const callback = '+expression.getText(ast)+';',{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},
 }).outputText;
 return new Function(...Object.keys(scope),code+'\nreturn callback;')(...Object.values(scope));
}
function fixture(reuseTimerIds=false){
 let now=0,id=0,message='';const active=new Map(),callbacks=new Map(),writes=[];
 const toastTimeoutRef={current:null};
 const window={
  setTimeout(callback,delay){const key=reuseTimerIds?0:id++;active.set(key,{at:now+delay,callback});callbacks.set(key,callback);return key;},
  clearTimeout(key){active.delete(key);},
 };
 const scope={useCallback:callback=>callback,setToast:value=>{message=value;writes.push(value);},toastTimeoutRef,window};
 const announce=evaluate(announcement,scope),cleanup=cleanupEffect?evaluate(cleanupEffect,scope)():null;
 function advance(milliseconds){
  const end=now+milliseconds;
  while(true){
   const next=[...active].filter(([,task])=>task.at<=end).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];
   if(!next)break;now=next[1].at;active.delete(next[0]);next[1].callback();
  }
  now=end;
 }
 return {announce,cleanup,advance,callbacks,writes,ref:toastTimeoutRef,pending:()=>active.size,message:()=>message};
}

test('an earlier announcement cannot erase Finish before its own display deadline',()=>{
 const f=fixture();
 f.announce('Add another line point');f.advance(3500);
 f.announce('Screen measurement finished locally; it is not survey or evidence');
 f.advance(100);
 assert.equal(f.message(),'Screen measurement finished locally; it is not survey or evidence');
 f.advance(3499);assert.equal(f.message(),'Screen measurement finished locally; it is not survey or evidence');
 f.advance(1);assert.equal(f.message(),'');assert.equal(f.pending(),0);
});

test('rapid and identical announcements each retain only their own full deadline',()=>{
 const f=fixture();f.announce('Same message');f.advance(3000);f.announce('Same message');
 f.advance(600);assert.equal(f.message(),'Same message');assert.equal(f.pending(),1);
 f.announce('New current message');f.advance(3000);assert.equal(f.message(),'New current message');
 f.advance(599);assert.equal(f.message(),'New current message');f.advance(1);assert.equal(f.message(),'');
 assert.equal(f.pending(),0);
});

test('a cancelled callback cannot clear a newer message even if the browser reuses its timer handle',()=>{
 const f=fixture(true);f.announce('First');const first=[...f.callbacks.values()][0];
 f.announce('Second');first();assert.equal(f.message(),'Second');assert.equal(f.pending(),1);
 f.advance(3600);assert.equal(f.message(),'');const writes=f.writes.length;
 first();assert.equal(f.writes.length,writes,'stale callbacks cannot add empty-state updates');
});

test('unmount cancels the owned timer, including handle zero, and invalidates queued callbacks',()=>{
 const f=fixture();assert.equal(typeof f.cleanup,'function','page registers its timer cleanup');
 f.announce('Current');const current=[...f.callbacks.values()][0];
 f.cleanup();assert.equal(f.pending(),0);assert.equal(f.ref.current,null);
 const writes=f.writes.length;f.advance(10000);current();
 assert.equal(f.writes.length,writes,'an unmounted timer cannot update page state');
});
