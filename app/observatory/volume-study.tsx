"use client";

import { type KeyboardEvent, useEffect, useEffectEvent, useRef, useState } from "react";
import { mountStorm } from "./storm-effects";
import { ArchiveMissing, eligibleScans, retrieveScan, type Sample } from "./archive-replay";
import samples from "./storm-samples.json";
import { STORM_RADARS } from "../nexrad-storms";
import type { Tornado } from "../tornado-record";
import { displacement } from "../hazard-geometry";
import { cases, readKansas } from "./kansas-volume";
import { archive, digest, initial, palette, heightLabels, radarRangeKm, readCase, renderer, start, type View, type Volume } from "./level-two";

const clamp = (x: number) => Math.max(0, Math.min(90, x));
const wrap = (x: number) => ((x % 360) + 360) % 360;

type Event = Pick<Tornado, "date" | "start" | "id">;
const timestamp = (epoch:number) => new Date(epoch).toISOString().replace("T"," ").slice(0,23);

function Scene({ volume, origin, resume, advance }: {
  volume: Volume; origin?: readonly [number, number]; resume?: View; advance?: (camera: View) => void;
}) {
  const radius = radarRangeKm(volume.site);
  const sim = volume.site === "SIM";
  const utc = (ms:number) => timestamp((volume.start ?? start) + ms);
  const defaults = { ...initial, clock:volume.elapsed };
  const [view, setView] = useState(resume
    ? { ...resume, sweep: resume.sweep <= volume.elevations.length ? resume.sweep : 0, clock: 0 }
    : defaults);
  const [playing, setPlaying] = useState(Boolean(resume));
  const [pick, setPick] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const distribution = useRef<HTMLDivElement>(null);
  const matrix = useRef<HTMLDivElement>(null);
  const cellCount = useRef<HTMLSpanElement>(null);
  const [cell, setCell] = useState(2 * palette.length + 3);
  const amount = useRef<HTMLSpanElement>(null);
  const draw = useRef<ReturnType<typeof renderer> | null>(null);
  const hits = useRef<Int32Array | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; yaw: number; elevation: number; moved: boolean } | null>(null);
  const change = (patch: Partial<View>) => {
    setPick("");
    setView(old => ({ ...old, ...patch }));
  };
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d", {willReadFrequently: true});
    if (ctx) draw.current = renderer(ctx);
    return () => { draw.current = null; hits.current = null; };
  }, []);
  useEffect(() => {
    const result = draw.current?.(volume.gates, view, volume.site, origin);
    hits.current = result?.hits ?? null;
    if (amount.current) amount.current.textContent = !result ? "Canvas unavailable"
      : result.peak === null || result.highest === null ? "No samples match the filters"
      : result.total.toLocaleString("en-US") + " gates · Peak " + result.peak.toFixed(1) + " dBZ · Highest sample "
        + result.highest.toFixed(2) + " km above " + (sim ? "grid base" : "radar");
    if (result && distribution.current) {
      const max = Math.max(1, ...result.bins);
      const buttons = distribution.current.querySelectorAll("button");
      result.bins.forEach((count, i) => {
        const button = buttons[i], lower = 20 + i * 5;
        const band = i === palette.length - 1 ? lower + "+" : lower + " to <" + (lower + 5);
        button.style.setProperty("--bar", (100 * count / max) + "%");
        button.title = band + " dBZ · " + count.toLocaleString("en-US") + " filtered gates";
        button.setAttribute("aria-label", "Set minimum to " + lower + " dBZ. " + button.title);
      });
    }
    if (matrix.current && cellCount.current) {
      const counts = result?.byHeight;
      const max = counts ? Math.max(1, ...counts) : 1;
      matrix.current.querySelectorAll<HTMLElement>("[data-bin]").forEach(node => {
        const count = counts?.[Number(node.dataset.bin)] ?? 0;
        node.style.opacity = count ? String(.25 + .75 * Math.sqrt(count / max)) : "0";
      });
      cellCount.current.textContent = counts ? counts[cell].toLocaleString("en-US") + " gates" : "Unavailable";
    }
  }, [view, volume, origin, sim, cell]);
  const clock = useRef(0);
  const finish = useEffectEvent(() => {
    if (!document.hidden) advance?.(view);
  });
  useEffect(() => {
    if (!playing) return;
    const begin = performance.now(), from = clock.current;
    const pause = () => setPlaying(false);
    const timer = window.setInterval(() => {
      const next = Math.min(volume.elapsed, Math.round(from + (performance.now() - begin) * 16));
      setView(old => ({ ...old, clock: next }));
      if (next === volume.elapsed) {
        window.clearInterval(timer);
        pause();
        finish();
      }
    }, 80);
    document.addEventListener("visibilitychange", pause);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", pause); };
  }, [playing, volume]);
  function inspect(x: number, y: number) {
    const map = hits.current, c = canvas.current;
    if (!map || !c) return;
    const box = c.getBoundingClientRect();
    const px = Math.round((x - box.left) * c.width / box.width), py = Math.round((y - box.top) * c.height / box.height);
    let best = -1, nearest = 225;
    for (let j = Math.max(0, py - 15); j < Math.min(c.height, py + 16); j++) {
      for (let i = Math.max(0, px - 15); i < Math.min(c.width, px + 16); i++) {
        const distance = (px - i) ** 2 + (py - j) ** 2, index = map[j * c.width + i];
        if (distance < nearest && index >= 0) { best = index; nearest = distance; }
      }
    }
    if (best < 0) { setPick("No visible sample nearby."); return; }
    const [east, north, height, dbz, sweep, ms] = volume.gates.subarray(best, best + 6);
    if(sim){setPick(dbz+" synthetic dBZ · East "+east+" km · North "+north+" km · Height "+height+" km");return;}
    setPick([dbz + " dBZ", "Sweep " + sweep, utc(ms) + " UTC", "East " + east.toFixed(2) + " km",
      "North " + north.toFixed(2) + " km", height.toFixed(2) + " km above radar"].join(" · "));
  }
  function slider(key: "yaw" | "elevation" | "gain" | "zoom" | "threshold" | "north", label: string, unit: string, min: number, max: number, step = 1) {
    return <label>{label} · {view[key]}{unit}
      <input type="range" style={{width:"100%"}} min={min} max={max} step={step} value={view[key]}
        onChange={e => change({ [key]: e.target.valueAsNumber, ...(key === "north" ? { slice: true } : {}) })} />
    </label>;
  }
  return <div style={{display:"flex", gap:16, flexWrap:"wrap"}}>
    <div style={{flex:"2 1 410px", minWidth:0}}>
      <span ref={amount} /> · {view.gain}× height · 20 km rings
      <canvas ref={canvas} width={960} height={768} aria-label="Radar volume. Drag to orbit or use the rotation and elevation sliders."
        style={{display:"block",width:"100%",touchAction:"none",cursor:"grab",borderRadius:12}}
        onPointerDown={e => {
          if (!e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = {id:e.pointerId,x:e.clientX,y:e.clientY,yaw:view.yaw,elevation:view.elevation,moved:false};
        }}
        onPointerMove={e => {
          const g = drag.current;
          if (!g || e.pointerId !== g.id) return;
          const dx = e.clientX - g.x, dy = e.clientY - g.y;
          if (!g.moved && Math.hypot(dx,dy) < 4) return;
          g.moved = true;
          change({yaw:wrap(Math.round(g.yaw + dx * .55)), elevation:clamp(Math.round(g.elevation - dy * .35))});
        }}
        onLostPointerCapture={() => { drag.current = null; }}
        onPointerUp={e => {
          if (drag.current?.id !== e.pointerId) return;
          if (!drag.current.moved) { setPlaying(false); inspect(e.clientX,e.clientY); }
          drag.current = null;
        }} />
      <div ref={distribution} role="group" aria-label="Filtered reflectivity distribution" style={{display:"grid",gap:2,gridTemplateColumns:"repeat(11,minmax(0,1fr))"}}>
        {palette.map((color,i) => {
          const value = 20 + i * 5;
          return <button type="button" key={color} aria-pressed={view.threshold === value}
            onClick={() => change({threshold:value})}
            style={{minWidth:0,padding:0,height:54,background:"#091926",border:"1px solid #3e586a",borderRadius:5,
              color:"#edf8ff",font:"11px monospace",cursor:"pointer",outlineOffset:2,
              boxShadow:view.threshold === value ? "inset 0 0 0 2px white" : undefined}}>
            <span aria-hidden="true" style={{display:"block",margin:"0 5px 3px",height:23,borderBottom:"2px solid "+color,
              background:"linear-gradient(to top,"+color+" var(--bar,0%), transparent var(--bar,0%))"}} />
            {value}{i === 10 ? "+" : ""}
          </button>;
        })}
      </div>
      <small>Tap a color to set the minimum dBZ. Bars count filtered gates in 5 dBZ bands relative to the busiest band, including offscreen samples. Choose 20 to restore all strengths.</small>
      <details style={{marginTop:10,background:"#0c2233",borderRadius:10,padding:10}}>
        <summary style={{cursor:"pointer",color:"#a0f2de"}}>Echoes by height and strength</summary>
        <p>Height in km above {sim ? "grid base" : "radar"} · dBZ across</p>
        <div ref={matrix} style={{display:"grid",gap:3,gridTemplateColumns:"40px repeat(11,minmax(0,1fr))",font:"11px monospace"}}>
          {heightLabels.map((_,i) => {
            const row = heightLabels.length - 1 - i;
            return <div key={row} style={{display:"contents"}}>
              <span style={{alignSelf:"center"}}>{heightLabels[row]}</span>
              {palette.map((color,j) => {
                const key = row * palette.length + j;
                return <div key={key} aria-hidden="true" onClick={()=>setCell(key)}
                  style={{background:"#041320",height:23,borderRadius:3,cursor:"pointer",outline:cell===key?"2px solid white":undefined}}>
                  <span data-bin={key} style={{display:"block",height:"100%",background:color,borderRadius:3,opacity:0}}/>
                </div>;
              })}
            </div>;
          })}
          <span/>{palette.map((color,j)=><span key={color} style={{textAlign:"center"}}>{20+j*5}</span>)}
        </div>
        <label>Inspect height <select value={Math.floor(cell/palette.length)}
          onChange={e=>setCell(Number(e.target.value)*palette.length+cell%palette.length)}>
          {heightLabels.map((label,i)=><option value={i} key={label}>{label} km</option>)}
        </select></label>{" "}
        <label>Strength <select value={cell%palette.length}
          onChange={e=>setCell(cell-cell%palette.length+Number(e.target.value))}>
          {palette.map((color,i)=><option value={i} key={color}>{20+5*i}{i===10?"+":"–"+(25+5*i)} dBZ</option>)}
        </select></label>
        <p><span ref={cellCount}/> after filters</p>
        <small>Tap a cell or use the selectors. Brighter shades within a color mean more gates, scaled to the current maximum. Bins exclude the upper edge. Blank cells have no retained gates. Counts depend on sampling, not just storm structure.</small>
      </details>
      <p aria-live="polite">{pick || "Drag to orbit. Tap an echo to inspect its position and reflectivity."}</p>
      {sim ? <p>Frozen simulation · Synthetic reflectivity only</p> : <>
      <label>Acquired through {utc(view.clock)} UTC
        <input style={{width:"100%"}} type="range" min={0} max={volume.elapsed} value={view.clock}
          onChange={e => { setPlaying(false); change({clock:e.target.valueAsNumber}); }} />
      </label>
      <button type="button" onClick={() => {
        clock.current = view.clock === volume.elapsed ? 0 : view.clock;
        if (!playing) change({clock:clock.current});
        setPlaying(!playing);
      }}>{playing ? "Pause" : "Replay scan · 16×"}</button>{" "}
      <button type="button" onClick={() => { setPlaying(false); change(defaults); }}>Reset full scan</button>
      <p>Each scan builds in acquisition order. Replay skips gaps between files. No measurements are interpolated.</p></>}
    </div>
    <div style={{display:"grid",gap:8,flex:"1 1 205px",alignContent:"start",minWidth:0}}>
      <div><button type="button" onClick={() => change({yaw:0,elevation:90,zoom:1,gain:1})}>Overhead</button>{" "}
        <button type="button" onClick={() => change({yaw:0,elevation:0,zoom:1,gain:4})}>Profile</button></div>
      {slider("yaw","Rotation","°",0,359)}
      {slider("elevation","Viewing elevation","°",0,90)}
      {slider("zoom","Zoom","×",.6,5,.1)}
      {slider("gain","Vertical scale","×",1,8,.5)}
      {slider("threshold","Minimum echo"," dBZ",20,70)}
      <label>{sim ? "Height" : "Sweep"} <select value={view.sweep} onChange={e => change({sweep:Number(e.target.value)})}>
        <option value="0">All {volume.elevations.length}</option>
        {volume.elevations.map((angle,i) => <option key={i} value={i+1}>{sim ? angle+" km" : (i+1)+" · mean "+angle.toFixed(2)+"°"}</option>)}
      </select></label>
      <label><input type="checkbox" checked={view.slice} onChange={e => change({slice:e.target.checked})} /> 4 km east–west slice</label>
      {slider("north","Slice north of radar"," km",-radius,radius)}
      {sim ? <small>Fictional grid · 0.5 km spacing · 1 km layers</small> : <small>1× preserves equal scales. Heights use the 4/3 Earth radius approximation above radar level. Blank areas may be weak, filtered or unsampled.</small>}
    </div>
  </div>;
}

// Let the browser dismiss the active dialog without closing the panel behind it.
function keepEscapeInDialog(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key === "Escape") event.stopPropagation();
}

function StudyDialog({ close, event }: { close: () => void; event?: Event }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [volume, setVolume] = useState<Volume | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const options = STORM_RADARS.map(station => ({ station, vector:event && displacement([station.lon,station.lat],event.start) }))
    .sort((a,b) => (a.vector?.km ?? 0) - (b.vector?.km ?? 0));
  const [site, setSite] = useState(event ? options[0].station.site : "KICT");
  const [preset, setPreset] = useState(event ? "event" : "case");
  const { station, vector } = options.find(o => o.station.site === site) ?? options[0];
  const study = cases.find(c => c.site === site);
  const day = event ? Date.parse(event.date + "T06:00:00Z") : NaN;
  const review = preset === "case" ? study : preset === "event" && Number.isFinite(day)
    ? { site, from:new Date(day).toISOString(), to:new Date(day + 86400000).toISOString() } : undefined;
  const angle = (vector?.bearing ?? 0) * Math.PI / 180;
  const origin: [number, number] | undefined = preset === "event" && vector && vector.km <= radarRangeKm(site)
    ? [vector.km * Math.sin(angle), vector.km * Math.cos(angle)] : undefined;
  const oklahoma = site === "KTLX";
  const scans = eligibleScans(samples, site, review);
  const [sequence, setSequence] = useState<{ index:number; camera:View } | null>(null);
  const [remote, setRemote] = useState<Sample | null>(null);
  const lastScan = scans.at(-1);
  const maxGates = Math.max(1, ...scans.map(row=>row.gates));
  const totalMB = (scans.reduce((n,row) => n + row.bytes, 0) / 1e6).toFixed(1);
  function cancel() {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setSequence(null);
    setMessage("Retrieval stopped.");
  }
  async function retrieve(row:Sample, camera?:View) {
    if (pending.current || !review || !scans.includes(row)) return;
    const controller = new AbortController();
    pending.current = controller;
    const stopHidden = () => { if (document.hidden) cancel(); };
    document.addEventListener("visibilitychange", stopHidden);
    setBusy(true);
    setVolume(null);
    setRemote(null);
    setSequence(null);
    setMessage("Requesting " + site + " · " + row.start + "…");
    try {
      const result = await retrieveScan(row, station, review, controller.signal, value => {
        if (!controller.signal.aborted) setMessage(value);
      });
      if (controller.signal.aborted) return;
      setVolume(result);
      setRemote(row);
      if (camera) setSequence({ index:scans.indexOf(row), camera });
      setMessage("");
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error instanceof ArchiveMissing
        ? "This site could not find the requested scan (404). Replay stopped. Use Manual downloads below, then open the original file."
        : "Archive unavailable or verification failed. Replay stopped. Retry or choose an original file below.");
    } finally {
      document.removeEventListener("visibilitychange", stopHidden);
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => { pending.current?.abort(); node?.close(); };
  }, []);
  async function load(file: File) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setRemote(null);
    setSequence(null);
    setMessage("Checking the archive and decoding local radar samples…");
    try {
      const result = oklahoma ? await readCase(file, controller.signal)
        : await readKansas(file, station, review, controller.signal, samples);
      if (!controller.signal.aborted) { setVolume(result); setMessage(""); }
    } catch (error) {
      if (!controller.signal.aborted) {
        const reason = error instanceof Error && /^(Archive station|The scan falls|No samples|Volume exceeds)/.test(error.message)
          ? error.message : "Could not decode this file. Check the station, archive format and browser support.";
        setMessage(reason);
      }
    } finally {
      if (pending.current === controller) pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <dialog ref={dialog} data-native-selects="" aria-label="Historical radar volume" onKeyDown={keepEscapeInDialog}
    onClose={event => { if (!event.currentTarget.open) close(); }}
    style={{width:"min(96vw,1080px)",maxHeight:"92dvh",overflow:"auto",margin:"auto",padding:18,background:"#0d2032",color:"#e1f1fc",border:"1px solid #50738b",borderRadius:16}}>
    <button type="button" style={{float:"right"}} onClick={() => dialog.current?.close()}>Close study</button>
    <strong style={{color:"#f1c678"}}>{oklahoma ? "OKLAHOMA" : "KANSAS"} · HISTORICAL STUDY</strong>
    <h2>{site} · {oklahoma ? "May 20, 2013" : station.name}</h2>
    {!volume && <fieldset disabled={busy} style={{display:"grid",gap:10}}>
      <label>Radar station <select value={site} onChange={e => { setSite(e.target.value); setMessage(""); }}>
        {options.map(({station:s,vector:v}) => <option key={s.site} value={s.site}>{s.site} · {s.name}{v ? " · "+v.km.toFixed(0)+" km" : ""}</option>)}
        {!event && <option value="KTLX">KTLX · Oklahoma reference</option>}
      </select></label>
      {!oklahoma && <label>Study <select value={preset} onChange={e => { setPreset(e.target.value); setMessage(""); }}>
        {event && <option value="event">Selected tornado · SPC date</option>}
        {!event && <option value="case">{study?.name} · NWS report</option>}
        <option value="any">Independent volume · any date</option>
      </select></label>}
    </fieldset>}
    {review && <p>Review window · {review.from.slice(0,16).replace("T"," ")} to {review.to.slice(0,16).replace("T"," ")} UTC.
      {preset === "case" && study && <> <a href={study.source} target="_blank" rel="noreferrer">{study.name} · NWS account ↗</a></>}
      {" "}Time overlap alone cannot identify a tornado.</p>}
    {event && preset === "event" && <p>SPC {event.id} · {event.date} CST · {vector?.km.toFixed(1)} km from radar.
      {origin ? " The gold cross marks the reported start at the radar reference plane." : " Start outside the study radius or unavailable."}
      {" "}The full record date is used. No exact synchronization or inferred tornado path.</p>}
    {lastScan && (!volume || remote) && <p>
      Available scans · {timestamp(Date.parse(scans[0].start)).slice(0,19)} to {timestamp(Date.parse(lastScan.start) + lastScan.elapsed).slice(0,19)} UTC · gaps between sweeps and files.
      {site === "KTWX" && <> Lawrence–Linwood · May 28, 2019 · 120 km slant range.
        {" "}<a href="https://www.ncei.noaa.gov/stormevents/eventdetails.jsp?id=816448" target="_blank" rel="noreferrer">Douglas County</a> 23:05–23:32 UTC,
        {" "}<a href="https://www.ncei.noaa.gov/stormevents/eventdetails.jsp?id=830798" target="_blank" rel="noreferrer">Leavenworth County</a> 23:32–00:00 UTC.
        The last scan crosses into May 29. Distant beams can pass above low-level rotation.</>}
    </p>}
    {!volume && !busy && scans.length > 0 && <section aria-label="Reviewed radar archive">
      <button type="button" onClick={() => void retrieve(scans[0], initial)}
        style={{color:"#062332",background:"#9fe6d9",border:0,borderRadius:8,padding:12}}>
        Replay {scans.length} archived scans · {totalMB} MB
      </button>
      <p>Choose a single scan by UTC start time. Bars compare retained gate counts within this selection. Sampling and coverage affect the counts.</p>
      <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>{scans.map(row =>
        <button key={row.sha} type="button" onClick={() => void retrieve(row)}
          style={{flex:"1 1 118px",display:"grid",gap:4,textAlign:"left",padding:10,background:"#102c40",color:"#e4f6ff",borderRadius:9,border:"1px solid #4c7591"}}>
          <strong>{row.start.slice(11,19)} UTC</strong>
          <span aria-hidden="true" style={{height:5,borderRadius:5,background:"#071522"}}>
            <span style={{display:"block",height:"100%",borderRadius:5,width:(100*row.gates/maxGates)+"%",background:"linear-gradient(90deg,#2886af,#95f1d7)"}}/>
          </span>
          <small>{row.gates.toLocaleString("en-US")} gates · {(row.bytes/1e6).toFixed(1)} MB</small>
        </button>)}</div>
    </section>}
    {!volume && !busy && review && !scans.length && <p>No reviewed scans for this station and window. Choose another station or load a local file.</p>}
    {busy && <button type="button" onClick={cancel}>Cancel loading</button>}
    {volume ? <>
      <p>{timestamp(volume.start ?? start)} to {timestamp((volume.start ?? start)+volume.elapsed)} UTC · {volume.gates.length / 6} samples · {volume.elevations.length} sweeps</p>
      {volume.fingerprint && <p>{samples.some(s=>s.sha===volume.fingerprint) ? "Matches a reviewed sample by SHA-256" : "No reviewed sample match"} · {remote ? "Archive retrieval" : "Local file"} · HOLD</p>}
      {remote && <p>Scan {scans.indexOf(remote)+1} of {scans.length} · <a href={remote.url} target="_blank" rel="noreferrer">Original volume ↗</a></p>}
      <Scene key={volume.fingerprint} volume={volume} origin={origin} resume={sequence?.camera}
        advance={sequence && sequence.index+1 < scans.length ? camera => void retrieve(scans[sequence.index+1], camera) : undefined} />
      <button type="button" onClick={() => { setVolume(null); setSequence(null); setRemote(null); }}>Choose another scan</button>
    </> : <>
      {oklahoma ? <p>Use the original <a href={archive} target="_blank" rel="noreferrer">KTLX20130520_201643_V06.gz</a> without unzipping.</p>
        : <p>For manual loading, open the <a href="https://unidata-nexrad-level2.s3.amazonaws.com/index.html" target="_blank" rel="noreferrer">Level II archive ↗</a>.
          {" "}Choose {review ? review.from.slice(0,10).replaceAll("-","/") : "the UTC date"} then {site}.
          {review && review.from.slice(0,10) !== review.to.slice(0,10) && " Check the following UTC day too."}
          {" "}Download one full AR2V message 31 volume (raw or gzip, up to 96 MiB). Skip metadata and partial scans.</p>}
      {scans.length > 0 && !oklahoma && <p>Manual downloads · {scans.map(s=>
        <a key={s.sha} href={s.url} target="_blank" rel="noreferrer" style={{display:"inline-block",marginRight:10,color:"#98dbe9"}}>{s.start.slice(11,19)} UTC ↗</a>)} Save a volume, then choose it below.</p>}
      <label>Local archive <input type="file" disabled={busy} style={{maxWidth:"100%"}}
        onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void load(file); }} /></label>
      <p role="status">{message}</p>
    </>}
    <p>Independent of the map clock. Reflectivity alone cannot locate a tornado or measure wind. Local files stay in this browser. Closing discards the view.</p>
    <details><summary>Methods and file identity</summary>
      <p>Message 31 · ≥20 dBZ within {radarRangeKm(site)} km slant range. Nearest visible sample per pixel. Vertical gain affects display only.
        {oklahoma ? " The Oklahoma file must match its pinned digest." : " Remote files must match the reviewed SHA-256 and scan summary. A local digest identifies bytes only. Neither proves tornado attribution."}</p>
      {(oklahoma || volume) && <code style={{overflowWrap:"anywhere"}}>SHA-256 {oklahoma ? digest : volume?.fingerprint}</code>}
    </details>
  </dialog>;
}

export function VolumeStudy({ event, onOpen }: { event?:Event; onOpen?:()=>void }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" aria-haspopup="dialog" onClick={() => { onOpen?.(); setOpen(true); }}>
      {event ? "Inspect radar for this tornado date" : "3D Level II · Kansas and Oklahoma"}</button>
    {!event && <StormLab />}
    {open && <StudyDialog event={event} close={() => setOpen(false)} />}
  </>;
}

function StormLab(){
 const [show,setShow]=useState(false);
 return <>
 <button type="button" aria-haspopup="dialog" onClick={()=>setShow(true)}>Storm Lab · simulation</button>
 {show && <StormDialog close={()=>setShow(false)}/>}
 </>;
}
function StormDialog({close}:{close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const root=useRef<HTMLDivElement>(null);
 const target=useRef<HTMLDivElement>(null);
 const [snapshot,setSnapshot]=useState<{volume:Volume;name:string}|null>(null);
 useEffect(()=>{
   const node=dialog.current!;
   node.showModal();
   const release=mountStorm(root.current!,palette,(volume:Volume,name:string)=>setSnapshot({volume,name}));
   return ()=>{release();node.close()};
 },[]);
 useEffect(()=>{if(snapshot)target.current?.scrollIntoView({block:"start"})},[snapshot]);
 return <dialog ref={dialog} data-native-selects="" aria-label="Storm Lab" className="kfm-storm-lab" onKeyDown={keepEscapeInDialog}
    onClose={event => { if (!event.currentTarget.open) close(); }}
 style={{width:"min(96vw,1200px)",maxHeight:"94dvh",overflow:"hidden",margin:"auto",padding:14,background:"#081622",color:"#e1f1fc",border:"1px solid #50738b",borderRadius:16}}>
 <style>{`
 .kfm-storm-lab::backdrop{background:#031020bb}
 .kfm-storm-lab[open]{display:flex;flex-direction:column}
 .kfm-storm-lab{font:15px/1.45 system-ui;color-scheme:dark}
 .kfm-storm-lab button,.kfm-storm-lab select{border:1px solid #516779;background:#122b40;color:#edf8ff;padding:8px 10px;border-radius:8px;min-height:42px;cursor:pointer}
 .kfm-storm-lab button:hover,.kfm-storm-lab button:focus-visible{border-color:#9ce9dd}
 .kfm-storm-lab button:is([data-lab=run],[data-lab=transfer]){background:#97e6d7;color:#062233;font-weight:600}
 .kfm-storm-lab input{accent-color:#8cdbcc}
 .kfm-storm-lab output{color:#9ae6d7;font:13px monospace}
 .kfm-storm-lab [data-lab=nameplate]{font:clamp(21px,3vw,42px) Georgia}
 .kfm-storm-lab [data-lab=phase]{font:12px monospace;color:#aadfdc}
 .kfm-storm-lab p{color:#b9d1e2}
 `}</style>
 <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexShrink:0,paddingBottom:8}}>
   <strong style={{color:"#ffd496"}}>STORM LAB · SIMULATION · HOLD</strong>
   <button type="button" onClick={() => dialog.current?.close()} style={{whiteSpace:"nowrap"}}>Close lab</button>
 </div>
 <div style={{overflow:"auto",overscrollBehavior:"contain",minHeight:0}}>
 <p>Fictional terrain and weather. For measured scans, close this lab and choose 3D Level II.</p>
 <div ref={root}>
 <div style={{position:"relative",overflow:"hidden",borderRadius:12}}>
 <canvas data-lab="sky" tabIndex={0} aria-label="Drag or use arrow keys to orbit" style={{width:"100%",height:"clamp(320px,55dvh,680px)",touchAction:"none",display:"block"}}/>
 <div style={{position:"absolute",top:12,left:12,pointerEvents:"none"}}><strong data-lab="nameplate">Prairie vortex</strong><br/><small data-lab="phase"/></div>
 <canvas data-lab="map" width={240} height={240} aria-label="Synthetic reflectivity at grid base" style={{position:"absolute",right:8,top:8,width:"min(24%,155px)",background:"#06121ed0",borderRadius:"50%",pointerEvents:"none"}}/>
 </div>
 <div style={{display:"flex",alignItems:"center",gap:8,marginBlock:12}}>
 <button type="button" data-lab="run">Play</button><output data-lab="timecode"/>
 <input type="range" aria-label="Simulated minutes" min={0} max={60} step={.01} defaultValue={31} data-lab="minute" style={{flex:1,minWidth:32}}/>
 <button type="button" data-lab="home">Reset</button></div>
 <div style={{display:"flex",flexWrap:"wrap",gap:14,alignItems:"center"}}>
 <label>Environment <select data-lab="mode"><option>Prairie vortex</option><option>Rain curtain</option><option>Night outbreak</option></select></label>
 <label>Camera <select data-lab="camera"><option>Field view</option><option>Low pass</option><option>Wide orbit</option></select></label>
 <label>Rotation <output data-lab="spinOut"/><br/><input type="range" data-lab="spin" max={200} defaultValue={100}/></label>
 <label>Rain <output data-lab="wetOut"/><br/><input type="range" data-lab="wet" defaultValue={30}/></label>
 <label>Terrain relief<br/><input type="range" data-lab="relief" max={180} defaultValue={100}/></label>
 <label><input type="checkbox" data-lab="light"/> Night lightning</label>
 <button type="button" data-lab="transfer">Inspect 3D echoes</button>
 <button type="button" data-lab="save">Save scene</button></div>
 </div>
 <p>Drag to orbit. The inset shows the simulated base layer. Inspect again to replace the frozen volume after changing the scene.</p>
 <div ref={target}>{snapshot && <><h3>Simulation · {snapshot.name}</h3><Scene key={snapshot.name} volume={snapshot.volume}/></>}</div>
 </div>
 </dialog>
}
