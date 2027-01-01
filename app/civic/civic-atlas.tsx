"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { RAMP } from "../chart-colors.mjs";
import { anyText, keepInAddress, oneOf, useKept } from "../kept-in-address";
import { CIVIC_SOURCES, type CivicCategory } from "../civic-sources";
import { CIVIC_CATEGORIES, CIVIC_REFLECTION_LENSES, civicMapHref, civicQuestion, civicSourcePage, civicSourceUrl, filterCivicSources, type CivicCounty, type CivicSourceWindow } from "../civic-model";
import { CountyMap, MapKey, type MapCounty } from "../labs/county-map";
import { LabControls, LabEnd, LabOpening, LabPart, LabPicture, LabSay } from "../labs/lab-frame.jsx";
import styles from "./civic.module.css";

const sourceStatus = { "page-verified": "Source page checked", "link-verified": "Official link found", "needs-verification": "Needs verification" };

/** What to ask about, who answers it, and the entry of the source desk that leads there. */
const DOORS = [["Voting", "Election office", "ks-county-election-offices"], ["Budgets", "Adopted budgets", "ks-municipal-budgets"], ["Laws", "State statutes", "ks-laws"]] as const;
const whole = new Intl.NumberFormat("en-US"), LEVELS = [5000, 10000, 25000, 50000, 100000];
const shade = (people: number) => RAMP.people[LEVELS.filter(level => people >= level).length];

export default function CivicAtlas({ counties, shapes, width, height, year, start }: { counties: readonly CivicCounty[]; shapes: MapCounty[]; width: number; height: number; /** The year the people were counted for. */ year: number; /** The county in the address. */ start: string | null }) {
  const [category, setCategory] = useKept<CivicCategory | "all">("topic", "all", oneOf(CIVIC_CATEGORIES.map(item => item.id))), [query, setQuery] = useKept("find", "", anyText(120));
  const [slug, setSlug] = useState(start);
  const [copyState, setCopyState] = useState<{ question: string; message: string } | null>(null);
  const [sourceWindow, setSourceWindow] = useState<CivicSourceWindow | null>(null);
  const [lenses, setLenses] = useState<string[]>([]), [reflection, setReflection] = useState("");
  const questionField = useRef<HTMLTextAreaElement>(null);
  const sourceHeading = useRef<HTMLHeadingElement>(null);
  const county = counties.find(item => item.slug === slug) ?? null, people = new Map(counties.map(item => [item.fips, item.people]));
  const order = useMemo(() => [...counties].sort((a, b) => b.people - a.people).map(item => item.fips), [counties]);
  const sources = useMemo(() => filterCivicSources(CIVIC_SOURCES, category, query), [category, query]);
  const filterKey = JSON.stringify([category, query]);
  const sourcePage = civicSourcePage(sources, filterKey, sourceWindow);
  const question = civicQuestion(category, county);

  function chooseCategory(value: CivicCategory | "all") { setCategory(value); setSourceWindow(null); }
  function searchSources(value: string) { setQuery(value); setSourceWindow(null); }

  function showFewerSources() {
    setSourceWindow({ filterKey, limit: 12 });
    // The heading survives collapsed cards and controls, preserving a useful keyboard position.
    sourceHeading.current?.focus({ preventScroll: true });
    sourceHeading.current?.scrollIntoView({ block: "start" });
  }

  function chooseCounty(next: string | null) { setSlug(next); keepInAddress("county", next); }

  async function copyQuestion() {
    try { await navigator.clipboard.writeText(question); setCopyState({ question, message: "Question copied. Paste it into Ask KFM and review before sending." }); }
    catch { questionField.current?.focus(); questionField.current?.select(); setCopyState({ question, message: "Copy is unavailable in this browser. The question is selected for you to copy." }); }
  }

  return <main className={`kfm-look ${styles.page}`}>
    <div className={styles.shell}>
      <LabOpening question={county ? `Who do I ask in ${county.title}?` : "Who do I ask in my county?"}>
        <LabPicture kansas note={<MapKey title={`People, ${year}: `} items={RAMP.people.map((color, i): [string, string] => [color, i ? `${LEVELS[i - 1] / 1000},000` : "under 5,000"])} />}>
          <CountyMap counties={shapes} width={width} height={height} order={order} picked={county?.fips ?? null} label="Kansas counties, from the most people to the fewest" named={Boolean(county)}
            color={fips => shade(people.get(fips)!)} tell={fips => `${counties.find(item => item.fips === fips)!.title}: ${whole.format(people.get(fips)!)} people`} onPick={fips => chooseCounty(counties.find(item => item.fips === fips)!.slug)} />
        </LabPicture>
        <LabSay>{county ? <>{county.title} has <strong>{whole.format(county.people)} people</strong>. Start here for its voting, budgets and laws.</> : <>Touch your county, then start here for its <strong>voting, budgets and laws</strong>.</>}</LabSay>
        <LabControls><label>County<select id="civic-county" value={slug ?? ""} onChange={event => chooseCounty(event.target.value || null)}><option value="">All of Kansas</option>{[...counties].sort((a, b) => a.title.localeCompare(b.title)).map(item => <option key={item.fips} value={item.slug}>{item.title}</option>)}</select></label>
        <nav className={styles.doors} aria-label="Who to ask">{DOORS.map(([about, who, id]) => { const source = CIVIC_SOURCES.find(item => item.id === id); return source && <a key={id} href={civicSourceUrl(source.url)!} target="_blank" rel="noopener noreferrer"><b>{about}</b><span>{who}</span><span className={styles.away}> (opens in a new tab)</span></a>; })}</nav></LabControls>
      </LabOpening>

      <LabPart title="Find an official record" hint={`${CIVIC_SOURCES.length} places to look`} asked={/[?&](topic|find)=/}>
      <div className={styles.scopeNote}><p><strong>A guide to the sources.</strong> These links help you find public records. They do not establish that records are loaded into KFM, released as evidence, or complete for your community. The county you choose does not filter them, and it does not determine your ballot.</p></div>
      <section id="sources" className={styles.section} aria-labelledby="source-heading">
        <div className={styles.sectionHeading}><div><h3 ref={sourceHeading} tabIndex={-1} id="source-heading">Your civic source desk</h3></div><label className={styles.search}><span>Search sources</span><input type="search" placeholder="Try budget, county, jobs…" value={query} onChange={event => searchSources(event.target.value)} maxLength={160} /></label></div>
        <div className={styles.categories} aria-label="Filter sources by subject"><button type="button" aria-pressed={category === "all"} onClick={() => chooseCategory("all")}>All sources</button>{CIVIC_CATEGORIES.map(item => <button type="button" key={item.id} aria-pressed={category === item.id} onClick={() => chooseCategory(item.id)}>{item.title}</button>)}</div>
        <p className={styles.resultCount} aria-live="polite">Showing {sourcePage.shown} of {sourcePage.total} matching source{sourcePage.total === 1 ? "" : "s"}{category !== "all" ? ` · ${CIVIC_CATEGORIES.find(item => item.id === category)?.title}` : ""}. Checks describe discovery on the date shown, not present availability.</p>
        {sources.length ? <div id="civic-source-list" className={styles.sourceGrid}>{sourcePage.items.map(source => <article key={source.id} className={styles.sourceCard}>
          <div className={styles.sourceMeta}><span>{CIVIC_CATEGORIES.find(item => item.id === source.category)?.title}</span><span className={styles.status}>{sourceStatus[source.status]}</span></div>
          <h4><a href={civicSourceUrl(source.url)!} target="_blank" rel="noopener noreferrer">{source.title}<span aria-label="opens in a new tab"> ↗</span></a></h4>
          <p>{source.description}</p><p className={styles.organization}>{source.organization} · {source.geography}</p>
          <details><summary>Source check & limitations</summary><p>Checked <time dateTime={source.checkedAt}>{source.checkedAt}</time></p><p>{source.limitation}</p></details>
        </article>)}</div> : <div className={styles.empty}><h4>No source matches those filters</h4><p>Try a broader word or reset the filters. An empty search does not mean the public record does not exist.</p><button type="button" onClick={() => { chooseCategory("all"); searchSources(""); }}>Reset filters</button></div>}
        {sourcePage.total > 12 && <div className={styles.pagination}>
          <button type="button" aria-controls="civic-source-list" onClick={sourcePage.hasMore ? () => setSourceWindow({ filterKey, limit: sourcePage.nextLimit }) : showFewerSources}>{sourcePage.hasMore ? `Show ${Math.min(12, sourcePage.total - sourcePage.shown)} more sources` : "Show fewer sources"}</button>
          {sourcePage.hasMore && sourcePage.shown > 12 && <button type="button" className={styles.textButton} aria-controls="civic-source-list" onClick={showFewerSources}>Show fewer sources</button>}
          <span>{sourcePage.shown} of {sourcePage.total} shown</span>
        </div>}
      </section>

      <section className={styles.questionCard} aria-labelledby="question-heading"><div><h3 id="question-heading">A starting point for Ask KFM</h3><p>This question follows your selected subject{county ? ` and ${county.title}` : ""}. Copy it, then open chat and review it before sending. Your private reflection below is excluded.</p><div className={styles.actions}><button type="button" onClick={copyQuestion}>Copy question</button><Link href="/?kfm-chat=1" prefetch={false}>Open Ask KFM ↗</Link></div><p className={styles.small} role="status">{copyState?.question === question ? copyState.message : "AI can help explain a method. Factual answers still need checked evidence."}</p></div><div><label htmlFor="civic-question">Question to review</label><textarea ref={questionField} id="civic-question" readOnly value={question} rows={7} /></div></section>
      </LabPart>

      <LabPart title="Compare candidates fairly" hint="The same questions for each">
        <div id="compare" className={styles.toolCard}><p>Start with the official ballot for the same office, district and election. Use the same fields for every candidate; missing evidence stays “not found.”</p>
          <dl className={styles.comparisonFields}><div><dt>Role & authority</dt><dd>What can this office actually decide?</dd></div><div><dt>Public positions</dt><dd>What did the candidate say, where, and when?</dd></div><div><dt>Recorded actions</dt><dd>Which vote, proposal or decision supports the claim?</dd></div><div><dt>Disclosed finances</dt><dd>Which filing, reporting period and amendment are you reading?</dd></div><div><dt>Unknowns & corrections</dt><dd>Which records are missing, disputed or superseded?</dd></div></dl>
          <p className={styles.small}>No candidate ranking or candidate records are loaded here. A donation does not by itself establish influence or wrongdoing.</p><a href="#sources" onClick={() => { chooseCategory("voting"); searchSources(""); }}>Find official election sources ↑</a>
        </div>
      </LabPart>
      <LabPart title="Your moral compass" hint="Private, no score">
        <div id="compass" className={styles.toolCard}><p>Choose the questions that matter to you. This is a way to examine tradeoffs, not a rating of a person’s morality or a voting recommendation.</p>
          <fieldset className={styles.lenses}><legend>Which perspectives would you like to consider?</legend>{CIVIC_REFLECTION_LENSES.map(lens => <label key={lens.id}><input type="checkbox" checked={lenses.includes(lens.id)} onChange={event => setLenses(current => event.target.checked ? [...current, lens.id] : current.filter(id => id !== lens.id))} /><span><strong>{lens.title}</strong><small>{lens.question}</small></span></label>)}</fieldset>
          <label htmlFor="civic-reflection">Your thoughts, questions or unresolved tradeoffs</label><textarea id="civic-reflection" rows={3} value={reflection} onChange={event => setReflection(event.target.value)} maxLength={2000} placeholder="What evidence would help you decide?" />
          <div className={styles.reflectionFooter}><p className={styles.small}>Kept only in this page’s memory. Not saved or included in the prepared AI question; cleared when this page reloads.</p><button type="button" onClick={() => { setLenses([]); setReflection(""); }} disabled={!lenses.length && !reflection}>Clear reflection</button></div>
        </div>
      </LabPart>

      <LabPart title="Sources and method"><section className={styles.method} aria-labelledby="method-heading"><h3 id="method-heading">Check a claim against its record</h3><ol><li><strong>Pin the claim.</strong><span>Keep the exact words, speaker, date and place.</span></li><li><strong>Find the underlying record.</strong><span>Check the bill version, vote, budget, filing or survey methods.</span></li><li><strong>Compare like with like.</strong><span>Use the same geography, time period and units; distinguish proposals from actual spending.</span></li><li><strong>Keep the limits visible.</strong><span>A trend is not proof of cause. Missing coverage is not zero, and an opt-in poll cannot represent all residents.</span></li></ol>
        <p className={styles.small}>People: U.S. Census Bureau estimates for {year}. The map colors show only how many people live in each county.</p></section></LabPart>
      <LabEnd><Link href={civicMapHref(county)} prefetch={false}>{county ? `${county.title} on the map` : "Kansas county map"}</Link>{county && <Link href={`/counties/${county.slug}`} prefetch={false}>{county.title}’s page</Link>}<Link href="/about" prefetch={false}>How KFM handles evidence</Link></LabEnd>
    </div>
  </main>;
}
