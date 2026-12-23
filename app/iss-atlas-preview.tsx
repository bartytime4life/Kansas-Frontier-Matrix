"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type Pass = {a:number; b:number; j:number; track:number[][]; lit:[number,number][]};
type Atlas = {epoch:number; orbit:string; status:string; sha256:string; places:Record<string,[number,number]>; replay:Record<string,Pass[]>};
const inRange = (s:number,a:number,b:number) => Number.isInteger(s) && a<=s && s<=b;
const hex = async (bytes:ArrayBuffer) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),
  n=>n.toString(16).padStart(2,"0")).join("");

async function readPair(files:File[]) {
  const atlas = files.find(f=>f.name.endsWith(".atlas.json"));
  const receipt = files.find(f=>f.name.endsWith(".receipt.json"));
  if (files.length!==2 || !atlas || !receipt || atlas.size>16000000 || receipt.size>4096) throw Error();
  const meta = JSON.parse(await receipt.text()), bytes = await atlas.arrayBuffer();
  if (await hex(bytes)!==meta.output) throw Error();
  const d:Atlas = JSON.parse(new TextDecoder().decode(bytes));
  const age = d.epoch-Date.parse(d.orbit+"Z");
  if (d.status!=="HOLD" || meta.status!=="HOLD" || meta.orbit!==d.orbit || !/^[a-f0-9]{64}$/.test(d.sha256)
    || meta.sha256!==d.sha256 || !Number.isSafeInteger(d.epoch) || d.epoch%1000 || !Number.isFinite(age)
    || age< -1000 || age>48*3600000 || Object.keys(d.places).length!==105 || Object.keys(d.replay).length!==105) throw Error();
  for (const [k,site] of Object.entries(d.places)) {
    if (!/^[A-Za-z ]{1,32}$/.test(k) || !Array.isArray(site) || site.length!==2 || !site.every(Number.isFinite)
      || site[0]<-103 || site[0]>-94 || site[1]<36 || site[1]>41 || !Array.isArray(d.replay[k])) throw Error();
    let end=-1;
    for (const p of d.replay[k]) {
      if (!inRange(p.a,end+1,86399) || !inRange(p.b,p.a,86399) || !inRange(p.j,p.a,p.b)
        || !Array.isArray(p.lit) || !Array.isArray(p.track) || p.track.length!==p.b-p.a+1) throw Error();
      end=p.b;
      let last=p.a-1;
      for (const pair of p.lit) {
        if (!Array.isArray(pair) || pair.length!==2 || !inRange(pair[0],last+1,p.b) || !inRange(pair[1],pair[0],p.b)) throw Error();
        last=pair[1];
      }
      for (const row of p.track) if (!Array.isArray(row) || row.length!==5 || !row.every(Number.isInteger)
        || !inRange(row[0],1000,9000) || !inRange(row[1],0,36000) || !inRange(row[2],1,5000)
        || !inRange(row[3],-9000,9000) || !inRange(row[4],0,1)) throw Error();
    }
  }
  if (!d.replay.Ellsworth?.length) throw Error();
  return d;
}

export default function Preview() {
  const [data,setData] = useState<Atlas>();
  const [error,setError] = useState(false);
  const request = useRef(0);
  return <>
    <label>Private replay · select an atlas and its receipt together
      <input style={{display:"block",maxWidth:"100%"}} type="file" multiple accept=".json" onChange={async e=>{
        const id=++request.current, files=Array.from(e.target.files??[]);
        e.target.value="";
        setData(undefined);
        setError(false);
        try {
          const d=await readPair(files);
          if (id===request.current) setData(d);
        } catch { if (id===request.current) setError(true); }
      }}/>
    </label>
    {error && <p role="alert">Replay unavailable. Check the files and checksum.</p>}
    {data && <Replay data={data}/>}
  </>;
}

// Looking upward, east on the left. Radius is zenith distance.
function polar([h,az]:number[]) {
  const r=90-h/100, a=az*Math.PI/18000;
  return [110-r*Math.sin(a),110-r*Math.cos(a)];
}

function Replay({data:d}:{data:Atlas}) {
  const names=Object.keys(d.places).sort();
  const map=useMemo(()=>{
    const points=Object.entries(d.places).map(([k,[lon,lat]])=>({k,x:(lon+102.2)*72,y:(40.15-lat)*90}));
    const xs=points.map(p=>p.x), ys=points.map(p=>p.y);
    // Include the comparison ring and stroke on all four edges.
    const left=Math.min(...xs)-24, top=Math.min(...ys)-24;
    const box=[left,top,Math.max(...xs)+24-left,Math.max(...ys)+24-top].join(" ");
    return {points,box};
  },[d.places]);
  const initial=d.replay.Ellsworth.find(p=>p.lit.length)??d.replay.Ellsworth[0];
  const [site,setSite]=useState("Ellsworth"), [other,setOther]=useState("Sedgwick");
  const [pass,setPass]=useState(initial), [t,seek]=useState(initial.j);
  const [zone,setZone]=useState(0), [speed,setSpeed]=useState(4), [playing,play]=useState(false);
  const clock=(s:number)=>new Date(d.epoch+s*1000+zone*3600000).toISOString().slice(0,19).replace("T"," ");
  const at=(k:string)=>d.replay[k].find(p=>p.a<=t && t<=p.b);
  const category=(p?:Pass)=>!p?0:p.lit.some(([a,b])=>a<=t && t<=b)?3:p.track[t-p.a][4]?2:1;
  const label=["No sample","Earth shadow","Sunlit","Lighting match"];
  const colors=["#617182","#6da9ef","#e8f5ff","#ffc657"];
  const move=(s:number)=>{play(false);seek(s)};
  const choose=(k:string,p:Pass,s=p.j)=>{setSite(k);setPass(p);move(s)};
  const options=names.map(k=><option key={k}>{k}</option>);
  const cmp=at(other), row=pass.track[t-pass.a];
  const [x,y]=polar(row);
  useEffect(()=>{
    if (!playing) return;
    const pause=()=>play(false);
    const timer=setTimeout(()=>{
      seek(t+1);
      if (t+1>=pass.b) pause();
    },1000/speed);
    document.addEventListener("visibilitychange",pause);
    return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",pause)};
  },[playing,t,speed,pass]);
  return <div style={{display:"grid",gap:10,overflowWrap:"anywhere"}}>
    <strong>Frozen model · {clock(t)} {zone===0?"UTC":zone===-6?"CST":"MST"}</strong>
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
      <select aria-label="Observer county" value={site} onChange={e=>{
        const k=e.target.value, ps=d.replay[k];
        choose(k,ps.find(p=>p.lit.length)??ps[0]);
      }}>{names.map(k=><option disabled={!d.replay[k].length} key={k}>{k}</option>)}</select>
      <select aria-label="Time zone" value={zone} onChange={e=>{play(false);setZone(+e.target.value)}}>
        <option value={0}>UTC</option><option value={-6}>CST</option><option value={-7}>MST</option>
      </select>
    </div>
    <svg viewBox={map.box} style={{width:"100%"}} aria-label="Kansas county reference points" role="img">
      {map.points.map(({k,x,y})=>{
        return <circle key={k} cx={x} cy={y} r={k===other?15:11}
          stroke={k===other?"#60ffcc":k===site?"white":"none"} strokeWidth={5} fill={colors[category(at(k))]}
          onClick={()=>{play(false);setOther(k)}}><title>{k} · {label[category(at(k))]}</title></circle>;
      })}
    </svg>
    <div>{label.map((v,i)=><span key={v} style={{whiteSpace:"nowrap"}}><span style={{color:colors[i]}}>●</span> {v}　</span>)}</div>
    <div>{site} · {label[category(pass)]} · {row[0]/100}° elevation · {row[1]/100}° azimuth · {row[2]} km</div>
    <svg viewBox="0 0 220 220" role="img" aria-label="Sky path looking up, east at left"
      style={{width:"100%",maxWidth:260,margin:"auto"}}>
      {[30,60,90].map(r=><circle key={r} cx={110} cy={110} r={r} fill="none" stroke="#456079"/>)}
      <path d="M110 20V200 M20 110H200" stroke="#456079" />
      <g fontSize="11" textAnchor="middle" fill="#d6ecff">
        <text x="110" y="14">N</text><text x="110" y="214">S</text>
        <text x="10" y="114">E</text><text x="210" y="114">W</text>
      </g>
      <polyline points={pass.track.map(r=>polar(r).join(",")).join(" ")} fill="none" stroke="#8ce4cf" strokeWidth={2}/>
      <circle cx={x} cy={y} r={5} stroke="#091925" fill={colors[category(pass)]}/>
    </svg>
    <input type="range" aria-label="Replay second" aria-valuetext={clock(t)} style={{width:"100%"}} min={pass.a} max={pass.b} value={t} onChange={e=>move(+e.target.value)}/>
    <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
      <button type="button" disabled={t===pass.b} onClick={()=>play(!playing)}>{playing?"Pause":"Play"}</button>
      <select aria-label="Speed" value={speed} onChange={e=>setSpeed(+e.target.value)}>{[1,4,16].map(s=><option key={s} value={s}>{s}×</option>)}</select>
      <button type="button" onClick={()=>move(pass.a)}>Start</button>
      <button type="button" onClick={()=>move(pass.j)}>Peak</button>
      <button type="button" disabled={!pass.lit.length} onClick={()=>move(pass.lit[0][0])}>First match</button>
    </div>
    <label>Compare <select aria-label="Compare county" value={other} onChange={e=>{play(false);setOther(e.target.value)}}>{options}</select></label>
    <span>{other} · {label[category(cmp)]}{cmp && " · "+cmp.track[t-cmp.a][0]/100+"°"}</span>
    <button type="button" disabled={!cmp || site===other} onClick={()=>{if(cmp){setOther(site);choose(other,cmp,t)}}}>Follow at this time</button>
    {d.replay[site].map(p=><button type="button" key={p.a} aria-pressed={pass===p} onClick={()=>choose(site,p)}>
      {clock(p.a)} · {p.lit.length?"Lighting match":"No match"}</button>)}
    <small>ISS 25544 · CelesTrak GP epoch {d.orbit} UTC · SGP4 · source SHA-256 {d.sha256}.
      County points at zero height. Gold requires a sunlit ISS at ≥10° with Sun ≤−6°. Weather and actual visibility unknown.
      One-second samples, approximate Earth rotation. Private historical or forecast replay only.</small>
  </div>;
}
