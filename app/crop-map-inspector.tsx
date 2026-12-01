"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { CropHistoryTimeline } from "./category-map-dock";
import { compareCropYears, cropHistoryCoverage, type CropHistoryBar } from "./crop-history";
import { cropHistoryCsv } from "./crop-history-export";
import { CDL_FIRST_YEAR, CDL_MAIN_CLASSES, CDL_MIN_ZOOM, CDL_PAGE, CDL_YEARS, cdlReading, type CdlPoint } from "./cropland";
import styles from "./crop-map-inspector.module.css";

type CropMapInspectorProps = Readonly<{
  year: number;
  zoom: number;
  point: CdlPoint | null;
  history: Readonly<{
    state: "loading" | "failed" | "ready" | "partial";
    bars: readonly CropHistoryBar[];
    reading: string | null;
    retrievedAt: string | null;
  }> | null;
  onYear: (year: number) => void;
  onInspectCenter: () => void;
  onLoadHistory?: () => void;
  onClear: () => void;
}>;

function closeDisclosure(event: KeyboardEvent<HTMLDetailsElement>) {
  if (event.key !== "Escape" || !event.currentTarget.open) return;
  event.stopPropagation();
  event.currentTarget.open = false;
  event.currentTarget.querySelector("summary")?.focus();
}

const COMPARISON_READINGS = {
  same: "Same mapped class at this point.",
  changed: "Mapped class changed at this point.",
  "same-year": "Choose two different years to compare.",
  unavailable: "A comparison needs a mapped class for both years.",
};

function CropComparisonYear({ side, year, bar, mapYear, onSelect, onShow }: Readonly<{
  side: "A" | "B";
  year: number;
  bar: CropHistoryBar | null;
  mapYear: number;
  onSelect: (year: number) => void;
  onShow: (year: number) => void;
}>) {
  const shown = year === mapYear;
  return (
    <div className={styles.comparisonYear}>
      <label className={styles.year}>
        <span>Year {side}</span>
        <select value={year} onChange={event => onSelect(Number(event.currentTarget.value))}>
          {CDL_YEARS.map(option => <option key={option} value={option}>{option}</option>)}
        </select>
      </label>
      <p className={styles.comparisonClass}>
        {bar?.state === "ready" && bar.color && <span className={styles.swatch} style={{ backgroundColor: bar.color }} aria-hidden="true" />}
        {bar?.state === "ready" ? bar.label : bar?.state === "none" ? "No mapped class" : "Year unavailable"}
        {bar?.state === "none" && bar.code !== null && <small>{bar.label}</small>}
      </p>
      <button type="button" aria-pressed={shown} aria-label={`Show on map · Year ${side}, ${year}`}
        onClick={() => { if (!shown) onShow(year); }}>Show on map</button>
    </div>
  );
}

function CropYearComparison({ disclosureName, bars, retrievedAt, status, mapYear, onYear, years, onCompare }: Readonly<{
  disclosureName: string;
  bars: readonly CropHistoryBar[];
  retrievedAt: string | null;
  status: NonNullable<CropMapInspectorProps["history"]>["state"];
  mapYear: number;
  onYear: (year: number) => void;
  years: readonly [number, number];
  onCompare: (years: readonly [number, number]) => void;
}>) {
  const [yearA, yearB] = years;
  const [downloadFailed, setDownloadFailed] = useState(false);
  const comparison = compareCropYears(bars, yearA, yearB);
  const coverage = cropHistoryCoverage(bars);
  const canDownload = bars.length > 0 && retrievedAt !== null && /^\d{4}-\d{2}-\d{2}T/.test(retrievedAt)
    && Number.isFinite(Date.parse(retrievedAt));
  const downloadHistory = () => {
    if (!retrievedAt) return;
    setDownloadFailed(false);
    try {
      const csv = cropHistoryCsv(bars, retrievedAt, yearA, yearB);
      const link = document.createElement("a");
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      try {
        link.href = url;
        link.download = `kfm-crop-history-${yearA}-${yearB}.csv`;
        document.body.append(link);
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      setDownloadFailed(true);
    }
  };
  return (
    <details name={disclosureName} className={styles.disclosure} data-crop-year-comparison onKeyDown={closeDisclosure}>
      <summary>Compare harvest years</summary>
      <div className={styles.detailBody}>
        {status === "loading" && <p className={styles.comparisonReading} role="status">Reading annual classes at the selected point…</p>}
        {status === "failed" && <p className={styles.comparisonReading} role="status">Crop history is unavailable for this point.</p>}
        {bars.length > 0 && <>
          <p className={styles.comparisonReading}>
            <span role="status" data-crop-comparison-state={comparison.state}>{COMPARISON_READINGS[comparison.state]}</span>
            <span className={styles.shownYear}>Crop layer year · {mapYear}</span>
          </p>
          <div className={styles.comparisonYears}>
            <CropComparisonYear side="A" year={yearA} bar={comparison.earlier} mapYear={mapYear} onSelect={next => onCompare([next, yearB])} onShow={onYear} />
            <CropComparisonYear side="B" year={yearB} bar={comparison.later} mapYear={mapYear} onSelect={next => onCompare([yearA, next])} onShow={onYear} />
          </div>
          <p className={styles.note}>History coverage · {coverage.classified} classified, {coverage.noClass} with no mapped class, {coverage.failed} unavailable.</p>
          {coverage.comparableAdjacentPairs > 0 && <p className={styles.note}>
            Class codes changed in {coverage.changedExactCodePairs} of {coverage.comparableAdjacentPairs} consecutive-year pairs with a class in both years.
          </p>}
          <p className={styles.note}>USDA NASS classifications at one location. Field-wide rotation requires independent records.</p>
          {canDownload && <>
            <button type="button" onClick={downloadHistory}>Download crop history CSV</button>
            <p className={styles.note}>CSV includes source details and omits coordinates.</p>
            {downloadFailed && <p className={styles.note} role="alert">This browser could not prepare the download. Try again.</p>}
          </>}
        </>}
      </div>
    </details>
  );
}

export function CropMapInspector({ year, zoom, point, history, onYear, onInspectCenter, onLoadHistory, onClear }: CropMapInspectorProps) {
  const disclosureName = useId();
  const inspectCenterRef = useRef<HTMLButtonElement>(null);
  const pointColor = point?.state === "ready" ? point.crop?.color : null;
  const [comparisonYears, setComparisonYears] = useState<readonly [number, number] | null>(null);
  const years: readonly [number, number] = comparisonYears ?? [Math.max(CDL_FIRST_YEAR, year - 1), year === CDL_FIRST_YEAR ? year + 1 : year];

  return (
    <section className={styles.inspector} data-crop-map-inspector aria-label="Crop map inspector">
      <p className={styles.reading} role="status" data-crop-point-state={point?.state ?? "idle"}>
        {pointColor && <span className={styles.swatch} style={{ backgroundColor: pointColor }} aria-hidden="true" />}
        {point ? cdlReading(year, point, zoom) : "Click or tap the map for a crop class."}
      </p>
      <details name={disclosureName} className={styles.key} onKeyDown={closeDisclosure}>
        <summary>Crop key</summary>
        <div className={styles.detailBody}>
          <p className={styles.note}>Common Kansas classes · USDA NASS Cropland Data Layer</p>
          <ul className={styles.classes}>
            {CDL_MAIN_CLASSES.map(crop => <li key={crop.value}>
              <span className={styles.swatch} style={{ backgroundColor: crop.color }} aria-hidden="true" />
              <span>{crop.name} <small>({crop.value})</small></span>
            </li>)}
          </ul>
          <p className={styles.note}>USDA NASS uses satellite imagery to classify each mapped cell. Small fields and less common crops can be harder to classify.</p>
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
      {onLoadHistory && <button className={styles.loadHistory} type="button" data-crop-load-history onClick={() => {
        setComparisonYears(years);
        onLoadHistory();
      }}
        aria-disabled={history?.state === "loading" || history?.state === "ready"}>
        {history?.state === "loading" ? "Loading crop history…" : history?.state === "ready" ? "Crop history loaded" : history ? "Retry crop history" : "Load crop history"}
      </button>}
      {history && <CropYearComparison
        disclosureName={disclosureName} bars={history.bars} retrievedAt={history.retrievedAt} status={history.state} mapYear={year} years={years} onCompare={setComparisonYears} onYear={next => {
          setComparisonYears(years);
          onYear(next);
        }} />}
      {history && <details name={disclosureName} className={styles.disclosure} data-crop-history-state={history.state} onKeyDown={closeDisclosure}>
        <summary>Crop history</summary>
        <div className={styles.detailBody}>
          {history.state === "loading" && <p className={styles.note} role="status">Reading annual classes at this point…</p>}
          {history.state === "failed" && <p className={styles.note}>Crop history is unavailable for this point.</p>}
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
