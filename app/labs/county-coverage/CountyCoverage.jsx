'use client';

import { useEffect, useMemo, useState } from 'react';
import { anyText, oneOf, useKept } from '../../kept-in-address';
import Link from 'next/link';
import { downloadCSV } from '../../living-welcome/stories/story-kit.mjs';
import { buildCountyCoverage, COVERAGE_STATES, coverageCsv } from './coverage-model.mjs';
import { coverageDescriptors, loadCoverageSource } from './coverage-loader.mjs';
import { CountyMap, MapKey, NO_COLOR } from '../county-map';
import { LabControls, LabEnd, LabMore, LabOpening, LabPart, LabPicture, LabSay } from '../lab-frame.jsx';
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
    {cell.records === null ? <strong className={styles.status}>{COVERAGE_STATES[cell.state]}</strong>
      : cell.records === 0 ? <strong className={styles.status}>None</strong>
      : <><span className={styles.count}>{number(cell.records)} of {number(cell.periodsExamined)}</span> <span className={styles.unit}>{source.unit}</span></>}
  </td>;
}

function SourceNote({ source, retry }) {
  return <article className={styles.source} data-source={source.id} data-source-state={source.state}>
    <h3>{source.label}</h3>
    <p>{source.provider}. {source.vintage}. {source.note}</p>
    {source.state === 'ready' ? <p><strong>{number(source.countiesPresent)} of 105 counties</strong> have records, {number(source.records)} in all, for {source.periodLabel}.{source.countiesPartial > 0 && ` ${number(source.countiesPartial)} counties miss one or more ${source.unit}.`}</p>
      : <p role="status">{COVERAGE_STATES[source.state]}.{source.error && ` ${source.error}`}</p>}
    {source.state === 'unavailable' && <button type="button" onClick={retry}>Try {source.label.toLowerCase()} again</button>}
    <p><Link href={source.href} prefetch={false}>See these figures</Link> · <a href={source.path} download>Download the file</a></p>
    <p className={styles.fine}>Saved {captureDate(source.capturedAt)}. File check <code>{source.sha256}</code></p>
    {source.state === 'ready' && <ul className={styles.fine}>{source.sourceUrls.map(url => <li key={url}><a href={url} target="_blank" rel="noreferrer">{url}</a></li>)}</ul>}
  </article>;
}

const SHADES = ['#4c5f8a', '#7f97cf', '#c3d2f7'];

export default function CountyCoverage({ droughtManifest, width, height, counties }) {
  const population = useCoverageSource('census-mosaic', droughtManifest);
  const conditions = useCoverageSource('county-conditions', droughtManifest);
  const drought = useCoverageSource('county-drought', droughtManifest);
  const air = useCoverageSource('air-and-health', droughtManifest);
  const [query, setQuery] = useKept('county', '', anyText(60));
  const [set, setSet] = useKept('records', 'air-and-health', oneOf(['census-mosaic', 'county-conditions', 'county-drought']));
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
  // The map shows one set of figures at a time. It opens on air quality, the only one with gaps.
  const source = model.sources.find(item => item.id === set), chosen = model.rows.find(county => normalizedQuery && (county.fips === normalizedQuery || county.name.toLocaleLowerCase('en-US').replace(/ county$/, '') === normalizedQuery.replace(/ county$/, '')));
  const cellOf = fips => model.rows.find(county => county.fips === fips).cells[set], order = [...model.rows].sort((a, b) => (b.cells[set].records ?? 0) - (a.cells[set].records ?? 0)).map(county => county.fips);
  const amount = cell => cell.records === null ? COVERAGE_STATES[cell.state].toLowerCase() : cell.records === 0 ? 'no records' : `${number(cell.records)} of ${number(cell.periodsExamined)} ${source.unit}`;
  const full = model.sources.filter(item => item.state === 'ready' && item.countiesPresent === 105 && item.countiesPartial === 0).length;
  const paint = cell => cell.records ? cell.missingPeriods ? cell.records * 2 >= cell.periodsExamined ? SHADES[1] : SHADES[0] : SHADES[2] : null;
  return <main className={styles.page}>
    <LabOpening question="Which counties have records?" busy={source.state !== 'ready' && source.state !== 'unavailable'}>
      <LabPicture kansas note={<MapKey title="" items={[[SHADES[2], 'Every one'], [SHADES[1], 'Half or more'], [SHADES[0], 'Under half'], [NO_COLOR, source.state === 'ready' ? 'None' : COVERAGE_STATES[source.state]]]} />}>
        <CountyMap counties={counties} width={width} height={height} order={order} picked={chosen?.fips ?? null} named label={`County, by ${source.short.toLowerCase()} records. The arrow keys go from the most to the fewest.`} color={fips => paint(cellOf(fips))}
          tell={fips => `${model.rows.find(county => county.fips === fips).name}, ${source.short.toLowerCase()}: ${amount(cellOf(fips))}`} onPick={fips => setQuery(model.rows.find(county => county.fips === fips).name)} />
      </LabPicture>
      <LabSay>{source.state !== 'ready' ? source.state === 'unavailable' ? <>The {source.short.toLowerCase()} file did not load. The other sets still work.</> : 'Loading the records.'
        : chosen ? <><strong>{chosen.name}</strong> has {source.short.toLowerCase()} records for <strong>{number(cellOf(chosen.fips).records)}</strong> of {number(source.periodsExamined)} {source.unit}.</>
        : <><strong>{number(source.countiesPresent)}</strong> of 105 counties have {source.short.toLowerCase()} records, {source.periodLabel}.{set === 'air-and-health' && ' No record does not mean clean air.'}</>}</LabSay>
      <LabControls>
        <label>Records<select value={set} onChange={event => setSet(event.target.value)}>{model.sources.map(item => <option key={item.id} value={item.id}>{item.short}</option>)}</select></label>
        <label>Find a county<input type="search" value={query} maxLength={80} onChange={event => setQuery(event.target.value)} placeholder="Ellis"/></label>
      </LabControls>
      <LabMore><label>List<select value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="all">All counties</option><option value="gaps">Only counties with a gap</option><option value="unavailable">Only files that did not load</option>
      </select></label>{(query || filter !== 'all') && <button type="button" onClick={() => { setQuery(''); setFilter('all'); }}>Show all counties</button>}</LabMore>
    </LabOpening>

    <LabPart title="Every county" hint={`${visible.length} of 105 shown`}><section aria-labelledby="county-table-heading">
      <h3 id="county-table-heading" className="sr-only">Every county, with the gaps visible</h3>
      <p role="status" id="county-coverage-help" className={styles.fine}>{model.checkedSources} of 4 files loaded{full > 0 && `, and ${full} ${full === 1 ? 'has' : 'have'} every county`}. Each figure is the records a county has, out of all it could have.</p>
      <div className={styles.tableScroll} id="county-coverage-table" role="region" aria-label="County coverage table, scrolls sideways" aria-describedby="county-coverage-help" tabIndex={0}>
        <table><caption className="sr-only">County coverage: records in four public files</caption>
          <thead><tr><th scope="col">County</th>{model.sources.map(item => <th scope="col" key={item.id}>{item.short}</th>)}</tr></thead>
          <tbody>{visible.map(county => <tr key={county.fips} data-county={county.fips}>
            <th scope="row"><Link href={'/compare?what=places&county=' + county.fips} prefetch={false}>{county.name}</Link></th>
            {model.sources.map(item => <CoverageCell key={item.id} source={item} cell={county.cells[item.id]} />)}
          </tr>)}</tbody>
        </table>
      </div>
      {!visible.length && <p role="status">No county matches. Clear the search to see all 105.</p>}
    </section></LabPart>
    <LabPart title="The four sets of records" hint="Who made them, and when"><section id="coverage-files" className={styles.sources}>
      {model.sources.map(item => <SourceNote key={item.id} source={item} retry={retries[item.id]} />)}
    </section></LabPart>
    <LabPart title="Sources and method"><section id="coverage-method" className={styles.sources}>
      <p>This covers four public files saved on the dates shown. It is not everything on this site. Other collections are not assessed here.</p>
      <p>These are counts of records in the saved files. A record may have gaps, or cover fewer days than its year or period. Read the notes on each set before comparing counties.</p>
      <p>The spreadsheet file has all 105 counties, whatever you searched for, with each county’s five-digit Census code. An unknown count is left blank. If one file does not load, the others still show.</p>
    </section></LabPart>
    <LabEnd>
      <button type="button" disabled={!model.checkedSources} onClick={() => downloadCSV('kfm-county-coverage.csv', coverageCsv(model))}>Download every county (CSV)</button>
      <Link href="/data-library">Other public collections</Link><Link href="/labs/county-drought">County drought and winter wheat</Link>
    </LabEnd>
  </main>;
}
