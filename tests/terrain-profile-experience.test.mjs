import test from 'node:test';
import assert from 'node:assert/strict';
import {componentHarness,findNode} from './component-harness.mjs';
import {terrainModules} from './terrain-preparation-harness.mjs';
import {groundFixture} from './kansas-ground-fixtures.mjs';
const t=terrainModules['terrain-transect'],r=terrainModules['terrain-report'];
const text=n=>n==null||typeof n==='boolean'?'':typeof n==='string'||typeof n==='number'?String(n):[n?.props?.children].flat(Infinity).map(text).join(' ').replace(/\s+/g,' ');
const fixture=()=>{const bounds=[-96.588,38.987,-96.584,38.991],f=groundFixture(bounds),e={tile:{key:'ground:17/1/1',bounds},grid:f.receipt.grid,ground:f.receipt,native:null,state:'ready',error:''},line=[[-96.5879,38.989],[-96.5841,38.989]];return {e,props:{entries:[e],mode:'ground',paused:false,pending:1,drawing:{line,drawing:false,redacted:false,onStart(){},onFinish(){},onUndo(){},onClear(){}}}};};
const panel=globals=>componentHarness('app/terrain-transect-panel.tsx',{'./terrain-transect':t,'./terrain-report':r,'./terrain-transect-panel.module.css':{default:new Proxy({},{get:(_t,k)=>String(k)})}},globals);
test('adjoining tile progress retains an inspected station only while its exact source grid stays current',async()=>{
 const {e,props}=fixture(),h=await panel();try{let ui=h.render(h.exports.TerrainTransectPanel,props);findNode(ui,n=>n.type==='input').props.onChange({target:{value:'200'}});
 ui=h.render(h.exports.TerrainTransectPanel,{...props,entries:[e,{...e,tile:{key:'ground:17/2/1',bounds:[-96.584,38.987,-96.580,38.991]}}]});assert.equal(findNode(ui,n=>n.type==='input').props.value,200,'unrelated tile arrival must not reset reading');
 h.render(h.exports.TerrainTransectPanel,{...props,paused:true});ui=h.render(h.exports.TerrainTransectPanel,props);assert.equal(findNode(ui,n=>n.type==='input').props.value,200,'pause/resume retains the same source station');
 const replacement={...e,grid:{...e.grid,ground:e.grid.ground.map(()=>77)}};ui=h.render(h.exports.TerrainTransectPanel,{...props,entries:[replacement]});assert.equal(findNode(ui,n=>n.type==='input').props.value,0,'a replaced grid retires the old probe even when requestKey is reused');assert.match(text(ui),/77.000 m/);
 ui=h.render(h.exports.TerrainTransectPanel,props);findNode(ui,n=>n.type==='input').props.onChange({target:{value:'200'}}); ui=h.render(h.exports.TerrainTransectPanel,{...props,drawing:{...props.drawing,line:props.drawing.line.map(p=>[...p])}});assert.equal(findNode(ui,n=>n.type==='input').props.value,0);
 ui=h.render(h.exports.TerrainTransectPanel,{...props,mode:'surface'});assert.equal(findNode(ui,n=>n.type==='input').props.value,0);
 }finally{h.dispose();}
});
test('profile summary counts distinct tile-bound source cells, gaps and exact source-value extremes without bridging missing data',()=>{
 const {props}=fixture(),p=t.terrainTransect(props.drawing.line,props.entries,'ground');const first=p.stations[0];p.stations=[first,{...first,distance:p.length*.2},{...first,index:first.index+1,column:first.column+1,distance:p.length*.4,value:-5},{...first,distance:p.length*.6,value:null},{...first,distance:p.length*.8,value:null},{...first,distance:p.length,value:800,tile:'second-tile',requestKey:'other'}];
 const before=structuredClone(p),s=t.transectSummary(p);assert.equal(s.uniqueCells,3);assert.equal(s.missingStations,2);assert.equal(s.low.index,2);assert.equal(s.low.value,-5);assert.equal(s.high.index,5);assert.equal(s.high.value,800);assert.equal(s.runs.length,3);assert.equal(s.runs[0].start,0);assert.equal(s.runs.at(-1).end,p.length);assert.equal(s.runs[1].supported,false);assert.equal(s.runs[1].start,p.length*.5);assert.deepEqual(p,before);
 const empty=t.transectSummary({...p,stations:p.stations.map(s=>({...s,value:null}))});assert.equal(empty.low,null);assert.equal(empty.high,null);assert.equal(empty.uniqueCells,0);assert.equal(empty.runs.length,1);
});
test('extreme shortcuts inspect exact current readings and chart explains independent axes and sampled support',async()=>{
 const {props}=fixture(),h=await panel();try{let ui=h.render(h.exports.TerrainTransectPanel,props),p=t.terrainTransect(props.drawing.line,props.entries,'ground'),s=t.transectSummary(p);const button=label=>findNode(ui,n=>n.type==='button'&&text(n)===label);
 button('Highest reading').props.onClick();ui=h.render(h.exports.TerrainTransectPanel,props);assert.equal(findNode(ui,n=>n.type==='input').props.value,s.high.index);
 button('Lowest reading').props.onClick();ui=h.render(h.exports.TerrainTransectPanel,props);assert.equal(findNode(ui,n=>n.type==='input').props.value,s.low.index);assert.match(text(ui),/distinct source cells/);assert.match(text(ui),/axes scale independently/);assert.match(text(ui),/not area coverage/);
 ui=h.render(h.exports.TerrainTransectPanel,{...props,entries:[]});assert.equal(button('Lowest reading').props.disabled,true);assert.equal(button('Highest reading').props.disabled,true);assert.match(text(ui),/No supported source stations/);
 }finally{h.dispose();}
});
test('direct profile CSV uses the existing validated source-safe export and blocks hidden, moving, private or empty captures',async()=>{
 const {props}=fixture(),files=[],clicks=[],timers=[],h=await panel({Blob,URL:{createObjectURL:b=>{files.push(b);return 'blob:test';},revokeObjectURL:u=>clicks.push(u)},document:{createElement:()=>({click(){clicks.push([this.download,this.href]);}})},setTimeout:(fn,ms)=>{timers.push([fn,ms]);return 1;}});try{let ui=h.render(h.exports.TerrainTransectPanel,props);const button=()=>findNode(ui,n=>n.type==='button'&&text(n)==='Download stations · CSV');assert.ok(button(),'CSV must be available without entering Reports');assert.equal(button().props.disabled,false);button().props.onClick();assert.equal(files.length,1);assert.equal(files[0].type,'text/csv;charset=utf-8');const csv=await files[0].text();assert.match(csv,/height_source_m/);assert.match(csv,/pending_tiles_at_capture/);assert.equal(csv.split('\r\n').length,258);assert.ok(csv.includes(String(t.terrainTransect(props.drawing.line,props.entries,'ground').stations[0].value)));assert.equal(clicks[0][0],'kfm-ground-stations.csv');assert.equal(timers[0][1],1000);timers[0][0]();assert.equal(clicks.at(-1),'blob:test');
 for(const patch of [{paused:true},{drawing:{...props.drawing,redacted:true}},{entries:[]}]){ui=h.render(h.exports.TerrainTransectPanel,{...props,...patch});const b=button();if(b){assert.equal(b.props.disabled,true);b.props.onClick();}assert.equal(files.length,1);}
 }finally{h.dispose();}
});
