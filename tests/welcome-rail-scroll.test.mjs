import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Execute the component's real effects with controlled observer delivery.
// Geometry and scrolling are native seams; this is not browser layout proof.
const source=await readFile('app/living-welcome/welcome.jsx','utf8');
const ast=ts.createSourceFile('welcome.jsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JSX);
const effects=[];
function visit(node){
  if(ts.isCallExpression(node)&&node.expression.getText(ast)==='useLayoutEffect')effects.push({body:node.arguments[0].getText(ast),dependencies:node.arguments[1]?.elements?.map(element=>element.getText(ast))});
  ts.forEachChild(node,visit);
}
visit(ast);
const measurement=effects.find(effect=>effect.body.includes('--welcome-rail-height')&&effect.body.includes('ResizeObserver'));
const selection=effects.find(effect=>effect.dependencies?.join(',')==='fullscreen,control');
assert.ok(measurement);assert.ok(selection);
const execute=(effect,scope)=>new Function(...Object.keys(scope),`return (${effect.body})();`)(...Object.values(scope));

function fixture(){
  const geometry={width:940,height:100,top:400,left:12},scrolls=[],writes=[],observers=[];
  const nav={getBoundingClientRect:()=>({...geometry})};
  let selected='weather';
  const cards=Object.fromEntries([['weather',400],['evidence',3761],['science',3520]].map(([id,left])=>[id,{scrollIntoView(options){scrolls.push({id,options});rail.scrollLeft=left;}}]));
  const rail={scrollLeft:0,closest(selector){assert.equal(selector,'.welcome-category-rail');return nav;},querySelector(selector){
    if(selector==='[aria-pressed="true"]')return cards[selected];
    const match=selector.match(/^\[data-topic="([^"]+)"\]$/);assert.ok(match,selector);return cards[match[1]];
  }};
  class Observer{
    constructor(callback){this.callback=callback;this.connected=false;this.disconnects=0;observers.push(this);}
    observe(node){assert.equal(node,nav);this.connected=true;}
    deliver(){if(this.connected)this.callback([{target:nav}],this);}
    disconnect(){this.connected=false;this.disconnects++;}
  }
  const scope={fullscreen:true,control:selected,rail:{current:rail},root:{current:{style:{setProperty:(...args)=>writes.push(args)}}},ResizeObserver:Observer};
  return {scope,rail,geometry,scrolls,writes,observers,select(id){selected=id;scope.control=id;}};
}

test('unchanged rail deliveries preserve manual browsing after initial selection reveal',()=>{
  const f=fixture(),stop=execute(measurement,f.scope);
  try{
    assert.deepEqual(f.writes,[['--welcome-rail-height','100px']]);
    assert.equal(f.scrolls.length,0,'synchronous measurement leaves initial reveal to the selection effect');
    execute(selection,f.scope);assert.equal(f.scrolls.at(-1).id,'weather');
    f.rail.scrollLeft=3500;
    f.observers[0].deliver();
    assert.equal(f.rail.scrollLeft,3500,'the initial queued observer delivery cannot snap back to Weather');
    f.geometry.top-=18;f.geometry.left+=4;f.observers[0].deliver();
    assert.equal(f.rail.scrollLeft,3500,'entrance translation without a size change cannot move the rail');
    assert.equal(f.scrolls.length,1);
    assert.deepEqual(f.writes.at(-1),['--welcome-rail-height','100px'],'height metadata remains measured even for unchanged delivery');
  }finally{stop();}
});

test('genuine width and height changes reveal the current topic once per change',()=>{
  const f=fixture(),stop=execute(measurement,f.scope);
  try{
    f.rail.scrollLeft=3500;f.geometry.width=700;f.observers[0].deliver();
    assert.equal(f.rail.scrollLeft,400);assert.equal(f.scrolls.length,1);
    assert.deepEqual(f.scrolls[0],{id:'weather',options:{block:'nearest',inline:'nearest',behavior:'instant'}});
    f.rail.scrollLeft=3500;f.observers[0].deliver();assert.equal(f.scrolls.length,1);assert.equal(f.rail.scrollLeft,3500);
    f.geometry.height=128;f.observers[0].deliver();assert.equal(f.scrolls.length,2);assert.equal(f.rail.scrollLeft,400);
    assert.deepEqual(f.writes.at(-1),['--welcome-rail-height','128px']);
    f.rail.scrollLeft=3500;f.observers[0].deliver();assert.equal(f.scrolls.length,2);assert.equal(f.rail.scrollLeft,3500);
  }finally{stop();}
});

test('explicit topic changes retain their own reveal when rail dimensions stay fixed',()=>{
  const f=fixture(),stop=execute(measurement,f.scope);
  try{
    execute(selection,f.scope);f.select('evidence');execute(selection,f.scope);
    assert.deepEqual(f.scrolls.map(({id})=>id),['weather','evidence']);assert.equal(f.rail.scrollLeft,3761);
    f.observers[0].deliver();assert.equal(f.scrolls.length,2);assert.equal(f.rail.scrollLeft,3761);
    f.select('science');execute(selection,f.scope);assert.equal(f.scrolls.at(-1).id,'science');
    execute(selection,{...f.scope,fullscreen:false});assert.equal(f.scrolls.length,3,'a closed stage cannot scroll its rail');
  }finally{stop();}
});

test('measurement disconnects on disposal and remains safe without an observer API',()=>{
  const f=fixture(),stop=execute(measurement,f.scope);assert.equal(f.observers.length,1);assert.equal(f.observers[0].connected,true);
  stop();assert.equal(f.observers[0].disconnects,1);assert.equal(f.observers[0].connected,false);
  const writes=f.writes.length;f.geometry.height=200;f.observers[0].deliver();assert.equal(f.writes.length,writes);assert.equal(f.scrolls.length,0);
  assert.equal(execute(measurement,{...f.scope,fullscreen:false}),undefined);assert.equal(f.observers.length,1);
  assert.equal(execute(measurement,{...f.scope,ResizeObserver:undefined}),undefined);assert.deepEqual(f.writes.at(-1),['--welcome-rail-height','200px']);
});
