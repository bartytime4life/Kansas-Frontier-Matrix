'use client';

import GuidedReportActions from '../guided-report-actions.jsx';
import { earthquakeGuideReport } from '../guided-report-model.mjs';
import Link from 'next/link';
import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { downloadCSV, KANSAS_OUTLINE_CREDIT } from '../../living-welcome/stories/story-kit.mjs';
import { useStoryBundle } from '../../living-welcome/stories/useStoryBundle.js';
import EpicenterMap from './EpicenterMap.jsx';
import { catalogCsv, catalogLink, catalogSettings, catalogWindow, catalogYears, compareCatalog, PERIODS } from './catalog-model.mjs';
import styles from './earthquake.module.css';
import DotColumns from '../dot-columns.jsx';
import { LabChoice, LabControls, LabEnd, LabOpening, LabPart, LabPicture, LabSay } from '../lab-frame.jsx';

const amount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 2 });
const mag = value => value.toFixed(1);
const countLabel = (count, unit) => `${amount.format(count)} ${unit}${count === 1 ? '' : 's'}`;
const pageSize = 10;
const STONES = { strong: '#e2492f', middle: '#ef9a5b', small: '#ecdcc0' };
const usgsDocs = 'https://www.usgs.gov/programs/earthquake-hazards/anss-comprehensive-earthquake-catalog-comcat-documentation';
const explorer = '/?topic=geology&ctx=usgs-earthquakes,usgs-3dep-hillshade&c=-98.6,38.3&z=6&panel=layers&motion=off';
const LOCATION_EVENT = 'kfm-earthquake-view';
function subscribeLocation(callback) {
  window.addEventListener('popstate', callback);
  window.addEventListener(LOCATION_EVENT, callback);
  return () => { window.removeEventListener('popstate', callback); window.removeEventListener(LOCATION_EVENT, callback); };
}
const locationSearch = () => window.location.search;
const serverSearch = () => null;

function PeriodChoice({ label, value, other, onChange }) {
  return <label>{label}
    <select value={value} onChange={event => onChange(event.target.value)}>
      {PERIODS.map(period => <option key={period.id} value={period.id} disabled={period.id === other}>{period.label}</option>)}
    </select>
  </label>;
}

function PeriodSummary({ result, index }) {
  return <article className={styles.summary} data-period={index}>
    <h3>{result.period.label}</h3>
    <p className={styles.rate}><strong>{amount.format(result.perYear)}</strong> earthquakes a year</p>
    <p>{countLabel(result.selected.length, 'earthquake')} in the four years</p>
    <dl className={styles.years}>{result.years.map(({ year, count }) => <div key={year}>
      <dt>{year}</dt><dd>{amount.format(count)}</dd>
    </div>)}</dl>
    <p>{result.depthCount ? <><strong>{amount.format(result.medianDepth)} km</strong> below ground is the middle depth</> : 'No reported depths in this selection.'}</p>
  </article>;
}

function ThresholdChart({ comparison, threshold, onSelect }) {
  const max = Math.max(1, ...comparison.flatMap(result => result.curve.map(point => point.perYear)));
  return <section className={styles.card} aria-labelledby="threshold-chart">
    <h3 id="threshold-chart">How much do the counts depend on size?</h3>
    <p>Each row counts the earthquakes of that size or more. Choose a row to change the comparison and the map. Small ones are easier to miss.</p>
    <table className={styles.chart}>
      <thead><tr><th scope="col">At least</th>{comparison.map(result =>
        <th scope="col" key={result.period.id}>{result.period.label}</th>)}</tr></thead>
      <tbody>{comparison[0].curve.map(({ mag: minimum }, index) => (
        <tr key={minimum}>
          <th scope="row"><button type="button" aria-pressed={minimum === threshold} onClick={() => onSelect(minimum)}>M {mag(minimum)}</button></th>
          {comparison.map((result, period) => {
            const { perYear } = result.curve[index];
            return <td key={result.period.id}>
              <span className={styles.barTrack} data-period={period} aria-hidden="true"><i style={{ width: `${100 * perYear / max}%` }}/></span>
              <span className={styles.barValue}>{amount.format(perYear)}</span>
            </td>;
          })}
        </tr>
      ))}</tbody>
    </table>
    <p className={styles.caption}>Earthquakes a year. The bars start at zero and share one ordinary scale, so a small count can be too short to see. Read its number instead.</p>
  </section>;
}

function DepthChart({ comparison, threshold }) {
  return <section className={styles.card} aria-labelledby="depth-chart">
    <h3 id="depth-chart">How deep were they?</h3>
    <p id="depth-chart-method">For magnitude {mag(threshold)} or more, each row shows how many had that depth. The bars run from 0 to 100 percent.</p>
    <table className={`${styles.chart} ${styles.depthChart}`} aria-labelledby="depth-chart" aria-describedby="depth-chart-method">
      <thead><tr><th scope="col">Depth (km)</th>{comparison.map(result =>
        <th scope="col" key={result.period.id}>{result.period.label}
          <small>{amount.format(result.depthCount)} of {amount.format(result.selected.length)} with depth</small>
        </th>)}</tr></thead>
      <tbody>{comparison[0].depthBands.map(({ label }, index) => <tr key={label}>
        <th scope="row">{label}</th>
        {comparison.map((result, period) => {
          const { count, share } = result.depthBands[index];
          return <td key={result.period.id}>
            {share === null ? '—' : <>
              <span className={styles.barTrack} data-period={period} aria-hidden="true"><i style={{ width: `${share * 100}%` }}/></span>
              <span>{amount.format(count)} · {percent.format(share)}</span>
            </>}
          </td>;
        })}
      </tr>)}</tbody>
    </table>
    <p className={styles.caption}>A dash means no depth was reported. Depths are estimates, and are sometimes set to a fixed number when few instruments felt the shaking. <a href="https://www.usgs.gov/faqs/why-do-so-many-earthquakes-occur-a-depth-10km">USGS guide to fixed depths</a></p>
  </section>;
}

function Records({ comparison, onLocate }) {
  const [page, setPage] = useState(0);
  const [periodIndex, setPeriodIndex] = useState(0);
  const rows = useMemo(() => [...comparison[periodIndex].selected]
    .sort((a, b) => b.magnitude - a.magnitude || a.date.localeCompare(b.date)), [comparison, periodIndex]);
  const pages = Math.ceil(rows.length / pageSize);

  return <>
    <label className={styles.tableChoice}>Records from period
      <select value={periodIndex} onChange={event => { setPeriodIndex(Number(event.target.value)); setPage(0); }}>
        {comparison.map(({ period }, index) => <option key={period.id} value={index}>{period.label}</option>)}
      </select>
    </label>
    {pages ? <>
      <div className={styles.tableScroll} role="region" aria-label="Earthquake catalog records" tabIndex={0}>
        <table className={styles.records}>
          <thead><tr><th scope="col">Place</th><th scope="col">Date (UTC)</th><th scope="col">Magnitude</th><th scope="col">Depth (km)</th><th scope="col">Map</th></tr></thead>
          <tbody>{rows.slice(page * pageSize, (page + 1) * pageSize).map(row => <tr key={row.id}>
            <th scope="row"><a href={row.url}>{row.name} ↗</a></th>
            <td>{row.date.slice(0, 10)}</td><td>{amount.format(row.magnitude)}</td>
            <td>{Number.isFinite(row.depth) ? amount.format(row.depth) : 'Not recorded'}</td>
            <td><button type="button" aria-label={`Locate ${row.name} on ${row.date.slice(0, 10)}`} onClick={() => onLocate(row, periodIndex)}>Locate</button></td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className={styles.pager}>
        <button type="button" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
        <span role="status">Page {page + 1} of {pages}</span>
        <button type="button" disabled={page + 1 === pages} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </> : <p>No events in this period met the selected magnitude.</p>}
  </>;
}

export default function EarthquakeLab({ initial }) {
  const search = useSyncExternalStore(subscribeLocation, locationSearch, serverSearch);
  const settings = useMemo(() => search === null ? initial : catalogSettings(Object.fromEntries(new URLSearchParams(search))), [search, initial]);
  const [share, setShare] = useState(null);
  const shareId = useRef(0);
  const selectionKey = JSON.stringify(settings);
  const mapHeading = useRef(null);
  const { bundle, state, retry, snapshotSha256 } = useStoryBundle('shaking-ground');
  const source = bundle?.data.sourceSnapshot;
  const coverage = useMemo(() => catalogWindow(source?.url), [source?.url]);
  const { first, second, mag: threshold, layer } = settings;
  const comparison = useMemo(() => bundle ? compareCatalog(
    bundle.data.records, [PERIODS.find(period => period.id === first), PERIODS.find(period => period.id === second)],
    threshold, coverage,
  ) : null, [bundle, first, second, threshold, coverage]);
  const ready = state === 'ready' && comparison?.every(Boolean);
  const selected = ready ? comparison.flatMap((result, index) => layer === 'both' || layer === String(index) ? result.selected : [])
    .find(row => row.id === settings.event) ?? null : null;
  const currentShare = share?.key === selectionKey ? share : null;

  function update(change) {
    const href = catalogLink(window.location.href, { ...settings, event: '', ...change });
    if (href === window.location.href) return;
    shareId.current += 1; setShare(null);
    window.history.pushState(window.history.state, '', href);
    window.dispatchEvent(new Event(LOCATION_EVENT));
  }

  function locate(row, periodIndex) {
    update({ event: row.id, layer: layer === 'both' ? 'both' : String(periodIndex) });
    const heading = mapHeading.current; if (!heading) return;
    const part = heading.closest('details'); if (part) part.open = true;
    heading.focus();
  }

  async function copyLink() {
    if (!ready) return;
    const href = catalogLink(window.location.href, { ...settings, event: selected?.id ?? '' });
    const id = ++shareId.current;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(href);
      if (id === shareId.current) setShare({ key: selectionKey, status: 'View link copied.', fallback: '' });
    } catch {
      if (id === shareId.current) setShare({ key: selectionKey, status: 'Select and copy the view link below.', fallback: href });
    }
  }

  const years = useMemo(() => bundle && coverage ? catalogYears(bundle.data.records, threshold, coverage) : null, [bundle, threshold, coverage]);
  const columns = useMemo(() => years?.map(({ year, rows, strong, middle }) => ({ key: year, label: String(year), short: `’${String(year).slice(2)}`, count: rows.length, shades: [[strong, STONES.strong], [middle, STONES.middle], [rows.length - strong - middle, STONES.small]] })), [years]);
  const everyYear = useMemo(() => years ? [{ selected: years.flatMap(({ rows }) => rows) }] : null, [years]);
  const [view, setView] = useState('years');
  const most = years?.length ? years.reduce((best, item) => item.rows.length > best.rows.length ? item : best) : null, latest = years?.at(-1), shown = ready && most;
  // A link that names its own periods, layer or earthquake opens on them.
  const usual = catalogSettings(), linked = ['first', 'second', 'layer', 'event'].some(key => initial[key] !== usual[key]);

  return <main className={styles.page}>
    <div className={styles.frame}>
      <LabOpening question="Are Kansas earthquakes fading?" busy={!shown}>
        <LabPicture note={shown && <><i className={styles.stone} style={{ background: STONES.strong }} />4 or more {threshold < 4 && <><i className={styles.stone} style={{ background: STONES.middle }} />3 to 3.9</>}{threshold < 3 && <><i className={styles.stone} style={{ background: STONES.small }} />smaller. </>}{view === 'years' ? 'One dot is one earthquake.' : ''}</>}>
          {shown ? view === 'years' ? <DotColumns columns={columns} chosen={most.year} name={`Earthquakes of magnitude ${mag(threshold)} or more in each year`} tell={column => `${column.label}: ${countLabel(column.count, 'earthquake')}`} />
            : <EpicenterMap comparison={everyYear} layer="both" stones={STONES} label={`${countLabel(everyYear[0].selected.length, 'earthquake')} on a map of Kansas, ${years[0].year} to ${latest.year}.`} />
            : <p className={styles.notice} data-loading={(!bundle && state === 'loading') || undefined} role="status">{bundle ? 'The records do not cover both periods in full.' :
              state === 'waiting' || state === 'offline' ? 'The earthquake records could not be loaded. Try again, or open the source at the end of the page.' : 'Getting the earthquake records…'}
              {!bundle && <button type="button" disabled={state === 'loading'} onClick={retry}>Try again</button>}</p>}
        </LabPicture>
        <LabSay>{shown ? most.rows.length ? <><strong>{amount.format(most.rows.length)}</strong> in {most.year}, the most of any year, and <strong>{amount.format(latest.rows.length)}</strong> in {latest.year}. All were magnitude {mag(threshold)} or more, in Kansas or just over the state line.</> : `None on record reached magnitude ${mag(threshold)} between ${years[0].year} and ${latest.year}.` : 'Each recorded earthquake in and just around Kansas since 2010.'}</LabSay>
        <LabControls>
          <label htmlFor="quake-threshold"><span>Smallest size <b>{mag(threshold)}</b></span>
            <input id="quake-threshold" type="range" step=".1" min="1" max="5" value={threshold}
              aria-valuetext={`Magnitude ${mag(threshold)} or greater`} onChange={event => update({ mag: Number(event.target.value) })}/></label>
          <LabChoice label="How to see them" value={view} options={[['years', 'Years'], ['map', 'Map']]} onChange={setView} />
        </LabControls>
      </LabOpening>
      <LabPart title="Compare two periods" hint="Four years against four years, by size and by depth" open={linked}>
        <section className={styles.card} aria-labelledby="compare-title">
        <h3 id="compare-title">Two four-year periods</h3>
        <div className={styles.setup}>
          <PeriodChoice label="First period" value={first} other={second} onChange={value => update({ first: value })}/>
          <PeriodChoice label="Second period" value={second} other={first} onChange={value => update({ second: value })}/>
        </div>
        {ready && <div className={styles.summaries} aria-live="polite" aria-atomic="true">
          {comparison.map((result, index) => <PeriodSummary key={result.period.id} result={result} index={index}/>)}
        </div>}
        </section>
        {ready && <><ThresholdChart comparison={comparison} threshold={threshold} onSelect={value => update({ mag: value })}/>
        <DepthChart comparison={comparison} threshold={threshold}/></>}
      </LabPart>
      <LabPart title="Where they were" hint="The two periods on one map" open={linked}>{ready &&
        <section className={styles.card} aria-labelledby="catalog-map">
          <div className={styles.sectionIntro}>
            <div>
              <h3 id="catalog-map" ref={mapHeading} tabIndex={-1}>Where the two periods shook</h3>
              <p>One mark for each earthquake of {mag(threshold)} or more. Marks can overlap.</p>
            </div>
            <label>Map layer<select value={layer} onChange={event => update({ layer: event.target.value })}>
              <option value="both">Both periods</option>
              {comparison.map(({ period }, index) => <option key={period.id} value={String(index)}>{period.label}</option>)}
            </select></label>
          </div>
          <div className={styles.map}>
            <ul className={styles.legend} aria-label="Map legend">
              {comparison.map(({ period, selected: events }, index) => (layer === 'both' || Number(layer) === index) &&
                <li key={period.id}><i data-period={index} aria-hidden="true"/>{period.label} · {countLabel(events.length, 'earthquake')}</li>)}
              <li><i data-period="boundary" aria-hidden="true"/>The area searched</li>
            </ul>
            <EpicenterMap comparison={comparison} layer={layer} selected={selected}/>
            {selected && <div className={styles.located}><p role="status">Highlighted <a href={selected.url}>{selected.name} ↗</a> · {selected.date.slice(0, 10)} UTC · M {amount.format(selected.magnitude)}</p>
              <button type="button" onClick={() => update({ event: '' })}>Clear highlighted event</button></div>}
            {settings.event && !selected && <div className={styles.located}><p role="status">The linked event is outside this view or not in these records. Check the periods, minimum magnitude and map layer.</p>
              <button type="button" onClick={() => update({ event: '' })}>Clear highlighted event</button></div>}
          </div>
          <p className={styles.caption}>{KANSAS_OUTLINE_CREDIT} The area searched reaches a little into the neighboring states. <Link href={explorer} prefetch={false}>Open recent USGS earthquakes and shaded relief in Explorer ↗</Link></p>
        </section>
      }</LabPart>
      <LabPart title="Every earthquake" hint="Its place, date, size and depth">{ready &&
        <section className={styles.card} aria-labelledby="catalog-evidence">
          <div className={styles.sectionIntro}>
            <div><h3 id="catalog-evidence">The earthquakes in both periods</h3><p>Open one at the U.S. Geological Survey, or find it on the map.</p></div>
          </div>
          <Records key={`${first}-${second}-${threshold}`} comparison={comparison} onLocate={locate}/>
        </section>
      }</LabPart>
      <LabPart title="Sources and method">
        <section className={styles.card} aria-labelledby="catalog-method">
        <h3 id="catalog-method">What this record can say</h3>
        <p>The records come from the U.S. Geological Survey. A zero means none that size was recorded. Small ones can be missed, more so in some places and years. The comparison divides each period by its four years. How each size was measured, and whether a person has checked it, are in the download.</p>
        <p>Depths are estimates. This record can’t say what caused an earthquake or when the next one comes.</p>
        <p>{coverage && <>The records run from {coverage.start} to the start of {coverage.end}, in universal time. Only full years are drawn. </>}
          <a href={usgsDocs}>USGS catalog documentation ↗</a>{source && <> · <a href={source.url}>Source query ↗</a></>}</p>
      </section>
      </LabPart>
      <LabEnd>
        <GuidedReportActions small ready={Boolean(ready&&snapshotSha256)} capture={()=>earthquakeGuideReport(bundle,settings,snapshotSha256)}/>
        <button type="button" disabled={!ready} onClick={() => downloadCSV(`kansas-earthquake-catalog-${first}-${second}-M${mag(threshold)}.csv`, catalogCsv(comparison))}>Download selected records</button>
        <button type="button" disabled={!ready} onClick={copyLink}>Copy view link</button>
        <Link href="/science?show=charts&story=shaking-ground">See it as a story</Link>
        {currentShare && <div className={styles.share}><p role="status">{currentShare.status}</p>
          {currentShare.fallback && <label>View link<input aria-label="Earthquake view link" type="text" readOnly value={currentShare.fallback} onFocus={event => event.target.select()}/></label>}</div>}
      </LabEnd>
    </div>
  </main>;
}
