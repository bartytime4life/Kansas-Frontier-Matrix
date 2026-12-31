"use client";

import GuidedReportActions from '../guided-report-actions.jsx';
import { airGuideReport } from '../guided-report-model.mjs';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import ScienceNav from "../../science/science-nav";
import NativeScienceNotebook from "../NativeScienceNotebook.jsx";
import { analyseAir, airCsv, airReceipt, CATEGORIES, YEARS } from "./air-model.mjs";
import { loadAirSnapshot } from "./snapshot-loader.mjs";
import { LabControls, LabEnd, LabEndMore, LabMore, LabOpening, LabPart, LabPicture, LabSay } from "../lab-frame.jsx";
import AirYear from "./air-year.jsx";
import { CATEGORY_COLORS, POLLUTANT_NAMES } from "./air-words.mjs";
import styles from "./daily-air-quality.module.css";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const LOCATION_EVENT = "kfm-air-selection";
const CATEGORY_RANGES = ["0–50", "51–100", "101–150", "151–200", "201–300", "301+"];
const PLOT = { width: 980, height: 290, left: 54, right: 22, top: 28, bottom: 48 };
const number = (value, digits = 0) => Number.isFinite(value) ? value.toLocaleString("en-US", { maximumFractionDigits: digits }) : "—";
const color = (category) => CATEGORY_COLORS[category] ?? "#729097";

function integer(raw, minimum, maximum, fallback) {
  return raw !== null && /^\d+$/.test(raw) && Number(raw) >= minimum && Number(raw) <= maximum ? Number(raw) : fallback;
}

function calendarDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export function airSelection(manifest, search = "") {
  const query = new URLSearchParams(search);
  const preferred = manifest.counties.find((county) => county.id === "20173") ?? manifest.counties[0];
  const year = integer(query.get("year"), YEARS[0], YEARS.at(-1), 2023);
  const month = integer(query.get("month"), 0, 12, 0);
  const requestedDate = query.get("date") ?? "";
  const date = calendarDate(requestedDate) && requestedDate.startsWith(String(year)) && (!month || Number(requestedDate.slice(5, 7)) === month)
    ? requestedDate : `${year}-${String(month || 9).padStart(2, "0")}-06`;
  return {
    county: manifest.counties.some((county) => county.id === query.get("county")) ? query.get("county") : preferred.id,
    year,
    month,
    threshold: integer(query.get("threshold"), 0, 500, 101),
    date,
  };
}

export function airLink(href, selection) {
  const url = new URL(href);
  url.search = "";
  url.hash = "";
  for (const key of ["county", "year", "month", "threshold", "date"]) url.searchParams.set(key, String(selection[key]));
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
const dateLabel = (date, short = false) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: short ? "short" : "long", day: "numeric", ...(short ? {} : { year: "numeric" }) }).format(new Date(`${date}T12:00:00Z`));
const pollutant = (name) => POLLUTANT_NAMES[name] ?? name;
const captureLabel = (raw) => raw ? raw.replace("T", " ").replace(/Z$/, " UTC") : "Not supplied";
const boundaryLabel = (value) => value === "window" ? "the dates you chose begin or end here" : value === "missing" ? "a day with no reading" : "a cleaner day";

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

export function AirMetrics({ analysis }) {
  return <dl className={styles.metrics}>
    <div><dt>Days at {analysis.settings.threshold} or more</dt><dd><strong>{number(analysis.thresholdDays)}</strong><span>days</span></dd><dd data-note><small>{analysis.reported ? `${number(analysis.thresholdPct, 1)}% of ${number(analysis.reported)} days with a reading` : "No readings in these dates"}</small></dd></div>
    <div><dt>Highest reading</dt><dd><strong>{number(analysis.peak?.aqi)}</strong></dd><dd data-note><small>{analysis.peak ? `${dateLabel(analysis.peak.date, true)} · ${pollutant(analysis.peak.parameter)}` : "No readings"}</small></dd></div>
    <div><dt>Middle reading</dt><dd><strong>{number(analysis.medianAqi, 1)}</strong></dd><dd data-note><small>Half the days were lower, half higher</small></dd></div>
    <div><dt>Days with a reading</dt><dd className={styles.supportValue}><strong>{number(analysis.reported)}<span> of {number(analysis.expected)}</span></strong></dd><dd data-note><small>{number(analysis.missing)} days have none</small></dd></div>
  </dl>;
}

export function airSeriesPath(days, x, y) {
  let drawing = false;
  return days.map((day, index) => {
    if (day.missing) { drawing = false; return ""; }
    const command = drawing ? "L" : "M";
    drawing = true;
    return `${command}${x(index).toFixed(2)},${y(day.aqi).toFixed(2)}`;
  }).join(" ");
}

export function AirTimeline({ analysis, selectedIndex }) {
  const { days } = analysis;
  const bottom = PLOT.height - PLOT.bottom;
  const topValue = Math.max(150, Math.ceil(Math.max(analysis.peak?.aqi ?? 0, analysis.settings.threshold) / 50) * 50);
  const x = (index) => PLOT.left + (days.length < 2 ? .5 : index / (days.length - 1)) * (PLOT.width - PLOT.left - PLOT.right);
  const y = (value) => bottom - value / topValue * (bottom - PLOT.top);
  const ticks = Array.from({ length: 6 }, (_, index) => topValue / 5 * index);
  const day = days[selectedIndex];
  const xTicks = days.reduce((found, item, index) => {
    if (analysis.settings.month ? [0, 7, 14, 21, days.length - 1].includes(index) : item.date.endsWith("-01") && ["01", "03", "05", "07", "09", "11"].includes(item.date.slice(5, 7))) found.push(index);
    return found;
  }, []);
  return <figure className={styles.timeline}>
    <figcaption><h3>Day by day</h3><p>The highest reading in the county each day. Lower is cleaner.</p></figcaption>
    <div className={styles.timelineCanvas}><svg viewBox={`0 0 ${PLOT.width} ${PLOT.height}`} preserveAspectRatio="none" role="img" aria-labelledby="air-timeline-title air-timeline-description">
      <title id="air-timeline-title">{`${analysis.county.name} daily AQI, ${analysis.period.from} through ${analysis.period.to}`}</title>
      <desc id="air-timeline-description">{analysis.reported} reported days and {analysis.missing} dates without a report. Missing dates break the line. The dashed reference marks the inclusive AQI threshold of {analysis.settings.threshold}. Use the date inspector or calendar buttons for exact daily source values.</desc>
      {ticks.map((tick) => <g key={tick}><line className={styles.gridLine} x1={PLOT.left} x2={PLOT.width - PLOT.right} y1={y(tick)} y2={y(tick)} /><text className={styles.axisText} x={PLOT.left - 10} y={y(tick) + 4} textAnchor="end">{number(tick)}</text></g>)}
      <text className={styles.axisText} x={PLOT.left} y={15}>AQI</text>
      {days.map((item, index) => item.missing ? <line key={item.date} className={styles.missingMark} x1={x(index)} x2={x(index)} y1={bottom + 7} y2={bottom + 13} /> : null)}
      <line className={styles.thresholdLine} x1={PLOT.left} x2={PLOT.width - PLOT.right} y1={y(analysis.settings.threshold)} y2={y(analysis.settings.threshold)} />
      <path className={styles.aqiLine} d={airSeriesPath(days, x, y)} />
      {days.map((item, index) => !item.missing && (index === 0 || days[index - 1].missing) && (index === days.length - 1 || days[index + 1].missing) ? <circle key={item.date} className={styles.isolatedPoint} cx={x(index)} cy={y(item.aqi)} r={2.5} /> : null)}
      {day && <line className={styles.inspectionLine} x1={x(selectedIndex)} x2={x(selectedIndex)} y1={PLOT.top} y2={bottom} />}
      {day && !day.missing && <circle className={styles.inspectedPoint} cx={x(selectedIndex)} cy={y(day.aqi)} r={5} style={{ fill: color(day.category) }} />}
      {xTicks.map((index) => <text key={index} className={styles.axisText} x={x(index)} y={bottom + 35} textAnchor={index === 0 ? "start" : index === days.length - 1 ? "end" : "middle"}>{dateLabel(days[index].date, true)}</text>)}
    </svg><div className={styles.mobileYAxis} aria-hidden="true"><span className={styles.mobileAxisUnit}>AQI</span>{ticks.map((tick) => <span key={tick} style={{ top: `${y(tick) / PLOT.height * 100}%`, left: `${PLOT.left / PLOT.width * 100}%` }}>{number(tick)}</span>)}</div><div className={styles.mobileXAxis} aria-hidden="true">{xTicks.map((index) => <span key={index} style={{ left: `${x(index) / PLOT.width * 100}%`, top: `${(bottom + 35) / PLOT.height * 100}%` }} data-align={index === 0 ? "start" : index === days.length - 1 ? "end" : "middle"}>{dateLabel(days[index].date, true)}</span>)}</div></div>
    <div className={styles.plotKey}><span><i className={styles.lineKey} />The day’s reading</span><span><i className={styles.thresholdKey} />{analysis.settings.threshold}, your level</span><span><i className={styles.gapKey} />A gap has no reading</span></div>
  </figure>;
}

export function AirDayInspector({ analysis, selectedIndex, onSelectDate }) {
  const { days } = analysis;
  const day = days[selectedIndex];
  if (!day) return null;
  function selectDate(event) {
    const date = event.currentTarget.value;
    if (calendarDate(date) && days.some((item) => item.date === date)) onSelectDate(date);
  }
  return <section className={styles.inspector} id="air-day" aria-labelledby="air-day-heading">
    <div className={styles.inspectorHeader}><div><span className={styles.eyebrow}>One day</span><h3 id="air-day-heading">{dateLabel(day.date)}</h3></div><div className={styles.dateControls}><button type="button" aria-label="Previous calendar day" disabled={selectedIndex === 0} onClick={() => onSelectDate(days[selectedIndex - 1].date)}>←</button><label>Choose a date<input type="date" value={day.date} min={days[0].date} max={days.at(-1).date} onInput={selectDate} onChange={selectDate} /></label><button type="button" aria-label="Next calendar day" disabled={selectedIndex === days.length - 1} onClick={() => onSelectDate(days[selectedIndex + 1].date)}>→</button></div></div>
    {day.missing ? <div className={styles.noReport} role="status"><strong>No reading for this county on this day.</strong><p>That is not a zero, and it does not mean the air was clean.</p></div> : <><div className={styles.reading}><div><strong>{number(day.aqi)}</strong><span>on a scale from 0 to 500</span></div><span className={styles.categoryLabel} style={{ "--aqi-color": color(day.category) }}><i />{day.category}</span><p>{day.meets ? `At or above your level of ${analysis.settings.threshold}.` : `Below your level of ${analysis.settings.threshold}.`}</p></div><dl className={styles.recordFacts}><div><dt>What set the reading</dt><dd>{pollutant(day.parameter)}</dd></div><div><dt>Monitors reporting</dt><dd>{number(day.sites)}</dd></div></dl></>}
  </section>;
}

/** Where one day's reading came from, word for word as the EPA's file gives it. */
export function AirRecordSource({ day }) {
  if (!day || day.missing) return null;
  return <dl className={styles.recordFacts} aria-label={`The file behind ${dateLabel(day.date)}`}><div><dt>Day</dt><dd>{dateLabel(day.date)}</dd></div><div><dt>Reading in the file</dt><dd><code>{day.rawAqi}</code></dd></div><div><dt>Monitor that set it</dt><dd><code>{day.site}</code></dd></div><div><dt>Line in the file</dt><dd>{number(day.sourceRow)} <small>the header is line 1</small></dd></div><div><dt>The file</dt><dd><a href={day.source.url} target="_blank" rel="noreferrer">{day.source.year} EPA county AQI ZIP ↗</a><small>Saved {captureLabel(day.source.capturedAt)}</small></dd></div></dl>;
}

export function AirCalendar({ analysis, selectedIndex, onSelectDate }) {
  const selected = analysis.days[selectedIndex];
  const months = analysis.months.map((month) => ({ ...month, days: analysis.days.filter((day) => Number(day.date.slice(5, 7)) === month.month) })).filter((month) => month.days.length);
  return <section className={styles.calendarSection} aria-labelledby="air-calendar-heading"><div className={styles.sectionHeader}><div><h3 id="air-calendar-heading">Every date</h3><p>Choose a date to see it up close.</p></div><a href="#air-day">See the chosen day ↑</a></div>
    <ul className={styles.categoryLegend} aria-label="What the colors mean">{CATEGORIES.map((category, index) => <li key={category}><i style={{ background: color(category) }} /><span>{category}<small>{CATEGORY_RANGES[index]}</small></span></li>)}<li><i className={styles.missingSwatch} /><span>No reading</span></li></ul>
    <p className={styles.calendarNote}>A dark corner marks {analysis.settings.threshold} or more. The outlined date is the one you chose. A dash means no reading.</p>
    <div className={styles.calendars}>{months.map((month) => <section className={styles.month} key={month.month} aria-labelledby={`air-month-${month.month}`}><div className={styles.monthHeading}><h4 id={`air-month-${month.month}`}>{MONTHS[month.month - 1]}</h4><span>{month.reported} of {month.expected} days</span></div><div className={styles.weekdays} aria-hidden="true">{WEEKDAYS.map((weekday) => <abbr key={weekday} title={weekday}>{weekday.slice(0, 1)}</abbr>)}</div><div className={`kfm-own ${styles.monthDays}`}>{Array.from({ length: new Date(`${month.days[0].date}T12:00:00Z`).getUTCDay() }, (_, index) => <span className={styles.blankDay} key={`blank-${index}`} />)}{month.days.map((day) => <button key={day.date} type="button" className={`${styles.calendarDay}${day.missing ? ` ${styles.missingDay}` : ""}${day.meets ? ` ${styles.meets}` : ""}${["Very Unhealthy", "Hazardous"].includes(day.category) ? ` ${styles.lightText}` : ""}`} style={{ "--aqi-color": color(day.category) }} aria-label={`${dateLabel(day.date)}: ${day.missing ? "no report" : `AQI ${day.aqi}, ${day.category}, ${day.parameter}${day.meets ? `, at or above threshold ${analysis.settings.threshold}` : ""}`}`} aria-pressed={day.date === selected?.date} onClick={() => onSelectDate(day.date)}><span>{Number(day.date.slice(8, 10))}</span>{day.missing && <small>—</small>}</button>)}</div></section>)}</div>
    <p className={styles.selectedCalendarDate} role="status">Selected: {selected ? `${dateLabel(selected.date)} · ${selected.missing ? "no report" : `AQI ${selected.aqi} · ${selected.category}`}` : "No date"}. <a href="#air-day">See that day ↑</a></p>
  </section>;
}

export function AirSummaries({ analysis }) {
  const run = analysis.longestRun;
  return <section className={styles.summaries} aria-labelledby="air-summaries-heading"><div className={styles.sectionHeader}><div><h3 id="air-summaries-heading">How many days?</h3></div></div><div className={styles.summaryColumns}><div><div className={styles.runSummary}><span>Longest run at {analysis.settings.threshold} or more</span><strong>{number(run.count)} <small>days in a row</small></strong><p>{run.count ? `${dateLabel(run.from, true)} – ${dateLabel(run.to, true)}. ` : "No day reached this level. "}A day with no reading ends a run, so the real one may be longer.</p>{run.count > 0 && <small>Before it: {boundaryLabel(run.leftBoundary)}. After it: {boundaryLabel(run.rightBoundary)}.</small>}</div><div className={styles.tableScroll} role="region" aria-label="Month by month; scroll sideways to see all" tabIndex={0}><table><caption>Month by month, {analysis.settings.year}</caption><thead><tr><th scope="col">Month</th><th scope="col">Days with a reading</th><th scope="col">At {analysis.settings.threshold} or more</th><th scope="col">Middle</th><th scope="col">Highest</th></tr></thead><tbody>{analysis.months.map((month) => <tr key={month.month}><th scope="row">{month.label}</th><td>{month.reported} of {month.expected}</td><td>{month.thresholdDays}<small>{month.reported ? `${number(month.thresholdPct, 1)}% of them` : "No readings"}</small></td><td>{number(month.medianAqi, 1)}</td><td>{number(month.maxAqi)}</td></tr>)}</tbody></table></div></div><div className={styles.pollutants}><h4>What set the reading?</h4><p>The number of days each kind of pollution was the worst one. It does not say where it came from.</p><dl>{analysis.pollutantCounts.map((item) => <div key={item.parameter}><dt>{pollutant(item.parameter)}</dt><dd><strong>{number(item.count)}</strong><span>days</span><i style={{ width: `${analysis.reported ? item.count / analysis.reported * 100 : 0}%` }} /></dd></div>)}</dl>{!analysis.reported && <p>No readings in these dates.</p>}<p className={styles.siteNote}>Monitors reporting: {analysis.siteCountRange.min === null ? "none" : `${number(analysis.siteCountRange.min)}–${number(analysis.siteCountRange.max)}`}. This changes from place to place and day to day.</p></div></div></section>;
}

export default function DailyAirQuality({ manifest }) {
  const search = useSyncExternalStore(subscribeLocation, locationSearch, serverSearch);
  const asked = useMemo(() => airSelection(manifest, search), [manifest, search]);
  const descriptor = manifest.snapshot;
  const county = manifest.counties.find((item) => item.id === asked.county);
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const requestId = useRef(0);
  const shareId = useRef(0);
  const [share, setShare] = useState(null);
  const [exportError, setExportError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const id = ++requestId.current;
    loadAirSnapshot(manifest, { signal: controller.signal }).then((snapshot) => {
      if (!controller.signal.aborted && requestId.current === id) setResult({ identity: descriptor.sha256, snapshot, error: "" });
    }).catch((error) => {
      if (!controller.signal.aborted && requestId.current === id) setResult({ identity: descriptor.sha256, snapshot: null, error: error instanceof Error ? error.message : "The air quality records could not be read." });
    });
    return () => controller.abort();
  }, [manifest, descriptor.sha256, retry]);

  const currentResult = result?.identity === descriptor.sha256 ? result : null;
  const snapshot = currentResult?.snapshot ?? null;
  const analysis = useMemo(() => snapshot ? analyseAir(snapshot, { countyId: asked.county, year: asked.year, month: asked.month, threshold: asked.threshold }) : null, [snapshot, asked.county, asked.year, asked.month, asked.threshold]);
  // An address without a day starts on the highest one, in the picture, the detail, the links and the reports alike.
  const peakDate = /[?&]date=/.test(search) ? undefined : analysis?.peak?.date;
  const selection = useMemo(() => peakDate ? { ...asked, date: peakDate } : asked, [asked, peakDate]);
  const selectionKey = `${selection.county}:${selection.year}:${selection.month}:${selection.threshold}:${selection.date}`;
  const days = useMemo(() => analysis?.days ?? [], [analysis]);
  const selectedIndex = Math.max(0, days.findIndex((day) => day.date === selection.date));
  const loading = !currentResult;
  const periodLabel = `${selection.month ? `${MONTHS[selection.month - 1]} ` : ""}${selection.year}`;

  function updateSelection(patch) {
    const next = airSelection(manifest, new URL(airLink(window.location.href, { ...selection, ...patch })).search);
    const href = airLink(window.location.href, next);
    if (href === window.location.href) return;
    shareId.current += 1;
    setShare(null);
    setExportError("");
    window.history.pushState(window.history.state, "", href);
    window.dispatchEvent(new Event(LOCATION_EVENT));
  }

  async function copyLink() {
    const link = airLink(window.location.href, selection);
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
    if (!analysis || !snapshot || !days.length) return;
    try {
      const filename = `kfm-air-${selection.county}-${selection.year}${selection.month ? `-${String(selection.month).padStart(2, "0")}` : ""}-aqi-${selection.threshold}`;
      if (kind === "csv") downloadText(airCsv(analysis), "text/csv;charset=utf-8", `${filename}.csv`);
      else downloadText(`${JSON.stringify(airReceipt(analysis, descriptor, { inspectedDate: days[selectedIndex]?.date ?? null }), null, 2)}\n`, "application/json", `${filename}-receipt.json`);
      setExportError("");
    } catch {
      setExportError("This browser could not create the download. Try again or open the original EPA files below.");
    }
  }

  const yearDays = useMemo(() => !snapshot ? null : selection.month ? analyseAir(snapshot, { countyId: selection.county, year: selection.year, month: 0, threshold: selection.threshold }).days : days, [snapshot, days, selection.county, selection.year, selection.month, selection.threshold]);
  const marked = days[selectedIndex]?.date;
  // A new county, year or month starts on its highest day.
  function choose(patch) {
    if (!snapshot) { updateSelection(patch); return; }
    const next = { ...selection, ...patch }, peak = analyseAir(snapshot, { countyId: next.county, year: next.year, month: next.month, threshold: next.threshold }).peak;
    updateSelection(peak ? { ...patch, date: peak.date } : patch);
  }
  const level = selection.threshold === 101 ? ", the level that is unhealthy for some people" : selection.threshold === 151 ? ", the level that is unhealthy for everyone" : "";
  const pick = (date) => updateSelection({ date });

  return <main className={styles.page}><div className={styles.frame}>
    <LabOpening question="How clean is the air?" busy={loading}>
      <LabPicture note={analysis && <span className={styles.key}>{CATEGORIES.map((category, index) => analysis.categoryCounts[index].count > 0 && <span key={category}><i style={{ background: color(category) }} />{category === "Unhealthy for Sensitive Groups" ? "Unhealthy for some" : category} <small>{CATEGORY_RANGES[index]}</small></span>)}{analysis.missing > 0 && <span><i data-none="" />No reading</span>}</span>}>
        {loading && <div className={styles.loadState} role="status"><p>Getting the air readings…</p></div>}
        {currentResult?.error && <div className={styles.loadState} role="alert"><div><h2>The air readings did not load.</h2><p>{currentResult.error}</p><button type="button" onClick={() => { setResult(null); setRetry((value) => value + 1); }}>Try again</button></div></div>}
        {yearDays && <AirYear key={`${selection.county}-${selection.year}-${selection.month}`} days={yearDays} month={selection.month} marked={marked} onPick={(date) => updateSelection(selection.month && Number(date.slice(5, 7)) !== selection.month ? { month: 0, date } : { date })} name={`${county.name}, each day of ${selection.year}`} />}
      </LabPicture>
      <LabSay>{!analysis ? `${county.name}, ${periodLabel}.` : !analysis.reported ? `${county.name} has no readings for ${periodLabel}. That does not mean the air was clean.` : <>In {county.name}, <strong>{number(analysis.thresholdDays)} {analysis.thresholdDays === 1 ? "day" : "days"}</strong> in {periodLabel} reached {selection.threshold}{level}. The highest was <strong>{number(analysis.peak.aqi)}</strong> on {MONTHS[Number(analysis.peak.date.slice(5, 7)) - 1]} {Number(analysis.peak.date.slice(8))}.{analysis.missing > 0 && ` ${number(analysis.missing)} ${analysis.missing === 1 ? "day has" : "days have"} no reading.`}</>}</LabSay>
      <LabControls>
        <label>County<select value={selection.county} onChange={(event) => choose({ county: event.target.value })}>{manifest.counties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Year<select value={selection.year} onChange={(event) => choose({ year: Number(event.target.value) })}>{[...YEARS].reverse().map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
      </LabControls>
      <LabMore>
        <label>Months<select value={selection.month} onChange={(event) => choose({ month: Number(event.target.value) })}><option value={0}>Full year</option>{MONTHS.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label>
        <label>Count days at or above<input type="number" min={0} max={500} step={1} value={selection.threshold} onChange={(event) => { const raw = event.target.value; if (/^\d+$/.test(raw) && Number(raw) <= 500) updateSelection({ threshold: Number(raw) }); }} /></label>
        <div className={styles.thresholdPresets}>{[[51, "51 · Moderate or higher"], [101, "101 · Unhealthy for some, or higher"], [151, "151 · Unhealthy or higher"]].map(([threshold, label]) => <button key={threshold} type="button" aria-pressed={selection.threshold === threshold} onClick={() => updateSelection({ threshold })}>{label}</button>)}</div>
      </LabMore>
    </LabOpening>

    <LabPart title="One day up close" hint="Its reading, and the days around it">{analysis && <><AirDayInspector analysis={analysis} selectedIndex={selectedIndex} onSelectDate={pick} /><AirTimeline analysis={analysis} selectedIndex={selectedIndex} /></>}</LabPart>
    <LabPart title="The year as a calendar" hint="Every date, by the week">{analysis && <AirCalendar analysis={analysis} selectedIndex={selectedIndex} onSelectDate={pick} />}</LabPart>
    <LabPart title="How many days" hint="By month, and by kind of pollution">{analysis && <><AirMetrics analysis={analysis} /><AirSummaries analysis={analysis} /></>}</LabPart>
    <LabPart title="Sources and method"><section className={styles.evidence} id="air-evidence" aria-label="Sources and method">
      <p className={styles.scopeNote}>The highest reading in the county each day. Air can differ from place to place. <a href="https://www.airnow.gov/" target="_blank" rel="noreferrer">Current air quality: AirNow ↗</a></p>
      <div className={styles.evidenceGrid}><div><h3>Where it comes from</h3><dl className={styles.sourceFacts}><div><dt>Provider</dt><dd>{manifest.provider}</dd></div><div><dt>Years covered</dt><dd>{manifest.period.from} through {manifest.period.to}</dd></div><div><dt>Who reports</dt><dd>{manifest.counties.length} of 105 Kansas counties · {number(descriptor.records)} daily readings</dd></div><div><dt>What a reading is</dt><dd>The highest reading from any monitor in the county that day, on the EPA’s Air Quality Index</dd></div><div><dt>Changes made</dt><dd>None. The numbers and the names of the levels are the EPA’s</dd></div></dl></div><div className={styles.limitations}><h3>What these figures can say</h3><p>A monitor measures the air where it stands, not everywhere in the county. This is not a forecast or a health finding. No reading does not mean clean air.</p><p>The kind of pollution that set a reading does not say where it came from, or whether it was smoke. More or fewer monitors can change the numbers.</p><p>Six years are too few to show a trend. The EPA may revise its files later.</p></div></div>
      <h3>The file behind the chosen day</h3><AirRecordSource day={days[selectedIndex]} />
      <h3>How the figures are made</h3><div className={styles.methodsBody}><p>These are EPA’s own daily numbers for each county, unchanged. A reported zero is a real zero.</p><p>A day counts when its reading is at or above the level you chose. Percentages and the middle reading leave out days with no reading. Those days stay empty on the calendar and in the download.</p><p>The counts are of days, not of how much pollution there was.</p><div className={styles.documentationLinks}><a href={manifest.documentation} target="_blank" rel="noreferrer">EPA daily AQI fields ↗</a><a href={manifest.fileIndexSource.url} target="_blank" rel="noreferrer">EPA file index ↗</a><a href={manifest.rights} target="_blank" rel="noreferrer">EPA data license ↗</a><a href="https://www.airnow.gov/aqi/aqi-basics/" target="_blank" rel="noreferrer">About EPA AQI categories ↗</a></div><h4>Days with a reading, over the six years</h4><ul className={styles.countyCoverage}>{manifest.counties.map((item) => <li key={item.id}><span>{item.name}</span><strong>{number(item.reportedDays)} / {number(descriptor.calendarDates)} dates</strong></li>)}</ul><dl className={styles.hashes}><div><dt>The file used here · {number(descriptor.bytes)} bytes · SHA-256</dt><dd><a href={descriptor.url}>Open the file used here</a><code>{descriptor.sha256}</code></dd></div><div><dt>File made</dt><dd><time dateTime={manifest.generatedAt}>{captureLabel(manifest.generatedAt)}</time></dd></div></dl><div className={styles.tableScroll} role="region" aria-label="Six yearly EPA files; scroll sideways to see all" tabIndex={0}><table className={styles.sourceTable}><caption>The six yearly files. The EPA may have changed them since.</caption><thead><tr><th scope="col">Year / original</th><th scope="col">Saved / made by EPA</th><th scope="col">ZIP bytes / SHA-256</th></tr></thead><tbody>{manifest.sources.map((source) => <tr key={source.year}><th scope="row"><a href={source.url} target="_blank" rel="noreferrer">{source.year} EPA county AQI ZIP ↗</a></th><td><time dateTime={source.capturedAt}>{captureLabel(source.capturedAt)}</time><small>Made by the EPA: {source.providerCreated}</small>{source.lastModified && <small>Last-Modified: {source.lastModified}</small>}</td><td>{number(source.bytes)} bytes<code>{source.sha256}</code></td></tr>)}</tbody></table></div><p className={styles.integrityNote}>We work out these file checks ourselves; they are not a signature from the EPA. The file is checked before it is shown.</p></div>
    </section></LabPart>
    <LabEnd>
      <GuidedReportActions small ready={Boolean(analysis&&days.length)} capture={()=>airGuideReport(analysis,descriptor,days[selectedIndex]?.date??null)}/>
      <button type="button" disabled={!analysis || !days.length} onClick={() => exportAnalysis("csv")}>Download daily CSV ↓</button>
      <button type="button" disabled={!analysis || !days.length} onClick={() => exportAnalysis("receipt")}>Download the details (JSON)</button>
      <button type="button" onClick={copyLink}>Copy analysis link ↗</button>
      <LabEndMore title="Save or reopen"><NativeScienceNotebook workspace="air" selection={selection} ready={Boolean(snapshot)} verifiedBindings={{"daily-air-quality":currentResult?.identity}} title={`${analysis?.county?.name || "Daily air quality"} · ${selection.year}`} /></LabEndMore>
      <LabEndMore title="Related labs"><nav className={styles.related} aria-label="Related labs"><Link href="/science?show=charts&story=air-and-health">Air quality by year, 2000–2025</Link><Link href="/compare?what=places">Compare two places</Link><Link href="/labs/heat-and-rain">Heat and rain</Link><Link href="/labs/county-drought">County drought</Link><Link href="/labs/soil-profile">Soil profile</Link><Link href="/science">All labs</Link></nav></LabEndMore>
      <ScienceNav active="air" selection={selection} sourceHref="#air-evidence" sourceLabel="Sources and method" />
      {exportError && <p role="alert" className={styles.errorText}>{exportError}</p>}
      {share?.key === selectionKey && <div><p className={styles.shareStatus} role="status">{share.status}</p>{share.fallback && <label className={styles.shareFallback}>Analysis link<input type="text" readOnly value={share.fallback} onFocus={(event) => event.target.select()} /></label>}</div>}
    </LabEnd>
  </div></main>;
}
