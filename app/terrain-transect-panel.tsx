'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {terrainTransect,transectGeometry,transectJSON,transectSummary,TRANSECT_METHOD,TRANSECT_LIMITS,type TransectCoordinate} from './terrain-transect';
import {captureTerrainReport,terrainReportCSV} from './terrain-report';
import type {TerrainTileData} from './terrain-viewport-tiles';
import type {TerrainGrid,LidarGridMode} from './kansas-lidar-grid-layer';
import styles from './terrain-transect-panel.module.css';
export type TerrainTransectDrawing={onReport?:(profile:import('./terrain-transect').TerrainTransect,pendingTiles:number)=>void;line:readonly TransectCoordinate[];drawing:boolean;onMapCenter?:()=>void;onFocusMap?:()=>void;placementStatus?:string;onStart:()=>void;onFinish:()=>void;onUndo:()=>void;onClear:()=>void;redacted:boolean};
const names={ground:'Ground',surface:'Surface',canopy:'Canopy height'};
const metres=(v:number)=>v>=1000?(v/1000).toFixed(2)+' km':v.toFixed(1)+' m';
export function TerrainTransectPanel({entries,mode,paused,pending=0,drawing:d}:{entries:readonly TerrainTileData[];mode:LidarGridMode;paused:boolean;pending?:number;drawing:TerrainTransectDrawing}){
 const profile=useMemo(()=>!paused&&!d.drawing?terrainTransect(d.line,entries,mode):null,[d.line,d.drawing,entries,mode,paused]);
 const geometry=useMemo(()=>profile?.stations.length?transectGeometry(profile):null,[profile]);
 const summary=useMemo(()=>profile?.stations.length?transectSummary(profile):null,[profile]);
 const [probe,setProbe]=useState<{line:readonly TransectCoordinate[];mode:LidarGridMode;index:number;grid:TerrainGrid|null;tile:string|null;cell:number|null}|null>(null),result=useRef<HTMLElement|null>(null),revealed=useRef<readonly TransectCoordinate[]|null>(null);
 const stationGrid=(index:number)=>{const s=profile?.stations[index];return s?.tile?entries.find(e=>e.tile.key===s.tile&&e.grid?.requestKey===s.requestKey)?.grid??null:null;};
 const index=profile&&probe&&probe.line===d.line&&probe.mode===mode&&probe.index<profile.stations.length&&probe.grid===stationGrid(probe.index)&&probe.tile===profile.stations[probe.index].tile&&probe.cell===profile.stations[probe.index].index?probe.index:Math.max(0,profile?.stations.findIndex(s=>s.value!==null)??0),sample=profile?.stations[index],point=geometry?.points[index],source=profile?.sources.find(s=>s.tile===sample?.tile);
 function inspectStation(index:number){if(!profile||paused||d.drawing||!Number.isInteger(index)||index<0||index>=profile.stations.length)return;setProbe({line:d.line,mode,index,grid:stationGrid(index),tile:profile.stations[index].tile,cell:profile.stations[index].index});}
 useEffect(()=>{if(profile?.stations.length&&revealed.current!==d.line){revealed.current=d.line;result.current?.scrollIntoView({block:'start',behavior:'auto'});}},[profile,d.line]);
 function download(kind:'json'|'csv'){
  if(!profile||paused||d.drawing||d.redacted||!profile.stations.length)return;
  const captured=kind==='csv'?captureTerrainReport(profile,pending,d.redacted):null;if(kind==='csv'&&!captured)return;
  const content=captured?terrainReportCSV(captured):transectJSON(profile),url=URL.createObjectURL(new Blob([content],{type:kind==='csv'?'text/csv;charset=utf-8':'application/json'})),a=document.createElement('a');
  a.href=url;a.download='kfm-'+mode+(kind==='csv'?'-stations.csv':'-transect.json');a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section className={styles.panel} data-terrain-transect data-drawing={d.drawing?"true":undefined} aria-label="Drawn terrain cross-section">
  <header><span>LANDSCAPE LAB</span><strong>Draw a terrain profile</strong><small>Follow a ridge, valley or canopy across loaded tiles.</small></header>
  <div className={styles.actions}><button type="button" onClick={d.onStart} disabled={paused}>{d.drawing?'Cancel drawing':'Draw a cross-section'}</button>{d.drawing&&<button data-finish-terrain-profile type="button" disabled={d.line.length<2} onClick={d.onFinish}>Finish profile</button>}</div>
  {d.drawing&&d.onMapCenter&&<button className={styles.place} data-place-map-center type="button" disabled={paused||d.line.length>=TRANSECT_LIMITS.vertices} onClick={()=>{if(!paused&&d.line.length<TRANSECT_LIMITS.vertices)d.onMapCenter?.();}}>Add map center to line <span>{d.line.length} / {TRANSECT_LIMITS.vertices}</span></button>}
  {d.drawing&&d.onFocusMap&&<button className={styles.pan} type="button" disabled={paused||d.line.length>=TRANSECT_LIMITS.vertices} onClick={()=>{if(!paused&&d.line.length<TRANSECT_LIMITS.vertices)d.onFocusMap?.();}}>Pan map with arrow keys</button>}
  {d.drawing?<><p role="status">{paused?'Wait for the map to settle before placing the next line point.':d.placementStatus||`${d.line.length} / ${TRANSECT_LIMITS.vertices} line points placed. ${d.line.length<2?'Place two different points to begin.':'Add a point or finish the profile.'}`}</p><p>{d.onMapCenter?<>Click the map, or choose Pan map with arrow keys. On the map, arrow keys move and Enter adds its center, then returns here. The center crosshair places your line; it is not a height reading. </>:<>Click the map to trace your line. </>}Finish to read already loaded source cells. Up to {TRANSECT_LIMITS.vertices} vertices; no extra profile downloads.</p></>:paused&&d.line.length>1?<p role="status">Profile paused while the layer is inactive, hidden or moving. It updates from current source tiles after settling.</p>:null}
  {d.line.length>0&&<div className={styles.secondary}><button type="button" onClick={d.onUndo}>Undo point</button><button type="button" onClick={d.onClear}>Clear line</button></div>}
  {profile?.error&&<p role="alert">{profile.error}</p>}
  {profile&&geometry&&summary&&<>
   {pending>0&&<p role="status">{pending} source tiles still arriving · this profile may be incomplete.</p>}
   <dl className={styles.stats}><div><dt>Line length ≈</dt><dd>{metres(profile.length)}</dd></div><div><dt>Supported stations</dt><dd>{profile.supported}/{profile.stations.length}</dd></div><div><dt>Source tiles</dt><dd>{profile.sources.length}</dd></div></dl>
   <p className={styles.supportText}>{summary.uniqueCells} distinct source cells · {summary.missingStations} stations without a supported height. Repeated stations in one cell are not independent measurements.</p>
   <figure ref={result}><figcaption>{names[mode]} · unscaled source metres</figcaption><svg viewBox="0 0 320 150" role="img" aria-label={`${names[mode]} cross-section: ${profile.supported} of ${profile.stations.length} stations supported, ${metres(profile.length)} approximate distance. Gaps and source boundaries split the guides; use the slider for numeric readings.`}>
    <path className={styles.axis} d="M12 12V124H308"/>
    {geometry.paths.map((path,i)=><path key={i} d={path} className={styles.guide}/>)}
    {geometry.points.map((p,i)=>p&&<circle key={i} cx={p.x} cy={p.y} r="1.35" className={styles.dot}/>)}
    {point&&<><path d={`M${point.x} 12V124`} className={styles.cursor}/><circle cx={point.x} cy={point.y} r="4" className={styles.selected}/></>}
    <text x="12" y="144">A · 0 m</text><text x="308" y="144" textAnchor="end">B · {metres(profile.length)}</text>
   </svg><svg className={styles.supportTrack} viewBox="0 0 320 12" role="img" aria-label={`Sampled station support along the line: ${profile.supported} supported and ${summary.missingStations} without heights. Not area coverage.`}>{summary.runs.map((run,i)=><rect key={i} x={12+run.start/profile.length*296} y="2" width={(run.end-run.start)/profile.length*296} height="8" className={run.supported?styles.supported:styles.missing}><title>{run.supported?'Supported stations':'Missing heights'} · {metres(run.start)}–{metres(run.end)}</title></rect>)}</svg><small className={styles.supportKey}><span>Supported stations</span><span>Missing heights</span> · not area coverage</small><div className={styles.range}><span>{profile.supported?geometry.low.toFixed(2)+'–'+geometry.high.toFixed(2)+' m':'No supported source stations'}</span><span>Reference may vary by tile</span></div></figure>
   <p className={styles.scaleNote}>Graph axes scale independently; the drawn angle is not a slope measurement. Source references may differ between tiles.</p>
   <div className={styles.shortcuts}><button type="button" disabled={!summary.low} onClick={()=>{if(summary.low)inspectStation(summary.low.index);}}>Lowest reading</button><button type="button" disabled={!summary.high} onClick={()=>{if(summary.high)inspectStation(summary.high.index);}}>Highest reading</button></div>
   <label className={styles.scrub}>Read along the line <output>{index+1}/{profile.stations.length}</output><input type="range" min="0" max={profile.stations.length-1} step="1" value={index} aria-label="Explore terrain transect stations" aria-valuetext={`Station ${index+1}, ${sample?.value===null?'no supported height':sample?.value+' source metres'}, ${sample?metres(sample.distance):''} from start`} onChange={e=>inspectStation(Number(e.target.value))}/></label>
   {sample&&<div className={styles.reading} aria-live="polite"><strong>{sample.value===null?'No supported height at this station':sample.value.toFixed(3)+' m'}</strong><span>{metres(sample.distance)} from A · {names[mode]}{mode==='canopy'?' above same-survey ground':''}</span><small>Line position: {sample.coordinate.map(v=>v.toFixed(6)).join(', ')}°</small>{source&&<><span>Row {sample.row} · column {sample.column}</span><small>Source cell center: {sample.center?.map(v=>v.toFixed(6)).join(', ')}°</small><details><summary>This station’s source</summary><dl><dt>Source</dt><dd>{source.source}</dd><dt>Vertical reference</dt><dd>{source.verticalReference}</dd><dt>Acquisition</dt><dd>{source.acquisition}</dd><dt>Source-grid spacing</dt><dd>{source.spacing.map(n=>n.toFixed(2)).join(' × ')} · {source.spacingUnits}</dd><dt>Source artifact cache time</dt><dd>{source.cacheTime??'Not supplied'}{source.stale?' · stale cache':''}</dd><dt>Request key</dt><dd>{source.requestKey}</dd></dl></details></>}</div>}
   {d.onReport&&<button className={`${styles.download} ${styles.report}`} type="button" disabled={paused||d.redacted||!profile.supported} onClick={()=>{if(!paused&&!d.drawing&&!d.redacted&&profile.supported)d.onReport?.(profile,pending);}}>Create terrain report</button>}
   <button className={styles.download} type="button" disabled={paused||d.redacted} onClick={()=>download('json')}>Download profile &amp; sources · JSON</button>
   <button className={styles.download} type="button" disabled={paused||d.redacted||!profile.supported} onClick={()=>download('csv')}>Download stations · CSV</button>
   {d.redacted&&<p>Reports and downloads are unavailable while location privacy is active.</p>}
   <p className={styles.limit}>Station counts are samples along your line, not coverage percentages. Missing stations stay gaps. Loaded source cells can be finer than the drawn 3D detail. No heights are extrapolated. Profiles follow currently loaded tiles; download to retain these readings.</p>
   <details className={styles.methods}><summary>Distance, sampling &amp; scientific limits</summary><p>{TRANSECT_METHOD}</p></details>
  </>}
 </section>;
}
