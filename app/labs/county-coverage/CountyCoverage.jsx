'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { downloadCSV } from '../../living-welcome/stories/story-kit.mjs';
import { buildCountyCoverage, COVERAGE_STATES, coverageCsv } from './coverage-model.mjs';
import { coverageDescriptors, loadCoverageSource } from './coverage-loader.mjs';
import styles from './coverage.module.css';

const number = value => new Intl.NumberFormat('en-US').format(value);
function captureDate(value) {
  const parsed = new Date(value);
  return value && Number.isFinite(parsed.getTime()) ? parsed.toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC') : 'Not supplied';
}

function useCoverageSource(id, manifest) {
  const [result, setResult] = useState({ state: 'not-checked' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve().then(async () => {
      if (controller.signal.aborted) return;
      setResult({ state: 'loading' });
      try {
        const next = await loadCoverageSource(id, manifest, { signal: controller.signal });
        if (!controller.signal.aborted) setResult(next);
      } catch {
        if (!controller.signal.aborted) setResult({ state: 'unavailable' });
      }
    });
    return () => controller.abort();
  }, [id, manifest, attempt]);
  return { result, retry: () => setAttempt(current => current + 1) };
}

function CoverageCell({ cell, source }) {
  return <td data-state={cell.state}>
    <strong className={styles.status}>{COVERAGE_STATES[cell.state]}</strong>
    {cell.records !== null && <>
      <span className={styles.count}>{number(cell.records)} / {number(cell.periodsExamined)}</span>
      <span className={styles.unit}>{source.unit}</span>
      {cell.missingPeriods > 0 && cell.records > 0 && <small>{number(cell.missingPeriods)} periods without a record</small>}
    </>}
    {cell.state === 'not-checked' && <small>File has not been checked.</small>}
    {cell.state === 'checking' && <small>Reading the captured file.</small>}
    {cell.state === 'unavailable' && <small>Counts unknown; retry the source above.</small>}
    {cell.state === 'empty' && <small>No record in this captured period.</small>}
  </td>;
}

function SourceCard({ source, retry }) {
  return <article className={styles.sourceCard} data-source={source.id} data-source-state={source.state}>
    <p className={styles.provider}>{source.provider}</p>
    <h2>{source.label}</h2>
    <p className={styles.vintage}>{source.vintage}</p>
    <dl>
      <div><dt>Reporting period</dt><dd>{source.periodLabel}</dd></div>
      <div><dt>Captured file prepared</dt><dd><time dateTime={source.capturedAt ?? undefined}>{captureDate(source.capturedAt)}</time></dd></div>
    </dl>
    {source.state === 'ready' ? <p className={styles.sourceResult}><strong>{number(source.countiesPresent)} / 105 counties</strong> with records<br />
      {number(source.records)} records · {number(source.countiesAbsent)} counties without records
      {source.countiesPartial > 0 && <><br />{number(source.countiesPartial)} counties missing one or more periods</>}
    </p> : <p className={styles.sourceResult} role="status">{COVERAGE_STATES[source.state]}{source.error && <><br />{source.error}</>}</p>}
    {source.state === 'unavailable' && <button type="button" onClick={retry}>Retry {source.label.toLowerCase()}</button>}
    <details><summary>Interpretation and source identity</summary>
      <p>{source.note}</p>
      <p>Counts describe records in this captured file. A record may have missing fields or cover only part of a reporting period. The file is checked against its recorded size, SHA-256 and data format before counts appear.</p>
      <a href={source.path} download>Captured display file ↓</a>
      <p className={styles.hash}><span>Recorded SHA-256</span><code>{source.sha256}</code></p>
      {source.state === 'ready' && <ul>{source.sourceUrls.map(url => <li key={url}><a href={url} target="_blank" rel="noreferrer">{url}</a></li>)}</ul>}
    </details>
    <Link className={styles.sourceLink} href={source.href} prefetch={false}>Open the analysis ↗</Link>
  </article>;
}

export default function CountyCoverage({ droughtManifest }) {
  const population = useCoverageSource('census-mosaic', droughtManifest);
  const conditions = useCoverageSource('county-conditions', droughtManifest);
  const drought = useCoverageSource('county-drought', droughtManifest);
  const air = useCoverageSource('air-and-health', droughtManifest);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const descriptors = useMemo(() => coverageDescriptors(droughtManifest), [droughtManifest]);
  const model = useMemo(() => buildCountyCoverage({
    'census-mosaic': population.result, 'county-conditions': conditions.result,
    'county-drought': drought.result, 'air-and-health': air.result,
  }, descriptors, droughtManifest), [population.result, conditions.result, drought.result, air.result, descriptors, droughtManifest]);
  const retries = { 'census-mosaic': population.retry, 'county-conditions': conditions.retry,
    'county-drought': drought.retry, 'air-and-health': air.retry };
  const normalizedQuery = query.trim().toLocaleLowerCase('en-US');
  const visible = model.rows.filter(county => {
    if (normalizedQuery && !(county.name + ' ' + county.fips).toLocaleLowerCase('en-US').includes(normalizedQuery)) return false;
    if (filter === 'gaps') return Object.values(county.cells).some(cell => cell.missingPeriods > 0);
    if (filter === 'unavailable') return Object.values(county.cells).some(cell => cell.state === 'unavailable');
    return true;
  });
  return <div className={styles.page}>
    <nav className={styles.nav} aria-label="County coverage navigation">
      <Link href="/science">KFM · Science &amp; Labs</Link>
      <Link href="/labs/observatory">County Observatory</Link>
      <Link href="/labs/county-drought">County Drought &amp; Winter Wheat</Link>
      <Link href="/data-library">Data Library</Link>
    </nav>
    <main className={styles.main}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>105 KANSAS COUNTIES · CAPTURED PUBLIC DATA</p>
        <h1>County coverage</h1>
        <p className={styles.lead}>See which counties have records in four public datasets, how many reporting periods they cover, and when the files were captured.</p>
        <p className={styles.scope}>Coverage is based on these four captured public files. It does not show current intake or the full catalog. Reporting periods and capture dates are shown separately.</p>
        <a className={styles.jump} href="#county-coverage-table">Go to the county table ↓</a>
      </header>
      <section className={styles.sourceGrid} aria-label="Captured datasets and dates">
        {model.sources.map(source => <SourceCard key={source.id} source={source} retry={retries[source.id]} />)}
      </section>
      <section className={styles.board} aria-labelledby="county-table-heading">
        <div className={styles.boardHeading}><div><h2 id="county-table-heading">Every county, with the gaps visible</h2>
          <p role="status">{model.checkedSources} of 4 captured files checked · {visible.length} of 105 counties shown</p></div>
          <button type="button" disabled={!model.checkedSources} onClick={() => downloadCSV('kfm-county-coverage.csv', coverageCsv(model))}>Download all county coverage CSV ↓</button>
        </div>
        <div className={styles.filters}>
          <label>Find a county or FIPS<input type="search" value={query} maxLength={80} onChange={event => setQuery(event.target.value)} placeholder="County name or five-digit code" /></label>
          <label>Show<select value={filter} onChange={event => setFilter(event.target.value)}>
            <option value="all">All counties</option><option value="gaps">Missing captured periods</option><option value="unavailable">Unavailable source checks</option>
          </select></label>
          {(query || filter !== 'all') && <button type="button" onClick={() => { setQuery(''); setFilter('all'); }}>Clear filters</button>}
        </div>
        <p id="county-coverage-help" className={styles.tableHelp}>Each fraction counts records present out of reporting periods examined in that source. “No records here” describes the captured file; “Unavailable” means the check failed. Swipe horizontally for all four datasets on a narrow screen.</p>
        <div className={styles.tableScroll} id="county-coverage-table" role="region" aria-label="County coverage table, horizontally scrollable" aria-describedby="county-coverage-help" tabIndex={0}>
          <table><caption>County records in independently dated, captured public files</caption>
            <thead><tr><th scope="col">County / Census FIPS</th>{model.sources.map(source => <th scope="col" key={source.id}>{source.label}</th>)}</tr></thead>
            <tbody>{visible.map(county => <tr key={county.fips} data-county={county.fips}>
              <th scope="row"><Link href={'/labs/observatory?county=' + county.fips} prefetch={false}>{county.name}</Link><small>{county.fips}</small></th>
              {model.sources.map(source => <CoverageCell key={source.id} source={source} cell={county.cells[source.id]} />)}
            </tr>)}</tbody>
          </table>
        </div>
        {!visible.length && <p className={styles.empty} role="status">No counties match these filters. Clear the filters to return to all 105.</p>}
        <p className={styles.exportNote}>The CSV includes all 105 counties and all four source states, regardless of the current filter. Unknown counts stay blank. Source periods, capture dates and file hashes travel with every row.</p>
      </section>
      <section className={styles.beyond} aria-labelledby="coverage-scope-heading"><h2 id="coverage-scope-heading">What this board covers</h2>
        <p>Each row uses the official five-digit Census code for a Kansas county. A source contributes counts only after its captured file has been checked. Successful sources stay visible if another source is unavailable.</p>
        <p>A record may contain missing fields or cover fewer days than its reporting period. Check the source notes before comparing counties. Other collections are not assessed by this board.</p>
        <div><Link href="/data-library">Browse other public collections ↗</Link><Link href="/labs/county-drought">Explore county drought and winter wheat ↗</Link></div>
      </section>
    </main>
  </div>;
}
