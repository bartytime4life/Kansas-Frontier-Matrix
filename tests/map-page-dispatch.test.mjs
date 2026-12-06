import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
// Main-map page wiring kept from the removed local-atlas and native-lidar-controls suites.
const compile=s=>ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;

test('hosted map mounts source status without mounting or importing the local-PC atlas control', async () => {
 const page=await readFile('app/page.tsx','utf8');
 const ast=ts.createSourceFile('page.tsx',page,ts.ScriptTarget.ES2022,true,ts.ScriptKind.TSX);
 const imports=[],mounts=[];
 function visit(node,ancestors=[]){
  if(ts.isImportDeclaration(node))imports.push(node.moduleSpecifier.text);
  if(ts.isJsxSelfClosingElement(node))mounts.push({name:node.tagName.getText(ast),ancestors});
  ts.forEachChild(node,child=>visit(child,[...ancestors,node]));
 }
 visit(ast);
 assert.equal(imports.some(name=>name.startsWith('./local-atlas')),false);
 assert.equal(mounts.some(node=>node.name==='LocalAtlasControl'),false);
 const sourceStatus=mounts.filter(node=>node.name==='HostedSourceStatus');assert.equal(sourceStatus.length,1);
 assert.ok(sourceStatus[0].ancestors.some(node=>ts.isBinaryExpression(node)&&node.operatorToken.kind===ts.SyntaxKind.AmpersandAmpersandToken
  &&node.left.getText(ast)==='sourceStatusOpen && (leftPanelMode === "layers" || leftPanelMode === "live")'), 'hosted status is only mounted in its open Layers view');
});

test('legacy local Atlas bookmarks reveal hosted source status without opening a PC utility', async () => {
 const page=await readFile('app/page.tsx','utf8');
 const ast=ts.createSourceFile('page.tsx',page,ts.ScriptTarget.ES2022,true,ts.ScriptKind.TSX),declarations=new Map();
 function visit(node){
  if(ts.isVariableDeclaration(node)&&node.initializer)declarations.set(node.name.getText(ast),node.initializer.getText(ast));
  ts.forEachChild(node,visit);
 }
 visit(ast);
 const statusStart=page.indexOf('      setSourceStatusOpen(restoredSourceStatus);',page.indexOf('  const restoreExplorerFromUrl'));
 assert.ok(statusStart>0,'execute the complete status-state assignment');
 const statusEnd=page.indexOf('      const nextMapUtilityView:',statusStart);
 assert.ok(statusEnd>statusStart,'the complete status restoration ends at the next utility decision');
 const reveal=page.slice(statusStart,statusEnd);
 const code=['restoredMapUtilityView','restoredSourceStatus','nextMapUtilityView','restoredMapUtilityOpen']
  .map(name=>{assert.ok(declarations.has(name));return `const ${name} = ${declarations.get(name)};`;}).join('\n');
 const javascript=ts.transpileModule(`${code}\n${reveal}\nreturn {view:nextMapUtilityView,open:restoredMapUtilityOpen};`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 for(const query of ['maptab=localAtlas&mapui=open','maptab=localAtlas','layers=sources','layers=sources&maptab=compare&mapui=open'])for(const mode of ['snapshot','comparison']){
  const params=new URLSearchParams(query+'&ctx=census-counties&time=1909'),original=params.toString(),actions=[];
  const result=new Function('params','nextTemporalMode','setLeftPanelMode','setLeftOpen','setSourceStatusOpen',javascript)(params,mode,
   value=>actions.push(['mode',value]),value=>actions.push(['left',value]),value=>actions.push(['sources',value]));
  assert.deepEqual(actions,[['sources',true],['left',true],['mode','layers']]);
  assert.equal(result.open,false);assert.notEqual(result.view,'localAtlas');assert.equal(params.toString(),original);
 }
});

test('hosted global click selection filters hidden official layers and yields to Underground before querying', async () => {
 const page=await readFile('app/page.tsx','utf8');
 const ast=ts.createSourceFile('page.tsx',page,ts.ScriptTarget.ES2022,true,ts.ScriptKind.TSX);let callback;
 function visit(node){
  if(ts.isCallExpression(node)&&node.expression.getText(ast)==='map.on'&&node.arguments[0]?.getText(ast)==='"click"')callback=node.arguments[1];
  ts.forEachChild(node,visit);
 }
 visit(ast);assert.ok(callback);
 const statements=[];
 for(const statement of callback.body.statements){
  if(ts.isVariableStatement(statement)&&statement.declarationList.declarations.some(node=>node.name.getText(ast)==='availableLayers'))break;
  statements.push(statement.getText(ast));
 }
 const javascript=ts.transpileModule(statements.join('\n')+'\nreturn renderedHits;',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const hidden={source:'hidden-source',layer:{id:'hidden'}},visible={source:'visible-source',layer:{id:'visible'}},registry={source:'registry',layer:{id:'registry'}},proof={source:'synthetic-proof',layer:{id:'proof'}};
 let queries=0;
 const scope={pickNativeLidarPoint:()=>false,neonClaimedMapClicksRef:{current:new WeakSet()},hasNeonLocalHit:()=>false,pickKansasSkyAircraft:()=>false,aviationPickingRef:{current:false},GEOLOGY_POINT_LAYER_IDS:[],map:{queryRenderedFeatures:()=>{queries++;return [hidden,visible,registry,proof];}},event:{point:{x:1,y:2}},undergroundOpenRef:{current:false},measureModeRef:{current:null},
  OFFICIAL_CONTEXT_BY_SOURCE_ID:{'hidden-source':{id:'hidden'},'visible-source':{id:'visible'}},officialOpacityRef:{current:{hidden:0,visible:.5}},
  findLayerByRenderer:id=>id==='registry'?{id:'registry',defaultOpacity:1}:null,opacityRef:{current:{registry:0}}};
 const handler=()=>new Function(...Object.keys(scope),javascript)(...Object.values(scope));
 assert.deepEqual(handler(),[visible,proof]);assert.equal(queries,1);assert.equal(scope.neonClaimedMapClicksRef.current.has(scope.event),false,'ordinary non-NEON fixtures are not claimed by a priority tool');
 scope.pickKansasSkyAircraft=()=>true;assert.equal(handler(),undefined);assert.equal(queries,1);scope.pickKansasSkyAircraft=()=>false;
 scope.aviationPickingRef.current=true;assert.equal(handler(),undefined);assert.equal(queries,1);scope.aviationPickingRef.current=false;
 scope.undergroundOpenRef.current=true;assert.equal(handler(),undefined);assert.equal(queries,1);
});

test('the actual main-map dispatcher preserves priority tools and lets a rendered native hit claim before underlying local/official features',async()=>{
 const source=await readFile('app/page.tsx','utf8'),ast=ts.createSourceFile('page.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let handler,append;function walk(node){if(ts.isCallExpression(node)&&node.expression.getText(ast)==='map.on'&&node.arguments[0]?.text==='click')handler=node.arguments[1];if(ts.isVariableDeclaration(node)&&node.name.getText(ast)==='appendMeasurementPoint')append=node.initializer.arguments[0];ts.forEachChild(node,walk);}walk(ast);assert.ok(handler);assert.ok(append,'actual shared measurement append callback remains available');
 for(const mode of ['native','miss','point','aviation','geology','archive']){
  const claimed=new WeakSet(),events=[],event={point:{x:1,y:2},lngLat:{lng:-96.58,lat:39.09}},scope={neonClaimedMapClicksRef:{current:claimed},aviationPickingRef:{current:mode==='aviation'},undergroundOpenRef:{current:false},measureModeRef:{current:mode==='point'?'point':null},measureCoordinatesRef:{current:[]},measureUnitRef:{current:'metric'},setMeasureCoordinateCount(){},updateMeasurementSource(){},buildMeasurementData(){},setMeasurement(){},measurementLabelFor(){return 'point';},setMeasureMode(){},announce(){},pickKansasSkyAircraft:()=>false,GEOLOGY_POINT_LAYER_IDS:mode==='geology'?['geology']:[],map:{doubleClickZoom:{enable(){}},getLayer:()=>true,queryRenderedFeatures:(_p,options)=>options?.layers?[{}]:mode==='archive'?[{source:'archive',layer:{id:'kfm-archive-native-priority'}}]:[]},OFFICIAL_CONTEXT_BY_SOURCE_ID:{},findLayerByRenderer:()=>null,opacityRef:{current:{}},officialOpacityRef:{current:{}},pickNativeLidarPoint:()=>{events.push('native');return mode==='native';},hasNeonLocalHit:()=>{events.push('underlying');return true;}};
  scope.sourceTransectSessionRef={current:false};
  scope.appendMeasurementPoint=new Function(...Object.keys(scope),compile('return ('+append.getText(ast)+');'))(...Object.values(scope));
  const run=new Function(...Object.keys(scope),compile('return ('+handler.getText(ast)+');'))(...Object.values(scope));run(event);
  if(mode==='point'){assert.equal(scope.measureModeRef.current,null);assert.deepEqual(scope.measureCoordinatesRef.current,[[event.lngLat.lng,event.lngLat.lat]]);}
  if(mode==='native'){assert.deepEqual(events,['native']);assert.equal(claimed.has(event),true);}else if(mode==='miss')assert.deepEqual(events,['native','underlying']);else{assert.deepEqual(events,[]);assert.equal(claimed.has(event),true);}
 }
});

