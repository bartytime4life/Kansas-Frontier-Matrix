'use client';
import { useId, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Map as MapLibreMap, MapLayerMouseEvent } from './maplibre-seam';
import type { Geometry } from 'geojson';
import { ARCHIVE_LAYERS, type ArchiveLayer } from './archive-layer-catalog';
import { archiveArea, archiveDetails, archiveFeatures, archiveQuery, archiveTotal, countyShapes, fetchArchive, prismScale, rowKey, rowLabel, textValue, type ArchiveAnswer } from './archive-layer-data';
import styles from './archive-layer-control.module.css';
import { defaultArchiveView, stormBounds, stormDateError, type ArchiveView, type ArchiveViews } from './archive-layer-view';

type PageReceipt = Pick<ArchiveAnswer,'generatedAt'|'count'|'cache'|'total'|'totalCapped'|'hasMore'>;
type Loaded = { rows: ArchiveAnswer['rows']; shapes: Map<string,Geometry>; scope: string; query: Record<string,string>; received: PageReceipt[] };
type Props = { mapRef: RefObject<MapLibreMap | null>; styleReady: boolean; selected: readonly string[]; shown: ReadonlySet<string>; onChange: (ids: string[]) => void; onInspect: (id: string) => void; pickingEnabled: () => boolean; views: ArchiveViews; onView: (id: string, view: ArchiveView) => void };
const DISPLAY_LIMIT=1000, DRAW_NOTICE_MS=10000;
const stamp = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : 'not supplied';

const climateMeasures=[['ppt','Precipitation'],['tmax','Maximum temperature'],['tmin','Minimum temperature'],['tmean','Mean temperature'],['tdmean','Dew point'],['vpdmin','Minimum vapor-pressure deficit'],['vpdmax','Maximum vapor-pressure deficit'],['soltotal','Solar irradiance · horizontal'],['solslope','Solar irradiance · terrain slope']] as const;

export function ArchiveLayerControl(props: Props) {
  return <>{ARCHIVE_LAYERS.map(layer => <ArchiveLayerRow key={layer.id} {...props} layer={layer}/>)}</>;
}
function ArchiveLayerRow({layer,mapRef,styleReady,selected,shown,onChange,onInspect,pickingEnabled,views,onView}: Props & {layer: ArchiveLayer}) {
  const enabled=selected.includes(layer.id);
  const [loaded,setLoaded]=useState<Loaded|null>(null),[status,setStatus]=useState('Not selected'),[loading,setLoading]=useState(false);
  const [expanded,setExpanded]=useState(false),[picked,setPicked]=useState<number|null>(null);
  const monthInput=useRef<HTMLInputElement>(null);
  const [month,setMonth]=useState(()=>defaultArchiveView().month),[variable,setVariable]=useState('ppt');
  const stormStart=useRef<HTMLInputElement>(null);
  const errorId=useId();
  const [from,setFrom]=useState(()=>`${new Date().getUTCFullYear()}-01-01`),[to,setTo]=useState(()=>new Date().toISOString().slice(0,10));
  const [detail,setDetail]=useState<{title:string; dataset:string; query:Record<string,string>; answer:ArchiveAnswer}|null>(null),[detailStatus,setDetailStatus]=useState('');
  const request=useRef<AbortController|null>(null),detailRequest=useRef<AbortController|null>(null);
  const sequence=useRef(0),enableRef=useRef(enabled),pickRef=useRef({onInspect,pickingEnabled});
  useLayoutEffect(()=>{enableRef.current=enabled;pickRef.current={onInspect,pickingEnabled};},[enabled,onInspect,pickingEnabled]);
  const prepared=useMemo(()=>loaded?archiveFeatures(layer,loaded.rows,loaded.shapes):null,[layer,loaded]);
  const scale=useMemo(()=>layer.kind==='prism'&&prepared&&loaded
    ?prismScale(prepared.collection.features.map(f=>f.properties),loaded.query.from,layer.color)
    :null,[layer.kind,layer.color,prepared,loaded]);
  const [redraw,setRedraw]=useState(0);
  const [drawing,setDrawing]=useState<{token:symbol;state:'ready'|'slow'|'failed'}|null>(null);
  const attempt=useMemo(()=>({token:Symbol(),enabled,styleReady,prepared,redraw}),[enabled,styleReady,prepared,redraw]);
  const drawState=drawing?.token===attempt.token?drawing.state:'pending';
  const drawStatus=useRef<HTMLParagraphElement>(null);
  // Rows append in delivery order. A reload clears the position. Option values
  // are local to this selector and never replace source or map identities.
  const keys=loaded?.rows.map(rowKey)??[];
  const positional=!!prepared?.duplicate||keys.includes('');
  const options=positional?keys.map((_,index)=>String(index+1)):keys;
  const pickedRow=picked===null?undefined:loaded?.rows[picked];
  const pickedGeometry=picked===null?undefined:prepared?.eligibility[picked];
  const sourceId=`kfm-${layer.id}`,layerIds=[`${sourceId}-fill`,`${sourceId}-line`,`${sourceId}-point`];

  function clearDetail() {
    const current=detailRequest.current;
    detailRequest.current=null;
    current?.abort();
    setDetail(null);
    setDetailStatus('');
  }

  async function load(more=false, restored?: ArchiveView) {
    if(layer.kind==='storms'&&!more&&stormDateError(restored?.from??from,restored?.to??to))return;
    request.current?.abort(); const controller=new AbortController();request.current=controller;
    const generation=++sequence.current;setLoading(true);setStatus('Loading archive…');
    const previous=more?loaded:null;
    const timer=setTimeout(()=>controller.abort(),90000);
    try {
      const map=mapRef.current;if(!map)throw new Error('Wait for the map before loading a layer.');
      const center=map.getCenter();
      const local=['tiger','stations','reaches','recovered'].includes(layer.kind);
      const applied=restored??{month,variable,from,to,area:''};
      const area=local?(applied.area||archiveArea([center.lng,center.lat])):'';
      const query=previous?{...previous.query,offset:String(previous.rows.length)}:archiveQuery(layer,area,applied.month,applied.variable);
      if(layer.kind==='storms'&&!previous) {query.from=applied.from;query.to=applied.to;}
      if(previous)query.limit=String(Math.min(Number(query.limit),DISPLAY_LIMIT-previous.rows.length));
      const answer=await fetchArchive(layer.dataset,query,controller.signal);
      const shapes=previous?.shapes??(layer.kind==='prism'&&answer.count?await countyShapes(controller.signal):new Map<string,Geometry>());
      controller.signal.throwIfAborted();
      if(generation!==sequence.current||!enableRef.current)return;
      const rows=previous?[...previous.rows,...answer.rows]:answer.rows;
      if(rows.length>DISPLAY_LIMIT)throw new Error('The display limit is 1,000 records. Narrow the area or date range.');
      if(!previous){setPicked(null);clearDetail();}
      const {generatedAt,count,cache,total,totalCapped,hasMore}=answer;
      setLoaded({rows,shapes,query:previous?.query??query,
        received:[...(previous?.received??[]),{generatedAt,count,cache,total,totalCapped,hasMore}],
        scope:previous?.scope??(local?`1° square around ${(Number(area.split(',')[1])+.5).toFixed(2)}°N, ${Math.abs(Number(area.split(',')[0])+.5).toFixed(2)}°W. Pan and reload to explore another area.`:layer.kind==='prism'?'4 km model grid, county summaries':layer.kind==='storms'?`${applied.from} through ${applied.to} · reported local source times`:'Retained Kansas archive; each record keeps its own dates.')});
      if(!previous)onView(layer.id,{...applied,area});
      setStatus(answer.count?'Data received':previous?'No further records returned. Previously loaded records are still displayed.':'No records for this selection. Try another area or date.');
    } catch(error) {
      if(generation!==sequence.current||!enableRef.current)return;
      const message=controller.signal.aborted?'Archive request timed out. Retry when the PC is available.':error instanceof Error?error.message:'Archive unavailable.';
      setStatus(loaded?`${message} ${layer.kind==='prism'?'The previous climate result is still available.':'Previously loaded records are still displayed.'}`:message);
    } finally {
      clearTimeout(timer);
      if(request.current===controller){request.current=null;setLoading(false);}
    }
  }
  useEffect(()=>{
    const epoch=sequence;
    const timer=setTimeout(()=>{
      if(enabled) setExpanded(true);
      else {setLoaded(null);setPicked(null);clearDetail();setLoading(false);setStatus('Not selected');}
    },0);
    return ()=>{
      clearTimeout(timer);++epoch.current;
      const active=request.current,detail=detailRequest.current;
      request.current=null;detailRequest.current=null;
      active?.abort();detail?.abort();
    };
  },[enabled]);
  useEffect(()=>{
    if(!enabled||!styleReady||loaded||request.current)return;
    const timer=setTimeout(()=>{
      const saved=views[layer.id];
      if(saved){setMonth(saved.month);setVariable(saved.variable);setFrom(saved.from);setTo(saved.to);}
      void load(false,saved);
    },0);
    return ()=>clearTimeout(timer);
    // Initial acquisition waits for a ready map. Style changes redraw retained data independently.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[enabled,styleReady]);
  useEffect(()=>{
    const map=mapRef.current;
    const {token}=attempt;
    if(!attempt.enabled||!attempt.styleReady||!attempt.prepared?.collection.features.length)return;
    if(!map){
      const timer=setTimeout(()=>setDrawing({token,state:'failed'}),0);
      return ()=>clearTimeout(timer);
    }
    let disposed=false,confirmed=false;
    const data=attempt.prepared.collection;
    const color=scale?.color??layer.color;
    const cleanup=()=>{for(const id of [...layerIds].reverse())if(map.getLayer(id))map.removeLayer(id);if(map.getSource(sourceId))map.removeSource(sourceId);};
    const pick=(event:MapLayerMouseEvent)=>{
      if(disposed||!pickRef.current.pickingEnabled())return;
      const top=map.queryRenderedFeatures(event.point)[0];
      if(top?.source!==sourceId||top.layer.id!==event.features?.[0]?.layer.id)return;
      const key=event.features?.[0]?.properties?.key;
      // archiveFeatures retains the first occurrence of each key.
      const index=typeof key==='string'?keys.indexOf(key):-1;
      if(index>=0){setPicked(index);setExpanded(true);clearDetail();pickRef.current.onInspect(layer.id);}
    };
    const slow=setTimeout(()=>{
      if(!disposed&&!confirmed)setDrawing({token,state:'slow'});
    },DRAW_NOTICE_MS);
    const frame=()=>{
      if(disposed||confirmed)return;
      confirmed=true;clearTimeout(slow);setDrawing({token,state:'ready'});
    };
    const release=()=>{
      disposed=true;clearTimeout(slow);
      // A style change or failed setup may leave only some handlers installed.
      try{map.off('idle',frame);}catch{}
      for(const id of layerIds){try{map.off('click',id,pick);}catch{}}
      try{cleanup();}catch{/* Style replacement may already have removed the source. */}
    };
    try {
      cleanup();
      const beforePoints=map.getStyle().layers.find(item=>item.id.startsWith('kfm-archive-')&&item.type==='circle')?.id;
      map.addSource(sourceId,{type:'geojson',data,attribution:`${layer.provider} · archive/reference · independent source dates`});
      map.addLayer({id:layerIds[0],type:'fill',source:sourceId,filter:['==',['geometry-type'],'Polygon'],paint:{'fill-color':color as never,'fill-opacity':scale ? (scale.stops.length ? ['case',['==',['get','value'],null],0,.55] : 0) : .12}},beforePoints);
      map.addLayer({id:layerIds[1],type:'line',source:sourceId,filter:['!=',['geometry-type'],'Point'],paint:{'line-color':layer.color,'line-width':1.5,'line-opacity':.85}},beforePoints);
      map.addLayer({id:layerIds[2],type:'circle',source:sourceId,filter:['==',['geometry-type'],'Point'],paint:{'circle-color':layer.color,'circle-radius':5,'circle-stroke-color':'#102734','circle-stroke-width':1.5}});
      for(const id of layerIds)map.on('click',id,pick);
      map.once('idle',frame);map.triggerRepaint();
      return release;
    } catch {
      release();
      const timer=setTimeout(()=>setDrawing({token,state:'failed'}),0);
      return ()=>clearTimeout(timer);
    }
    // Keys and style IDs belong to the immutable response and layer for this attempt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[attempt,mapRef,layer.id,scale]);
  async function inspect(title:string,dataset:string,query:Record<string,string>){
    detailRequest.current?.abort();const controller=new AbortController();detailRequest.current=controller;setDetail(null);setDetailStatus('Loading records…');
    const timer=setTimeout(()=>controller.abort(),25000);
    const current=()=>detailRequest.current===controller&&enableRef.current;
    try{
      const answer=await fetchArchive(dataset,query,controller.signal);
      controller.signal.throwIfAborted();
      if(current()){if(loaded)onView(layer.id,{month,variable,from,to,area:loaded.query.bbox??''});setDetail({title,dataset,query,answer});setDetailStatus(answer.count?'':'No readings in this date range.');}
    }
    catch{if(current())setDetailStatus(controller.signal.aborted?'Readings timed out. Retry when the PC is available.':'Readings unavailable. Check the date range or retry.');}
    finally{clearTimeout(timer);if(detailRequest.current===controller)detailRequest.current=null;}
  }
  const drawLabel=!prepared?.collection.features.length?'No mappable features':!styleReady?'Waiting for map style':
    drawState==='failed'?'Map drawing failed':drawState==='slow'?'Still preparing map':drawState==='ready'?'Displayed':'Preparing map';
  const appliedClimate=layer.kind==='prism'?loaded?.query:undefined;
  const climateLabel=appliedClimate
    ? `${appliedClimate.from} · ${climateMeasures.find(([id])=>id===appliedClimate.variable)?.[1]??appliedClimate.variable}`
    : '';
  const pendingClimate=appliedClimate&&(month!==appliedClimate.from||variable!==appliedClimate.variable);
  const storms=layer.kind==='storms';
  const stormError=storms?stormDateError(from,to):'';
  const stormInputs=storms?{...stormBounds,required:true,'aria-invalid':!!stormError,'aria-describedby':stormError?errorId:undefined}:{};
  const stormQuery=storms?loaded?.query:undefined;
  const pendingStorm=stormQuery&&(stormQuery.from!==from||stormQuery.to!==to);
  const stormLabel=stormQuery?`${stormQuery.from} through ${stormQuery.to}`:'';
  const lastPage=loaded?.received.at(-1);
  const stale=loaded?.received.some(answer=>answer.cache?.state==='stale');
  const totalChanged=lastPage&&loaded?.received.some(page=>page.total!==lastPage.total||page.totalCapped!==lastPage.totalCapped);
  const moreReported=loaded&&lastPage&&lastPage.count>0&&
    (lastPage.hasMore||lastPage.total!==null&&loaded.rows.length<lastPage.total);
  const hasMore=loaded&&moreReported&&loaded.rows.length<DISPLAY_LIMIT&&layer.kind!=='prism';
  const limited=loaded&&moreReported&&loaded.rows.length===DISPLAY_LIMIT;
  const baseSummary=!enabled?'Not selected':storms&&!loaded&&stormError?'Check storm dates':loading?'Loading':loaded?`${drawLabel} · ${prepared?.collection.features.length??0} features${stale?' · cached, PC unavailable':''}`:status;
  const appliedLabel=climateLabel||stormLabel;
  const summary=enabled&&appliedLabel?baseSummary+` · ${appliedLabel}${(pendingClimate||pendingStorm)&&!loading?' · Changes pending':''}`:baseSummary;
  const breakdown=prepared&&loaded?.rows.length?[
    {label:'Usable geometry',count:prepared.collection.features.length},
    {label:'No usable geometry',count:prepared.unlocated},
    {label:'Repeated ID',count:prepared.duplicate},
  ]:null;
  return <article className={`official-context-row ${styles.row}`} hidden={!shown.has(layer.id)} data-archive-layer={layer.id}>
    <div className="official-context-primary"><label className="visibility-switch"><input type="checkbox" aria-label={`${enabled?'Hide':'Show'} ${layer.title}`} checked={enabled} onChange={event=>onChange(event.target.checked?[...selected,layer.id]:selected.filter(id=>id!==layer.id))}/><span aria-hidden="true"/></label><i style={{'--swatch':layer.color} as React.CSSProperties}/><div><strong>{layer.title}</strong><small>{summary}</small></div></div>
    <details open={expanded} onToggle={event=>setExpanded(event.currentTarget.open)} className="specialty-layer-details"><summary>Archive data &amp; source details</summary><div className={`official-context-option-body ${styles.body}`}>
      <p>{layer.note}</p><small>Shared views restore the applied archive query and reload its first page. Source revisions may change the returned records.</small><a href={layer.sourceUrl} target="_blank" rel="noreferrer">{layer.provider} source documentation ↗</a>
      {layer.kind==='prism'&&<div className={styles.climateForm}><label>Month<input ref={monthInput} type="month" value={month} onInput={event=>setMonth(event.currentTarget.value)}/></label><label>Climate measure<select value={variable} onChange={event=>setVariable(event.target.value)}>{climateMeasures.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label></div>}
      {enabled&&pendingClimate&&appliedClimate&&<div className={styles.notice}>
        <p role="status">Loaded settings · {climateLabel}. {loading?'Waiting for new data.':'Load selected data to apply your changes.'}</p>
        {!loading&&<button type="button" onClick={()=>{
          setMonth(appliedClimate.from);setVariable(appliedClimate.variable);
          monthInput.current?.focus();
        }}>Restore loaded settings</button>}
      </div>}
      {['storms','stations','wind','water'].includes(layer.kind)&&<div className={styles.form}><label>From<input type="date" ref={stormStart} {...stormInputs} value={from} onInput={event=>{clearDetail();setFrom(event.currentTarget.value);}}/></label><label>Through<input type="date" {...stormInputs} value={to} onInput={event=>{clearDetail();setTo(event.currentTarget.value);}}/></label></div>}
      {enabled&&stormError&&<p id={errorId} role="status" className={styles.notice}>{stormError}</p>}
      {enabled&&stormQuery&&pendingStorm&&<div className={styles.drawFeedback}>
        <p role="status">Loaded dates · {stormLabel}. {hasMore?'The next page uses these dates.':''}</p>
        {!loading&&<button type="button" onClick={()=>{
          setFrom(stormQuery.from);setTo(stormQuery.to);stormStart.current?.focus();
        }}>Restore loaded dates</button>}
      </div>}
      {enabled&&<button type="button" disabled={loading||!styleReady||!!stormError} onClick={()=>void load()}>{loading?'Loading…':['tiger','stations','reaches','recovered'].includes(layer.kind)?'Load around map centre':'Load selected data'}</button>}
      {enabled&&!(stormError&&!loaded&&status==='Not selected')&&<p role="status">{status}</p>}
      {enabled&&loaded&&!!prepared?.collection.features.length&&<div className={styles.drawFeedback}>
        <p role="status" ref={drawStatus} tabIndex={-1}>
          {drawState==='failed'?'The map could not draw this layer. The loaded records are still available.':
           drawState==='slow'?'The map is still preparing this layer. You can wait or retry using the loaded records.':
           drawState==='ready'?'Map layer ready.':styleReady?'Preparing map…':'Waiting for map style…'}
        </p>
        {(drawState==='failed'||drawState==='slow')&&<button type="button" disabled={loading||!styleReady} onClick={()=>{
          drawStatus.current?.focus({preventScroll:true});setRedraw(n=>n+1);
        }}>Retry map drawing</button>}
      </div>}
      {loaded&&lastPage&&<>
        <p><strong>{climateLabel?`${climateLabel} · ${loaded.scope}`:loaded.scope}</strong></p><p>{loaded.rows.length}{totalChanged?' records loaded. Matching counts changed between pages':lastPage.total===null?' records loaded; this is a page of the archive':` of ${archiveTotal(lastPage)} matching records loaded`}.</p>
        {breakdown&&<div className={styles.breakdown} role="group" aria-label="Geometry of loaded records">
          <strong>Geometry of loaded records</strong>
          <div className={styles.bar} aria-hidden="true">{breakdown.map(item=><span key={item.label} style={{flexGrow:item.count}}/>)}</div>
          <dl>{breakdown.map(item=><div key={item.label}><dt>{item.label}</dt><dd>{item.count.toLocaleString('en-US')}</dd></div>)}</dl>
          {layer.kind==='prism'&&<p>{prepared?.missingValues??0} counties with geometry have no valid numeric fill.</p>}
        </div>}
        {limited&&<p className={styles.notice}>This layer reached its 1,000-record display limit. The source reports more matches. The breakdown covers only the loaded records.</p>}
        <small>Latest page delivered {stamp(lastPage.generatedAt)} · cache {lastPage.cache?.state??'not supplied'}. Source records keep their observation dates.</small>
        {loaded.received.length>1&&<details><summary>Archive page delivery details</summary><ul>{loaded.received.map((page,index)=><li key={index}>Page {index+1} · {page.count} records · {stamp(page.generatedAt)} · cache {page.cache?.state??'not supplied'}</li>)}</ul></details>}
        {stale&&<p className={styles.notice}>At least one page uses a retained cache response. Check the dates on each source record.</p>}
        {scale&&!!prepared?.collection.features.length&&(scale.notice
          ?<p className={styles.notice} role="status">{scale.notice} You can still inspect the loaded records.</p>
          :<p className={styles.legend}>
            {scale.stops.map(stop=><strong key={stop.color} style={{display:'inline-flex',alignItems:'center',gap:5,overflowWrap:'anywhere'}}>
              <span aria-hidden="true" style={{background:stop.color}}/>{stop.label} {scale.unit}
            </strong>)}
            {scale.stops.length===1?'Single county mean value':'County mean range (low to high)'} · loaded shapes only. Unfilled shapes lack a valid mean.
          </p>)}
        {!!hasMore&&<button type="button" disabled={loading} onClick={()=>void load(true)}>Load next page</button>}
        {layer.kind==='recovered'&&<a href={`/data-library?collection=${layer.reference}`}>Browse every record page in this collection →</a>}
        <label>Inspect a loaded record
          <select value={picked===null?'':options[picked]} onChange={event=>{
            const index=options.indexOf(event.target.value);
            clearDetail();setPicked(index<0?null:index);
          }}>
            <option value="">Choose a record…</option>
            {loaded.rows.map((row,index)=><option key={index} value={options[index]}>
              {positional?`Row ${index+1} · ${rowLabel(row,index)}`:rowLabel(row,index)}
              {prepared?.eligibility[index]==='duplicate'?' · Repeated ID':prepared?.eligibility[index]==='unlocated'?' · No usable geometry':''}
            </option>)}
          </select>
        </label>
        {prepared?.unlocated? <details><summary>Records without map geometry</summary><p>These records remain available in the selector. No county centroid or inferred position is substituted.</p></details>:null}
      </>}
      {pickedRow&&<section className={styles.record}><h4>{rowLabel(pickedRow,picked??0)}</h4>
        {pickedGeometry==='unlocated'&&<p className={styles.notice}>This row has no usable geometry for this layer. Its source values remain available below.</p>}
        {pickedGeometry==='duplicate'&&<p className={styles.notice}>This row repeats an earlier identifier. Its values are shown here. Only the first occurrence is eligible for the map.</p>}
        <dl>{Object.entries(layer.kind==='recovered'?{...(pickedRow.values as Record<string,unknown>),provenance:pickedRow.provenance}:pickedRow).filter(([key])=>!['geometry','geometry_geojson'].includes(key)).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{textValue(value)}</dd></div>)}</dl>
        {archiveDetails(layer,pickedRow,from,to).map(item=><button type="button" key={item.dataset} onClick={()=>void inspect(item.title,item.dataset,item.query)}>{item.title}</button>)}
      </section>}
      {detailStatus&&<p role="status">{detailStatus}</p>}
      {detail&&<section className={styles.record}><h4>{detail.title}</h4><p>{detail.answer.count ? `Rows ${Number(detail.query.offset??0)+1}–${Number(detail.query.offset??0)+detail.answer.count}` : "No rows"} of {detail.answer.total} matching records. Missing readings are not zero. Quality flags remain attached.</p>{detail.answer.count>0&&detail.answer.total!==null&&Number(detail.query.offset??0)+detail.answer.count<detail.answer.total&&<button type="button" onClick={()=>void inspect(detail.title,detail.dataset,{...detail.query,offset:String(Number(detail.query.offset??0)+detail.answer.count)})}>Next records</button>}{Number(detail.query.offset??0)>0&&<button type="button" onClick={()=>void inspect(detail.title,detail.dataset,{...detail.query,offset:"0"})}>Back to first records</button>}{detail.answer.cache?.state==='stale'&&<p className={styles.notice}>Cached readings; refresh unavailable.</p>}<p>{detail.answer.source.notes}</p><div className={styles.readings}>{detail.answer.rows.map((row,index)=><dl key={index}>{Object.entries(row).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{textValue(value)}</dd></div>)}</dl>)}</div></section>}
    </div></details>
  </article>;
}
