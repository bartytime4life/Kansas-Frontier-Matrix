'use client';

import GuidedReportActions from '../guided-report-actions.jsx';
import { newspaperGuideReport } from '../guided-report-model.mjs';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { compareIssues, comparisonReceipt, TOPIC_COMPARISONS } from './cohort.mjs';
import cohort from './reflector-cohort.json';
import styles from './pulse.module.css';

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

export default function NewspaperPulse() {
  const [terms, setTerms] = useState(defaults);
  const [view, setView] = useState(defaultView);
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');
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

  return <main className={styles.page}>
    <header className={styles.hero}>
      <nav aria-label="Research navigation">
        <Link href="/labs">Research Labs</Link>
        <Link href="/data-library#archive-search-title">Archive search</Link>
      </nav>
      <div className={styles.heroBody}>
        <div>
          <h1>Newspaper Pulse</h1>
          <p>Explore schools, elections, medicine, and everyday life in the <i>{cohort.title}</i>. Compare two January issues and open the original pages.</p>
        </div>
        <dl className={styles.coverage}>
          <div><dt>Digitized pages</dt><dd>{pageTotal}</dd></div>
          <div><dt>January editions</dt><dd>1890 · 1900</dd></div>
        </dl>
      </div>
    </header>

    <div className={styles.workspace}>
      <section className={styles.topics} aria-labelledby="pulse-topics">
        <h2 id="pulse-topics">Explore by topic</h2>
        <div className={styles.topicGrid}>
          {TOPIC_COMPARISONS.map(topic => <button
            key={topic.label}
            type="button"
            className={styles.topicButton}
            aria-pressed={topic.terms.every((word, index) => word === result.terms[index])}
            onClick={() => compareWords(topic.terms)}
          >
            <strong>{topic.label}</strong>
            <span>{topic.terms.join(' · ')}</span>
          </button>)}
        </div>
      </section>

      <section aria-labelledby="pulse-comparison">
        <h2 id="pulse-comparison">Compare two words</h2>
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
          <button type="submit">Compare words</button>
        </form>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <p className={styles.srOnly} role="status">{announcement}</p>

        <figure className={styles.chart}>
          <figcaption>Share of digitized pages containing each word</figcaption>
          <div className={styles.chartGrid}>
            {result.issues.map(issue => <section className={styles.issue} key={issue.date} aria-label={dateLabel(issue.date)}>
              <header>
                <h3>{dateLabel(issue.date)}</h3>
                <span>{issue.pageCount} pages</span>
              </header>
              {issue.shares.map((share, index) => <div key={index} className={styles.series}>
                <div><strong>{result.terms[index]}</strong><span>{issue.totals[index]} of {issue.pageCount} · {share === null ? 'Unavailable' : percent.format(share)}</span></div>
                <div className={styles.track} aria-hidden="true"><div data-series={index} style={{ width: `${(share ?? 0) * 100}%` }} /></div>
              </div>)}
              <div className={styles.axis} aria-hidden="true"><span>0%</span><span>50%</span><span>100%</span></div>
            </section>)}
          </div>
        </figure>
        <p className={styles.method}>A word counts once on each page where it appears in machine-read text (OCR). Spelling, OCR errors and the two-issue selection limit the comparison.</p>
      </section>

      <section className={styles.records} aria-labelledby="pulse-source-pages">
        <h2 id="pulse-source-pages">Read the source pages</h2>
        <div className={styles.recordControls}>
          <label>Issue
            <select value={issueDate} onChange={event => updateView({ ...view, issueDate: event.target.value })}>
              {result.issues.map(issue => <option key={issue.date} value={issue.date}>{dateLabel(issue.date)}</option>)}
            </select>
          </label>
          <label className={styles.checkbox}>
            <input type="checkbox" checked={matchesOnly} onChange={event => updateView({ ...view, matchesOnly: event.target.checked })} /> Show matching pages only
          </label>
          <a href={selected.issueUrl}>Open the full issue at the Library of Congress</a>
        </div>
        <ul className={styles.pageList}>
          {visiblePages.map(page => <li key={page.url}>
            <a href={page.url}>Page {page.number}</a>
            <span>{page.matches.some(Boolean) ? result.terms.filter((_, index) => page.matches[index]).join(' · ') : 'No OCR match'}</span>
          </li>)}
        </ul>
        {visiblePages.length === 0 && <p>Neither word appeared in the OCR for this issue. Show all pages to inspect the scans.</p>}
        <div className={styles.actions}>
          <button type="button" onClick={download}>Download comparison and sources · JSON</button>
          {archiveTerms.map(term => <Link key={term} href={`/data-library?${new URLSearchParams({
            q: term, source: 'newspapers', title: cohort.lccn, from: searchYear, to: searchYear,
          })}#archive-text-search`}>Search the {searchYear} archive for “{term}”</Link>)}
        </div>
      </section>

      <GuidedReportActions ready={true} capture={()=>newspaperGuideReport(cohort,result,issueDate,matchesOnly)} description="Capture the applied OCR words, page-count comparison and inspected edition. The report retains the two fixed edition denominators."/>
        <footer className={styles.sources}>
        <p><a href={cohort.source.url}>{cohort.source.provider}</a> · Digitized by {cohort.source.digitizedBy} · Retrieved {dateLabel(cohort.retrievedAt.slice(0, 10))}</p>
        <a href={cohort.source.rightsUrl}>Rights and access</a>
      </footer>
    </div>
  </main>;
}
