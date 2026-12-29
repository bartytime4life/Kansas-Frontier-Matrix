"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import ScienceNav from "../science-nav";
import NativeScienceNotebook from "../../labs/NativeScienceNotebook.jsx";
import { buildScienceComparison } from "./comparison-model.mjs";
import { COMPARISON_PLACES } from "./comparison-places.mjs";
import { comparisonCsv, comparisonExportFilename, comparisonJson } from "./comparison-report.mjs";
import { comparisonLabPath, comparisonPath, comparisonSelection, comparisonYears } from "./comparison-selection.mjs";
import { loadComparisonInputs, type CountySnapshots } from "./comparison-snapshots";
import ComparisonView, { CoverageOverview } from "./comparison-view";
import Fold from "../../compare/fold";
import compare from "../../compare/compare.module.css";
import styles from "./comparison.module.css";

const LOCATION_EVENT = "kfm-science-comparison-selection";

function subscribeLocation(callback: () => void) {
  window.addEventListener("popstate", callback);
  window.addEventListener(LOCATION_EVENT, callback);
  return () => {
    window.removeEventListener("popstate", callback);
    window.removeEventListener(LOCATION_EVENT, callback);
  };
}

const clientSearch = () => window.location.search;
const serverSearch = () => "";

type InputState = { attempt: number; inputs: Awaited<ReturnType<typeof loadComparisonInputs>> | null };
const detailedLabs = [
  ["climate", "Heat & Rain Lab"], ["drought", "County Drought Lab"],
  ["air", "Daily Air Quality Lab"], ["sunlight", "Sunlight & Sky Lab"],
];

function downloadText(value: string, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  try {
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export default function ScienceComparison() {
  const search = useSyncExternalStore(subscribeLocation, clientSearch, serverSearch);
  const { year, compareYear, place } = comparisonSelection(search);
  const [attempt, setAttempt] = useState(0);
  const [results, setResults] = useState<Partial<Record<string, InputState>>>({});
  const sharedCounties = useRef<CountySnapshots | undefined>(undefined);
  const [feedback, setFeedback] = useState<{ path: string; message: string; link?: string } | null>(null);
  const path = comparisonPath({ year, compareYear, place });
  const result = results[place];
  const inputs = result?.inputs ?? (result?.attempt === attempt ? null : undefined);

  useEffect(() => {
    if (inputs !== undefined || comparisonSelection(clientSearch()).place !== place) return;
    const controller = new AbortController();
    loadComparisonInputs(place, controller.signal, sharedCounties.current).then(loaded => {
      if (controller.signal.aborted) return;
      const { drought, air } = loaded.snapshots;
      sharedCounties.current = { drought, air };
      setResults(previous => ({ ...previous, [place]: { attempt, inputs: loaded } }));
    }).catch(() => {
      if (controller.signal.aborted) return;
      controller.abort();
      setResults(previous => ({ ...previous, [place]: { attempt, inputs: null } }));
    });
    return () => controller.abort();
  }, [attempt, inputs, place]);

  const report = useMemo(() => {
    if (!inputs) return null;
    try {
      return buildScienceComparison(inputs.snapshots, { year, compareYear, place }, inputs.evidence);
    } catch {
      return null;
    }
  }, [inputs, year, compareYear, place]);
  const failed = inputs !== undefined && !report;
  const message = feedback?.path === path ? feedback : null;

  function setSelection(nextYear: number, otherYear: number, nextPlace = place) {
    const nextPath = comparisonPath({ year: nextYear, compareYear: otherYear, place: nextPlace });
    if (nextPath === path) return;
    window.history.pushState(null, "", nextPath);
    window.dispatchEvent(new Event(LOCATION_EVENT));
    setFeedback(null);
  }

  function retry() {
    sharedCounties.current = undefined;
    setResults(previous => ({ ...previous, [place]: undefined }));
    setAttempt(value => value + 1);
  }

  async function copyLink() {
    const link = new URL(path, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(link);
      setFeedback({ path, message: "Link copied." });
    } catch {
      setFeedback({ path, message: "Copy the link below.", link });
    }
  }

  function exportReport(format: "csv" | "json") {
    if (!report) return;
    try {
      if (format === "csv") downloadText(comparisonCsv(report), "text/csv;charset=utf-8", comparisonExportFilename(report, format));
      else downloadText(comparisonJson(report), "application/json", comparisonExportFilename(report, format));
      setFeedback({ path, message: "Downloaded." });
    } catch {
      setFeedback({ path, message: "This browser could not prepare the download. Try again or print the report." });
    }
  }

  const areaName = COMPARISON_PLACES.find(item => item.id === place)?.name;
  return <div className={styles.page}>
    <section className={compare.pick} aria-label="Comparison settings">
      <label><span><i data-side="a" />First year</span><select value={year} onChange={event => {
        const next = Number(event.target.value);
        setSelection(next, next === compareYear ? year : compareYear);
      }}>{comparisonYears.map(option => <option key={option}>{option}</option>)}</select></label>
      <label><span><i data-side="b" />Second year</span><select value={compareYear} onChange={event => {
        const next = Number(event.target.value);
        setSelection(next === year ? compareYear : year, next);
      }}>{comparisonYears.map(option => <option key={option}>{option}</option>)}</select></label>
      <label><span>Where</span><select value={place}
        onChange={event => setSelection(year, compareYear, event.target.value)}>
        {COMPARISON_PLACES.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}
      </select></label>
    </section>
    {inputs === undefined && <p className={`${styles.status} ${styles.loading}`} role="status">Loading the two years…</p>}
    <div aria-busy={inputs === undefined}>
      {failed && <div className={styles.status} role="alert"><p>The figures for this area did not load. Try again, or choose another area.</p><button type="button" onClick={retry}>Try again</button></div>}
      {report && <ComparisonView report={report} />}
    </div>
    <div className={compare.take} role="group" aria-label="Take it with you">
      <button type="button" className="kfm-main" onClick={copyLink}>Copy a link to this</button>
      <button type="button" disabled={!report} onClick={() => exportReport("csv")}>Download the figures</button>
      <button type="button" disabled={!report} onClick={() => window.print()}>Print</button>
    </div>
    {message && <div className={styles.status}><p role="status">{message.message}</p>{message.link &&
      <label className={styles.control}>Link to this comparison<input readOnly value={message.link} onFocus={event => event.currentTarget.select()} /></label>}</div>}
    <h2 className={compare.more}>More about these two years</h2>
    {report && <Fold id="comparison-days" title="Which days are missing?" about="Month by month"><CoverageOverview series={report.series} /></Fold>}
    <Fold title="Look closer at one of the four" about="Every day and its source">
      <ul className={compare.links}>
        {detailedLabs.map(([metric, title]) => {
          const href = comparisonLabPath(metric, year, place);
          return href && <li key={metric}><Link href={href}>{title}, {year}</Link></li>;
        })}
      </ul>
    </Fold>
    <Fold title="Save this on your device" keep ask={/[?&]investigation=/.test(search)}><NativeScienceNotebook workspace="comparison" selection={{year,compareYear,place}} ready={Boolean(report)} verifiedBindings={inputs ? { [`weather-${inputs.evidence?.climate?.id?.toLowerCase()}`]:inputs.evidence?.climate?.sha256, "county-drought":inputs.evidence?.drought?.snapshot?.sha256, "daily-air-quality":inputs.evidence?.air?.snapshot?.sha256, [`sunlight-${inputs.evidence?.sunlight?.id}`]:inputs.evidence?.sunlight?.sha256 } : {}} title={`${areaName} · ${year} & ${compareYear}`} /></Fold>
    <Fold id="comparison-interpretation" title="Sources and method">
      <ul>
        <li>A year with missing days can look drier or cleaner than it was. The small line under each figure says how many days it has.</li>
        <li>Rain comes from one weather station, drought and air quality from the county, and sunlight from a model of a wide area. They do not cover the same ground.</li>
        <li>Each of the four opens its own sources under “Source details”.</li>
      </ul>
      <ScienceNav active="comparison" selection={{ year, compareYear, place }} />
      <p className={compare.take}><button type="button" disabled={!report} onClick={() => exportReport("json")}>Download every figure and step</button></p>
    </Fold>
  </div>;
}
