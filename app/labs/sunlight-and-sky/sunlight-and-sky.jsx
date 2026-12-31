"use client";

import GuidedReportActions from '../guided-report-actions.jsx';
import { sunlightGuideReport } from '../guided-report-model.mjs';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import ScienceNav from "../../science/science-nav";
import RowsOverTime from "../rows-over-time.jsx";
import { LabControls, LabEnd, LabEndMore, LabMore, LabOpening, LabPart, LabPicture, LabSay } from "../lab-frame.jsx";
import NativeScienceNotebook from "../NativeScienceNotebook.jsx";
import { analyseSunlight, sunlightCsv, sunlightReceipt } from "./sunlight-model.mjs";
import { loadSunlightSnapshot } from "./snapshot-loader.mjs";
import styles from "./sunlight-and-sky.module.css";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const YEARS = [2025, 2024, 2023, 2022, 2021, 2020];
const LOCATION_EVENT = "kfm-sunlight-selection";
const PAGE_SIZE = 10;
const UNIT = "kWh a square meter";
const SUN = "#ffbe55";
const PLOT = { width: 1000, height: 310, left: 45, right: 18, top: 22, bottom: 47 };
const number = (value, digits = 2) => Number.isFinite(value) ? value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }) : "—";
const count = (value) => number(value, 0);
const signed = (value) => Number.isFinite(value) ? `${value > 0 ? "+" : ""}${number(value)}` : "—";
const valid = (reading) => reading?.state === "modeled" && Number.isFinite(reading.value);
const dateLabel = (date, short = false) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: short ? "short" : "long", day: "numeric", ...(short ? {} : { year: "numeric" }) }).format(new Date(`${date}T12:00:00Z`));
const captureLabel = (raw) => raw ? raw.replace("T", " ").replace(/Z$/, " UTC") : "Not supplied";

function integer(raw, minimum, maximum, fallback) {
  return raw !== null && /^\d+$/.test(raw) && Number(raw) >= minimum && Number(raw) <= maximum ? Number(raw) : fallback;
}

function calendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function sunlightSelection(manifest, search = "") {
  const query = new URLSearchParams(search);
  const point = (key, preferred) => manifest.points.some((item) => item.id === query.get(key)) ? query.get(key) : (manifest.points.find((item) => item.id === preferred) ?? manifest.points[0]).id;
  const year = integer(query.get("year"), 2020, 2025, 2025);
  const month = integer(query.get("month"), 0, 12, 0);
  const requestedDate = query.get("date") ?? "";
  const date = calendarDate(requestedDate) && requestedDate.startsWith(String(year)) && (!month || Number(requestedDate.slice(5, 7)) === month)
    ? requestedDate : `${year}-${String(month || 7).padStart(2, "0")}-01`;
  return { primary: point("primary", "dodge-city"), comparison: point("comparison", "topeka"), year, month, date };
}

/** The brightest day of the first area, or of the second when the first has none. */
export function brightestDay(analysis) {
  for (const place of ["primary", "comparison"]) {
    const best = analysis.days.reduce((top, day) => valid(day[place].allSky) && day[place].allSky.value > (top?.[place].allSky.value ?? -1) ? day : top, null);
    if (best) return best.date;
  }
  return null;
}

export function sunlightLink(href, selection) {
  const url = new URL(href);
  url.search = "";
  url.hash = "";
  for (const key of ["primary", "comparison", "year", "month", "date"]) url.searchParams.set(key, String(selection[key]));
  return url.toString();
}

function subscribeLocation(callback) {
  window.addEventListener("popstate", callback);
  window.addEventListener(LOCATION_EVENT, callback);
  return () => { window.removeEventListener("popstate", callback); window.removeEventListener(LOCATION_EVENT, callback); };
}
const locationSearch = () => window.location.search;
const serverSearch = () => "";

function downloadText(value, type, filename) {
  const objectUrl = URL.createObjectURL(new Blob([value], { type }));
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export function SunlightSummary({ analysis }) {
  const { summary } = analysis;
  return <dl className={styles.metrics}>
    <div className={styles.primaryMetric}><dt>{analysis.point.name} · an average day</dt><dd><strong>{number(summary.primary.mean)}</strong><span>{UNIT}</span></dd><dd data-note><small>{count(summary.primary.validDays)}/{count(summary.expected)} days with an estimate</small></dd></div>
    <div className={styles.comparisonMetric}><dt>{analysis.comparisonPoint.name} · an average day</dt><dd><strong>{number(summary.comparison.mean)}</strong><span>{UNIT}</span></dd><dd data-note><small>{count(summary.comparison.validDays)}/{count(summary.expected)} days with an estimate</small></dd></div>
    <div><dt>The difference, on days both have</dt><dd><strong>{signed(summary.paired.meanDifference)}</strong><span>{UNIT}</span></dd><dd data-note><small>{analysis.point.name} minus {analysis.comparisonPoint.name} · {count(summary.paired.days)}/{count(summary.expected)} days</small></dd></div>
  </dl>;
}

export function sunlightSeriesPath(days, place, parameter, x, y) {
  let drawing = false;
  return days.map((day, index) => {
    const reading = day[place][parameter];
    if (!valid(reading)) { drawing = false; return ""; }
    const command = drawing ? "L" : "M";
    drawing = true;
    return `${command}${x(index).toFixed(2)},${y(reading.value).toFixed(2)}`;
  }).join(" ");
}

export function SunlightPlot({ analysis, selectedIndex }) {
  const { days } = analysis;
  const series = [{ place: "primary", parameter: "clearSky", className: "clearLine", label: `${analysis.point.name} · if no clouds` }, { place: "comparison", parameter: "allSky", className: "comparisonLine", label: analysis.comparisonPoint.name }, { place: "primary", parameter: "allSky", className: "primaryLine", label: analysis.point.name }];
  const values = days.flatMap((day) => series.flatMap(({ place, parameter }) => valid(day[place][parameter]) ? [day[place][parameter].value] : []));
  const topValue = Math.max(2, Math.ceil((values.length ? Math.max(...values) : 10) / 2) * 2);
  const bottom = PLOT.height - PLOT.bottom;
  const x = (index) => PLOT.left + (days.length < 2 ? .5 : index / (days.length - 1)) * (PLOT.width - PLOT.left - PLOT.right);
  const y = (value) => bottom - value / topValue * (bottom - PLOT.top);
  const ticks = Array.from({ length: 6 }, (_, index) => topValue / 5 * index);
  const xTicks = days.reduce((found, day, index) => {
    if (analysis.month ? [0, 7, 14, 21, days.length - 1].includes(index) : day.date.endsWith("-01") && ["01", "03", "05", "07", "09", "11"].includes(day.date.slice(5, 7))) found.push(index);
    return found;
  }, []);
  const selected = days[selectedIndex];
  return <figure className={styles.plot}><figcaption><div><h3>Both areas, day by day</h3></div><span className={styles.plotUnit}>{UNIT}, each day</span></figcaption>
    <div className={styles.plotCanvas}><svg viewBox={`0 0 ${PLOT.width} ${PLOT.height}`} preserveAspectRatio="none" role="img" aria-labelledby="sunlight-plot-title sunlight-plot-description">
      <title id="sunlight-plot-title">{`Modeled daily sunlight energy, ${analysis.point.name} and ${analysis.comparisonPoint.name}, ${days[0]?.date ?? "no dates"} through ${days.at(-1)?.date ?? "no dates"}`}</title>
      <desc id="sunlight-plot-description">Two lines, one for each area, and a dashed line for the first area on a day with no clouds. A day with no estimate breaks the line. The exact figures are below. These are estimates, not readings on the ground.</desc>
      {ticks.map((tick) => <line key={tick} className={styles.gridLine} x1={PLOT.left} x2={PLOT.width - PLOT.right} y1={y(tick)} y2={y(tick)} />)}
      {selected && <line className={styles.inspectionLine} x1={x(selectedIndex)} x2={x(selectedIndex)} y1={PLOT.top} y2={bottom} />}
      {series.map(({ place, parameter, className }) => <g key={`${place}-${parameter}`}><path className={styles[className]} d={sunlightSeriesPath(days, place, parameter, x, y)} vectorEffect="non-scaling-stroke" />{days.map((day, index) => valid(day[place][parameter]) && (!index || !valid(days[index - 1][place][parameter])) && (index === days.length - 1 || !valid(days[index + 1][place][parameter])) ? <circle key={day.date} className={styles[`${className}Point`]} cx={x(index)} cy={y(day[place][parameter].value)} r={3.2} /> : null)}{selected && valid(selected[place][parameter]) && <circle className={styles[`${className}Point`]} cx={x(selectedIndex)} cy={y(selected[place][parameter].value)} r={5} />}</g>)}
      {days.map((day, index) => !valid(day.primary.allSky) || !valid(day.comparison.allSky) ? <line key={day.date} className={styles.missingMark} x1={x(index)} x2={x(index)} y1={bottom + 7} y2={bottom + 13} /> : null)}
    </svg><div className={styles.yAxis} aria-hidden="true">{ticks.map((tick) => <span key={tick} style={{ left: `${PLOT.left / PLOT.width * 100}%`, top: `${y(tick) / PLOT.height * 100}%` }}>{number(tick, tick % 1 ? 1 : 0)}</span>)}</div><div className={styles.xAxis} aria-hidden="true">{xTicks.map((index) => <span key={index} style={{ left: `${x(index) / PLOT.width * 100}%`, top: `${(bottom + 34) / PLOT.height * 100}%` }} data-align={index === 0 ? "start" : index === days.length - 1 ? "end" : "middle"}>{dateLabel(days[index].date, true)}</span>)}</div></div>
    <ul className={styles.plotLegend} aria-label="Sunlight series legend">{[...series].reverse().map((item) => <li key={`${item.place}-${item.parameter}`}><i className={styles[`${item.className}Key`]} />{item.label}</li>)}<li><i className={styles.gapKey} />A day with no estimate leaves a gap</li></ul>
    <p className={styles.referenceNote}>The dashed line is NASA’s estimate of the same day with no clouds. The space below it is not a measure of cloud. Where a day comes out above it, we left it as it is.</p>
  </figure>;
}

function ReadingValue({ reading }) {
  return <><strong>{valid(reading) ? number(reading.value) : "No estimate"}</strong><small>{valid(reading) ? UNIT : "NASA has no figure for this day"}</small></>;
}

export function SunlightDayInspector({ analysis, selectedIndex, onSelectDate }) {
  const { days } = analysis;
  const day = days[selectedIndex];
  if (!day) return null;
  function selectDate(event) {
    const date = event.currentTarget.value;
    if (calendarDate(date) && days.some((item) => item.date === date)) onSelectDate(date);
  }
  return <section className={styles.inspector} id="sunlight-day" aria-labelledby="sunlight-day-heading"><div className={styles.inspectorHeader}><div><h3 id="sunlight-day-heading">{dateLabel(day.date)}</h3><p>NASA’s day follows the sun, not the clock.</p></div><div className={styles.dateControls}><button type="button" aria-label="The day before" disabled={selectedIndex === 0} onClick={() => onSelectDate(days[selectedIndex - 1].date)}>←</button><label>Day<input type="date" value={day.date} min={days[0].date} max={days.at(-1).date} onInput={selectDate} onChange={selectDate} /></label><button type="button" aria-label="The day after" disabled={selectedIndex === days.length - 1} onClick={() => onSelectDate(days[selectedIndex + 1].date)}>→</button></div></div>
    <div className={styles.inspectorReadings}>{[["primary", analysis.point.name], ["comparison", analysis.comparisonPoint.name]].map(([place, name]) => <div key={place}><h4>{name}</h4><dl><div><dt>Sunlight that reached the ground</dt><dd><ReadingValue reading={day[place].allSky} /></dd></div><div><dt>The same day with no clouds</dt><dd><ReadingValue reading={day[place].clearSky} /></dd></div></dl><a href={analysis.sources[place].url} target="_blank" rel="noreferrer">The original at NASA ↗</a></div>)}</div>
  </section>;
}

export function SunlightMonths({ analysis, onSelectMonth }) {
  return <section className={styles.monthly} aria-labelledby="sunlight-monthly-heading"><div className={styles.sectionHeader}><div><h3 id="sunlight-monthly-heading">{analysis.year}, month by month</h3><p>Choose a month to see only its days.</p></div><button type="button" aria-pressed={analysis.month === 0} onClick={() => onSelectMonth(0)}>Show full year</button></div>
    <div className={`kfm-own ${styles.monthStrip}`} aria-label="Choose a month">{analysis.monthly.map((month) => <button type="button" key={month.month} aria-label={`${MONTHS[month.month - 1]} ${analysis.year}, ${analysis.point.name}, ${number(month.primary.mean)} ${UNIT} on an average day`} aria-pressed={analysis.month === month.month} onClick={() => onSelectMonth(month.month)}><span>{MONTHS[month.month - 1].slice(0, 3)}</span><strong>{number(month.primary.mean)}</strong><small>{month.primary.validDays}/{month.expected} days</small></button>)}</div><p className={styles.monthStripNote}>{analysis.point.name}, an average day of each month, in {UNIT}. The table has both areas.</p>
    <div className={styles.tableScroll} role="region" aria-label="Sunlight month by month; scroll sideways to see all" tabIndex={0}><table><caption>{analysis.year}, an average day of each month, in {UNIT}</caption><thead><tr><th scope="col">Month</th><th scope="col">{analysis.point.name}</th><th scope="col">{analysis.comparisonPoint.name}</th><th scope="col">The difference</th></tr></thead><tbody>{analysis.monthly.map((month) => <tr key={month.month} data-selected={month.month === analysis.month}><th scope="row">{MONTHS[month.month - 1]}</th><td>{number(month.primary.mean)}<small>{month.primary.validDays}/{month.expected} days</small></td><td>{number(month.comparison.mean)}<small>{month.comparison.validDays}/{month.expected} days</small></td><td>{signed(month.paired.meanDifference)}<small>{month.paired.days}/{month.expected} days</small></td></tr>)}</tbody></table></div>
  </section>;
}

export default function SunlightAndSky({ manifest }) {
  const search = useSyncExternalStore(subscribeLocation, locationSearch, serverSearch);
  const asked = useMemo(() => sunlightSelection(manifest, search), [manifest, search]), dated = new URLSearchParams(search).get("date") === asked.date;
  const primary = manifest.points.find((point) => point.id === asked.primary);
  const comparison = manifest.points.find((point) => point.id === asked.comparison);
  const pairKey = `${primary.id}:${primary.sha256}:${comparison.id}:${comparison.sha256}`;
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const requestId = useRef(0);
  const shareId = useRef(0);
  const [share, setShare] = useState(null);
  const [exportError, setExportError] = useState("");
  const [recordsPage, setRecordsPage] = useState({ key: "", page: 0 });

  useEffect(() => {
    const controller = new AbortController();
    const id = ++requestId.current;
    const primaryRead = loadSunlightSnapshot(primary, { signal: controller.signal });
    const comparisonRead = primary.id === comparison.id && primary.sha256 === comparison.sha256 ? primaryRead : loadSunlightSnapshot(comparison, { signal: controller.signal });
    Promise.all([primaryRead, comparisonRead]).then(([primarySnapshot, comparisonSnapshot]) => {
      if (!controller.signal.aborted && requestId.current === id) setResult({ key: pairKey, primarySnapshot, comparisonSnapshot, verifiedBindings:{[`sunlight-${primary.id}`]:primary.sha256,[`sunlight-${comparison.id}`]:comparison.sha256}, error: "" });
    }).catch((error) => {
      if (!controller.signal.aborted && requestId.current === id) { controller.abort(); setResult({ key: pairKey, primarySnapshot: null, comparisonSnapshot: null, error: error instanceof Error ? error.message : "The sunlight records could not be read." }); }
    });
    return () => controller.abort();
  }, [primary, comparison, pairKey, retry]);

  const currentResult = result?.key === pairKey ? result : null;
  const analysis = useMemo(() => currentResult?.primarySnapshot && currentResult?.comparisonSnapshot ? analyseSunlight(currentResult.primarySnapshot, currentResult.comparisonSnapshot, { year: asked.year, month: asked.month }) : null, [currentResult, asked.year, asked.month]);
  // Without a day in the address, the picture, the detail, the links and the report all use the brightest one.
  const brightest = useMemo(() => analysis && brightestDay(analysis), [analysis]);
  const selection = useMemo(() => !dated && brightest ? { ...asked, date: brightest } : asked, [asked, dated, brightest]);
  const selectionKey = `${pairKey}:${selection.year}:${selection.month}:${selection.date}`;
  const days = analysis?.days ?? [];
  const selectedIndex = Math.max(0, days.findIndex((day) => day.date === selection.date));
  const loading = !currentResult;
  const periodLabel = `${selection.month ? `${MONTHS[selection.month - 1]} ` : ""}${selection.year}`;
  const pageKey = `${pairKey}:${selection.year}:${selection.month}`;
  const pageCount = Math.ceil(days.length / PAGE_SIZE);
  const currentPage = recordsPage.key === pageKey ? Math.min(recordsPage.page, Math.max(0, pageCount - 1)) : 0;
  const pageDays = days.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  function updateSelection(patch) {
    const next = sunlightSelection(manifest, new URL(sunlightLink(window.location.href, { ...asked, ...patch })).search), link = new URL(sunlightLink(window.location.href, next));
    // A day nobody chose stays out of the address, so another year or area starts on its own brightest day.
    if (!("date" in patch || (dated && !["primary", "year", "month"].some((key) => key in patch)))) link.searchParams.delete("date");
    const href = link.toString();
    if (href === window.location.href) return;
    if (next.primary !== selection.primary || next.comparison !== selection.comparison) setResult(null);
    shareId.current += 1;
    setShare(null);
    setExportError("");
    window.history.pushState(window.history.state, "", href);
    window.dispatchEvent(new Event(LOCATION_EVENT));
  }

  async function copyLink() {
    const link = sunlightLink(window.location.href, selection);
    const id = ++shareId.current;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(link);
      if (id === shareId.current) setShare({ key: selectionKey, status: "Analysis link copied, including the inspected date.", fallback: "" });
    } catch {
      if (id === shareId.current) setShare({ key: selectionKey, status: "Select and copy the analysis link below.", fallback: link });
    }
  }

  function exportAnalysis(kind) {
    if (!analysis || !days.length) return;
    try {
      const filename = `kfm-sunlight-${selection.primary}-vs-${selection.comparison}-${selection.year}-${selection.month ? String(selection.month).padStart(2, "0") : "full-year"}`;
      if (kind === "csv") downloadText(sunlightCsv(analysis), "text/csv;charset=utf-8", `${filename}.csv`);
      else downloadText(`${JSON.stringify({ ...sunlightReceipt(analysis), uiContext: { inspectedDate: days[selectedIndex]?.date ?? null, analysisLink: sunlightLink(window.location.href, selection) } }, null, 2)}\n`, "application/json", `${filename}-receipt.json`);
      setExportError("");
    } catch {
      setExportError("This browser could not create the download. Try again or open the original NASA source files below.");
    }
  }

  const place = (name) => name.replace(/ area$/, ""), here = place(primary.name), there = place(comparison.name), same = primary.id === comparison.id;
  const picture = useMemo(() => {
    if (!analysis?.days.length) return null;
    const shown = analysis.point.id === analysis.comparisonPoint.id ? ["primary"] : ["primary", "comparison"], values = analysis.days.flatMap((day) => shown.map((at) => day[at].allSky.value).filter(Number.isFinite));
    return { dates: analysis.days.map((day) => day.date), max: Math.max(9, Math.ceil(Math.max(0, ...values))), shown, rows: shown.map((at) => ({ name: at === "primary" ? analysis.point.name : analysis.comparisonPoint.name, items: analysis.days.map((day) => valid(day[at].allSky) ? [[0, day[at].allSky.value, SUN]] : null) })) };
  }, [analysis]);
  const say = (day) => `${dateLabel(day.date, true)}, ${day.date.slice(0, 4)}: ${picture.shown.map((at) => `${at === "primary" ? here : there} ${valid(day[at].allSky) ? number(day[at].allSky.value, 1) : "no estimate"}`).join(" · ")}`;
  const mean = analysis?.summary.primary.mean, other = analysis?.summary.comparison.mean;
  return <main className={styles.page}><div className={styles.frame}>
    <LabOpening question="Which part of Kansas gets more sun?" busy={loading}>
      <LabPicture note={picture && `One bar is one day’s sunlight, in ${UNIT}. NASA estimates it from satellites.`}>
        {loading && <div className={styles.loadState} role="status"><span>…</span><div><h3>Loading the sunlight record</h3><p>Loading the records for both areas.</p></div></div>}
      {currentResult?.error && <div className={styles.loadState} role="alert"><span>!</span><div><h3>The sunlight records could not be loaded.</h3><p>{currentResult.error}</p><button type="button" onClick={() => { setResult(null); setRetry((value) => value + 1); }}>Try again</button></div></div>}
        {picture && <RowsOverTime key={`${pairKey}:${asked.year}:${asked.month}`} dates={picture.dates} rows={picture.rows} max={picture.max} lines={[{ at: 5, label: "5 kWh" }]} chosen={selectedIndex} name={`Sunlight ${same ? `at ${here}` : `at ${here} and ${there}`}, each day of ${periodLabel}`} tell={(at) => say(days[at])} onPick={(at) => updateSelection({ date: days[at].date })} />}
      </LabPicture>
      <LabSay>{!analysis ? `${here} and ${there}, ${periodLabel}.` : !Number.isFinite(mean) && !Number.isFinite(other) ? `NASA has no estimates for ${periodLabel}.` : same ? <>An average day in {periodLabel} brought {here} <strong>{number(mean, 1)} kWh</strong>. Choose another second area to compare.</> : <>An average day in {periodLabel} brought {here} <strong>{Number.isFinite(mean) ? `${number(mean, 1)} kWh` : "no estimate"}</strong> of sunlight, and {there} <strong>{Number.isFinite(other) ? number(other, 1) : "no estimate"}</strong>.</>}</LabSay>
      <LabControls>
        <label>First area<select value={selection.primary} onChange={(event) => updateSelection({ primary: event.target.value })}>{manifest.points.map((point) => <option key={point.id} value={point.id}>{point.name}</option>)}</select></label>
        <label>Second area<select value={selection.comparison} onChange={(event) => updateSelection({ comparison: event.target.value })}>{manifest.points.map((point) => <option key={point.id} value={point.id}>{point.name}</option>)}</select></label>
      </LabControls>
      <LabMore>
        <label>Year<select value={selection.year} onChange={(event) => updateSelection({ year: Number(event.target.value) })}>{YEARS.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
        <label>Months<select value={selection.month} onChange={(event) => updateSelection({ month: Number(event.target.value) })}><option value={0}>Full year</option>{MONTHS.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label>
      </LabMore>
    </LabOpening>

    <LabPart title="One day up close" hint="Beside the same day with no clouds" asked={/[?&]date=/}>{analysis && <section className={styles.analysis} aria-label={`${here} and ${there}, ${periodLabel}`}>
      {analysis.summary.primary.validDays === 0 && analysis.summary.comparison.validDays === 0 && <div className={styles.emptyState} role="status"><h3>NASA has no estimates for these days.</h3><p>Choose other months or another year. A missing day is never a zero.</p></div>}<SunlightDayInspector analysis={analysis} selectedIndex={selectedIndex} onSelectDate={(date) => updateSelection({ date })} /><SunlightPlot analysis={analysis} selectedIndex={selectedIndex} />
    </section>}</LabPart>
    <LabPart title="Month by month" hint="An average day of each month">{analysis && <><SunlightSummary analysis={analysis} /><SunlightMonths analysis={analysis} onSelectMonth={(month) => updateSelection({ month })} /></>}</LabPart>
    <LabPart title="Sources and method"><section className={styles.evidence} id="sunlight-sources" aria-label="Sources and method">
      <p className={styles.meaningNote}>Satellites and a computer model give these figures, on a nominal {manifest.grid.latitudeDegrees}° × {manifest.grid.longitudeDegrees}° radiation grid. These are estimates, not ground-station readings, sunlight hours or panel output.</p>
      <div className={styles.methodIntro}><div><h3>Energy, not electricity.</h3><p>These figures are the sunlight that falls on each flat square meter in a day, in kilowatt-hours. They are not the electricity a panel would make, hours of sunshine or a forecast.</p><p>NASA’s day runs on sun time, not clock time, so it does not start at midnight in Kansas. Six years are too few to show a trend.</p></div><div><h3>Only days that both areas have.</h3><p>Each area’s average uses the days it has. The difference is the first area minus the second, on days both have. A missing day never counts as zero.</p>{analysis && <dl className={styles.clearSkySummary}><div><dt>An average day, compared with the same day without clouds</dt><dd>{signed(analysis.summary.clearSky.meanDifference)} {UNIT}<small>{analysis.summary.clearSky.days}/{analysis.expected} days</small></dd></div></dl>}<p>The clear-sky line is NASA’s estimate of a day with no clouds. It is not a measure of cloud.</p></div></div>
      <details className={styles.methods}><summary>The points used, the grid and the source files</summary><div className={styles.methodsBody}><p>{manifest.grid.description} Three query points provide context for coarse radiation grids, not complete coverage of an area, county or field. Returned coordinates are provider point-query metadata; they do not verify grid-cell centers or boundaries.</p><div className={styles.sourcePoints}>{[primary, ...(comparison.id === primary.id ? [] : [comparison])].map((point) => <article key={point.id}><h3>{point.name}</h3><dl><div><dt>Queried latitude, longitude</dt><dd><code>{String(point.latitude)}, {String(point.longitude)}</code></dd></div><div><dt>Returned geometry array</dt><dd><code>[{point.provider.returnedCoordinates.join(", ")}]</code><small>Longitude, latitude, elevation · provider metadata</small></dd></div><div><dt>Provider / API</dt><dd>{manifest.provider} · {point.provider.api.name} {point.provider.api.version}</dd></div><div><dt>Radiation product / time</dt><dd>{point.provider.sources.join(", ")} · {point.provider.timeStandard}</dd></div><div><dt>Saved from NASA</dt><dd><time dateTime={point.source.capturedAt}>{captureLabel(point.source.capturedAt)}</time>{point.source.lastModified && <small>Last-Modified: {point.source.lastModified}</small>}</dd></div><div><dt>Original request / file check</dt><dd><a href={point.source.url} target="_blank" rel="noreferrer">The original at NASA ↗</a><code>{point.source.sha256}</code><small>{count(point.source.bytes)} bytes</small></dd></div><div><dt>File shown / file check</dt><dd><a href={point.url}>Open the file used here</a><code>{point.sha256}</code><small>{count(point.bytes)} decoded bytes · {count(point.records)} calendar records</small></dd></div></dl></article>)}</div><div className={styles.documentationLinks}><a href={manifest.documentation} target="_blank" rel="noreferrer">Daily parameter documentation ↗</a><a href={manifest.methodology} target="_blank" rel="noreferrer">NASA POWER methodology ↗</a><a href={manifest.timeDocumentation} target="_blank" rel="noreferrer">Local Solar Time definition ↗</a><a href={manifest.rights} target="_blank" rel="noreferrer">NASA data rights ↗</a><a href={manifest.referencing} target="_blank" rel="noreferrer">POWER credit &amp; citation guidance ↗</a></div><p>{manifest.acknowledgment}</p><p>Source parameter <code>ALLSKY_SFC_SW_DWN</code> is all-sky incoming shortwave energy at a horizontal surface. <code>CLRSKY_SFC_SW_DWN</code> is the estimate for a clear sky. A missing day is shown as missing; a real zero stays zero.</p><p className={styles.integrityNote}>We work out these file checks ourselves; they are not a signature from NASA.</p></div></details>
      {analysis && <details className={styles.dailyRecords}><summary>The file rows, day by day<span>With the source’s own codes</span></summary><div className={styles.recordsBody}><div className={styles.tableScroll} role="region" aria-label="Daily modeled sunlight source values, horizontally scrollable" tabIndex={0}><table><caption>{periodLabel} · {days.length} selected calendar dates · page {currentPage + 1} of {pageCount}</caption><thead><tr><th scope="col">Date</th><th scope="col">Primary all-sky</th><th scope="col">Comparison all-sky</th><th scope="col">Primary clear-sky</th><th scope="col">Comparison clear-sky</th></tr></thead><tbody>{pageDays.map((day) => <tr key={day.date}><th scope="row"><button type="button" onClick={() => updateSelection({ date: day.date })}>{day.date}</button><code>{day.sourceKey}</code></th>{[["primary", "allSky"], ["comparison", "allSky"], ["primary", "clearSky"], ["comparison", "clearSky"]].map(([place, parameter]) => <td key={`${place}-${parameter}`}><strong>{valid(day[place][parameter]) ? number(day[place][parameter].value) : "Unavailable"}</strong><small>raw <code>{String(day[place][parameter].raw)}</code> · {day[place][parameter].state}</small></td>)}</tr>)}</tbody></table></div><div className={styles.pagination}><button type="button" disabled={currentPage === 0} onClick={() => setRecordsPage({ key: pageKey, page: currentPage - 1 })}>← Previous dates</button><span>{currentPage * PAGE_SIZE + 1}–{Math.min((currentPage + 1) * PAGE_SIZE, days.length)} of {days.length}</span><button type="button" disabled={currentPage + 1 >= pageCount} onClick={() => setRecordsPage({ key: pageKey, page: currentPage + 1 })}>Next dates →</button></div></div></details>}
    </section></LabPart>
    <LabEnd>
      <GuidedReportActions small ready={Boolean(analysis&&days.length)} capture={()=>sunlightGuideReport(analysis,selection)}/>
      <button type="button" disabled={!analysis || !days.length} onClick={() => exportAnalysis("csv")}>Download daily CSV ↓</button>
      <button type="button" disabled={!analysis || !days.length} onClick={() => exportAnalysis("receipt")}>Download the details (JSON)</button>
      <a href={primary.source.url} target="_blank" rel="noreferrer">Original NASA source ↗</a>
      <button type="button" onClick={copyLink}>Copy analysis link ↗</button>
      <LabEndMore title="Save or reopen"><NativeScienceNotebook workspace="sunlight" selection={selection} ready={Boolean(analysis)} verifiedBindings={currentResult?.verifiedBindings} title={`${primary.name} & ${comparison.name} · ${selection.year}`} /></LabEndMore>
      <LabEndMore title="Related labs"><nav className={styles.related} aria-label="Related labs"><p>These daily estimates are separate from the map’s monthly PRISM solar archive and calculated daylight.</p><Link href="/labs/heat-and-rain">Heat and rain</Link><Link href="/labs/soil-profile">Soil profile</Link><Link href="/?topic=sky">The sky on the map</Link><Link href="/?topic=weather">The weather on the map</Link><Link href="/science">All labs</Link></nav></LabEndMore>
      <ScienceNav active="sunlight" selection={selection} sourceHref="#sunlight-sources" sourceLabel="Sources and method" />
      {exportError && <p className={styles.errorText} role="alert">{exportError}</p>}
      {share?.key === selectionKey && <div><p className={styles.shareStatus} role="status">{share.status}</p>{share.fallback && <label className={styles.shareFallback}>Analysis link<input type="text" readOnly value={share.fallback} onFocus={(event) => event.target.select()} /></label>}</div>}
    </LabEnd>
  </div></main>;
}
