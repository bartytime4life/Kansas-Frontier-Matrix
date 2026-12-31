'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import core from './pollen-core.json' with {type:'json'};
import {POLLEN_SOURCE,POLLEN_GROUPS,POLLEN_ZONES,POLLEN_COUNT_METHOD,POLLEN_AGE_LIMIT,validatePollenCore,pollenSelection,pollenSelectionFromSearch,pollenCoreHref,pollenRows,pollenControls,pollenShare,pollenStats,pollenRound,pollenCsv,pollenExportJSON} from './pollen-model.mjs';
import {downloadReportText,pollenCoreAttachment} from '../research-reports.mjs';
import GuidedReportActions from '../guided-report-actions.jsx';
import '../record-research.css';
import styles from './pollen-core.module.css';
import RowsOverTime from '../rows-over-time.jsx';
import {LabControls,LabEnd,LabEndMore,LabOpening,LabPart,LabPicture,LabSay} from '../lab-frame.jsx';

// The opening's own words. The source's names for the same groups stay in the tables, the downloads and the sources.
const PLANTS={trees:'Trees and shrubs',grass:'Grass',artemisia:'Sagebrush and its kin',otherHerbs:'Other small plants'};
const LANES={trees:'Trees, shrubs',grass:'Grass',artemisia:'Sagebrush',otherHerbs:'Other plants'};
const PARTS={all:'All of it',upper:'The newer mud',lower:'The older mud'};
const GAP=4,feet=cm=>`${Math.round(cm/30.48)} feet down`,years=age=>age<100?'the newest layer':`about ${num.format(Math.round(age/100)*100)} years old`;
/** The layers from the oldest to the newest, with an empty stretch where mud is missing. */
function layersOldestFirst(rows){const old=rows.toReversed(),cut=old.findIndex(r=>r.depthCm<POLLEN_SOURCE.breakCm);return cut>0?[...old.slice(0,cut),...Array(GAP).fill(null),...old.slice(cut)]:old;}
const fullest=(rows,group)=>rows.reduce((top,r)=>pollenShare(r,group)>pollenShare(top,group)?r:top);

const num=new Intl.NumberFormat('en-US'),pct=v=>v===null?'—':`${pollenRound(v).toFixed(2)}%`;
const depthLabel=n=>`${num.format(n)} cm`;
const ageLabel=n=>`${num.format(n)} yr BP`;
function depthGeometry(rows,top,bottom,height){
 const lo=rows[0].depthCm,hi=rows.at(-1).depthCm,span=hi-lo||1,step=span>1200?400:span>600?200:100,y=d=>top+(d-lo)/span*(height-top-bottom);
 const interior=[];for(let v=Math.ceil(lo/step)*step;v<hi;v+=step)if(v-lo>span*.045&&hi-v>span*.045)interior.push(v);
 return {y,lo,hi,ticks:[lo,...interior,hi],hasBreak:lo<POLLEN_SOURCE.breakCm&&hi>POLLEN_SOURCE.breakCm};
}
function DepthGrid({geometry,left,right}){
 const {y,ticks,hasBreak}=geometry;
 return <g aria-hidden="true">{ticks.map(t=><g key={t}><line x1={left} x2={right} y1={y(t)} y2={y(t)} stroke="#73949b" strokeOpacity=".25"/><text x={left-8} y={y(t)+4} textAnchor="end" fill="#c3d8d8" fontSize="16">{t}</text></g>)}{hasBreak&&<g><line x1={left} x2={right} y1={y(POLLEN_SOURCE.breakCm)} y2={y(POLLEN_SOURCE.breakCm)} stroke="#f2a779" strokeWidth="1.3" strokeDasharray="2 5"/><text x={left-8} y={y(POLLEN_SOURCE.breakCm)+4} textAnchor="end" fill="#f2a779" fontSize="16">588</text></g>}</g>;
}
// Discrete observed-level marks, on a real depth scale and a fixed 0–100
// percentage x-axis. The two parts of the core are never connected.
function PollenDiagram({rows,selected,focus,mobile=false}){
 const groups=mobile?POLLEN_GROUPS.filter(g=>g.id===focus):POLLEN_GROUPS,w=mobile?320:980,h=Math.min(835,Math.max(350,rows.length*7+100)),left=mobile?49:76,right=w-20,top=55,bottom=30,gap=mobile?0:19,lane=(right-left-gap*(groups.length-1))/groups.length;
 const geometry=depthGeometry(rows,top,bottom,h),{y}=geometry,selectedY=y(selected.depthCm),label=`The pollen in ${rows.length} layers of mud, by depth in centimeters, deeper downward: ${groups.map(g=>PLANTS[g.id].toLowerCase()).join(', ')}. The table below has every figure.`;
 return <svg data-pollen-chart={mobile?'composition-mobile':'composition-desktop'} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className={styles.chart}><title>{label}</title><text x={left-8} y="16" textAnchor="end" fill="#bed4d6" fontSize="16">Depth</text><text x={left-8} y="30" textAnchor="end" fill="#bed4d6" fontSize="16">cm</text><DepthGrid geometry={geometry} left={left} right={right}/>
  {groups.map((g,i)=>{const x=left+i*(lane+gap),active=g.id===focus;return <g key={g.id} data-pollen-group={g.id} data-lane-width={lane}><text x={x+lane/2} y="18" textAnchor="middle" fill={g.color} fontSize={mobile?16:15.2} fontWeight="700">{mobile?PLANTS[g.id]:LANES[g.id]}</text>{[0,50,100].map(t=><g key={t}><line x1={x+lane*t/100} x2={x+lane*t/100} y1={top} y2={h-bottom} stroke="#78969d" strokeOpacity=".28"/><text x={x+lane*t/100} y="39" textAnchor={t===0?'start':t===100?'end':'middle'} fill="#c4d9d9" fontSize="16">{t}%</text></g>)}
   {rows.map((r,j)=>{const value=pollenShare(r,g.id),cy=y(r.depthCm),distance=Math.min(j?cy-y(rows[j-1].depthCm):Infinity,j+1<rows.length?y(rows[j+1].depthCm)-cy:Infinity),thick=Math.max(.6,Math.min(3.6,distance*.62));return <g key={r.depthCm} data-pollen-mark="true" data-pollen-depth={r.depthCm}><title>{depthLabel(r.depthCm)} · {g.label}: {r.counts[g.id]}/{r.denominator} ({pct(value)})</title>{value===0?<circle cx={x} cy={cy} r={1.35} fill={g.color}/>:<rect x={x} y={cy-thick/2} width={lane*value/100} height={thick} rx=".6" fill={g.color} opacity={active?1:.85}/>}</g>;})}
   </g>;})}
  <g aria-hidden="true"><line x1={left-3} x2={right+3} y1={selectedY} y2={selectedY} stroke="#f5d99b" strokeWidth="1.4" strokeDasharray="5 3"/><circle cx={left-4} cy={selectedY} r="3" fill="#f5d99b"/></g><text x={(left+right)/2} y={h-6} textAnchor="middle" fill="#bcd1d4" fontSize={mobile?16:15.2}>{mobile?'Share of the pollen counted':'Share of the pollen counted in each layer'}</text>
 </svg>;
}
function AgeDiagram({rows,controls,mobile=false}){
 const w=mobile?320:680,h=Math.min(570,Math.max(270,rows.length*5+80)),left=mobile?49:75,right=w-(mobile?13:28),top=35,bottom=38,geometry=depthGeometry(rows,top,bottom,h),{y}=geometry,x=v=>left+(right-left)*v/35000;
 const ticks=mobile?[0,10000,20000,30000]:[0,10000,20000,30000,35000],label='The age of each layer by its depth, with the laboratory dates and their margins. The line stops where mud is missing. The table below has every date.';
 return <svg data-pollen-chart={mobile?'age-mobile':'age-desktop'} viewBox={`0 0 ${w} ${h}`} className={styles.chart} role="img" aria-label={label}><title>{label}</title><text x={left-8} y="12" textAnchor="end" fill="#bcd1d4" fontSize="16">Depth</text><text x={left-8} y="25" textAnchor="end" fill="#bcd1d4" fontSize="16">cm</text><DepthGrid geometry={geometry} left={left} right={right}/>{ticks.map(t=><g key={t}><line x1={x(t)} x2={x(t)} y1={top} y2={h-bottom} stroke="#78969d" strokeOpacity=".24"/><text x={x(t)} y={h-19} textAnchor="middle" fill="#c4d9d9" fontSize="16">{t===0?'0':`${t/1000}k`}</text></g>)}
  {['upper','lower'].map(zone=>{const section=rows.filter(r=>zone==='upper'?r.depthCm<POLLEN_SOURCE.breakCm:r.depthCm>POLLEN_SOURCE.breakCm);return section.length>1?<polyline key={zone} data-age-segment={zone} points={section.map(r=>`${x(r.modelAgeBp)},${y(r.depthCm)}`).join(' ')} fill="none" stroke="#8fd0c5" strokeWidth="1.1" strokeOpacity=".65"/>:null;})}
  {rows.map(r=><circle key={r.depthCm} cx={x(r.modelAgeBp)} cy={y(r.depthCm)} r="1.7" fill="#8fd0c5"><title>{depthLabel(r.depthCm)} · modeled {ageLabel(r.modelAgeBp)}</title></circle>)}
  {controls.map(c=>{const cy=y(c.depthCm),lo=x(c.ageBp-c.sdYounger),hi=x(c.ageBp+c.sdOlder),color=c.usedInModel?'#f1d29b':'#f6a080';return <g key={c.depthCm} data-date-control={c.usedInModel?'used':'rejected'}><title>{depthLabel(c.depthCm)} · {ageLabel(c.ageBp)} +{c.sdOlder}/−{c.sdYounger} SD · {c.usedInModel?'used in NAPD 1':'rejected'}</title><line x1={lo} x2={hi} y1={cy} y2={cy} stroke={color} strokeWidth="2" strokeDasharray={c.usedInModel?undefined:'3 2'}/><line x1={lo} x2={lo} y1={cy-3} y2={cy+3} stroke={color}/><line x1={hi} x2={hi} y1={cy-3} y2={cy+3} stroke={color}/><circle cx={x(c.ageBp)} cy={cy} r="4" fill={c.usedInModel?color:'#102b36'} stroke={color} strokeWidth="1.7"/></g>;})}
  <text x={(left+right)/2} y={h-3} textAnchor="middle" fill="#bcd1d4" fontSize={mobile?16:15.2}>{mobile?'Radiocarbon years, not calendar years':'Radiocarbon years, not calendar years'}</text>
 </svg>;
}
function SampleInspector({row}){
 return <aside className={styles.inspector} data-pollen-selected={row.depthCm}><span className="kfm-context-badge">One layer</span><h3>{depthLabel(row.depthCm)}</h3><div className={styles.selectedFacts}><div><strong>{num.format(row.denominator)}</strong><span>Pollen grains counted</span></div><div><strong>{num.format(row.modelAgeBp)}</strong><span>Years old, by the study</span></div></div>
  <div className={styles.compositionStrip} aria-hidden="true">{POLLEN_GROUPS.map(g=><i key={g.id} style={{width:`${pollenShare(row,g.id)}%`,background:g.color}}/>)}</div><ul className={styles.groupList}>{POLLEN_GROUPS.map(g=><li key={g.id}><span className={styles.groupDot} style={{background:g.color}}/><div><strong>{PLANTS[g.id]}</strong><small>{num.format(row.counts[g.id])} counted</small></div><b>{pct(pollenShare(row,g.id))}</b></li>)}</ul><p>Rounded shares may not add up to exactly 100%.</p><p className={styles.subtle}>Where few grains were counted, the share is less sure. It is a share of the pollen, not of the land.</p>
 </aside>;
}
function SectionStats({stats}){
 return <div className={styles.statTable}><h3>The spread of the layers</h3><p>From {stats.levels} layers, with {num.format(stats.minimumCount)} to {num.format(stats.maximumCount)} pollen grains counted in each. The middle values need not add up to 100%.</p><div className="kfm-research-table" role="region" tabIndex={0} aria-label="Sample-level pollen share summaries"><table><thead><tr><th scope="col">Group</th><th scope="col">Lowest</th><th scope="col">Middle</th><th scope="col">Highest</th></tr></thead><tbody>{stats.groups.map(g=><tr key={g.id}><th scope="row"><span className={styles.groupDot} style={{background:g.color}}/>{PLANTS[g.id]}</th><td>{pct(g.min)}</td><td>{pct(g.median)}</td><td>{pct(g.max)}</td></tr>)}</tbody></table></div></div>;
}
function ExactRows({rows}){
 return <div className={styles.exact}><h3>All {rows.length} layers</h3><p>Each cell has the pollen grains counted and their share of the layer.</p><div className="kfm-research-table" role="region" tabIndex={0} aria-label="Exact pollen counts and shares"><table data-pollen-levels><thead><tr><th scope="col">Depth (cm)</th><th scope="col">Years old, by the study</th><th scope="col">Grains counted</th>{POLLEN_GROUPS.map(g=><th scope="col" key={g.id}>{PLANTS[g.id]}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.depthCm}><th scope="row">{r.depthCm}</th><td>{num.format(r.modelAgeBp)}</td><td>{r.denominator}</td>{POLLEN_GROUPS.map(g=><td key={g.id}>{r.counts[g.id]} · {pct(pollenShare(r,g.id))}</td>)}</tr>)}</tbody></table></div></div>;
}
export default function PollenCore(){
 const [selection,setSelection]=useState(null),[notice,setNotice]=useState(''),[failure,setFailure]=useState(''),asked=useRef(false),[downloadStatus,setDownloadStatus]=useState('');
 useEffect(()=>{let active=true,verified=false;const sync=()=>{if(!active||!verified||window.location.pathname!=='/labs/pollen-core')return;const next=pollenSelectionFromSearch(core,window.location.search);asked.current=new URLSearchParams(window.location.search).has('depth');setSelection(asked.current?next.selection:{...next.selection,depthCm:fullest(pollenRows(core,next.selection.zone),next.selection.group).depthCm});setNotice(next.notice);};validatePollenCore(core).then(()=>{verified=true;sync();},()=>{if(active)setFailure('The pollen counts did not load. You can read them at the original archive.');});window.addEventListener('popstate',sync);return()=>{active=false;window.removeEventListener('popstate',sync);};},[]);
 const choose=useCallback(changes=>{if(!selection)return;if('depthCm' in changes)asked.current=true;
  // Until somebody picks a layer, every part of the lab shows the one with the most of the chosen plant.
  const wanted=pollenSelection(core,{...selection,...changes}),next=asked.current?wanted:{...wanted,depthCm:fullest(pollenRows(core,wanted.zone),wanted.group).depthCm};window.history.replaceState(window.history.state,'',pollenCoreHref({...next,snapshotSha256:core.projectionSha256}));setSelection(next);setNotice('');setDownloadStatus('');},[selection]);
 const rows=selection?pollenRows(core,selection.zone):[],selected=selection?rows.find(r=>r.depthCm===selection.depthCm):null,controls=selection?pollenControls(core,selection.zone):[],stats=pollenStats(rows),position=selected?rows.indexOf(selected):-1;
 const download=format=>{try{downloadReportText(`kfm-cheyenne-bottoms-${selection.zone}.${format}`,format==='csv'?pollenCsv(core,selection):pollenExportJSON(core,selection),format==='csv'?'text/csv;charset=utf-8':'application/json');setDownloadStatus(`${format.toUpperCase()} is ready.`);}catch{setDownloadStatus('This browser could not prepare the download.');}};
 const layers=selection?layersOldestFirst(rows):[],group=selection&&POLLEN_GROUPS.find(g=>g.id===selection.group),shares=selection?rows.map(r=>pollenShare(r,selection.group)):[],tall=Math.ceil(Math.max(10,...shares)/10)*10,line=tall>60?50:tall>30?20:10;
 const middle=zone=>pollenStats(pollenRows(core,zone)).groups.find(g=>g.id===selection.group).median,both=selection?.zone==='all',cutAt=layers.indexOf(null);
 const tell=i=>layers[i]?`${feet(layers[i].depthCm)}, ${years(layers[i].modelAgeBp)}: ${Math.round(pollenShare(layers[i],selection.group))}%`:'Some mud is missing here, so the years jump';
 // The missing mud holds no layer to choose, so a step into it goes on to the far side.
 const pick=i=>choose({depthCm:(layers[i]??layers[i>layers.indexOf(selected)?cutAt+GAP:cutAt-1]).depthCm});
 return <main className="kfm-look kfm-research-page" data-pollen-core={selection?'ready':failure?'unavailable':'checking'}><div className="kfm-research-frame">
  <LabOpening question="What grew at Cheyenne Bottoms in the ice age?" busy={!selection&&!failure}>
   <LabPicture note={selection&&<>One bar is one layer of mud, the oldest on the left. Taller means more of its pollen was {PLANTS[selection.group].toLowerCase()}.</>}>{failure?<p role="status">{failure}</p>:!selection?<p role="status">Loading the pollen counts…</p>
    :<RowsOverTime dates={layers.map((r,i)=>r?String(r.depthCm):`gap-${i}`)} rows={[{name:'',items:layers.map(r=>r&&[[0,pollenShare(r,selection.group),group.color]])}]} max={tall} lines={[{at:line,label:`${line}% of the pollen`}]} marks={both?[{i:Math.round(cutAt/2),text:'24,000 to 30,000 years old'},{i:cutAt+GAP+6,text:'Under 11,000'}]:[{i:Math.round(layers.length/2),text:selection.zone==='lower'?'24,000 to 30,000 years old':'Under 11,000 years old'}]} chosen={layers.indexOf(selected)} name={`${PLANTS[selection.group]}, share of the pollen in each layer, from the oldest to the newest`} tell={tell} onPick={pick}/>}</LabPicture>
   {selection&&<LabSay>{PLANTS[selection.group]} left <strong>{Math.round(middle('lower'))}%</strong> of the pollen in a typical layer of the older mud, and <strong>{Math.round(middle('upper'))}%</strong> in the newer mud.</LabSay>}
   {selection&&<LabControls>
    <label>Plant<select aria-label="Plant" value={selection.group} onChange={e=>choose({group:e.target.value})}>{POLLEN_GROUPS.map(g=><option key={g.id} value={g.id}>{PLANTS[g.id]}</option>)}</select></label>
    <label>Mud<select aria-label="Mud" value={selection.zone} onChange={e=>choose({zone:e.target.value})}>{Object.keys(POLLEN_ZONES).map(key=><option key={key} value={key}>{PARTS[key]}</option>)}</select></label>
   </LabControls>}
  </LabOpening>
  {selection&&<>
   {notice&&<p className="kfm-research-boundary" role="status">{notice}</p>}
   <LabPart title="All four plant groups" hint="And one layer up close"><section id="pollen-composition" className={styles.part}>
    <div className="kfm-research-controls"><label>Layer<select aria-label="Layer" value={selected.depthCm} onChange={e=>choose({depthCm:Number(e.target.value)})}>{rows.map(r=><option key={r.depthCm} value={r.depthCm}>{depthLabel(r.depthCm)} down, {years(r.modelAgeBp)}</option>)}</select></label></div>
    <div className="kfm-research-actions"><button type="button" disabled={position===0} onClick={()=>choose({depthCm:rows[position-1].depthCm})}>One layer up</button><button type="button" disabled={position===rows.length-1} onClick={()=>choose({depthCm:rows[position+1].depthCm})}>One layer down</button></div>
    <p>Each mark is one layer of mud. Deeper is older. The dashed gold line is the layer you chose. The orange dotted line at 588 cm is where some mud is missing.</p>
    <div className={styles.analysisGrid}><div className={styles.diagram} id="pollen-diagram"><div className={styles.wideChart}><PollenDiagram rows={rows} selected={selected} focus={selection.group}/></div><div className={styles.mobileChart}><PollenDiagram rows={rows} selected={selected} focus={selection.group} mobile/></div><p className={styles.chartNote}>Nothing is filled in between the layers.</p></div><SampleInspector row={selected}/></div>
   </section></LabPart>
   <LabPart title="Every layer" hint={`${rows.length} of them`}><section id="pollen-layers" className={styles.part}><SectionStats stats={stats}/><ExactRows rows={rows}/></section></LabPart>
   <LabPart title="How old is the mud?" hint={`${controls.length} laboratory dates`}><section id="pollen-chronology" className={styles.part}>
    <p>A laboratory dated a few pieces of the mud. The study worked out the age of every other layer from those.</p>
    <div className={styles.chronologyGrid}><div className={styles.diagram}><div className={styles.wideChart}><AgeDiagram rows={rows} controls={controls}/></div><div className={styles.mobileChart}><AgeDiagram rows={rows} controls={controls} mobile/></div><div className={styles.ageLegend}><span><i className={styles.modelKey}/>Worked out by the study</span><span><i className={styles.usedKey}/>Dated in a laboratory, with its margin</span><span><i className={styles.rejectedKey}/>Dated, but set aside</span></div></div><div className={styles.chronologyNote}><h3>Take the ages with care</h3><p>These are radiocarbon years, which do not match calendar years. Old carbon in the mud can also make a layer look older than it is.</p><p>The top of the marsh mud, at 218 cm, is given as 0. Nobody dated it. The study set aside the date at 1,256 cm, and it is still drawn here.</p></div></div><div className="kfm-research-table" role="region" tabIndex={0} aria-label="Exact reported dating controls"><table data-pollen-controls><thead><tr><th scope="col">Depth (cm)</th><th scope="col">Thickness (cm)</th><th scope="col">Reported years BP</th><th scope="col">Older by up to</th><th scope="col">Younger by up to</th><th scope="col">Used by the study</th></tr></thead><tbody>{controls.map(c=><tr key={c.depthCm}><th scope="row">{c.depthCm}</th><td>{c.thicknessCm}</td><td>{num.format(c.ageBp)}</td><td>{num.format(c.sdOlder)}</td><td>{num.format(c.sdYounger)}</td><td data-rejected={!c.usedInModel?'true':undefined}>{c.usedInModel?'Used':'Rejected'}</td></tr>)}</tbody></table></div>
   </section></LabPart>
   <LabPart title="Sources and method"><section id="pollen-sources" className={styles.part}>
    <p>{POLLEN_COUNT_METHOD}</p>
    <p>{POLLEN_AGE_LIMIT}</p>
    <p>The table is an archive file dated March 23, 2000. We compared it with a second copy of the same study, and all 100 depths, ages and counts agree. It is one study checked twice, not two studies.</p><div className="kfm-source-receipt"><p>Read <time dateTime={core.capturedAt}>{core.capturedAt}</time> UTC · file check <code>{core.projectionSha256}</code></p><details><summary>The original tables</summary>{core.extracts.map(e=><p key={e.id}><a href={e.url} target="_blank" rel="noreferrer">{e.id==='raw'?'All pollen types · raw counts':'Fossil 70 harmonized counts'} ↗</a><br/>File check: <code>{e.sha256}</code></p>)}</details><p>{POLLEN_SOURCE.citation} <a href={POLLEN_SOURCE.doi} target="_blank" rel="noreferrer">DOI ↗</a>. Acknowledge the contributors and the North American Pollen Database.</p></div><div className="kfm-research-actions"><Link className="kfm-action" href="/data-library?show=outside&study=ice-age-prairie" prefetch={false}>Paleoecology dataset archive</Link><Link className="kfm-action" href="/data-library?show=outside&study=ice-age-radiocarbon" prefetch={false}>Separate radiocarbon metadata</Link><Link className="kfm-action" href="/data-library?show=outside&study=research-literature&topic=prairie" prefetch={false}>Environmental literature</Link></div>
    <p>{POLLEN_SOURCE.provider}. 100 measured levels, 218 to 1,919 cm deep: 20 above the break and 80 below it. Five dating controls were used and one was rejected. <a href={POLLEN_SOURCE.rawUrl} target="_blank" rel="noreferrer">Original pollen table</a></p>
   </section></LabPart>
   <LabEnd>
    <GuidedReportActions small capture={()=>pollenCoreAttachment(selection)}/>
    <button type="button" onClick={()=>download('csv')}>Download these layers (CSV)</button>
    <button type="button" onClick={()=>download('json')}>Download the details (JSON)</button>
    <LabEndMore title="What the report shows"><div id="pollen-downloads" className="kfm-research-controls"><label>In the report<select aria-label="In the report" value={selection.reportScope} onChange={e=>choose({reportScope:e.target.value})}>{Object.entries({level:'The layer I chose',section:'All the layers I see',chronology:'The laboratory dates'}).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div></LabEndMore>
    {downloadStatus&&<p role="status">{downloadStatus}</p>}
   </LabEnd>
  </>}
 </div></main>;
}
