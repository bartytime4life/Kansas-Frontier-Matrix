import { generalPreview } from "../share-pictures";
import type { Metadata } from "next";
import Link from "next/link";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import { tableAnswer } from "../site-reply";
import { MOST_TYPED, RECORDS_PAGE, siteSearch, type SearchAnswer } from "../site-search";
import { SearchField } from "./search-field";
import styles from "./search.module.css";

type Query = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const title = "Search · Kansas Frontier Matrix", url = `${PUBLIC_SITE_ORIGIN}/knowledge`;
const description = "Find a Kansas county, town, river, storm, topic, page or dataset. The answer or the page comes first.";
export const metadata: Metadata = { title, description, alternates: { canonical: url }, ...generalPreview({ title, description, url }) };

const EXAMPLES = ["Sedgwick", "wheat Sumner", "tornado 1991", "Arkansas River", "ghost towns"];
const TOPICS = ["weather", "water", "farms", "people", "ground", "history"];
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const at = (term: string, page?: number) => `/knowledge?${new URLSearchParams({ term, ...(page ? { records: String(page) } : {}) })}`;

function Answer({ answer }: { answer: SearchAnswer }) {
  return <section className={styles.answer} aria-label="Best match">
    <h2>{answer.title}</h2>
    {answer.lead && <p className={styles.lead}>{answer.lead}</p>}
    {answer.unit && <p className={styles.unit}>{answer.unit}</p>}
    {answer.text.split("\n").map((line, at) => <p key={at}>{line}</p>)}
    <div className={styles.links}>{answer.links.map((link, i) => link.href.startsWith("https://") ? <a key={link.href} href={link.href} className={i ? styles.second : styles.first}>{link.label}</a> : <Link key={link.href} href={link.href} prefetch={false} className={i ? styles.second : styles.first}>{link.label}</Link>)}</div>
    {answer.county && <nav className={styles.topics} aria-label={`Topics in ${answer.title}`}>{TOPICS.map(topic => <Link key={topic} href={`/counties/${answer.county}#county-topic-${topic}`} prefetch={false}>{topic[0].toUpperCase() + topic.slice(1)}</Link>)}</nav>}
    {answer.source && <p className={styles.source}>Source: {answer.source}</p>}
  </section>;
}

export default async function SearchPage({ searchParams }: Query) {
  const query = await searchParams, typed = one(query.term), asked = /^[1-9]\d{0,2}$/.test(one(query.records)) ? Number(one(query.records)) : 0;
  let result = siteSearch(typed, asked ? asked - 1 : null);
  // A place is put in for the words typed only when they found nothing. Otherwise it is a question under the results they did find.
  const meant = result.nothing ? result.meant : null, maybe = result.nothing ? null : result.meant, said = result.said, fixed = result.term !== said && !result.nothing ? result.term : null;
  if (meant) result = siteSearch(meant);
  const { term, places, pages, records, recordCount, data } = result, list = asked > 0 && !meant, last = Math.ceil(recordCount / RECORDS_PAGE);
  // The chat and this page say the same: a question that the county tables settle is answered from them in both.
  const answer = tableAnswer(term, result) ?? result.answer;
  const nothing = Boolean(said) && !answer && !places.length && !pages.length && !recordCount && !data.length;
  return <main className={`kfm-look kfm-paper ${styles.page}`}>
    <h1>Search</h1>
    <form className={styles.search} role="search" action="/knowledge">
      <label htmlFor="knowledge-term">Search Kansas</label>
      <div><SearchField term={said} most={MOST_TYPED} /><button type="submit">Search</button></div>
    </form>
    {!said && <><p className={styles.examples}>Try {EXAMPLES.map(example => <Link key={example} href={at(example)} prefetch={false}>{example}</Link>)}</p>
      <p>Or look through <Link href="/all-pages">all the pages</Link> or <Link href="/datasets">all the data</Link>.</p></>}
    {meant && <p role="status" className={styles.note}>Nothing matches “{said}”. These are the results for <strong>{meant}</strong>.</p>}
    {fixed && <p role="status" className={styles.note}>These are the results for <strong>{fixed}</strong>.</p>}
    {maybe && !list && <p className={styles.note}>Did you mean <Link href={at(maybe)} prefetch={false}>{maybe}</Link>?</p>}
    {nothing && <div role="status" className={styles.note}><p>Nothing matches “{said}”.</p><p>Try fewer words, or a county, town, river, crop or year. You can also look through <Link href="/counties">the counties</Link> or <Link href="/all-pages">all the pages</Link>.</p></div>}
    {list ? recordCount > 0 && <section className={styles.group}>
      <h2>{recordCount.toLocaleString("en-US")} matching {recordCount === 1 ? "record" : "records"}</h2>
      <p><Link href={at(term)} prefetch={false}>Back to the best matches</Link></p>
      <ul>{records.map(row => <li key={row.id}><Link href={row.href} prefetch={false}>{row.title}</Link><p>{row.summary}</p><p className={styles.source}>{row.place}. Source: {row.sources.map(source => source.title).join("; ")}</p></li>)}</ul>
      {last > 1 && <nav className={styles.steps} aria-label="More records">{asked > 1 && <Link href={at(term, asked - 1)} prefetch={false}>Previous</Link>}<span>Page {Math.min(asked, last)} of {last}</span>{asked < last && <Link href={at(term, asked + 1)} prefetch={false}>Next</Link>}</nav>}
    </section> : <>
      {answer && <Answer answer={answer} />}
      {places.length > 0 && <section className={styles.group}><h2>Places</h2><ul>{places.map(place => <li key={`${place.title}${place.href}`}><Link href={place.href} prefetch={false}>{place.title}</Link><p>{place.about}</p></li>)}</ul></section>}
      {pages.length > 0 && <section className={styles.group}><h2>Pages</h2><ul>{pages.map(page => <li key={page.href}><Link href={page.href} prefetch={false}>{page.title}</Link><p>{page.about}</p></li>)}</ul></section>}
      {(records.length > 0 || recordCount > 0) && <section className={styles.group}><h2>Records</h2>
        {records.length > 0 && <ul>{records.map(row => <li key={row.id}><Link href={row.href} prefetch={false}>{row.title}</Link><p>{row.place}</p></li>)}</ul>}
        {recordCount > records.length && <p><Link href={at(term, 1)} prefetch={false}>See all {recordCount.toLocaleString("en-US")} matching records</Link></p>}</section>}
      {data.length > 0 && <section className={styles.group}><h2>Data to download</h2><div className={styles.links}>{data.map(set => <Link key={set.href} href={set.href} prefetch={false} className={styles.second}>{set.label}</Link>)}</div></section>}
    </>}
  </main>;
}
