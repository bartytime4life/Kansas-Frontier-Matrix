'use client';

import GuidedReportActions from '../guided-report-actions.jsx';
import { replayGuideReport } from '../guided-report-model.mjs';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import styles from './drought-replay.module.css';
import LabTools from '../lab-tools.jsx';
import RowsOverTime from '../rows-over-time.jsx';
import { DROUGHT, droughtStack } from '../drought-words.mjs';
import { LabControls, LabEnd, LabOpening, LabPart, LabPicture, LabSay } from '../lab-frame.jsx';

const fullDate = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const dayName = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 2 });
const discharge = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const formatDay = (value, format = fullDate) => format.format(new Date(`${value}T00:00:00Z`));
const HALF = [{ at: 100, label: 'All of the county' }, { at: 50, label: 'Half' }];
const formatShare = value => percent.format(value / 100);

export default function DroughtReplay({ snapshot, initialWeek }) {
  const { weeks, dailyFlow, sources, station } = snapshot;
  const peakShare = Math.max(...weeks.map(week => week.shares[4]));
  const peakIndex = weeks.findIndex(week => week.shares[4] === peakShare);
  const requestedIndex = weeks.findIndex(week => week.validFrom === initialWeek);
  const [index, setIndex] = useState(requestedIndex < 0 ? peakIndex : requestedIndex);
  const week = weeks[index];
  const readings = dailyFlow.filter(row => row.date >= week.validFrom && row.date <= week.validThrough);
  const zeroDays = dailyFlow.filter(row => row.value === 0).length;
  const mapDate = week.validFrom.replaceAll('-', '');
  const map = `/?topic=agriculture&drought=${mapDate}&c=-100.8774,37.9559&z=8.8&base=civic&panel=layers&motion=off`;

  function selectWeek(next) {
    const target = weeks[next];
    if (!target) return;
    setIndex(next);
    const address = new URL(window.location.href);
    address.searchParams.set('week', target.validFrom);
    window.history.replaceState(window.history.state, '', address);
  }

  function downloadRecords() {
    const file = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'finney-county-drought-replay-2012.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const dates = useMemo(() => weeks.map(item => item.validFrom), [weeks]), rows = useMemo(() => [{ name: '', items: weeks.map(item => droughtStack(item.shares.slice(1))) }], [weeks]);
  // Playing moves one week at a time and stops at the last one.
  const [playing, setPlaying] = useState(false);
  useEffect(() => { if (!playing) return; const next = window.setTimeout(() => { if (index >= weeks.length - 1) setPlaying(false); else selectWeek(index + 1); }, 550); return () => window.clearTimeout(next); });
  function play() { if (!playing) selectWeek(0); setPlaying(!playing); }
  const tell = at => `${formatDay(weeks[at].validFrom)}: ${formatShare(weeks[at].shares[4])} in exceptional drought`;

  return <main className={styles.page}>
    <div className={styles.frame}>
      <LabOpening question="How fast did the 2012 drought spread?">
        <LabPicture note={<span className={styles.key}>{DROUGHT.map(level => <span key={level.name}><i style={{ background: level.color }} />{level.name}</span>)}</span>}>
          <RowsOverTime dates={dates} rows={rows} max={100} lines={HALF} chosen={index} name="Share of Finney County in drought, week by week, June to October 2012" tell={tell} onPick={at => { setPlaying(false); selectWeek(at); }} />
        </LabPicture>
        <LabSay>The worst level, exceptional drought, covered <strong>{formatShare(weeks[0].shares[4])}</strong> of Finney County on {formatDay(weeks[0].validFrom)}, 2012, and <strong>{formatShare(peakShare)}</strong> by {formatDay(weeks[peakIndex].validFrom)}. The river gauge at Garden City read {zeroDays === dailyFlow.length ? 'zero every day' : `zero on ${zeroDays} of ${dailyFlow.length} days`}.</LabSay>
        <LabControls>
          <label htmlFor="drought-week"><span>Week <b>{formatDay(week.validFrom)}</b></span>
            <input id="drought-week" type="range" min="0" max={weeks.length - 1} step="1" value={index} aria-valuetext={formatDay(week.validFrom)} onChange={event => { setPlaying(false); selectWeek(Number(event.target.value)); }}/></label>
          <button type="button" className={styles.play} onClick={play}>{playing ? 'Stop' : 'Play the summer'}</button>
        </LabControls>
      </LabOpening>

      <LabPart title={`The week of ${formatDay(week.validFrom)}`} hint="Every level of drought, and the river that week" open={requestedIndex >= 0}><div className={styles.inside}>
        <h3>How much of the county was in drought</h3>
        <dl className={styles.shares} aria-live="polite">
          <div><dt>Moderate or worse</dt><dd>{formatShare(week.shares[1])}</dd></div>
          <div><dt>Severe or worse</dt><dd>{formatShare(week.shares[2])}</dd></div>
          <div><dt>Extreme or worse</dt><dd>{formatShare(week.shares[3])}</dd></div>
          <div><dt>Exceptional</dt><dd>{formatShare(week.shares[4])}</dd></div>
        </dl>
        <div className={styles.presets}>
            <button type="button" aria-pressed={index === 0} onClick={() => selectWeek(0)}>First week</button>
            <button type="button" aria-pressed={index === peakIndex} onClick={() => selectWeek(peakIndex)}>Worst week</button>
            <button type="button" aria-pressed={index === weeks.length - 1} onClick={() => selectWeek(weeks.length - 1)}>Last week</button>
          </div>
        <h3>What the river gauge read</h3>
        <p>The average flow each day, in cubic feet a second. Arkansas River at Garden City.</p>
        <div className={styles.tableWrap}>
          <table className={styles.readings}>
            <caption>{formatDay(week.validFrom)}–{formatDay(week.validThrough)}, 2012 · {readings.length} daily records</caption>
            <thead><tr>{readings.map(row => <th key={row.date} scope="col"><span>{formatDay(row.date, dayName)}</span>{formatDay(row.date, shortDate)}</th>)}</tr></thead>
            <tbody><tr>{readings.map(row => <td key={row.date}>{discharge.format(row.value)}<small> {station.unit}</small></td>)}</tr></tbody>
          </table>
        </div>
        <p className={styles.clockNote}>Each drought map describes the land as of a Tuesday and comes out that Thursday. The table shows the river for the seven days that begin on that Tuesday.</p>
      </div></LabPart>
      <LabPart title="Sources and method"><div className={styles.inside}>
        <p>The drought shares are shares of the county’s land. The river figures come from one gauge, USGS 07139000. Seeing them side by side does not show what made the river dry: dams, wells and ditches upstream matter too.</p>
        <p>The drought map’s own codes are D1 for moderate, D2 severe, D3 extreme and D4 exceptional. Each figure includes every worse level.</p>
        <ul>
          <li><a href={sources.drought.url}>Finney County weekly area statistics</a> · U.S. Drought Monitor</li>
          <li><a href="https://droughtmonitor.unl.edu/About/WhatistheUSDM.aspx">How the U.S. Drought Monitor is made</a> · National Drought Mitigation Center</li>
          <li><a href={sources.flow.url}>Garden City daily mean discharge records</a> · U.S. Geological Survey</li>
          <li><a href="https://waterdata.usgs.gov/monitoring-location/USGS-07139000/">The gauge’s own page</a> · U.S. Geological Survey</li>
        </ul>
      </div></LabPart>
      <LabEnd>
        <GuidedReportActions small ready={true} capture={()=>replayGuideReport(snapshot,week.validFrom)}/>
        <button type="button" onClick={downloadRecords}>Download source records (JSON)</button>
        <Link href={map} prefetch={false}>Open this week on the map ↗</Link>
        <Link href="/labs/county-drought">County drought, 2020 to 2025</Link>
        <LabTools/>
      </LabEnd>
    </div>
  </main>;
}
