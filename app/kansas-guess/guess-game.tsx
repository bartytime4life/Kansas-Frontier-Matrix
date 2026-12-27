"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import {
  bearing, dailyPuzzle, finished, guessStats, hint, kansasDay, LAST_CLUE_AFTER, MAX_GUESSES, parseLog, puzzleNumber, puzzleOrder, SECOND_CLUE_AFTER, shareText, solved, STORAGE_KEY,
  type ClueKind, type GuessCounty, type Puzzle,
} from "../kansas-guess";
import { guessResultCard, shareSvg } from "../county-poster";
import { SharePicture } from "../share-picture/share-picture";
import explore from "../explore/explore.module.css";
import styles from "./guess.module.css";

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

const WHOLE = new Intl.NumberFormat("en-US");
const CHART = { width: 420, height: 250, left: 14, right: 406, top: 34, bottom: 216 };

function PopulationLine({ people }: { people: GuessCounty["people"] }) {
  const [active, setActive] = useState<number | null>(null);
  const counted = people.filter((entry): entry is readonly [number, number] => entry[1] !== null);
  const first = people[0][0], last = people.at(-1)![0], peak = counted.reduce((most, entry) => entry[1] > most[1] ? entry : most), end = counted.at(-1)!;
  const x = (year: number) => CHART.left + (year - first) / (last - first) * (CHART.right - CHART.left);
  const y = (value: number) => CHART.bottom - value / peak[1] * (CHART.bottom - CHART.top);
  const step = (CHART.right - CHART.left) / (people.length - 1);
  // A label near either edge reads inward, so it is not cut off.
  const anchor = (year: number) => x(year) < 80 ? "start" as const : x(year) > CHART.right - 80 ? "end" as const : "middle" as const;
  const shown = active === null ? null : people[active];
  return <figure className={styles.clue}>
    <figcaption>People counted at each census</figcaption>
    <svg viewBox={`0 0 ${CHART.width} ${CHART.height}`} role="img" aria-label={`Line of census population from ${counted[0][0]} to ${end[0]}. Highest: ${WHOLE.format(peak[1])} in ${peak[0]}. Latest: ${WHOLE.format(end[1])} in ${end[0]}.`} onPointerLeave={() => setActive(null)}>
      <line x1={CHART.left} x2={CHART.right} y1={CHART.bottom} y2={CHART.bottom} className={styles.axis} />
      {[1860, 1900, 1940, 1980, 2020].map(year => <text key={year} x={x(year)} y={CHART.bottom + 22} textAnchor={anchor(year)}>{year}</text>)}
      <path d={counted.map(([year, value], i) => `${i ? "L" : "M"}${x(year).toFixed(1)} ${y(value).toFixed(1)}`).join("")} className={styles.line} />
      <circle cx={x(peak[0])} cy={y(peak[1])} r="4.5" className={styles.dot} />
      <text x={x(peak[0])} y={y(peak[1]) - 12} textAnchor={anchor(peak[0])}>{WHOLE.format(peak[1])} in {peak[0]}</text>
      {shown && shown[1] !== null && <circle cx={x(shown[0])} cy={y(shown[1])} r="5.5" className={styles.dot} />}
      {people.map(([year], i) => <rect key={year} x={x(year) - step / 2} y="0" width={step} height={CHART.height} fill="transparent" onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)} />)}
    </svg>
    <p className={styles.reading}>{shown ? `${shown[0]}: ${shown[1] === null ? "no count" : `${WHOLE.format(shown[1])} people`}` : `${end[0]}: ${WHOLE.format(end[1])} people`}</p>
    <details><summary>Every count</summary>
      <table><thead><tr><th scope="col">Census</th><th scope="col">People</th></tr></thead><tbody>{people.map(([year, value]) => <tr key={year}><td>{year}</td><td>{value === null ? "No count" : WHOLE.format(value)}</td></tr>)}</tbody></table>
    </details>
  </figure>;
}

function Shape({ path, frame }: { path: string; frame: string }) {
  return <figure className={styles.clue}>
    <figcaption>The county&rsquo;s shape today</figcaption>
    <svg viewBox={frame} role="img" aria-label="Outline of the county, north at the top" className={styles.shape}><path d={path} /></svg>
    <p className={styles.reading}>North is up. Every county is drawn to fill the box, so size is not a clue.</p>
  </figure>;
}

export function GuessGame({ counties, today, map, url }: { counties: readonly GuessCounty[]; today: number; map: { width: number; height: number }; url: string }) {
  const byFips = useMemo(() => new Map(counties.map(county => [county.fips, county])), [counties]);
  const order = useMemo(() => puzzleOrder(counties.map(county => county.fips)), [counties]);
  const raw = useSyncExternalStore(subscribe, readLog, noLog);
  const log = useMemo(() => parseLog(raw), [raw]);
  const [number, setNumber] = useState(today), [latest, setLatest] = useState(today);
  const [extra, setExtra] = useState<(Puzzle & { guesses: readonly string[] }) | null>(null);
  const [choice, setChoice] = useState(""), [early, setEarly] = useState(false), [lines, setLines] = useState(false), [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const result = useRef<HTMLHeadingElement>(null), justFinished = useRef(false);

  // A page left open past midnight offers the new puzzle instead of swapping it in mid-game.
  useEffect(() => {
    const check = () => setLatest(puzzleNumber(kansasDay(Date.now())));
    const timer = setInterval(check, 60_000), first = setTimeout(check, 0);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(timer); clearTimeout(first); document.removeEventListener("visibilitychange", check); };
  }, []);

  const puzzle = extra ?? dailyPuzzle(order, number), answer = byFips.get(puzzle.fips)!;
  const ids = extra ? extra.guesses : (log[number] ?? []).filter(fips => byFips.has(fips));
  const guesses = ids.map(fips => byFips.get(fips)!), won = solved(ids, answer.fips), over = finished(ids, answer.fips), misses = won ? ids.length - 1 : ids.length;
  const stats = guessStats(log, order, number);
  const clues: ClueKind[] = [puzzle.clue];
  if (early || over || misses >= SECOND_CLUE_AFTER) clues.push(puzzle.clue === "people" ? "shape" : "people");
  const picked = byFips.get(choice);

  useEffect(() => { if (over && justFinished.current) { justFinished.current = false; result.current?.focus(); } }, [over]);

  const reset = () => { setChoice(""); setEarly(false); setLines(false); setCopied(null); };
  const guess = (event: FormEvent) => {
    event.preventDefault();
    if (!picked || over || ids.includes(picked.fips)) return;
    const next = [...ids, picked.fips];
    justFinished.current = finished(next, answer.fips);
    if (extra) setExtra({ ...extra, guesses: next }); else writeLog(JSON.stringify({ ...log, [number]: next }));
    setChoice("");
  };
  const another = () => {
    const others = order.filter(fips => fips !== answer.fips && fips !== dailyPuzzle(order, latest).fips);
    setExtra({ fips: others[Math.floor(Math.random() * others.length)], clue: Math.random() < 0.5 ? "people" : "shape", guesses: [] });
    reset();
  };
  const share = async () => {
    try { await navigator.clipboard.writeText(shareText(number, guesses, answer, url)); setCopied("yes"); } catch { setCopied("no"); }
  };
  const resultCard = !extra && over ? guessResultCard(number, guesses.map(county => county === answer ? null : bearing(county, answer)), MAX_GUESSES) : null;
  const lastGuess = guesses.at(-1), lastHint = lastGuess && !over ? hint(lastGuess, answer) : null;

  return <article className={explore.article}>
    <h1>Kansas Guess</h1>
    <p>{extra ? "Extra round. It does not count toward your streak." : `No. ${number}.`} Which Kansas county is this? You have {MAX_GUESSES} guesses.</p>
    {latest > number && !extra && <p><button type="button" className={styles.plain} onClick={() => { setNumber(latest); reset(); }}>A new puzzle is out. Play it</button></p>}
    {extra && <p><button type="button" className={styles.plain} onClick={() => { setExtra(null); setNumber(latest); reset(); }}>Back to today&rsquo;s puzzle</button></p>}

    <div className={styles.clues}>
      {clues.map(kind => kind === "people" ? <PopulationLine key={`${answer.fips}-people`} people={answer.people} /> : <Shape key={`${answer.fips}-shape`} path={answer.shape} frame={answer.frame} />)}
    </div>
    {misses >= LAST_CLUE_AFTER && !over && <p className={styles.last}>Created in {answer.created.slice(0, 4)}.{answer.largest && ` Its largest city in 2020 was ${answer.largest}.`}</p>}
    {clues.length === 1 && <p><button type="button" className={styles.plain} onClick={() => setEarly(true)}>Show the {puzzle.clue === "people" ? "shape" : "population line"} now</button></p>}

    {over ? <section className={styles.result} aria-labelledby="guess-result">
      <h2 id="guess-result" ref={result} tabIndex={-1}>{won ? `Yes, ${answer.name}` : `It was ${answer.name}`}</h2>
      <p>{won ? `You got it in ${ids.length} ${ids.length === 1 ? "guess" : "guesses"}.` : "That was the last guess."} It was created in {answer.created.slice(0, 4)}{answer.largest && `, and its largest city in 2020 was ${answer.largest}`}.</p>
      <p><Link href={`/counties/${answer.slug}`} className={explore.cta}>See {answer.name}</Link></p>
      {!extra && <>
        <p>Played {stats.played}. Solved {stats.won}. {stats.streak > 0 && `${stats.streak} ${stats.streak === 1 ? "day" : "days"} in a row. `}The next county comes at midnight Central Time.</p>
        <p><button type="button" className={styles.plain} onClick={share}>Copy my result to share</button> {resultCard && <SharePicture className={styles.plain} label="Share as a picture" title="My Kansas Guess result" alt={`${resultCard.under}. ${resultCard.sentence} ${resultCard.source}`} file={`kansas-guess-${number}`} words={`Kansas Guess no. ${number}. ${resultCard.sentence} Can you name the county?`} url={url} pictures={{ tall: { svg: shareSvg(resultCard, "tall") }, wide: { svg: shareSvg(resultCard, "wide") } }} />} <span role="status">{copied === "yes" ? "Copied. It does not give the county away." : copied === "no" ? "Your browser did not allow copying." : ""}</span></p>
      </>}
      <p><button type="button" className={styles.plain} onClick={another}>Play an extra round</button></p>
    </section> : <form className={styles.form} onSubmit={guess}>
      <label>Your guess
        <select value={choice} onChange={event => setChoice(event.target.value)}>
          <option value="">Choose a county</option>
          {counties.map(county => <option key={county.fips} value={county.fips} disabled={ids.includes(county.fips)}>{county.name}</option>)}
        </select>
      </label>
      <button type="submit" className={styles.submit} disabled={!picked}>Guess</button>
    </form>}
    <p role="status" className={styles.hint}>{lastHint && `Not ${lastGuess!.name}. Go ${lastHint.miles} miles ${lastHint.direction}. ${MAX_GUESSES - ids.length} ${MAX_GUESSES - ids.length === 1 ? "guess" : "guesses"} left.`}</p>

    <div className={styles.board}>
      <figure className={styles.map}>
        <svg viewBox={`0 0 ${map.width} ${map.height}`} role="img" aria-label={guesses.length ? `Map of Kansas with your guesses: ${guesses.map(county => county.name).join(", ")}` : "Map of Kansas"}>
          {counties.map(county => <path key={county.fips} d={county.path} className={lines || over ? styles.county : styles.land} onClick={lines && !over && !ids.includes(county.fips) ? () => setChoice(county.fips) : undefined}>{(lines || over) && <title>{county.name}</title>}</path>)}
          {guesses.filter(county => county !== answer).map(county => <path key={county.fips} d={county.path} className={styles.guessed} />)}
          {picked && !over && <path d={picked.path} className={styles.picked} />}
          {over && <path d={answer.path} className={styles.answer} />}
          {guesses.map((county, i) => <text key={county.fips} x={county.label[0]} y={county.label[1]} className={county === answer ? styles.answerNumber : undefined}>{i + 1}</text>)}
        </svg>
        <figcaption>{over ? <><i aria-hidden="true" />{answer.name}. Numbers are your guesses.</> : lines ? "Tap a county to choose it, then press Guess." : <button type="button" className={styles.plain} onClick={() => setLines(true)}>Need help? Show the county lines</button>}</figcaption>
      </figure>
      {guesses.length > 0 && <ol className={styles.guesses} aria-label="Your guesses">{guesses.map(county => {
        const from = hint(county, answer);
        return <li key={county.fips}><strong>{county.name}</strong><span>{county === answer ? "Correct" : `${from.miles} miles ${from.direction} to go`}</span></li>;
      })}</ol>}
    </div>
  </article>;
}
