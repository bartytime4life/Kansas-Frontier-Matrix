"use client";

import { useState } from "react";
import { LAYERS, READINGS, SPOTS, picture, view, type LayerYear, type SanbornSheet } from "../sanborn";
import styles from "./sanborn.module.css";

const layer = (year: LayerYear) => LAYERS.find(item => item.year === year)!;

export function SanbornCompare({ sheet }: { sheet: SanbornSheet }) {
  const [left, setLeft] = useState<LayerYear>(1920), [right, setRight] = useState<LayerYear>(2023);
  const [share, setShare] = useState(50), [outlines, setOutlines] = useState(true), [spotId, setSpotId] = useState("");
  const spot = SPOTS.find(item => item.id === spotId) ?? null, { zoom, left: x, top: y } = view(sheet, spot);
  const placed = { left: `${x}%`, top: `${y}%`, width: `${zoom * 100}%` };
  // Picking the year already on the other side swaps the two.
  const pick = (side: "left" | "right", year: LayerYear) => {
    if (side === "left") { if (year === right) setRight(left); setLeft(year); }
    else { if (year === left) setLeft(right); setRight(year); }
  };
  const choice = (side: "left" | "right", value: LayerYear) => <label>{side === "left" ? "Left side" : "Right side"}
    <select value={value} onChange={event => pick(side, Number(event.target.value) as LayerYear)}>{LAYERS.map(item => <option key={item.year} value={item.year}>{item.name}</option>)}</select>
  </label>;

  return <section className={styles.compare} aria-label="Compare the map and the photos">
    <div className={styles.choices}>
      {choice("left", left)}{choice("right", right)}
      <label>Look at
        <select value={spotId} onChange={event => setSpotId(event.target.value)}><option value="">All the blocks</option>{SPOTS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
      </label>
    </div>
    <p className={styles.note} role="status">{spot?.note ?? "Move the slider under the picture to uncover more of one side."}</p>
    <div className={styles.frame} style={{ aspectRatio: `${sheet.width} / ${sheet.height}` }}>
      {/* eslint-disable @next/next/no-img-element */}
      <div><img src={picture(right)} alt={layer(right).alt} width={sheet.width} height={sheet.height} style={placed} /></div>
      <div style={{ clipPath: `inset(0 ${100 - share}% 0 0)` }}><img src={picture(left)} alt={layer(left).alt} width={sheet.width} height={sheet.height} style={placed} /></div>
      {/* eslint-enable @next/next/no-img-element */}
      {outlines && <svg viewBox={`0 0 ${sheet.width} ${sheet.height}`} aria-hidden="true" style={placed}>
        {sheet.buildings.map(building => <g key={building.id} data-reading={building.in2023}><polygon points={building.points} /><polygon points={building.points} /></g>)}
      </svg>}
      <i aria-hidden="true" style={{ left: `${share}%` }} />
      <b aria-hidden="true">{left}</b><b aria-hidden="true">{right}</b>
    </div>
    <label className={styles.slide}><span>{left}</span><input type="range" min="0" max="100" value={share} aria-label={`How much of the ${layer(left).name} to show over the ${layer(right).name}`} aria-valuetext={`${share}% of the ${layer(left).name}`} onChange={event => setShare(Number(event.target.value))} /><span>{right}</span></label>
    <label className={styles.check}><input type="checkbox" checked={outlines} onChange={event => setOutlines(event.target.checked)} />Outline the 1920 buildings, colored by what is there in 2023</label>
    {outlines && <ul className={styles.key}>{READINGS.map(item => <li key={item.reading} data-reading={item.reading}><svg viewBox="0 0 34 12" aria-hidden="true"><g data-reading={item.reading}><path d="M1 6h32" /><path d="M1 6h32" /></g></svg>{item.label}</li>)}</ul>}
  </section>;
}
