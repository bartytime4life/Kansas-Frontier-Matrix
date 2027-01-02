"use client";

// The one card: a county's figure for the topic on the land, set beside a second county when asked.
import { useEffect, useRef, useState } from "react";
import type { Town } from "../arrive-model";
import { MAX_KEPT, dropPlace, isKept, keepPlace } from "../my-places";
import { changePlaces, usePlaces } from "../my-places/use-places";
import { against, type Answer } from "./answers";
import { PlaceField } from "./place-field";
import { LOOKS, type Table } from "./topics";
import styles from "./model.module.css";

type County = Readonly<{ fips: string; name: string; slug: string }>;
/** "tools" puts the tools for the visitor's kind of work in the card's place. */
export type CardPanel = "compare" | "save" | "tools" | null;
type Props = { /** The county fills its space on the screen. */ full: boolean; /** Comes closer, or back to the whole state. Null without 3D. */ onFill: (() => void) | null; /** The figure is staying put. While the years play it changes too fast to read aloud. */ still: boolean; /** The address of the Drill at this county, where the topic is about the ground below. */ drill: string | null; county: County; other: County | null; town: string | null; shown: string; table: Table | null; at: number; zero: boolean; answer: Answer; /** The part of the county page to open, for the visitor's kind of work. */ part: string; /** "farmers", when a kind of work is chosen. */ work: string | null; second: Answer | null; counties: readonly County[]; towns: readonly Town[]; focus: boolean; /** Which small panel is open under the figure. The model holds it, because a tap on the land can answer "compare with". */ open: CardPanel; onOpen: (panel: CardPanel) => void; onOther: (fips: string | null) => void; onLeave: () => void; onClose: () => void };
export function Card({ full, onFill, still, drill, county, other, town, shown, table, at, zero, answer, part, work, second, counties, towns, focus, open, onOpen: setOpen, onOther, onLeave, onClose }: Props) {
  const heading = useRef<HTMLHeadingElement>(null), field = useRef<HTMLInputElement>(null), known = !/^(No |One moment)/.test(answer.lead);
  // A county chosen by the visitor takes the focus. One that came with the address leaves it at the top of the page.
  const [taken] = useState(focus);
  useEffect(() => { if (taken) heading.current?.focus({ preventScroll: true }); }, [taken]);
  useEffect(() => { if (open === "compare") field.current?.focus({ preventScroll: true }); }, [open]);
  const row = table?.by[county.fips], line = second ? against({ name: county.name, answer }, { name: other!.name, answer: second }, shown) : null;
  return <section className={styles.card} data-card data-two={Boolean(other)} aria-label={other ? `${county.name} and ${other.name}` : county.name}>
    <button type="button" className={styles.close} onClick={onClose} aria-label={`Close ${county.name}`}>×</button>
    {onFill && <button type="button" className={styles.fill} onClick={onFill} aria-label={full ? "Show the whole state" : `Come closer to ${county.name}`} title={full ? "Whole state" : "Come closer"}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={full ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"} /></svg></button>}
    <div className={styles.pair}>
      <div><h2 ref={heading} tabIndex={-1}>{other ? short(county.name) : county.name}</h2>{town && !other && <p className={styles.town}>{town} is here.</p>}<Figure answer={answer} /></div>
      {other && second && <div data-second><h2>{short(other.name)}</h2><Figure answer={second} /></div>}
    </div>
    {/* With two counties their sentences would be long, so one sentence sets them side by side. */}
    <p role="status" aria-live={still ? "polite" : "off"}>{other && second ? line ?? (second.value === null && shown !== "now" ? `${other.name}: ${second.text}` : second.text) : answer.text}</p>
    {row && table && <Line rows={other ? [row, table.by[other.fips]] : [row]} years={table.years} at={at} zero={zero} names={[county.name, other?.name ?? ""]} turn={LOOKS[shown]?.after?.year} />}
    <p className={styles.source} data-drill={drill ? true : undefined}><span>Source: <a href={answer.href}>{answer.source}</a></span>{drill && <a href={drill} className={styles.drill}>Drill here</a>}</p>
    {answer.also && !other && <p className={styles.also} role="status">{answer.also}</p>}
    {open === "compare" && <div className={styles.more}><PlaceField ref={field} label="Compare with which county?" counties={counties} towns={towns} without={county.fips} onPick={choice => { onOther(choice.fips); setOpen(null); heading.current?.focus({ preventScroll: true }); }} /><p className={styles.said}>Or tap it on the land.</p></div>}
    {open === "save" && <Keep county={county} shareTitle={`${county.name}${known ? `: ${answer.lead} ${answer.unit}` : ""}`} />}
    <p className={styles.acts}>
      <a className={styles.main} href={`/counties/${county.slug}${part}`} onClick={onLeave}>See the county</a>
      {work && <button type="button" data-tools onClick={() => setOpen("tools")}>Tools for {work} here</button>}
      {other ? <button type="button" onClick={() => { onOther(null); heading.current?.focus({ preventScroll: true }); }}>End comparing</button> : <button type="button" aria-expanded={open === "compare"} onClick={() => setOpen(open === "compare" ? null : "compare")}>Compare</button>}
      <button type="button" aria-expanded={open === "save"} onClick={() => setOpen(open === "save" ? null : "save")}>Save or share</button>
    </p>
  </section>;
}
const short = (name: string) => name.replace(/ County$/, "");
const Figure = ({ answer }: { answer: Answer }) => <p className={styles.figure}><b data-long={answer.lead.length > 14}>{answer.lead}</b> {answer.unit}</p>;

function Keep({ county, shareTitle }: { county: County; shareTitle: string }) {
  const places = usePlaces(), kept = places !== undefined && isKept(places, "counties", county.fips), [said, setSaid] = useState("");
  const keep = () => { const done = changePlaces(now => isKept(now, "counties", county.fips) ? dropPlace(now, "counties", county.fips) : keepPlace(now, "counties", county.fips)); setSaid(!done ? `My places holds ${MAX_KEPT} counties. Take one out first.` : kept ? `${county.name} is no longer in My places.` : `${county.name} is in My places.`); };
  const send = async () => {
    const link = location.origin + (location.pathname === "/" ? "/kansas" : location.pathname) + location.search;
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { try { await navigator.share({ title: shareTitle, url: link }); } catch { /* closed without sending */ } return; }
    try { await navigator.clipboard.writeText(link); setSaid("The link is copied. It opens this same view."); } catch { setSaid(`Copy this link: ${link}`); }
  };
  return <div className={styles.more}>
    <p className={styles.keep}><button type="button" aria-pressed={kept} disabled={places === undefined} onClick={keep}>{kept ? "★ In My places" : "☆ Keep in My places"}</button><button type="button" onClick={() => void send()}>Send this view</button></p>
    <p role="status" className={styles.said}>{said}{said && kept ? <> <a href="/my-places">Open My places</a></> : null}</p>
  </div>;
}

/** The county's whole record as one line, broken where no figure was published. A second county gets a line of its own. */
function Line({ rows, years, at, zero, names, turn }: { rows: readonly (readonly (number | null)[])[]; years: readonly number[]; at: number; zero: boolean; names: readonly string[]; /** The last year of the first source. The line breaks after it. */ turn?: number }) {
  const known = rows.flat().filter((value): value is number => value !== null); if (years.length < 3 || known.length < 3) return null;
  const least = zero ? 0 : Math.min(...known), most = Math.max(...known, least + 1), x = (i: number) => 4 + ((years[i] - years[0]) / (years.at(-1)! - years[0])) * 292, y = (value: number) => 58 - ((value - least) / (most - least)) * 50;
  // A gap in the figures is a gap in the line. A figure with gaps on both sides is a dot.
  const path = (row: readonly (number | null)[]) => row.map((value, i) => value === null ? "" : `${i && row[i - 1] !== null && years[i - 1] !== turn ? "L" : "M"}${x(i).toFixed(1)} ${y(value).toFixed(1)}${(i === 0 || row[i - 1] === null) && (i === row.length - 1 || row[i + 1] === null) ? "h.01" : ""}`).join("");
  return <figure className={styles.line}><svg viewBox="0 0 300 64" role="img" aria-label={`${names.filter(Boolean).join(" and ")}, year by year from ${years[0]} to ${years.at(-1)}`}><path d="M4 58.500H296" className={styles.base} />{turn && years.includes(turn) && <path d={`M${(x(years.indexOf(turn)) + 2).toFixed(1)} 62V52`} className={styles.base} data-turn />}
    {rows.map((row, i) => <g key={i} data-second={i === 1 || undefined}><path d={path(row)} />{row[at] !== null && <circle cx={x(at)} cy={y(row[at]!)} r={4.5} />}</g>)}
    <path d={`M${x(at)} 60V4`} className={styles.stem} /></svg><figcaption aria-hidden="true"><span>{years[0]}</span><span>{years.at(-1)}</span></figcaption></figure>;
}
