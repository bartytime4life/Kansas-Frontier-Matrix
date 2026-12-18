"use client";

import { useEffect, useRef, useState } from "react";
import { archive, digest, initial, palette, readCase, renderer, utc, type View, type Volume } from "./level-two";

const clamp = (x: number) => Math.max(0, Math.min(90, x));
const wrap = (x: number) => ((x % 360) + 360) % 360;

function Scene({ volume }: { volume: Volume }) {
  const [view, setView] = useState(initial);
  const [playing, setPlaying] = useState(false);
  const [pick, setPick] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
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
    const result = draw.current?.(volume.gates, view);
    hits.current = result?.hits ?? null;
    if (amount.current) amount.current.textContent = result ? result.total.toLocaleString("en-US") + " gates in filter" : "Canvas unavailable";
  }, [view, volume]);
  const clock = useRef(0);
  useEffect(() => {
    if (!playing) return;
    const begin = performance.now(), from = clock.current;
    const pause = () => setPlaying(false);
    const timer = window.setInterval(() => {
      const next = Math.min(volume.elapsed, Math.round(from + (performance.now() - begin) * 16));
      setView(old => ({ ...old, clock: next }));
      if (next === volume.elapsed) pause();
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
      <canvas ref={canvas} width={960} height={768} aria-label="KTLX radar volume. Drag to orbit or use the rotation and elevation sliders."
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
      <div style={{display:"flex",fontSize:12}}>{palette.map((color,i) =>
        <span key={color} style={{flex:1,borderTop:"5px solid "+color}}>{20+i*5}</span>)} dBZ</div>
      <p aria-live="polite">{pick || "Drag to orbit. Tap an echo to inspect its time, position and reflectivity."}</p>
      <label>Acquired through {utc(view.clock)} UTC
        <input style={{width:"100%"}} type="range" min={0} max={volume.elapsed} value={view.clock}
          onChange={e => { setPlaying(false); change({clock:e.target.valueAsNumber}); }} />
      </label>
      <button type="button" onClick={() => {
        clock.current = view.clock === volume.elapsed ? 0 : view.clock;
        if (!playing) change({clock:clock.current});
        setPlaying(!playing);
      }}>{playing ? "Pause" : "Replay scan · 16×"}</button>{" "}
      <button type="button" onClick={() => { setPlaying(false); change(initial); }}>Reset full scan</button>
      <p>Replay accumulates measurements in scan order. It cannot show storm motion across successive volumes.</p>
    </div>
    <div style={{display:"grid",gap:8,flex:"1 1 205px",alignContent:"start",minWidth:0}}>
      <div><button type="button" onClick={() => change({yaw:0,elevation:90,zoom:1,gain:1})}>Overhead</button>{" "}
        <button type="button" onClick={() => change({yaw:0,elevation:0,zoom:1,gain:4})}>Profile</button></div>
      {slider("yaw","Rotation","°",0,359)}
      {slider("elevation","Viewing elevation","°",0,90)}
      {slider("zoom","Zoom","×",.6,5,.1)}
      {slider("gain","Vertical scale","×",1,8,.5)}
      {slider("threshold","Minimum echo"," dBZ",20,70)}
      <label>Sweep <select value={view.sweep} onChange={e => change({sweep:Number(e.target.value)})}>
        <option value="0">All 17</option>
        {volume.elevations.map((angle,i) => <option key={i} value={i+1}>{i+1} · mean {angle.toFixed(2)}°</option>)}
      </select></label>
      <label><input type="checkbox" checked={view.slice} onChange={e => change({slice:e.target.checked})} /> 4 km east–west slice</label>
      {slider("north","Slice north of radar"," km",-80,80)}
      <small>1× preserves equal scales. Heights use the 4/3 Earth radius approximation above radar level. Blank areas may be weak, filtered or unsampled.</small>
    </div>
  </div>;
}

function StudyDialog({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [volume, setVolume] = useState<Volume | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => { pending.current?.abort(); node?.close(); };
  }, []);
  async function load(file: File) {
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setMessage("Verifying and decoding local archive…");
    try {
      const result = await readCase(file, controller.signal);
      if (!controller.signal.aborted) { setVolume(result); setMessage(""); }
    } catch {
      if (!controller.signal.aborted) setMessage("Could not verify or decode this archive. Use the original .gz file and a browser with Web Crypto and gzip support.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <dialog ref={dialog} aria-label="Historical radar volume" onCancel={close}
    style={{width:"min(96vw,1080px)",maxHeight:"92dvh",overflow:"auto",margin:"auto",padding:18,background:"#0d2032",color:"#e1f1fc",border:"1px solid #50738b",borderRadius:16}}>
    <button type="button" style={{float:"right"}} onClick={close}>Close study</button>
    <strong style={{color:"#f1c678"}}>OKLAHOMA · HISTORICAL STUDY</strong>
    <h2>KTLX · May 20, 2013</h2>
    <p>20:16:43–20:20:50 UTC · Independent of the Kansas map clock. Reflectivity alone cannot locate a tornado or measure wind.</p>
    {volume ? <Scene volume={volume} /> : <>
      <p>Download the original <a style={{color:"#8fe9ff"}} href={archive} target="_blank" rel="noreferrer">KTLX20130520_201643_V06.gz</a> from Open Radar Data. Select it below without unzipping. This study reads the file locally and discards the view when closed.</p>
      <label>Level II archive <input type="file" disabled={busy} style={{maxWidth:"100%"}}
        onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void load(file); }} /></label>
      <p role="status">{message}</p>
    </>}
    <details><summary>Methods and file identity</summary>
      <p>Archive II message 31 · 571,483 reflectivity samples at or above 20 dBZ within 80 km slant range. Nearest visible sample per pixel. Height exaggeration affects display only.</p>
      <code style={{overflowWrap:"anywhere"}}>SHA-256 {digest}</code>
    </details>
  </dialog>;
}

export function VolumeStudy() {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>3D Level II archive · Oklahoma</button>
    {open && <StudyDialog close={() => setOpen(false)} />}
  </>;
}
