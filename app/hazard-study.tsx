"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Map as MapLibreMap } from "./maplibre-seam";
import { VolumeStudy } from "./observatory/volume-study";
import type { Tornado } from "./tornado-record";
import type { EarthquakeRecord, EarthquakeRecordEvent } from "./earthquake-record";
import { displacement, nearbyEvents, trackPoint } from "./hazard-geometry";

type Camera = {
  terrain: boolean;
  onTerrain: () => void;
  onCamera: (patch: { pitch?: number; bearing?: number }) => void;
  pitch: number;
  bearing: number;
};

export function HazardCamera({ terrain, onCamera, onTerrain, pitch, bearing }: Camera) {
  return <details>
    <summary>Viewing angle · {Math.round(pitch)}° tilt</summary>
    <div style={{ display: "grid", gap: 8, paddingBlock: 8 }}>
      <button type="button" onClick={onTerrain} disabled={terrain}>{terrain ? "Terrain selected" : "View on 3D terrain"}</button>
      <label>Tilt · {Math.round(pitch)}°
        <input style={{ width: "100%" }} type="range" min="0" max={terrain ? 72 : 60} step="1"
          value={Math.round(pitch)} onChange={e => onCamera({ pitch: e.currentTarget.valueAsNumber })} />
      </label>
      <label>Bearing · {Math.round(bearing)}°
        <input style={{ width: "100%" }} type="range" min="-180" max="180" step="1"
          value={Math.round(bearing)} onChange={e => onCamera({ bearing: e.currentTarget.valueAsNumber })} />
      </label>
      <button type="button" onClick={() => onCamera({ pitch: 0, bearing: 0 })}>North up · overhead</button>
    </div>
  </details>;
}

type TornadoStudyProps = {
  mapRef: RefObject<MapLibreMap | null>;
  event: Tornado;
  allowMotion: boolean;
  camera: Camera;
};

export function TornadoStudy({ mapRef, event, allowMotion, camera }: TornadoStudyProps) {
  const [fraction, setFraction] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [visible, setVisible] = useState(false);
  const at = useRef(0);
  const vector = event.end && displacement(event.start, event.end);
  const tracked = trackPoint(event.start, event.end, 0) !== null;
  const seek = (x: number) => { at.current = x; setFraction(x); };
  useEffect(() => {
    if (!playing || !allowMotion || !tracked) return;
    let handle = 0;
    const stop = () => setPlaying(false);
    const initial = at.current;
    const start = performance.now();
    let last = -Infinity;
    const tick = (now: number) => {
      const next = Math.min(1, initial + Math.max(0, now - start) / 12000);
      if (now - last >= 1000 / 30 || next === 1) { last = now; seek(next); }
      if (next === 1) stop();
      else handle = requestAnimationFrame(tick);
    };
    document.addEventListener("visibilitychange", stop);
    handle = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(handle); document.removeEventListener("visibilitychange", stop); };
  }, [playing, allowMotion, tracked]);

  useEffect(() => {
    const map = mapRef.current;
    if (!visible || !map || !tracked) return;
    const container = map.getCanvasContainer();
    const cursor = document.createElement("span");
    cursor.setAttribute("aria-hidden", "true");
    cursor.style.cssText = "position:absolute;top:0;left:0;pointer-events:none;display:grid;justify-items:center;color:#fff;font:700 10px system-ui;text-shadow:0 1px 3px black";
    cursor.textContent = "ILLUSTRATION";
    const funnel = document.createElement("span");
    funnel.style.cssText = "display:block;width:44px;height:54px;clip-path:polygon(0 0,100% 0,68% 36%,50% 62%,55% 100%,43% 100%,37% 61%,26% 40%);background:repeating-linear-gradient(168deg,#fde4a7 0px,#995c33 4px,#2d3349 9px)";
    cursor.appendChild(funnel);
    container.appendChild(cursor);
    const draw = () => {
      const position = trackPoint(event.start, event.end, at.current);
      if (!position || map.getProjection()?.type === "globe") { cursor.hidden = true; cursor.style.visibility = "hidden"; return; }
      const point = map.project(position);
      cursor.hidden = false;
      cursor.style.visibility = "visible";
      cursor.style.transform = `translate(${point.x}px,${point.y}px) translate(-50%,-100%)`;
      funnel.style.backgroundPositionY = `${at.current * 100}px`;
    };
    map.on("render", draw);
    draw();
    return () => { map.off("render", draw); cursor.remove(); };
  }, [event, mapRef, tracked, visible]);
  useEffect(() => { if (visible) mapRef.current?.triggerRepaint(); }, [fraction, mapRef, visible]);

  const radar = <VolumeStudy event={event} onOpen={() => setPlaying(false)} />;
  if (!tracked || !vector || vector.bearing === null) return <><p>No distinct endpoint. Track replay unavailable.</p>{radar}</>;
  return <section aria-label="Historical tornado illustration">
    <p>{vector.km.toFixed(1)} km between endpoints · initial bearing {Math.round(vector.bearing) % 360}° true</p>
    <small>Illustrated straight track. The symbol and 12-second playback do not measure tornado shape, wind, speed or duration.</small>
    <div><button type="button" aria-pressed={visible} onClick={() => { setVisible(!visible); setPlaying(false); }}>{visible ? "Hide cursor" : "Show track cursor"}</button>
      {allowMotion && <button type="button" onClick={() => { if (fraction >= 1) seek(0); setVisible(true); setPlaying(!playing); }}>{playing ? "Pause" : "Replay path"}</button>}</div>
    <label>Track progress · {Math.round(fraction * 100)}%
      <input type="range" min="0" max="100" value={Math.round(fraction * 100)} style={{ width: "100%" }}
        onChange={e => { setPlaying(false); setVisible(true); seek(e.currentTarget.valueAsNumber / 100); }} />
    </label>
    <HazardCamera {...camera} />
    {radar}
  </section>;
}

export function QuakeStudy({ selected, record }: { selected: EarthquakeRecordEvent; record: EarthquakeRecord }) {
  const rows = useMemo(() => nearbyEvents(selected, record.events), [selected, record]);
  if (!rows) return <p>Event location or time unavailable.</p>;
  return <details>
    <summary>{rows.length} other catalog events within 50 km and ±7 days</summary>
    <p>Loaded Kansas USGS record, M{record.minMagnitude}+. Includes events outside the visible time filter. {record.truncated && "The catalog is truncated. "}Distances are epicentral.</p>
    {rows.length > 0 && <figure style={{ margin: "8px 0" }}>
      <svg viewBox="0 0 320 142" style={{ width: "100%", background: "#081927", borderRadius: 8 }} role="img"
        aria-label="Nearby catalog events by elapsed time and epicentral distance">
        <path stroke="#51738b" fill="none" d="M24 17H296M24 65H296M24 113H296M160 17V113" />
        <g fill="#d3e6f0" fontSize="10">
          <text x="4" y="20">50</text><text x="4" y="68">25</text><text x="4" y="116">0</text>
          <text x="24" y="133">−7 days</text><text x="160" y="133" textAnchor="middle">event</text>
          <text x="296" y="133" textAnchor="end">+7 days</text>
        </g>
        {rows.map(({event, hours, km}) => <circle key={event.id} cx={160 + hours / 168 * 136} cy={113 - km / 50 * 96}
          r={3} fill="#76dde4" opacity=".8"><title>{event.id} · M{event.magnitude} · {event.time} · {km.toFixed(1)} km</title></circle>)}
        <circle cx="160" cy="113" r="5" stroke="#ffbd60" strokeWidth="2" fill="none" />
      </svg>
      <figcaption>Distance in km from the selected event (gold) over time. Points can overlap.</figcaption>
    </figure>}
    <ol>{rows.slice(0, 5).map(row => <li key={row.event.id}>
      <b>M{row.event.magnitude.toFixed(1)}</b> · {row.km.toFixed(1)} km {row.bearing === null ? "" : "at " + Math.round(row.bearing) % 360 + "°"} · {row.hours > 0 ? "+" : ""}{row.hours.toFixed(2)} h
      {row.event.depthKilometers !== null ? " · depth " + row.event.depthKilometers + " km" : " · depth unknown"}
      <br />{row.event.time.slice(0, 19).replace("T", " ")} UTC · {row.event.id}
    </li>)}</ol>
    <p>Up to five nearest. Proximity alone cannot identify the fault, establish a cause or predict another earthquake.</p>
    <a href="https://kgs.ku.edu/kansas-earthquakes" target="_blank" rel="noreferrer">Compare with the Kansas Geological Survey ↗</a>
  </details>;
}
