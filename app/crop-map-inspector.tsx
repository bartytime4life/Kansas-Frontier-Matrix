"use client";

import { useRef, type KeyboardEvent } from "react";
import { CropHistoryTimeline } from "./category-map-dock";
import type { historyBars } from "./crop-history";
import { CDL_MAIN_CLASSES, CDL_MIN_ZOOM, CDL_PAGE, CDL_YEARS, cdlReading, type CdlPoint } from "./cropland";
import styles from "./crop-map-inspector.module.css";

type CropMapInspectorProps = Readonly<{
  year: number;
  zoom: number;
  point: CdlPoint | null;
  history: Readonly<{
    state: "loading" | "failed" | "ready" | "partial";
    bars: ReturnType<typeof historyBars>;
    reading: string | null;
  }> | null;
  onYear: (year: number) => void;
  onInspectCenter: () => void;
  onClear: () => void;
}>;

function closeDisclosure(event: KeyboardEvent<HTMLDetailsElement>) {
  if (event.key !== "Escape" || !event.currentTarget.open) return;
  event.stopPropagation();
  event.currentTarget.open = false;
  event.currentTarget.querySelector("summary")?.focus();
}

export function CropMapInspector({ year, zoom, point, history, onYear, onInspectCenter, onClear }: CropMapInspectorProps) {
  const inspectCenterRef = useRef<HTMLButtonElement>(null);
  const pointColor = point?.state === "ready" ? point.crop?.color : null;

  return (
    <section className={styles.inspector} data-crop-map-inspector aria-label="Crop map inspector">
      <p className={styles.reading} role="status" data-crop-point-state={point?.state ?? "idle"}>
        {pointColor && <span className={styles.swatch} style={{ backgroundColor: pointColor }} aria-hidden="true" />}
        {point ? cdlReading(year, point, zoom) : "Click or tap the map for a crop class."}
      </p>
      <details className={styles.key} onKeyDown={closeDisclosure}>
        <summary>Crop key</summary>
        <div className={styles.detailBody}>
          <p className={styles.note}>Common Kansas classes · USDA NASS Cropland Data Layer</p>
          <ul className={styles.classes}>
            {CDL_MAIN_CLASSES.map(crop => <li key={crop.value}>
              <span className={styles.swatch} style={{ backgroundColor: crop.color }} aria-hidden="true" />
              <span>{crop.name} <small>({crop.value})</small></span>
            </li>)}
          </ul>
          <p className={styles.note}>CropScape assigns a class to each mapped cell using satellite imagery. Small fields and less common crops can be harder to classify.</p>
          <a href={CDL_PAGE} target="_blank" rel="noreferrer">CropScape source <span aria-hidden="true">↗</span></a>
        </div>
      </details>
      <div className={styles.controls}>
        <label className={styles.year}>
          <span>Harvest year</span>
          <select value={year} onChange={event => onYear(Number(event.currentTarget.value))}>
            {CDL_YEARS.map(option => <option key={option} value={option}>{option}</option>)}
          </select>
        </label>
        <button ref={inspectCenterRef} type="button" onClick={onInspectCenter}>Inspect map center</button>
      </div>
      {zoom < CDL_MIN_ZOOM && <p className={styles.note}>Zoom in to see the crop colors.</p>}
      {history && <details className={styles.disclosure} data-crop-history-state={history.state} onKeyDown={closeDisclosure}>
        <summary>Crop history</summary>
        <div className={styles.detailBody}>
          {history.state === "loading" && <p className={styles.note} role="status">Reading annual classes at this point…</p>}
          {history.state === "failed" && <p className={styles.note}>Crop history is unavailable. Choose the point again to retry.</p>}
          {history.state === "partial" && <p className={styles.note}>Some years are unavailable, so a crop pattern cannot be read.</p>}
          {history.state === "ready" && history.reading && <p className={styles.note}>{history.reading}</p>}
          {history.bars.length > 0 && <div aria-hidden="true"><CropHistoryTimeline bars={history.bars} /></div>}
          {history.bars.length > 0 && <table className={styles.history}>
            <caption>Annual classes at this point</caption>
            <thead><tr><th scope="col">Year</th><th scope="col">Crop class</th></tr></thead>
            <tbody>{history.bars.map(bar => <tr key={bar.year}>
              <th scope="row">{bar.year}</th>
              <td>{bar.label}</td>
            </tr>)}</tbody>
          </table>}
          {(history.state === "ready" || history.state === "partial") && <p className={styles.note}>This is one map point. The history describes classified cells and cannot establish what to plant.</p>}
        </div>
      </details>}
      {point && <button className={styles.clear} type="button" onClick={() => {
        onClear();
        inspectCenterRef.current?.focus();
      }}>Clear point</button>}
    </section>
  );
}
