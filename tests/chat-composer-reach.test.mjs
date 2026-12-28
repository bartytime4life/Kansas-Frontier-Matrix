import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import * as surfaces from '../app/assistant-surfaces.mjs';
import {componentHarness,findNode,settle} from './component-harness.mjs';

// Structural regression for docs/chat-composer-reach-20261018.md: the question box
// stays pinned while everything else scrolls. Rendered-viewport acceptance stays a
// browser check; this guards the structure that makes it possible.
const source=await readFile(new URL('../app/assistant/workspace.tsx',import.meta.url),'utf8');
const css=(await readFile(new URL('../app/assistant/workspace.module.css',import.meta.url),'utf8')).replace(/\/\*[\s\S]*?\*\//g,'').replace(/\s*([{}:;,])\s*/g,'$1').replace(/\s+/g,' ').trim();
const investigation=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(await readFile(new URL('../app/assistant-investigation.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
const responseContract=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(await readFile(new URL('../app/assistant/response-contract.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
const boundedJson=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(await readFile(new URL('../app/bounded-json.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
const rule=selector=>{const match=css.match(new RegExp('(?:^|[}\\n])'+selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\{([^}]*)\\}'));assert.ok(match,'missing CSS rule '+selector);return match[1];};
const text=node=>[node?.props?.children].flat(Infinity).map(value=>typeof value==='string'?value:typeof value==='object'?text(value):'').join('');
const all=(node,predicate,found=[])=>{if(!node||typeof node!=='object')return found;if(predicate(node))found.push(node);for(const child of [node.props?.children].flat(Infinity))all(child,predicate,found);return found;};
const focus={title:'Synthetic county',detail:'Synthetic source context',context:{version:1,frame:2026,view:'2D',layers:[],selection:{kind:'knowledge',recordId:'synthetic-one'}}};

const ready=()=>Response.json({configured:true,online:true,ready:true,evidenceSearchAvailable:true,requiresLogin:false});
const children=node=>[node?.props?.children].flat(Infinity).flatMap(child=>child&&typeof child==='object'?(child.type==='fragment'?children(child):[child]):[]);
async function renderChat(fetch=async()=>ready(),props={focus,place:'Synthetic County'}){
 const classes=new Proxy({},{get:(_,key)=>key});
 const h=await componentHarness(new URL('../app/assistant/workspace.tsx',import.meta.url),{'./workspace.module.css':{default:classes},'../assistant-surfaces.mjs':surfaces,'../assistant-investigation':investigation,'../bounded-json':boundedJson,'./response-contract':responseContract},{fetch,Response,TextEncoder,crypto:{randomUUID},FormData:class {get(){return null;}},document:{hidden:false,addEventListener(){},removeEventListener(){}},queueMicrotask,setInterval:()=>1,clearInterval:()=>{}});
 const render=(next=props)=>{const tree=h.render(h.exports.default,next);h.commit();return tree;};
 render();await settle();
 return {h,render};
}

test('the chat scroll region scrolls and the conversation log no longer scrolls on its own',()=>{
 const body=rule('.body');
 assert.match(body,/overflow-y:auto/);assert.match(body,/min-height:0/);assert.match(body,/overscroll-behavior:contain/);assert.match(body,/flex:1 1 0%/);
 const messages=rule('.messages');
 assert.doesNotMatch(messages,/overflow:auto|overflow-y:auto|flex:1/);assert.match(messages,/overflow:visible/);
 assert.doesNotMatch(css,/\.composer[^{]*\{[^}]*flex-shrink:0/,'the composer must not be a fixed non-shrinking block');
 const composer=rule('.composer');assert.match(composer,/min-height:0/);assert.match(composer,/flex-direction:column/);
 assert.match(rule('.optionsBody'),/max-height:min\(\d+d?vh,280px\)/);assert.match(rule('.optionsBody'),/overflow-y:auto/);
 assert.match(rule('.composer summary'),/min-height:44px/);assert.match(rule('.actions button'),/min-height:44px/);
 assert.match(css,/@media \(max-height:\d+px\)\{[^@]*\.composer textarea\{[^}]*min-height:44px/);
 assert.match(css,/\.chat button:focus-visible[^{]*\.chat summary:focus-visible[^{]*\.chat textarea:focus-visible[^{]*\{outline:3px solid var\(--chat-wheat\);outline-offset:3px/);
});

test('the pinned form holds answer options, the message box and Send; context stays compact and supporting copy lives in Options',async()=>{
 const {h,render}=await renderChat();
 try{
  let tree=render();
  const body=findNode(tree,node=>node.props?.className==='body'),form=findNode(tree,node=>node.type==='form'&&node.props.className==='composer');
  assert.ok(body,'scroll region renders');assert.ok(form,'composer form renders');
  assert.equal(findNode(body,node=>node.type==='form'),undefined,'the form is not inside the scroll region');
  for(const predicate of [node=>node.props?.className==='context',node=>node.props?.role==='log'&&node.props['aria-label']==='KFM chat conversation'&&node.props['aria-live']==='polite'&&node.props.tabIndex===0,node=>node.props?.['aria-label']==='Suggested questions'])assert.ok(findNode(body,predicate));
  const regionOrder=children(body).map(child=>child.props.role==='log'?'log':child.props['aria-label']==='Suggested questions'?'prompts':child.type==='footer'?'footer':child.props.className);
  assert.deepEqual(regionOrder,['context','log','prompts']);
  assert.equal(findNode(body,node=>node.type==='footer'),undefined);
  assert.match(text(findNode(form,node=>node.type==='footer')),/History stays in this tab.*Queued questions have up to 35 minutes under load.*finished server results expire after 15 minutes/);
  const prompts=all(findNode(body,node=>node.props?.['aria-label']==='Suggested questions'),node=>node.type==='button');
  assert.ok(prompts.length>0);for(const button of prompts){assert.equal(button.props.type,'button');assert.equal(button.props.disabled,false);}
  assert.equal(findNode(form,node=>node.props?.['aria-label']==='Suggested questions'),undefined,'prompts are no longer inside the form');

  const formOrder=[form.props.children].flat(Infinity).filter(child=>child&&typeof child==='object');
  assert.equal(formOrder.length,4);
  const [intent,options,messageLabel,actions]=formOrder;
  assert.equal(intent.props['aria-label'],'Composer mode');assert.ok(findNode(intent,node=>node.type==='button'&&text(node)==='Ask'));
  assert.equal(options.type,'details');assert.equal(options.props.className,'options');
  const summary=findNode(options,node=>node.type==='summary');assert.equal(text(summary),'Options');
  assert.ok(findNode(messageLabel,node=>node.type==='textarea'));
  assert.equal(actions.props.className,'actions');
  const submit=findNode(actions,node=>node.type==='button'&&node.props.type!=='button');assert.equal(text(submit),'Send');
  assert.match(text(findNode(actions,node=>node.type==='small')),/AI can make mistakes/);
  for(const name of ['mode','style','depth','term','place','start','end']){
   assert.ok(findNode(options,node=>node.props?.name===name),name+' stays inside the composer form');
   assert.equal(all(tree,node=>node.props?.name===name).length,1,name+' is rendered once');
  }
  assert.ok(findNode(options,node=>node.type==='details'&&text(findNode(node,child=>child.type==='summary'))==='Evidence search filters'));

  findNode(form,node=>node.type==='button'&&text(node)==='Evidence').props.onClick();
  tree=render();
  const evidenceForm=findNode(tree,node=>node.type==='form'&&node.props.className==='composer');
  assert.equal(text(findNode(evidenceForm,node=>node.type==='summary')),'Options');
  assert.ok(findNode(evidenceForm,node=>node.type==='button'&&text(node)==='Search'));
  assert.match(text(findNode(evidenceForm,node=>node.props?.className==='actions')),/Released records/);
 }finally{h.dispose();}
});

test('autoscroll decision: new questions always scroll; status and result changes scroll only a reader near the end',async()=>{
 const {h}=await renderChat();
 try{
  const decide=h.exports.shouldAutoscroll,turn=(id,state,hasResult=false)=>({id,state,hasResult});
  const cases=[
   ['no turns',null,null,true,false],
   ['turns cleared',turn('a','running'),null,true,false],
   ['first question',null,turn('a','preparing'),false,true],
   ['new question while scrolled up',turn('a','completed',true),turn('b','preparing'),false,true],
   ['new question after the ten-turn cap keeps the count unchanged',turn('j','completed',true),turn('k','preparing'),false,true],
   ['poll with no visible change while scrolled up',turn('a','running'),turn('a','running'),false,false],
   ['poll with no visible change near the end',turn('a','running'),turn('a','running'),true,false],
   ['recheck or export rebuilds the latest turn unchanged',turn('a','completed',true),turn('a','completed',true),true,false],
   ['state change near the end',turn('a','queued'),turn('a','running'),true,true],
   ['state change while scrolled up',turn('a','queued'),turn('a','running'),false,false],
   ['result arrives near the end',turn('a','running'),turn('a','completed',true),true,true],
   ['result arrives while scrolled up',turn('a','running'),turn('a','completed',true),false,false],
  ];
  for(const [label,previous,next,nearBottom,expected] of cases)assert.equal(decide(previous,next,nearBottom),expected,label);
 }finally{h.dispose();}
});

test('the effect scrolls the scroll region through the decision helper and tracks the reader position',()=>{
 assert.match(source,/<div hidden=\{mode==='find'\} ref=\{bodyRef\} className=\{styles\.body\} onScroll=\{\(\)=>\{if\(programmaticScrollRef\.current\)\{programmaticScrollRef\.current=false;return;\}nearBottomRef\.current=conversationEnd\(\)<=80;setAwayFromLatest\(!nearBottomRef\.current\);\}\}>/);
 const start=source.indexOf(" useLayoutEffect(()=>{\n  if(mode==='find')return;\n  const latest=turns[turns.length-1]");assert.ok(start>=0,'autoscroll effect exists');
 const effect=source.slice(start,source.indexOf('},[turns,mode]);',start)+16);
 assert.match(effect,/shouldAutoscroll\(previous,next,nearBottomRef\.current\)/);assert.match(effect,/body\.scrollTo\(/);assert.match(effect,/\},\[turns,mode\]\);$/);
 assert.doesNotMatch(effect,/logRef\.current\?\.scrollTo/);
});

test('a reply that arrives at once comes into view, but not for a visitor who has scrolled up',async()=>{
 for(const scrolledUp of [false,true]){
  const {h,render}=await renderChat(async(url,options)=>url.endsWith('/status')?ready():options.method==='POST'?Response.json({id:'synthetic-reply'}):Response.json({id:'synthetic-reply',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',answer:null,interpretation:'Synthetic reply.'}}));
  try{
   // A view of 300 px over a thread of `height` px. Browsers report a scroll later, so the test calls onScroll itself.
   let height=100;const view={scrollTop:0,getBoundingClientRect:()=>({bottom:300}),scrollTo:({top})=>{view.scrollTop=top;}},log={getBoundingClientRect:()=>({bottom:height-view.scrollTop})};
   const region=tree=>findNode(tree,node=>node.props?.className==='body').props,jump=tree=>findNode(tree,node=>node.type==='button'&&text(node)==='Jump to latest');
   let tree=render();region(tree).ref.current=view;findNode(tree,node=>node.props?.role==='log').props.ref.current=log;
   findNode(tree,node=>node.type==='textarea').props.onChange({target:{value:'Explain this county.'}});tree=render();
   await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
   height=500;tree=render();assert.equal(view.scrollTop,200,'the question is brought into view');
   if(scrolledUp){view.scrollTop=0;region(tree).onScroll();tree=render();assert.ok(jump(tree));}
   await settle();
   // The reply is in the page before the browser handles the scroll event of the question.
   height=900;tree=h.render(h.exports.default,{focus,place:'Synthetic County'});assert.match(text(tree),/Synthetic reply\./);h.commitLayout();region(tree).onScroll();h.commit();tree=render();
   assert.equal(view.scrollTop,scrolledUp?0:600);assert.equal(Boolean(jump(tree)),scrolledUp);
  }finally{h.dispose();}
 }
});

test('a reply taller than the view is shown from its start, and a short one to its end',async()=>{
 for(const [height,shown,why] of [[900,492,'the start of the reply, with a little space above it'],[640,340,'the end']]){
  const {h,render}=await renderChat(async(url,options)=>url.endsWith('/status')?ready():options.method==='POST'?Response.json({id:'synthetic-reply'}):Response.json({id:'synthetic-reply',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'CHECKED_LIST_ONLY',answer:null,interpretation:null,sourceSummary:'Synthetic answer.'},context:null}));
  try{
   // A view of 300 px over a thread of `end` px, in which the reply starts at 500 px.
   let end=100;const view={scrollTop:0,getBoundingClientRect:()=>({top:0,bottom:300}),scrollTo:({top})=>{view.scrollTop=top;}};
   const region=tree=>findNode(tree,node=>node.props?.className==='body').props,jump=tree=>findNode(tree,node=>node.type==='button'&&text(node)==='Jump to latest'),replyOf=tree=>findNode(tree,node=>node.type==='article'&&node.props.className==='assistant').props;
   let tree=render();region(tree).ref.current=view;findNode(tree,node=>node.props?.role==='log').props.ref.current={getBoundingClientRect:()=>({bottom:end-view.scrollTop})};
   findNode(tree,node=>node.type==='textarea').props.onChange({target:{value:'Which county grows the most wheat?'}});tree=render();
   await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
   end=520;tree=render();replyOf(tree).ref.current={getBoundingClientRect:()=>({top:500-view.scrollTop})};assert.equal(view.scrollTop,220,'without a result, the end comes into view');region(tree).onScroll();
   await settle();end=height;tree=h.render(h.exports.default,{focus,place:'Synthetic County'});assert.match(text(tree),/Synthetic answer\./);h.commitLayout();
   assert.equal(view.scrollTop,shown,why);region(tree).onScroll();h.commit();tree=render();
   assert.equal(jump(tree),undefined,'the page’s own scroll is not the visitor leaving the end');
   // From here on, the visitor's own scrolling counts again.
   if(height===900){region(tree).onScroll();tree=render();jump(tree).props.onClick();assert.equal(view.scrollTop,600);tree=render();assert.equal(jump(tree),undefined);}
  }finally{h.dispose();}
 }
});

test('only an error from the visitor\'s own action scrolls to it, without being mistaken for the reader leaving the end',async()=>{
  const {h}=await renderChat();
  let revealsAlert;
  try{revealsAlert=h.exports.revealsAlert;}finally{h.dispose();}
  const background='Connection interrupted. Your accepted question is retained; checking again.';
  assert.equal(revealsAlert('',background),false,'no error');
  assert.equal(revealsAlert(background,background),false,'a background status-poll message stays in place');
  assert.equal(revealsAlert('Cancellation could not be confirmed.',background),true,'a failed visitor action is revealed');
  assert.equal(revealsAlert('Cancellation could not be confirmed.',''),true);
  assert.match(source,/useEffect\(\(\)=>\{const body=bodyRef\.current;if\(mode==='find'\|\|!body\|\|body\.scrollTop===0\|\|!revealsAlert\(error,backgroundErrorRef\.current\)\)return;programmaticScrollRef\.current=true;body\.scrollTo\(\{top:0,behavior:'auto'\}\);\},\[error,mode\]\);/,'reveal only on error, never on the background chatFailure refresh');
  assert.match(source,/backgroundErrorRef\.current=message;setError\(message\)/,'status polling records its message as background');
  assert.match(source,/onScroll=\{\(\)=>\{if\(programmaticScrollRef\.current\)\{programmaticScrollRef\.current=false;return;\}nearBottomRef\.current=conversationEnd\(\)<=80;setAwayFromLatest\(!nearBottomRef\.current\);\}\}/,'the reveal scroll keeps the reader position for a later reply');
  assert.doesNotMatch(source,/\[error,chatFailure\]\)|\[exportNotice\]\)/);
  const notices=source.slice(source.indexOf('const notices=<>'),source.indexOf('</>;',source.indexOf('const notices=<>')));
  assert.ok(notices.indexOf("role='alert'")<notices.indexOf('chatStatus?.configured'),'alerts come before the standing model notice');
});

test('status notices and alerts render inside the scroll region, not above the pinned bar',async()=>{
 const inBody=(tree,predicate)=>{const body=findNode(tree,node=>node.props?.className==='body'),outside=children(tree).filter(node=>node.props?.className!=='body'&&node.type!=='form');return Boolean(findNode(body,predicate))&&!outside.some(node=>findNode(node,predicate));};
 const loading=await renderChat(async()=>Response.json({configured:true,online:false,ready:false,evidenceSearchAvailable:true,requiresLogin:false}));
 try{assert.ok(inBody(loading.render(),node=>node.props?.className==='notice'&&/Choose Find evidence/.test(text(node))));}finally{loading.h.dispose();}
 const offline=await renderChat(async()=>Response.json({reasonCode:'AI_UNAVAILABLE'},{status:503}));
 try{assert.ok(inBody(offline.render(),node=>node.props?.role==='alert'&&/Could not connect/.test(text(node))));}finally{offline.h.dispose();}
 const rejected=await renderChat(async(url,options)=>url.endsWith('/status')?ready():options.method==='POST'?Response.json({reasonCode:'USER_BUSY'},{status:429}):ready());
 try{
  let tree=rejected.render();findNode(tree,node=>node.type==='textarea').props.onChange({target:{value:'Explain this county.'}});tree=rejected.render();
  await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});
  tree=rejected.render();assert.ok(inBody(tree,node=>node.props?.role==='alert'&&/already have a question in progress/.test(text(node))));
  assert.equal(findNode(findNode(tree,node=>node.type==='form'&&node.props.className==='composer'),node=>node.props?.role==='alert'),undefined);
 }finally{rejected.h.dispose();}
});

test('the pinned action row states each mode\'s trust boundary without opening options',async()=>{
 const line=tree=>text(findNode(findNode(tree,node=>node.props?.className==='actions'),node=>node.type==='small'));
 const plain=await renderChat();
 try{
  let tree=plain.render();assert.match(line(tree),/^AI can make mistakes · check sources/);assert.doesNotMatch(line(tree),/no account needed/);
  findNode(tree,node=>node.type==='button'&&text(node)==='Evidence').props.onClick();
  tree=plain.render();assert.match(line(tree),/^Released records · no model required · unsupported answers withheld/);
 }finally{plain.h.dispose();}
 const sample={...focus,context:{...focus.context,selection:{kind:'subsurface',tileId:'tile-160-255',recordId:'synthetic-core',intervalIndex:1}}};
 const source=await renderChat(async()=>ready(),{focus:sample,place:''});
 try{assert.match(line(source.render()),/^Source summary · no model required · not admitted evidence/);}finally{source.h.dispose();}
});

test('the dialog keeps its accessible name while duplicate map context is removed',async()=>{
 const {h,render}=await renderChat();
 try{
  const tree=render();
  assert.match(text(findNode(tree,node=>node.props?.className==='identity')),/AI assistant/);
  const scope=findNode(tree,node=>node.props?.['aria-label']==='AI question context');
  assert.equal(scope.type,'details');assert.equal(scope.props.open,undefined);
  assert.match(text(scope),/Synthetic county.*Synthetic source context/);
  assert.equal(findNode(tree,node=>node.type==='textarea').props.placeholder,'Ask KFM AI about anything…');
 }finally{h.dispose();}
 const page=await readFile(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.match(page,/<h2 id="qwen-panel-title">Chat with KFM<\/h2>/);
 assert.doesNotMatch(page,/className="qwen-context-strip"/);
});

test('Find has a dedicated result region and retains a long conversation reader position and draft',async()=>{
 const discovery={query:'',items:[],status:'',busy:false,onQuery(){},onChoose(){}};
 const props={focus,discovery};
 const {h,render}=await renderChat(async(url,options)=>url.endsWith('/status')?ready():options.method==='POST'?Response.json({id:'long-turn'}):Response.json({id:'long-turn',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',interpretation:'Synthetic long discussion. '.repeat(200)}}),props);
 try{
  let tree=render();findNode(tree,node=>node.type==='button'&&text(node)==='Ask').props.onClick();tree=render();
  findNode(tree,node=>node.type==='textarea').props.onChange({target:{value:'Explain this synthetic county.'}});tree=render();
  await findNode(tree,node=>node.type==='form'&&node.props.onSubmit).props.onSubmit({preventDefault(){},currentTarget:{}});render();await settle();tree=render();
  const log=findNode(tree,node=>node.props?.role==='log'),body=findNode(tree,node=>node.props?.className==='body');
  const scroll={scrollTop:280,getBoundingClientRect:()=>({bottom:400}),scrollTo({top}){this.scrollTop=top;}};
  body.props.ref.current=scroll;log.props.ref.current={getBoundingClientRect:()=>({bottom:1800})};body.props.onScroll();
  findNode(tree,node=>node.type==='textarea').props.onChange({target:{value:'Ellsworth'}});tree=render();
  findNode(tree,node=>node.type==='button'&&text(node)==='Find').props.onClick();
  const results={...discovery,query:'Ellsworth',items:[{id:'county:ellsworth',kind:'county',title:'Ellsworth County',subtitle:'Synthetic fixture · source context'}]};
  tree=render({...props,discovery:results});
  const search=findNode(tree,node=>node.props?.['aria-label']==='Place and layer discovery'),conversation=findNode(tree,node=>node.props?.role==='log');
  assert.ok(search);assert.equal(children(search)[0].props.id,'global-search-results','results lead their own scroll region');
  assert.equal(findNode(search,node=>node.props?.role==='log'),undefined,'long chat cannot push results below the visible region');
  assert.match(text(conversation),/Synthetic long discussion/,'the existing thread remains mounted');
  assert.equal(findNode(tree,node=>node.props?.ref===body.props.ref).props.hidden,true);
  assert.equal(findNode(tree,node=>node.props?.className==='options').props.hidden,true,'irrelevant answer options do not consume Find height');
  assert.equal(scroll.scrollTop,280,'Find never scrolls the conversation');
  findNode(tree,node=>node.type==='button'&&text(node)==='Ask').props.onClick();tree=render({...props,discovery:results});
  assert.equal(findNode(tree,node=>node.props?.ref===body.props.ref).props.hidden,false);
  assert.equal(scroll.scrollTop,280,'return restores the same reader position');
  assert.equal(findNode(tree,node=>node.type==='textarea').props.value,'Ellsworth','switching intent preserves the draft');
 }finally{h.dispose();}
});

test('opening requests apply before the first editable paint and never erase input arriving before passive effects',async()=>{
 for(const initial of ['', 'Explain the selected county']){
  const queries=[],discovery={query:'',items:[],status:'',busy:false,onQuery:value=>queries.push(value),onChoose(){}};
  const props={focus,discovery,active:false};
  const {h}=await renderChat(async()=>ready(),props);
  try{
   const opened={...props,active:true,draftRequest:{id:1,value:initial,intent:'find'}};
   h.render(h.exports.default,opened);
   // React commits layout effects before paint, while a visitor can type before
   // passive effects flush. Exercise the actual input handler in that window.
   h.commitLayout();
   let tree=h.render(h.exports.default,opened);
   const textarea=findNode(tree,node=>node.type==='textarea');
   assert.equal(textarea.props.value,initial,'the opening draft is applied before the input becomes editable');
   textarea.props.onChange({target:{value:'Ellsworth'}});
   h.commit();tree=h.render(h.exports.default,opened);h.commit();
   assert.equal(findNode(tree,node=>node.type==='textarea').props.value,'Ellsworth','a late opening effect cannot clear a visitor edit');
   assert.equal(queries.at(-1),'Ellsworth');
   // Parent result refreshes can recreate the request object without granting
   // the already-consumed request permission to replace the draft again.
   tree=h.render(h.exports.default,{...opened,draftRequest:{...opened.draftRequest}});h.commit();
   tree=h.render(h.exports.default,opened);
   assert.equal(findNode(tree,node=>node.type==='textarea').props.value,'Ellsworth');
  }finally{h.dispose();}
 }
});

test('page record Ask callbacks select Ask repeatedly without losing the draft, context or conversation or submitting',async()=>{
 const page=ts.createSourceFile('page.tsx',await readFile(new URL('../app/page.tsx',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const nodes=[];const visit=node=>{nodes.push(node);ts.forEachChild(node,visit);};visit(page);
 const attribute=(node,name)=>node.attributes.properties.find(item=>item.name?.getText(page)===name)?.initializer;
 const evaluate=(node,scope)=>new Function(...Object.keys(scope),ts.transpileModule(`return (${node.getText(page)});`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText)(...Object.values(scope));
 const declaration=name=>{const node=nodes.find(node=>ts.isVariableDeclaration(node)&&node.name.getText(page)===name);assert.ok(node,name);return node.initializer;};
 const callbacks=nodes.filter(node=>ts.isJsxAttribute(node)&&node.name.getText(page)==='onAsk').map(node=>node.initializer.expression);
 assert.equal(callbacks.length,2,'both Underground and SubsurfaceInspector page callbacks are exercised');
 const record=nodes.find(node=>ts.isJsxElement(node)&&node.openingElement.tagName.getText(page)==='button'&&node.children.some(child=>ts.isJsxText(child)&&child.text.trim()==='Ask AI about this record'));
 callbacks.push(attribute(record.openingElement,'onClick').expression);
 const elements=nodes.filter(node=>ts.isJsxSelfClosingElement(node)||ts.isJsxOpeningElement(node));
 const find=elements.find(node=>attribute(node,'aria-label')?.text==='Find a county or place');
 const toggle=elements.find(node=>node.tagName.getText(page)==='InspectionPanelSwitch'&&attribute(node,'active')?.text==='evidence');
 const recordFocus={...focus,context:{...focus.context,frame:2020,layers:['counties','geology']}};
 for(const isCompact of [false,true]){
  const calls=[],timers=[];let focused='';
  const inputRef={current:{value:'',focus(){focused='composer';}}};
  const props={focus:recordFocus,initialMode:'explore',inputRef,discovery:{query:'',items:[],status:'',busy:false,onQuery(){},onChoose(){}}};
  const {h,render}=await renderChat(async(url,options)=>{
   calls.push({url,method:options.method});
   return url.endsWith('/status')?ready():options.method==='POST'?Response.json({id:'retained-turn'}):Response.json({id:'retained-turn',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',interpretation:'Retained county discussion.'}});
  },props);
  try{
   const state={draftRequest:undefined};
   const scope={useCallback:fn=>fn,isCompact,globalSearchInputRef:inputRef,qwenReturnRef:{current:null},mapUtilityReturnRef:{current:null},qwenPanelRef:{current:{querySelector:()=>({focus(){focused='close';}})}},document:{activeElement:null},HTMLElement:class {},window:{setTimeout:fn=>timers.push(fn)},setAssistantDraftRequest:update=>{state.draftRequest=update(state.draftRequest);},fetch(){assert.fail('opening a composer cannot request the network');}};
   for(const key of ['PrimaryWorkspace','GuideOpen','WelcomeSourcesOpen','QwenOpen','ChatLayoutSuspended','HelpOpen','MapUtilityOpen','MapQueryCandidates','LeftOpen','RightOpen','TimelineOpen'])scope['set'+key]=value=>{state[key]=value;};
   for(const name of ['dismissMapUtilityWithoutFocus','openQwenCompanion','openAtlasComposer'])scope[name]=evaluate(declaration(name),scope);
   const draw=()=>render({...props,draftRequest:state.draftRequest});
   const press=(tree,label)=>findNode(tree,node=>node.type==='button'&&node.props.children===label).props.onClick();
   let tree=draw();
   findNode(tree,node=>node.type==='textarea').props.onChange({target:{value:'Explain this county.'}});tree=draw();
   await findNode(tree,node=>node.type==='form').props.onSubmit({preventDefault(){},currentTarget:{}});draw();await settle();tree=draw();
   const conversation=text(findNode(tree,node=>node.props?.role==='log'));
   assert.match(conversation,/Retained county discussion/);
   for(const callback of callbacks)for(const previous of ['Find','Evidence']){
    press(tree,previous);tree=draw();
    const draft=`Unsent ${previous} question about the selected record`;
    inputRef.current.value=draft;findNode(tree,node=>node.type==='textarea').props.onChange({target:{value:draft}});tree=draw();
    const priorRequest=state.draftRequest;
    evaluate(attribute(toggle,'onQwen').expression,scope)();tree=draw();
    assert.equal(state.draftRequest,priorRequest,'generic panel toggle issues no mode request');
    assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children===previous).props['aria-pressed'],true);
    timers.splice(0).forEach(fn=>fn());
    for(let repeat=0;repeat<2;repeat++){
     if(repeat){press(tree,previous);tree=draw();}
     const id=state.draftRequest?.id??0,before=calls.length;
     evaluate(callback,scope)();
     assert.equal(calls.length,before,'the actual page handler performs no request');
     assert.deepEqual(state.draftRequest,{id:id+1,value:draft,intent:'explore'});
     tree=draw();await settle();tree=draw();
     assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children==='Ask').props['aria-pressed'],true);
     assert.equal(findNode(tree,node=>node.type==='textarea').props.value,draft);
     assert.equal(text(findNode(tree,node=>node.props?.role==='log')),conversation);
     assert.match(text(findNode(tree,node=>node.props?.['aria-label']==='AI question context')),/Synthetic county.*Synthetic source context/);
     assert.equal(props.focus,recordFocus);assert.deepEqual(recordFocus.context,{...focus.context,frame:2020,layers:['counties','geology']});
     assert.equal(state.QwenOpen,true);assert.equal(state.PrimaryWorkspace,'map');
     timers.splice(0).forEach(fn=>fn());assert.equal(focused,'composer');
     // Passive effects retain the pre-existing readiness GET; opening never creates a job.
     assert.ok(calls.slice(before).every(call=>call.url.endsWith('/status')&&call.method==='GET'));
    }
   }
   evaluate(attribute(find,'onClick').expression,scope)();tree=draw();tree=draw();
   assert.equal(state.draftRequest.intent,'find');
   assert.equal(findNode(tree,node=>node.type==='button'&&node.props.children==='Find').props['aria-pressed'],true);
   assert.equal(findNode(tree,node=>node.type==='textarea').props.value,inputRef.current.value);
   assert.equal(calls.filter(call=>call.method==='POST').length,1,'only the explicitly submitted setup conversation sent a question');
  }finally{h.dispose();}
 }
});

test('discussion formatting keeps model HTML as text and renders headings and lists semantically',async()=>{
 const {h}=await renderChat();
 try{
  const tree=h.exports.DiscussionText({value:'## A useful explanation\n\n- First idea\n- Second idea\n\n1. Inspect a source\n2. Check its date\n\n<img src=x onerror=alert(1)>'});
  assert.equal(text(findNode(tree,n=>n.type==='h4')),'A useful explanation');
  assert.equal(all(tree,n=>n.type==='li').length,4);
  assert.equal(findNode(tree,n=>n.type==='img'),undefined);
  assert.match(text(tree),/<img src=x onerror=alert\(1\)>/);
  assert.equal(findNode(tree,n=>n.props?.dangerouslySetInnerHTML),undefined);
 }finally{h.dispose();}
});

async function discoveryKeyboardHarness(){
 const queries=[],chosen=[],items=['Alluvial aquifer','Dakota aquifer','Glacial Drift aquifer'].map((title,index)=>({id:String(index),kind:'source',title,subtitle:'Synthetic source context'}));
 const props={focus,discovery:{query:'water',items,status:'3 available matches.',busy:false,onQuery:value=>queries.push(value),onChoose:id=>chosen.push(id)}};
 const chat=await renderChat(async()=>{throw new Error('Find must not call AI');},props);
 let tree=chat.render();findNode(tree,node=>node.type==='textarea').props.onChange({target:{value:'water'}});tree=chat.render();
 let focused='input',submissions=0;
 const buttons=items.map((_,index)=>({focus(){focused=index;}}));
 const container={querySelector:()=>buttons[0],querySelectorAll:()=>buttons,contains:target=>buttons.includes(target)};
 const input={value:'water',selectionStart:5,selectionEnd:5,focus(){focused='input';},form:{requestSubmit(){submissions++;}}};
 const attach=next=>{
  const field=findNode(next,node=>node.type==='textarea'),list=findNode(next,node=>node.props?.id==='global-search-results');
  field.props.ref.current=input;if(list)list.props.ref.current=container;
  return {tree:next,field,list};
 };
 const keys=(key,overrides={})=>{let prevented=false;const event={key,shiftKey:false,ctrlKey:false,altKey:false,metaKey:false,defaultPrevented:false,nativeEvent:{isComposing:false,keyCode:0},preventDefault(){prevented=true;},...overrides};return {event,prevented:()=>prevented};};
 return {...chat,queries,chosen,buttons,container,input,attach,keys,initial:attach(tree),focused:()=>focused,submissions:()=>submissions};
}

test('Find supports arrow and boundary keys between results, then returns to the draft without choosing',async()=>{
 const h=await discoveryKeyboardHarness();
 try{
  const {field,list}=h.initial;
  const enter=h.keys('ArrowDown',{currentTarget:h.input});field.props.onKeyDown(enter.event);
  assert.equal(h.focused(),0);assert.equal(enter.prevented(),true);
  const navigate=(key,index,overrides={})=>{
   h.buttons[index].focus();
   const next=h.keys(key,{currentTarget:h.container,target:{closest:()=>h.buttons[index]},...overrides});
   list.props.onKeyDown?.(next.event);return next;
  };
  assert.equal(navigate('ArrowDown',0).prevented(),true);assert.equal(h.focused(),1);
  navigate('ArrowDown',1);assert.equal(h.focused(),2);
  navigate('ArrowDown',2);assert.equal(h.focused(),2,'last result is bounded');
  navigate('Home',2);assert.equal(h.focused(),0);
  navigate('End',0);assert.equal(h.focused(),2);
  navigate('ArrowUp',2);assert.equal(h.focused(),1);
  navigate('ArrowUp',0);assert.equal(h.focused(),'input','first result returns to the unchanged draft');
  for(const key of ['Enter',' ','Escape','Tab'])assert.equal(navigate(key,1).prevented(),false,'native activation and parent dismissal keep '+key);
  for(const overrides of [{shiftKey:true},{ctrlKey:true},{altKey:true},{metaKey:true},{defaultPrevented:true},{nativeEvent:{isComposing:true}},{nativeEvent:{keyCode:229}}]){
   assert.equal(navigate('ArrowDown',0,overrides).prevented(),false);assert.equal(h.focused(),0,'modified/composing navigation stays native');
  }
  assert.deepEqual(h.chosen,[],'navigation never selects a source');
  assert.equal(field.props.value,'water');assert.equal(h.submissions(),0);
 }finally{h.h.dispose();}
});

test('Find leaves composition, modifier keys, selections and multiline cursor movement in the message field',async()=>{
 const h=await discoveryKeyboardHarness();
 try{
  const {field}=h.initial;
  const ignored=[{nativeEvent:{isComposing:true}},{nativeEvent:{keyCode:229}},{defaultPrevented:true},{shiftKey:true},{ctrlKey:true},{altKey:true},{metaKey:true}];
  for(const overrides of ignored){const key=h.keys('ArrowDown',{currentTarget:h.input,...overrides});field.props.onKeyDown(key.event);assert.equal(key.prevented(),false);assert.equal(h.focused(),'input');}
  field.props.onCompositionStart();
  const composing=h.keys('ArrowDown',{currentTarget:h.input});field.props.onKeyDown(composing.event);assert.equal(composing.prevented(),false);field.props.onCompositionEnd();
  for(const [selectionStart,selectionEnd,value] of [[1,1,'water'],[0,5,'water'],[2,2,'wa\nter']]){
   Object.assign(h.input,{selectionStart,selectionEnd,value});const key=h.keys('ArrowDown',{currentTarget:h.input});field.props.onKeyDown(key.event);assert.equal(key.prevented(),false);assert.equal(h.focused(),'input');
  }
  const modifiedEnter=h.keys('Enter',{currentTarget:h.input,shiftKey:true});field.props.onKeyDown(modifiedEnter.event);assert.equal(modifiedEnter.prevented(),false);assert.equal(h.submissions(),0);
  for(const overrides of ignored){const key=h.keys('Enter',{currentTarget:h.input,...overrides});field.props.onKeyDown(key.event);assert.equal(key.prevented(),false);}
  const enter=h.keys('Enter',{currentTarget:h.input});field.props.onKeyDown(enter.event);assert.equal(enter.prevented(),true);assert.equal(h.submissions(),1,'ordinary Enter still submits the current mode');
 }finally{h.h.dispose();}
});

test('Find submit focuses an available match and ignores stale or empty result lists',async()=>{
 const h=await discoveryKeyboardHarness();
 try{
  await findNode(h.initial.tree,node=>node.type==='form').props.onSubmit({preventDefault(){},currentTarget:{}});
  assert.equal(h.focused(),0,'Find enters the available matches');assert.deepEqual(h.chosen,[]);
  h.input.focus();
  for(const discovery of [
   {query:'old query',items:[{id:'old',title:'Old result'}]},
   {query:'water',items:[]},
  ]){
   const state=h.attach(h.render({focus,discovery:{...discovery,status:'Updating',busy:true,onQuery:value=>h.queries.push(value),onChoose:id=>h.chosen.push(id)}}));
   await findNode(state.tree,node=>node.type==='form').props.onSubmit({preventDefault(){},currentTarget:{}});
   const key=h.keys('ArrowDown',{currentTarget:h.input});state.field.props.onKeyDown(key.event);
   assert.equal(h.focused(),'input');assert.equal(key.prevented(),false,'no handoff to unavailable results');
  }
  assert.deepEqual(h.chosen,[]);
 }finally{h.h.dispose();}
});
