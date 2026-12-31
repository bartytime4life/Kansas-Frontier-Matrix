'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import snapshot from './harvest-history.json' with { type: 'json' };
import { HARVEST_ROUTE, HARVEST_SOURCE, HARVEST_YEARS, HARVEST_CROPS, HARVEST_METRICS, HARVEST_LIMIT, HARVEST_ACCOUNTING_METHOD, harvestCrop, harvestMetric, harvestYearUrl, harvestReceiptKind, harvestReceiptHash, harvestReceiptTime, validateHarvest, harvestSelection, harvestSelectionFromSearch, harvestHistoryHref, harvestSeries, harvestComparison, harvestCsv, harvestExportJSON } from './harvest-model.mjs';
import { downloadReportText, harvestHistoryAttachment } from '../research-reports.mjs';
import GuidedReportActions from '../guided-report-actions.jsx';
import '../record-research.css';
import styles from './harvest-history.module.css';
import RowsOverTime from '../rows-over-time.jsx';
import { LabControls, LabEnd, LabEndMore, LabOpening, LabPart, LabPicture, LabSay } from '../lab-frame.jsx';
import { Notice } from "../../notice";

const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
// The opening's own words. The source's names for the same measures stay in the table, the downloads and the sources.
const WORDS = { production: ['Bushels grown', 'million bushels'], yield: ['Bushels an acre', 'bushels an acre'], harvested: ['Acres harvested', 'million acres'], planted: ['Acres planted', 'million acres'] };
const CROP_WORDS = { wheat: 'wheat', corn: 'corn', sorghum: 'sorghum', soybeans: 'soybeans' };
const short = (value, metric) => metric === 'yield' ? String(value) : (value / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1 });
const exact = value => value == null ? 'No figure' : format.format(value);
const signed = value => (value > 0 ? '+' : value < 0 ? '−' : '') + exact(Math.abs(value));
const compact = (value, metric) => metric.id === 'yield' ? exact(value) : `${format.format(value / 1e6)}m`;
const axisTop = metric => {
  const max = Math.max(...snapshot.records.flatMap(row => HARVEST_CROPS.map(c => row.crops[c.id][metric.key])));
  const step = metric.id === 'yield' ? 50 : metric.id === 'production' ? 200e6 : 2e6;
  return Math.ceil(max / step) * step;
};

function AnnualPanel({ crop, metric, selection, max, choose }) {
  const rows = harvestSeries(snapshot, crop.id, metric.id), active = selection.crop === crop.id;
  const w = 440, h = 190, left = 46, right = 14, top = 18, bottom = 30;
  const plotW = w - left - right, plotH = h - top - bottom, step = plotW / rows.length;
  const x = i => left + (i + .5) * step, y = v => top + plotH * (1 - v / max), color = crop.color;
  const pattern = `harvest-unread-${crop.id}`;
  const label = `${crop.label}: ${metric.label}, ${metric.unit}; 2000 through 2025, ${snapshot.records.length} years. ${snapshot.unreadYears.length ? `No measurement is shown for ${snapshot.unreadYears.join(', ')}.` : 'Every year is shown.'} Same zero-based scale as the other crops.`;
  const endpoints = [rows.find(r => r.year === selection.yearA), rows.find(r => r.year === selection.yearB)];
  return <article className={styles.annualPanel} data-harvest-panel={crop.id} data-focused={active}>
    <div className={styles.panelHead}>
      <button type="button" onClick={() => choose({ crop: crop.id })} aria-pressed={active} className={styles.cropButton}><i style={{ background: color }} aria-hidden="true" />{crop.label}<small>{active ? 'Selected' : 'Compare this crop'}</small></button>
      <span className={styles.axisUnit}>{WORDS[metric.id][1]}</span>
    </div>
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className={styles.annualChart} data-harvest-chart={crop.id} data-plot-height={plotH} data-scale-max={max}>
      <title>{label}</title>
      <defs><pattern id={pattern} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><line x1="0" y1="0" x2="0" y2="5" stroke="#8da9ab" strokeWidth="1" strokeOpacity=".5" /></pattern></defs>
      {[0, max / 2, max].map(tick => <g key={tick} aria-hidden="true"><line x1={left} x2={w - right} y1={y(tick)} y2={y(tick)} stroke="#6d949b" strokeOpacity={tick === 0 ? '.65' : '.25'} /><text x={left - 7} y={y(tick) + 3.5} textAnchor="end" fontSize="11" fill="#bfd2d0">{metric.id === 'yield' ? exact(tick) : exact(tick / 1e6)}</text></g>)}
      {rows.map((row, i) => {
        const selected = row.year === selection.yearA || row.year === selection.yearB, inRange = row.year >= selection.yearA && row.year <= selection.yearB;
        return row.value === null ? <g key={row.year} data-harvest-gap={row.year}><title>{row.year}: no figure</title><rect x={x(i) - step * .36} y={top} width={step * .72} height={plotH} fill={`url(#${pattern})`} opacity=".75" /></g> :
          <g key={row.year} data-harvest-year={row.year} data-value={row.value}><title>{row.year} · {exact(row.value)} {metric.unit}{snapshot.records.find(r=>r.year===row.year)?.receipt.kind === "historical-publication" ? " · Historical USDA publication" : ""}</title><rect x={x(i) - step * .35} y={y(row.value)} width={step * .7} height={y(0) - y(row.value)} fill={color} opacity={selected ? 1 : inRange ? .83 : .38} stroke={selected ? '#fff0c9' : 'none'} strokeWidth={selected ? 1.4 : 0} rx="1" /></g>;
      })}
      {[2000, 2005, 2010, 2015, 2020, 2025].map(year => <text key={year} x={x(year - 2000)} y={h - 12} textAnchor="middle" fontSize="10.5" fill="#c2d7d5">{year}</text>)}
    </svg>
    <div className={styles.panelEndpoints}>{endpoints.map((row, i) => <div key={row.year}><span>{i === 0 ? 'A' : 'B'} · {row.year}</span><strong title={`${exact(row.value)} ${metric.unit}`}>{compact(row.value, metric)}</strong></div>)}<div><span>Change B − A</span><strong>{signed(metric.id === 'yield' ? Math.round((endpoints[1].value - endpoints[0].value) * 10) / 10 : (endpoints[1].value - endpoints[0].value) / 1e6)}{metric.id === 'yield' ? '' : 'm'}</strong></div></div>
  </article>;
}

function Accounting({ comparison }) {
  const terms = [{ id: 'area', label: 'More or fewer acres', value: comparison.areaTerm }, { id: 'yield', label: 'A better or worse yield', value: comparison.yieldTerm }];
  const max = Math.max(1, ...terms.map(t => Math.abs(t.value)));
  return <div className={styles.accounting} aria-label="Production difference accounting"><h3>Was it the acres or the yield?</h3><p>This splits the change in bushels in two. It is arithmetic. It does not say why the acres or the yield changed.</p>
    <div className={styles.accountingScale} aria-hidden="true"><span>Decrease</span><span>0</span><span>Increase</span></div>
    {terms.map(term => { const width = 50 * Math.abs(term.value) / max; return <div key={term.id} data-accounting-term={term.id} data-value={term.value} className={styles.accountingTerm}><div><span>{term.label}</span><strong>{signed(term.value)} bu</strong></div><div className={styles.diverge} aria-hidden="true"><b /><i style={{ left: `${term.value < 0 ? 50 - width : 50}%`, width: `${width}%`, background: term.value < 0 ? '#e4a08c' : '#8bc9b3' }} /></div></div>; })}
    <div className={styles.accountingTotal}><span>Change in bushels</span><strong data-production-change={comparison.productionChange}>{signed(comparison.productionChange)} bu</strong></div>
    <details><summary>How the numbers add up</summary><p>{HARVEST_ACCOUNTING_METHOD}</p></details>
  </div>;
}

function ExactTable({ selection }) {
  const byYear = new Map(snapshot.records.map(r => [r.year, r]));
  const years = HARVEST_YEARS.filter(y => y >= selection.yearA && y <= selection.yearB);
  return <details className={styles.exact}><summary>Every year from {selection.yearA} to {selection.yearB}</summary><p>Each year links to its USDA table. A year without a figure stays empty.</p><div role="region" aria-label="Exact annual harvest values" tabIndex={0} className="kfm-research-table"><table data-harvest-exact><thead><tr><th scope="col">Year</th><th scope="col">Acres planted, any use</th><th scope="col">Acres harvested for grain</th><th scope="col">Bushels an acre</th><th scope="col">Bushels</th><th scope="col">Source</th></tr></thead><tbody>{years.map(year => { const row = byYear.get(year), v = row?.crops[selection.crop]; return <tr key={year} data-unread={!row}><th scope="row">{year}</th><td>{v ? exact(v.plantedAcres) : '—'}</td><td>{v ? exact(v.harvestedAcres) : '—'}</td><td>{v ? exact(v.yieldBuPerAcre) : '—'}</td><td>{v ? exact(v.productionBu) : '—'}</td><td>{row ? <a href={row.receipt.url} target="_blank" rel="noreferrer">{row.receipt.kind === "historical-publication" ? "USDA historical publication ↗" : "USDA table ↗"}</a> : 'No figure'}</td></tr>; })}</tbody></table></div></details>;
}

export default function HarvestHistory() {
  const [selection, setSelection] = useState(null), [notice, setNotice] = useState(''), [failure, setFailure] = useState(''), [downloadStatus, setDownloadStatus] = useState('');
  useEffect(() => {
    let active = true, verified = false;
    const sync = () => { if (active && verified && window.location.pathname === HARVEST_ROUTE) { const next = harvestSelectionFromSearch(snapshot, window.location.search); setSelection(next.selection); setNotice(next.notice); } };
    validateHarvest(snapshot).then(() => { verified = true; sync(); }, () => { if (active) setFailure('The harvest figures did not load. You can read them at USDA with the links below.'); });
    window.addEventListener('popstate', sync); return () => { active = false; window.removeEventListener('popstate', sync); };
  }, []);
  const choose = useCallback(changes => {
    if (!selection) return;
    const next = harvestSelection(snapshot, { ...selection, ...changes });
    window.history.replaceState(window.history.state, '', harvestHistoryHref({ ...next, snapshotSha256: snapshot.projectionSha256 }));
    setSelection(next); setNotice(''); setDownloadStatus('');
  }, [selection]);
  const comparison = selection ? harvestComparison(snapshot, selection) : null;
  const crop = selection && harvestCrop(selection.crop), metric = selection && harvestMetric(selection.metric);
  const years = snapshot.records.map(r => r.year);
  function download(kind) {
    try {
      downloadReportText(`kfm-kansas-harvest-${selection.crop}-${selection.yearA}-${selection.yearB}.${kind}`, kind === 'csv' ? harvestCsv(snapshot, selection) : harvestExportJSON(snapshot, selection), kind === 'csv' ? 'text/csv;charset=utf-8' : 'application/json');
      setDownloadStatus(`${kind.toUpperCase()} is ready.`);
    } catch { setDownloadStatus('This browser could not prepare the download.'); }
  }
  const rows = selection ? harvestSeries(snapshot, crop.id, metric.id) : [], known = rows.filter(row => row.value !== null), sorted = known.toSorted((a, b) => b.value - a.value), most = sorted[0], least = sorted.at(-1);
  const [measured, unit] = metric ? WORDS[metric.id] : ['', ''], named = crop ? CROP_WORDS[crop.id] : '', average = known.reduce((sum, row) => sum + row.value, 0) / Math.max(1, known.length);
  const tell = i => rows[i].value === null ? `${rows[i].year}: no figure` : `${rows[i].year}: ${short(rows[i].value, metric.id)} ${unit}`;
  return <main className="kfm-look kfm-research-page" data-harvest-history={selection ? 'ready' : failure ? 'unavailable' : 'checking'}><div className="kfm-research-frame">
    <LabOpening question="How much does a harvest change from year to year?" busy={!selection && !failure}>
      <LabPicture note={selection ? <>One bar is one year of Kansas {named}. {measured}, in {unit}.</> : null}>{failure ? <Notice kind="error" title="These figures can't be shown right now">{failure}</Notice> : !selection ? <Notice kind="loading" title="Loading the harvest figures">Each one is checked against its source before it is shown.</Notice>
        : <RowsOverTime key={`${crop.id}-${metric.id}`} dates={rows.map(row => String(row.year))} rows={[{ name: '', items: rows.map(row => row.value === null ? null : [[0, row.value, crop.color]]) }]} max={most.value * 1.08} lines={[{ at: average, label: `Average ${short(average, metric.id === 'yield' ? 'yield' : metric.id).split('.')[0]}` }]} marks={rows.flatMap((row, i) => row.year % 5 ? [] : [{ i, text: String(row.year) }])} chosen={rows.indexOf(most)} name={`Kansas ${named}, ${measured.toLowerCase()} by year`} tell={tell} />}</LabPicture>
      {selection && <LabSay>{metric.id === 'yield' ? <>An acre of {named} made <strong>{short(most.value, 'yield')} bushels</strong> in its best year, {most.year}, and <strong>{short(least.value, 'yield')}</strong> in its worst, {least.year}.</> : <>The most was <strong>{short(most.value, metric.id)} {unit}</strong>, in {most.year}. The least was <strong>{short(least.value, metric.id)} million</strong>, in {least.year}.</>}</LabSay>}
      {selection && <LabControls>
        <label>Crop<select aria-label="Comparison crop" value={selection.crop} onChange={e => choose({ crop: e.target.value })}>{HARVEST_CROPS.map(c => <option key={c.id} value={c.id}>{c.id === 'wheat' ? 'Winter wheat' : c.label.replace(' grain', '')}</option>)}</select></label>
        <label>Measure<select aria-label="Chart measure" value={selection.metric} onChange={e => choose({ metric: e.target.value })}>{HARVEST_METRICS.map(m => <option key={m.id} value={m.id}>{WORDS[m.id][0]}</option>)}</select></label>
      </LabControls>}
    </LabOpening>
    {selection && <>
      {notice && <p className="kfm-research-boundary" role="status">{notice}</p>}
      <LabPart title="Two years side by side" hint={`${selection.yearA} and ${selection.yearB}`} asked={/[?&][ab]=/}><section id="harvest-comparison" className={styles.part} data-harvest-comparison={crop.id}>
        <div className="kfm-research-controls"><label>Year A<select aria-label="Harvest year A" value={selection.yearA} onChange={e => choose({ yearA: Number(e.target.value) })}>{years.filter(y => y < selection.yearB).map(y => <option key={y}>{y}</option>)}</select></label><label>Year B<select aria-label="Harvest year B" value={selection.yearB} onChange={e => choose({ yearB: Number(e.target.value) })}>{years.filter(y => y > selection.yearA).map(y => <option key={y}>{y}</option>)}</select></label></div>
        <div className={styles.comparisonGrid}><div><div className="kfm-research-table" role="region" tabIndex={0} aria-label={`${crop.label} in ${selection.yearA} and ${selection.yearB}`}><table data-harvest-comparison-table><thead><tr><th scope="col">{crop.label}</th><th scope="col">{selection.yearA}</th><th scope="col">{selection.yearB}</th><th scope="col">Change</th></tr></thead><tbody>{comparison.measures.map(m => <tr key={m.id}><th scope="row">{WORDS[m.id][0]}</th><td>{exact(m.first)}</td><td>{exact(m.second)}</td><td className={m.change < 0 ? styles.negative : styles.positive}>{signed(m.change)}</td></tr>)}</tbody></table></div><div className="kfm-research-actions"><a className="kfm-action" href={comparison.a.receipt.url} target="_blank" rel="noreferrer">{selection.yearA} source ↗</a><a className="kfm-action" href={comparison.b.receipt.url} target="_blank" rel="noreferrer">{selection.yearB} source ↗</a></div></div><Accounting comparison={comparison} /></div>
        <ExactTable selection={selection} />
      </section></LabPart>
      <LabPart title="All four crops" hint={WORDS[metric.id][0]}><section id="harvest-record" className={styles.part}>
        <p>All four pictures use the same scale, so their bars can be compared. The outlined bars are {selection.yearA} and {selection.yearB}. Touch a crop’s name to choose it.</p>
        <p>A bushel of one crop does not weigh the same as a bushel of another.</p>
        {snapshot.unreadYears.length > 0 && <div className={styles.chartLegend}><span><i className={styles.gapKey} />{snapshot.unreadYears.join(', ')}: no figure</span></div>}
        <div className={styles.grid}>{HARVEST_CROPS.map(c => <AnnualPanel key={c.id} crop={c} metric={metric} selection={selection} max={axisTop(metric)} choose={choose} />)}</div>
      </section></LabPart>
      <LabPart title="Sources and method"><section id="harvest-sources" className={styles.part}>
        <p>{HARVEST_LIMIT}</p>
<p>{HARVEST_SOURCE.provider}. USDA’s tables give all four crops for {snapshot.records.length} years. The 2013 overview request failed; the USDA January 2016 Crop Production summary supplies the revised estimates, corroborated by 2025 Kansas Farm Facts. {snapshot.unreadYears.length > 0 && `Annual overviews not retrieved: ${snapshot.unreadYears.join(', ')}; no estimated or alternate-year value is used. `}All {snapshot.records.length * HARVEST_CROPS.length} rows were checked: acres times yield gives the published harvest.</p><div className="kfm-source-receipt"><p>Original annual overview extraction processed <time dateTime={snapshot.capturedAt}>{snapshot.capturedAt}</time> · file check <code>{snapshot.projectionSha256}</code></p><details><summary>Links to each year’s table</summary><ul className={styles.receipts}>{snapshot.records.map(row => <li key={row.year}><a href={row.receipt.url} target="_blank" rel="noreferrer">{row.receipt.title} ↗</a><small>SHA-256 of {harvestReceiptKind(row.receipt)}, not raw provider bytes: <code>{harvestReceiptHash(row.receipt)}</code> · {harvestReceiptTime(row.receipt,snapshot)}</small>{row.receipt.kind === "historical-publication" && <small>{row.receipt.originalOverviewStatus}; <a href={row.receipt.corroboration.url} target="_blank" rel="noreferrer">2025 Kansas Farm Facts ↗</a> · second file check <code>{row.receipt.corroborationSha256}</code></small>}</li>)}</ul></details></div>
        <p>State Agriculture Overview and Crop Production · Kansas · crop years 2000–2025. <a href={harvestYearUrl(2025)} target="_blank" rel="noreferrer">2025 official agriculture overview ↗</a> Old figures may still be revised. This is not a live feed.</p>
        <p>{snapshot.records.length} of {HARVEST_YEARS.length} years are here, for {HARVEST_CROPS.length} crops: {snapshot.records.length * HARVEST_CROPS.length} yearly estimates.</p>
      </section></LabPart>
      <LabEnd>
        <GuidedReportActions small capture={() => harvestHistoryAttachment(selection)} />
        <button type="button" onClick={() => download('csv')}>Download these years (CSV)</button>
        <button type="button" onClick={() => download('json')}>Download the details (JSON)</button>
        <LabEndMore title="Related labs"><nav aria-label="Related labs" className={styles.related}><Link href="/labs/harvest-since-1866" prefetch={false}>These crops since 1866</Link><Link href="/data-library?show=outside&study=harvest" prefetch={false}>Crop archive</Link><Link href="/labs/county-drought" prefetch={false}>County drought &amp; wheat</Link><Link href="/labs/soil-profile" prefetch={false}>Soil profile</Link><Link href="/science/wheat-trade" prefetch={false}>Grain markets &amp; freight</Link></nav></LabEndMore>
        {downloadStatus && <p role="status">{downloadStatus}</p>}
      </LabEnd>
    </>}
  </div></main>;
}
