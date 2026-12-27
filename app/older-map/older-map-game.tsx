"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { nextPair, olderSide, parseLog, picture, scanHref, score, sides, STORAGE_KEY, type MapPair, type Side } from "../older-map";
import { olderMapScoreCard, shareSvg } from "../county-poster";
import { SharePicture } from "../share-picture/share-picture";
import styles from "./older-map.module.css";

// The log lives in localStorage. Where the browser blocks storage or it is full, it lasts until the page is closed.
let blocked: string | null = null;
const listeners = new Set<() => void>();
const readLog = () => { if (blocked !== null) return blocked; try { return window.localStorage.getItem(STORAGE_KEY); } catch { return null; } };
const noLog = () => null;
function writeLog(raw: string) {
  try { window.localStorage.setItem(STORAGE_KEY, raw); blocked = null; } catch { blocked = raw; }
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener); window.addEventListener("storage", listener);
  return () => { listeners.delete(listener); window.removeEventListener("storage", listener); };
}

const SIDES = ["A", "B"] as const;

/** Both maps in one frame. They show the same ground, so the edge between them can be dragged across. */
function Compare({ pair }: { pair: MapPair }) {
  const [share, setShare] = useState(50);
  return <figure className={styles.compare}>
    <div className={styles.frame}>
      {/* eslint-disable @next/next/no-img-element */}
      <img src={picture(pair, pair.newer)} alt="" width={800} height={800} />
      <img src={picture(pair, pair.older)} alt="" width={800} height={800} style={{ clipPath: `inset(0 ${100 - share}% 0 0)` }} />
      {/* eslint-enable @next/next/no-img-element */}
      <i aria-hidden="true" style={{ left: `${share}%` }} />
    </div>
    <label><span>{pair.older.year}</span><input type="range" min="0" max="100" value={share} aria-label={`How much of the ${pair.older.year} map to show over the ${pair.newer.year} map`} aria-valuetext={`${share}% of the ${pair.older.year} map`} onChange={event => setShare(Number(event.target.value))} /><span>{pair.newer.year}</span></label>
    <figcaption>Slide to compare the same ground on both maps.</figcaption>
  </figure>;
}

export function OlderMapGame({ pairs, countyNames, url }: { pairs: readonly MapPair[]; countyNames: Readonly<Record<string, string>>; url: string }) {
  const raw = useSyncExternalStore(subscribe, readLog, noLog);
  const log = useMemo(() => parseLog(raw, pairs), [raw, pairs]);
  // The pair just answered stays up until the visitor asks for the next one.
  const [answered, setAnswered] = useState<{ pair: MapPair; pick: Side } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null), result = useRef<HTMLHeadingElement>(null), moved = useRef(false);
  const pair = answered?.pair ?? nextPair(log, pairs), { seen, right } = score(log);
  const shown = pair?.id ?? null, isAnswered = answered !== null;

  // After a press, focus follows to the result, and then to the next pair.
  useEffect(() => { if (moved.current) { moved.current = false; (isAnswered ? result : heading).current?.focus(); } }, [shown, isAnswered]);

  const choose = (pick: Side) => {
    if (!pair || answered) return;
    moved.current = true;
    setAnswered({ pair, pick });
    writeLog(JSON.stringify({ ...log, [pair.id]: pick === olderSide(pair) }));
  };
  const next = () => { moved.current = true; setAnswered(null); };
  const restart = () => { moved.current = true; setAnswered(null); writeLog("{}"); };

  // Squares follow the order of the pairs, and say only whether each was right.
  const card = olderMapScoreCard(pairs.filter(item => item.id in log).map(item => log[item.id]), pairs.length);
  const send = <SharePicture className={styles.share} label="Share my score" title="My score" alt={`${card.title} ${card.sentence}`} file="which-map-is-older" words={`Which map is older? ${card.sentence} Can you beat that?`} url={url} pictures={{ tall: { svg: shareSvg(card, "tall") }, wide: { svg: shareSvg(card, "wide") } }} />;
  if (!pair) return <section className={styles.game}>
    <h2 ref={heading} tabIndex={-1}>You got {right} of {pairs.length}</h2>
    <p>That was every pair.</p>
    <p><button type="button" className={styles.choose} onClick={restart}>Play again</button> {send}</p>
  </section>;

  const maps = sides(pair), won = answered?.pick === olderSide(pair), last = !nextPair(log, pairs);
  return <section className={styles.game}>
    <h2 ref={heading} tabIndex={-1}>{pair.place}</h2>
    <p className={styles.score}>Pair {answered ? seen : seen + 1} of {pairs.length}{seen > 0 && `. ${right} right so far`}.</p>
    <div className={styles.maps}>{SIDES.map(side => {
      const sheet = maps[side], older = side === olderSide(pair);
      return <figure key={`${pair.id}-${side}`} className={answered && older ? styles.older : undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={picture(pair, sheet)} width={800} height={800} alt={answered ? `${pair.place} on the ${sheet.year} map` : `Map ${side} of ${pair.place}`} />
        {answered
          ? <figcaption><strong>{sheet.year}</strong> Map {side}, the {older ? "older" : "newer"} one{answered.pick === side && ", your pick"}. <a href={scanHref(sheet)}>Open the full map (PDF)</a></figcaption>
          : <button type="button" className={styles.choose} onClick={() => choose(side)}>Map {side} is older</button>}
      </figure>;
    })}</div>
    {answered && <div className={styles.result}>
      <h3 ref={result} tabIndex={-1}>{won ? "Yes" : "No"}, map {olderSide(pair)} is older by {pair.newer.year - pair.older.year} years</h3>
      <p>{pair.note}</p>
      <p className={styles.actions}><button type="button" className={styles.choose} onClick={next}>{last ? "See my score" : "Next pair"}</button> <Link href={`/counties/${pair.county}`}>See {countyNames[pair.county]}</Link> {send}</p>
      <Compare key={pair.id} pair={pair} />
    </div>}
  </section>;
}
