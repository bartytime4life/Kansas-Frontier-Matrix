'use client';

import GuidedReportActions from '../guided-report-actions.jsx';
import { newspaperGuideReport } from '../guided-report-model.mjs';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { compareIssues, comparisonReceipt, TOPIC_COMPARISONS } from './cohort.mjs';
import cohort from './reflector-cohort.json';
import styles from './pulse.module.css';
import { LabControls, LabEnd, LabMore, LabOpening, LabPart, LabPicture, LabSay } from '../lab-frame.jsx';
import { dateAfterKey } from '../rows-over-time-model.mjs';

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const dateLabel = date => dateFormat.format(new Date(`${date}T00:00:00Z`));
const pageTotal = cohort.issues.reduce((total, issue) => total + issue.pageCount, 0);
const defaults = TOPIC_COMPARISONS[0].terms;
const defaultView = { result: compareIssues(cohort, ...defaults), issueDate: cohort.issues[0].date, matchesOnly: true };
const historyKey = 'kfmNewspaperPulse';

function readView(saved) {
  if (!Array.isArray(saved?.terms) || saved.terms.length !== 2) return defaultView;
  const result = compareIssues(cohort, ...saved.terms);
  if (!result) return defaultView;
  const issueDate = result.issues.some(issue => issue.date === saved.issueDate) ? saved.issueDate : defaultView.issueDate;
  return { result, issueDate, matchesOnly: saved.matchesOnly !== false };
}

/** Every scanned page as a small sheet of paper. The top half fills when it has the first word, the bottom half when it has the second. */
function Pages({ result, chosen, onPick }) {
  const sheets = result.issues.flatMap(issue => issue.pages.map(page => ({ ...page, date: issue.date }))), at = Math.max(0, sheets.findIndex(sheet => sheet.date === chosen.date && sheet.number === chosen.number)), here = sheets[at];
  const words = result.terms.filter((_, i) => here.matches[i]), tell = `${dateLabel(here.date)}, page ${here.number}: ${words.length ? words.join(' and ') : 'neither word'}`;
  const keys = event => { const next = dateAfterKey(event.key, at, sheets.length); if (next === null) return; event.preventDefault(); onPick(sheets[next].date, sheets[next].number); };
  const touch = event => { const sheet = event.target.closest('[data-page]'); if (sheet) onPick(sheet.dataset.date, Number(sheet.dataset.page)); };
  return <div className={styles.pages}>
    <p className={styles.read} aria-hidden="true">{tell}</p>
    <div className={styles.board} role="slider" tabIndex={0} aria-label="Page. The arrow keys turn the pages of both issues." aria-valuemin={1} aria-valuemax={sheets.length} aria-valuenow={at + 1} aria-valuetext={tell} onKeyDown={keys} onClick={touch}>
      {result.issues.map(issue => <div key={issue.date} className={styles.row}><b>{issue.date.slice(0, 4)}</b><div>{issue.pages.map(page => <span key={page.number} data-page={page.number} data-date={issue.date} data-here={page.url === here.url || undefined}><i data-series={page.matches[0] ? 0 : undefined}/><i data-series={page.matches[1] ? 1 : undefined}/><em>{page.number}</em></span>)}</div></div>)}
    </div>
  </div>;
}

export default function NewspaperPulse() {
  const [terms, setTerms] = useState(defaults);
  const [view, setView] = useState(defaultView);
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [page, setPage] = useState({ date: cohort.issues[0].date, number: 1 });
  const { result, issueDate, matchesOnly } = view;
  const selected = result.issues.find(issue => issue.date === issueDate);
  const visiblePages = selected.pages.filter(page => !matchesOnly || page.matches.some(Boolean));

  useEffect(() => {
    let timer;
    function restore() {
      const restored = readView(window.history.state?.[historyKey]);
      setView(restored);
      setTerms(restored.result.terms);
      setError('');
      setAnnouncement('');
    }
    // Restore after the browser applies its own form state during traversal.
    function restoreAfterTraversal() {
      window.clearTimeout(timer);
      timer = window.setTimeout(restore, 0);
    }
    function restoreFromCache(event) {
      if (event.persisted) restoreAfterTraversal();
    }
    restore();
    window.addEventListener('popstate', restoreAfterTraversal);
    window.addEventListener('pageshow', restoreFromCache);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('popstate', restoreAfterTraversal);
      window.removeEventListener('pageshow', restoreFromCache);
    };
  }, []);

  function updateView(next) {
    setView(next);
    try {
      window.history.replaceState({
        ...window.history.state,
        [historyKey]: { terms: next.result.terms, issueDate: next.issueDate, matchesOnly: next.matchesOnly },
      }, '');
    } catch { /* The live comparison still works when history writes are unavailable. */ }
  }

  function compareWords(words) {
    const next = compareIssues(cohort, ...words);
    if (!next) {
      setError('Enter two different words using letters or numbers.');
      return;
    }
    setError('');
    setTerms(next.terms);
    updateView({ ...view, result: next });
    setAnnouncement(`Compared ${next.terms.join(' and ')} across ${pageTotal} digitized pages.`);
  }

  function download() {
    const receipt = comparisonReceipt(cohort, result);
    const objectUrl = URL.createObjectURL(new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = 'kfm-newspaper-pulse.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  const searchYear = selected.date.slice(0, 4);
  const archiveTerms = result.terms.filter(term => !['and', 'or', 'not'].includes(term));

  const years = result.issues.map(issue => issue.date.slice(0, 4));
  const pick = (issue, number) => { setPage({ date: issue, number }); if (issue !== issueDate) updateView({ ...view, issueDate: issue }); };

  return <main className={styles.page}>
    <LabOpening question="What did a Kansas paper write about?">
      <LabPicture note={<span className={styles.key}><span><i data-series={0}/>Top half: {result.terms[0]}</span><span><i data-series={1}/>Bottom half: {result.terms[1]}</span></span>}>
        <Pages result={result} chosen={page} onPick={pick}/>
      </LabPicture>
      <LabSay><strong>“{result.terms[0]}”</strong> is on {result.issues.map((issue, i) => `${issue.totals[0]} of ${issue.pageCount} pages in ${years[i]}`).join(' and ')}. <strong>“{result.terms[1]}”</strong> is on {result.issues.map(issue => issue.totals[1]).join(' and ')}.</LabSay>
      <LabControls><section className={styles.topics} aria-labelledby="pulse-topics">
        <h2 id="pulse-topics">Choose a subject</h2>
        <div className={styles.topicGrid} role="group" aria-label="Subjects">
          {TOPIC_COMPARISONS.map(topic => <button
            key={topic.label}
            type="button"
            className={styles.topicButton}
            aria-pressed={topic.terms.every((word, index) => word === result.terms[index])}
            onClick={() => { compareWords(topic.terms); }}
          >
            <strong>{topic.label}</strong>
            <span>{topic.terms.join(' · ')}</span>
          </button>)}
        </div>
      </section></LabControls>
      <LabMore><section id="pulse-comparison" aria-label="Compare any two words">
        <form className={styles.form} onSubmit={event => {
          event.preventDefault();
          compareWords(terms);
        }}>
          {terms.map((word, index) => <label key={index}>
            {index === 0 ? 'First word' : 'Second word'}
            <input type="search" required maxLength={40} value={word} onChange={event => {
              const next = [...terms];
              next[index] = event.target.value;
              setTerms(next);
            }} />
          </label>)}
          <button type="submit" className="kfm-main">Compare words</button>
        </form>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <p className={styles.srOnly} role="status">{announcement}</p>

      </section></LabMore>
    </LabOpening>

    <LabPart title="Read the pages" hint={dateLabel(selected.date)}><section className={styles.records} aria-labelledby="pulse-source-pages">
        <h3 id="pulse-source-pages" className={styles.srOnly}>Read the scanned pages</h3>
        <div className={styles.recordControls}>
          <label>Issue
            <select value={issueDate} onChange={event => updateView({ ...view, issueDate: event.target.value })}>
              {result.issues.map(issue => <option key={issue.date} value={issue.date}>{dateLabel(issue.date)}</option>)}
            </select>
          </label>
          <label className={styles.checkbox}>
            <input type="checkbox" checked={matchesOnly} onChange={event => updateView({ ...view, matchesOnly: event.target.checked })} /> Only pages with these words
          </label>
          <a href={selected.issueUrl}>Open the full issue at the Library of Congress</a>
        </div>
        <ul className={styles.pageList}>
          {visiblePages.map(page => <li key={page.url}>
            <a href={page.url}>Page {page.number}</a>
            <span>{page.matches.some(Boolean) ? result.terms.filter((_, index) => page.matches[index]).join(' · ') : 'Neither word'}</span>
          </li>)}
        </ul>
        {visiblePages.length === 0 && <p>Neither word was found in this issue. Show all pages to look for yourself.</p>}
        <p className={styles.actions}>
          {archiveTerms.map(term => <Link key={term} href={`/data-library?${new URLSearchParams({
            q: term, source: 'newspapers', title: cohort.lccn, from: searchYear, to: searchYear,
          })}#archive-text-search`}>Search the {searchYear} archive for “{term}”</Link>)}
        </p>
    </section></LabPart>
    <LabPart title="Share of pages" hint="Both issues, as bars"><section id="pulse-shares">
        <figure className={styles.chart}>
          <figcaption>Share of pages that have each word</figcaption>
          <div className={styles.chartGrid}>
            {result.issues.map(issue => <section className={styles.issue} key={issue.date} aria-label={dateLabel(issue.date)}>
              <header>
                <h3>{dateLabel(issue.date)}</h3>
                <span>{issue.pageCount} pages</span>
              </header>
              {issue.shares.map((share, index) => <div key={index} className={styles.series}>
                <div><strong>{result.terms[index]}</strong><span>{issue.totals[index]} of {issue.pageCount} · {share === null ? 'not known' : percent.format(share)}</span></div>
                <div className={styles.track} aria-hidden="true"><div data-series={index} style={{ width: `${(share ?? 0) * 100}%` }} /></div>
              </div>)}
              <div className={styles.axis} aria-hidden="true"><span>0%</span><span>50%</span><span>100%</span></div>
            </section>)}
          </div>
        </figure>
    </section></LabPart>
    <LabPart title="Sources and method"><section id="pulse-sources" className={styles.sources}>
      <p>These are two issues of the <i>{cohort.title}</i>: {result.issues.map(issue => `${dateLabel(issue.date)}, ${issue.pageCount} pages`).join(', and ')}. Two issues cannot speak for other papers or years.</p>
      <p>A word counts once on each page where it appears. A computer read the scans, so faded or odd type can hide a word or make a false one. Only the exact spelling counts.</p>
      <p><a href={cohort.source.url}>{cohort.source.provider}</a>. Scanned by {cohort.source.digitizedBy}. Read on {dateLabel(cohort.retrievedAt.slice(0, 10))}. <a href={cohort.source.rightsUrl}>Rights and access</a></p>
    </section></LabPart>
    <LabEnd>
      <GuidedReportActions small ready={true} capture={()=>newspaperGuideReport(cohort,result,issueDate,matchesOnly)}/>
      <button type="button" onClick={download}>Download the comparison (JSON)</button>
      <Link href="/data-library#archive-search-title">Archive search</Link>
    </LabEnd>
  </main>;
}
