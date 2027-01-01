"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { anyText, oneOf, pageNumber, useKept } from "../../kept-in-address";
import {
  filterHistoryResearch, historyPerspective, historyYears, historyYearsLabel, historyResearchKnowledgeLink, HISTORY_PERSPECTIVES, loadHistoryResearchCatalog, historySourceTier, sourcesByTier,
  HISTORY_RESEARCH_KINDS, HISTORY_SOURCE_TIER_LABELS, hiddenByDefault, HISTORY_RESEARCH_PAGE_SIZE, type HistoryResearchCatalog, type HistoryResearchRecord,
} from "../../history-research-model";
import { SCIENTIFIC_REPORT_CSS, historyReportMarkup, downloadScientificReport } from "../../scientific-report";
import s from "../../downloads/workspace.module.css";
import h from "../../history-research.module.css";
import SiteFooter from '../../site-footer';
import explore from "../../explore/explore.module.css";
import { LabControls, LabEnd, LabOpening, LabPart, LabPicture, LabSay } from "../../labs/lab-frame.jsx";
import counted from "./years.generated.json";
import { YearsKey, YearsLine } from "./years-line";
import styles from "./years-line.module.css";
const kindLabels = { person: "Person", event: "Event", topic: "Topic", organization: "Organization", fictional: "Fictional character" };
const accessLabels = { readable: "Readable", partial: "Partially accessible", blocked: "Blocked — not acquired" };

const number = (value: number) => value.toLocaleString("en-US");
const entriesOf = (value: number) => `${number(value)} ${value === 1 ? "entry" : "entries"}`;
const GROUPS = counted.groups, YEARS = ["all", ...GROUPS.map(group => group.id), "none"];
const mostOf = (key: "people" | "events") => GROUPS.reduce((most, group) => group.id !== "before" && group[key] > most[key] ? group : most, GROUPS[1]);
/** An address that asks for entries, such as a search, arrives with the list open. */
const ASKS_FOR_ENTRIES = /[?&](find|source|kind|ranker|page)=/;
/** The list opens and comes into view; its search box is then one step away. */
function showEntries() {
  const list = document.getElementById("entries"), part = list?.closest("details"); if (!list || !part) return;
  part.open = true; part.scrollIntoView({ block: "start" }); part.querySelector("summary")?.focus({ preventScroll: true });
}
/** Two entries of the chosen years by name, an event before a person: the order the list itself has. */
const someOf = (records: readonly HistoryResearchRecord[]) => [records.find(record => record.kind === "event"), ...records.filter(record => record.kind === "person").slice(0, 2)].filter(record => record !== undefined).slice(0, 2).map(record => record.title);

export default function PeopleEventsResearch() {
  const [catalog, setCatalog] = useState<HistoryResearchCatalog | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useKept("find", "", anyText(300));
  const [sourceId, setSourceId] = useKept("source", "all", anyText(80));
  const [kind, setKind] = useKept<string>("kind", "all", oneOf(HISTORY_RESEARCH_KINDS));
  const [includeHidden, setIncludeHidden] = useKept<boolean>("ranker", false, text => text === "true");
  const [years, setYears] = useKept<string>("years", "all", oneOf(YEARS));
  const reportHeading = useRef<HTMLHeadingElement>(null);
  const [report, setReport] = useState<{ records: readonly HistoryResearchRecord[]; scope: string } | null>(null);
  const [page, setPage] = useKept("page", 0, pageNumber, page => String(page + 1));
  useEffect(() => { if (report) reportHeading.current?.focus(); }, [report]);
  useEffect(() => {
    const controller = new AbortController();
    void loadHistoryResearchCatalog(controller.signal).then(value => {
      if (!controller.signal.aborted) setCatalog(value);
    }).catch(() => {
      if (!controller.signal.aborted) setError("The entries could not be loaded. Please try again.");
    });
    return () => controller.abort();
  }, [attempt]);
  const records = useMemo(() => catalog ? filterHistoryResearch(catalog, query, sourceId, kind, includeHidden).filter(record => years === "all" || historyYears(record) === years) : [], [catalog, query, sourceId, kind, includeHidden, years]);
  const among = useMemo(() => catalog && years !== "all" ? someOf(filterHistoryResearch(catalog, "", "all", "all").filter(record => historyYears(record) === years)) : [], [catalog, years]);
  const hiddenCount = useMemo(() => catalog?.records.filter(hiddenByDefault).length ?? 0, [catalog]);
  const orderedSources = useMemo(() => catalog ? sourcesByTier(catalog) : [], [catalog]);
  const sources = useMemo(() => new Map(catalog?.sources.map(source => [source.id, source]) ?? []), [catalog]);
  const pages = Math.max(1, Math.ceil(records.length / HISTORY_RESEARCH_PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const first = current * HISTORY_RESEARCH_PAGE_SIZE;
  const clear = () => { setQuery(""); setSourceId("all"); setKind("all"); setIncludeHidden(false); setYears("all"); setPage(0); };
  const filtered = !!query || sourceId !== "all" || kind !== "all" || includeHidden || years !== "all";
  const group = GROUPS.find(item => item.id === years), chooseYears = (value: string) => { setYears(value); setPage(0); };
  const reportMarkup = useMemo(() => catalog && report ? historyReportMarkup(catalog, report.records, report.scope) : "", [catalog, report]);
  const reportScope = `Entries ${first + 1}–${Math.min(first + HISTORY_RESEARCH_PAGE_SIZE, records.length)} of ${records.length} matches · page ${current + 1} of ${pages}. Search: ${query || "all entries"}. Source: ${sources.get(sourceId)?.title ?? "all sources"}. Kind: ${kindLabels[kind as keyof typeof kindLabels] ?? "all kinds"}.${years === "all" ? "" : ` Years: ${historyYearsLabel(years)}.`}`;
  return <main className={`kfm-look ${explore.page} ${explore.pictured}`}><div className={`${explore.frame} ${h.wrap}`}>
    <LabOpening question="Which years do Kansas people and events come from?">
      <LabPicture note={<YearsKey />}><YearsLine groups={GROUPS} entries={counted.entries} dated={counted.dated} years={years} onChange={chooseYears} /></LabPicture>
      <LabSay>{group ? <><strong>{historyYearsLabel(group.id)}</strong> has {entriesOf(group.people + group.events + group.topics)}{among.length ? <>, such as {among.join(" and ")}</> : null}.</>
        : years === "none" ? <><strong>{entriesOf(counted.entries - counted.dated)}</strong> give no year, so they are not in the picture. They are in the list below.</>
        : <>More people begin in the <strong>{mostOf("people").id}s</strong> than in any other ten years, and the <strong>{mostOf("events").id}s</strong> have the most events.</>} A person&rsquo;s year is usually the birth.</LabSay>
      <LabControls><button type="button" className={styles.open} onClick={showEntries}>{group ? `See these ${entriesOf(group.people + group.events + group.topics)}` : "Search the entries"}</button></LabControls>
    </LabOpening>
    {error && <p className={`${s.alert} ${h.list}`} role="alert">{error} <button type="button" onClick={() => { setError(""); setAttempt(value => value + 1); }}>Retry loading</button></p>}
    <LabPart title="Search and read the entries" hint={`${number(counted.entries)} from ${counted.sources} sources`} asked={ASKS_FOR_ENTRIES}><div id="entries" className={h.list}>
    {!catalog && <output className={h.status} aria-live="polite">{error ? "Research catalogue unavailable" : "Loading research metadata from this Site (maximum 3 MiB)…"}</output>}
    {catalog && <>
      {report ? <section aria-label="People and events report preview">
        <style>{SCIENTIFIC_REPORT_CSS}</style>
        <h2 ref={reportHeading} tabIndex={-1}>Visual research report</h2>
        <div className={h.reportActions}><button type="button" onClick={() => setReport(null)}>Back to entries</button><button type="button" onClick={() => downloadScientificReport(report.records.length === 1 ? report.records[0].title : "People and events research", reportMarkup)}>Download visual HTML</button><p>Free, self-contained report · open the download in a browser to print or save as PDF. This selection stays fixed while you preview it.</p></div>
        <div dangerouslySetInnerHTML={{ __html: reportMarkup }} />
      </section> : <section aria-labelledby="research-results-title">
        <h3 id="research-results-title" className={h.browse}>Browse source entries</h3>
        <div className={h.filters}>
          <label htmlFor="history-research-query">Search entries<input id="history-research-query" type="search" value={query} maxLength={300} onChange={event => { setQuery(event.target.value); setPage(0); }} placeholder="Name, date, place or topic…" /></label>
          <label htmlFor="history-research-source">Source<select id="history-research-source" value={sourceId} onChange={event => { setSourceId(event.target.value); setPage(0); }}><option value="all">All sources</option>{orderedSources.map(source => <option key={source.id} value={source.id}>{HISTORY_SOURCE_TIER_LABELS[historySourceTier(source.id)]}: {source.title} ({source.recordCount}; {accessLabels[source.access]})</option>)}</select></label>
          <label htmlFor="history-research-kind">Entry kind<select id="history-research-kind" value={kind} onChange={event => { setKind(event.target.value); setPage(0); }}><option value="all">All kinds</option>{HISTORY_RESEARCH_KINDS.map(value => <option key={value} value={value}>{kindLabels[value]}</option>)}</select></label>
          <label htmlFor="history-research-years">Years<select id="history-research-years" value={years} onChange={event => chooseYears(event.target.value)}>{YEARS.map(value => <option key={value} value={value}>{historyYearsLabel(value)}</option>)}</select></label>
          <label htmlFor="history-research-hidden" className={h.toggle}><input id="history-research-hidden" type="checkbox" checked={includeHidden} onChange={event => { setIncludeHidden(event.target.checked); setPage(0); }} />Include Ranker&rsquo;s crowd-ranked list and fictional characters ({hiddenCount.toLocaleString("en-US")} entries)</label>
        </div>
        <div className={h.resultHeading}><output className={h.status} aria-live="polite">{records.length.toLocaleString("en-US")} matching entries{records.length > 0 ? ` · showing ${first + 1}–${Math.min(first + HISTORY_RESEARCH_PAGE_SIZE, records.length)} · page ${current + 1} of ${pages}` : ""}</output>{filtered && <button type="button" onClick={clear}>Clear filters</button>}</div>
        {!records.length && <p className={s.empty}>No entries match these filters. Try another term or choose all sources and kinds. Blocked sources remain listed below even when no records were acquired.</p>}
        {records.length > 0 && <><nav className={h.pagination} aria-label="Research entry pages"><button type="button" disabled={current === 0} onClick={() => setPage(value => Math.max(0, value - 1))}>Previous entries</button><span>Page {current + 1} of {pages}</span><button type="button" disabled={current + 1 >= pages} onClick={() => setPage(value => Math.min(pages - 1, value + 1))}>Next entries</button></nav>
          <ul className={h.records} aria-label="Source research entries">{records.slice(first, first + HISTORY_RESEARCH_PAGE_SIZE).map(record => {
            const source = sources.get(record.sourceId)!;
            const perspective = historyPerspective(record);
            return <li key={record.id}><article className={h.record}>
              <p className={s.eyebrow}>{kindLabels[record.kind]} · {record.category}</p><h3>{record.title}</h3>
              <p className={h.attribution}>{HISTORY_SOURCE_TIER_LABELS[historySourceTier(source.id)]} · Source: <a href={`#research-source-${source.id}`}>{source.title}</a> · {source.publisher}</p>
              <p>{record.relation}</p>
              <dl className={h.context}><div><dt>Date stated by source</dt><dd>{record.date ?? "Not specified in this entry"}</dd></div><div><dt>Place context stated by source</dt><dd>{record.place ?? "Not specified in this entry"}</dd></div></dl>
              <p className={h.review}>{record.reviewNote}</p>
              {perspective && <p className={h.perspective} data-perspective={perspective}><strong>{HISTORY_PERSPECTIVES[perspective].label}.</strong> {HISTORY_PERSPECTIVES[perspective].note}</p>}
              {record.themes.length > 0 && <p className={h.themes}>Topics: {record.themes.join(" · ")}</p>}
              <div className={h.actions}><button type="button" onClick={() => setReport({ records: [record], scope: `Single source entry: ${record.title}. Source: ${source.title}.` })}>Build entry report</button><a href={record.sourceUrl} target="_blank" rel="noopener noreferrer">Source page ↗</a>{record.targetUrl !== record.sourceUrl && <a href={record.targetUrl} target="_blank" rel="noopener noreferrer">Linked source entry ↗</a>}<a href={historyResearchKnowledgeLink(record.title)}>Search KFM datasets →</a></div>
            </article></li>;
          })}</ul>
        </>}
        <p className={s.muted}>Entries from archives and oral history come first, then published history and journalism, then popular lists. Popular lists are labelled; check them against an archive before relying on them.</p>
        <p className={s.muted}>“Search KFM datasets” searches the datasets approved for this site by the entry title. There may be no match; the search does not establish identity or a geographic link.</p>
        <div className={h.reportActions}><button type="button" disabled={!records.length} onClick={() => setReport({ records: records.slice(first, first + HISTORY_RESEARCH_PAGE_SIZE), scope: reportScope })}>Build report for this page</button><p>Includes the {Math.min(HISTORY_RESEARCH_PAGE_SIZE, Math.max(0, records.length - first))} entries currently shown. Filter by a person, event, source or topic to choose the report scope.</p></div>
      </section>}
    </>}</div></LabPart>
    <LabPart title="What the years can’t tell you"><div className={explore.article}>
      <p>The years come from the entries, and the entries come from other websites. This is what those sources wrote about, not how many people lived or how much happened.</p>
      <p>Each entry stands once, in the first whole year its own date gives. For a person that is usually the birth, so the events of their life came later. {number(counted.entries - counted.dated)} entries give no year and are left out of the picture, not guessed. They are in the list: choose &ldquo;No year given&rdquo;.</p>
      <p>{group || years === "none" ? <button type="button" className={styles.plain} onClick={() => chooseYears("all")}>Show all years again</button> : <button type="button" className={styles.plain} onClick={() => { chooseYears("none"); showEntries(); }}>See the entries with no year</button>}</p>
      <table className={styles.table}><caption>Entries by the years they begin in</caption><thead><tr><th scope="col">Years</th><th scope="col">People</th><th scope="col">Events</th><th scope="col">Other topics</th></tr></thead>
        <tbody>{GROUPS.map(item => <tr key={item.id}><th scope="row">{historyYearsLabel(item.id)}</th><td>{item.people}</td><td>{item.events}</td><td>{item.topics}</td></tr>)}</tbody></table>
    </div></LabPart>
    <LabPart title="About these entries, and downloads"><div id="about-entries">
      {catalog ? <>
    <p className={s.alert}>These entries come from other websites and have not been checked by us. A place named here may not be a birthplace. The same person can appear more than once.</p>
      <div className={h.summary}><p><strong>{catalog.records.length.toLocaleString("en-US")}</strong> source entries</p><p><strong>{catalog.sources.length}</strong> supplied sources</p><p><strong>{catalog.sources.filter(source => source.access === "blocked").length}</strong> blocked sources</p></div>
      <p className={s.muted}>{catalog.scope}</p><p className={s.snapshot}>Catalogue checked {catalog.checkedAt} · entry counts are not counts of unique people or verified facts.</p>
    <div className={h.downloads}><a href="/history/people-events.json" download>Download the entries (JSON)</a><a href="/history/people-events.csv" download>Download entries CSV</a></div>
      </> : <p className={h.status}>Loading…</p>}
    </div></LabPart>
    <LabPart title="Source catalogue" hint={`All ${counted.sources} sources`}>{catalog && <section id="research-sources" className={h.sourceSection} aria-label="Source catalogue"><p className={s.muted}>All supplied sources remain visible here. Access and completeness describe this curation check, not the entire publisher’s holdings.</p>
        <ul className={h.sources} aria-label="Supplied research sources">{orderedSources.map(source => <li key={source.id} id={`research-source-${source.id}`}><article>
          <p className={s.eyebrow}>{HISTORY_SOURCE_TIER_LABELS[historySourceTier(source.id)]} · {source.publisher}</p><h3><a href={source.url} target="_blank" rel="noopener noreferrer">{source.title} ↗</a></h3>
          <p className={h.access} data-access={source.access}>{accessLabels[source.access]} · {source.recordCount.toLocaleString("en-US")} curated entries</p>
          <p>{source.accessNote}</p><p><strong>Completeness:</strong> {source.completeness}</p><p><strong>Coverage:</strong> {source.coverage}</p>
          <details><summary>Rights &amp; check date</summary><p>{source.rights}</p><p>Checked {source.checkedAt}</p></details>
        </article></li>)}</ul>
        <p className={h.attribution}>{catalog.attribution}</p>
      </section>}</LabPart>
    <LabEnd><a href="#research-sources">Source catalogue</a><Link href="/?topic=history" prefetch={false}>History sources and tools</Link></LabEnd>
  </div><SiteFooter /></main>;
}
