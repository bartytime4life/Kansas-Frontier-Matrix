'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import snapshot from './harvest-history.json' with { type: 'json' };
import { HARVEST_ROUTE, HARVEST_SOURCE, HARVEST_YEARS, HARVEST_CROPS, HARVEST_METRICS, HARVEST_LIMIT, HARVEST_ACCOUNTING_METHOD, harvestCrop, harvestMetric, harvestYearUrl, harvestReceiptKind, harvestReceiptHash, harvestReceiptTime, validateHarvest, harvestSelection, harvestSelectionFromSearch, harvestHistoryHref, harvestSeries, harvestComparison, harvestCsv, harvestExportJSON } from './harvest-model.mjs';
import { downloadReportText, harvestHistoryAttachment } from '../research-reports.mjs';
import GuidedReportActions from '../guided-report-actions.jsx';
import '../record-research.css';
import styles from './harvest-history.module.css';

const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const exact = value => value == null ? 'Not retrieved' : format.format(value);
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
  const label = `${crop.label}: ${metric.label}, ${metric.unit}; 2000 through 2025, ${snapshot.records.length} retained years. ${snapshot.unreadYears.length ? `No measurement is shown for ${snapshot.unreadYears.join(', ')}.` : 'All annual positions were retained.'} Same zero-based scale as the other crops.`;
  const endpoints = [rows.find(r => r.year === selection.yearA), rows.find(r => r.year === selection.yearB)];
  return <article className={styles.annualPanel} data-harvest-panel={crop.id} data-focused={active}>
    <div className={styles.panelHead}>
      <button type="button" onClick={() => choose({ crop: crop.id })} aria-pressed={active} className={styles.cropButton}><i style={{ background: color }} aria-hidden="true" />{crop.label}<small>{active ? 'Selected' : 'Compare this crop'}</small></button>
      <span className={styles.axisUnit}>{metric.axisUnit}</span>
    </div>
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className={styles.annualChart} data-harvest-chart={crop.id} data-plot-height={plotH} data-scale-max={max}>
      <title>{label}</title>
      <defs><pattern id={pattern} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><line x1="0" y1="0" x2="0" y2="5" stroke="#8da9ab" strokeWidth="1" strokeOpacity=".5" /></pattern></defs>
      {[0, max / 2, max].map(tick => <g key={tick} aria-hidden="true"><line x1={left} x2={w - right} y1={y(tick)} y2={y(tick)} stroke="#6d949b" strokeOpacity={tick === 0 ? '.65' : '.25'} /><text x={left - 7} y={y(tick) + 3.5} textAnchor="end" fontSize="11" fill="#bfd2d0">{metric.id === 'yield' ? exact(tick) : exact(tick / 1e6)}</text></g>)}
      {rows.map((row, i) => {
        const selected = row.year === selection.yearA || row.year === selection.yearB, inRange = row.year >= selection.yearA && row.year <= selection.yearB;
        return row.value === null ? <g key={row.year} data-harvest-gap={row.year}><title>{row.year}: annual overview not retrieved. No inferred value.</title><rect x={x(i) - step * .36} y={top} width={step * .72} height={plotH} fill={`url(#${pattern})`} opacity=".75" /></g> :
          <g key={row.year} data-harvest-year={row.year} data-value={row.value}><title>{row.year} · {exact(row.value)} {metric.unit}{snapshot.records.find(r=>r.year===row.year)?.receipt.kind === "historical-publication" ? " · Historical USDA publication" : ""}</title><rect x={x(i) - step * .35} y={y(row.value)} width={step * .7} height={y(0) - y(row.value)} fill={color} opacity={selected ? 1 : inRange ? .83 : .38} stroke={selected ? '#fff0c9' : 'none'} strokeWidth={selected ? 1.4 : 0} rx="1" /></g>;
      })}
      {[2000, 2005, 2010, 2015, 2020, 2025].map(year => <text key={year} x={x(year - 2000)} y={h - 12} textAnchor="middle" fontSize="10.5" fill="#c2d7d5">{year}</text>)}
    </svg>
    <div className={styles.panelEndpoints}>{endpoints.map((row, i) => <div key={row.year}><span>{i === 0 ? 'A' : 'B'} · {row.year}</span><strong title={`${exact(row.value)} ${metric.unit}`}>{compact(row.value, metric)}</strong></div>)}<div><span>Change B − A</span><strong>{signed(metric.id === 'yield' ? Math.round((endpoints[1].value - endpoints[0].value) * 10) / 10 : (endpoints[1].value - endpoints[0].value) / 1e6)}{metric.id === 'yield' ? '' : 'm'}</strong></div></div>
  </article>;
}

function Accounting({ comparison }) {
  const terms = [{ id: 'area', label: 'Harvested-area component', value: comparison.areaTerm }, { id: 'yield', label: 'Reported-yield component', value: comparison.yieldTerm }];
  const max = Math.max(1, ...terms.map(t => Math.abs(t.value)));
  return <div className={styles.accounting} aria-label="Production difference accounting"><span className="kfm-context-badge">Arithmetic · bushels</span><h3>Unpack the production difference</h3><p>Holding neither factor fixed, split the change symmetrically between harvested area and reported yield. These are accounting terms, not causal estimates.</p>
    <div className={styles.accountingScale} aria-hidden="true"><span>Decrease</span><span>0</span><span>Increase</span></div>
    {terms.map(term => { const width = 50 * Math.abs(term.value) / max; return <div key={term.id} data-accounting-term={term.id} data-value={term.value} className={styles.accountingTerm}><div><span>{term.label}</span><strong>{signed(term.value)} bu</strong></div><div className={styles.diverge} aria-hidden="true"><b /><i style={{ left: `${term.value < 0 ? 50 - width : 50}%`, width: `${width}%`, background: term.value < 0 ? '#e4a08c' : '#8bc9b3' }} /></div></div>; })}
    <div className={styles.accountingTotal}><span>Reported production B − A</span><strong data-production-change={comparison.productionChange}>{signed(comparison.productionChange)} bu</strong></div>
    <details><summary>How the calculation reconciles</summary><p>{HARVEST_ACCOUNTING_METHOD}</p></details>
  </div>;
}

function ExactTable({ selection }) {
  const byYear = new Map(snapshot.records.map(r => [r.year, r]));
  const years = HARVEST_YEARS.filter(y => y >= selection.yearA && y <= selection.yearB);
  return <details className={styles.exact}><summary>Exact selected crop years · {years.length} calendar positions</summary><p>Unread years remain gaps. Each reported row links to its actual USDA source.</p><div role="region" aria-label="Exact annual harvest values" tabIndex={0} className="kfm-research-table"><table data-harvest-exact><thead><tr><th scope="col">Year</th><th scope="col">All-purpose planted (ac)</th><th scope="col">Grain harvested (ac)</th><th scope="col">Yield (bu/ac)</th><th scope="col">Production (bu)</th><th scope="col">Source status</th></tr></thead><tbody>{years.map(year => { const row = byYear.get(year), v = row?.crops[selection.crop]; return <tr key={year} data-unread={!row}><th scope="row">{year}</th><td>{v ? exact(v.plantedAcres) : '—'}</td><td>{v ? exact(v.harvestedAcres) : '—'}</td><td>{v ? exact(v.yieldBuPerAcre) : '—'}</td><td>{v ? exact(v.productionBu) : '—'}</td><td>{row ? <a href={row.receipt.url} target="_blank" rel="noreferrer">{row.receipt.kind === "historical-publication" ? "USDA historical publication ↗" : "USDA table ↗"}</a> : 'Not retrieved'}</td></tr>; })}</tbody></table></div></details>;
}

export default function HarvestHistory() {
  const [selection, setSelection] = useState(null), [notice, setNotice] = useState(''), [failure, setFailure] = useState(''), [downloadStatus, setDownloadStatus] = useState('');
  useEffect(() => {
    let active = true, verified = false;
    const sync = () => { if (active && verified && window.location.pathname === HARVEST_ROUTE) { const next = harvestSelectionFromSearch(snapshot, window.location.search); setSelection(next.selection); setNotice(next.notice); } };
    validateHarvest(snapshot).then(() => { verified = true; sync(); }, () => { if (active) setFailure('The retained annual harvest receipt could not be verified. Read the original USDA source tables; no substitute values are shown.'); });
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
      setDownloadStatus(`${kind.toUpperCase()} prepared from the verified retained selection.`);
    } catch { setDownloadStatus('This browser could not prepare the download.'); }
  }
  return <main className="kfm-research-page" data-harvest-history={selection ? 'ready' : failure ? 'unavailable' : 'checking'}><div className="kfm-research-frame">
    <header className="kfm-research-nav"><Link href="/labs#research-labs" prefetch={false}>← Research collections</Link><strong>KANSAS FRONTIER MATRIX / AGRICULTURE</strong><nav><Link href="/labs/source-records?study=harvest" prefetch={false}>Crop archive</Link><Link href="/labs/reports" prefetch={false}>Your reports</Link><Link href="/science" prefetch={false}>Science tools</Link></nav></header>
    <section className={styles.hero}><div><span className="kfm-research-kicker">Agriculture &amp; soils · state harvest record</span><h1>The harvest<br />ledger.</h1><p>Four Kansas crops across a quarter-century of annual estimates. Follow the actual harvested area, reported yield and grain production. Compare two harvests, not a simulated trend.</p><p><Link href="/labs/harvest-since-1866" prefetch={false} style={{ color: '#e6ce95', display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>See these crops since 1866 →</Link></p></div><aside className={styles.receipt}><span className="kfm-context-badge">{selection ? 'Locally checked retained receipt' : 'Retained historical tables'}</span><strong>USDA NASS</strong><p>State Agriculture Overview and Crop Production · Kansas · crop years 2000–2025.</p><a href={harvestYearUrl(2025)} target="_blank" rel="noreferrer">2025 official agriculture overview ↗</a><small>Historical estimates may be revised. This is not a live feed.</small></aside></section>
    {failure ? <section className="kfm-research-panel"><h2>Source context unavailable</h2><p role="status">{failure}</p></section> : !selection ? <section className="kfm-research-panel" aria-busy="true"><p role="status">Checking the grouped source values and annual receipt fingerprints…</p></section> : <>
      {notice && <p className="kfm-research-boundary" role="status">{notice}</p>}
      <section className={styles.stats} aria-label="Retained harvest coverage"><div><strong>{snapshot.records.length} / {HARVEST_YEARS.length}</strong><span>Annual estimates retained</span></div><div><strong>{snapshot.records.length * HARVEST_CROPS.length}</strong><span>Crop-year estimates</span></div><div><strong>{HARVEST_CROPS.length}</strong><span>Named grain crops</span></div><div><strong>{snapshot.unreadYears.length === 1 ? snapshot.unreadYears[0] : snapshot.unreadYears.length}</strong><span>{snapshot.unreadYears.length === 1 ? 'Source capture unavailable' : 'Unread years'}</span></div></section>
      <section className="kfm-research-panel" aria-label="Harvest comparison controls"><h2>Choose a measure and two observed years</h2><div className="kfm-research-controls"><label>Comparison crop<select aria-label="Comparison crop" value={selection.crop} onChange={e => choose({ crop: e.target.value })}>{HARVEST_CROPS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label><label>Chart measure<select aria-label="Chart measure" value={selection.metric} onChange={e => choose({ metric: e.target.value })}>{HARVEST_METRICS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label><label>Harvest year A<select aria-label="Harvest year A" value={selection.yearA} onChange={e => choose({ yearA: Number(e.target.value) })}>{years.filter(y => y < selection.yearB).map(y => <option key={y}>{y}</option>)}</select></label><label>Harvest year B<select aria-label="Harvest year B" value={selection.yearB} onChange={e => choose({ yearB: Number(e.target.value) })}>{years.filter(y => y > selection.yearA).map(y => <option key={y}>{y}</option>)}</select></label></div><div className="kfm-research-actions"><a className="kfm-action" href="#harvest-record">Annual charts ↓</a><a className="kfm-action" href="#harvest-comparison">Two-year comparison ↓</a><a className="kfm-action" href="#harvest-downloads">Download or report ↓</a></div></section>
      <section className="kfm-research-panel" id="harvest-record"><div className={styles.sectionHead}><div><span className="kfm-context-badge">The record · 2000–2025</span><h2>{metric.label} by crop</h2></div><span className={styles.unitPill}>{metric.unit}</span></div><p>Four separate zero-based charts share the same numerical scale. The gold-outlined bars mark years A and B; muted bars are outside the selected comparison interval. Click a crop heading or use the crop selector to change the detailed comparison.</p><div className={styles.chartLegend}>{snapshot.unreadYears.length > 0 && <span><i className={styles.gapKey} />{snapshot.unreadYears.join(', ')}: annual {snapshot.unreadYears.length === 1 ? 'table' : 'tables'} not retrieved</span>}<span><i className={styles.selectedKey} />Selected comparison years</span></div><div className={styles.grid}>{HARVEST_CROPS.map(c => <AnnualPanel key={c.id} crop={c} metric={metric} selection={selection} max={axisTop(metric)} choose={choose} />)}</div><p className="kfm-research-boundary">{HARVEST_LIMIT}</p></section>
      <section className="kfm-research-panel" id="harvest-comparison" data-harvest-comparison={crop.id}><div className={styles.sectionHead}><div><span className="kfm-context-badge">Selected estimates · native units</span><h2>{crop.label} · {selection.yearA} versus {selection.yearB}</h2></div><span className={styles.unitPill}>B − A</span></div><div className={styles.comparisonGrid}><div><div className="kfm-research-table" role="region" tabIndex={0} aria-label="Two-year reported harvest comparison"><table data-harvest-comparison-table><thead><tr><th scope="col">Measure</th><th scope="col">{selection.yearA}</th><th scope="col">{selection.yearB}</th><th scope="col">Change</th></tr></thead><tbody>{comparison.measures.map(m => <tr key={m.id}><th scope="row">{m.label}<small className={styles.cellUnit}>{m.unit}</small></th><td>{exact(m.first)}</td><td>{exact(m.second)}</td><td className={m.change < 0 ? styles.negative : styles.positive}>{signed(m.change)}</td></tr>)}</tbody></table></div><div className="kfm-research-actions"><a className="kfm-action" href={comparison.a.receipt.url} target="_blank" rel="noreferrer">{selection.yearA} source ↗</a><a className="kfm-action" href={comparison.b.receipt.url} target="_blank" rel="noreferrer">{selection.yearB} source ↗</a></div></div><Accounting comparison={comparison} /></div><ExactTable selection={selection} /></section>
      <section className="kfm-research-panel" id="harvest-downloads"><span className="kfm-context-badge">Take the source with you</span><h2>Download or create a research report</h2><p>The CSV includes every calendar position from {selection.yearA} to {selection.yearB} for {crop.label}, with empty fields for an unread year. The JSON includes all four crops, annual source receipts and the exact selected accounting calculation.</p><div className="kfm-research-actions"><button type="button" className="kfm-primary" onClick={() => download('csv')}>Download selected range CSV</button><button type="button" onClick={() => download('json')}>JSON + complete source receipt</button></div><p role="status" className="kfm-research-status">{downloadStatus}</p><GuidedReportActions capture={() => harvestHistoryAttachment(selection)} label={`Report on ${crop.label}: ${selection.yearA} vs ${selection.yearB}`} description="Capture the selected measure for the two observed years, all four native values and reconciled production-change terms, both annual source receipts, and a capture-pinned replay link. The full range remains available as free CSV and JSON." /></section>
      <section className="kfm-research-panel"><h2>Source receipt &amp; related research</h2><p>{HARVEST_SOURCE.provider}. The retained USDA sources provide four exact crop records for {snapshot.records.length} years. The 2013 overview request failed; the USDA January 2016 Crop Production summary supplies the revised estimates, corroborated by 2025 Kansas Farm Facts. {snapshot.unreadYears.length > 0 && `Annual overviews not retrieved: ${snapshot.unreadYears.join(', ')}; no estimated or alternate-year value is used. `}All {snapshot.records.length * HARVEST_CROPS.length} retained crop-year rows reconcile published area × yield to published production.</p><div className="kfm-source-receipt"><p>Original annual overview extraction processed <time dateTime={snapshot.capturedAt}>{snapshot.capturedAt}</time> · retained projection SHA-256 <code>{snapshot.projectionSha256}</code></p><details><summary>Annual source links and receipt fingerprints</summary><ul className={styles.receipts}>{snapshot.records.map(row => <li key={row.year}><a href={row.receipt.url} target="_blank" rel="noreferrer">{row.receipt.title} ↗</a><small>SHA-256 of {harvestReceiptKind(row.receipt)}, not raw provider bytes: <code>{harvestReceiptHash(row.receipt)}</code> · {harvestReceiptTime(row.receipt,snapshot)}</small>{row.receipt.kind === "historical-publication" && <small>{row.receipt.originalOverviewStatus}; <a href={row.receipt.corroboration.url} target="_blank" rel="noreferrer">2025 Kansas Farm Facts ↗</a> · transcribed corroboration SHA-256 <code>{row.receipt.corroborationSha256}</code></small>}</li>)}</ul></details></div><div className="kfm-research-actions"><Link className="kfm-action" href="/labs/source-records?study=harvest" prefetch={false}>Paged crop archive</Link><Link className="kfm-action" href="/labs/county-drought" prefetch={false}>County drought &amp; wheat</Link><Link className="kfm-action" href="/labs/soil-profile" prefetch={false}>Measured soil profiles</Link><Link className="kfm-action" href="/science/wheat-trade" prefetch={false}>Grain markets &amp; freight</Link></div></section>
    </>}
  </div></main>;
}

