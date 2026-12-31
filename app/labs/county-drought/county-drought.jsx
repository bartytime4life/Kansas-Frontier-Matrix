"use client";

import GuidedReportActions from '../guided-report-actions.jsx';
import { countyDroughtGuideReport } from '../guided-report-model.mjs';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import ScienceNav from "../../science/science-nav";
import NativeScienceNotebook from "../NativeScienceNotebook.jsx";
import { fetchArchive } from "../../archive-layer-data";
import { loadDroughtSnapshot } from "./snapshot-loader.mjs";
import { analyseDrought, droughtCsv, droughtReceipt, isDroughtAssessmentDate, winterWheatSeason, WINTER_WHEAT_HARVEST_YEARS } from "./drought-model.mjs";
import { loadNassWheatYear, nassWheatMetricLabel, nassWheatSourceUrl, NASS_WHEAT_METRICS } from "./winter-wheat-model.mjs";
import { LabControls, LabEnd, LabEndMore, LabMore, LabOpening, LabPart, LabPicture, LabSay } from '../lab-frame.jsx';
import RowsOverTime from '../rows-over-time.jsx';
import { DROUGHT, droughtStack } from "../drought-words.mjs";
import styles from "./county-drought.module.css";

const LOCATION_EVENT = "kfm-drought-selection";
const YEARS = [2020, 2021, 2022, 2023, 2024, 2025];
const LEVELS = ["", "Moderate or worse", "Severe or worse", "Extreme or worse", "Exceptional"];
const CATEGORY_LABELS = ["None", "Dry, but not drought", "Moderate", "Severe", "Extreme", "Exceptional"];
const PALETTE = ["#2f4152", "#8f8a63", ...DROUGHT.map((level) => level.color)];
const PLOT = { width: 900, height: 310, left: 54, right: 24, top: 26, bottom: 47 };
const PAGE_SIZE = 25;
const HALF = [{ at: 50, label: "Half the county" }];
const number = (value, digits = 0) => Number.isFinite(value) ? value.toLocaleString("en-US", { maximumFractionDigits: digits }) : "—";
const thresholdText = (value) => Number.isFinite(value) ? String(value) : "—";
const percent = (value) => Number.isFinite(value) ? `${number(value, 2)}%` : "Unavailable";
const severityName = (level) => LEVELS[level];

function boundedNumber(raw, minimum, maximum, fallback, integer = false) {
  if (raw === null || !(integer ? /^\d+$/ : /^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i).test(raw)) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= minimum && value <= maximum && (!integer || Number.isInteger(value)) ? value : fallback;
}

export function validDroughtThreshold(value) {
  return Number.isFinite(value) && value >= 0.01 && value <= 100 && value === Math.round(value * 100) / 100;
}

export function droughtSelection(manifest, search = "") {
  const query = new URLSearchParams(search);
  const hasCounty = (id) => manifest.counties.some((county) => county.id === id);
  const countyId = hasCounty(query.get("county")) ? query.get("county") : hasCounty("20055") ? "20055" : manifest.counties[0].id;
  const defaultComparison = manifest.counties.find((county) => county.id === "20161" && county.id !== countyId) ?? manifest.counties.find((county) => county.id !== countyId);
  const compareId = hasCounty(query.get("compare")) && query.get("compare") !== countyId ? query.get("compare") : defaultComparison.id;
  let fromYear = boundedNumber(query.get("from"), 2020, 2025, 2020, true);
  let toYear = boundedNumber(query.get("to"), 2020, 2025, 2025, true);
  if (fromYear > toYear) { fromYear = 2020; toYear = 2025; }
  const proposedThreshold = boundedNumber(query.get("threshold"), 0.01, 100, 50);
  const threshold = validDroughtThreshold(proposedThreshold) ? proposedThreshold : 50;
  const dates = query.getAll("date");
  const inspection = dates.length === 1 && isDroughtAssessmentDate(dates[0], fromYear, toYear) ? { date: dates[0] } : {};
  const wheatA = WINTER_WHEAT_HARVEST_YEARS.includes(Number(query.get('wheatA'))) ? Number(query.get('wheatA')) : 2022;
  const wheatB = WINTER_WHEAT_HARVEST_YEARS.includes(Number(query.get('wheatB'))) && Number(query.get('wheatB')) !== wheatA ? Number(query.get('wheatB')) : wheatA === 2023 ? 2022 : 2023;
  return { countyId, compareId, fromYear, toYear, level: boundedNumber(query.get("level"), 1, 4, 2, true), threshold, ...inspection,
    ...(query.has('wheatA') || query.has('wheatB') ? {wheatA,wheatB} : {}) };
}

export function droughtLink(href, selection) {
  const url = new URL(href);
  url.search = "";
  url.hash = "";
  const entries = { county: selection.countyId, compare: selection.compareId, from: selection.fromYear, to: selection.toYear, level: selection.level, threshold: selection.threshold };
  for (const [key, value] of Object.entries(entries)) url.searchParams.set(key, String(value));
  if (isDroughtAssessmentDate(selection.date, selection.fromYear, selection.toYear)) url.searchParams.set("date", selection.date);
  if (WINTER_WHEAT_HARVEST_YEARS.includes(selection.wheatA) && WINTER_WHEAT_HARVEST_YEARS.includes(selection.wheatB) && selection.wheatA !== selection.wheatB) {
    url.searchParams.set('wheatA',String(selection.wheatA));url.searchParams.set('wheatB',String(selection.wheatB));
  }
  return url.toString();
}

function subscribeLocation(callback) {
  window.addEventListener("popstate", callback);
  window.addEventListener(LOCATION_EVENT, callback);
  return () => {
    window.removeEventListener("popstate", callback);
    window.removeEventListener(LOCATION_EVENT, callback);
  };
}
const locationSearch = () => window.location.search;
const serverSearch = () => "";

function dateLabel(date, short = false) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: short ? "short" : "long", day: "numeric", year: "numeric" }).format(new Date(`${date}T12:00:00Z`));
}

function captureLabel(date) {
  const parsed = new Date(date);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC") : "Not supplied";
}

export function droughtRunNote(run) {
  if (!run?.count) return "No run of weeks at your limit.";
  const boundaries = [run.leftBoundary, run.rightBoundary];
  if (boundaries.includes("window") && boundaries.includes("missing")) return "Your years end here and a week is missing, so it may have been longer.";
  if (boundaries.includes("window")) return "It touches the first or last week you chose, so it may have been longer.";
  if (boundaries.includes("missing")) return "A week with no record cuts it off, so it may have been longer.";
  return "Weeks in a row, every one recorded.";
}

function compactRunBoundary(run) {
  const boundaries = [run?.leftBoundary, run?.rightBoundary];
  return boundaries.includes("window") ? "may be longer" : boundaries.includes("missing") ? "cut by a missing week" : "weeks in a row";
}

function downloadText(text, mime, filename) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function droughtSharePath(weeks, x, y) {
  let drawing = false;
  return weeks.map((week, index) => {
    if (week.missing || !Number.isFinite(week.share)) { drawing = false; return ""; }
    const command = drawing ? "L" : "M";
    drawing = true;
    return `${command}${x(index).toFixed(2)},${y(week.share).toFixed(2)}`;
  }).join(" ");
}

export function DroughtMetrics({ analysis }) {
  const metrics = [
    { title: "Weeks at your limit", value: (county) => county.valid ? `${number(county.thresholdWeeks)}` : "—", unit: "weeks", note: (county) => `${county.valid}/${county.expected} weeks recorded` },
    { title: "Longest run", value: (county) => county.valid ? `${number(county.longestRun.count)}` : "—", unit: "weeks", note: (county) => !county.valid ? "No weeks recorded" : county.longestRun.count ? `${dateLabel(county.longestRun.from, true)} – ${dateLabel(county.longestRun.to, true)}` : "None" },
    { title: `Most land at once, ${severityName(analysis.settings.level).toLowerCase()}`, value: (county) => Number.isFinite(county.peakShare) ? number(county.peakShare, 2) : "—", unit: "% of county", note: (county) => `${county.valid}/${county.expected} weeks recorded` },
    { title: "Average drought score", value: (county) => Number.isFinite(county.meanDsci) ? number(county.meanDsci, 1) : "—", unit: "points, from 0 to 500", note: (county) => `${county.valid}/${county.expected} weeks recorded` },
  ];
  return <dl className={styles.metrics}>{metrics.map((metric) => <div key={metric.title}><dt>{metric.title}</dt>{[analysis.primary, analysis.comparison].map((county, index) => <dd key={county.id} data-series={index === 0 ? "primary" : "comparison"}><span className={styles.metricCounty}>{county.name}</span><strong>{metric.value(county)}</strong><span className={styles.metricUnit}>{metric.unit}</span><small>{metric.note(county)}</small></dd>)}</div>)}</dl>;
}

export function DroughtChart({ analysis, selectedIndex }) {
  const weeks = analysis.primary.weeks;
  const innerWidth = PLOT.width - PLOT.left - PLOT.right;
  const bottom = PLOT.height - PLOT.bottom;
  const x = (index) => PLOT.left + (weeks.length < 2 ? innerWidth / 2 : index / (weeks.length - 1) * innerWidth);
  const y = (value) => bottom - value / 100 * (bottom - PLOT.top);
  const ticks = weeks.reduce((entries, week, index) => {
    const newYear = index === 0 || week.date.slice(0, 4) !== weeks[index - 1].date.slice(0, 4);
    const newQuarter = index === 0 || week.date.slice(0, 7) !== weeks[index - 1].date.slice(0, 7) && ["04", "07", "10"].includes(week.date.slice(5, 7));
    if (analysis.settings.fromYear === analysis.settings.toYear ? newQuarter : newYear) entries.push(index);
    return entries;
  }, []);
  const selected = weeks[selectedIndex];
  const stripWidth = weeks.length > 1 ? innerWidth / (weeks.length - 1) : innerWidth;
  return <figure className={styles.plot}>
    <div className={styles.plotHeading}><ul className={styles.seriesLegend} aria-label="County chart legend"><li><i className={styles.primaryKey} />{analysis.primary.name}</li><li><i className={styles.comparisonKey} />{analysis.comparison.name}</li></ul><span>{severityName(analysis.settings.level)}, percent of the land</span></div>
    <div className={styles.plotScroll} role="region" aria-label="County drought chart and severity strip, horizontally scrollable together" tabIndex={0}><div className={styles.plotCanvas}>
      <svg className={styles.chart} viewBox={`0 0 ${PLOT.width} ${PLOT.height}`} role="img" aria-labelledby="drought-chart-title drought-chart-description">
        <title id="drought-chart-title">{`${severityName(analysis.settings.level)} county-area share: ${analysis.primary.name} and ${analysis.comparison.name}`}</title>
        <desc id="drought-chart-description">Weekly Tuesday assessments show the percentage of each county in the selected severity or worse. Teal solid line is {analysis.primary.name}; amber dashed line is {analysis.comparison.name}. The horizontal guide is {analysis.settings.threshold} percent. Missing assessments break lines. Choose an assessment below for exact values.</desc>
        {[0, 25, 50, 75, 100].map((tick) => <g key={tick}><line x1={PLOT.left} x2={PLOT.width - PLOT.right} y1={y(tick)} y2={y(tick)} className={styles.gridLine} /><text x={PLOT.left - 12} y={y(tick) + 5} textAnchor="end" className={styles.axisText}>{tick}%</text></g>)}
        <line x1={PLOT.left} x2={PLOT.width - PLOT.right} y1={y(analysis.settings.threshold)} y2={y(analysis.settings.threshold)} className={styles.thresholdLine} />
        <text x={PLOT.width - PLOT.right - 4} y={y(analysis.settings.threshold) - 7} textAnchor="end" className={styles.thresholdLabel}>Your limit: {thresholdText(analysis.settings.threshold)}%</text>
        <path d={droughtSharePath(weeks, x, y)} className={styles.primaryLine} />
        <path d={droughtSharePath(analysis.comparison.weeks, x, y)} className={styles.comparisonLine} />
        {ticks.map((index) => <text key={index} x={x(index)} y={PLOT.height - 17} textAnchor="middle" className={styles.axisText}>{analysis.settings.fromYear === analysis.settings.toYear ? dateLabel(weeks[index].date, true).split(" ")[0] : weeks[index].date.slice(0, 4)}</text>)}
        {selected && <g><line x1={x(selectedIndex)} x2={x(selectedIndex)} y1={PLOT.top} y2={bottom} className={styles.selectedLine} />{[analysis.primary, analysis.comparison].map((county) => Number.isFinite(county.weeks[selectedIndex]?.share) ? <circle key={county.id} cx={x(selectedIndex)} cy={y(county.weeks[selectedIndex].share)} r={4} className={styles.selectedPoint} /> : null)}</g>}
        {!analysis.primary.valid && !analysis.comparison.valid && <text x={PLOT.left + innerWidth / 2} y={y(50)} textAnchor="middle" className={styles.emptyPlot}>No reported assessments in this selection</text>}
      </svg>
    <div className={styles.stripHeading}><h4>{analysis.primary.name} · every level</h4><span>Each week adds up to about 100%</span></div>
      <svg className={styles.categoryStrip} viewBox={`0 0 ${PLOT.width} 84`} role="img" aria-labelledby="drought-strip-title drought-strip-description">
        <title id="drought-strip-title">{`Exclusive drought categories in ${analysis.primary.name}`}</title><desc id="drought-strip-description">Each vertical slice is one Tuesday assessment. None and D0-only through D4 are mutually exclusive county-area percentages. Missing assessments are left empty.</desc>
        {weeks.map((week, index) => {
          if (week.missing || !Array.isArray(week.categories)) return <rect key={week.date} x={x(index) - stripWidth / 2} y={7} width={stripWidth} height={44} className={styles.missingStrip} />;
          let cumulative = 0;
          return <g key={week.date}>{week.categories.map((share, category) => {
            const lower = cumulative;
            cumulative += share;
            return <rect key={category} x={x(index) - stripWidth / 2} y={7 + 44 * (100 - lower - share) / 100} width={stripWidth + 0.05} height={44 * share / 100} fill={PALETTE[category]} data-category={category} />;
          })}</g>;
        })}
        {ticks.map((index) => <text key={index} x={x(index)} y={74} textAnchor="middle" className={styles.axisText}>{analysis.settings.fromYear === analysis.settings.toYear ? dateLabel(weeks[index].date, true).split(" ")[0] : weeks[index].date.slice(0, 4)}</text>)}
        {selected && <rect x={x(selectedIndex) - stripWidth / 2} y={5} width={Math.max(2, stripWidth)} height={48} className={styles.stripSelection} />}
      </svg>
    </div></div>
    <ul className={styles.categoryLegend} aria-label="Exclusive category legend">{CATEGORY_LABELS.map((label, index) => <li key={label}><i style={{ background: PALETTE[index] }} />{label}</li>)}</ul>
    <figcaption className={styles.plotCaption}><span>{dateLabel(analysis.period.from, true)} – {dateLabel(analysis.period.to, true)}</span><span>One map a week. A missing week stays empty</span></figcaption>
  </figure>;
}

export function DroughtInspector({ analysis, selectedIndex, onSelectDate }) {
  const weeks = analysis.primary.weeks;
  const selected = weeks[selectedIndex];
  if (!selected) return null;
  return <div className={styles.inspector}>
    <div className={styles.assessmentControls}><label htmlFor="drought-assessment">Choose a week<select id="drought-assessment" value={selected.date} onChange={(event) => { const date = event.currentTarget.value; if (weeks.some((week) => week.date === date)) onSelectDate(date); }}>{weeks.map((week) => <option key={week.date} value={week.date}>{dateLabel(week.date, true)}</option>)}</select></label><div className={styles.assessmentArrows}><button type="button" aria-label="Previous week" disabled={selectedIndex === 0} onClick={() => onSelectDate(weeks[selectedIndex - 1].date)}>←</button><button type="button" aria-label="Next week" disabled={selectedIndex === weeks.length - 1} onClick={() => onSelectDate(weeks[selectedIndex + 1].date)}>→</button></div><p>The map shows how much land was dry that week.</p></div>
    <div className={styles.breakdown} aria-live="polite" aria-atomic="true"><table><caption>{dateLabel(selected.date)} · share of the land</caption><thead><tr><th scope="col">Category</th><th scope="col">{analysis.primary.name}</th><th scope="col">{analysis.comparison.name}</th></tr></thead><tbody>{CATEGORY_LABELS.map((label, index) => <tr key={label}><th scope="row"><i style={{ background: PALETTE[index] }} />{label}</th>{[analysis.primary, analysis.comparison].map((county) => <td key={county.id}>{county.weeks[selectedIndex]?.missing ? "Missing" : percent(county.weeks[selectedIndex]?.categories?.[index])}</td>)}</tr>)}<tr className={styles.selectedSeverity}><th scope="row">{severityName(analysis.settings.level)}, in all</th>{[analysis.primary, analysis.comparison].map((county) => <td key={county.id}>{county.weeks[selectedIndex]?.missing ? "Missing" : percent(county.weeks[selectedIndex]?.share)}</td>)}</tr><tr><th scope="row">Drought score, 0 to 500</th>{[analysis.primary, analysis.comparison].map((county) => <td key={county.id}>{county.weeks[selectedIndex]?.missing ? "Missing" : number(county.weeks[selectedIndex]?.dsci, 2)}</td>)}</tr></tbody></table></div>
  </div>;
}

function ThresholdForm({ threshold, onApply }) {
  const [draft, setDraft] = useState(String(threshold));
  const [error, setError] = useState("");
  function submit(event) {
    event.preventDefault();
    const value = Number(draft);
    if (!draft.trim() || !validDroughtThreshold(value)) { setError("Enter a share from 0.01 to 100, with no more than two decimals."); return; }
    setError("");
    onApply(value);
  }
  const change = (event) => setDraft(event.currentTarget.value);
  return <form className={styles.thresholdForm} onSubmit={submit} noValidate><label htmlFor="drought-threshold">Share of the county (%)</label><div className={styles.thresholdFields}><input id="drought-threshold" type="number" inputMode="decimal" step="0.01" min="0.01" max="100" required value={draft} onInput={change} onChange={change} aria-invalid={Boolean(error)} aria-describedby={error ? "drought-threshold-error" : "drought-threshold-guidance"} /><button type="submit">Apply</button></div><small id="drought-threshold-guidance" className={styles.thresholdGuidance}>From 0.01 to 100.</small>{error && <p id="drought-threshold-error" className={styles.errorText} role="alert">{error}</p>}</form>;
}

export function DroughtLoadState({ error, onRetry }) {
  return <div className={styles.loadState} role={error ? "alert" : "status"}><span className={styles.statusMark}>{error ? "!" : "…"}</span><div><h3>{error ? "The county assessments could not be loaded." : "Loading the county figures"}</h3><p>{error || "Loading the drought records."}</p>{error && <button type="button" onClick={onRetry}>Try again</button>}</div></div>;
}

export function WinterWheatNassTable({ county, years, entries }) {
  return <div className={styles.wheatTableScroll} role="region" aria-label="USDA winter wheat county estimates" tabIndex={0}>
    <table className={styles.wheatTable}>
      <caption>{county.name} · USDA NASS annual survey estimates for winter wheat</caption>
      <thead><tr><th scope="col">Measure</th>{years.map((year, index) => <th scope="col" key={index}>{year} harvest</th>)}</tr></thead>
      <tbody>{NASS_WHEAT_METRICS.map(({ key, label, unitLabel }) => <tr key={key}>
        <th scope="row">{label}<small>{unitLabel}</small></th>
        {years.map((year, index) => {
          const entry = entries[year];
          const metric = entry?.status === "ready" ? entry.row[key] : null;
          return <td key={index} data-status={metric?.status ?? entry?.status ?? "loading"}>
            {entry?.status === "ready" ? nassWheatMetricLabel(metric) : entry?.status === "unavailable" ? "Unavailable" : "Loading…"}
            {metric?.status === "reported" && <small>Reported</small>}
          </td>;
        })}
      </tr>)}</tbody>
    </table>
  </div>;
}

export function WinterWheatNassSources({ years, entries }) {
  const ready = [...new Set(years)].map(year => entries[year]).filter(entry => entry?.status === "ready");
  if (!ready.length) return null;
  return <details className={styles.sourceDetails}>
    <summary>USDA source records and availability</summary>
    <div className={styles.sourceBody}>
      <p>These are annual USDA NASS county survey estimates for winter wheat, all production practices, with total acreage and grain yield. The harvest year belongs to the crop estimate; the drought windows above span parts of two calendar years.</p>
      <p>“No matching published record” means USDA has no estimate for that county and year. USDA’s letters mean: D held back for privacy, S too few reports, NA not available, X does not apply, Z too small to show. None of them is counted as zero.</p>
      {ready.map(({ row }) => <div className={styles.wheatSourceYear} key={row.year}>
        <h4>{row.year} harvest · {row.countyFips}</h4>
        <p>Delivery: {row.cache?.state === "live" ? "read from the source relay" : row.cache?.state === "fresh" ? "recent saved response" : row.cache?.state === "stale" ? "earlier saved response; fresh read unavailable" : "not supplied"}{row.cache?.at ? ` · Response saved ${captureLabel(row.cache.at)}` : ""}.</p>
        <ul className={styles.wheatSourceRecords}>{NASS_WHEAT_METRICS.flatMap(({ key, label, unit }) => {
          const metric = row[key];
          if (!metric.records.length) return <li key={key}><strong>{label}</strong> · No matching published record.</li>;
          return metric.records.map((entry, index) => {
            const provenance = entry.provenance ?? {};
            const sourceUrl = nassWheatSourceUrl(provenance.sourceUrl);
            return <li key={`${key}-${index}`}>
              <strong>{label}</strong> · {typeof entry.reportedText === "string" ? entry.reportedText : "No reported value"} {unit}
              {sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer">USDA source file ↗</a>}
              <small>Source row {entry.rowNumber ?? "not supplied"}{entry.cvPct != null && entry.cvPct !== "" ? ` · Reported coefficient of variation (%): ${entry.cvPct}` : ""}</small>
              <small>USDA update: {entry.loadTime || "not supplied"} · Capture: {provenance.retrievedAt ? captureLabel(provenance.retrievedAt) : "not supplied"}</small>
              {provenance.fileDate && <small>Source file date: {provenance.fileDate}</small>}
              {provenance.sha256 && <small className={styles.wheatHash}>SHA-256: <code>{provenance.sha256}</code></small>}
            </li>;
          });
        })}</ul>
      </div>)}
      <p>The dates here say when USDA updated the figures, not when the crop was cut. Putting two counties side by side does not show what caused a difference.</p>
    </div>
  </details>;
}

export function WinterWheatNassComparison({ county, firstYear, secondYear }) {
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  // A new token also distinguishes returning to an earlier selection from its old read.
  const request = useMemo(() => ({ countyId: county.id, firstYear, secondYear, retry }), [county.id, firstYear, secondYear, retry]);
  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    const years = [...new Set([request.firstYear, request.secondYear])];
    const update = (year, entry) => {
      if (current) setResult(previous => current ? {
        request,
        entries: { ...(previous?.request === request ? previous.entries : {}), [year]: entry },
      } : previous);
    };
    Promise.all(years.map(year => loadNassWheatYear(request.countyId, year, controller.signal, fetchArchive)
      .then(row => update(year, { status: "ready", row }))
      .catch(() => update(year, { status: "unavailable" }))
    )).finally(() => clearTimeout(timer));
    return () => { current = false; controller.abort(); clearTimeout(timer); };
  }, [request]);
  const years = [firstYear, secondYear];
  // Hide prior results immediately, before the effect for a new selection runs.
  const entries = result?.request === request ? result.entries : {};
  const loading = years.some(year => !entries[year] || entries[year].status === "loading");
  const unavailable = years.filter((year, index) => years.indexOf(year) === index && entries[year]?.status === "unavailable");
  const stale = years.filter((year, index) => years.indexOf(year) === index && entries[year]?.row?.cache?.state === "stale");
  const mixed = years.filter((year, index) => years.indexOf(year) === index && entries[year]?.row?.captureStatus === "mixed_captures");
  return <div className={styles.wheatNass} aria-busy={loading} aria-labelledby="wheat-nass-heading">
    <h3 id="wheat-nass-heading">What the wheat did</h3>
    <p className={styles.metricNote}>The USDA’s own estimates for the same county and harvests.</p>
    <WinterWheatNassTable county={county} years={years} entries={entries} />
    <div className={styles.wheatReadStatus} role="status" aria-live="polite">
      {loading && <p>Loading USDA county estimates…</p>}
      {unavailable.length > 0 && <p>USDA estimates for {unavailable.join(" and ")} could not be read. Availability for {county.name} is unknown until a read succeeds.</p>}
      {stale.length > 0 && <p>Showing earlier saved USDA responses for {stale.join(" and ")}; a fresh read was unavailable.</p>}
      {mixed.length > 0 && <p>The {mixed.join(" and ")} measures come from different USDA source captures. Compare their source dates below.</p>}
    </div>
    {unavailable.length > 0 && <button type="button" onClick={() => setRetry(value => value + 1)}>Retry USDA estimates</button>}
    <p className={styles.metricNote}>Drought area, crop yield and acreage are separate measurements. These records alone do not establish causes or crop losses.</p>
    <WinterWheatNassSources years={years} entries={entries} />
  </div>;
}

export function WinterWheatReplay({ county, snapshot, loading, firstYear: controlledFirst, secondYear: controlledSecond, onYears }) {
  const [localFirst, setLocalFirst] = useState(2022), [localSecond, setLocalSecond] = useState(2023);
  const firstYear=controlledFirst ?? localFirst,secondYear=controlledSecond ?? localSecond;
  const setFirstYear=value=>onYears ? onYears(value,secondYear) : setLocalFirst(value);
  const setSecondYear=value=>onYears ? onYears(firstYear,value) : setLocalSecond(value);
  const seasons = useMemo(() => snapshot ? [
    winterWheatSeason(snapshot, county.id, firstYear),
    winterWheatSeason(snapshot, county.id, secondYear),
  ] : null, [snapshot, county.id, firstYear, secondYear]);

  return <section className={`${styles.analysis} ${styles.wheatReplay}`} id="winter-wheat-replay" aria-labelledby="wheat-replay-heading" aria-busy={loading}>
    <div className={styles.sectionHeading}><div>
      <h2 id="wheat-replay-heading">Drought while the wheat grew</h2>
      <p>{county.name}. Compare two harvests, each from September 1 of the year before through July 31, about when Kansas wheat is in the ground.</p>
    </div></div>
    <div className={styles.replayYears}>
      <label>First harvest year<select value={firstYear} onChange={(event) => setFirstYear(Number(event.currentTarget.value))}>
        {WINTER_WHEAT_HARVEST_YEARS.map((year) => <option key={year} value={year} disabled={year === secondYear}>{year}</option>)}
      </select></label>
      <label>Second harvest year<select value={secondYear} onChange={(event) => setSecondYear(Number(event.currentTarget.value))}>
        {WINTER_WHEAT_HARVEST_YEARS.map((year) => <option key={year} value={year} disabled={year === firstYear}>{year}</option>)}
      </select></label>
    </div>
    {seasons ? <>
      <div className={styles.replaySeasons} aria-live="polite" aria-atomic="true">{seasons.map((season) => <article key={season.harvestYear}>
        <h3>{season.harvestYear} harvest</h3>
        <p><time dateTime={season.from}>{dateLabel(season.from, true)}</time> – <time dateTime={season.through}>{dateLabel(season.through, true)}</time></p>
        <dl>
          <div><dt>Weeks with severe drought on half the county</dt><dd>{number(season.thresholdWeeks)}</dd></div>
          <div><dt>Most land in severe drought</dt><dd>{percent(season.peakShare)}</dd></div>
          <div><dt>Weeks recorded</dt><dd>{season.reported}/{season.expected}</dd></div>
        </dl>
      </article>)}</div>
      <details className={styles.sourceDetails}><summary>Month by month</summary>
        <table><caption>Weeks with severe drought on at least half of the county, out of the weeks recorded.</caption>
          <thead><tr><th scope="col">Month</th>{seasons.map((season) => <th scope="col" key={season.harvestYear}>{season.harvestYear} harvest</th>)}</tr></thead>
          <tbody>{seasons[0].months.map((month, index) => <tr key={month.label}><th scope="row">{month.label}</th>{seasons.map((season) => {
            const result = season.months[index];
            return <td key={season.harvestYear}>{result.reported ? `${result.thresholdWeeks}/${result.reported}` : "Missing"}{result.reported < result.expected && <small> ({result.expected - result.reported} missing)</small>}</td>;
          })}</tr>)}</tbody>
        </table>
      </details>
    </> : <p role="status">{loading ? "Loading the county’s records." : "County assessments are unavailable. Retry in the County Drought Lab above."}</p>}
    <p className={styles.metricNote}>A qualifying Tuesday assessment had severe drought (D2 or worse) on at least half of the county. County area gives regional context. Crop acreage, field conditions and actual losses require separate evidence. Missing assessments stay missing.</p>
    <WinterWheatNassComparison county={county} firstYear={firstYear} secondYear={secondYear} />
    <div className={styles.sourceLinks}>
      <a href="#drought-evidence">U.S. Drought Monitor data and method</a>
      <Link href="/labs/county-coverage">County source coverage</Link>
      <a href="https://www.nass.usda.gov/statistics-by-state/kansas/publications/county-estimates" target="_blank" rel="noreferrer">NASS county yield estimates ↗</a>
      <a href="https://www.fsa.usda.gov/tools/informational/freedom-information-act-foia/electronic-reading-room/frequently-requested/crop-acreage-data" target="_blank" rel="noreferrer">FSA reported acreage ↗</a>
      <a href="https://www.rma.usda.gov/tools-reports/summary-of-business/cause-loss" target="_blank" rel="noreferrer">RMA insured causes of loss ↗</a>
    </div>
  </section>;
}

export default function CountyDrought({ manifest }) {
  const search = useSyncExternalStore(subscribeLocation, locationSearch, serverSearch);
  const selection = useMemo(() => droughtSelection(manifest, search), [manifest, search]);
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const requestId = useRef(0);
  const shareId = useRef(0);
  const [rankPage, setRankPage] = useState({ key: "", page: 0 });
  const [shareStatus, setShareStatus] = useState("");
  const [shareFallback, setShareFallback] = useState("");
  const [exportError, setExportError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const id = ++requestId.current;
    loadDroughtSnapshot(manifest, { signal: controller.signal }).then((snapshot) => {
      if (!controller.signal.aborted && requestId.current === id) setResult({ snapshot, error: "", snapshotHash: manifest.snapshot.sha256 });
    }).catch((error) => {
      if (!controller.signal.aborted && requestId.current === id) setResult({ snapshot: null, error: error instanceof Error ? error.message : "The drought records could not be read.", snapshotHash: manifest.snapshot.sha256 });
    });
    return () => controller.abort();
  }, [manifest, retry]);

  const currentResult = result?.snapshotHash === manifest.snapshot.sha256 ? result : null;
  const snapshot = currentResult?.snapshot ?? null;
  const { countyId, compareId, fromYear, toYear, level, threshold } = selection;
  const analysis = useMemo(() => snapshot ? analyseDrought(snapshot, { countyId, compareId, fromYear, toYear, level, threshold }) : null, [snapshot, countyId, compareId, fromYear, toYear, level, threshold]);
  const primary = manifest.counties.find((county) => county.id === selection.countyId);
  const comparison = manifest.counties.find((county) => county.id === selection.compareId);
  const weeks = useMemo(() => analysis?.primary.weeks ?? [], [analysis]);
  const foundWeek = weeks.findIndex((week) => week.date === selection.date);
  // An address without a week starts on the worst one, in the picture, the detail and the links alike.
  const worst = useMemo(() => weeks.reduce((best, week, at) => !week.missing && week.dsci > (weeks[best]?.dsci ?? -1) ? at : best, 0), [weeks]);
  const selectedIndex = foundWeek >= 0 ? foundWeek : worst;
  const inspectedDate = weeks[selectedIndex]?.date ?? selection.date;
  const rankKey = `${selection.fromYear}:${selection.toYear}:${selection.level}:${selection.threshold}`;
  const pageCount = Math.ceil((analysis?.ranking.length ?? 0) / PAGE_SIZE);
  const currentPage = rankPage.key === rankKey ? Math.min(rankPage.page, Math.max(0, pageCount - 1)) : 0;
  const rankings = analysis?.ranking.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE) ?? [];
  const loading = !currentResult;

  function updateLocation(next, method) {
    const href = droughtLink(window.location.href, next);
    if (href === window.location.href) return;
    shareId.current += 1;
    setShareStatus("");
    setShareFallback("");
    setExportError("");
    window.history[method](window.history.state, "", href);
    window.dispatchEvent(new Event(LOCATION_EVENT));
  }

  function updateSelection(patch) {
    const next = { ...selection, ...patch };
    if (next.countyId === next.compareId) next.compareId = selection.countyId !== next.countyId ? selection.countyId : manifest.counties.find((county) => county.id !== next.countyId).id;
    if (next.fromYear > next.toYear) {
      if (patch.fromYear !== undefined) next.toYear = next.fromYear;
      else next.fromYear = next.toYear;
    }
    updateLocation(foundWeek >= 0 ? { ...next, date: inspectedDate } : next, "pushState");
  }

  function inspectDate(date) {
    updateLocation({ ...selection, date }, "replaceState");
  }

  async function copyLink() {
    if (!analysis) return;
    const link = droughtLink(window.location.href, { ...selection, date: inspectedDate });
    const id = ++shareId.current;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(link);
      if (id === shareId.current) { setShareStatus("Comparison link copied."); setShareFallback(""); }
    } catch {
      if (id === shareId.current) { setShareFallback(link); setShareStatus("Select and copy the comparison link below."); }
    }
  }

  function exportAnalysis(kind) {
    if (!analysis || !snapshot || !analysis.expected) return;
    try {
      const filename = `kfm-drought-${selection.countyId}-${selection.compareId}-${selection.fromYear}-${selection.toYear}`;
      if (kind === "csv") downloadText(droughtCsv(analysis), "text/csv;charset=utf-8", `${filename}.csv`);
      else downloadText(`${JSON.stringify({ ...droughtReceipt(analysis, manifest.snapshot), inspectedDate: weeks[selectedIndex]?.date ?? null }, null, 2)}\n`, "application/json", `${filename}-receipt.json`);
      setExportError("");
    } catch { setExportError("This browser could not create the download. Try again or use the original source files below."); }
  }

  // Both counties on one scale. The height is the share of land in drought; the colors say how bad.
  const picture = useMemo(() => analysis && weeks.length ? { dates: weeks.map((week) => week.date), rows: [analysis.primary, analysis.comparison].map((county) => ({ name: county.name, items: county.weeks.map((week) => week.missing || !Array.isArray(week.shares) ? null : droughtStack(week.shares.slice(1))) })) } : null, [analysis, weeks]);
  const tell = (at) => `${dateLabel(weeks[at].date, true)}: ${[analysis.primary, analysis.comparison].map((county) => `${county.name.replace(" County", "")} ${county.weeks[at].missing ? "no record" : `${number(county.weeks[at].shares[1])}%`}`).join(" · ")}`;
  const years = fromYear === toYear ? `${fromYear}` : `${fromYear} to ${toYear}`;
  const count = (county) => <><strong>{number(county.thresholdWeeks)}</strong> of {number(county.valid)}</>;

  return <main className={styles.page}><div className={styles.frame}>
    <LabOpening question="How much of the county was in drought?" busy={loading}>
      <LabPicture note={<span className={styles.key}>{DROUGHT.map((item) => <span key={item.name}><i style={{ background: item.color }} />{item.name}</span>)}</span>}>
        {loading && <DroughtLoadState />}{currentResult?.error && <DroughtLoadState error={currentResult.error} onRetry={() => { setResult(null); setRetry((value) => value + 1); }} />}
        {picture && <RowsOverTime key={`${countyId}-${compareId}-${fromYear}-${toYear}`} dates={picture.dates} rows={picture.rows} max={100} lines={HALF} chosen={selectedIndex} name={`Share of ${primary.name} and ${comparison.name} in drought, week by week`} tell={tell} onPick={(at) => inspectDate(weeks[at].date)} />}
      </LabPicture>
      <LabSay>{analysis && weeks.length ? <>{selection.level === 4 ? "Exceptional drought" : `${DROUGHT[selection.level - 1].name} drought or worse`} covered at least {thresholdText(threshold)}% of {primary.name} in {count(analysis.primary)} weeks, {years}. In {comparison.name} it was {count(analysis.comparison)}.</> : `${primary.name} and ${comparison.name}, week by week, ${years}.`}</LabSay>
      <LabControls>
        <label>First county<select value={selection.countyId} onChange={(event) => updateSelection({ countyId: event.currentTarget.value })}>{manifest.counties.map((county) => <option key={county.id} value={county.id}>{county.name}</option>)}</select></label>
        <label>Second county<select value={selection.compareId} onChange={(event) => updateSelection({ compareId: event.currentTarget.value })}>{manifest.counties.map((county) => <option key={county.id} value={county.id} disabled={county.id === selection.countyId}>{county.name}</option>)}</select></label>
      </LabControls>
      <LabMore>
        <label>From<select value={selection.fromYear} onChange={(event) => updateSelection({ fromYear: Number(event.currentTarget.value) })}>{YEARS.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
        <label>Through<select value={selection.toYear} onChange={(event) => updateSelection({ toYear: Number(event.currentTarget.value) })}>{YEARS.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
        <label>Severity<select value={selection.level} onChange={(event) => updateSelection({ level: Number(event.currentTarget.value) })}>{LEVELS.slice(1).map((level, index) => <option key={level} value={index + 1}>{level}</option>)}</select></label>
      <ThresholdForm key={selection.threshold} threshold={selection.threshold} onApply={(threshold) => updateSelection({ threshold })} />
      </LabMore>
    </LabOpening>

    <LabPart title="Week by week" hint="The counts, the lines and any one week" asked={/[?&](?:date|level|threshold)=/}><section className={styles.analysis} aria-label={`${primary.name} and ${comparison.name}, week by week`}>
      {analysis && <><DroughtMetrics analysis={analysis} /><p className={styles.metricNote}>The drought map is drawn once a week, as of Tuesday. The drought score adds up every level, from 0 for none to 500 for the whole county in the worst drought.</p>
        {[analysis.primary, analysis.comparison].filter((county) => county.longestRun.count && (county.longestRun.leftBoundary || county.longestRun.rightBoundary)).map((county) => <p className={styles.runNotice} key={county.id}><strong>{county.name}:</strong> {droughtRunNote(county.longestRun)}</p>)}
        {!weeks.length ? <div className={styles.emptyState} role="status"><h3>No assessments in this window.</h3><p>Choose another year range. Empty observations are never replaced with drought-free values.</p></div> : <><div className={styles.chartIntro}><h3>Drought week by week</h3><p>The lines show the share of land in drought: {severityName(selection.level).toLowerCase()}. The strip below shows every level at once.</p></div><DroughtChart analysis={analysis} selectedIndex={selectedIndex} /><DroughtInspector analysis={analysis} selectedIndex={selectedIndex} onSelectDate={inspectDate} /></>}</>}
    </section></LabPart>
    <LabPart title="All 105 counties" hint="Which had the most weeks of drought">{analysis && <section className={styles.ranking} aria-labelledby="drought-ranking-heading"><div className={styles.sectionHeading}><div><h3 id="drought-ranking-heading">All 105 counties</h3><p>{manifest.counties.length} counties, in order of how many weeks they reached your limit. Choose one to put it first above.</p></div></div><div className={styles.rankScroll} role="region" aria-label="All Kansas county rankings, horizontally and vertically scrollable" tabIndex={0}><table><caption>{severityName(selection.level)} on at least {thresholdText(selection.threshold)}% of the land · {selection.fromYear}–{selection.toYear}</caption><thead><tr><th scope="col">County</th><th scope="col">Weeks at the limit</th><th scope="col">Longest run</th><th scope="col">Most land at once</th><th scope="col">Average score</th><th scope="col">Weeks with a record</th></tr></thead><tbody>{rankings.map((county, index) => <tr key={county.id} data-selected={county.id === selection.countyId}><th scope="row"><button type="button" aria-pressed={county.id === selection.countyId} onClick={() => updateSelection({ countyId: county.id })}><span className={styles.rankNumber}>{currentPage * PAGE_SIZE + index + 1}</span><span>{county.name}</span><span className={styles.rankArrow} aria-hidden="true">↗</span></button></th><td>{county.valid ? number(county.thresholdWeeks) : "—"}<small>weeks</small></td><td>{county.valid ? number(county.longestRun.count) : "—"}<small>{compactRunBoundary(county.longestRun)}</small></td><td>{Number.isFinite(county.peakShare) ? `${number(county.peakShare, 2)}%` : "—"}</td><td>{number(county.meanDsci, 1)}<small>points</small></td><td>{county.valid}/{county.expected}<small>{county.missing} missing</small></td></tr>)}</tbody></table></div><div className={styles.pagination}><button type="button" disabled={currentPage === 0} onClick={() => setRankPage({ key: rankKey, page: currentPage - 1 })}>← Previous counties</button><span>{analysis.ranking.length ? `${currentPage * PAGE_SIZE + 1}–${Math.min((currentPage + 1) * PAGE_SIZE, analysis.ranking.length)} of ${analysis.ranking.length}` : "No counties"}</span><button type="button" disabled={currentPage + 1 >= pageCount} onClick={() => setRankPage({ key: rankKey, page: currentPage + 1 })}>Next counties →</button></div></section>}</LabPart>
    <LabPart title="Drought and winter wheat" hint={`Two harvests in ${primary.name}`}><WinterWheatReplay county={primary} snapshot={snapshot} loading={loading} firstYear={selection.wheatA ?? 2022} secondYear={selection.wheatB ?? 2023} onYears={(wheatA,wheatB)=>updateSelection({wheatA,wheatB})} /></LabPart>
    <LabPart title="Sources and method"><section className={styles.evidence} id="drought-evidence" aria-label="Sources and method">
      <div className={styles.meaning}><p><strong>Drought begins at D1.</strong> D0 means abnormally dry. These percentages describe county area; they are not the share of residents affected, a soil-moisture measurement or a count of precise physical drought days.</p><p><strong>Runs follow consecutive observed Tuesday assessments.</strong> Missing weeks break runs. A run touching your analysis window may continue beyond it. Six years do not establish a climate normal or a causal explanation.</p></div>
      <div className={styles.sourceBody}><p className={styles.attribution}>{manifest.attribution}</p><div className={styles.sourceLinks}><a href={manifest.documentation} target="_blank" rel="noreferrer">Official data documentation ↗</a><a href={manifest.permission} target="_blank" rel="noreferrer">Permission & attribution ↗</a><a href={manifest.snapshot.url} download>Download every county (JSON)</a></div><p>Cumulative D1+/D2+/D3+ shares include every more severe category. The stacked strip uses the mutually exclusive categories None, D0 only, D1 only, D2 only, D3 only and D4. No cumulative shares are stacked together.</p><p>Threshold comparisons include values at the threshold. Every county keeps its own reported/expected assessment count. The mean DSCI averages reported index values, in points on a 0–500 scale. The CSV dates for reported assessments describe the provider’s Tuesday–Monday validity interval. Publication time and the physical duration of drought are separate.</p><dl className={styles.snapshotFacts}><div><dt>Years covered</dt><dd>{manifest.counties.length} counties · {number(manifest.snapshot.weeks)} assessment dates · {number(manifest.snapshot.records)} county-assessment records</dd></div><div><dt>File made</dt><dd><time dateTime={manifest.generatedAt}>{captureLabel(manifest.generatedAt)}</time></dd></div><div><dt>File check</dt><dd><code>{manifest.snapshot.sha256}</code></dd></div></dl><h3>Original annual provider files</h3><p>The source may be updated. The file checks below say exactly which files were used.</p><ul className={styles.sourceFiles}>{manifest.sources.map((source) => <li key={source.year}><a href={source.url} target="_blank" rel="noreferrer">{source.year} county-area CSV ↗</a><small>Captured {captureLabel(source.capturedAt)} · {number(source.bytes)} bytes</small><code>{source.sha256}</code></li>)}</ul><p>We work out the file checks ourselves; they are not a signature from the source.</p></div>
    </section></LabPart>
    <LabEnd>
      <GuidedReportActions small ready={Boolean(analysis&&analysis.expected)} capture={()=>countyDroughtGuideReport(analysis,manifest.snapshot,{...selection,date:inspectedDate})} description="Adds the two counties, the drought level you chose and the weeks counted."/>
      <button type="button" disabled={!analysis || !analysis.expected} onClick={() => exportAnalysis("csv")}>Download comparison CSV ↓</button>
      <button type="button" disabled={!analysis || !analysis.expected} onClick={() => exportAnalysis("receipt")}>Download the details (JSON)</button>
      <button type="button" disabled={!analysis} onClick={copyLink}>Copy comparison link ↗</button>
      <LabEndMore title="Save or reopen"><NativeScienceNotebook workspace="drought" selection={{...selection,wheatA:selection.wheatA ?? 2022,wheatB:selection.wheatB ?? 2023}} ready={Boolean(snapshot)} verifiedBindings={{"county-drought":currentResult?.snapshotHash}} title={`${primary.name} & ${comparison.name} · ${fromYear}–${toYear}`} /></LabEndMore>
      <LabEndMore title="Related labs"><nav className={styles.related} aria-label="Related labs"><Link href="/labs/drought-replay">2012 drought replay</Link><Link href="/labs/heat-and-rain">Heat and rain</Link><Link href="/labs/soil-profile">Soil profile</Link><Link href="/compare?what=places">Compare two places</Link><Link href="/observatory/sources">Where the records come from</Link><Link href="/science">All labs</Link></nav></LabEndMore>
      <ScienceNav active="drought" selection={{ ...selection, date: inspectedDate }} sourceHref="#drought-evidence" sourceLabel="Sources and method" />
      {exportError && <p className={styles.errorText} role="alert">{exportError}</p>}
      {(shareStatus || shareFallback) && <div><p className={styles.shareStatus} role="status">{shareStatus}</p>{shareFallback && <label className={styles.shareFallback}>Comparison link<input type="text" value={shareFallback} readOnly onFocus={(event) => event.currentTarget.select()} /></label>}</div>}
    </LabEnd>
  </div></main>;
}
