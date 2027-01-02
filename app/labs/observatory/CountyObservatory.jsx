'use client';
import { FIRST, SECOND } from '../../chart-colors.mjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStoryBundle } from '../../living-welcome/stories/useStoryBundle.js';
import { cividis, downloadCSV, kansasProjection } from '../../living-welcome/stories/story-kit.mjs';
import { numeric, safeCell } from '../../living-welcome/stories/record-model.mjs';
import { relationship, scientificSummary } from '../../living-welcome/stories/science-model.mjs';
import { buildCountyModel } from '../county-model.mjs';
import { countyHistory, findCountyPeers, HISTORY_METRICS } from '../county-investigations.mjs';
import { populationBalanceReport } from '../population-components.mjs';
import { readCountyCSV } from '../county-csv.mjs';
import { PUBLIC_LAB_SNAPSHOTS } from '../public-snapshots.mjs';
import { loadPublicLabSnapshot } from '../snapshot-loader.mjs';
// Each county's bridge figures, already counted. The whole list is 1.2 MB and only the full record of a comparison needs it.
import COUNTY_BRIDGES from '../county-bridges.generated.json';
import { decodeWorkbenchView, encodeWorkbenchView } from '../workbench-view.mjs';
import NotebookPanel from '../NotebookPanel.jsx';
import CountyHistory from './CountyHistory.jsx';
import PopulationBalance, { PopulationBalancePrint } from './PopulationBalance.jsx';
import CountyPeers from './CountyPeers.jsx';
import Fold from '../../compare/fold';
import PlacesTable from '../../compare/places-table';
import compare from '../../compare/compare.module.css';
import styles from './observatory.module.css';

const INPUTS = ['census-mosaic', 'county-conditions', 'built-kansas', 'air-and-health'];
const DEFAULTS = Object.freeze({ countyA: '20173', countyB: '20091', mapMetric: 'medianIncome', xMetric: 'medianIncome', yMetric: 'populationChangePct', populationYear: 2025, acsYear: 2024, aqiYear: 2025, inventoryYear: 2026, rankOrder: 'desc', query: '', historyMetric: 'medianIncome', peerKeys: 'population,medianIncome,povertyPct,medianAge' });
const PRESETS = [
  { id: 'income-growth', label: 'Income & population change', note: 'County conditions × population', mapMetric: 'medianIncome', xMetric: 'medianIncome', yMetric: 'populationChangePct' },
  { id: 'education-poverty', label: 'Education & poverty', note: 'Estimates with uncertainty', mapMetric: 'povertyPct', xMetric: 'educationPct', yMetric: 'povertyPct' },
  { id: 'bridges-people', label: 'Bridges & population', note: 'Inventory records × people', mapMetric: 'bridgeRecords', xMetric: 'population', yMetric: 'bridgeRecords' },
];
const integer = new Intl.NumberFormat('en-US');
const decimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const coefficient = value => value === null ? 'Not defined' : value.toFixed(3);
const nameOf = row => row?.name || row?.fips || 'County unavailable';
function valueText(value, metric = {}) {
  if (numeric(value) === null) return 'Unavailable';
  if (/\$|usd|dollar/i.test(metric.unit || '') || /income/i.test(metric.key || '')) return `$${integer.format(value)}`;
  if (metric.unit === '%' || /Pct$/.test(metric.key || '')) return `${decimal.format(value)}%`;
  return decimal.format(value);
}
function periodText(metric) { return typeof metric?.period === 'object' ? JSON.stringify(metric.period) : metric?.period || 'Source period supplied below'; }
function downloadJSON(filename, value) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function cleanSettings(state) {
  return { ...DEFAULTS, ...Object.fromEntries(Object.entries(state || {}).filter(([key, value]) => Object.hasOwn(DEFAULTS, key) && (typeof DEFAULTS[key] === 'number' ? typeof value === 'number' && Number.isFinite(value) : typeof value === 'string' && value.length <= 300))) };
}
function countyPath(geometry, projection) {
  const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
  return polygons.map(polygon => polygon.map(ring => ring.map(([lon, lat], index) => `${index ? 'L' : 'M'}${projection.x(lon).toFixed(2)},${projection.y(lat).toFixed(2)}`).join(' ') + 'Z').join(' ')).join(' ');
}
function usePlotWidth() {
  const ref = useRef(null), [width, setWidth] = useState(650);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(entries => { const width = Math.round(entries[0]?.contentRect.width || 0); if (width) setWidth(Math.max(240, width)); });
    observer.observe(ref.current); return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function CountyMap({ rows, metric, countyA, countyB, onSelect }) {
  const [hover, setHover] = useState(null), projection = kansasProjection(760, 370, { padding: 22 });
  const summary = scientificSummary(rows, metric.key), active = rows.find(row => row.fips === (hover || countyA));
  return <figure className={styles.map}>
    <div className={styles.mapTop}><div><h3>{metric.label}</h3><p>{periodText(metric)}</p></div><span className={styles.north} aria-hidden="true">N ↑</span></div>
    <svg viewBox="0 0 760 370" role="group" aria-label={`Kansas county map colored by ${metric.label}. Choose a county to make it the first one.`}>
      <rect width="760" height="370" fill="#101923"/>
      {rows.map(row => { const value = numeric(row[metric.key]), fraction = value === null ? null : (value - summary.min) / (summary.max - summary.min || 1); return <path key={row.fips} d={countyPath(row.geometry, projection)} fill={fraction === null ? '#39515e' : cividis(.1 + .9 * fraction)} stroke={row.fips === countyA ? '#fff0b8' : row.fips === countyB ? '#7ce2df' : '#102c37'} strokeWidth={row.fips === countyA || row.fips === countyB ? 2.5 : .7} fillRule="evenodd" role="button" tabIndex={0} aria-pressed={row.fips === countyA} aria-label={`${nameOf(row)}: ${valueText(value, metric)}. Make it the first county.`} onClick={() => onSelect(row.fips)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(row.fips); } }} onPointerEnter={() => setHover(row.fips)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(row.fips)} onBlur={() => setHover(null)}><title>{nameOf(row)} · {valueText(value, metric)}</title></path>; })}
    </svg>
    <figcaption><div className={styles.mapReadout}><span>{nameOf(active)}</span><strong>{valueText(active?.[metric.key], metric)}</strong>{metric.moeKey && numeric(active?.[metric.moeKey]) !== null && <small>± {valueText(active[metric.moeKey], metric)} · 90% margin of error</small>}</div><div className={styles.mapKey}><div><span>{valueText(summary.min, metric)}</span><i style={{ background: `linear-gradient(90deg,${[.1,.3,.5,.7,1].map(cividis).join(',')})` }}/><span>{valueText(summary.max, metric)}</span></div><small>{summary.count} measured · {summary.missing} unavailable · gray means unavailable</small></div></figcaption>
  </figure>;
}

function CountyScatter({ rows, xMetric, yMetric, countyA, countyB, onSelect }) {
  const analysis = useMemo(() => relationship(rows, xMetric.key, yMetric.key), [rows, xMetric.key, yMetric.key]);
  const [ref, width] = usePlotWidth(), height = width < 450 ? 340 : 360, left = width < 450 ? 66 : 83, right = width - 25, bottom = height - 58;
  const minX = analysis.minX ?? 0, maxX = analysis.maxX === minX ? minX + 1 : analysis.maxX ?? 1, minY = analysis.minY ?? 0, maxY = analysis.maxY === minY ? minY + 1 : analysis.maxY ?? 1;
  const x = value => left + (value - minX) / (maxX - minX) * (right - left), y = value => bottom - (value - minY) / (maxY - minY) * (bottom - 22);
  return <div className={styles.scatter}>
    <svg ref={ref} viewBox={`0 0 ${width} ${height}`} height={height} role="group" aria-label={`${xMetric.label} against ${yMetric.label}. ${analysis.count} complete counties. Pearson ${coefficient(analysis.pearson)}. The same figures are in the table below.`}>
      <rect width={width} height={height} fill="#101923"/>
      {[0, .5, 1].map(tick => <g key={tick}><line x1={left} x2={right} y1={y(minY + tick * (maxY - minY))} y2={y(minY + tick * (maxY - minY))} stroke="#c5dbe025"/><text x={left - 9} y={y(minY + tick * (maxY - minY)) + 4} textAnchor="end" fill="#bbd2d9" fontSize="12">{decimal.format(minY + tick * (maxY - minY))}</text><text x={x(minX + tick * (maxX - minX))} y={bottom + 23} textAnchor="middle" fill="#bbd2d9" fontSize="12">{decimal.format(minX + tick * (maxX - minX))}</text></g>)}
      {analysis.pairs.map(pair => <circle key={pair.record.fips} cx={x(pair.x)} cy={y(pair.y)} r={pair.record.fips === countyA || pair.record.fips === countyB ? 7 : 4.5} fill={pair.record.fips === countyA ? FIRST : pair.record.fips === countyB ? SECOND : '#8496a8'} stroke="#101923" strokeWidth="1" opacity={pair.record.fips === countyA || pair.record.fips === countyB ? 1 : .7} role="button" tabIndex={0} aria-pressed={pair.record.fips===countyA} aria-label={`Make it the first county: ${nameOf(pair.record)}. ${xMetric.label}: ${valueText(pair.x,xMetric)}. ${yMetric.label}: ${valueText(pair.y,yMetric)}.`} onClick={() => onSelect(pair.record.fips)} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect(pair.record.fips);}}}><title>{nameOf(pair.record)}: {xMetric.label} {valueText(pair.x, xMetric)}; {yMetric.label} {valueText(pair.y, yMetric)}</title></circle>)}
      {analysis.pairs.filter(pair => [countyA, countyB].includes(pair.record.fips)).map(pair => { const late = x(pair.x) > (left + right) / 2; return <text key={`name-${pair.record.fips}`} x={x(pair.x) + (late ? -12 : 12)} y={y(pair.y) + 4} textAnchor={late ? 'end' : 'start'} fill="#e6edf5" fontSize="13" fontWeight="700" stroke="#101923" strokeWidth="4" paintOrder="stroke" pointerEvents="none">{nameOf(pair.record).replace(/ County$/, '')}</text>; })}
      <text x={(left + right) / 2} y={height - 10} textAnchor="middle" fill="#e6c98e" fontSize="12">{xMetric.label}{xMetric.unit ? ` · ${xMetric.unit}` : ''}</text><text transform={`translate(15 ${(bottom + 22) / 2}) rotate(-90)`} textAnchor="middle" fill="#e6c98e" fontSize="12">{yMetric.label}{yMetric.unit ? ` · ${yMetric.unit}` : ''}</text>
      {!analysis.count && <text x={width / 2} y={height / 2} textAnchor="middle" fill="#d4e3e8">No complete counties for this pairing</text>}
    </svg>
    <dl className={styles.coefficients}>{[['Counties with both', integer.format(analysis.count)], ['Counties left out', integer.format(analysis.excluded)], ['Straight-line link (Pearson r)', coefficient(analysis.pearson)], ['Rank link (Spearman ρ)', coefficient(analysis.spearman)]].map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <p className={styles.method}>{analysis.reason ? `${analysis.reason} ` : ''}Each dot is one county. The two link figures run from −1 to 1; near 0 means no pattern. Two things that go together across counties do not show that one causes the other, or what is true of any one person.</p>
  </div>;
}

export default function CountyObservatory() {
  const population = useStoryBundle('census-mosaic'), conditions = useStoryBundle('county-conditions'), air = useStoryBundle('air-and-health');
  const [settings, setSettings] = useState(DEFAULTS), [privateData, setPrivateData] = useState(null), [importStatus, setImportStatus] = useState(''), [status, setStatus] = useState(''), [shareURL, setShareURL] = useState(''), [asked, setAsked] = useState('');
  const answer = useRef(null), readRequest = useRef(0), replayed = useRef(false);
  const ready = [population,conditions,air].every(reply => reply.state === 'ready');
  const failed = [population,conditions,air].some(reply => reply.state === 'offline' || reply.state === 'waiting');
  const bundles = useMemo(() => ({ 'census-mosaic': population.bundle, 'county-conditions': conditions.bundle, 'built-kansas': COUNTY_BRIDGES, 'air-and-health': air.bundle }), [population.bundle,conditions.bundle,air.bundle]);
  const base = useMemo(() => ready ? buildCountyModel(bundles, { populationYear: settings.populationYear, acsYear: settings.acsYear, aqiYear: settings.aqiYear, inventoryYear: settings.inventoryYear, snapshots: PUBLIC_LAB_SNAPSHOTS }) : null, [ready,bundles,settings.populationYear,settings.acsYear,settings.aqiYear,settings.inventoryYear]);
  const sourceBindings = useMemo(() => Object.fromEntries(INPUTS.filter(id => PUBLIC_LAB_SNAPSHOTS[id]).map(id => [id,PUBLIC_LAB_SNAPSHOTS[id].sha256])), []);
  const metrics = useMemo(() => [...(base?.metrics || []), ...(privateData?.columns || []).map(column => ({ ...column, sourceId: 'private-csv', period: `Private file: ${privateData.fileName || 'county CSV'}`, kind: 'estimate' }))], [base,privateData]);
  const rows = useMemo(() => {
    if (!base) return [];
    const custom = new Map((privateData?.rows || []).map(row => [row.fips,row]));
    const geometry = new Map((population.bundle?.data.records || []).map(row => [row.fips,row.geometry]));
    return base.rows.map(row => ({ ...row, ...(custom.get(row.fips) || {}), geometry: row.geometry || geometry.get(row.fips) }));
  }, [base,privateData,population.bundle]);
  const change = patch => setSettings(current => ({ ...current,...patch }));
  const metric = metrics.find(metric => metric.key === settings.mapMetric) || metrics[0], xMetric = metrics.find(metric => metric.key === settings.xMetric) || metrics[0], yMetric = metrics.find(metric => metric.key === settings.yMetric) || metrics.find(metric => metric.key !== xMetric?.key) || metrics[0];
  const countyA = rows.find(row => row.fips === settings.countyA) || rows[0], countyB = rows.find(row => row.fips === settings.countyB) || rows[1];
  const historyMetrics = useMemo(() => metrics.filter(metric => HISTORY_METRICS.includes(metric.key)), [metrics]);
  const peerKeys = useMemo(() => settings.peerKeys.split(',').filter(Boolean), [settings.peerKeys]);
  const historyAnalysis = useMemo(() => base ? countyHistory(base, { fipsA: countyA?.fips, fipsB: countyB?.fips, metric: settings.historyMetric }) : null, [base, countyA?.fips, countyB?.fips, settings.historyMetric]);
  const populationAnalysis = useMemo(() => ready ? populationBalanceReport(population.bundle, { fipsA: countyA?.fips, fipsB: countyB?.fips, year: settings.populationYear }, PUBLIC_LAB_SNAPSHOTS['census-mosaic']) : null, [ready, population.bundle, countyA?.fips, countyB?.fips, settings.populationYear]);
  const peerAnalysis = useMemo(() => base ? findCountyPeers({ ...base, rows, metrics }, { fips: countyA?.fips, keys: peerKeys, limit: 6 }) : null, [base, rows, metrics, countyA?.fips, peerKeys]);
  const ranked = rows.toSorted((a,b) => {
    const av=numeric(a[metric?.key]),bv=numeric(b[metric?.key]); if(av===null)return bv===null?0:1;if(bv===null)return -1;return (av-bv)*(settings.rankOrder==='asc'?1:-1);
  });
  const globalRanks = new Map(); let previousValue = null, previousRank = null;
  ranked.forEach((row,index)=>{const value=numeric(row[metric?.key]);if(value===null){globalRanks.set(row.fips,null);return;}const rank=value===previousValue?previousRank:index+1;globalRanks.set(row.fips,rank);previousValue=value;previousRank=rank;});
  const shown = ranked.filter(row => !settings.query.trim() || `${row.name} ${row.fips}`.toLowerCase().includes(settings.query.trim().toLowerCase()));
  const byName = rows.toSorted((a,b)=>nameOf(a).localeCompare(nameOf(b)));
  const essential = ['population','populationChangePct','medianIncome','povertyPct','educationPct','bridgeRecords','bridgeScoreMean','aqi90th'].map(key=>metrics.find(metric=>metric.key===key)).filter(Boolean);
  const shownMetrics = metrics.filter(metric=>essential.includes(metric)||metric.sourceId==='private-csv');
  const crossAnalysis = useMemo(()=>relationship(rows,xMetric?.key,yMetric?.key),[rows,xMetric?.key,yMetric?.key]);
  const yearsFor = (id, fallback) => [...new Set(bundles[id]?.data.records?.map(row=>row.year).filter(year=>numeric(year)!==null)||fallback)].toSorted((a,b)=>b-a);

  useEffect(() => {
    if (!ready || replayed.current) return;
    const params = new URLSearchParams(window.location.search), token = params.get('view');
    let live=true;
    queueMicrotask(()=>{if(!live)return;replayed.current=true;if(window.location.hash==='#population-balance')setAsked('population');else if(/^#county-/.test(window.location.hash))setAsked('years');if(params.has('investigation')){setAsked('saved');return;}if(!token){const preset=PRESETS.find(preset=>preset.id===params.get('preset')),asCounty=name=>/^20\d{3}$/.test(params.get(name)||'')?params.get(name):null,county=asCounty('county'),other=asCounty('with');if(preset)setAsked('together');if(preset||county||other)setSettings(current=>({...current,...(preset?{mapMetric:preset.mapMetric,xMetric:preset.xMetric,yMetric:preset.yMetric}:{}),...(county?{countyA:county}:{}),...(other?{countyB:other}:county===current.countyB?{countyB:current.countyA}:{})}));return;}const decoded=decodeWorkbenchView(token,{workspace:'county',sourceBindings});if(decoded){setSettings(cleanSettings(decoded.state));setStatus('This is the comparison you were sent, with the same figures.');}else setStatus('This link was made with older figures or is incomplete, so the usual two counties are shown.');});
    return()=>{live=false;};
  },[ready,sourceBindings]);
  useEffect(()=>()=>{readRequest.current++;},[]);

  const importCSV = async event => {
    const file=event.target.files?.[0];if(!file)return;const request=++readRequest.current;setImportStatus('Reading your file inside this browser…');
    try{const parsed=await readCountyCSV(file);if(request!==readRequest.current)return;setPrivateData(parsed);change({mapMetric:parsed.columns[0].key,yMetric:parsed.columns[0].key});setImportStatus(`${parsed.rows.length} county rows and ${parsed.columns.length} numeric measures loaded from ${parsed.fileName || file.name}. The file stays in this browser.`);}catch(error){if(request===readRequest.current)setImportStatus(error.message||'The CSV could not be read.');}finally{event.target.value='';}
  };
  const exportTable = () => downloadCSV('kfm-county-investigation.csv', [['county_fips','county_name',...metrics.flatMap(metric=>metric.moeKey?[metric.key,metric.moeKey]:[metric.key]),'population_year','acs_year','aqi_year','bridge_inventory_year','source_snapshot_hashes'],...shown.map(row=>[row.fips,safeCell(row.name),...metrics.flatMap(metric=>metric.moeKey?[row[metric.key]??'',row[metric.moeKey]??'']:[row[metric.key]??'']),settings.populationYear,settings.acsYear,settings.aqiYear,settings.inventoryYear,JSON.stringify(sourceBindings)])]);
  const receipt = async () => {
    setStatus('Putting the full record together…');
    // The record lists every request behind the state bridge list, so it reads that list now, and only now.
    const list=await loadPublicLabSnapshot('built-kansas').catch(()=>null);
    if(!list?.bundle){setStatus('The full record could not be put together just now. Try again in a moment.');return;}
    const sourceMetadata=base?.sourceBindings.map(source=>source.id==='built-kansas'?{...source,sourceSnapshots:list.bundle.data.sourceSnapshots||[]}:source);
    downloadJSON('kfm-county-investigation-receipt.json',{
    format:'kfm-county-investigation-v1',exportedAt:new Date().toISOString(),state:settings,sourceBindings,sourceMetadata,
    periods:base?.periods,diagnostics:base?.diagnostics,metrics,history:historyAnalysis,populationBalance:populationAnalysis,peers:peerAnalysis,
    selectedCounties:[countyA,countyB].filter(Boolean).map(row=>Object.fromEntries(Object.entries(row).filter(([key])=>key!=='geometry'))),
    relationship:{xMetric:xMetric?.key,yMetric:yMetric?.key,pairedCount:crossAnalysis.count,excludedCount:crossAnalysis.excluded,pearson:crossAnalysis.pearson,spearman:crossAnalysis.spearman,rSquared:crossAnalysis.rSquared,slope:crossAnalysis.slope,intercept:crossAnalysis.intercept,reason:crossAnalysis.reason,pairs:crossAnalysis.pairs.map(pair=>({fips:pair.record.fips,x:pair.x,y:pair.y}))},
    privateData:privateData||null,privacy:privateData?'This file has the figures from your own county file. A shared link does not.':'No private county data attached.',
    interpretation:'Descriptive county comparisons across independently dated sources. No causal, safety or individual-level claim.',
    });
    setStatus('The full record is in your downloads.');
  };
  const share = async () => {
    try{const publicState={...settings};for(const key of ['mapMetric','xMetric','yMetric'])if(String(publicState[key]).startsWith('csv_'))publicState[key]=DEFAULTS[key];const publicPeerKeys=peerKeys.filter(key=>!key.startsWith('csv_'));publicState.peerKeys=publicPeerKeys.length>=2?publicPeerKeys.join(','):DEFAULTS.peerKeys;const token=encodeWorkbenchView({workspace:'county',state:publicState,sourceBindings});const url=new URL(window.location.href);url.searchParams.delete('investigation');url.searchParams.set('view',token);setShareURL(url.href);try{await navigator.clipboard.writeText(url.href);setStatus(`Link copied.${privateData?' Your own figures are not in it.':''}`);}catch{setStatus(`Copy the link below.${privateData?' Your own figures are not in it.':''}`);}}catch(error){setStatus(error.message||'The link could not be made.');}
  };
  const print = () => window.print();
  // The two counties stay in the address, so Back, Reload and a copied address keep them. A sent view gives way to a new choice.
  const tellAddress = (a,b) => { const url=new URL(window.location.href);url.searchParams.set('county',a);url.searchParams.set('with',b);url.searchParams.delete('view');url.searchParams.delete('investigation');window.history.replaceState(window.history.state,'',url); };
  // A reopened entry keeps its own name in the address, so Reload brings back all of it: years, notes and private figures.
  const tellSaved = id => { const url=new URL(window.location.href);for(const name of ['county','with','view','preset'])url.searchParams.delete(name);url.searchParams.set('investigation',id);window.history.replaceState(window.history.state,'',url); };
  const choosePair = (a,b) => { change({countyA:a,countyB:b});setStatus('');setShareURL('');tellAddress(a,b); };
  // Choosing the county that is already on the other side swaps the two.
  const chooseCounty = fips => choosePair(fips,fips===countyB?.fips?countyA.fips:countyB.fips);
  const chooseOther = fips => choosePair(fips===countyA?.fips?countyB.fips:countyA.fips,fips);
  const toAnswer = () => requestAnimationFrame(()=>{answer.current?.scrollIntoView({block:'center',behavior:'instant'});answer.current?.focus({preventScroll:true});});
  const select = (label,key,options)=> <label>{label}<select aria-label={label} value={settings[key]} onChange={event=>change({[key]:typeof DEFAULTS[key]==='number'?Number(event.target.value):event.target.value})}>{options.map(option=><option key={typeof option==='object'?option.key:option} value={typeof option==='object'?option.key:option}>{typeof option==='object'?option.label:option}</option>)}</select></label>;

  return <div className={styles.page}>
    <div className={styles.main}>
      {status && <div className={styles.status} role="status"><span>{status}</span><button type="button" aria-label="Close this message" onClick={()=>{setStatus('');setShareURL('');}}>×</button>{shareURL && <label>Link to this comparison<input readOnly value={shareURL} onFocus={event=>event.currentTarget.select()}/></label>}</div>}
      {!ready ? <section className={styles.loading} role="status"><h2>{failed?'A source could not be loaded.':'Loading the county figures…'}</h2><p>{failed?'Try again, or come back in a few minutes.':'People, income, schooling, bridges and air quality for both counties.'}</p><button type="button" disabled={!failed} onClick={()=>{ for (const resource of [population,conditions,air]) if (['offline','waiting'].includes(resource.state)) resource.retry(); }}>Try again</button></section> : <>
        <section className={compare.pick} aria-label="Two counties">
          <label><span><i data-side="a"/>First county</span><select aria-label="First county" value={countyA?.fips||''} onChange={event=>chooseCounty(event.target.value)}>{byName.map(row=><option key={row.fips} value={row.fips}>{row.name}</option>)}</select></label>
          <label><span><i data-side="b"/>Second county</span><select aria-label="Second county" value={countyB?.fips||''} onChange={event=>chooseOther(event.target.value)}>{byName.map(row=><option key={row.fips} value={row.fips}>{row.name}</option>)}</select></label>
        </section>
        <section className={compare.answer} ref={answer} tabIndex={-1} aria-labelledby="two-places"><PlacesTable a={countyA} b={countyB} metrics={shownMetrics} periods={{population:settings.populationYear,air:settings.aqiYear,bridges:base.selection.inventoryAsOf}}/></section>
        <section className={compare.part}><CountyHistory analysis={historyAnalysis} metrics={historyMetrics} metricKey={settings.historyMetric} onMetricChange={historyMetric=>change({historyMetric})} sourceBindings={sourceBindings}/></section>
        <div className={compare.take}><button type="button" className="kfm-main" onClick={share}>Copy a link to this</button><button type="button" onClick={exportTable}>Download the table for all 105 counties</button><button type="button" onClick={print}>Print</button></div>
        <h2 className={compare.more}>More ways to compare</h2>
        <Fold id="population" title="Why the number of people changed" about="Births, deaths and people moving" ask={asked==='population'}><PopulationBalance analysis={populationAnalysis}/></Fold>
        <Fold title="All 105 counties" about="On a map and in order" ask={asked==='all'}><div className={styles.mapPanel}><div className={styles.panelHeading}>{select('Show on the map','mapMetric',metrics)}</div><CountyMap rows={rows} metric={metric} countyA={countyA?.fips} countyB={countyB?.fips} onSelect={chooseCounty}/><p className={styles.method}>Choose a county to make it your first one. Gray means there is no figure; air quality is measured in only some counties. Outlines are today’s county lines.</p></div><section className={styles.ranks} aria-label="County rankings and source values"><div className={styles.rankControls}>{select('Order by','mapMetric',metrics)}{select('Start with','rankOrder',[{key:'desc',label:'Highest first'},{key:'asc',label:'Lowest first'}])}<label>Find a county<input type="search" value={settings.query} onChange={event=>change({query:event.target.value})} placeholder="County name"/></label><span>{shown.length} counties in view</span></div><div className={styles.tableScroll} tabIndex={0} aria-label="Scrollable ranked county table"><table><caption className={styles.srOnly}>Counties sorted by {metric.label}. Ranks count all 105 counties. Equal figures share a rank, and missing ones come last. Choose a county to open it.</caption><thead><tr><th>Rank</th><th>County</th><th>{metric.label}</th><th>90% MOE</th><th>Population · {settings.populationYear}</th><th>Bridge records</th><th>AQI P90 · {settings.aqiYear}</th></tr></thead><tbody>{shown.map(row=><tr key={row.fips} data-selected={row.fips===countyA?.fips||undefined}><td>{globalRanks.get(row.fips)??'—'}</td><th scope="row"><button type="button" onClick={()=>{chooseCounty(row.fips);toAnswer();}}>{row.name}</button></th><td>{valueText(row[metric.key],metric)}</td><td>{metric.moeKey&&numeric(row[metric.moeKey])!==null?`± ${valueText(row[metric.moeKey],metric)}`:'Not supplied'}</td><td>{valueText(row.population)}</td><td>{valueText(row.bridgeRecords)}</td><td>{valueText(row.aqi90th)}</td></tr>)}</tbody></table>{!shown.length&&<p className={styles.method}>No counties match this search. Clear the county name or FIPS filter.</p>}</div></section></Fold>
        <Fold title={`Counties most like ${nameOf(countyA).replace(/ County$/,'')}`}><CountyPeers analysis={peerAnalysis} metrics={metrics} selectedKeys={peerKeys} onKeysChange={keys=>change({peerKeys:keys.join(',')})} onChooseCountyB={countyB=>{chooseOther(countyB);toAnswer();}} countyB={countyB?.fips} sourceBindings={{...sourceBindings,...(privateData?{'private-csv':privateData.sha256}:{})}}/></Fold>
        <Fold title="Do two things go together?" about="One dot for each county" ask={asked==='together'}><section className={styles.relationships} aria-label="Relationships across county sources"><div className={styles.presets} role="group" aria-label="Pairs to start with">{PRESETS.map(preset=><button key={preset.label} type="button" aria-pressed={settings.xMetric===preset.xMetric&&settings.yMetric===preset.yMetric} onClick={()=>change({mapMetric:preset.mapMetric,xMetric:preset.xMetric,yMetric:preset.yMetric})}>{preset.label}</button>)}</div><div className={styles.axisControls}>{select('Across','xMetric',metrics)}{select('Up','yMetric',metrics)}<p><strong>{xMetric.label}</strong><span>{periodText(xMetric)}</span><strong>{yMetric.label}</strong><span>{periodText(yMetric)}</span></p></div><CountyScatter rows={rows} xMetric={xMetric} yMetric={yMetric} countyA={countyA?.fips} countyB={countyB?.fips} onSelect={chooseCounty}/></section></Fold>
        <Fold title="Use your own county figures"><section className={styles.upload} aria-labelledby="private-county-title"><div><h3 id="private-county-title">Your figures stay on this device</h3><p>Choose a CSV file with one row for each county. It is read here in your browser and never sent to us.</p><p className={styles.method}>Use a FIPS, CountyFIPS or GEOID column with five-digit Kansas county codes, plus up to 12 numeric columns. One row per county; up to 105 rows and 512 KB. Blank values remain missing.</p><code>FIPS,my_measure<br/>20173,12.5<br/>20091,18.2</code></div><div className={styles.uploadAction}><label>Choose a CSV file<input type="file" accept=".csv,text/csv" onChange={importCSV}/></label>{privateData&&<><strong>{privateData.fileName}</strong><p>{privateData.rows.length} county rows · {privateData.columns.length} measures</p><button type="button" onClick={()=>{readRequest.current++;setPrivateData(null);setImportStatus('Your county file is removed from this page. Copies in your notebook stay until you delete them.');const publicKeys=peerKeys.filter(key=>!key.startsWith('csv_'));change({mapMetric:DEFAULTS.mapMetric,xMetric:DEFAULTS.xMetric,yMetric:DEFAULTS.yMetric,peerKeys:publicKeys.length>=2?publicKeys.join(','):DEFAULTS.peerKeys});}}>Remove private data</button></>}{importStatus&&<p role="status">{importStatus}</p>}<small>Left out of the links you send. Included only in downloads and saved copies you ask for.</small></div></section></Fold>
        <Fold title="Change the years" ask={asked==='years'}><div className={styles.periodControls} id="county-source-periods" tabIndex={-1} aria-label="Independently dated source periods">{select('People counted in','populationYear',yearsFor('census-mosaic',[2025]))}{select('Census survey ending','acsYear',yearsFor('county-conditions',[2024]))}{select('Air quality in','aqiYear',yearsFor('air-and-health',[2025]))}<div><span>Bridge list</span><strong>{base.selection.inventoryYear ?? 'Undated'}</strong><small>{base.selection.inventoryAsOf || 'Date not given'}</small></div></div></Fold>
        <Fold title="Save this on your device" keep ask={asked==='saved'}><NotebookPanel workspace="county" state={settings} sourceBindings={sourceBindings} privateData={privateData||undefined} title={`${nameOf(countyA)} & ${nameOf(countyB)}`} onRestore={entry=>{readRequest.current++;setPrivateData(entry.privateData||null);setSettings(cleanSettings(entry.state));setImportStatus(entry.privateData?`Reopened ${entry.privateData.fileName} with ${entry.privateData.rows.length} county rows from your browser notebook.`:'');setStatus('');setShareURL('');tellSaved(entry.id);}}/></Fold>
        <Fold title="Sources and method"><section className={styles.sources} aria-labelledby="county-sources-title"><h3 id="county-sources-title">Where the figures come from</h3><div>{INPUTS.map(id=><article key={id}><h4>{id==='county-conditions'?'Census survey of households (ACS)':id==='census-mosaic'?'Census population estimates':id==='built-kansas'?'State bridge list (KDOT)':'Measured air quality (EPA)'}</h4><p>{bundles[id]?.data.coverage}</p><ul>{bundles[id]?.data.limits?.slice(0,3).map(limit=><li key={limit}>{limit}</li>)}</ul><a href={PUBLIC_LAB_SNAPSHOTS[id]?.path} download>Download this record ↓</a><small>SHA-256 {sourceBindings[id]}</small>{bundles[id]?.sources?.map(source=><a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer">{source.name} ↗</a>)}</article>)}</div><details className={styles.metricDefinitions}><summary>Measure definitions, denominators and uncertainty</summary><dl>{metrics.map(metric=><div key={metric.key}><dt>{metric.label}{metric.unit?` · ${metric.unit}`:''}</dt><dd><p>{metric.note||'Private numeric measure supplied in your CSV; no source unit was provided.'}</p><p>{periodText(metric)}{metric.moeKey?` · ${metric.moeMethod||'Source margin of error'} · 90% confidence`:''}</p>{metric.rate&&<p>Denominator: {metric.rate.denominator} · {metric.rate.denominatorPeriod}</p>}</dd></div>)}</dl></details><p className={styles.method}>No combined risk score is calculated. County aggregate associations do not describe individuals. Comparisons can mix annual estimates, the separate ACS five-year periods, current surviving infrastructure and variable monitor coverage. ACS rates use their declared source populations or housing universes. Bridge records per 10,000 residents use the selected July 1 population estimate. AQI percentages use monitored days or calendar days, as defined by each measure.</p></section><p className={compare.take}><button type="button" onClick={receipt}>Download every figure and step</button></p></Fold>
      </>}
    </div>
    <section className={styles.printReport}><h1>Kansas County Observatory</h1><p>{nameOf(countyA)} and {nameOf(countyB)} · population {settings.populationYear} · ACS release {settings.acsYear} · AQI {settings.aqiYear} · bridge inventory {settings.inventoryYear}</p><table><thead><tr><th>Measure and source period</th><th>{nameOf(countyA)}</th><th>{nameOf(countyB)}</th></tr></thead><tbody>{metrics.map(metric=><tr key={metric.key}><th>{metric.label}<small>{periodText(metric)}</small></th><td>{valueText(countyA?.[metric.key],metric)}{metric.moeKey&&numeric(countyA?.[metric.moeKey])!==null?` ± ${valueText(countyA[metric.moeKey],metric)} (90% MOE)`:''}</td><td>{valueText(countyB?.[metric.key],metric)}{metric.moeKey&&numeric(countyB?.[metric.moeKey])!==null?` ± ${valueText(countyB[metric.moeKey],metric)} (90% MOE)`:''}</td></tr>)}</tbody></table><p>Descriptive comparisons only. ACS estimates summarize the nonoverlapping 2010–2014, 2015–2019 or 2020–2024 periods selected in this report. Missing values are unavailable, not zero. Bridge inventory records are not unique physical bridges or a safety finding. AQI covers monitored counties only.</p>{historyAnalysis&&<><h2>County history</h2><p>{historyAnalysis.method} History includes all source years independently of the period selectors above. Dollar estimates use each vintage’s dollars and are not inflation adjusted.</p><table><thead><tr><th>Measure / period</th><th>{nameOf(countyA)}</th><th>{nameOf(countyB)}</th></tr></thead><tbody>{historyAnalysis.population.map(row=><tr key={`population-${row.year}`}><th>Population · {row.period}</th><td>{valueText(row.valueA)}</td><td>{valueText(row.valueB)}</td></tr>)}{historyAnalysis.conditions.map(row=><tr key={`conditions-${row.year}`}><th>{historyAnalysis.metric.label} · {row.period}<small>{row.unit}</small></th><td>{valueText(row.valueA,historyAnalysis.metric)}{numeric(row.moeA)!==null?` ± ${valueText(row.moeA,historyAnalysis.metric)} (90% MOE)`:''}</td><td>{valueText(row.valueB,historyAnalysis.metric)}{numeric(row.moeB)!==null?` ± ${valueText(row.moeB,historyAnalysis.metric)} (90% MOE)`:''}</td></tr>)}</tbody></table></>}{peerAnalysis&&<><h2>Comparison counties for {peerAnalysis.anchor?.name}</h2><p>{peerAnalysis.method} {numeric(peerAnalysis.cohortCount)===null?'Comparison cohort not computed.':`${integer.format(peerAnalysis.cohortCount)} complete counties in the comparison cohort.`} {numeric(peerAnalysis.excludedCount)===null?'Missing-value exclusions not computed.':`${integer.format(peerAnalysis.excludedCount)} excluded for a missing selected measure.`} {numeric(peerAnalysis.varyingCount)===null?'Varying measure count not computed.':`${integer.format(peerAnalysis.varyingCount)} varying selected measures.`} Selected measures: {peerKeys.map(key=>metrics.find(metric=>metric.key===key)?.label||key).join('; ')}. ACS uncertainty is not included in the distance.</p>{peerAnalysis.reason?<p>{peerAnalysis.reason}</p>:<table><thead><tr><th>Comparison county</th><th>RMS percentile-point distance</th></tr></thead><tbody>{peerAnalysis.peers.map(peer=><tr key={peer.fips}><th>{peer.name} · {peer.fips}</th><td>{decimal.format(peer.distance)}</td></tr>)}</tbody></table>}</>}<PopulationBalancePrint analysis={populationAnalysis}/><h2>File checks</h2>{Object.entries(sourceBindings).map(([id,hash])=><p key={id}>{id}: {hash}</p>)}{privateData&&<p>Private county data included by request: {privateData.fileName} · SHA-256 {privateData.sha256}</p>}<p>Prepared from kansasfrontiermatrix.com/labs/observatory</p></section>
  </div>;
}
