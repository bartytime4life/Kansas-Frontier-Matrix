"use client";

import { THING } from '../../chart-colors.mjs';
import GuidedReportActions from '../guided-report-actions.jsx';
import { climateGuideReport, climateEventGuideReport, cornHeatGuideReport } from '../guided-report-model.mjs';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import ScienceNav from "../../science/science-nav";
import NativeScienceNotebook from "../NativeScienceNotebook.jsx";
import { loadClimateSnapshot } from "./snapshot-loader.mjs";
import { analyseClimate, analyseCornHeat, climateCsv, climateReceipt, cornHeatCsv, cornHeatReceipt, CORN_HEAT_METHOD, readingLabel, validClimateDate, validCornWindow } from "./climate-model.mjs";
import { analyseClimateEvents, climateEventCsv, climateEventReceipt } from "./climate-events.mjs";
import { LabControls, LabEnd, LabEndMore, LabMore, LabOpening, LabPart, LabPicture, LabSay } from '../lab-frame.jsx';
import RowsOverTime from '../rows-over-time.jsx';
import styles from "./heat-and-rain.module.css";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const LOCATION_EVENT = "kfm-climate-selection";
const HOT = THING.heat, COLD = THING.cold, RAIN = THING.water, PLAIN = "#5d7187";
const plainName = (name) => name.toLowerCase().replace(/(^|\s)\w/g, (letter) => letter.toUpperCase());
const shortDay = (date) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8))}`;
/** Something inside a closed part has to be opened before it can be shown. */
const openAround = (node) => { for (let part = node?.closest?.("details"); part; part = part.parentElement?.closest("details")) part.open = true; };
const PAGE_SIZE = 14;
const EVENT_PAGE_SIZE = 6;
const EVENT_KINDS = ["heat", "frost", "wet"];
const validEventKind = (value) => EVENT_KINDS.includes(value);
const validEventDays = (value) => Number.isInteger(value) && value >= 1 && value <= 366;
const PLOT = { width: 900, height: 330, left: 58, right: 20, top: 22, bottom: 62 };
const number = (value, digits = 0) => Number.isFinite(value) ? value.toLocaleString("en-US", { maximumFractionDigits: digits }) : "—";
const temperature = (value, units) => units === "imperial" ? value * 9 / 5 + 32 : value;
const rain = (value, units) => units === "imperial" ? value / 25.4 : value;
const tempUnit = (units) => units === "imperial" ? "°F" : "°C";
const rainUnit = (units) => units === "imperial" ? "in" : "mm";
const validNumber = (raw, minimum, maximum, fallback, integer = false) => {
  if (raw === null || !/^-?\d+(?:\.\d+)?$/.test(raw)) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= minimum && value <= maximum && (!integer || Number.isInteger(value)) ? value : fallback;
};

export function climateSelection(manifest, search = "") {
  const query = new URLSearchParams(search);
  const defaultStation = manifest.stations.find((station) => /WICHITA/i.test(station.name)) ?? manifest.stations[0];
  const year = validNumber(query.get("year"), 2020, 2025, 2025, true);
  const month = validNumber(query.get("month"), 0, 12, 0, true);
  const cornFrom = query.get("cornFrom"), cornTo = query.get("cornTo");
  const event = query.get("event");
  const eventDays = validNumber(query.get("eventDays"), 1, 366, null, true);
  const reportStudy = query.getAll("reportStudy");
  return {
    station: manifest.stations.some((station) => station.id === query.get("station")) ? query.get("station") : defaultStation.id,
    year,
    month,
    units: query.get("units") === "metric" ? "metric" : "imperial",
    heat: validNumber(query.get("heat"), -60, 60, 32.2),
    wet: validNumber(query.get("wet"), 0.1, 500, 1),
    date: validClimateDate(year, month, query.get("date")) ? query.get("date") : `${year}-${String(month || 1).padStart(2, "0")}-01`,
    view: ["heat", "frost", "rain"].includes(query.get("view")) ? query.get("view") : "heat",
    ...(validCornWindow(year, cornFrom, cornTo) ? { cornFrom, cornTo } : {}),
    ...(validEventKind(event) ? { event } : {}),
    ...(validEventDays(eventDays) ? { eventDays } : {}),
    ...(reportStudy.length === 1 && ["events", "corn"].includes(reportStudy[0]) ? { reportStudy: reportStudy[0] } : {}),
  };
}

export function climateLink(href, selection) {
  const url = new URL(href);
  url.search = "";
  url.hash = "";
  for (const key of ["station", "year", "month", "units", "heat", "wet"]) url.searchParams.set(key, String(selection[key]));
  url.searchParams.set("date", validClimateDate(selection.year, selection.month, selection.date) ? selection.date : `${selection.year}-${String(selection.month || 1).padStart(2, "0")}-01`);
  url.searchParams.set("view", ["heat", "frost", "rain"].includes(selection.view) ? selection.view : "heat");
  if (validCornWindow(selection.year, selection.cornFrom, selection.cornTo)) {
    url.searchParams.set("cornFrom", selection.cornFrom);
    url.searchParams.set("cornTo", selection.cornTo);
  }
  if (validEventKind(selection.event)) url.searchParams.set("event", selection.event);
  if (validEventDays(selection.eventDays)) url.searchParams.set("eventDays", String(selection.eventDays));
  if (["events", "corn"].includes(selection.reportStudy)) url.searchParams.set("reportStudy", selection.reportStudy);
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
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: short ? "short" : "long", day: "numeric", ...(short ? {} : { year: "numeric" }) }).format(new Date(`${date}T12:00:00Z`));
}

function captureLabel(date) {
  const parsed = new Date(date);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC") : "Not supplied";
}

function downloadText(text, type, filename) {
  const objectUrl = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

function plotDomain(values, minimumSpan = 10) {
  const finite = values.filter(Number.isFinite);
  const low = finite.length ? Math.min(...finite) : 0;
  const high = finite.length ? Math.max(...finite) : minimumSpan;
  const span = Math.max(high - low, minimumSpan);
  const magnitude = 10 ** Math.floor(Math.log10(span / 4));
  const step = [1, 2, 5, 10].map((factor) => factor * magnitude).find((value) => span / value <= 5) ?? magnitude * 10;
  const min = Math.floor(low / step) * step;
  const max = Math.max(min + step, Math.ceil(high / step) * step);
  const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, index) => min + index * step);
  return { min, max, ticks };
}

export function temperaturePath(days, element, units, x, y) {
  let drawing = false;
  return days.map((day, index) => {
    const value = day[element]?.value;
    if (!Number.isFinite(value)) { drawing = false; return ""; }
    const command = drawing ? "L" : "M";
    drawing = true;
    return `${command}${x(index).toFixed(2)},${y(temperature(value, units)).toFixed(2)}`;
  }).join(" ");
}

export function ClimatePlot({ analysis, units, view, selectedIndex }) {
  const rainy = view === "rain";
  const days = analysis.days;
  const innerWidth = PLOT.width - PLOT.left - PLOT.right;
  const innerHeight = PLOT.height - PLOT.top - PLOT.bottom;
  const bottom = PLOT.height - PLOT.bottom;
  const x = (index) => PLOT.left + (days.length < 2 ? innerWidth / 2 : index / (days.length - 1) * innerWidth);
  const threshold = rainy ? rain(analysis.wetMm, units) : temperature(view === "frost" ? 0 : analysis.heatC, units);
  const observedValues = rainy
    ? days.map((day) => day.prcp.value).filter(Number.isFinite).map((value) => rain(value, units))
    : days.flatMap((day) => [day.tmax.value, day.tmin.value]).filter(Number.isFinite).map((value) => temperature(value, units));
  const domain = plotDomain(rainy ? [0, ...observedValues] : [...observedValues, threshold], rainy ? (units === "imperial" ? 0.5 : 10) : 10);
  const y = (value) => bottom - (value - domain.min) / (domain.max - domain.min) * innerHeight;
  const xTicks = days.reduce((ticks, day, index) => {
    if (analysis.month ? [0, 7, 14, 21, days.length - 1].includes(index) : day.date.endsWith("-01") && ["01", "03", "05", "07", "09", "11"].includes(day.date.slice(5, 7))) ticks.push(index);
    return ticks;
  }, []);
  const current = days[selectedIndex];
  const thresholdVisible = threshold >= domain.min && threshold <= domain.max;
  const unit = rainy ? rainUnit(units) : tempUnit(units);
  const barWidth = Math.max(1.4, Math.min(18, innerWidth / Math.max(days.length, 1) * 0.72));

  return <figure className={styles.plot}>
    <div className={styles.plotHeader}>
      <ul className={styles.legend} aria-label="Chart legend">
        {rainy ? <>
          <li><i className={styles.rainKey} />Rain or melted snow</li>
          <li><i className={styles.zeroKey} />Dry day</li>
          <li><span className={styles.traceKey}>○</span>Too little to measure</li>
          <li><span className={styles.gapKey}>×</span>No reading</li>
        </> : <>
          <li><i className={styles.heatKey} />High</li>
          <li><i className={styles.frostKey} />Low</li>
          <li>Missing readings leave line gaps</li>
        </>}
      </ul>
      <span className={styles.axisUnit}>{rainy ? "Daily precipitation" : "Daily temperature"} · {unit}</span>
    </div>
    <div className={styles.plotScroll} role="region" aria-label="Daily observation chart, scroll horizontally on small screens" tabIndex={0}>
      <svg className={styles.chart} viewBox={`0 0 ${PLOT.width} ${PLOT.height}`} role="img" aria-labelledby="climate-chart-title climate-chart-description">
        <title id="climate-chart-title">{`${rainy ? "Daily precipitation" : "Daily maximum and minimum temperature"} · ${analysis.station.name} · ${analysis.year}`}</title>
        <desc id="climate-chart-description">{days.length} observation dates. {rainy ? "Bars show quantified liquid-equivalent precipitation. Short marks show recorded zero; circles show trace; crosses below the axis show missing or withheld readings." : "Amber shows maximum temperature; blue dashes show minimum temperature. Lines break at missing or withheld observations."} Use the date inspector below for exact readings and flags.</desc>
        {domain.ticks.map((tick) => <g key={tick}>
          <line x1={PLOT.left} x2={PLOT.width - PLOT.right} y1={y(tick)} y2={y(tick)} className={styles.gridLine} />
          <text x={PLOT.left - 12} y={y(tick) + 5} textAnchor="end" className={styles.axisText}>{number(tick, rainy && units === "imperial" ? 2 : 1)}</text>
        </g>)}
        {thresholdVisible && <g>
          <line x1={PLOT.left} x2={PLOT.width - PLOT.right} y1={y(threshold)} y2={y(threshold)} className={styles.thresholdLine} />
          <text x={PLOT.width - PLOT.right - 4} y={y(threshold) - 7} textAnchor="end" className={styles.thresholdLabel}>{view === "frost" ? "Freezing ≤ " : rainy ? "Wet day ≥ " : "Heat ≥ "}{number(threshold, 6)} {unit}</text>
        </g>}
        {!rainy && <>
          <path d={temperaturePath(days, "tmax", units, x, y)} className={styles.maximumLine} />
          <path d={temperaturePath(days, "tmin", units, x, y)} className={styles.minimumLine} />
          {days.length <= 31 && days.flatMap((day, index) => ["tmax", "tmin"].filter((element) => Number.isFinite(day[element].value)).map((element) => <circle key={`${day.date}-${element}`} cx={x(index)} cy={y(temperature(day[element].value, units))} r={2.3} className={element === "tmax" ? styles.maximumPoint : styles.minimumPoint} />))}
        </>}
        {rainy && days.map((day, index) => {
          const reading = day.prcp;
          if (Number.isFinite(reading.value)) return reading.value === 0
            ? <line key={day.date} x1={x(index) - barWidth / 2} x2={x(index) + barWidth / 2} y1={bottom} y2={bottom} className={styles.zeroMark} />
            : <rect key={day.date} x={x(index) - barWidth / 2} y={y(rain(reading.value, units))} width={barWidth} height={Math.max(1, bottom - y(rain(reading.value, units)))} className={styles.rainBar} />;
          if (reading.state === "trace") return <circle key={day.date} cx={x(index)} cy={bottom + 12} r={2.5} className={styles.traceMark} />;
          return <path key={day.date} d={`M${x(index) - 2},${bottom + 10}l4,4m-4,0l4,-4`} className={styles.gapMark} />;
        })}
        {xTicks.map((index) => <text key={index} x={x(index)} y={PLOT.height - 24} textAnchor="middle" className={styles.axisText}>{analysis.month ? Number(days[index].date.slice(8, 10)) : MONTHS[Number(days[index].date.slice(5, 7)) - 1].slice(0, 3)}</text>)}
        {current && <g>
          <line x1={x(selectedIndex)} x2={x(selectedIndex)} y1={PLOT.top} y2={bottom + 16} className={styles.selectedLine} />
          {!rainy && ["tmax", "tmin"].filter((element) => Number.isFinite(current[element].value)).map((element) => <circle key={element} cx={x(selectedIndex)} cy={y(temperature(current[element].value, units))} r={4.5} className={styles.selectedPoint} />)}
        </g>}
        {!observedValues.length && <text x={PLOT.left + innerWidth / 2} y={PLOT.top + innerHeight / 2} textAnchor="middle" className={styles.emptyPlot}>No quantified {rainy ? "precipitation" : "temperature"} readings in this selection</text>}
      </svg>
    </div>
    <figcaption className={styles.plotCaption}>
      <span>{days.length ? `${dateLabel(days[0].date, true)} – ${dateLabel(days.at(-1).date, true)}, ${analysis.year}` : analysis.year} · NOAA observation dates</span>
      <span>{rainy ? "A circle marks rain too light to measure." : "These are one high and one low a day, not a continuous record."}</span>
    </figcaption>
  </figure>;
}

export function ClimateMetrics({ analysis, units }) {
  const metrics = [
    { label: "Hot days", value: analysis.valid.tmax ? number(analysis.hotDays) : "—", rule: `High of ${number(temperature(analysis.heatC, units), 6)} ${tempUnit(units)} or more`, support: `${analysis.valid.tmax}/${analysis.expected} days with a high`, tone: "heat" },
    { label: "Freezing days", value: analysis.valid.tmin ? number(analysis.frostDays) : "—", rule: `Low of ${number(temperature(0, units))} ${tempUnit(units)} or less`, support: `${analysis.valid.tmin}/${analysis.expected} days with a low`, tone: "frost" },
    { label: "Wet days", value: analysis.valid.prcp ? number(analysis.wetDays) : "—", rule: `Rain of ${number(rain(analysis.wetMm, units), 6)} ${rainUnit(units)} or more`, support: `${analysis.valid.prcp}/${analysis.expected} days with a measured amount`, tone: "rain" },
    { label: "Rain and melted snow", value: analysis.rainMm === null ? "—" : number(rain(analysis.rainMm, units), units === "imperial" ? 2 : 1), unit: rainUnit(units), rule: `${number(analysis.traceDays)} ${analysis.traceDays === 1 ? "day" : "days"} with too little to measure`, support: `${analysis.valid.prcp}/${analysis.expected} days with a measured amount`, tone: "rain" },
  ];
  return <dl className={styles.metrics}>
    {metrics.map((metric) => <div key={metric.label} data-tone={metric.tone}>
      <dt>{metric.label}</dt>
      <dd><strong>{metric.value}</strong>{metric.unit && <span className={styles.metricUnit}>{metric.unit}</span>}</dd>
      <dd data-note><span className={styles.metricRule}>{metric.rule}</span></dd>
      <dd data-note><small>{metric.support}</small></dd>
    </div>)}
  </dl>;
}

function ThresholdForm({ selection, onApply }) {
  const initialHeat = String(Number(temperature(selection.heat, selection.units).toFixed(6)));
  const initialWet = String(Number(rain(selection.wet, selection.units).toFixed(6)));
  const [heatInput, setHeatInput] = useState(initialHeat);
  const [wetInput, setWetInput] = useState(initialWet);
  const [error, setError] = useState("");
  const imperial = selection.units === "imperial";
  function apply(event) {
    event.preventDefault();
    const heatValue = Number(heatInput);
    const wetValue = Number(wetInput);
    const heat = heatInput === initialHeat ? selection.heat : imperial ? (heatValue - 32) * 5 / 9 : heatValue;
    const wet = wetInput === initialWet ? selection.wet : imperial ? wetValue * 25.4 : wetValue;
    if (heatInput.trim() === "" || wetInput.trim() === "" || !Number.isFinite(heat) || !Number.isFinite(wet) || heat < -60 || heat > 60 || wet < 0.1 || wet > 500) {
      setError(`Use a heat threshold from ${number(temperature(-60, selection.units), 1)} to ${number(temperature(60, selection.units), 1)} ${tempUnit(selection.units)} and a wet-day threshold from ${number(rain(0.1, selection.units), imperial ? 4 : 1)} to ${number(rain(500, selection.units), imperial ? 4 : 1)} ${rainUnit(selection.units)}.`);
      return;
    }
    setError("");
    onApply({ heat: Number(heat.toFixed(6)), wet: Number(wet.toFixed(6)) });
  }
  return <details className={styles.thresholdDetails}>
    <summary>Hot and wet limits</summary>
    <form onSubmit={apply} className={styles.thresholdForm}>
      <label>A hot day reaches ({tempUnit(selection.units)})<input name="heat" type="number" inputMode="decimal" step="any" required value={heatInput} onChange={(event) => setHeatInput(event.target.value)} /></label>
      <label>A wet day has at least ({rainUnit(selection.units)})<input name="wet" type="number" inputMode="decimal" step="any" required value={wetInput} onChange={(event) => setWetInput(event.target.value)} /></label>
      <button type="submit">Use these limits</button>
      <p>A day exactly at the limit counts. Freezing is always {number(temperature(0, selection.units))} {tempUnit(selection.units)} or colder.</p>
      {error && <p className={styles.errorText} role="alert">{error}</p>}
    </form>
  </details>;
}

function ReadingFlags({ reading }) {
  const flag = (value) => typeof value === "string" && value.trim() ? value.trim() : "—";
  return <small className={styles.flags}>Raw {reading.raw ?? "—"} · M {flag(reading.measurementFlag)} · Q {flag(reading.qualityFlag)} · S {flag(reading.sourceFlag)}</small>;
}

export function ClimateDayInspector({ days, selectedIndex, units, onSelectDate }) {
  const selectedDay = days[selectedIndex];
  if (!selectedDay) return null;
  function selectDate(event) {
    const date = event.currentTarget.value;
    if (days.some((day) => day.date === date)) onSelectDate(date);
  }
  return <div className={styles.inspector}>
    <div className={styles.dateControls}><label htmlFor="climate-day">Choose a day<input id="climate-day" type="date" min={days[0].date} max={days.at(-1).date} value={selectedDay.date} onInput={selectDate} onChange={selectDate} /></label><div className={styles.dayArrows}><button type="button" aria-label="Previous observation day" disabled={selectedIndex === 0} onClick={() => onSelectDate(days[selectedIndex - 1].date)}>←</button><button type="button" aria-label="Next observation day" disabled={selectedIndex === days.length - 1} onClick={() => onSelectDate(days[selectedIndex + 1].date)}>→</button></div></div>
    <div className={styles.dayReadings} aria-live="polite" aria-atomic="true"><span className={styles.inspectedDate}>{dateLabel(selectedDay.date)}</span>{[["tmax", "High"], ["tmin", "Low"], ["prcp", "Rain or snow"]].map(([element, label]) => <div key={element}><span>{label}</span><strong>{readingLabel(selectedDay[element], element, units)}</strong></div>)}</div>
  </div>;
}

export function ClimateEventPanel({ analysis, units, onApply, onInspect, onDownload, downloadError, page = 0, onPage, captureReport, headingRef }) {
  const { selection, support, events, period } = analysis;
  const kind = selection.kind;
  const wet = kind === "wet";
  const rule = wet
    ? `Rain of ${number(rain(selection.wetMm, units), 6)} ${rainUnit(units)} or more`
    : `${kind === "frost" ? "Low" : "High"} of ${number(temperature(kind === "frost" ? 0 : selection.heatC, units), 6)} ${tempUnit(units)} or ${kind === "frost" ? "less" : "more"}`;
  const pageCount = Math.ceil(events.length / EVENT_PAGE_SIZE);
  const currentPage = Math.max(0, Math.min(page, Math.max(0, pageCount - 1)));
  const visibleEvents = events.slice(currentPage * EVENT_PAGE_SIZE, (currentPage + 1) * EVENT_PAGE_SIZE);
  const durations = [...new Set([1, 2, 3, 5, 7, selection.minimumDays])].sort((a, b) => a - b);
  const boundary = (value) => value === "selection-edge" ? "your dates end here, so it may be longer" : value === "unavailable-day" ? "a day with no reading, so it may be longer" : "a day that did not fit";
  const precipitationTotal = (millimeters) => {
    const value = rain(millimeters, units);
    const digits = units === "imperial" ? value > 0 && value < 0.01 ? 6 : 2 : 1;
    return `${number(value, digits)} ${rainUnit(units)}`;
  };
  return <section className={styles.events} data-kind={kind} aria-labelledby="climate-events-heading">
    <div className={styles.sectionHeader}><div>
      <span className={styles.eyebrow}>Days in a row</span>
      <h3 id="climate-events-heading" ref={headingRef} tabIndex={-1}>Find a run of weather.</h3>
      <p>When did hot, freezing or wet days come one after another?</p>
    </div><span className={styles.eventPeriod}>{dateLabel(period.from, true)} – {dateLabel(period.to, true)}, {selection.year}</span></div>
    <div className={styles.eventControls}>
      <label>Look for<select value={kind} onChange={(event) => { if (validEventKind(event.target.value)) onApply?.({ event: event.target.value }); }}><option value="heat">Hot days</option><option value="frost">Freezing days</option><option value="wet">Wet days</option></select></label>
      <label>Shortest run<select value={selection.minimumDays} onChange={(event) => { const value = Number(event.target.value); if (validEventDays(value)) onApply?.({ eventDays: value }); }}>{durations.map((duration) => <option key={duration} value={duration}>{duration} {duration === 1 ? "day" : "days"}</option>)}</select></label>
      <p className={styles.eventRule}>{rule}<span>Change these limits under “Change what you see”.</span></p>
    </div>
    <dl className={styles.eventSupport} aria-label="Event observation coverage">
      <div><dt>Days with a reading</dt><dd>{support.validDays}<span> / {support.expectedDays}</span></dd></div>
      <div><dt>Days without one</dt><dd>{support.unavailableDays}</dd></div>
      <div><dt>Days that fit</dt><dd>{support.matchingDays}</dd></div>
      <div><dt>Runs found</dt><dd>{events.length}</dd></div>
    </dl>
    <p className={styles.coverageNote}>These counts cover every date you chose. {wet ? "Only a day with a checked rain total can be part of a run. Days with too little to measure are left out." : `Only a day with a checked ${kind === "frost" ? "low" : "high"} can be part of a run.`}</p>
    {!events.length ? <div className={styles.eventEmpty} role="status"><strong>{support.validDays === 0 ? "No readings for these dates." : `No runs reach ${selection.minimumDays} ${selection.minimumDays === 1 ? "day" : "days"}.`}</strong><p>{support.validDays === 0 ? "Choose another kind of day, month or year. A missing reading is not counted as zero." : `${support.matchingDays} ${support.matchingDays === 1 ? "day fits" : "days fit"}. Try a shorter run, another limit or other dates.`}</p></div> : <>
      <div className={styles.tableScroll} role="region" aria-label="Weather event runs, horizontally scrollable" tabIndex={0}><table className={styles.eventTable}>
        <caption>Longest runs first; equal lengths start earliest. {analysis.station.name} · {selection.year}</caption>
        <thead><tr><th scope="col">Length</th><th scope="col">Dates, and what came before and after</th><th scope="col">{wet ? "Rain and melted snow" : kind === "frost" ? "Coldest" : "Hottest"}</th><th scope="col">Look closer</th></tr></thead>
        <tbody>{visibleEvents.map((event, index) => <tr key={`${event.from}:${event.to}`}>
          <th scope="row"><span className={styles.eventDuration}>{number(event.days)} <span>{event.days === 1 ? "day" : "days"}</span></span><span className={styles.eventRank}>#{currentPage * EVENT_PAGE_SIZE + index + 1}</span></th>
          <td><span className={styles.eventDates}><time dateTime={event.from}>{dateLabel(event.from, true)}</time>{event.to !== event.from && <> – <time dateTime={event.to}>{dateLabel(event.to, true)}</time></>}</span><small>Before: {boundary(event.startBoundary)} · After: {boundary(event.endBoundary)}</small></td>
          <td className={styles.eventExtreme}>{wet ? precipitationTotal(event.totalMm) : `${number(temperature(event.peakC, units), 1)} ${tempUnit(units)}`}</td>
          <td><button type="button" onClick={() => onInspect?.(event.from, kind)} aria-label={`See the first day, ${event.from}, ${kind === "wet" ? "rain" : kind === "frost" ? "low" : "high"}`}>See the first day ↗</button></td>
        </tr>)}</tbody>
      </table></div>
      {pageCount > 1 && <div className={styles.pagination}><button type="button" disabled={currentPage === 0} onClick={() => onPage?.(currentPage - 1)}>← Previous runs</button><span role="status">{currentPage * EVENT_PAGE_SIZE + 1}–{Math.min((currentPage + 1) * EVENT_PAGE_SIZE, events.length)} of {events.length} runs</span><button type="button" disabled={currentPage + 1 >= pageCount} onClick={() => onPage?.(currentPage + 1)}>Next runs →</button></div>}
    </>}
    <p className={styles.coverageNote}>A run counts days in a row with a reading. A missing day or the end of your period ends the run, though the weather may have gone on. These runs are not official heat waves or frost warnings, and a freezing low does not say whether frost formed.</p>
    <div className={styles.eventDownloads}><button type="button" onClick={() => onDownload?.("events-csv")}>Download events CSV ↓</button><button type="button" onClick={() => onDownload?.("events-json")}>Download the runs (JSON)</button><span>Coverage, thresholds and source context · export units: °C and mm.</span></div>
    <div role="group" aria-label="Weather run report actions"><GuidedReportActions id="applied-weather-events-report" ready={Boolean(captureReport)} capture={captureReport} label="Report on these runs" description="Adds up to the 20 longest runs for the station and period you chose. Every run is in the downloads." /></div>
    {downloadError && <p className={styles.errorText} role="alert">{downloadError}</p>}
  </section>;
}

export function CornHeatPanel({ analysis, units, onApply, onDownload, onDownloadJson, downloadError, captureReport, headingRef }) {
  const [error, setError] = useState("");
  const { year, from, to, expected, paired, degreeDaysC, monthly } = analysis;
  const unit = units === "imperial" ? "°F·days" : "°C·days";
  const degrees = value => number(units === "imperial" ? value * 9 / 5 : value, 2);
  const high = Math.max(1, ...monthly.map(month => month.degreeDaysC ?? 0));
  function apply(event) {
    event.preventDefault();
    const { cornFrom, cornTo } = event.currentTarget.elements;
    if (!validCornWindow(year, cornFrom.value, cornTo.value)) {
      setError("Choose a start and end date in the station year, with the start on or before the end.");
      return;
    }
    setError("");
    onApply({ cornFrom: cornFrom.value, cornTo: cornTo.value });
  }

  return <section className={styles.cornHeat} aria-labelledby="corn-heat-heading">
    <div className={styles.sectionHeader}><div>
      <h3 id="corn-heat-heading" ref={headingRef} tabIndex={-1}>Heat for corn</h3>
      <p>How much useful heat corn got between two dates in {year}. Farmers call it growing degree days.</p>
    </div><div className={styles.studyDownloads}><button type="button" onClick={onDownload}>Download corn GDD CSV ↓</button><button type="button" onClick={onDownloadJson}>Download the heat totals (JSON)</button></div></div>
    <form className={styles.cornWindow} onSubmit={apply}>
      <label>Start date<input key={from} name="cornFrom" type="date" min={`${year}-01-01`} max={`${year}-12-31`} defaultValue={from} required /></label>
      <label>End date<input key={to} name="cornTo" type="date" min={`${year}-01-01`} max={`${year}-12-31`} defaultValue={to} required /></label>
      <button type="submit">Calculate heat</button>
      {error && <p className={styles.errorText} role="alert">{error}</p>}
    </form>
    {downloadError && <p className={styles.errorText} role="alert">{downloadError}</p>}
    <p className={styles.cornTotal} role="status">
      {degreeDaysC === null ? <strong>No heat total for these dates</strong> : <strong>{degrees(degreeDaysC)} {unit} · {paired === expected ? "window total" : "observed subtotal"}</strong>}
      <span>{paired} of {expected} days had both temperatures. {expected - paired} left out.</span>
    </p>
    <table className={styles.cornTable}>
      <caption>Heat accumulated within the selected dates</caption>
      <thead><tr><th scope="col">Month</th><th scope="col">Heat ({unit})</th><th scope="col">Days with both readings</th></tr></thead>
      <tbody>{monthly.map(month => <tr key={month.month}>
        <th scope="row">{MONTHS[Number(month.month.slice(5)) - 1]}</th>
        <td>{month.degreeDaysC === null ? "Unavailable" : <>
          <span>{degrees(month.degreeDaysC)}{month.paired < month.expected ? " subtotal" : ""}</span>
          <span aria-hidden="true" className={styles.cornBar}><i style={{ width: `${month.degreeDaysC / high * 100}%` }} /></span>
        </>}</td>
        <td>{month.paired}/{month.expected}</td>
      </tr>)}</tbody>
    </table>
    <p className={styles.coverageNote}>The calculation limits both daily temperatures to 50–86 °F (10–30 °C), averages them, then subtracts the 50 °F (10 °C) base. Days with either temperature missing or withheld add no estimate. Station heat describes the selected dates. Crop stages also depend on planting date, hybrid, and field conditions.</p>
    <a href={CORN_HEAT_METHOD.documentation} target="_blank" rel="noreferrer">Kansas Mesonet degree-day method ↗</a>
    <div role="group" aria-label="Corn growing degree-day report actions"><GuidedReportActions id="applied-corn-gdd-report" ready={Boolean(captureReport)} capture={captureReport} label="Report on this heat total" description="Adds the dates, the heat total for each month and the number of days with readings." /></div>
  </section>;
}

/** Which day stands out: the hottest, the coldest or the wettest. */
export function bestDay(days, view) {
  const read = (day) => view === "rain" ? day.prcp.value : view === "frost" ? Number.isFinite(day.tmin.value) ? -day.tmin.value : NaN : day.tmax.value;
  return days.reduce((at, day, index) => Number.isFinite(read(day)) && !(read(days[at]) >= read(day)) ? index : at, 0);
}

export default function HeatAndRain({ manifest }) {
  const search = useSyncExternalStore(subscribeLocation, locationSearch, serverSearch);
  const asked = useMemo(() => climateSelection(manifest, search), [manifest, search]);
  const descriptor = manifest.stations.find((station) => station.id === asked.station);
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const requestId = useRef(0);
  const inspectorRef = useRef(null);
  const eventHeadingRef = useRef(null), cornHeadingRef = useRef(null), studyEntryRef = useRef(null);
  const [eventsPage, setEventsPage] = useState({ key: "", page: 0 });
  const [recordsPage, setRecordsPage] = useState({ key: "", page: 0 });
  const [shareStatus, setShareStatus] = useState("");
  const [shareFallback, setShareFallback] = useState("");
  const [exportError, setExportError] = useState(null);
  const shareId = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const id = ++requestId.current;
    loadClimateSnapshot(descriptor, { signal: controller.signal }).then((snapshot) => {
      if (!controller.signal.aborted && requestId.current === id) setResult({ stationId: descriptor.id, sourceSha256: descriptor.sha256, snapshot, error: "" });
    }).catch((error) => {
      if (!controller.signal.aborted && requestId.current === id) setResult({ stationId: descriptor.id, sourceSha256: descriptor.sha256, snapshot: null, error: error instanceof Error ? error.message : "The station’s records could not be read." });
    });
    return () => controller.abort();
  }, [descriptor, retry]);

  const currentResult = result?.stationId === asked.station && result.sourceSha256 === descriptor.sha256 ? result : null;
  const snapshot = currentResult?.snapshot ?? null;
  const analysis = useMemo(() => snapshot ? analyseClimate(snapshot, { year: asked.year, month: asked.month, heatC: asked.heat, wetMm: asked.wet }) : null, [snapshot, asked.year, asked.month, asked.heat, asked.wet]);
  const days = useMemo(() => analysis?.days ?? [], [analysis]);
  // An address without a day starts on the hottest, coldest or wettest one, in the picture, the detail and the links alike.
  const dated = validClimateDate(asked.year, asked.month, new URLSearchParams(search).get("date")), standout = dated ? undefined : days[bestDay(days, asked.view)]?.date;
  const selection = useMemo(() => standout ? { ...asked, date: standout } : asked, [asked, standout]);
  const eventKind = selection.event ?? "heat";
  const eventDays = selection.eventDays ?? 2;
  const climateEvents = useMemo(() => analysis ? analyseClimateEvents(analysis, { kind: eventKind, minimumDays: eventDays }) : null, [analysis, eventKind, eventDays]);
  const eventKey = `${selection.station}:${selection.year}:${selection.month}:${selection.heat}:${selection.wet}:${eventKind}:${eventDays}`;
  const cornFrom = selection.cornFrom ?? `${selection.year}-04-01`;
  const cornTo = selection.cornTo ?? `${selection.year}-10-31`;
  const cornHeat = useMemo(() => snapshot ? analyseCornHeat(snapshot, { year: selection.year, from: cornFrom, to: cornTo }) : null, [snapshot, selection.year, cornFrom, cornTo]);
  const view = selection.view;
  const selectedIndex = Math.max(0, days.findIndex((day) => day.date === selection.date));
  const analysisKey = `${selection.station}:${selection.year}:${selection.month}`;
  const pageCount = Math.ceil(days.length / PAGE_SIZE);
  const currentPage = recordsPage.key === analysisKey ? Math.min(recordsPage.page, Math.max(0, pageCount - 1)) : 0;
  const pageDays = days.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const loading = !currentResult;
  const periodLabel = `${selection.month ? `${MONTHS[selection.month - 1]} ` : ""}${selection.year}`;

  useEffect(() => {
    const reset = () => { studyEntryRef.current = null; };
    window.addEventListener("popstate", reset);
    return () => window.removeEventListener("popstate", reset);
  }, []);
  useEffect(() => {
    const study = selection.reportStudy;
    if (!study) { studyEntryRef.current = null; return; }
    if (studyEntryRef.current?.study !== study) studyEntryRef.current = { study, revealed: false };
    if (!snapshot || studyEntryRef.current.revealed) return;
    const heading = (study === "events" ? eventHeadingRef : cornHeadingRef).current;
    if (!heading) return;
    studyEntryRef.current.revealed = true;
    openAround(heading);
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start", behavior: "instant" });
  }, [selection.reportStudy, snapshot]);

  function updateSelection(patch) {
    const next = { ...selection, ...patch };
    const address = new URL(climateLink(window.location.href, next));
    // Another place or time starts on its own standout day; a day somebody chose stays while they change the view.
    if (!patch.date && (!dated || ["station", "year", "month"].some((key) => key in patch))) address.searchParams.delete("date");
    const link = address.href;
    if (link === window.location.href) return;
    if (next.station !== selection.station) setResult(null);
    shareId.current += 1;
    setShareStatus("");
    setShareFallback("");
    setExportError(null);
    window.history.replaceState(window.history.state, "", link);
    window.dispatchEvent(new Event(LOCATION_EVENT));
  }

  async function copyLink() {
    const link = climateLink(window.location.href, selection);
    const id = ++shareId.current;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(link);
      if (id === shareId.current) { setShareStatus("Analysis link copied."); setShareFallback(""); }
    } catch {
      if (id === shareId.current) { setShareFallback(link); setShareStatus("Select and copy the analysis link below."); }
    }
  }

  function inspectEvent(date, kind) {
    if (!days.some((day) => day.date === date) || !validEventKind(kind)) return;
    updateSelection({ date, view: kind === "wet" ? "rain" : kind });
    const inspector = inspectorRef.current;
    openAround(inspector);
    inspector?.querySelector("input")?.focus({ preventScroll: true });
    inspector?.scrollIntoView({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? "auto" : "smooth", block: "center" });
  }

  function exportAnalysis(kind) {
    if (!analysis || !snapshot || !days.length || (kind.startsWith("corn") && !cornHeat) || (kind.startsWith("events-") && !climateEvents)) return;
    try {
      const filename = `kfm-${selection.station}-${selection.year}${selection.month ? `-${String(selection.month).padStart(2, "0")}` : ""}`;
      if (kind === "csv") downloadText(climateCsv(analysis, selection.units), "text/csv;charset=utf-8", `${filename}.csv`);
      else if (kind === "corn") downloadText(cornHeatCsv(cornHeat, descriptor), "text/csv;charset=utf-8", `kfm-${selection.station}-corn-gdd-${cornFrom}-to-${cornTo}.csv`);
      else if (kind === "corn-json") downloadText(`${JSON.stringify(cornHeatReceipt(cornHeat, descriptor, selection.units), null, 2)}\n`, "application/json", `kfm-${selection.station}-corn-gdd-${cornFrom}-to-${cornTo}-receipt.json`);
      else if (kind === "events-csv") downloadText(climateEventCsv(climateEvents, descriptor), "text/csv;charset=utf-8", `${filename}-${eventKind}-${eventDays}day-events.csv`);
      else if (kind === "events-json") downloadText(`${JSON.stringify(climateEventReceipt(climateEvents, descriptor), null, 2)}\n`, "application/json", `${filename}-${eventKind}-${eventDays}day-events.json`);
      else downloadText(`${JSON.stringify(climateReceipt(analysis, descriptor, selection.units, { inspectedDate: selection.date, view, cornWindow: { from: cornFrom, to: cornTo } }), null, 2)}\n`, "application/json", `${filename}-receipt.json`);
      setExportError(null);
    } catch {
      setExportError({ kind, text: "This browser could not create the download. Try again or open the original NOAA source below." });
    }
  }

  // One bar for each day, from its lowest temperature to its highest, or its rain. A day with no reading is a gap.
  const rainy = view === "rain", place = plainName(descriptor.name), units = selection.units;
  const picture = useMemo(() => {
    if (!days.length) return null; const items = days.map((day) => {
      if (rainy) return Number.isFinite(day.prcp.value) ? [[0, rain(day.prcp.value, units), RAIN]] : day.prcp.state === "trace" ? [] : null;
      if (!Number.isFinite(day.tmax.value) || !Number.isFinite(day.tmin.value)) return null;
      const on = view === "frost" ? day.tmin.value <= 0 : day.tmax.value >= selection.heat; return [[temperature(day.tmin.value, units), temperature(day.tmax.value, units), on ? view === "frost" ? COLD : HOT : PLAIN]];
    });
    const all = items.flatMap((item) => item ? item.flatMap(([from, to]) => [from, to]) : []), limit = rainy ? null : temperature(view === "frost" ? 0 : selection.heat, units), top = Math.max(...all, limit ?? 0), low = rainy ? 0 : Math.min(...all, limit);
    const tick = rainy ? [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100].findLast((value) => value <= top * 0.8) ?? 0.1 : limit;
    const best = bestDay(days, view);
    return { dates: days.map((day) => day.date), rows: [{ name: "", items }], min: rainy ? 0 : low - 3, max: rainy ? top * 1.04 || 1 : top + 3, lines: [{ at: tick, label: rainy ? `${number(tick, 2)} ${units === "imperial" ? "inch" : "mm"}` : `${number(tick)}${tempUnit(units)}` }], best };
  }, [days, rainy, view, units, selection.heat]);
  const brief = (day, element) => readingLabel(day[element], element, units).replace(/(\d)(?:\.0)? °/, "$1°");
  const say = (day) => rainy ? `${dateLabel(day.date)}: ${readingLabel(day.prcp, "prcp", units).toLowerCase()}` : `${dateLabel(day.date)}: ${brief(day, "tmin")} to ${brief(day, "tmax")}`;
  const away = analysis ? analysis.expected - analysis.valid[rainy ? "prcp" : view === "frost" ? "tmin" : "tmax"] - (rainy ? analysis.traceDays : 0) : 0, top = picture && days[picture.best];

  return <main className={styles.page}>
    <div className={styles.frame}>
      <LabOpening question={rainy ? "How much rain fell, and when?" : view === "frost" ? "How many days froze?" : "How many hot days were there?"} busy={loading}>
        <LabPicture note={picture && (rainy ? "One bar is one day’s rain, or snow measured as water." : `One bar is one day, from its lowest to its highest. ${view === "frost" ? "Freezing days are blue." : "Hot days are orange."}`)}>
          {loading && <div className={styles.loadState} role="status"><span className={styles.statusMark}>…</span><div><h3>Loading {descriptor.name}</h3><p>Loading the station’s records.</p></div></div>}
          {currentResult?.error && <div className={styles.loadState} role="alert"><span className={styles.statusMark}>!</span><div><h3>The station’s records could not be loaded.</h3><p>{currentResult.error}</p><button type="button" onClick={() => { setResult(null); setRetry((value) => value + 1); }}>Try again</button></div></div>}
          {picture && <RowsOverTime key={`${analysisKey}-${view}-${units}`} dates={picture.dates} rows={picture.rows} min={picture.min} max={picture.max} lines={picture.lines} chosen={selectedIndex} name={`${place}, each day of ${periodLabel}`} tell={(at) => say(days[at])} onPick={(at) => updateSelection({ date: days[at].date })} />}
        </LabPicture>
        <LabSay>{!analysis ? `${place}, ${periodLabel}.` : away === analysis.expected ? `${place} has no readings for ${periodLabel}.` : <>{rainy
          ? <>{place} had <strong>{number(rain(analysis.rainMm, units), units === "imperial" ? 1 : 0)} {units === "imperial" ? "inches" : "mm"}</strong> of rain and melted snow in {periodLabel}. The wettest day was {shortDay(top.date)}, with {readingLabel(top.prcp, "prcp", units)}.</>
          : view === "frost" ? <>{place} dropped to freezing on <strong>{number(analysis.frostDays)} days</strong> in {periodLabel}. The coldest was <strong>{brief(top, "tmin")}</strong> on {shortDay(top.date)}.</>
          : <>{place} had <strong>{number(analysis.hotDays)} days</strong> at {number(temperature(selection.heat, units))}{tempUnit(units)} or hotter in {periodLabel}. The hottest was <strong>{brief(top, "tmax")}</strong> on {shortDay(top.date)}.</>}{away > 0 && ` ${number(away)} ${away === 1 ? "day has" : "days have"} no reading.`}</>}</LabSay>
        <LabControls>
          <label>Weather station<select value={selection.station} onChange={(event) => updateSelection({ station: event.target.value })}>{manifest.stations.map((station) => <option key={station.id} value={station.id}>{plainName(station.name)}</option>)}</select></label>
          <label>Year<select value={selection.year} onChange={(event) => updateSelection({ year: Number(event.target.value) })}>{[2025, 2024, 2023, 2022, 2021, 2020].map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
        </LabControls>
        <LabMore>
          <label>Show<select value={view} onChange={(event) => updateSelection({ view: event.target.value })}><option value="heat">Hot days</option><option value="frost">Freezing days</option><option value="rain">Rain and snow</option></select></label>
          <label>Months<select value={selection.month} onChange={(event) => updateSelection({ month: Number(event.target.value) })}><option value={0}>Full year</option>{MONTHS.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label>
          <label>Units<select value={selection.units} onChange={(event) => updateSelection({ units: event.target.value })}><option value="metric">°C · millimeters</option><option value="imperial">°F · inches</option></select></label>
          <div className={styles.wide}><ThresholdForm key={`${selection.units}:${selection.heat}:${selection.wet}`} selection={selection} onApply={updateSelection} /></div>
        </LabMore>
      </LabOpening>

      <LabPart title="One day up close" hint="Its readings, and the year as lines" asked={/[?&](?:date|heat|wet)=/}>{analysis && <section className={styles.analysis} aria-label={`${place}, ${periodLabel}`}>
          <ClimateMetrics analysis={analysis} units={selection.units} />
          <p className={styles.coverageNote}>Each count uses only days with a reading. Snow is melted and measured as water. The rain total leaves out days with no reading and days with too little to measure.</p>
          {!days.length ? <div className={styles.loadState} role="status"><div><h3>No daily records in this selection.</h3><p>Choose another month or year to inspect observations. Empty dates are never filled with estimated weather.</p></div></div> : <>
            <div className={styles.plotIntro}><div><h3>{view === "rain" ? "When did the rain come?" : view === "frost" ? "When did it freeze?" : "How did the heat build?"}</h3><p>{view === "rain" ? "Each day’s rain, or snow measured as water." : "The highest and lowest temperature of each day. Choose a day below to see its readings."}</p></div><div className={styles.viewButtons} role="group" aria-label="Observation view">{[["heat", "Heat"], ["frost", "Freezing"], ["rain", "Rain"]].map(([value, label]) => <button type="button" key={value} aria-pressed={view === value} onClick={() => updateSelection({ view: value })}>{label}</button>)}</div></div>
            <ClimatePlot analysis={analysis} units={selection.units} view={view} selectedIndex={selectedIndex} />
            <div ref={inspectorRef} className={styles.inspectorTarget}><ClimateDayInspector days={days} selectedIndex={selectedIndex} units={selection.units} onSelectDate={(date) => updateSelection({ date })} /></div>
          </>}
      </section>}</LabPart>
      <LabPart title="Runs of weather, and heat for corn" hint="Hot, freezing or wet days in a row">
          {climateEvents && <ClimateEventPanel analysis={climateEvents} units={selection.units} onApply={updateSelection} onInspect={inspectEvent} onDownload={exportAnalysis} downloadError={exportError?.kind.startsWith("events-") ? exportError.text : null} page={eventsPage.key === eventKey ? eventsPage.page : 0} onPage={(page) => setEventsPage({ key: eventKey, page })} headingRef={eventHeadingRef} captureReport={()=>climateEventGuideReport(climateEvents,descriptor,{...selection,event:eventKind,eventDays,reportStudy:"events"})} />}
          {cornHeat && <CornHeatPanel analysis={cornHeat} units={selection.units} onApply={updateSelection} onDownload={() => exportAnalysis("corn")} onDownloadJson={() => exportAnalysis("corn-json")} downloadError={exportError?.kind.startsWith("corn") ? exportError.text : null} headingRef={cornHeadingRef} captureReport={()=>cornHeatGuideReport(cornHeat,descriptor,{...selection,cornFrom,cornTo,reportStudy:"corn"})} />}
      </LabPart>
      <LabPart title="Month by month" hint="Hot, freezing and wet days in each month">{analysis && <section className={styles.monthly} aria-labelledby="climate-monthly-heading"><div className={styles.sectionHeader}><div><h3 id="climate-monthly-heading">The year, month by month.</h3><p>Choose a month to see only its days.</p></div>{selection.month !== 0 && <button type="button" onClick={() => updateSelection({ month: 0 })}>Show full year</button>}</div>
            <div className={styles.tableScroll} role="region" aria-label="Monthly climate summary, horizontally scrollable" tabIndex={0}><table className={styles.monthTable}><caption>{descriptor.name} · {selection.year}. The small figures count the days with a reading.</caption><thead><tr><th scope="col">Month</th><th scope="col">Hot days</th><th scope="col">Freezing days</th><th scope="col">Wet days</th><th scope="col">Rain and melted snow ({rainUnit(selection.units)})</th></tr></thead><tbody>{analysis.monthly.map((month) => <tr key={month.month} data-selected={selection.month === month.month}><th scope="row"><button type="button" aria-pressed={selection.month === month.month} onClick={() => updateSelection({ month: month.month })}>{MONTHS[month.month - 1]}<span aria-hidden="true">↗</span></button></th><td>{month.valid.tmax ? number(month.hotDays) : "—"}<small>{month.valid.tmax}/{month.expected} days</small></td><td>{month.valid.tmin ? number(month.frostDays) : "—"}<small>{month.valid.tmin}/{month.expected} days</small></td><td>{month.valid.prcp ? number(month.wetDays) : "—"}<small>{month.valid.prcp}/{month.expected} days</small></td><td>{month.rainMm === null ? "—" : number(rain(month.rainMm, selection.units), selection.units === "imperial" ? 2 : 1)}<small>{month.valid.prcp}/{month.expected} days · {month.traceDays} too small</small></td></tr>)}</tbody></table></div>
          </section>}</LabPart>
      <LabPart title="Sources and method"><section className={styles.evidence} id="climate-evidence" aria-label="Sources and method">
        <div className={styles.evidenceGrid}><div><h3>Where the station is</h3><dl className={styles.sourceFacts}><div><dt>Station</dt><dd>{descriptor.name} · {descriptor.id}</dd></div><div><dt>Coordinates</dt><dd>{number(descriptor.latitude, 4)}°, {number(descriptor.longitude, 4)}° · elevation {number(descriptor.elevationM, 1)} m</dd></div><div><dt>Provider</dt><dd>{manifest.provider}</dd></div><div><dt>Copied from the source</dt><dd><time dateTime={descriptor.source.capturedAt}>{captureLabel(descriptor.source.capturedAt)}</time></dd></div><div><dt>Years covered</dt><dd>{manifest.period.from} through {manifest.period.to}</dd></div></dl></div><div className={styles.limitations}><h3>What these figures can say</h3><p>These are readings at single stations. They are not county averages or forecasts, and they do not say what happened between stations.</p><p>Six years are too few to say what is normal or how the climate is changing.</p><p>NOAA’s day may not run from midnight to midnight, because each station is read at its own hour.</p></div></div>
        <div className={styles.methodsBody}><p>NOAA stores TMAX and TMIN in tenths of °C and PRCP in tenths of mm. Values shown here are converted to your selected units. A nonblank quality flag withholds a value from analysis. Missing values stay missing. A trace flag means precipitation was observed without a quantified amount, so traces are counted separately.</p><p>Hot days use TMAX at or above your heat threshold. Days at or below freezing use TMIN at or below 0 °C. The daily minimum alone cannot tell when it occurred or whether frost formed. Wet days use quantified PRCP at or above your wet threshold. Each measurement has its own valid-day denominator. Partial PRCP periods flagged A, C or E are visible in source records and excluded from daily totals and counts.</p><p>The table has a row for every day, with the source’s own marks. The details file lists what you chose and where it came from.</p><a href={manifest.documentation} target="_blank" rel="noreferrer">Read NOAA’s GHCN-Daily documentation ↗</a><dl className={styles.hashes}><div><dt>File check</dt><dd><code>{descriptor.sha256}</code></dd></div><div><dt>Original file check (SHA-256)</dt><dd><code>{descriptor.source.sha256}</code></dd></div></dl><p>We work out these file checks ourselves; they are not a signature from NOAA. The file is checked before it is shown.</p></div>
        {analysis && <details className={styles.records}><summary>The file rows, day by day<span>{days.length} dates · values and the station’s own notes</span></summary><div className={styles.recordsBody}><p>Raw temperature and precipitation values are NOAA tenths of °C and mm. M is the measurement flag, Q the quality flag and S the source flag; — means no flag. Quality-flagged, unqualified and unresolved readings remain visible and are withheld from analysis.</p><div className={styles.tableScroll} role="region" aria-label="Daily source records, horizontally scrollable" tabIndex={0}><table className={styles.recordsTable}><caption>{descriptor.name} · {periodLabel} · page {pageCount ? currentPage + 1 : 0} of {pageCount}</caption><thead><tr><th scope="col">Observation date</th><th scope="col">Maximum · TMAX</th><th scope="col">Minimum · TMIN</th><th scope="col">Precipitation · PRCP</th></tr></thead><tbody>{pageDays.map((day) => <tr key={day.date}><th scope="row"><time dateTime={day.date}>{day.date}</time></th>{["tmax", "tmin", "prcp"].map((element) => <td key={element} data-state={day[element].state}>{readingLabel(day[element], element, selection.units)}<ReadingFlags reading={day[element]} /></td>)}</tr>)}</tbody></table></div><div className={styles.pagination}><button type="button" disabled={currentPage === 0} onClick={() => setRecordsPage({ key: analysisKey, page: currentPage - 1 })}>← Previous</button><span>{days.length ? `${currentPage * PAGE_SIZE + 1}–${Math.min((currentPage + 1) * PAGE_SIZE, days.length)} of ${days.length} dates` : "No dates"}</span><button type="button" disabled={currentPage + 1 >= pageCount} onClick={() => setRecordsPage({ key: analysisKey, page: currentPage + 1 })}>Next →</button></div></div></details>}
      </section></LabPart>
      <LabEnd>
        <GuidedReportActions small ready={Boolean(analysis&&days.length)} capture={()=>climateGuideReport(analysis,descriptor,selection)} label="Report the main weather view" description="Adds the station, the period, the chart and the limits you chose."/>
        <button type="button" disabled={!analysis || !days.length} onClick={() => exportAnalysis("csv")}>Download daily CSV ↓</button>
        <button type="button" disabled={!analysis || !days.length} onClick={() => exportAnalysis("receipt")}>Download the details (JSON)</button>
        <a href={descriptor.source.url} target="_blank" rel="noreferrer">Original NOAA source ↗</a>
        <button type="button" onClick={copyLink}>Copy analysis link ↗</button>
        <LabEndMore title="Save or reopen"><NativeScienceNotebook workspace="weather" selection={{...selection,cornFrom,cornTo,event:eventKind,eventDays}} ready={Boolean(snapshot && currentResult?.sourceSha256 === descriptor.sha256)} verifiedBindings={{[`weather-${descriptor.id.toLowerCase()}`]:currentResult?.sourceSha256}} title={`${descriptor.name} · ${selection.year}`} /></LabEndMore>
        <LabEndMore title="Related labs"><nav className={styles.related} aria-label="Related labs"><Link href="/labs/weather-twin">Weather twin</Link><Link href="/labs/county-drought">County drought</Link><Link href="/labs/soil-profile">Soil profile</Link><Link href="/compare?what=places">Compare two places</Link><Link href="/observatory/sources">Where the records come from</Link><Link href="/science">All labs</Link></nav></LabEndMore>
        <ScienceNav active="weather" selection={selection} sourceHref="#climate-evidence" sourceLabel="Sources and method" />
        {exportError && ["csv", "receipt"].includes(exportError.kind) && <p className={styles.errorText} role="alert">{exportError.text}</p>}
        {(shareStatus || shareFallback) && <div><p className={styles.shareStatus} role="status">{shareStatus}</p>
        {shareFallback && <label className={styles.shareFallback}>Analysis link<input type="text" value={shareFallback} readOnly onFocus={(event) => event.target.select()} /></label>}</div>}
      </LabEnd>
    </div>
  </main>;
}
