"use client";

import { THING } from '../../chart-colors.mjs';
import GuidedReportActions from '../guided-report-actions.jsx';
import { soilGuideReport, soilPairGuideReport } from '../guided-report-model.mjs';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import ScienceNav from "../../science/science-nav";
import RowsOverTime from "../rows-over-time.jsx";
import { LabControls, LabEnd, LabEndMore, LabMore, LabOpening, LabPart, LabPicture, LabSay } from "../lab-frame.jsx";
import NativeScienceNotebook from "../NativeScienceNotebook.jsx";
import { loadSoilSnapshot } from "./snapshot-loader.mjs";
import { analyseSoil, compareSoilStations, soilCsv, soilReceipt, soilPairReceipt, soilReadingLabel } from "./soil-model.mjs";
import styles from "./soil-profile.module.css";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DEPTHS = [5, 10, 20, 50, 100];
// How far down, in the inches people use. The records count in centimeters.
const INCHES = { 5: 2, 10: 4, 20: 8, 50: 20, 100: 40 };
const down = (depth) => `${INCHES[depth]} inches`;
/** Water in the soil is water: one blue, from pale at the top of the ground to deep at the bottom. */
const COLORS = ["#dcf1fc", "#a9dcf5", "#5bb7e6", "#3f97c8", "#3b7fb2"];
// The same colors as the weather labs: water blue, warm orange, freezing pale blue.
const WATER = THING.water, HOT = THING.heat, COLD = THING.cold;
const DASHES = ["", "8 3", "", "3 3", "9 3 2 3"];
const LOCATION_EVENT = "kfm-soil-selection";
const PAGE_SIZE = 10;
const PLOT = { width: 940, height: 326, left: 65, right: 24, top: 24, bottom: 53 };
const number = (value, digits = 0) => Number.isFinite(value) ? value.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits }) : "—";
// The records say °C and cubic meters of water in a cubic meter of soil. Here they read as °F and as the share of the soil that is water.
const unit = (variable) => variable === "temperature" ? "°F" : "%";
const inWords = (variable, value) => !Number.isFinite(value) ? null : variable === "temperature" ? value * 9 / 5 + 32 : value * 100;
const gap = (variable, value) => !Number.isFinite(value) ? null : variable === "temperature" ? value * 9 / 5 : value * 100;
const variableLabel = (variable) => variable === "temperature" ? "Soil temperature" : "Water in the soil";
const digits = () => 1;
const amount = (variable, value) => `${number(inWords(variable, value), digits(variable))}${unit(variable)}`;
const readingWords = (reading, variable) => reading.state === "reported" ? amount(variable, reading.value) : reading.state === "out-of-range" ? "Left out" : "No reading";
const fingerprint = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

function integer(raw, minimum, maximum, fallback) {
  return raw !== null && /^\d+$/.test(raw) && Number(raw) >= minimum && Number(raw) <= maximum ? Number(raw) : fallback;
}

function calendarDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export function soilSelection(manifest, search = "") {
  const query = new URLSearchParams(search);
  const preferred = manifest.stations.find((station) => /Oakley/i.test(station.name)) ?? manifest.stations[0];
  const year = integer(query.get("year"), 2020, 2025, 2025);
  const month = integer(query.get("month"), 0, 12, 0);
  const requestedDate = query.get("date") ?? "";
  const date = calendarDate(requestedDate) && requestedDate.startsWith(String(year)) && (!month || Number(requestedDate.slice(5, 7)) === month)
    ? requestedDate : `${year}-${String(month || 7).padStart(2, "0")}-15`;
  const reportStudy = query.getAll("reportStudy"), primarySnapshot = query.getAll("primarySnapshot"), otherSnapshot = query.getAll("otherSnapshot");
  return {
    station: manifest.stations.some((station) => station.id === query.get("station")) ? query.get("station") : preferred.id,
    year,
    month,
    depth: DEPTHS.includes(Number(query.get("depth"))) ? Number(query.get("depth")) : 20,
    variable: query.get("variable") === "temperature" ? "temperature" : "moisture",
    date,
    compare: manifest.stations.length > 1 && query.get("compare") === "1",
    ...(reportStudy.length === 1 && reportStudy[0] === "pairs" ? { reportStudy: "pairs" } : {}),
    ...(primarySnapshot.length === 1 && fingerprint(primarySnapshot[0]) ? { primarySnapshot: primarySnapshot[0] } : {}),
    ...(otherSnapshot.length === 1 && fingerprint(otherSnapshot[0]) ? { otherSnapshot: otherSnapshot[0] } : {}),
  };
}

/** What the address itself asks for. Without a day or a depth, the page starts on the day and depth that stand out. */
export function soilAsked(selection, search) {
  const query = new URLSearchParams(search);
  return { date: query.get("date") === selection.date, depth: query.get("depth") === String(selection.depth) };
}

/** The deepest place with readings on at least half of the days; the top one when there is none. */
export function deepestRead(analysis) {
  return analysis.depths.findLast((row) => row.valid >= analysis.expected / 2)?.depthCm ?? DEPTHS[0];
}

/** The wettest or warmest day near the top, or at the chosen depth when the top has no readings. */
export function standoutDay(analysis) {
  const { variable, depth } = analysis.settings;
  for (const index of [0, DEPTHS.indexOf(depth)]) {
    const best = analysis.days.reduce((top, day) => Number.isFinite(day[variable][index].value) && day[variable][index].value > (top?.[variable][index].value ?? -Infinity) ? day : top, null);
    if (best) return best.date;
  }
  return null;
}

export function soilLink(href, selection) {
  const url = new URL(href);
  url.search = "";
  url.hash = "";
  for (const key of ["station", "year", "month", "depth", "variable", "date"]) url.searchParams.set(key, String(selection[key]));
  if (selection.compare) url.searchParams.set("compare", "1");
  if (selection.reportStudy === "pairs") url.searchParams.set("reportStudy", "pairs");
  for (const key of ["primarySnapshot", "otherSnapshot"]) if (fingerprint(selection[key])) url.searchParams.set(key, selection[key]);
  return url.toString();
}

export function soilReplayNotice(search, descriptor, other) {
  const query = new URLSearchParams(search);
  for (const [key, current] of [["primarySnapshot", descriptor], ["otherSnapshot", other]]) {
    const supplied = query.getAll(key);
    if (!supplied.length) continue;
    if (supplied.length !== 1 || !fingerprint(supplied[0])) return "This link is damaged, so the saved comparison can’t be shown exactly.";
    if (supplied[0] !== current?.sha256) return "The station’s records have changed since this link was made, so the figures may differ.";
  }
  return "";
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

function captureLabel(raw) {
  const value = new Date(raw);
  return Number.isFinite(value.getTime()) ? value.toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC") : "Not supplied";
}

function plotDomain(values, variable) {
  const finite = values.filter(Number.isFinite);
  const low = finite.length ? Math.min(...finite) : 0;
  const high = finite.length ? Math.max(...finite) : variable === "temperature" ? 70 : 40;
  const span = Math.max(high - low, variable === "temperature" ? 18 : 10);
  const step = [1, 2, 5, 10, 20, 50].find((value) => span / value <= 5) ?? 100;
  const min = Math.floor(low / step) * step;
  const max = Math.max(min + step, Math.ceil(high / step) * step);
  return { min, max, ticks: Array.from({ length: Math.round((max - min) / step) + 1 }, (_, index) => min + index * step) };
}

export function soilSeriesPath(days, variable, depthIndex, x, y) {
  let drawing = false;
  return days.map((day, index) => {
    const value = day[variable][depthIndex].value;
    if (!Number.isFinite(value)) { drawing = false; return ""; }
    const command = drawing ? "L" : "M";
    drawing = true;
    return `${command}${x(index).toFixed(2)},${y(value).toFixed(2)}`;
  }).join(" ");
}

export function SoilMetrics({ analysis, variable, depth }) {
  return <dl className={styles.metrics}>
    <div><dt>The middle day, {down(depth)} down</dt><dd><strong>{number(inWords(variable, analysis.median), digits(variable))}</strong><span>{unit(variable)}</span></dd><dd data-note><small>{analysis.valid}/{analysis.expected} days with a reading</small></dd></div>
    <div><dt>Lowest to highest</dt><dd className={styles.range}><strong>{number(inWords(variable, analysis.min), digits(variable))}<span> – </span>{number(inWords(variable, analysis.max), digits(variable))}</strong></dd><dd data-note><small>{unit(variable)} · each day’s average</small></dd></div>
    <div><dt>Days with no reading</dt><dd><strong>{number(analysis.missing)}</strong><span>days</span></dd><dd data-note><small>out of {analysis.expected} · never filled in</small></dd></div>
    <div><dt>Days that averaged freezing or colder</dt><dd><strong>{analysis.temperatureValid ? number(analysis.meanColdDays) : "—"}</strong><span>days</span></dd><dd data-note><small>{analysis.temperatureValid}/{analysis.expected} days with a temperature · {down(depth)}</small></dd></div>
  </dl>;
}

export function SoilPlot({ analysis, variable, depth, selectedIndex, onSelectDepth }) {
  const days = analysis.days;
  const innerWidth = PLOT.width - PLOT.left - PLOT.right;
  const bottom = PLOT.height - PLOT.bottom;
  const innerHeight = bottom - PLOT.top;
  const domain = plotDomain(days.flatMap((day) => day[variable].map((reading) => inWords(variable, reading.value))), variable);
  const x = (index) => PLOT.left + (days.length < 2 ? innerWidth / 2 : index / (days.length - 1) * innerWidth);
  const y = (value) => bottom - (value - domain.min) / (domain.max - domain.min) * innerHeight;
  const chosenIndex = DEPTHS.indexOf(depth);
  const current = days[selectedIndex];
  const month = analysis.settings.month;
  const year = analysis.settings.year;
  const xTicks = days.reduce((ticks, day, index) => {
    if (month ? [0, 7, 14, 21, days.length - 1].includes(index) : day.date.endsWith("-01") && ["01", "03", "05", "07", "09", "11"].includes(day.date.slice(5, 7))) ticks.push(index);
    return ticks;
  }, []);
  const order = DEPTHS.map((_depth, index) => index).filter((index) => index !== chosenIndex).concat(chosenIndex);
  return <figure className={styles.plot}>
    <div className={styles.plotHeader}><div className={styles.depthLegend} role="group" aria-label="Choose a depth">{DEPTHS.map((value, index) => <button type="button" key={value} aria-pressed={depth === value} onClick={() => onSelectDepth(value)} style={{ "--depth-color": COLORS[index] }}><i />{down(value)}</button>)}</div><span className={styles.axisUnit}>{variableLabel(variable)} · {unit(variable)}</span></div>
    <div className={styles.plotScroll} role="region" aria-label="Daily soil readings; scroll sideways to see all" tabIndex={0}>
      <svg className={styles.chart} viewBox={`0 0 ${PLOT.width} ${PLOT.height}`} role="img" aria-labelledby="soil-chart-title soil-chart-description">
        <title id="soil-chart-title">{`${variableLabel(variable)} at five depths · ${analysis.station.name} · ${year}`}</title><desc id="soil-chart-description">The line for {down(depth)} down is the bold one. The other depths are thinner. A line breaks where a day has no reading. The table below has the exact figures.</desc>
        {domain.ticks.map((tick) => <g key={tick}><line x1={PLOT.left} x2={PLOT.width - PLOT.right} y1={y(tick)} y2={y(tick)} className={styles.gridLine} /><text x={PLOT.left - 12} y={y(tick) + 5} textAnchor="end" className={styles.axisText}>{number(tick)}</text></g>)}
        {variable === "temperature" && domain.min <= 32 && domain.max >= 32 && <line x1={PLOT.left} x2={PLOT.width - PLOT.right} y1={y(32)} y2={y(32)} className={styles.zeroLine} />}
        {order.map((index) => <path key={DEPTHS[index]} d={soilSeriesPath(days, variable, index, x, (value) => y(inWords(variable, value)))} className={depth === DEPTHS[index] ? styles.chosenLine : styles.contextLine} stroke={COLORS[index]} strokeDasharray={DASHES[index]} />)}
        {days.length <= 31 && days.flatMap((day, index) => Number.isFinite(day[variable][chosenIndex].value) ? [<circle key={day.date} cx={x(index)} cy={y(inWords(variable, day[variable][chosenIndex].value))} r={2.3} fill={COLORS[chosenIndex]} />] : [])}
        {xTicks.map((index) => <text key={index} x={x(index)} y={PLOT.height - 19} textAnchor="middle" className={styles.axisText}>{month ? Number(days[index].date.slice(8, 10)) : MONTHS[Number(days[index].date.slice(5, 7)) - 1].slice(0, 3)}</text>)}
        {current && <g><line x1={x(selectedIndex)} x2={x(selectedIndex)} y1={PLOT.top} y2={bottom + 10} className={styles.selectedLine} />{current[variable].map((reading, index) => Number.isFinite(reading.value) && <circle key={DEPTHS[index]} cx={x(selectedIndex)} cy={y(inWords(variable, reading.value))} r={index === chosenIndex ? 4.5 : 2.5} fill={COLORS[index]} stroke="#0b252e" strokeWidth={1.5} />)}</g>}
        {!analysis.valid && <text x={PLOT.left + innerWidth / 2} y={PLOT.top + innerHeight / 2} textAnchor="middle" className={styles.emptyPlot}>No readings {down(depth)} down</text>}
      </svg>
    </div>
    <figcaption className={styles.plotCaption}><span>{days.length ? `${dateLabel(days[0].date, true)} – ${dateLabel(days.at(-1).date, true)}, ${year}` : year} · each day’s average, from NOAA</span><span>The bold line is {down(depth)} down. A day with no reading leaves a gap.</span></figcaption>
  </figure>;
}

export function SoilDayInspector({ days, selectedIndex, variable, depth, onSelectDate, onSelectDepth }) {
  const day = days[selectedIndex];
  if (!day) return null;
  const domain = plotDomain(day[variable].map((reading) => inWords(variable, reading.value)), variable);
  const x = (value) => 70 + (value - domain.min) / (domain.max - domain.min) * 252;
  const y = (value) => 35 + value / 100 * 300;
  function selectDate(event) {
    const value = event.currentTarget.value;
    if (days.some((candidate) => candidate.date === value)) onSelectDate(value);
  }
  return <section className={styles.inspector} aria-labelledby="soil-inspector-heading">
    <div className={styles.inspectorHeading}><div><h3 id="soil-inspector-heading">One day, at five depths</h3></div><div className={styles.dateControls}><label htmlFor="soil-inspection-date">Day<input id="soil-inspection-date" type="date" value={day.date} min={days[0].date} max={days.at(-1).date} onInput={selectDate} onChange={selectDate} /></label><div className={styles.dayArrows}><button type="button" aria-label="The day before" disabled={selectedIndex === 0} onClick={() => onSelectDate(days[selectedIndex - 1].date)}>←</button><button type="button" aria-label="The day after" disabled={selectedIndex === days.length - 1} onClick={() => onSelectDate(days[selectedIndex + 1].date)}>→</button></div></div></div>
    <div className={styles.profileGrid}>
      <figure className={styles.profile}>
        <div className={styles.profileScroll} role="region" aria-label="One day at five depths; scroll sideways to see all" tabIndex={0}>
          <svg viewBox="0 0 380 402" role="img" aria-labelledby="soil-profile-title soil-profile-description">
            <title id="soil-profile-title">{`${variableLabel(variable)} at five depths on ${dateLabel(day.date)}`}</title>
            <desc id="soil-profile-description">One dot for each depth: 2, 4, 8, 20 and 40 inches. Nothing is guessed between them. A depth with no reading has no dot.</desc>
            <text x="9" y="18" className={styles.profileLabel}>Depth</text>
            <text x="324" y="18" textAnchor="end" className={styles.profileLabel}>{unit(variable)}</text>
            {domain.ticks.map((tick) => <g key={tick}><line x1={x(tick)} x2={x(tick)} y1={35} y2={335} className={styles.profileGridLine} /><text x={x(tick)} y={365} textAnchor="middle" className={styles.profileLabel}>{number(tick)}</text></g>)}
            {DEPTHS.map((value, index) => <g key={value}>
              <line x1={60} x2={332} y1={y(value)} y2={y(value)} className={styles.profileDepthLine} />
              <text x={49} y={y(value) + 4} textAnchor="end" className={styles.profileLabel}>{INCHES[value]} in</text>
              {Number.isFinite(day[variable][index].value) ? <circle cx={x(inWords(variable, day[variable][index].value))} cy={y(value)} r={depth === value ? 6 : 4} fill={COLORS[index]} stroke={depth === value ? "#f4efdf" : "none"} strokeWidth={1.5} /> : <text x={195} y={y(value) + 4} textAnchor="middle" className={styles.profileGap}>No reading</text>}
            </g>)}
          </svg>
        </div>
        <figcaption>Five depths. The soil between them is not measured here.</figcaption>
      </figure>
      <div className={styles.profileReadings} aria-live="polite" aria-atomic="true"><div className={styles.inspectedDate}><time dateTime={day.date}>{dateLabel(day.date)}</time><span>Midnight to midnight, standard time</span></div><div className={styles.tableScroll} role="region" aria-label="The day’s readings at each depth; scroll sideways to see all" tabIndex={0}><table className={styles.dayTable}><caption>Each figure is the average of that day.</caption><thead><tr><th scope="col">Depth</th><th scope="col">Water in the soil</th><th scope="col">Temperature</th></tr></thead><tbody>{DEPTHS.map((value, index) => <tr key={value} data-selected={depth === value}><th scope="row"><button type="button" onClick={() => onSelectDepth(value)} aria-pressed={depth === value} style={{ "--depth-color": COLORS[index] }}><i />{down(value)}</button></th>{["moisture", "temperature"].map((measure) => <td key={measure} data-state={day[measure][index].state}><strong>{readingWords(day[measure][index], measure)}</strong></td>)}</tr>)}</tbody></table></div><p className={styles.versionNote}>Nothing is filled in between days or depths.</p></div>
    </div>
  </section>;
}

export function SoilCoverage({ analysis, variable, depth, onSelectDepth }) {
  return <section className={styles.coverage} aria-labelledby="soil-coverage-heading"><div className={styles.sectionHeader}><div><h3 id="soil-coverage-heading">How many days have a reading?</h3><p>Some depths have far fewer than others. Choose a row to see that depth.</p></div><span className={styles.tableUnit}>{unit(variable)}</span></div><div className={styles.tableScroll} role="region" aria-label="Days with a reading at each depth; scroll sideways to see all" tabIndex={0}><table className={styles.coverageTable}><caption>{variableLabel(variable)} · {analysis.expected} days in all.</caption><thead><tr><th scope="col">Depth</th><th scope="col">Days with a reading</th><th scope="col">Days without</th><th scope="col">The middle day</th><th scope="col">Lowest to highest</th><th scope="col">Days averaging freezing or colder</th></tr></thead><tbody>{analysis.depths.map((row) => <tr key={row.depthCm} data-selected={depth === row.depthCm}><th scope="row"><button type="button" aria-pressed={depth === row.depthCm} onClick={() => onSelectDepth(row.depthCm)}>{down(row.depthCm)}<span aria-hidden="true">↗</span></button></th><td>{row.valid}/{analysis.expected}</td><td>{row.missing}</td><td>{number(inWords(variable, row.median), digits(variable))}</td><td>{number(inWords(variable, row.min), digits(variable))} – {number(inWords(variable, row.max), digits(variable))}</td><td>{row.temperatureValid ? row.meanColdDays : "—"}<small>{row.temperatureValid}/{analysis.expected} days with a temperature</small></td></tr>)}</tbody></table></div><p className={styles.coverageNote}>A day that averaged above freezing can still have frozen for a few hours. A missing reading does not mean that the soil was frozen.</p></section>;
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

export function SoilPairMonths({ months, year, signed }) {
  const limit = Math.max(0, ...months.map(row => Math.abs(row.medianDifference ?? 0)));
  return <section className={styles.pairMonths} aria-labelledby="soil-months-heading">
    <h3 id="soil-months-heading">Monthly differences in {year}</h3>
    <p>Each month counts only the days both stations reported.{limit > 0 && <> The bars run left or right from zero, from {signed(-limit)} to {signed(limit)}.</>}</p>
    <table className={styles.pairMonthTable} aria-labelledby="soil-months-heading">
      <thead><tr><th scope="col">Month</th><th scope="col">Days both reported</th><th scope="col">The middle day’s difference</th></tr></thead>
      <tbody>{months.map(row => <tr key={row.month}>
        <th scope="row">{MONTHS[row.month - 1]}</th>
        <td>{row.pairedDays} / {row.expectedDays}</td>
        <td>{signed(row.medianDifference)}{limit > 0 && row.medianDifference !== null &&
          <span className={styles.pairBarTrack} aria-hidden="true">
            <i data-positive={row.medianDifference > 0} style={{ width: `${50 * Math.abs(row.medianDifference) / limit}%` }} />
          </span>}
        </td>
      </tr>)}</tbody>
    </table>
    <p className={styles.coverageNote}>A dash marks a month when they never both reported.</p>
  </section>;
}

export function SoilStationPairs({ analysis, primarySnapshot, descriptor, other, selection, citation, replayNotice = "", onUseCurrent, onReady, reportRef }) {
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const [exportError, setExportError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    loadSoilSnapshot(other, { signal: controller.signal }).then((snapshot) => {
      if (!controller.signal.aborted) setResult({ stationId: other.id, sourceSha256: other.sha256, snapshot });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ stationId: other.id, sourceSha256: other.sha256, error: true });
    });
    return () => controller.abort();
  }, [other, retry]);
  const current = result?.stationId === other.id && result.sourceSha256 === other.sha256 ? result : null;
  const comparison = useMemo(() => current?.snapshot ? compareSoilStations(analysis, current.snapshot) : null, [analysis, current]);
  useEffect(() => { if (comparison) onReady?.(); }, [comparison, onReady]);
  const { depth, variable, year, month } = analysis.settings;
  const format = (value) => Number.isFinite(value) ? amount(variable, value) : "—";
  const signed = (value) => Number.isFinite(value) ? `${value > 0 ? "+" : ""}${number(gap(variable, value), 1)}${variable === "temperature" ? "°F" : " points"}` : "—";

  if (!current) return <p role="status">Loading {other.name}…</p>;
  if (current.error) return <><p role="alert">The records of {other.name} could not be loaded.</p><button type="button" onClick={() => {
    setResult(null);
    setRetry(value => value + 1);
  }}>Try again</button></>;

  const day = comparison.days.find((entry) => entry.date === selection.date);
  const direction = descriptor.name + " minus " + other.name;
  const currentSelection = { ...selection, station: descriptor.id, compare: true, reportStudy: "pairs", primarySnapshot: descriptor.sha256, otherSnapshot: other.sha256 };
  function download() {
    try {
      const receipt = soilPairReceipt(primarySnapshot, descriptor, current.snapshot, other, currentSelection, citation);
      downloadText(JSON.stringify(receipt, null, 2) + "\n", "application/json",
        ["kfm-soil-pairs", descriptor.id, other.id, year, month || "all", variable, depth + "cm"].join("-") + ".json");
      setExportError(false);
    } catch {
      setExportError(true);
    }
  }
  return <section id="soil-paired-report" className={styles.pairedComparison} tabIndex={-1} ref={reportRef} aria-label="Two stations, day by day">
    <h3>The same days, at the same depth</h3>
    {replayNotice&&<div className={styles.replayNotice} role="status"><p>{replayNotice} You are looking at today’s records. Choose the button to use them in a report.</p><button type="button" onClick={onUseCurrent}>Use today’s records</button></div>}
    <p>{variableLabel(variable)}, {down(depth)} down. Both stations reported on <strong>{comparison.pairedDays} of {comparison.expectedDays} days</strong>.</p>
    <dl className={styles.pairMetrics}>
      <div><dt>{descriptor.name}, the middle day</dt><dd>{format(comparison.primaryMedian)}</dd></div>
      <div><dt>{other.name}, the middle day</dt><dd>{format(comparison.otherMedian)}</dd></div>
      <div><dt>The middle day’s difference</dt><dd>{signed(comparison.medianDifference)}</dd></div>
    </dl>
    <p>All three figures use the same days. The difference is <strong>{direction}</strong>, worked out day by day, so it is not one middle day taken from the other.</p>
    <a className={styles.pairedJump} href="#soil-paired-report-actions">Report this comparison ↓</a>
    {!month && <SoilPairMonths months={comparison.months} year={year} signed={signed} />}
    {day && <div className={styles.pairDate}>
      <h3>{dateLabel(day.date)}</h3>
      <dl className={styles.pairMetrics}>
        <div><dt>{descriptor.name}</dt><dd>{readingWords(day.primary, variable)}</dd></div>
        <div><dt>{other.name}</dt><dd>{readingWords(day.other, variable)}</dd></div>
        <div><dt>Daily difference</dt><dd>{day.difference === null ? "No reading at one of them" : signed(day.difference)}</dd></div>
      </dl>
    </div>}
    <button type="button" onClick={download}>Download both stations (JSON)</button>
    <p className={styles.coverageNote}>The file has the readings and settings you see now.</p>
    {exportError && <p role="alert" className={styles.errorText}>The comparison download could not be created.</p>}
    <div className={styles.pairedReport} role="group" aria-label="Paired station report actions">
      <GuidedReportActions id="soil-paired-report-actions" ready={!replayNotice} capture={()=>soilPairGuideReport(primarySnapshot,descriptor,current.snapshot,other,citation,currentSelection)} small label="Report the paired stations" description={`Capture ${direction}, the dates, the depth, the days with readings and the sources.`}/>
    </div>
  </section>;
}

export default function SoilProfile({ manifest }) {
  const search = useSyncExternalStore(subscribeLocation, locationSearch, serverSearch);
  const asked = useMemo(() => soilSelection(manifest, search), [manifest, search]), wanted = soilAsked(asked, search);
  const descriptor = manifest.stations.find((station) => station.id === asked.station);
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const requestId = useRef(0);
  const [recordsPage, setRecordsPage] = useState({ key: "", page: 0 });
  const [shareStatus, setShareStatus] = useState("");
  const [shareFallback, setShareFallback] = useState("");
  const [exportError, setExportError] = useState("");
  const shareId = useRef(0);
  const [replayHold, setReplayHold] = useState("");
  const pairedReportRef = useRef(null), pairedEntryRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const id = ++requestId.current;
    loadSoilSnapshot(descriptor, { signal: controller.signal }).then((snapshot) => {
      if (!controller.signal.aborted && requestId.current === id) setResult({ stationId: descriptor.id, sourceSha256: descriptor.sha256, snapshot, error: "" });
    }).catch((error) => {
      if (!controller.signal.aborted && requestId.current === id) setResult({ stationId: descriptor.id, sourceSha256: descriptor.sha256, snapshot: null, error: error instanceof Error ? error.message : "The station’s records could not be read." });
    });
    return () => controller.abort();
  }, [descriptor, retry]);

  const currentResult = result?.stationId === asked.station && result.sourceSha256 === descriptor.sha256 ? result : null;
  const snapshot = currentResult?.snapshot ?? null;
  const analysis = useMemo(() => {
    if (!snapshot) return null;
    const settings = { year: asked.year, month: asked.month, depth: asked.depth, variable: asked.variable }, first = analyseSoil(snapshot, settings);
    return wanted.depth ? first : analyseSoil(snapshot, { ...settings, depth: deepestRead(first) });
  }, [snapshot, asked.year, asked.month, asked.depth, asked.variable, wanted.depth]);
  // Without a day or a depth in the address, the picture, the detail, the links and the report all use these.
  const standout = useMemo(() => analysis && standoutDay(analysis), [analysis]);
  const selection = useMemo(() => ({ ...asked, ...(analysis ? { depth: analysis.settings.depth } : {}), ...(!wanted.date && standout ? { date: standout } : {}) }), [asked, analysis, standout, wanted.date]);
  const days = analysis?.days ?? [];
  const selectedIndex = Math.max(0, days.findIndex((day) => day.date === selection.date));
  const analysisKey = `${selection.station}:${selection.year}:${selection.month}`;
  const pageCount = Math.ceil(days.length / PAGE_SIZE);
  const currentPage = recordsPage.key === analysisKey ? Math.min(recordsPage.page, Math.max(0, pageCount - 1)) : 0;
  const pageDays = days.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const loading = !currentResult;
  const periodLabel = `${selection.month ? `${MONTHS[selection.month - 1]} ` : ""}${selection.year}`;
  const otherStation = manifest.stations.find((station) => station.id !== descriptor.id);
  const routeNotice = soilReplayNotice(search, descriptor, otherStation);
  const replayNotice = routeNotice || replayHold;
  useEffect(() => {
    const reset = () => { pairedEntryRef.current = false; setReplayHold(""); };
    window.addEventListener("popstate", reset);
    return () => window.removeEventListener("popstate", reset);
  }, []);
  useEffect(() => { if (selection.reportStudy !== "pairs") pairedEntryRef.current = false; }, [selection.reportStudy]);

  function revealPairedReport() {
    if (selection.reportStudy !== "pairs" || !selection.compare || pairedEntryRef.current || !pairedReportRef.current) return;
    pairedEntryRef.current = true;
    pairedReportRef.current.focus({ preventScroll: true });
    pairedReportRef.current.scrollIntoView({ block: "start", behavior: "instant" });
  }

  function updateSelection(patch, acceptCurrent = false) {
    if (acceptCurrent) setReplayHold("");
    else if (routeNotice) setReplayHold(routeNotice);
    const next = soilSelection(manifest, new URL(soilLink(window.location.href, { ...asked, ...patch })).search);
    if (next.station !== selection.station) setResult(null);
    shareId.current += 1;
    setShareStatus("");
    setShareFallback("");
    setExportError("");
    const link = new URL(soilLink(window.location.href, next));
    // A day or depth nobody chose stays out of the address, so another station or year starts on its own.
    if (!("depth" in patch || wanted.depth)) link.searchParams.delete("depth");
    if (!("date" in patch || (wanted.date && !["station", "year", "month"].some((key) => key in patch)))) link.searchParams.delete("date");
    window.history.replaceState(window.history.state, "", link.toString());
    window.dispatchEvent(new Event(LOCATION_EVENT));
  }

  async function copyLink() {
    const link = soilLink(window.location.href, selection);
    const id = ++shareId.current;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(link);
      if (id === shareId.current) {
        setShareStatus(selection.compare ? "Comparison link copied, including the inspected date." : "Analysis link copied, including the inspected date.");
        setShareFallback("");
      }
    } catch {
      if (id === shareId.current) { setShareFallback(link); setShareStatus("Select and copy the analysis link below."); }
    }
  }

  function exportAnalysis(kind) {
    if (!analysis || !snapshot || !days.length) return;
    try {
      const filename = `kfm-soil-${selection.station}-${selection.year}${selection.month ? `-${String(selection.month).padStart(2, "0")}` : ""}`;
      if (kind === "csv") downloadText(soilCsv(analysis, manifest.citation), "text/csv;charset=utf-8", `${filename}.csv`);
      else downloadText(`${JSON.stringify({ ...soilReceipt(analysis, descriptor, manifest.citation), selectedDate: days[selectedIndex]?.date ?? null }, null, 2)}\n`, "application/json", `${filename}-receipt.json`);
      setExportError("");
    } catch {
      setExportError("This browser could not create the download. Try again or open the original NOAA sources below.");
    }
  }

  const top = analysis?.depths[0], deep = analysis?.depths.find((row) => row.depthCm === analysis.settings.depth), wet = selection.variable === "moisture", place = `${descriptor.name.replace(/ \d+ \w+$/, "")}`;
  const picture = useMemo(() => {
    if (!analysis?.days.length) return null;
    const { variable, depth } = analysis.settings, shown = [...new Set([5, depth])], values = analysis.days.flatMap((day) => shown.map((at) => inWords(variable, day[variable][DEPTHS.indexOf(at)].value)).filter(Number.isFinite));
    const bar = (value) => !Number.isFinite(value) ? null : variable === "moisture" ? [[0, value, WATER]] : value >= 32 ? [[32, value, HOT]] : [[value, 32, COLD]];
    const high = Math.max(...values, variable === "moisture" ? 40 : 90), max = Math.ceil(high / 10) * 10 + (variable === "moisture" ? 0 : 5), low = variable === "moisture" ? 0 : Math.min(25, Math.floor(Math.min(...values, 32) / 5) * 5 - 2);
    return { dates: analysis.days.map((day) => day.date), min: low, max, shown, lines: variable === "moisture" ? [{ at: 20, label: "20% water" }] : [{ at: 32, label: "32°F, freezing" }],
      rows: shown.map((at) => ({ name: `${down(at)} down`, items: analysis.days.map((day) => bar(inWords(variable, day[variable][DEPTHS.indexOf(at)].value))) })) };
  }, [analysis]);
  const say = (day) => `${dateLabel(day.date, true)}, ${day.date.slice(0, 4)}: ${picture.shown.map((at) => { const reading = day[selection.variable][DEPTHS.indexOf(at)]; return `${reading.state === "reported" ? `${number(inWords(selection.variable, reading.value))}${unit(selection.variable)}` : "no reading"} at ${INCHES[at]} in`; }).join(", ")}`;
  const span = (row) => `${number(inWords(selection.variable, row.min))}${unit(selection.variable)} to ${number(inWords(selection.variable, row.max))}${unit(selection.variable)}`;
  return <main className={styles.page}><div className={styles.frame}>
    <LabOpening question={wet ? "How wet is the soil, and how deep?" : "How deep does the cold go?"} busy={loading}>
      <LabPicture note={picture && (wet ? "One bar is one day. Taller means wetter." : "One bar is one day, up or down from freezing.")}>
          {loading && <div className={styles.loadState} role="status"><span className={styles.statusMark}>…</span><div><h3>Loading {descriptor.name}</h3><p>Loading the station’s records.</p></div></div>}
          {currentResult?.error && <div className={styles.loadState} role="alert"><span className={styles.statusMark}>!</span><div><h3>The station’s records could not be loaded.</h3><p>{currentResult.error}</p><button type="button" onClick={() => { setResult(null); setRetry((value) => value + 1); }}>Try again</button></div></div>}
          {picture && <RowsOverTime key={`${analysisKey}:${selection.variable}:${selection.depth}`} dates={picture.dates} rows={picture.rows} min={picture.min} max={picture.max} lines={picture.lines} chosen={selectedIndex} name={`${variableLabel(selection.variable)} at ${place}, each day of ${periodLabel}`} tell={(at) => say(days[at])} onPick={(at) => updateSelection({ date: days[at].date })} />}
      </LabPicture>
      <LabSay>{!analysis ? `${place}, ${periodLabel}.` : !top.valid && !deep.valid ? `${place} has no readings for ${periodLabel}.` : <>At {place} in {periodLabel}, {wet ? "water was" : "the soil was"} {top.valid > 0 && <><strong>{span(top)}</strong>{wet && " of the soil"}, {down(5)} down</>}{deep !== top && (deep.valid ? <>{top.valid > 0 && ", and "}<strong>{span(deep)}</strong> at {down(deep.depthCm)}</> : <>. There are no readings {down(deep.depthCm)} down</>)}.</>}</LabSay>
      <LabControls>
        <label>Soil station<select value={selection.station} onChange={(event) => updateSelection({ station: event.target.value })}>{manifest.stations.map((station) => <option key={station.id} value={station.id}>{station.name.replace(/ \d+ \w+$/, "")}</option>)}</select></label>
        <label>Year<select value={selection.year} onChange={(event) => updateSelection({ year: Number(event.target.value) })}>{[2025, 2024, 2023, 2022, 2021, 2020].map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
      </LabControls>
      <LabMore>
        <label>Show<select value={selection.variable} onChange={(event) => updateSelection({ variable: event.target.value })}><option value="moisture">Water in the soil</option><option value="temperature">Soil temperature</option></select></label>
        <label>Months<select value={selection.month} onChange={(event) => updateSelection({ month: Number(event.target.value) })}><option value={0}>Full year</option>{MONTHS.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label>
        <label>Depth beside the top one<select value={selection.depth} onChange={(event) => updateSelection({ depth: Number(event.target.value) })}>{DEPTHS.map((depth) => <option key={depth} value={depth}>{down(depth)}</option>)}</select></label>
      </LabMore>
    </LabOpening>

    <LabPart title="All five depths" hint="The year as lines, and one day up close" asked={/[?&](?:date|depth)=/}>{analysis && <section className={styles.analysis} aria-label={`${place}, ${periodLabel}`}>
      <SoilPlot analysis={analysis} variable={selection.variable} depth={selection.depth} selectedIndex={selectedIndex} onSelectDepth={(depth) => updateSelection({ depth })} />
      <SoilMetrics analysis={analysis} variable={selection.variable} depth={selection.depth} />
      <SoilDayInspector days={days} selectedIndex={selectedIndex} variable={selection.variable} depth={selection.depth} onSelectDate={(date) => updateSelection({ date })} onSelectDepth={(depth) => updateSelection({ depth })} />
    </section>}</LabPart>
    <LabPart title="How many days have a reading" hint="At each depth">{analysis && <SoilCoverage analysis={analysis} variable={selection.variable} depth={selection.depth} onSelectDepth={(depth) => updateSelection({ depth })} />}</LabPart>
    {replayNotice&&(!analysis||!selection.compare)&&<p className={styles.replayNotice} role="status">{replayNotice} Open the comparison to use today’s records.</p>}
    {otherStation && <LabPart title="Two stations side by side" hint="The same days, at the same depth" asked={/[?&]compare=1/} onToggle={(open) => { if (open !== selection.compare) updateSelection({ compare: open, ...(open && !wanted.depth ? { depth: 20 } : {}) }); }}>
      <div className={styles.stationPairs}>
        <p>The two stations keep the same hours. Their soils differ, and that alone can make one read wetter.</p>
        {selection.compare && (analysis
          ? <SoilStationPairs key={otherStation.id} analysis={analysis} primarySnapshot={snapshot} descriptor={descriptor} other={otherStation} selection={selection} citation={manifest.citation} replayNotice={replayNotice} reportRef={pairedReportRef} onReady={revealPairedReport} onUseCurrent={()=>updateSelection({compare:true,reportStudy:"pairs",primarySnapshot:descriptor.sha256,otherSnapshot:otherStation.sha256},true)} />
          : <p role="status">{loading ? "Loading the station’s records…" : "Load the selected station to compare readings."}</p>)}
      </div>
    </LabPart>}
    <LabPart title="Sources and method"><section className={styles.evidence} id="soil-evidence" aria-label="Sources and method">
      <p>{descriptor.name}, NOAA station {descriptor.id}. The page shows inches, °F and percent. The files, and the rows below, use centimeters, °C and cubic meters of water in a cubic meter of soil.</p>
      <div className={styles.evidenceGrid}><div><h3>Where the station is</h3><dl className={styles.sourceFacts}><div><dt>Station</dt><dd>{descriptor.name} · WBAN {descriptor.id}</dd></div><div><dt>Coordinates</dt><dd>{number(descriptor.latitude, 2)}°, {number(descriptor.longitude, 2)}°</dd></div><div><dt>Provider</dt><dd>{manifest.provider}</dd></div><div><dt>Years covered</dt><dd>{manifest.period.from} through {manifest.period.to}</dd></div><div><dt>Observation day</dt><dd>Local standard time · UTC−6 all year</dd></div><div><dt>Measurement depths</dt><dd>5, 10, 20, 50 and 100 cm</dd></div></dl></div><div className={styles.limitations}><h3>What these readings can say</h3><p>Daily averages come from hourly sensors at five separate depths. These are station observations, not a county average, a satellite pixel or a continuous 0–100 cm water profile.</p><p>NOAA may suppress moisture observations near freezing. Missing data alone does not identify the cause. A daily mean at or below 0 °C does not count every brief freeze.</p><p>Differences between depths or stations can reflect soil and site conditions. Curves alone do not establish infiltration or rainfall effects. Six years do not establish a climate normal.</p></div></div>
      <details className={styles.methods}><summary>Measurement rules, original files & integrity</summary><div className={styles.methodsBody}><p>Moisture is how much of the soil is water, in m³/m³. Temperature is in °C. Readings outside 0–1 m³/m³ or −50–60 °C are left out. Gaps between dates or depths are not filled in.</p><p>The mean ≤ 0 °C count uses valid daily mean temperature at the chosen depth, with a separate denominator from moisture. It is not a duration of frozen soil. NOAA local standard dates remain UTC−6 throughout the year, without daylight saving adjustment.</p><p>The station’s equipment changed over the years, and that can shift the readings. NOAA’s notes say when.</p><p>{manifest.citation}</p><div className={styles.documentationLinks}><a href="https://doi.org/10.1175/JHM-D-12-0146.1" target="_blank" rel="noreferrer">Soil moisture & temperature measurement paper ↗</a><a href="https://doi.org/10.1175/BAMS-D-12-00170.1" target="_blank" rel="noreferrer">USCRN network reference ↗</a><a href={manifest.documentation} target="_blank" rel="noreferrer">Daily observations format & measurement definitions ↗</a>{manifest.headerSource?.url && <a href={manifest.headerSource.url} target="_blank" rel="noreferrer">NOAA field headers ↗</a>}</div><dl className={styles.hashes}><div><dt>This station’s file · file check</dt><dd><a href={descriptor.url}>Open verified display file ↗</a><code>{descriptor.sha256}</code></dd></div></dl><div className={styles.tableScroll} role="region" aria-label="Yearly NOAA files; scroll sideways to see all" tabIndex={0}><table className={styles.sourceTable}><caption>Original files for {descriptor.name}. Provider URLs may now serve revised bytes.</caption><thead><tr><th scope="col">Year / source</th><th scope="col">Captured</th><th scope="col">Bytes / SHA-256</th></tr></thead><tbody>{descriptor.sources.map((source) => <tr key={source.year}><th scope="row"><a href={source.url} target="_blank" rel="noreferrer">{source.year} NOAA daily file ↗</a></th><td><time dateTime={source.capturedAt}>{captureLabel(source.capturedAt)}</time>{source.lastModified && <small>Last-Modified: {source.lastModified}</small>}</td><td>{number(source.bytes)} bytes<code>{source.sha256}</code></td></tr>)}</tbody></table></div><p className={styles.integrityNote}>We work out these file checks ourselves; they are not a signature from NOAA. The file is checked before it is shown.</p></div></details>
      {analysis && <details className={styles.records}><summary>The file rows, day by day<span>All five depths, as recorded</span></summary><div className={styles.recordsBody}><p>A missing reading is shown as missing, never as zero. Impossible readings are left out. The spreadsheet file has every depth and date.</p><div className={styles.tableScroll} role="region" aria-label="Daily soil source records, horizontally scrollable" tabIndex={0}><table className={styles.recordsTable}><caption>{descriptor.name} · {periodLabel} · {variableLabel(selection.variable)} · page {pageCount ? currentPage + 1 : 0} of {pageCount}</caption><thead><tr><th scope="col">Observation date</th>{DEPTHS.map((depth) => <th key={depth} scope="col">{depth} cm · {selection.variable === "temperature" ? "°C" : "m³/m³"}</th>)}<th scope="col">Version</th></tr></thead><tbody>{pageDays.map((day) => <tr key={day.date}><th scope="row"><time dateTime={day.date}>{day.date}</time></th>{day[selection.variable].map((reading, index) => <td key={DEPTHS[index]} data-state={reading.state}>{soilReadingLabel(reading, selection.variable)}<small>Raw {reading.raw ?? "absent"} · {reading.state}</small></td>)}<td>{day.version ?? "—"}</td></tr>)}</tbody></table></div><div className={styles.pagination}><button type="button" disabled={currentPage === 0} onClick={() => setRecordsPage({ key: analysisKey, page: currentPage - 1 })}>← Previous</button><span>{days.length ? `${currentPage * PAGE_SIZE + 1}–${Math.min((currentPage + 1) * PAGE_SIZE, days.length)} of ${days.length} dates` : "No dates"}</span><button type="button" disabled={currentPage + 1 >= pageCount} onClick={() => setRecordsPage({ key: analysisKey, page: currentPage + 1 })}>Next →</button></div></div></details>}
    </section></LabPart>
    <LabEnd>
      <GuidedReportActions small ready={Boolean(analysis&&days.length)} capture={()=>soilGuideReport(analysis,descriptor,manifest.citation,selection)} label="Report the primary station" description="Adds the first station, the period and the figures for each depth."/>
      <button type="button" disabled={!analysis || !days.length} onClick={() => exportAnalysis("csv")}>Download daily CSV ↓</button>
      <button type="button" disabled={!analysis || !days.length} onClick={() => exportAnalysis("receipt")}>Download the details (JSON)</button>
      <a href={manifest.documentation} target="_blank" rel="noreferrer">NOAA documentation ↗</a>
      <button type="button" onClick={copyLink}>Copy analysis link ↗</button>
      <LabEndMore title="Save or reopen"><NativeScienceNotebook workspace="soil" selection={selection} ready={Boolean(snapshot && currentResult?.sourceSha256 === descriptor.sha256)} verifiedBindings={{[`soil-${descriptor.id}`]:currentResult?.sourceSha256}} title={`${descriptor.name} · ${selection.depth} cm · ${selection.year}`} /></LabEndMore>
      <LabEndMore title="Related labs"><nav className={styles.documentationLinks} aria-label="Related labs"><Link href="/labs/heat-and-rain">Heat and rain</Link><Link href="/labs/county-drought">County drought</Link><Link href="/labs/sunlight-and-sky">Sunlight and sky</Link><Link href="/observatory/sources">Where the records come from</Link><Link href="/science">All labs</Link></nav></LabEndMore>
      <ScienceNav active="soil" selection={selection} sourceHref="#soil-evidence" sourceLabel="Sources and method" />
      {exportError && <p role="alert" className={styles.errorText}>{exportError}</p>}
      {(shareStatus || shareFallback) && <div><p className={styles.shareStatus} role="status">{shareStatus}</p>{shareFallback && <label className={styles.shareFallback}>Analysis link<input type="text" readOnly value={shareFallback} onFocus={(event) => event.target.select()} /></label>}</div>}
    </LabEnd>
  </div></main>;
}
