'use client';

import GuidedReportActions from '../guided-report-actions.jsx';
import { postalGuideReport } from '../guided-report-model.mjs';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { safeCell } from '../../living-welcome/stories/record-model.mjs';
import { downloadCSV } from '../../living-welcome/stories/story-kit.mjs';
import {
  continuityText, mapOfficeGroups, officesInView, plainOffice, postalCSV, postalMap, postalTimeline, recordedEvents,
} from './post-office-model.mjs';
import snapshot from './post-office-snapshot.json';
import styles from './ghost-towns.module.css';
import { LabChoice, LabControls, LabEnd, LabMore, LabOpening, LabPart, LabPicture, LabSay } from '../lab-frame.jsx';
import { dateAfterKey } from '../rows-over-time-model.mjs';

const { boundary, records, source } = snapshot;
const timeline = postalTimeline(records);
const projection = postalMap(boundary.ring, records);
const peak = Math.max(...timeline.years.map(row => row.established + row.discontinued));
const mappedCount = records.filter(record => record.location).length;

const LINES = [...records].sort((a, b) => (a.established ?? 9999) - (b.established ?? 9999) || (a.discontinued ?? 9999) - (b.discontinued ?? 9999) || a.name.localeCompare(b.name));
const FIRST = 1854, LAST = 1960, along = year => (year - FIRST) / (LAST - FIRST) * 100;
// The five years with the most closings. Worked out from the records, so the words on the picture cannot drift from them.
const closed = from => records.filter(record => record.discontinued >= from && record.discontinued < from + 5).length;
const RUSH = timeline.years.map(row => row.year).reduce((best, year) => closed(year) > closed(best) ? year : best, timeline.min);
const life = office => office.established === null ? 'no dates recorded' : office.discontinued === null ? `opened ${office.established}, no closing year recorded` : office.established === office.discontinued ? `opened and closed in ${office.established}` : `${office.established} to ${office.discontinued}`;

/** One line for each post office, from the year it opened to the year it closed. A dotted line has no closing year in the record. */
function Lives({ office, year, onPick }) {
  const board = useRef(null), at = Math.max(0, LINES.findIndex(record => record.id === office.id)), here = LINES[at], tell = `${plainOffice(here.name)}: ${life(here)}`;
  const touch = event => { if (event.type === 'pointermove' && !event.buttons) return; const box = event.currentTarget.getBoundingClientRect(); onPick(LINES[Math.max(0, Math.min(LINES.length - 1, Math.floor((event.clientY - box.top) / box.height * LINES.length)))]); };
  const keys = event => { const next = dateAfterKey(event.key, at, LINES.length); if (next === null) return; event.preventDefault(); onPick(LINES[next]); };
  return <div className={styles.lives}>
    <p className={styles.read} aria-hidden="true">{tell}</p>
    <div ref={board} className={styles.board} role="slider" tabIndex={0} aria-label="Post office, from the first to open to the last" aria-valuemin={1} aria-valuemax={LINES.length} aria-valuenow={at + 1} aria-valuetext={tell} onPointerDown={touch} onPointerMove={touch} onKeyDown={keys}>
      <div className={styles.rush} style={{ left: `${along(RUSH)}%`, width: `${along(RUSH + 5) - along(RUSH)}%` }}><span>{closed(RUSH)} closed, {RUSH} to {RUSH + 4}</span></div>
      {[1860, 1880, 1900, 1920, 1940].map(tick => <i key={tick} className={styles.tick} style={{ left: `${along(tick)}%` }} />)}
      {LINES.map((record, i) => record.established !== null && <b key={record.id} data-open={record.discontinued === null || undefined} data-here={i === at || undefined} data-year={record.established === year || record.discontinued === year || undefined}
        style={{ top: `${i / LINES.length * 100}%`, height: `${100 / LINES.length}%`, left: `${along(record.established)}%`, width: `${along(record.discontinued ?? LAST) - along(record.established)}%` }} />)}
    </div>
    <div className={styles.years} aria-hidden="true">{[1860, 1880, 1900, 1920, 1940].map(tick => <span key={tick} style={{ left: `${along(tick)}%` }}>{tick}</span>)}</div>
  </div>;
}

function Timeline({ year, onYear }) {
  return <div className={styles.timeline}>
    <p className={styles.legend}><span>Opened</span><span>Closed</span></p>
    <div className={styles.yearBars} aria-hidden="true">
      {timeline.years.map(row => <span key={row.year} data-current={row.year === year || undefined}>
        <i className={styles.ended} style={{ height: `${row.discontinued / peak * 100}%` }}/>
        <i className={styles.started} style={{ height: `${row.established / peak * 100}%` }}/>
      </span>)}
    </div>
    <input type="range" id="postal-year" min={timeline.min} max={timeline.max} value={year} step={1} onChange={event => onYear(Number(event.target.value))} aria-label="Year" aria-valuetext={String(year)}/>
    <div className={styles.timelineFooter}><span>{timeline.min}</span><output htmlFor="postal-year">{year}</output><span>{timeline.max}</span></div>
  </div>;
}

function OfficeMap({ visibleRecords, selected, year, view, onPick }) {
  const groups = mapOfficeGroups(visibleRecords, projection.project);
  const unlocated = visibleRecords.filter(record => !record.location).length;
  return <figure className={styles.map}>
    <div className={`kfm-own ${styles.mapArea}`} role="group" aria-label="Approximate places of the post offices listed above">
      <div className={styles.countyShape} style={{ clipPath: projection.boundaryClip }} aria-hidden="true"/>
      {groups.map(group => {
        const isSelected = group.records.some(record => record.id === selected?.id);
        const next = (group.records.findIndex(record => record.id === selected?.id) + 1) % group.records.length;
        const color = view === 'events' && group.records.every(record => record.discontinued === year && record.established !== year)
          ? 'ended' : 'started';
        return <button key={group.key} type="button" className={styles.pin} data-kind={color} aria-pressed={isSelected}
          style={{ left: `${group.x}%`, top: `${group.y}%` }} onClick={() => onPick(group.records[next].id)}
          aria-label={group.records.length === 1 ? `Read ${plainOffice(group.records[0].name)}` : `Read ${plainOffice(group.records[next].name)}, one of ${group.records.length} at this place`}>
          <span>{group.records.length > 1 ? group.records.length : ''}</span>
        </button>;
      })}
      {groups.length === 0 && <p className={styles.mapEmpty}>None of these has a known place.</p>}
    </div>
    <figcaption>
      {visibleRecords.length - unlocated} of the {visibleRecords.length} listed post offices have an approximate place.
      {unlocated > 0 && ` ${unlocated} stay in the list only.`} The outline is today’s county. North is up.
    </figcaption>
  </figure>;
}

function OfficeSource({ office }) {
  return <article className={styles.recordDetail} aria-labelledby="postal-detail-title">
    <h3 id="postal-detail-title">{plainOffice(office.name)}</h3>
    {office.alternateName && <p>Also written {office.alternateName}</p>}
    <dl>
      <div><dt>Opened</dt><dd>{office.established ?? 'Not recorded'}</dd></div>
      <div><dt>Closed</dt><dd>{office.discontinued ?? 'Not recorded'}</dd></div>
      <div><dt>County</dt><dd>{office.counties.map(plainOffice).join(' / ')}</dd></div>
    </dl>
    <p>{continuityText(office)}</p>
    {office.location
      ? <p>Matched to {office.location.gnisName} in {plainOffice(office.location.gnisCounty)} County on the federal place-name list.</p>
      : <p>No place is recorded for this office.</p>}
    <p className={styles.sourceId}>Record {office.id}{office.location && `, place-name ID ${office.location.gnisId}`}</p>
    <a href={source.url}>Open the original file</a>
  </article>;
}

export default function GhostTowns({ initial }) {
  const [year, setYear] = useState(initial.year);
  const [view, setView] = useState(initial.view);
  const [office, setOffice] = useState(initial.office);
  const [share, setShare] = useState(null);
  const visibleRecords = officesInView(records, year, view);
  const selected = visibleRecords.find(record => record.id === office) ?? visibleRecords[0] ?? records.find(record => record.id === office) ?? LINES[0];
  const opened = records.filter(record => record.established === year).length, ended = records.filter(record => record.discontinued === year).length;
  const lasted = records.filter(record => record.established !== null && record.discontinued !== null).map(record => record.discontinued - record.established).sort((a, b) => a - b);
  const copyLink = async () => {
    const url = new URL('/labs/ghost-towns', window.location.origin);
    url.searchParams.set('year', String(year));
    url.searchParams.set('view', view);
    if (selected) url.searchParams.set('office', selected.id);
    try {
      await navigator.clipboard.writeText(url.href);
      setShare({ message: `Link for ${year} copied.` });
    } catch {
      setShare({ message: `Copy the link for ${year}.`, url: url.href });
    }
  };
  const setEventYear = next => { setYear(next); setView('events'); setShare(null); };
  // One year and one office always belong together: choosing an office moves to the year it opened, unless it already has a date in this one.
  const pick = record => {
    setOffice(record.id); setShare(null);
    if (record.established === null && record.discontinued === null) setView('all');
    else if (view === 'events' && !recordedEvents(record, year).length) setYear(record.established ?? record.discontinued);
  };
  const exportView = () => downloadCSV(
    `douglas-post-office-${view === 'all' ? 'records' : year}.csv`,
    postalCSV(visibleRecords, year, view, source).map(row => row.map(safeCell)),
  );

  return <main className={styles.page}>
    <LabOpening question="How long did a post office last?">
      <LabPicture note="Dotted lines have no closing year."><Lives office={selected} year={year} onPick={pick}/></LabPicture>
      <LabSay>Of {records.length} post offices in Douglas County, <strong>{closed(RUSH)}</strong> closed from {RUSH} to {RUSH + 4}. Half of all that closed lasted {lasted[Math.floor(lasted.length / 2)]} years or less.</LabSay>
      <LabControls>
        <label>Post office<select value={selected.id} onChange={event => pick(records.find(record => record.id === event.target.value))}>{[...records].sort((a, b) => a.name.localeCompare(b.name)).map(record => <option key={record.id} value={record.id}>{plainOffice(record.name)}</option>)}</select></label>
        <label>Year<select value={year} onChange={event => setEventYear(Number(event.target.value))}>{timeline.years.filter(row => row.year === year || row.established + row.discontinued).map(row => <option key={row.year}>{row.year}</option>)}</select></label>
      </LabControls>
      <LabMore><LabChoice label="Records to list" value={view} options={[['events', `Only ${year}`], ['all', 'All records']]} onChange={next => { setView(next); setShare(null); }}/></LabMore>
    </LabOpening>

    <LabPart title={view === 'all' ? 'All the records' : `What happened in ${year}`} hint={view === 'all' ? `${records.length} post offices` : `${opened} opened, ${ended} closed`}><section id="postal-records" className={styles.records}>
      {visibleRecords.length > 0 ? <>
        <ul className={styles.recordList} aria-label="Choose a post office">
          {visibleRecords.map(record => <li key={record.id}>
            <button type="button" aria-pressed={selected.id === record.id} onClick={() => setOffice(record.id)}>
              <span>{plainOffice(record.name)}</span>
              <small>{view === 'all' ? life(record) : recordedEvents(record, year).map(event => event === 'Established' ? 'Opened' : 'Closed').join(' and ').replace('and Closed', 'and closed')}</small>
            </button>
          </li>)}
        </ul>
        <OfficeSource office={selected}/>
      </> : <p className={styles.empty}>No post office has an opening or closing in {year}. Try another year.</p>}
    </section></LabPart>
    <LabPart title="Where they were" hint={`${mappedCount} of ${records.length} have a place`}><section id="postal-map"><OfficeMap visibleRecords={visibleRecords} selected={selected} view={view} year={year} onPick={setOffice}/></section></LabPart>
    <LabPart title="Openings and closings by year" hint={`${timeline.min} to ${timeline.max}`}><section id="postal-years"><Timeline year={year} onYear={setEventYear}/></section></LabPart>
    <LabPart title="Sources and method"><section id="postal-sources" className={styles.sources}>
      <p>{source.authors}, <a href={source.doi}>{source.title} {source.edition}</a>, Harvard Dataverse. <a href={source.licenseUrl}>{source.license}</a>.</p>
      <p>These are all the Kansas records that name Douglas as a county, by the compiler’s own county assignments. They describe post offices, not towns. A closing can be a new name, a move or a merger, and it does not show when people came or left.</p>
      <p>Places are approximate. They come from matching each name to the federal place-name list. The county outline is today’s.</p>
      <p><a href={source.methodUrl}>How the source was made</a> · <a href={source.dictionaryUrl}>Field definitions</a> · <a href={boundary.url}>Census TIGERweb outline</a></p>
      <p>Original file retrieved {source.retrievedAt}, {source.bytes.toLocaleString('en-US')} bytes. <code>SHA-256 {source.sha256}</code></p>
    </section></LabPart>
    <LabEnd>
      <GuidedReportActions small ready={true} capture={() => postalGuideReport(snapshot, year, view)}/>
      <button type="button" disabled={!visibleRecords.length} onClick={exportView}>Download these records (CSV)</button>
      <button type="button" onClick={copyLink}>Copy a link to this view</button>
      <Link href="/data-library?show=close&collection=observations-blevins-post-offices&amp;pack=land-history">Post office records</Link>
      <Link href="/labs/paper-towns">Paper towns of Kansas</Link>
      {share && <div><p role="status">{share.message}</p>{share.url && <input type="url" aria-label="Link to this view" value={share.url} readOnly onFocus={event => event.target.select()}/>}</div>}
    </LabEnd>
  </main>;
}
