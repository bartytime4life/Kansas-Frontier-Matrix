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
import DotColumns from '../dot-columns.jsx';
import { LabChoice, LabControls, LabEnd, LabOpening, LabPart, LabPicture, LabSay } from '../lab-frame.jsx';

const number = new Intl.NumberFormat('en-US');
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const dayLabel = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const shareOf = (count, total) => total > 0 ? count / total : 0;
const pageSize = 10;
const SPRING = '#b99bf0', REST = '#7d90a3';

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
      <div><h3 id="month-title">Month by month</h3><p>A date with at least one tornado counts as one tornado day. Choose a month to see only its tornadoes on the map and in the list.</p></div>
      <button type="button" aria-pressed={selected === 0} onClick={() => onSelect(0)}>All months</button>
    </div>
    <table className={styles.monthTable}>
      <thead><tr><th scope="col">Month</th><th scope="col">Tornadoes</th><th scope="col">Tornado days</th></tr></thead>
      <tbody>{summary.months.map(month => <tr key={month.month}>
        <th scope="row"><button type="button" aria-pressed={selected === month.month} onClick={() => onSelect(month.month)}>{month.name}</button></th>
        <Share count={month.rows.length} total={summary.tracks} kind="tracks"/>
        <Share count={month.dates.size} total={summary.days} kind="days"/>
      </tr>)}</tbody>
    </table>
    <p className={styles.note}>Each percentage is a share of that column’s total. <a href="#track-chart">View {selected ? MONTHS[selected - 1] : 'all months'} on the map ↓</a></p>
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
      <div><h3 id="year-comparison">Year by year</h3><p>{monthLabel} · {annual.years.length} years</p></div>
      <label>Year for the map and the list<select value={year} onChange={event => onSelect(Number(event.target.value))}>
        <option value={0}>All years</option>
        {annual.years.map(entry => <option key={entry.year} value={entry.year}>{entry.year}</option>)}
      </select></label>
    </div>
    <div className={styles.metrics} aria-live="polite" aria-atomic="true">
      {[
        { kind: 'tracks', title: 'Tornadoes in a middle year', range: annual.tracks },
        { kind: 'days', title: 'Tornado days in a middle year', range: annual.days },
      ].map(({ kind, title, range }) => <article key={kind} data-kind={kind}>
        <h4>{title}</h4>
        <strong>{number.format(range.median)}</strong>
        <p>From {number.format(range.min)} to {number.format(range.max)}</p>
      </article>)}
    </div>
    <details className={styles.yearDetails}>
      <summary>Show all yearly counts</summary>
      <p className={styles.note}>Both sets of bars start at zero and end at {number.format(annual.tracks.max)}.</p>
      <table className={styles.monthTable} aria-label="Tornadoes and tornado days in each year">
        <thead><tr><th scope="col">Year</th><th scope="col">Tornadoes</th><th scope="col">Tornado days</th></tr></thead>
        <tbody>{annual.years.map(entry => <tr key={entry.year}>
          <th scope="row">{entry.year}</th>
          <YearCount count={entry.tracks} max={annual.tracks.max} kind="tracks"/>
          <YearCount count={entry.days} max={annual.tracks.max} kind="days"/>
        </tr>)}</tbody>
      </table>
    </details>
    <p className={styles.note}>Put the years in order by count and the middle year is the one halfway. Zero means no tornado was recorded. More tornadoes are reported now than long ago.</p>
  </section>;
}

function Records({ rows }) {
  const [page, setPage] = useState(0);
  const pages = Math.ceil(rows.length / pageSize);
  if (!pages) return <p>No records for this selection.</p>;
  return <>
    <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Tornado records">
      <table className={styles.records}>
        <thead><tr><th scope="col">Date</th><th scope="col">Rating</th><th scope="col">Length in miles</th><th scope="col">Width in yards</th><th scope="col">Injuries</th></tr></thead>
        <tbody>{rows.slice(page * pageSize, (page + 1) * pageSize).map(row => <tr key={row.id}>
          <th scope="row">{row.date}</th><td>{displayRating(row)}</td><td>{number.format(row.length)}</td><td>{number.format(row.width)}</td><td>{number.format(row.injuries)}</td>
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
      setReceiptError('The download is not ready. Try again when the records have loaded.');
    }
  }

  const days = settings.count === 'days', share = summary && (days ? shareOf(summary.aprilJuneDays, summary.days) : shareOf(summary.aprilJuneTracks, summary.tracks));
  const columns = useMemo(() => summary?.months.map(item => { const count = days ? item.dates.size : item.rows.length; return { key: item.month, label: item.name.slice(0, 3), short: item.name.slice(0, 3), name: item.name, count, shades: [[count, item.month > 3 && item.month < 7 ? SPRING : REST]] }; }), [summary, days]);
  const top = columns?.reduce((best, column) => column.count > best.count ? column : best);
  const chosenOne = Boolean(initial.month || initial.year || initial.layer === 'lines');

  return <main className={styles.page}>
    <div className={styles.frame}>
      <LabOpening question="When is tornado season?" busy={!summary}>
        <LabPicture note={summary && <>One dot is one {days ? 'date with a tornado' : 'tornado'}. April, May and June are orange.</>}>
          {summary ? <DotColumns columns={columns} chosen={top.key} name={days ? 'Days with a tornado in each month' : 'Tornadoes in each month'} tell={column => `${column.name}: ${number.format(column.count)} ${days ? 'days with a tornado' : 'tornadoes'}, ${period.label}`} />
            : <p className={styles.notice} data-loading={state === 'loading' || undefined} role="status">{state === 'waiting' || state === 'offline'
              ? 'The tornado records did not load. Try again, or open the source at the end of the page.'
              : 'Getting the tornado records…'} <button type="button" disabled={state === 'loading'} onClick={retry}>Try again</button></p>}
        </LabPicture>
        <LabSay>{summary ? <><strong>{Math.round(share * 100)}%</strong> of {days ? 'the days with a tornado' : 'Kansas tornadoes'} come in April, May and June. {top.name} alone had <strong>{number.format(top.count)}</strong> of {number.format(days ? summary.days : summary.tracks)}.</> : 'Every tornado that started in Kansas, by month.'}</LabSay>
        <LabControls>
          <label>Years<select value={periodId} onChange={event => update({ period: event.target.value })}>
            {PERIODS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select></label>
          <LabChoice label="What to count" value={days ? 'days' : 'tornadoes'} options={[['tornadoes', 'Tornadoes'], ['days', 'Days']]} onChange={count => update({ count })} />
        </LabControls>
      </LabOpening>
      <LabPart title="Month by month, year by year" hint="The counts behind the picture" open={chosenOne}>{summary && <>
        <MonthTable summary={summary} selected={month} onSelect={value => update({ month: value })}/>
        <YearComparison annual={annual} monthLabel={monthLabel} year={year} onSelect={value => update({ year: value })}/>
      </>}</LabPart>
      <LabPart title="Where they started" hint="Each tornado on a map of Kansas" open={chosenOne}>{summary &&
        <section className={styles.section} aria-labelledby="track-chart">
          <div className={styles.heading}>
            <div><h3 id="track-chart">Where they started</h3><p>{monthLabel} · {yearLabel} · {number.format(rows.length)} tornadoes</p></div>
            <label>Show on the map<select value={layer} onChange={event => update({ layer: event.target.value })}>
              <option value="starts">Where each started</option><option value="lines">Start and end, joined</option>
            </select></label>
          </div>
          <div className={styles.map}>
            <SeasonMap coverage={coverage} layer={layer}/>
            <p role="status">{layer === 'starts'
              ? `${number.format(coverage.starts.length)} of ${number.format(rows.length)} tornadoes have a starting place on this map.`
              : `${number.format(coverage.paths.length)} of ${number.format(rows.length)} tornadoes have a start and an end on this map.`}</p>
          </div>
          <p className={styles.note}>A line joins two reported places. The real path can differ. {KANSAS_OUTLINE_CREDIT}</p>
        </section>
      }</LabPart>
      <LabPart title="Every tornado" hint="Its date, rating, length, width and injuries">{summary &&
        <section className={styles.section} aria-labelledby="track-records">
          <div className={styles.heading}>
            <div><h3 id="track-records">The tornadoes you chose</h3>
              <p>{monthLabel} · {yearLabel} · {number.format(rows.length)} tornadoes</p>
              {peak && <p>Most on one date: <strong>{number.format(peak.tracks)}</strong> on {dayLabel.format(new Date(peak.date))}.</p>}
            </div>
          </div>
          <Records key={`${periodId}-${month}-${year}`} rows={rows}/>
        </section>
      }</LabPart>
      <LabPart title="Sources and method">
      <section className={styles.section} aria-labelledby="season-method">
        <h3 id="season-method">What this record can say</h3>
        <p>These are the tornadoes that started in Kansas from 1950 to 2025. Some ended in another state. Many weak ones were never reported in the early years, so a rise may only mean better reporting.</p>
        <p>A date with several tornadoes counts as one tornado day. The number NOAA gives each tornado is in the download.</p>
        <p>The damage scale changed from F to EF on February 1, 2007. Some tornadoes have no rating or no place on the map; they are still counted.</p>
        <p><a href={source?.url || 'https://www.spc.noaa.gov/wcm/'}>NOAA Storm Prediction Center source ↗</a> · <a href="https://www.weather.gov/oun/efscale">National Weather Service rating guide ↗</a></p>
      </section>
      </LabPart>
      <LabEnd>
        <GuidedReportActions small ready={state === 'ready' && Boolean(snapshotSha256)} capture={() => tornadoGuideReport(bundle, settings, snapshotSha256)}/>
        <button type="button" disabled={!rows.length} onClick={() => downloadCSV(csvName, seasonCsv(rows))}>Download selected records</button>
        <button type="button" disabled={!summary} onClick={downloadReceipt}>Download the details (JSON)</button>
        <Link href="/science?show=charts&story=tornado-tracks">See it as a story</Link>
        {receiptError && <p className={styles.notice} role="alert">{receiptError}</p>}
      </LabEnd>
    </div>
  </main>;
}
