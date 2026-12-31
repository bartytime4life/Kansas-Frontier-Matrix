'use client';

import GuidedReportActions from '../guided-report-actions.jsx';
import { waterGuideReport } from '../guided-report-model.mjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { downloadCSV } from '../../living-welcome/stories/story-kit.mjs';
import {
  observationDate, rangeLabel, reportingLimit, resultText, unitLabel,
  waterBrief, waterComparison, waterCsvRecords, waterLimits, waterRecordSelection,
} from './water-model.mjs';
import styles from './water.module.css';
import DotsOverTime from '../dots-over-time.jsx';
import { LabChoice, LabControls, LabEnd, LabEndMore, LabOpening, LabPart, LabPicture, LabSay } from '../lab-frame.jsx';

const mapArea = '/?c=-97.42,37.88&z=11&topic=water';
// Water is blue in every lab. The later years are the lighter blue, and each pair of years is named on the picture.
const BLUE = { earlier: '#5bb7e6', later: '#a9dcf5' };
const longDay = date => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
const years = period => `${period.from.slice(0, 4)} and ${period.to.slice(0, 4)}`, amount = value => (Math.round(value * 100) / 100).toFixed(2);

function saveText(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function PeriodCard({ period }) {
  return <article className={styles.period} data-period={period.id}>
    <h3>{period.label}</h3>
    <p className={styles.median}><strong>{period.median === null ? '—' : amount(period.median)}</strong> <span>mg a liter</span></p>
    <p className={styles.medianNote}>The middle one of the measured samples</p>
    <dl>
      <div><dt>Measured</dt><dd>{period.quantified}</dd></div>
      <div><dt>Too little to measure</dt><dd>{period.nonDetects}</dd></div>
      <div><dt>Months with a sample</dt><dd>{period.sampledMonths} of 24</dd></div>
    </dl>
    <p className={styles.dates}>Samples from <time dateTime={period.firstDate}>{period.firstDate}</time> through <time dateTime={period.lastDate}>{period.lastDate}</time></p>
  </article>;
}

function ComparisonChart({ bins, periods, interval, onSelect }) {
  const counts = bins.map(bin => periods.map(period => bin.records.filter(record => record.period === period.id).length));
  const scale = Math.max(1, ...counts.flat());
  return <div className={styles.chart}>
    <div className={styles.chartHeader}>
      <h3>How many samples held how much</h3>
      <ul aria-label="Sample periods" className={styles.legend}>
        {periods.map(period => <li key={period.id} data-period={period.id}><i aria-hidden="true"/>{period.label}</li>)}
      </ul>
    </div>
    <p className={styles.axisTitle}>Number of samples</p>
    <div className={styles.plotScroll}>
      <div className={`kfm-own ${styles.plot}`} role="group" aria-label="Samples by the amount of nitrate in them">
        {bins.map((bin, index) => <button
          type="button"
          key={bin.lower}
          className={styles.bin}
          aria-pressed={interval === index}
          aria-controls="water-records"
          aria-label={`${rangeLabel(bin)} milligrams a liter. ${periods.map((period, i) => `${period.label}, ${counts[index][i]} samples`).join('. ')}`}
          onClick={() => onSelect(index)}
        >
          {periods.map((period, i) => <span
            className={styles.bar}
            key={period.id}
            data-period={period.id}
            style={{ height: `${counts[index][i] / scale * 100}%` }}
            aria-hidden="true"
          ><span>{counts[index][i]}</span></span>)}
        </button>)}
      </div>
      <div aria-hidden="true" className={styles.axis}>
        <span>0</span>{bins.map(bin => <span key={bin.upper}>{bin.upper}</span>)}
      </div>
    </div>
    <p className={styles.axisTitle}>Milligrams of nitrate in each liter, as nitrogen. Choose a bar to see its samples.</p>
  </div>;
}

function SourceRecord({ record, sourceUrl, headingRef }) {
  const entry = record.source;
  const fields = [
    ['Date', entry.ActivityStartDate], ['Local time', entry['ActivityStartTime/Time']],
    ['Provider time zone', entry['ActivityStartTime/TimeZoneCode']],
    ['Activity', entry.ActivityTypeCode], ['Analytical method', entry['ResultAnalyticalMethod/MethodName']],
    ['Collection method', entry['SampleCollectionMethod/MethodName']], ['Sampler', entry.SampleCollectionEquipmentName],
    ['River condition', entry.HydrologicCondition], ['River event', entry.HydrologicEvent],
    ['Provider result status', entry.ResultStatusIdentifier], ['Qualifier', entry.MeasureQualifierCode],
  ];
  if (record.status === 'not-detected') {
    fields.push(['Detection condition', entry.ResultDetectionConditionText], [
      'Smallest amount the test could show',
      `${reportingLimit(record)} ${entry['DetectionQuantitationLimitMeasure/MeasureUnitCode']}`,
    ]);
  } else {
    fields.push(['Provider result', `${entry.ResultMeasureValue} ${entry['ResultMeasure/MeasureUnitCode']}`]);
  }
  return <article className={styles.recordDetail} aria-labelledby="water-exact-record">
    <h3 tabIndex={-1} ref={headingRef} id="water-exact-record">Source activity <code>{record.activityId}</code></h3>
    <dl>{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Unspecified in source'}</dd></div>)}</dl>
    <details>
      <summary>Provider row fields</summary>
      <pre>{JSON.stringify(entry, null, 2)}</pre>
    </details>
    <a href={sourceUrl} target="_blank" rel="noreferrer">Open the provider result query ↗</a>
  </article>;
}

export default function WaterChemistry({ snapshot }) {
  const { summaries, bins } = useMemo(() => waterComparison(snapshot), [snapshot]);
  const [period, setPeriod] = useState('all');
  const [detection, setDetection] = useState('all');
  const [interval, setInterval] = useState(null);
  const [selectedId, setSelectedId] = useState('');
  const recordHeading = useRef(null);
  const activeRange = interval === null ? null : bins[interval];
  const rows = waterRecordSelection(snapshot, { period, detection, interval: activeRange });
  const selected = rows.find(record => record.activityId === selectedId);
  const resultSource = snapshot.sources.results;

  useEffect(() => {
    if (selectedId) recordHeading.current?.focus();
  }, [selectedId]);

  function openRange(index) {
    // The samples are in a part of their own, so choosing a bar opens it and goes there.
    if (interval !== index) { const records = document.getElementById('water-records'); records.closest('details').open = true; requestAnimationFrame(() => records.scrollIntoView({ block: 'start' })); }
    setInterval(current => current === index ? null : index);
    setPeriod('all');
    setDetection('all');
    setSelectedId('');
  }

  const dots = useMemo(() => snapshot.records.map(record => ({ date: observationDate(record), value: Number(record.status === 'numeric' ? resultText(record) : reportingLimit(record)), ring: record.status !== 'numeric', period: record.period, color: BLUE[record.period] })).sort((a, b) => a.date.localeCompare(b.date)), [snapshot]);
  const shown = dots.map(dot => ({ ...dot, dim: period !== 'all' && dot.period !== period })), top = shown.reduce((best, dot) => !dot.dim && !dot.ring && dot.value > (best?.value ?? -1) ? dot : best, null);
  const tell = dot => `${longDay(dot.date)}: ${dot.ring ? 'too little to measure' : `${dot.value} mg a liter`}`;
  const [before, after] = summaries, only = summaries.find(item => item.id === period);

  return <main className={styles.page}>
    <div className={styles.container}>
      <LabOpening question="How much nitrate was in the Little Arkansas River?">
        <LabPicture note="One dot is one water sample near Sedgwick. The ring held too little to measure.">
          <DotsOverTime dots={shown} start={top.date} from={before.from} to={after.to} max={1.9} ticks={[0, 0.5, 1, 1.5]} tell={tell} name="Nitrate in each water sample, 2019 to 2022"
            middles={summaries.map(item => ({ from: item.from, to: item.to, at: item.median, label: `Middle sample ${amount(item.median)}`, labelAt: 1.25, color: BLUE[item.id], dim: only && item !== only }))} />
        </LabPicture>
        <LabSay>{only ? <>In {years(only)}, the middle sample held <strong>{amount(only.median)} milligrams</strong> in each liter.</> : <>The middle sample held <strong>{amount(before.median)} milligrams</strong> in each liter in {years(before)}, and <strong>{amount(after.median)}</strong> in {years(after)}.</>} The highest held {top.value}.</LabSay>
        <LabControls><LabChoice label="Years" value={period} options={[['all', 'All four years'], ...summaries.map(item => [item.id, `${item.from.slice(0, 4)}–${item.to.slice(2, 4)}`])]} onChange={value => { setPeriod(value); setInterval(null); setSelectedId(''); }} /></LabControls>
      </LabOpening>

      <LabPart title="Two years beside two years" hint="How many samples held how much"><section id="water-comparison" className={styles.comparison} aria-label="Two years beside two years">
        <div className={styles.periods}>{summaries.map(item => <PeriodCard key={item.id} period={item}/>)}</div>
        <ComparisonChart bins={bins} periods={summaries} interval={interval} onSelect={openRange}/>
        <p className={styles.note}>Samples with too little to measure are counted on their own, never as zero.</p>
      </section></LabPart>

      <LabPart title="Every sample" hint={`${snapshot.records.length} samples, one by one`}><section id="water-records" className={styles.records} aria-label="Every sample">
        <p role="status">{rows.length} {rows.length === 1 ? 'sample' : 'samples'} shown{activeRange ? ` · ${rangeLabel(activeRange)} milligrams a liter` : ''}</p>
        <div className={styles.filters}>
          <label>Years<select value={period} onChange={event => {
            setPeriod(event.target.value);
            setSelectedId('');
          }}>
            <option value="all">All four years</option>
            {summaries.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select></label>
          <label>Show<select value={detection} onChange={event => {
            setDetection(event.target.value);
            setInterval(null);
            setSelectedId('');
          }}>
            <option value="all">Every sample</option>
            <option value="numeric">Measured samples</option>
            <option value="not-detected">Too little to measure</option>
          </select></label>
          {activeRange && <button type="button" onClick={() => {
            setInterval(null);
            setSelectedId('');
          }}>Show every amount</button>}
        </div>
        {rows.length ? <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Water samples">
          <table>
            <caption className={styles.srOnly}>Nitrate in each water sample near Sedgwick</caption>
            <thead><tr><th scope="col">Sample date</th><th scope="col">Nitrate</th><th scope="col">Source record</th></tr></thead>
            <tbody>{rows.map(record => <tr key={record.activityId} data-selected={record === selected}>
              <th scope="row"><time dateTime={observationDate(record)}>{observationDate(record)}</time></th>
              <td>{resultText(record)}{record.status === 'numeric' ? ' mg a liter' : ''}</td>
              <td><button type="button" aria-pressed={record === selected} onClick={() => {
                if (record === selected) recordHeading.current?.focus();
                else setSelectedId(record.activityId);
              }} aria-label={`See the source record of ${observationDate(record)}`}>See it</button></td>
            </tr>)}</tbody>
          </table>
        </div> : <p className={styles.note}>No samples match this selection.</p>}
        {selected && <SourceRecord record={selected} sourceUrl={resultSource.url} headingRef={recordHeading}/>}
      </section></LabPart>

      <LabPart title="Sources and method"><section id="water-sources" className={styles.sources} aria-label="Sources and method">
        <p>These few samples can say what was in the water on those days. They cannot show a trend or a cause, or say if water is safe to drink.</p>
        <p>{snapshot.station.name}, USGS station {snapshot.station.id}. Dissolved nitrate as nitrogen, USGS parameter 00618, in {unitLabel}.</p>
        <div className={styles.sourceLinks}><Link href={mapArea} prefetch={false}>Open station area on map ↗</Link><a href={snapshot.station.url} target="_blank" rel="noreferrer">USGS station record ↗</a></div>
        <p>{snapshot.credit.name}. Results were reported as computations by the NWIS algorithm. This comparison retains routine surface-water samples with USGS collection method 15 and the US DH-81 sampler.</p>
        <ul>{waterLimits.map(limit => <li key={limit}>{limit}</li>)}</ul>
        <details className={styles.sourceReceipt}>
          <summary>How these samples were chosen</summary>
          <p>Fetched <time dateTime={resultSource.retrievedAt}>{resultSource.retrievedAt}</time>. Raw result response size {resultSource.rawBytes.toLocaleString('en-US')} bytes.</p>
          <p>File check <code>{resultSource.sha256}</code></p>
          <ul>{summaries.map(item => <li key={item.id}>{item.label} · {item.returned} provider rows, {item.retained} retained, {item.otherContext} outside the fixed comparison context, {item.qualifiedOther} with other qualifications.</li>)}</ul>
          <p>Station map link opens the nearby area. The provider records NAD83 and reports horizontal accuracy of {snapshot.station.horizontalAccuracy} {snapshot.station.horizontalAccuracyUnit}.</p>
        </details>
        <div className={styles.sourceLinks}>
          <a href={resultSource.url} target="_blank" rel="noreferrer">Water Quality Portal result query ↗</a>
          <a href={snapshot.station.providerUrl} target="_blank" rel="noreferrer">Provider station metadata ↗</a>
          <a href={snapshot.credit.rightsUrl} target="_blank" rel="noreferrer">USGS data credit ↗</a>
          <Link href="/data-library?show=close&collection=observations-wqp-results&pack=water-land" prefetch={false}>Open the whole collection up close</Link>
        </div>
      </section></LabPart>
      <LabEnd>
        <GuidedReportActions small ready={true} capture={()=>waterGuideReport(snapshot,period,detection,interval)}/>
        <button type="button" disabled={!rows.length} onClick={() => downloadCSV('sedgwick-nitrate-records.csv', waterCsvRecords(rows))}>Download the samples shown (CSV)</button>
        <button type="button" onClick={() => saveText('sedgwick-nitrate-brief.md', waterBrief(snapshot), 'text/markdown')}>Download a short brief</button>
        <button type="button" onClick={() => saveText('sedgwick-nitrate-snapshot.json', JSON.stringify(snapshot, null, 2), 'application/json')}>Download the records (JSON)</button>
        <LabEndMore title="Related labs"><nav aria-label="Related labs" className={styles.sourceLinks}><Link href="/labs/river-flow">River flow</Link><Link href="/labs/soil-profile">Soil profile</Link><Link href="/science">All labs</Link></nav></LabEndMore>
      </LabEnd>
    </div>
  </main>;
}
