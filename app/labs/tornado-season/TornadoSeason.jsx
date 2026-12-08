'use client';

import GuidedReportActions from '../guided-report-actions.jsx';
import { tornadoGuideReport } from '../guided-report-model.mjs';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { downloadCSV, KANSAS_OUTLINE_CREDIT } from '../../living-welcome/stories/story-kit.mjs';
import { useStoryBundle } from '../../living-welcome/stories/useStoryBundle.js';
import SeasonMap from './SeasonMap.jsx';
import { busiestDate, displayRating, mapCoverage, MONTHS, PERIODS, seasonCsv, seasonQuery, seasonRows, seasonSettings, summarizeSeason, summarizeYears } from './season-model.mjs';
import { createSeasonReceipt } from './season-receipt.mjs';
import styles from './tornado-season.module.css';

const number = new Intl.NumberFormat('en-US');
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const dayLabel = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const shareOf = (count, total) => total > 0 ? count / total : 0;
const pageSize = 10;

function Share({ count, total, kind }) {
  const share = shareOf(count, total);
  return <td>
    <span className={styles.bar} data-kind={kind} aria-hidden="true"><i style={{ width: `${share * 100}%` }}/></span>
    <span>{number.format(count)} <small>({percent.format(share)})</small></span>
  </td>;
}

function MonthTable({ summary, selected, onSelect }) {
  return <section className={styles.section} aria-labelledby="month-title">
    <div className={styles.heading}>
      <div><h2 id="month-title">When did tornadoes occur?</h2><p>Each date with at least one record counts as one tornado day. Select a month to filter the map and records.</p></div>
      <button type="button" aria-pressed={selected === 0} onClick={() => onSelect(0)}>All months</button>
    </div>
    <table className={styles.monthTable}>
      <thead><tr><th scope="col">Month</th><th scope="col">Tracks</th><th scope="col">Tornado days</th></tr></thead>
      <tbody>{summary.months.map(month => <tr key={month.month}>
        <th scope="row"><button type="button" aria-pressed={selected === month.month} onClick={() => onSelect(month.month)}>{month.name}</button></th>
        <Share count={month.rows.length} total={summary.tracks} kind="tracks"/>
        <Share count={month.dates.size} total={summary.days} kind="days"/>
      </tr>)}</tbody>
    </table>
    <p className={styles.note}>Percentages use the total for each column across the selected years. <a href="#track-chart">View {selected ? MONTHS[selected - 1] : 'all months'} on the map ↓</a></p>
  </section>;
}

function YearCount({ count, max, kind }) {
  return <td>
    <span className={styles.bar} data-kind={kind} aria-hidden="true"><i style={{ width: `${shareOf(count, max) * 100}%` }}/></span>
    {number.format(count)}
  </td>;
}

function YearComparison({ annual, monthLabel, year, onSelect }) {
  return <section className={styles.section} aria-labelledby="year-comparison">
    <div className={styles.heading}>
      <div><h2 id="year-comparison">How much did it vary by year?</h2><p>{monthLabel} · {annual.years.length} archive years</p></div>
      <label>Year for map and records<select value={year} onChange={event => onSelect(Number(event.target.value))}>
        <option value={0}>All years</option>
        {annual.years.map(entry => <option key={entry.year} value={entry.year}>{entry.year}</option>)}
      </select></label>
    </div>
    <div className={styles.metrics} aria-live="polite" aria-atomic="true">
      {[
        { kind: 'tracks', title: 'Median tracks per year', range: annual.tracks },
        { kind: 'days', title: 'Median tornado days per year', range: annual.days },
      ].map(({ kind, title, range }) => <article key={kind} data-kind={kind}>
        <h3>{title}</h3>
        <strong>{number.format(range.median)}</strong>
        <p>Yearly range {number.format(range.min)}–{number.format(range.max)}</p>
      </article>)}
    </div>
    <details className={styles.yearDetails}>
      <summary>Show all yearly counts</summary>
      <p className={styles.note}>Both series use the same count scale, from zero to {number.format(annual.tracks.max)}.</p>
      <table className={styles.monthTable} aria-label="Yearly recorded tracks and tornado days">
        <thead><tr><th scope="col">Year</th><th scope="col">Tracks</th><th scope="col">Tornado days</th></tr></thead>
        <tbody>{annual.years.map(entry => <tr key={entry.year}>
          <th scope="row">{entry.year}</th>
          <YearCount count={entry.tracks} max={annual.tracks.max} kind="tracks"/>
          <YearCount count={entry.days} max={annual.tracks.max} kind="days"/>
        </tr>)}</tbody>
      </table>
    </details>
    <p className={styles.note}>The median is the middle yearly value, or the average of the two middle values. Zero means the snapshot has no records for that year and month selection. Reporting coverage changed over time.</p>
  </section>;
}

function Records({ rows }) {
  const [page, setPage] = useState(0);
  const pages = Math.ceil(rows.length / pageSize);
  if (!pages) return <p>No records for this selection.</p>;
  return <>
    <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Tornado records">
      <table className={styles.records}>
        <thead><tr><th scope="col">Reported date</th><th scope="col">SPC ID</th><th scope="col">Rating</th><th scope="col">Path length · mi</th><th scope="col">Path width · yd</th><th scope="col">Injuries</th></tr></thead>
        <tbody>{rows.slice(page * pageSize, (page + 1) * pageSize).map(row => <tr key={row.id}>
          <th scope="row">{row.date}</th><td>{row.sourceId}</td><td>{displayRating(row)}</td><td>{number.format(row.length)}</td><td>{number.format(row.width)}</td><td>{number.format(row.injuries)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className={styles.pager}>
      <button type="button" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
      <span role="status">Page {page + 1} of {pages}</span>
      <button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button>
    </div>
  </>;
}

export default function TornadoSeason({ initial, publicOrigin }) {
  const [settings, setSettings] = useState(initial);
  const [receiptError, setReceiptError] = useState('');
  const { state, bundle, retry, snapshotSha256 } = useStoryBundle('tornado-tracks');
  const { period: periodId, month, year, layer } = settings;
  const period = PERIODS.find(option => option.id === periodId);
  const summary = useMemo(() => bundle ? summarizeSeason(bundle.data.records, period) : null, [bundle, period]);
  const selected = useMemo(() => summary ? (month ? [summary.months[month - 1]] : summary.months) : [], [summary, month]);
  const annual = useMemo(() => summarizeYears(selected, period), [selected, period]);
  const rows = useMemo(() => seasonRows(selected, year)
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)), [selected, year]);
  const coverage = useMemo(() => mapCoverage(rows), [rows]);
  const peak = busiestDate(selected, year);
  const monthLabel = month ? MONTHS[month - 1] : 'All months';
  const yearLabel = year || period.label;
  const csvName = `kansas-tornado-season-${periodId}-${month || 'all'}${year ? `-${year}` : ''}.csv`;
  const source = bundle?.data.sourceSnapshot;

  function update(change) {
    const requested = { ...settings, ...change };
    const next = seasonSettings({ ...requested, month: String(requested.month), year: String(requested.year) });
    setSettings(next);
    setReceiptError('');
    const url = new URL(window.location.href);
    seasonQuery(next, url.searchParams);
    window.history.replaceState(window.history.state, '', url);
  }

  function downloadReceipt() {
    try {
      const receipt = createSeasonReceipt(bundle, settings, publicOrigin);
      const link = document.createElement('a');
      const url = URL.createObjectURL(new Blob([JSON.stringify(receipt, null, 2) + '\n'], { type: 'application/json' }));
      try {
        link.href = url;
        link.download = csvName.replace(/\.csv$/, '-receipt.json');
        document.body.append(link);
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setReceiptError('');
    } catch {
      setReceiptError('The investigation receipt could not be downloaded. Try again after the archive loads.');
    }
  }

  return <main className={styles.page}>
    <div className={styles.frame}>
      <nav className={styles.nav} aria-label="Research navigation">
        <Link href="/science">← Science &amp; Labs</Link><Link href="/labs?story=tornado-tracks">Tornado Tracks ↗</Link>
      </nav>
      <header className={styles.hero}>
        <h1>Tornado Season Lab</h1>
        <p>Does tornado season look different when you count each track or each day with a tornado? Explore the NOAA record for tornadoes reported as starting in Kansas.</p>
      </header>

      <section className={styles.section} aria-labelledby="season-window">
        <div className={styles.heading}>
          <div><h2 id="season-window">Choose a record period</h2><p>See what share of each total fell in April, May, and June.</p></div>
          <label>Record period<select value={periodId} onChange={event => update({ period: event.target.value })}>
            {PERIODS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select></label>
        </div>
        {summary ? <div className={styles.metrics} aria-live="polite" aria-atomic="true">
          <article data-kind="tracks"><h3>Tracks in April–June</h3>
            <strong>{percent.format(shareOf(summary.aprilJuneTracks, summary.tracks))}</strong>
            <p>{number.format(summary.aprilJuneTracks)} of {number.format(summary.tracks)} tracks</p>
          </article>
          <article data-kind="days"><h3>Tornado days in April–June</h3>
            <strong>{percent.format(shareOf(summary.aprilJuneDays, summary.days))}</strong>
            <p>{number.format(summary.aprilJuneDays)} of {number.format(summary.days)} dates</p>
          </article>
        </div> : <p className={styles.notice} role="status">{state === 'waiting' || state === 'offline'
          ? 'The NOAA snapshot could not be loaded. Retry here or open the source below.'
          : 'Loading NOAA tornado records…'} <button type="button" disabled={state === 'loading'} onClick={retry}>Retry snapshot</button></p>}
      </section>

      {summary && <>
        <MonthTable summary={summary} selected={month} onSelect={value => update({ month: value })}/>
        <YearComparison annual={annual} monthLabel={monthLabel} year={year} onSelect={value => update({ year: value })}/>
        <section className={styles.section} aria-labelledby="track-chart">
          <div className={styles.heading}>
            <div><h2 id="track-chart">Where did the reports occur?</h2><p>{monthLabel} · {yearLabel} · {number.format(rows.length)} records</p></div>
            <label>Map layer<select value={layer} onChange={event => update({ layer: event.target.value })}>
              <option value="starts">Reported starts</option><option value="lines">Reported endpoints</option>
            </select></label>
          </div>
          <div className={styles.map}>
            <SeasonMap coverage={coverage} layer={layer}/>
            <p role="status">{layer === 'starts'
              ? `${number.format(coverage.starts.length)} of ${number.format(rows.length)} records have a start in the map frame.`
              : `${number.format(coverage.paths.length)} of ${number.format(rows.length)} records have both endpoints in the map frame.`}</p>
          </div>
          <p className={styles.note}>Each line connects two reported points. The actual path and damage area can differ. {KANSAS_OUTLINE_CREDIT}</p>
        </section>

        <GuidedReportActions ready={state==='ready'&&Boolean(snapshotSha256)} capture={()=>tornadoGuideReport(bundle,settings,snapshotSha256)}/>
        <section className={styles.section} aria-labelledby="track-records">
          <div className={styles.heading}>
            <div><h2 id="track-records">Inspect the source records</h2>
              <p>{monthLabel} · {yearLabel} · {number.format(rows.length)} records</p>
              {peak && <p>Most tracks on one reported date in this selection · <strong>{number.format(peak.tracks)}</strong> on {dayLabel.format(new Date(peak.date))}.</p>}
            </div>
            <div className={styles.exportActions}>
              <button type="button" disabled={!rows.length} onClick={() => downloadCSV(csvName, seasonCsv(rows))}>Download selected records</button>
              <button type="button" onClick={downloadReceipt}>Download investigation receipt</button>
            </div>
          </div>
          {receiptError && <p className={styles.notice} role="alert">{receiptError}</p>}
          <Records key={`${periodId}-${month}-${year}`} rows={rows}/>
        </section>
      </>}
      {state!=='ready'&&<GuidedReportActions ready={false} capture={()=>null}/>}

      <section className={styles.section} aria-labelledby="season-method">
        <h2 id="season-method">What’s in the archive?</h2>
        <p>The snapshot covers whole tornado records marked as starting in Kansas from 1950 through 2025. A track may end in another state. Earlier reports missed more events, especially weaker ones. The comparison describes the archive and its reporting coverage.</p>
        <p>Track counts use each archived record. A tornado day counts once for each distinct reported date in the selection.</p>
        <p>Damage ratings switched from F to EF on February 1, 2007. The archive includes unknown ratings. Records without usable coordinates or endpoints stay in the counts and CSV.</p>
        <p><a href={source?.url || 'https://www.spc.noaa.gov/wcm/'}>NOAA Storm Prediction Center source ↗</a> · <a href="https://www.weather.gov/oun/efscale">National Weather Service rating guide ↗</a></p>
      </section>
    </div>
  </main>;
}
