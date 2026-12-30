'use client';

import { useEffect, useMemo, useState } from 'react';
import { anyText, oneOf, useKept } from '../../kept-in-address';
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
    {cell.state === 'checking' && <small>Loading.</small>}
    {cell.state === 'unavailable' && <small>Counts unknown; retry the source above.</small>}
    {cell.state === 'empty' && <small>No record in these years.</small>}
  </td>;
}

function SourceCard({ source, retry }) {
  return <article className={styles.sourceCard} data-source={source.id} data-source-state={source.state}>
    <p className={styles.provider}>{source.provider}</p>
    <h2>{source.label}</h2>
    <p className={styles.vintage}>{source.vintage}</p>
    <dl>
      <div><dt>Reporting period</dt><dd>{source.periodLabel}</dd></div>
      <div><dt>File saved</dt><dd><time dateTime={source.capturedAt ?? undefined}>{captureDate(source.capturedAt)}</time></dd></div>
    </dl>
    {source.state === 'ready' ? <p className={styles.sourceResult}><strong>{number(source.countiesPresent)} / 105 counties</strong> with records<br />
      {number(source.records)} records · {number(source.countiesAbsent)} counties without records
      {source.countiesPartial > 0 && <><br />{number(source.countiesPartial)} counties missing one or more periods</>}
    </p> : <p className={styles.sourceResult} role="status">{COVERAGE_STATES[source.state]}{source.error && <><br />{source.error}</>}</p>}
    {source.state === 'unavailable' && <button type="button" onClick={retry}>Retry {source.label.toLowerCase()}</button>}
    <details><summary>Interpretation and source identity</summary>
      <p>{source.note}</p>
      <p>These count the records in the saved file. A record may have gaps or cover only part of a period.</p>
      <a href={source.path} download>Download the file</a>
      <p className={styles.hash}><span>File check</span><code>{source.sha256}</code></p>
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
  const [query, setQuery] = useKept('county', '', anyText(60));
  const [filter, setFilter] = useKept('show', 'all', oneOf(['gaps', 'unavailable']));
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
    <main className={styles.main}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>All 105 Kansas counties</p>
        <h1>County data coverage</h1>
        <p className={styles.lead}>See which counties have records in four public sets of figures, and for how many years.</p>
        <p className={styles.scope}>This covers four public files saved on the dates shown. It is not everything on this site.</p>
        <a className={styles.jump} href="#county-coverage-table">Go to the county table ↓</a>
      </header>
      <section className={styles.sourceGrid} aria-label="The four files and their dates">
        {model.sources.map(source => <SourceCard key={source.id} source={source} retry={retries[source.id]} />)}
      </section>
      <section className={styles.board} aria-labelledby="county-table-heading">
        <div className={styles.boardHeading}><div><h2 id="county-table-heading">Every county, with the gaps visible</h2>
          <p role="status">{model.checkedSources} of 4 files loaded · {visible.length} of 105 counties shown</p></div>
          <button type="button" disabled={!model.checkedSources} onClick={() => downloadCSV('kfm-county-coverage.csv', coverageCsv(model))}>Download all county coverage CSV ↓</button>
        </div>
        <div className={styles.filters}>
          <label>Find a county or FIPS<input type="search" value={query} maxLength={80} onChange={event => setQuery(event.target.value)} placeholder="County name or five-digit code" /></label>
          <label>Show<select value={filter} onChange={event => setFilter(event.target.value)}>
            <option value="all">All counties</option><option value="gaps">Missing periods</option><option value="unavailable">Unavailable source checks</option>
          </select></label>
          {(query || filter !== 'all') && <button type="button" onClick={() => { setQuery(''); setFilter('all'); }}>Clear filters</button>}
        </div>
        <p id="county-coverage-help" className={styles.tableHelp}>Each fraction is the records present out of the periods that source could have. “Unavailable” means the file did not load. On a phone, swipe sideways to see all four.</p>
        <div className={styles.tableScroll} id="county-coverage-table" role="region" aria-label="County coverage table, horizontally scrollable" aria-describedby="county-coverage-help" tabIndex={0}>
          <table><caption>County records in four public files</caption>
            <thead><tr><th scope="col">County / Census FIPS</th>{model.sources.map(source => <th scope="col" key={source.id}>{source.label}</th>)}</tr></thead>
            <tbody>{visible.map(county => <tr key={county.fips} data-county={county.fips}>
              <th scope="row"><Link href={'/compare?what=places&county=' + county.fips} prefetch={false}>{county.name}</Link><small>{county.fips}</small></th>
              {model.sources.map(source => <CoverageCell key={source.id} source={source} cell={county.cells[source.id]} />)}
            </tr>)}</tbody>
          </table>
        </div>
        {!visible.length && <p className={styles.empty} role="status">No counties match these filters. Clear the filters to return to all 105.</p>}
        <p className={styles.exportNote}>The spreadsheet file has all 105 counties, whatever you have filtered. An unknown count is left blank.</p>
      </section>
      <section className={styles.beyond} aria-labelledby="coverage-scope-heading"><h2 id="coverage-scope-heading">What this board covers</h2>
        <p>Each row uses the county’s official five-digit Census code. If one source does not load, the others still show.</p>
        <p>A record may contain missing fields or cover fewer days than its reporting period. Check the source notes before comparing counties. Other collections are not assessed by this board.</p>
        <div><Link href="/data-library">Browse other public collections ↗</Link><Link href="/labs/county-drought">Explore county drought and winter wheat ↗</Link></div>
      </section>
    </main>
  </div>;
}
