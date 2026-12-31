'use client';

import { THING } from '../../chart-colors.mjs';
import GuidedReportActions from '../guided-report-actions.jsx';
import { riverGuideReport } from '../guided-report-model.mjs';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { downloadCSV } from '../../living-welcome/stories/story-kit.mjs';
import { useStoryBundle } from '../../living-welcome/stories/useStoryBundle.js';
import { FlowChart } from './FlowChart.jsx';
import { FLOW_SITES, buildFlowComparison, daysAtFlow, flowAtFrequency, flowPeriods, gaugeHref, watershedHref } from './flow-model.mjs';
import { createFlowReport, flowReportCsv } from './flow-report.mjs';
import styles from './river-flow.module.css';
import LabTools from '../lab-tools.jsx';
import RowsOverTime from '../rows-over-time.jsx';
import { LabControls, LabEnd, LabMore, LabOpening, LabPart, LabPicture, LabSay } from '../lab-frame.jsx';

const EMPTY = [];
const amount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });
const thresholdAmount = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 17 });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const dateLabel = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const displayDate = date => dateLabel.format(new Date(date));
const pageSize = 12;
const whole = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 });
const WATER = THING.water;

const passed = site => site.name.replace(/^.* (?:at|near) /, '');
function GaugeSelect({ label, value, other, onChange }) {
  return <label>{label}
    <select value={value} onChange={event => onChange(event.target.value)}>
      {FLOW_SITES.map(site => <option key={site.id} value={site.id} disabled={site.id === other}>{site.name}</option>)}
    </select>
  </label>;
}

function DailyRecords({ sites, comparison }) {
  const [gapsOnly, setGapsOnly] = useState(false);
  const [page, setPage] = useState(0);
  const days = gapsOnly ? comparison.days.filter(day => !day.included) : comparison.days;
  const pages = Math.ceil(days.length / pageSize);

  return <div className={styles.detailsBody}>
      <p>The average flow each day, in cubic feet a second (ft³/s). The letters are the USGS’s own marks: A means checked and approved.</p>
      <label className={styles.gaps}><input type="checkbox" checked={gapsOnly} onChange={event => { setGapsOnly(event.target.checked); setPage(0); }}/> Show only the days left out</label>
      {days.length ? <>
        <div className={styles.tableScroll} role="region" aria-label="Daily comparison data" tabIndex={0}>
          <table>
            <thead><tr><th scope="col">Date</th>{sites.map(site => <th scope="col" key={site.id}>{site.short}</th>)}<th scope="col">Included</th></tr></thead>
            <tbody>{days.slice(page * pageSize, (page + 1) * pageSize).map(day => <tr key={day.date}>
              <th scope="row">{day.date}</th>{day.readings.map(({ value, qualifiers }, index) => <td key={sites[index].id}>
                {value === null ? 'Missing' : amount.format(value)}
                {qualifiers && <small>{qualifiers}</small>}
              </td>)}<td>{day.included ? 'Yes' : 'No'}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className={styles.pagination}>
          <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
          <span role="status">Page {page + 1} of {pages}</span>
          <button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </> : <p>Both gauges reported flow on every date in this window.</p>}
  </div>;
}

export default function RiverFlow({ initial }) {
  const [settings, setSettings] = useState(initial);
  const [threshold, setThreshold] = useState(String(initial.threshold));
  const [exportError, setExportError] = useState('');
  const { state, bundle, retry, snapshotSha256 } = useStoryBundle('river-memory');
  const records = bundle?.data.records ?? EMPTY;
  const periods = useMemo(() => flowPeriods(records), [records]);
  const period = periods.find(option => option.id === settings.period) ?? periods[0];
  const { first, second, frequency, scale } = settings;
  const sites = [FLOW_SITES.find(site => site.id === first), FLOW_SITES.find(site => site.id === second)];
  const comparison = useMemo(() => bundle ? buildFlowComparison(records, period, first, second) : null, [bundle, records, period, first, second]);
  const ready = comparison?.count > 0;
  const readings = ready ? comparison.curves.map(curve => flowAtFrequency(curve, comparison.count, frequency)) : EMPTY;
  const atThreshold = ready ? comparison.curves.map(curve => daysAtFlow(curve, settings.threshold)) : EMPTY;
  const source = bundle?.data.sourceSnapshot;
  const canExport = state === 'ready' && comparison !== null;

  function update(patch) {
    const next = { ...settings, period: bundle ? period.id : settings.period, ...patch };
    setSettings(next);
    setExportError('');
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(next)) url.searchParams.set(key, String(value));
    window.history.replaceState(window.history.state, '', url);
  }

  function exportAnalysis(kind) {
    if (!canExport) return;
    try {
      const report = createFlowReport(bundle, { ...settings, period: period.id });
      const filename = `kansas-river-flow-${period.id}-${first}-${second}`;
      if (kind === 'csv') downloadCSV(`${filename}.csv`, flowReportCsv(report));
      else {
        const link = document.createElement('a');
        const url = URL.createObjectURL(new Blob([`${JSON.stringify(report.receipt, null, 2)}\n`], { type: 'application/json' }));
        try {
          link.href = url; link.download = `${filename}-receipt.json`;
          document.body.append(link); link.click();
        } finally {
          link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
      }
      setExportError('');
    } catch {
      setExportError('The download could not be created. Try again, or open the USGS source query below.');
    }
  }

  // Every day of both rivers on one scale. A day with no reading is a gap.
  const picture = useMemo(() => comparison && { dates: comparison.days.map(day => day.date), rows: [0, 1].map(index => ({ name: FLOW_SITES.find(site => site.id === [first, second][index]).name, items: comparison.days.map(day => day.readings[index].value === null ? null : [[0, day.readings[index].value, WATER]]) })), max: Math.max(1, ...comparison.days.flatMap(day => day.readings.map(reading => reading.value ?? 0))) }, [comparison, first, second]);
  const highest = useMemo(() => comparison ? comparison.days.reduce((best, day, at) => Math.max(...day.readings.map(reading => reading.value ?? -1)) > best.value ? { at, value: Math.max(...day.readings.map(reading => reading.value ?? -1)) } : best, { at: 0, value: -1 }) : null, [comparison]);
  const step = picture ? [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000].findLast(value => value <= picture.max * 0.8) ?? 1 : 1;
  const tell = at => `${displayDate(comparison.days[at].date)}: ${comparison.days[at].readings.map((reading, index) => `${sites[index].short.split(' ').slice(0, sites[index].short.startsWith('Big') ? 2 : 1).join(' ')} ${reading.value === null ? 'no reading' : whole.format(reading.value)}`).join(' · ')}`;
  const middle = ready ? comparison.curves.map(curve => flowAtFrequency(curve, comparison.count, 50).value) : null, periodName = period.id === 'baseline' ? 'from 2020 to 2025' : `in ${period.label}`;
  const asked = initial.frequency !== 50 || initial.threshold !== 1000 || initial.scale !== 'linear';

  return <main className={styles.page}>
    <div className={styles.frame}>
      <LabOpening question="How much water do these rivers carry?" busy={!comparison}>
        <LabPicture note={comparison && 'Cubic feet a second, each day, on one scale.'}>
          {picture ? <RowsOverTime key={`${first}-${second}-${period.id}`} dates={picture.dates} rows={picture.rows} max={picture.max} lines={[{ at: step, label: amount.format(step) }]} chosen={highest.at} name="Flow of both rivers, each day" tell={tell} />
            : <p className={styles.load} data-loading={state === 'loading' || undefined} role="status">{state === 'offline' || state === 'waiting'
          ? 'The river records could not be loaded. Try again, or open the gauge pages below.'
          : 'Loading daily USGS records…'} <button type="button" disabled={state === 'loading'} onClick={retry}>Try again</button></p>}
        </LabPicture>
        <LabSay>{middle ? <>On the middle day {periodName}, <strong>{whole.format(middle[0])}</strong> cubic feet of water a second passed {passed(sites[0])}, and <strong>{whole.format(middle[1])}</strong> passed {passed(sites[1])}.</> : comparison ? 'These two gauges never reported on the same day in this period. Try another period or pair.' : 'Two Kansas rivers, measured every day by the U.S. Geological Survey.'}</LabSay>
        <LabControls>
          <GaugeSelect label="First river" value={first} other={second} onChange={value => update({ first: value })}/>
          <GaugeSelect label="Second river" value={second} other={first} onChange={value => update({ second: value })}/>
        </LabControls>
        <LabMore><label>Period
            <select value={bundle ? period.id : settings.period} onChange={event => update({ period: event.target.value })} disabled={!bundle}>
              {!bundle && settings.period !== period.id && <option value={settings.period}>{settings.period}</option>}
              {periods.map(option => <option value={option.id} key={option.id}>{option.label}</option>)}
            </select>
          </label></LabMore>
      </LabOpening>

      <LabPart title="How often they run high or low" hint="Pick a share of days, or a flow" open={asked}>{comparison && <>
      {ready && <section className={styles.analysis} aria-labelledby="frequency-title">
        <div className={styles.chartIntro}>
          <div>
            <h3 id="frequency-title">What flow was reached this often?</h3>
            <p>Pick a share of days. The chart shows the flow each river reached or passed that often.</p>
          </div>
          <label>Chart scale <select value={scale} onChange={event => update({ scale: event.target.value })}>
            <option value="linear">Ordinary scale</option><option value="compressed">Stretched for low flows (steps of ten)</option>
          </select></label>
        </div>
        <div className={styles.frequency}>
          <div className={styles.frequencyButtons} aria-label="Common frequencies" role="group">
            {[['10', 'High flow'], ['50', 'Typical flow'], ['90', 'Low flow']].map(([value, label]) => <button
              key={value} type="button" aria-pressed={frequency === Number(value)}
              onClick={() => update({ frequency: Number(value) })}>{value}% <span>{label}</span></button>)}
          </div>
          <div className={styles.slider}>
            <label htmlFor="frequency">Share of days <strong>{frequency}%</strong></label>
            <input id="frequency" type="range" min="1" max="100" value={frequency} onChange={event => update({ frequency: Number(event.target.value) })}/>
          </div>
        </div>
        <div className={styles.plot}>
          <ul className={styles.key} aria-label="Chart legend">{sites.map((site, index) => <li key={site.id}>
            <i className={styles.line} data-dashed={index === 1} aria-hidden="true"/>{site.short}</li>)}</ul>
          <span className={styles.yLabel}>Average flow for a day (ft³/s)</span>
          <FlowChart curves={comparison.curves} count={comparison.count} frequency={frequency} readings={readings} scale={scale}/>
          <p className={styles.xLabel}>Share of days at or above that flow</p>
        </div>
        <div className={styles.values} aria-live="polite" aria-atomic="true">
          {sites.map((site, index) => <div key={site.id} data-dashed={index === 1}>
            <h4>{site.name}</h4>
            <p><strong>{amount.format(readings[index].value)}</strong> ft³/s</p>
            <small>Reached on {amount.format(readings[index].count)} days ({percent.format(readings[index].count / comparison.count)})</small>
          </div>)}
        </div>
      </section>}
      {ready && <section className={styles.threshold} aria-labelledby="threshold-title">
        <h3 id="threshold-title">How often did a flow level occur?</h3>
        <p>Enter a flow to count the days each river reached it.</p>
        <form onSubmit={event => {
          event.preventDefault();
          const value = event.currentTarget.elements.threshold.valueAsNumber;
          if (Number.isFinite(value) && value >= 0) update({ threshold: value });
        }}>
          <label>Daily flow (ft³/s)<input name="threshold" type="number" min="0" step="any" required value={threshold} onChange={event => setThreshold(event.target.value)}/></label>
          <button type="submit">Count days</button>
        </form>
        <p className={styles.thresholdResult} role="status"><span>At or above <strong>{thresholdAmount.format(settings.threshold)} ft³/s</strong></span>{sites.map((site, index) =>
          <span key={site.id}>{site.name} · <strong>{amount.format(atThreshold[index])} days ({percent.format(atThreshold[index] / comparison.count)})</strong></span>)}</p>
      </section>}
      {comparison && !ready && <p className={styles.load}>Neither chart can be calculated without a date when both gauges reported flow. Try another period or pair.</p>}
      </>}</LabPart>
      <LabPart title="Every day" hint="Both readings, and the days left out">{comparison && <>
        <div className={styles.coverage} role="status">
          <strong>{amount.format(comparison.count)} of {amount.format(comparison.days.length)} days have both readings</strong>
          <span>{displayDate(period.from)} – {displayDate(period.to)} · Both gauges must report flow for a day to count.</span>
          {comparison.missing.some(Boolean) && <span>{sites.map((site, index) => `${site.short}: ${comparison.missing[index]} missing`).join(' · ')}</span>}
        </div>
        <DailyRecords key={`${first}-${second}-${period.id}`} sites={sites} comparison={comparison}/>
      </>}</LabPart>
      <LabPart title="Where the gauges are" hint="Maps, and the gauges’ own pages"><ul className={styles.siteLinks}>{sites.map(site => <li key={site.id}>
          <strong>{site.name}</strong>
          <div><Link prefetch={false} href={watershedHref(site)}>Gauge &amp; watershed map ↗</Link>
            <a href={gaugeHref(site)}>USGS gauge {site.id} ↗</a></div>
        </li>)}</ul></LabPart>
      <LabPart title="Sources and method"><div className={styles.detailsBody} id="evidence-title">
            <p>A flow-duration curve sorts daily means from highest to lowest. At 10%, for example, the lab finds the first rank that covers at least one tenth of the matched dates. Ties include every day with the same flow, so the reported share can be higher than the selected share. At 50%, this method uses an observed middle value.</p>
            <p>The chart opens on an ordinary scale. The stretched scale uses log(1 + flow), so that small flows can be told apart and zero still has a place. Both use the same readings.</p>
            <p>Each gauge drains a different area, so a bigger flow does not mean more rain fell there. These are daily averages, so they hide short peaks. Don’t use them for flood levels or forecasts. Missing days are left out of the sums and blank in the file.</p>
            <p><a href="https://www.usgs.gov/publications/flow-duration-curves">USGS flow-duration method ↗</a> · <Link href="/science?show=charts&story=river-memory">View the daily timeline in River Memory ↗</Link></p>
            {source && <p><a href={source.url}>USGS source query ↗</a> · Copied from the source {displayDate(source.retrievedAt)}. Explorer layers have separate source dates. The watershed layer uses the published USGS boundary archive.</p>}
            <p>The table download has every date with the source’s own marks. The details file lists the results and how they were worked out.</p>
      </div></LabPart>
      <LabEnd>
        <GuidedReportActions small ready={canExport&&Boolean(snapshotSha256)} capture={()=>riverGuideReport(bundle,{...settings,period:period.id},snapshotSha256)}/>
        <button type="button" disabled={!canExport} onClick={() => exportAnalysis('csv')}>Download daily CSV</button>
        <button type="button" disabled={!canExport} onClick={() => exportAnalysis('receipt')}>Download the details (JSON)</button>
        <Link href="/science?show=charts&story=river-memory">See it as a story</Link>
        <Link href="/explore/drought-and-water">Kansas water guide</Link>
        <LabTools/>
        {exportError && <p role="alert">{exportError}</p>}
      </LabEnd>
    </div>
  </main>;
}
