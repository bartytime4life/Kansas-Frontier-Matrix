"use client";

import { useState } from "react";
import explore from "../explore/explore.module.css";
import { useFeed } from "../today/use-feed";
import { byTopic, isLatestList, isLatestTable, LATEST_API, pastValues, showDate, showTime, showValue, type ProductSummary } from "./latest-model";
import styles from "./latest.module.css";

const REFRESH = 15 * 60_000;

function Table({ product }: { product: ProductSummary }) {
  const feed = useFeed(`${LATEST_API}?product=${product.id}`, isLatestTable, REFRESH);
  if (feed.data === null) return feed.failed
    ? <p>The table did not load. <button type="button" onClick={feed.retry}>Try again</button></p>
    : <p role="status">Loading…</p>;
  const { rows, total, product: { columns }, history } = feed.data, past = pastValues(history);
  return <>
    <div className={styles.scroll} role="region" aria-label={`${product.title}, table`} tabIndex={0}>
      <table>
        <thead><tr>{columns.map(column => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>{columns.map(column => <td key={column.key} data-number={typeof row[column.key] === "number" || undefined}>{showValue(row[column.key] ?? null)}</td>)}</tr>)}</tbody>
      </table>
    </div>
    {total > rows.length && <p>First {rows.length} of {total.toLocaleString("en-US")} rows.</p>}
    {past && <>
      <h4>Earlier numbers</h4>
      <div className={styles.scroll} role="region" aria-label={`${product.title}, earlier numbers`} tabIndex={0}>
        <table>
          <thead><tr><th scope="col">Date</th>{past.labels.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{past.rows.map(row => <tr key={row.period}><th scope="row">{showDate(row.period)}</th>{row.values.map((value, index) => <td key={index} data-number>{showValue(value)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </>}
  </>;
}

function Card({ product }: { product: ProductSummary }) {
  const [open, setOpen] = useState(false);
  return <article className={styles.card} id={product.id}>
    <h3>{product.title}</h3>
    <p className={styles.period}>{showDate(product.period)}</p>
    {product.stale && <p className={styles.stale}>The last update failed. These are the numbers from the update before it.</p>}
    <dl>{product.findings.map(finding => <div key={finding.label}>
      <dt>{showDate(finding.label)}</dt>
      <dd><strong>{showValue(finding.value)}</strong>{finding.unit && ` ${finding.unit}`}{finding.note && <span>{showDate(finding.note)}</span>}</dd>
    </div>)}</dl>
    <p className={styles.note}>{product.note}</p>
    <p className={styles.note}>Source: {product.url ? <a href={product.url}>{product.provider}</a> : product.provider}. Checked {product.cadence}.</p>
    {product.rowCount > 0 && <details onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>See the table</summary>
      {/* A new edition reloads the open table, so it never sits under newer totals. */}
      {open && <Table key={`${product.period} ${product.retrievedAt}`} product={product} />}
    </details>}
  </article>;
}

export function LatestBoard() {
  const feed = useFeed(LATEST_API, isLatestList, REFRESH);
  if (feed.data === null) return <section className={explore.article} aria-live="polite" aria-busy={!feed.failed}>
    {feed.failed
      ? <><p>The numbers could not be loaded. The feed may be restarting, so try again in a few minutes.</p><p><button type="button" className={styles.button} onClick={feed.retry}>Try again</button></p></>
      : <p role="status">Loading the latest numbers…</p>}
  </section>;
  const { rows, builtAt, cache } = feed.data, groups = byTopic(rows);
  return <>
    <div className={explore.article}>
      <p>Last worked out {showTime(builtAt)}.{(feed.failed || cache?.state === "stale") && " The computer that updates them is not answering now, so these may be out of date."}</p>
      <nav className={styles.jump} aria-label="Topics">{groups.map(([topic]) => <a key={topic} href={`#${topic.toLowerCase().replaceAll(" ", "-")}`}>{topic}</a>)}</nav>
    </div>
    {groups.map(([topic, products]) => <section key={topic} id={topic.toLowerCase().replaceAll(" ", "-")} className={styles.section}>
      <h2>{topic}</h2>
      <div className={styles.grid}>{products.map(product => <Card key={product.id} product={product} />)}</div>
    </section>)}
  </>;
}
