'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { PUBLIC_LAB_SNAPSHOTS } from '../public-snapshots.mjs';
import { loadPublicLabSnapshot } from '../snapshot-loader.mjs';
import { signalCatalog, analyzeSignals, SIGNAL_PRESETS } from '../signal-model.mjs';
import { encodeWorkbenchView, decodeWorkbenchView } from '../workbench-view.mjs';
import NotebookPanel from '../NotebookPanel.jsx';
import Fold from '../../compare/fold';
import compare from '../../compare/compare.module.css';
import styles from './signals.module.css';

const SOURCE_IDS = ['climate-stripes', 'energy-shift', 'river-memory', 'tornado-tracks', 'shaking-ground'];
const SOURCE_BINDINGS = Object.fromEntries(SOURCE_IDS.map(id => [id, PUBLIC_LAB_SNAPSHOTS[id]?.sha256]).filter(([, hash]) => hash));
const INITIAL = SIGNAL_PRESETS[0]?.controls || { x: '', y: '', from: 1960, to: 2024, lag: 0, transform: 'raw' };
const TRANSFORMS = { raw: 'The figures as recorded', detrended: 'With the long climb or fall removed', difference: 'The change from year to year' };
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const precise = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });
const finite = value => typeof value === 'number' && Number.isFinite(value);
const fmt = value => finite(value) ? number.format(value) : 'Unavailable';
const coeff = value => finite(value) ? value.toFixed(3) : '—';
const csvCell = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
const toCSV = rows => rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
const excludedCount = value => Array.isArray(value) ? value.length : finite(value) ? value : 0;

function download(content, filename, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function useSignalBundles() {
  const [bundles, setBundles] = useState({}), [states, setStates] = useState(() => Object.fromEntries(SOURCE_IDS.map(id => [id, 'loading']))), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    for (const id of SOURCE_IDS) {
      if (bundles[id]) continue;
      loadPublicLabSnapshot(id, { signal: controller.signal }).then(result => {
        if (controller.signal.aborted) return;
        if (result.state === 'ready') setBundles(current => ({ ...current, [id]: result.bundle }));
        setStates(current => ({ ...current, [id]: result.state }));
      }).catch(() => { if (!controller.signal.aborted) setStates(current => ({ ...current, [id]: 'offline' })); });
    }
    return () => controller.abort();
    // A retry fetches only missing bundles. Incoming bundles do not restart in-flight requests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);
  return { bundles, states, retry: () => { setStates(() => Object.fromEntries(SOURCE_IDS.map(id => [id, bundles[id] ? 'ready' : 'loading']))); setAttempt(value => value + 1); } };
}

// The five starting pairs, asked the way a person would.
const QUESTIONS = {
  'rain-and-tornadoes': 'Do wet years bring more tornadoes?', 'energy-transition': 'Did coal fall as wind power grew?',
  'warmth-and-energy': 'Do homes use less energy in warmer years?', 'rain-and-river': 'Does more rain mean a fuller Kansas River?',
  'quake-thresholds': 'Do small and larger earthquakes rise together?',
};
function RecordPick({ side, label, selected, catalog, onChange }) {
  const families = [...new Set(catalog.map(item => item.family))], known = catalog.some(item => item.id === selected);
  return <label><span><i data-side={side}/>{label}</span><select aria-label={label} value={selected} onChange={event => onChange(event.target.value)} disabled={!catalog.length}>
    {!known && <option value={selected}>{selected ? 'Loading…' : 'Choose a record'}</option>}
    {families.map(family => <optgroup key={family} label={family}>{catalog.filter(item => item.family === family).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</optgroup>)}
  </select></label>;
}
/** One plain sentence for the answer. The cut-offs are written in docs/compare.md. */
function reading(analysis, years, { transform, lag }) {
  const link = analysis.pearson;
  if (!years) return 'No year has both figures. Choose other years or another record.';
  if (!finite(link) && /variation/.test(analysis.reason ?? '')) return `Over ${years} years, at least one of the two never changed, so there is no pattern to look for.`;
  if (!finite(link)) return `Only ${years} ${years === 1 ? 'year has' : 'years have'} both figures, too few to say.`;
  const what = transform === 'difference' ? 'the changes from one year to the next' : transform === 'detrended' ? 'the two, with each one’s long climb or fall taken out,' : 'the two';
  const size = Math.abs(link), often = size >= .7 ? 'mostly' : size >= .4 ? 'often' : 'sometimes';
  const says = size < .2 ? `${what} show no clear pattern` : `${what} ${often} moved ${link > 0 ? 'the same way' : 'in opposite ways'}`;
  return `Over ${years} years, ${says}${Number(lag) ? `, with the second record taken ${Math.abs(lag)} ${Math.abs(lag) === 1 ? 'year' : 'years'} ${lag > 0 ? 'later' : 'earlier'}` : ''}.${years < 10 ? ' That is few years, so chance could explain it.' : ''}`;
}

function pointKey(event, pairs, row, onSelect) {
  if (['Enter', ' '].includes(event.key)) { event.preventDefault(); onSelect(row.year); return; }
  const step = ['ArrowRight', 'ArrowUp'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowDown'].includes(event.key) ? -1 : 0;
  if (!step) return;
  event.preventDefault();
  const index = pairs.findIndex(pair => pair.year === row.year), target = pairs[Math.max(0, Math.min(pairs.length - 1, index + step))];
  onSelect(target.year);
  event.currentTarget.ownerSVGElement?.querySelector(`[data-pair-year="${target.year}"]`)?.focus();
}

function pathFor(rows, field, scaleX, scaleY) {
  let path = '', previous = null;
  for (const row of rows) {
    if (!finite(row[field])) { previous = null; continue; }
    path += `${previous !== null && row.year === previous + 1 ? 'L' : 'M'}${scaleX(row.year).toFixed(2)},${scaleY(row[field]).toFixed(2)} `;
    previous = row.year;
  }
  return path.trim();
}

function Overlay({ pairs, x, y, selectedYear, onSelect, lag }) {
  const marks = pairs.filter(row => finite(row.zX) || finite(row.zY)), width = 760, height = 300;
  if (!marks.length) return <div className={styles.emptyChart}>No line to draw: no years have both figures. Choose other years or another record.</div>;
  const minYear = Math.min(...marks.map(row => row.year)), maxYear = Math.max(...marks.map(row => row.year));
  const extent = Math.max(2, ...marks.flatMap(row => [Math.abs(row.zX || 0), Math.abs(row.zY || 0)]));
  const sx = year => 55 + (year - minYear) / (maxYear - minYear || 1) * (width - 85), sy = value => 140 - value / extent * 100;
  const selected = pairs.find(row => row.year === selectedYear), years = [...new Set([minYear, Math.round((minYear + maxYear) / 2), maxYear])];
  return <><svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label={`Standardized annual ${x?.label || 'X'} and ${y?.label || 'Y'} overlay. X-year ${minYear} to ${maxYear}; Y is shifted by ${lag} years. Choose a point or use the paired-year table.`}>
    {[-2, -1, 0, 1, 2].filter(value => Math.abs(value) <= extent).map(value => <g key={value}><line x1="55" y1={sy(value)} x2={width - 30} y2={sy(value)} stroke={value === 0 ? '#6b8d99' : '#aac7d01e'} strokeDasharray={value === 0 ? undefined : '3 4'}/><text className={value % 2 ? styles.minorTick : undefined} x="43" y={sy(value) + 4} textAnchor="end">{value > 0 ? '+' : ''}{value}</text></g>)}
    {years.map(year => <g key={year}><line x1={sx(year)} y1="31" x2={sx(year)} y2="249" stroke="#a7c6d014"/><text x={sx(year)} y="272" textAnchor={year === maxYear ? "end" : "middle"}>{year}</text></g>)}
    <text x="55" y="19">Above or below its own average</text><path d={pathFor(marks, 'zX', sx, sy)} fill="none" stroke="#e8bf72" strokeWidth="2.2"/><path d={pathFor(marks, 'zY', sx, sy)} fill="none" stroke="#70d6da" strokeWidth="2.2"/>
    {selected && <line x1={sx(selected.year)} y1="30" x2={sx(selected.year)} y2="249" stroke="#fff4cf" strokeDasharray="3 4"/>}
    {marks.map(row => <g key={row.year}>{[['zX', '#e8bf72'], ['zY', '#70d6da']].filter(([key]) => finite(row[key])).map(([key, color]) => <circle key={key} cx={sx(row.year)} cy={sy(row[key])} r={row.year === selectedYear ? 5 : 2.6} fill={color} stroke={row.year === selectedYear ? '#fff9e7' : 'transparent'} onClick={() => onSelect(row.year)} onFocus={() => onSelect(row.year)} data-pair-year={key === 'zX' ? row.year : undefined} tabIndex={key === 'zX' ? row.year === selectedYear ? 0 : -1 : undefined} role={key === 'zX' ? 'button' : undefined} aria-label={key === 'zX' ? `Inspect pair ${row.xYear} / ${row.yYear}` : undefined} onKeyDown={event => pointKey(event, pairs, row, onSelect)}><title>{row.xYear} / {row.yYear} · {key === 'zX' ? 'X' : 'Y'} z = {precise.format(row[key])}</title></circle>)}</g>)}
  </svg><div className={styles.legend}><span><i/><b>{x?.label}</b></span><span><i/><b>{y?.label}</b></span></div></>;
}

function Scatter({ pairs, x, y, fit, selectedYear, onSelect }) {
  if (!pairs.length) return <div className={styles.emptyChart}>No year has both figures.</div>;
  const width = 620, height = 370, xs = pairs.map(row => row.x), ys = pairs.map(row => row.y), minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const padX = (maxX - minX || Math.abs(maxX) || 1) * .08, padY = (maxY - minY || Math.abs(maxY) || 1) * .08;
  const lowX = minX - padX, highX = maxX + padX, lowY = minY - padY, highY = maxY + padY;
  const sx = value => 85 + (value - lowX) / (highX - lowX) * 495, sy = value => 290 - (value - lowY) / (highY - lowY) * 240;
  const ticksX = Array.from({ length: 4 }, (_, index) => minX + (maxX - minX) * index / 3), ticksY = Array.from({ length: 4 }, (_, index) => minY + (maxY - minY) * index / 3);
  const unique = values => [...new Set(values)];
  return <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label={`Annual signal scatter plot. ${pairs.length} complete pairs. Horizontal axis X ${x?.unit || ''}; vertical axis Y ${y?.unit || ''}. Select a point or use the paired-year table.`}>
    <defs><clipPath id="signal-scatter-clip"><rect x="85" y="30" width="495" height="260"/></clipPath></defs>
    {unique(ticksX).map(value => <g key={value}><line x1={sx(value)} x2={sx(value)} y1="30" y2="290" stroke="#abc4ce20"/><text x={sx(value)} y="314" textAnchor="middle">{fmt(value)}</text></g>)}
    {unique(ticksY).map(value => <g key={value}><line y1={sy(value)} y2={sy(value)} x1="85" x2="580" stroke="#abc4ce20"/><text x="75" y={sy(value) + 4} textAnchor="end">{fmt(value)}</text></g>)}
    <line x1="85" x2="580" y1="290" y2="290" stroke="#8fadb8"/><line x1="85" x2="85" y1="30" y2="290" stroke="#8fadb8"/>
    <g clipPath="url(#signal-scatter-clip)">{finite(fit.slope) && finite(fit.intercept) && <line x1={sx(lowX)} y1={sy(fit.intercept + fit.slope * lowX)} x2={sx(highX)} y2={sy(fit.intercept + fit.slope * highX)} stroke="#f0d59b" strokeWidth="1.6" strokeDasharray="6 4"/>}{pairs.map((row, index) => <circle key={row.year} cx={sx(row.x)} cy={sy(row.y)} r={selectedYear === row.year ? 6 : 4} fill={selectedYear === row.year ? '#f0d59b' : '#70d6da'} fillOpacity={selectedYear === row.year ? 1 : .45 + index / pairs.length * .5} stroke={selectedYear === row.year ? '#fff8e4' : '#0b2635'} strokeWidth="1" data-pair-year={row.year} role="button" tabIndex={selectedYear === row.year ? 0 : -1} aria-label={`Inspect pair ${row.xYear} / ${row.yYear}: X ${fmt(row.x)}, Y ${fmt(row.y)}`} onClick={() => onSelect(row.year)} onFocus={() => onSelect(row.year)} onKeyDown={event => pointKey(event, pairs, row, onSelect)}><title>{row.xYear} / {row.yYear} · X {fmt(row.x)} · Y {fmt(row.y)}</title></circle>)}</g>
    <text x="332" y="347" textAnchor="middle">First record · {x?.unit || 'units'}</text><text className={styles.sideUnit} x="18" y="160" textAnchor="middle" transform="rotate(-90 18 160)">Second record · {y?.unit || 'units'}</text><text className={styles.topUnit} x="85" y="22">Second record · {y?.unit || 'units'}</text>
  </svg>;
}

function Coverage({ axis, entry, coverage, bundle }) {
  const excluded = Array.isArray(coverage?.excluded) ? coverage.excluded : [], gaps = coverage?.missingYears || [];
  const snapshot = PUBLIC_LAB_SNAPSHOTS[entry?.story];
  return <article className={styles.source}><span>{axis}</span><h3>{entry?.label || 'Loading…'}</h3><p>{entry?.method || coverage?.method || 'Annual aggregation is defined by the named source and its source coverage.'}</p>
    <p><b>Years:</b> {entry?.from ?? '—'}–{entry?.to ?? '—'} · <b>Units:</b> {entry?.unit || '—'}<br/><b>Full years:</b> {finite(coverage?.eligible) ? coverage.eligible : coverage?.rows?.length ?? '—'} · <b>Years left out:</b> {excludedCount(coverage?.excluded)}</p>
    {gaps.length > 0 && <p><b>Missing years:</b> {gaps.join(', ')}</p>}
    {excluded.length > 0 && <details><summary>{excluded.length} {excluded.length === 1 ? 'year' : 'years'} left out, and why</summary><p>{excluded.map(row => `${row.year}: ${row.reason}${finite(row.count) && finite(row.expected) ? ` (${row.count}/${row.expected} observations)` : ''}`).join('; ')}</p></details>}
    {(bundle?.sources || []).map((source, index) => <p key={index}>{source.url ? <a href={source.url} target="_blank" rel="noreferrer">{source.name || 'Provider source'} ↗</a> : source.name}</p>)}
    {snapshot && <><p>Copied from the source on {snapshot.retrievedAt.slice(0, 10)} · <a href={snapshot.path} download>download this record</a></p><code>SHA-256 {snapshot.sha256}</code></>}
  </article>;
}

export default function SignalStudio() {
  const { bundles, states, retry } = useSignalBundles();
  const [controls, setControls] = useState({ ...INITIAL }), [selectedYear, setSelectedYear] = useState(null), [preset, setPreset] = useState(SIGNAL_PRESETS[0]?.id || ''), [notice, setNotice] = useState(''), [shareURL, setShareURL] = useState(''), [asked, setAsked] = useState('');
  const restored = useRef(false);
  const catalog = useMemo(() => signalCatalog(bundles), [bundles]);
  const analysis = useMemo(() => analyzeSignals(bundles, controls), [bundles, controls]);
  const pairs = analysis.pairs || [], selected = pairs.find(row => row.year === selectedYear) || pairs.at(-1), chosenYear = selected?.year ?? null;
  const loadedCount = SOURCE_IDS.filter(id => states[id] === 'ready').length, loading = SOURCE_IDS.some(id => !states[id] || states[id] === 'loading'), failed = SOURCE_IDS.filter(id => ['offline', 'waiting'].includes(states[id]));
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
    if (!active || restored.current) return;
    restored.current = true;
    const params = new URLSearchParams(window.location.search), token = params.get('view');
    if (params.has('investigation')) { setAsked('saved'); return; }
    if (token) {
      const view = decodeWorkbenchView(token, { workspace: 'signal', sourceBindings: SOURCE_BINDINGS });
      if (view) { setControls({ ...INITIAL, ...view.state }); setSelectedYear(view.state.selectedYear ?? null); setPreset(''); setNotice('This is the comparison you were sent, with the same figures.'); }
      else setNotice('This link was made with older figures or is incomplete, so the usual pair is shown.');
    } else if (params.has('preset')) {
      const match = SIGNAL_PRESETS.find(item => item.id === params.get('preset'));
      if (match) { setControls({ ...INITIAL, ...match.controls }); setPreset(match.id); }
    } else if (params.has('a') && params.has('b') && [params.get('a'), params.get('b')].every(id => /^[\w:.-]{3,60}$/.test(id))) {
      const year = (name, other) => /^(1[89]|20)\d\d$/.test(params.get(name) || '') ? Number(params.get(name)) : other;
      setControls({ ...INITIAL, x: params.get('a'), y: params.get('b'), from: year('from', 1800), to: year('to', 2100) }); setPreset('');
    }
    });
    return () => { active = false; };
  }, []);
  // The pair stays in the address, so Back, Reload and a copied address keep it.
  const tellAddress = words => { const url = new URL(window.location.href); for (const name of ['a', 'b', 'from', 'to', 'preset', 'view', 'investigation']) url.searchParams.delete(name); for (const [name, value] of Object.entries(words)) url.searchParams.set(name, value); window.history.replaceState(window.history.state, '', url); };
  // A new record starts with every year that both records have.
  const choose = (key, id) => {
    const next = { ...controls, [key]: id }, first = catalog.find(item => item.id === next.x), second = catalog.find(item => item.id === next.y);
    if (first && second) { const from = Math.max(first.from, second.from), to = Math.min(first.to, second.to); if (from <= to) Object.assign(next, { from, to }); }
    setControls(next); setSelectedYear(null); setPreset(''); setShareURL(''); setNotice(''); tellAddress({ a: next.x, b: next.y, from: next.from, to: next.to });
  };
  const update = (key, value) => { setControls(current => ({ ...current, [key]: value })); setPreset(''); setShareURL(''); };
  const changePreset = item => { setControls({ ...INITIAL, ...item.controls }); setSelectedYear(null); setPreset(item.id); setShareURL(''); setNotice(''); tellAddress({ preset: item.id }); };
  const downloadPairs = () => {
    const rows = [['X year', 'Y year', `X ${analysis.x?.label || ''} (${analysis.x?.unit || ''}); ${controls.transform}`, `Y ${analysis.y?.label || ''} (${analysis.y?.unit || ''}); ${controls.transform}`, 'Recorded X annual value', 'Recorded Y annual value', 'X standardized z', 'Y standardized z'], ...pairs.map(row => [row.xYear, row.yYear, row.x, row.y, row.rawX, row.rawY, row.zX, row.zY])];
    download(toCSV(rows), 'kfm-signal-pairs.csv', 'text/csv;charset=utf-8'); setNotice(`${pairs.length} years downloaded.`);
  };
  const receipt = () => {
    download(JSON.stringify({ schema: 'kfm-signal-investigation-v1', generatedAt: new Date().toISOString(), controls, selectedYear: chosenYear, sourceBindings: SOURCE_BINDINGS, selectionBindings: analysis.bindings, x: analysis.x, y: analysis.y, bounds: analysis.bounds, count: pairs.length, excluded: analysis.excluded, coverage: analysis.coverage, statistics: { pearson: analysis.pearson, spearman: analysis.spearman, rSquared: analysis.rSquared, slope: analysis.slope, intercept: analysis.intercept, reason: analysis.reason }, lagProfile: analysis.lagProfile, methods: ['Annual values are joined by calendar year; a positive lag pairs X(t) with Y(t + lag). Both source years must fall within the selected period.', 'Only complete finite pairs enter transformations, standardization and descriptive statistics. No interpolation or imputation.', 'Neighboring years can be autocorrelated. Shared trends and serial dependence can inflate raw associations.', 'Scanning 11 lags is exploratory; there is no significance claim or best causal lag.', 'No causal inference, hypothesis testing, p-values or adjustment for multiple exploration.'], pairs }, null, 2) + '\n', 'kfm-signal-investigation.json');
    setNotice('Downloaded, with every figure, step and source.');
  };
  const share = async () => {
    const url = new URL('/compare?what=records', window.location.origin);
    url.searchParams.set('view', encodeWorkbenchView({ workspace: 'signal', state: { ...controls, selectedYear: chosenYear }, sourceBindings: SOURCE_BINDINGS }));
    setShareURL(url.href);
    try { await navigator.clipboard.writeText(url.href); setNotice('Link copied. It opens this same comparison.'); }
    catch { setNotice('Copy the link below.'); }
  };
  const swapSignals = () => { setControls(current => ({ ...current, x: current.y, y: current.x, lag: -(Number(current.lag) || 0) })); setPreset(''); setShareURL(''); setNotice('Swapped.'); };
  const commonPeriod = () => {
    if (!analysis.x || !analysis.y) return;
    const from = Math.max(Number(analysis.x.from), Number(analysis.y.from)), to = Math.min(Number(analysis.x.to), Number(analysis.y.to));
    if (finite(from) && finite(to) && from <= to) { setControls(current => ({ ...current, from, to })); setPreset(''); setShareURL(''); setNotice('Now using every year both records have.'); }
  };
  const restoreNotebook = entry => { setControls({ ...INITIAL, ...entry.state }); setSelectedYear(entry.state.selectedYear ?? null); setPreset(''); setNotice('This is the comparison you saved.'); setShareURL(''); tellAddress({ investigation: entry.id }); };
  return <div className={styles.page}>
      <section className={compare.pick} aria-label="Two records">
        <label><span>Start with a question</span><select aria-label="Start with a question" value={preset} onChange={event => { const item = SIGNAL_PRESETS.find(entry => entry.id === event.target.value); if (item) changePreset(item); }}>{!preset && <option value="">Your own pair</option>}{SIGNAL_PRESETS.map(item => <option key={item.id} value={item.id}>{QUESTIONS[item.id] || item.title}</option>)}</select></label>
        <RecordPick side="a" label="First record" selected={controls.x} catalog={catalog} onChange={value => choose('x', value)}/>
        <RecordPick side="b" label="Second record" selected={controls.y} catalog={catalog} onChange={value => choose('y', value)}/>
      </section>
      {loading && <p className={styles.status} role="status">Loading the records, {loadedCount} of {SOURCE_IDS.length}…</p>}
      {failed.length > 0 && <p className={`${styles.status} ${styles.error}`} role="status">{failed.length === 1 ? 'One group of records' : `${failed.length} groups of records`} did not load. The others still work. <button type="button" onClick={retry}>Try again</button></p>}
      {notice && <p className={styles.status} role="status">{notice}</p>}
      {shareURL && <label className={styles.shareBox}>Link to this comparison<input readOnly value={shareURL} aria-label="Link to this comparison" onFocus={event => event.target.select()}/></label>}
      <section className={compare.answer} aria-labelledby="two-records">
        <h2 id="two-records">{analysis.x && analysis.y ? `${analysis.x.label} and ${analysis.y.label}`.replaceAll(' · ', ' ') : 'Two records'}{pairs.length > 0 && <small> {pairs[0].xYear} to {pairs.at(-1).xYear}</small>}</h2>
        {analysis.x && analysis.y && <p className={compare.lead}>{reading(analysis, pairs.length, controls)}</p>}
        <div className={styles.plot}><Overlay pairs={pairs} x={analysis.x} y={analysis.y} selectedYear={chosenYear} onSelect={setSelectedYear} lag={Number(controls.lag) || 0}/><p className={styles.plotFooter}>Each line has its own scale, centered on its own average, so compare the shapes and not the heights. Choose a year to see its figures.</p></div>
        {selected && <dl className={compare.year} aria-label="The year you chose"><div><dt>Year</dt><dd>{selected.xYear === selected.yYear ? selected.xYear : `${selected.xYear} and ${selected.yYear}`}</dd></div><div data-side="a"><dt>{analysis.x?.label}</dt><dd>{fmt(selected.rawX)} <small>{analysis.x?.unit}</small></dd></div><div data-side="b"><dt>{analysis.y?.label}</dt><dd>{fmt(selected.rawY)} <small>{analysis.y?.unit}</small></dd></div></dl>}
        <p className={compare.note}>Two records can move together by chance, or because a third thing moves both. This does not show that one causes the other.</p>
      </section>
      <div className={compare.take}><button type="button" className="kfm-main" onClick={share}>Copy a link to this</button><button type="button" onClick={downloadPairs} disabled={!pairs.length}>Download the years</button><button type="button" onClick={() => window.print()} disabled={!pairs.length}>Print</button></div>
      <h2 className={compare.more}>More ways to compare</h2>
      <Fold title="Every year in a table" paper><div className={styles.tableScroll}><table className={styles.table}><caption className={styles.srOnly}>Every year with both figures.</caption><thead><tr><th scope="col">First record, year</th><th scope="col">Second record, year</th><th scope="col">First · {analysis.x?.unit || 'value'}</th><th scope="col">Second · {analysis.y?.unit || 'value'}</th><th scope="col">First, as recorded</th><th scope="col">Second, as recorded</th></tr></thead><tbody>{pairs.map(row => <tr key={row.year} aria-selected={chosenYear === row.year}><td><button type="button" onClick={() => setSelectedYear(row.year)} aria-label={`Show ${row.xYear} / ${row.yYear}`}>{row.xYear}</button></td><td>{row.yYear}</td><td>{fmt(row.x)}</td><td>{fmt(row.y)}</td><td>{fmt(row.rawX)}</td><td>{fmt(row.rawY)}</td></tr>)}{!pairs.length && <tr><td colSpan={6}>No year has both figures. Choose other years or another record.</td></tr>}</tbody></table></div></Fold>
      <Fold title="How strong is the link?" about="One dot for each year"><div className={styles.plot}><Scatter pairs={pairs} x={analysis.x} y={analysis.y} fit={analysis} selectedYear={chosenYear} onSelect={setSelectedYear}/><p className={styles.plotFooter}>Each dot is one year, the first record across and the second up. The dashed line is the straight line that fits best.</p></div><section className={styles.statistics} aria-label="Descriptive association statistics"><div className={styles.stat}><span>Years with both</span><strong>{pairs.length}</strong><small>{excludedCount(analysis.excluded)} years left out</small></div><div className={styles.stat}><span>Straight-line link (Pearson r)</span><strong>{coeff(analysis.pearson)}</strong><small>−1 to 1; near 0 means no pattern</small></div><div className={styles.stat}><span>Rank link (Spearman ρ)</span><strong>{coeff(analysis.spearman)}</strong><small>−1 to 1, using order only</small></div><div className={styles.stat}><span>Share explained by the line (R²)</span><strong>{coeff(analysis.rSquared)}</strong><small>0 to 1</small></div><div className={styles.stat}><span>Slope of the line</span><strong>{finite(analysis.slope) ? precise.format(analysis.slope) : '—'}</strong><small>{analysis.reason || 'Change in the second for each one of the first'}</small></div></section></Fold>
      <Fold title="Does one follow the other later?" about="Shift one record by a few years"><section className={styles.panel} aria-label="The link at each shift"><p>Each bar is the same comparison with the second record shifted. Choose a bar to use that shift.</p><div className={`kfm-own ${styles.lagBars}`} aria-label="Pearson correlation by calendar lag">{(analysis.lagProfile || []).map(row => <button type="button" key={row.lag} aria-pressed={Number(controls.lag) === row.lag} data-negative={finite(row.pearson) && row.pearson < 0} aria-label={`Lag ${row.lag} years. Pearson ${coeff(row.pearson)}, ${row.count} complete pairs. Select this lag.`} onClick={() => update('lag', row.lag)} style={{ '--bar-size': `${finite(row.pearson) ? Math.max(2, Math.abs(row.pearson) * 65) : 2}px` }}><b>{coeff(row.pearson)}</b><i aria-hidden="true"/><span>{row.lag > 0 ? '+' : ''}{row.lag}</span><small>n={row.count}</small></button>)}</div><p>Taller means a stronger link. Blue: they move the same way. Gold: opposite ways. A dash means too few years. With eleven shifts to look at, one can look strong by chance.</p></section></Fold>
      <Fold title="Change the years or what is compared"><section className={styles.controls} aria-label="Years and settings"><div className={styles.period}><label>From year<input aria-label="From year" type="number" min="1800" max="2100" value={controls.from ?? ''} onChange={event => update('from', event.target.value === '' ? '' : Number(event.target.value))}/></label><label>To year<input aria-label="To year" type="number" min="1800" max="2100" value={controls.to ?? ''} onChange={event => update('to', event.target.value === '' ? '' : Number(event.target.value))}/></label></div><label className={styles.control}><span>Shift the second record by</span><select aria-label="Shift the second record by" value={controls.lag ?? 0} onChange={event => update('lag', Number(event.target.value))}>{Array.from({ length: 11 }, (_, index) => index - 5).map(lag => <option key={lag} value={lag}>{lag > 0 ? '+' : ''}{lag}{lag === 0 ? ' · same year' : Math.abs(lag) === 1 ? ' year' : ' years'}</option>)}</select></label><label className={styles.control}><span>Compare</span><select aria-label="What to compare" value={controls.transform || 'raw'} onChange={event => update('transform', event.target.value)}>{Object.entries(TRANSFORMS).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label><div className={styles.controlActions}><button type="button" onClick={swapSignals} disabled={!analysis.x || !analysis.y}>Swap the two</button><button type="button" onClick={commonPeriod} disabled={!analysis.x || !analysis.y}>Use every year both have</button></div></section></Fold>
      <Fold title="Save this on your device" keep ask={asked === 'saved'}><div className={styles.notebook}><NotebookPanel workspace="signal" state={{ ...controls, selectedYear: chosenYear }} sourceBindings={SOURCE_BINDINGS} onRestore={restoreNotebook}/></div></Fold>
      <Fold title="Sources and method"><section className={styles.sourceGrid} aria-label="Source coverage and snapshot bindings"><Coverage axis="First record" entry={analysis.x} coverage={analysis.coverage?.x} bundle={bundles[analysis.x?.story]}/><Coverage axis="Second record" entry={analysis.y} coverage={analysis.coverage?.y} bundle={bundles[analysis.y?.story]}/></section><section className={styles.panel} aria-labelledby="methods-title"><h3 id="methods-title">Which years count</h3><div className={styles.methodLine}><b>A full year</b><span>Weather needs all 12 months. A river needs readings on 9 days in 10. Zero events are counted only in years the source covers.</span></div><div className={styles.methodLine}><b>Long climb removed</b><span>A straight line through the years is taken out of each record, and what is left is compared.</span></div><div className={styles.methodLine}><b>Change each year</b><span>Each year is compared with the year before. Years next to a gap are left out.</span></div><div className={styles.methodLine}><b>Missing years</b><span>A missing year stays missing. Nothing is filled in.</span></div></section><ul><li>Climate, energy, gauges and event catalogues observe different things at different geographic supports. A statewide aggregate and a single river gauge are not interchangeable samples of Kansas.</li><li>Some signals overlap by construction: M≥3 earthquakes are part of the M≥1 catalogue, and energy accounting categories can overlap. Their association does not represent independent evidence.</li><li>Recorded events reflect source definitions, thresholds and changes in detection or reporting. Counts do not measure individual exposure or harm; unknown impact values are not zero.</li><li>Raw mode compares annual measurements. Detrended mode compares residuals from separate linear trends on the complete paired period. Difference mode compares consecutive-year changes. Standardization is for the overlay; correlation and fit use the transformed values in their original units.</li><li>Neighboring years can be autocorrelated. Shared trends and serial dependence can inflate raw associations. Scanning 11 lags is exploratory; no lag is identified as statistically significant or the best causal lag.</li><li>All displayed statistics and exports use the full eligible pair set. Each receipt records source hashes, years, lag, transformations, coverage and paired values so another visitor can examine the same result.</li></ul><p className={compare.take}><button type="button" onClick={receipt} disabled={!pairs.length}>Download every figure and step</button></p></Fold>
  </div>;
}
