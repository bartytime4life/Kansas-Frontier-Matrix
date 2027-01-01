"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { THING } from "../chart-colors.mjs";
import { LabControls, LabOpening, LabPart, LabPicture, LabSay } from "../labs/lab-frame.jsx";
import RowsOverTime from "../labs/rows-over-time.jsx";
import { useFeed } from "../today/use-feed";
import { byTopic, isLatestList, isLatestTable, LATEST_API, pastValues, showDate, showTime, showValue, trends, type LatestList, type LatestTable, type ProductSummary, type Trend } from "./latest-model";
import saved from "./saved.generated.json";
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

function Details({ product }: { product: ProductSummary }) {
  const [open, setOpen] = useState(false);
  return <div className={styles.card} id={product.id}>
    <p className={styles.period}>{showDate(product.period)}</p>
    {product.stale && <p className={styles.stale}>The last update failed. These are the numbers from the update before it.</p>}
    <dl>{product.findings.map(finding => <div key={finding.label}>
      <dt>{showDate(finding.label)}</dt>
      <dd><strong>{showValue(finding.value)}</strong>{finding.unit && ` ${finding.unit}`}{finding.note && <span>{showDate(finding.note)}</span>}</dd>
    </div>)}</dl>
    <p className={styles.note}>{product.note}</p>
    <p className={styles.note}>Source: {product.url ? <a href={product.url}>{product.provider}</a> : product.provider}. Checked {product.cadence}.</p>
    {product.rowCount > 0 && <details onToggle={event => { event.stopPropagation(); setOpen(event.currentTarget.open); }}>
      <summary>See the table</summary>
      {/* A new edition reloads the open table, so it never sits under newer totals. */}
      {open && <Table key={`${product.period} ${product.retrievedAt}`} product={product} />}
    </details>}
  </div>;
}

/** The days behind each figure that is checked every hour. Null while they load. */
function useHistory(products: readonly ProductSummary[] | null, builtAt: string) {
  const [held, setHeld] = useState<{ builtAt: string; history: Record<string, LatestTable["history"]> } | null>(null);
  useEffect(() => {
    if (!products) return;
    const stop = new AbortController();
    void Promise.all(products.filter(product => product.cadence === "hourly").map(async ({ id }) => {
      try { const reply = await fetch(`${LATEST_API}?product=${id}&limit=1`, { signal: stop.signal }), table: unknown = reply.ok ? await reply.json() : null; return isLatestTable(table) ? [[id, table.history] as const] : []; } catch { return []; }
    })).then(found => { if (!stop.signal.aborted) setHeld({ builtAt, history: Object.fromEntries(found.flat()) }); });
    return () => stop.abort();
  }, [products, builtAt]);
  return held?.history ?? null;
}

const SAVED = saved as unknown as LatestList & { history: Record<string, LatestTable["history"]> };
/** The picture says the year; the sentence below it does not need to. */
const short = (day: string) => showDate(day).replace(/, \d{4}$/, "");
const step = (top: number) => [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find(size => top / size <= 4) ?? top;

function Opening({ figures, busy }: { figures: readonly Trend[]; busy: boolean }) {
  const [chosen, setChosen] = useState(""), figure = figures.find(item => item.id === chosen) ?? figures[0];
  const top = figure ? Math.max(4, ...figure.values.map(value => value ?? 0)) : 0, size = step(top), change = figure ? figure.last - figure.first : 0;
  return <LabOpening question="What changed most in Kansas this week?" busy={busy}>
    <LabPicture note={figure && <>One bar is one day.{figure.note && ` ${showDate(figure.note)}`}</>}>
      {figure && <RowsOverTime key={figure.id} dates={figure.days as string[]} rows={[{ name: "", items: figure.values.map(value => value === null ? null : [[0, value, THING.plain]]) }]} max={top * 1.08}
        lines={Array.from({ length: Math.floor(top / size) }, (_, i) => ({ at: (i + 1) * size, label: showValue((i + 1) * size) }))} marks={figure.days.map((day, i) => ({ i, text: short(day) }))} chosen={figure.days.length - 1}
        name={`${figure.label}, day by day`} tell={(at: number) => `${showDate(figure.days[at])}: ${figure.values[at] === null ? "no figure" : showValue(figure.values[at])}`} />}
    </LabPicture>
    <LabSay>{!figure ? busy ? "Loading the latest numbers…" : "The daily numbers are not here now. Every subject is below." : <>The number of {figure.noun} {change === 0 ? <>was <strong>{showValue(figure.last)}</strong> on {short(figure.days[0])} and on {short(figure.days.at(-1)!)}.</>
      : <>{change > 0 ? "rose" : "fell"} from <strong>{showValue(figure.first)} on {short(figure.days[0])}</strong> to <strong>{showValue(figure.last)} on {short(figure.days.at(-1)!)}</strong>.</>}{figure === figures[0] && (change === 0 ? " No hourly figure moved." : " No other hourly figure moved as much.")}</>}</LabSay>
    {figures.length > 1 && <LabControls><label>Figure<select value={figure.id} onChange={event => setChosen(event.target.value)}>{figures.map(item => <option key={item.id} value={item.id}>{item.noun[0].toUpperCase() + item.noun.slice(1)}</option>)}</select></label></LabControls>}
  </LabOpening>;
}

export function LatestBoard({ children }: { children?: ReactNode }) {
  const feed = useFeed(LATEST_API, isLatestList, REFRESH), old = feed.data === null && feed.failed, list = feed.data ?? (old ? SAVED : null);
  const live = useHistory(feed.data?.rows ?? null, feed.data?.builtAt ?? ""), history = old ? SAVED.history : live;
  const figures = useMemo(() => list && history ? trends(list.rows, history) : [], [list, history]);
  return <>
    <Opening figures={figures} busy={!list || !history} />
    {list && <>
      <div className={styles.when} role={old ? "alert" : undefined}>{old
        ? <p>The newest numbers could not be loaded. These were saved {showTime(SAVED.builtAt)}. <button type="button" className={styles.button} onClick={feed.retry}>Try again</button></p>
        : <p>Last worked out {showTime(list.builtAt)}.{(feed.failed || list.cache?.state === "stale") && " The computer that updates them is not answering now, so these may be out of date."}</p>}</div>
      {byTopic(list.rows).map(([topic, products]) => { const id = topic.toLowerCase().replaceAll(" ", "-"); return <section key={topic} id={id} className={styles.section} aria-label={topic}>
        <p className={styles.topic}>{topic}</p>
        {products.map(product => { const first = product.findings[0]; return <LabPart key={product.id} title={product.title} hint={first && `${showDate(first.label)}: ${showValue(first.value)} ${first.unit}`.trim()}><Details product={product} /></LabPart>; })}
      </section>; })}
    </>}
    {children}
  </>;
}
