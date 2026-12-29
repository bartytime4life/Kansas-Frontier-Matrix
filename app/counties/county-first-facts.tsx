// The six facts on a county's first screen. Which ones, and why, is decided in ../county-picks.ts.
import { countyPicks } from "../county-picks";
import { sparkPath } from "./spark-path";
import styles from "./arrival.module.css";

/** A span of years stays on one line. */
const whole = (text: string) => text.replace(/–/g, "\u2060–\u2060");

/** The whole record as one small line, each point at its own year, broken where years are missing. The words beside it say what it shows. */
function Spark({ line, at }: { line: readonly (number | null)[]; at: readonly number[] }) {
  return <svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><path d={sparkPath(line, at)} /></svg>;
}

export function CountyFirstFacts({ fips, name, headline }: { fips: string; name: string; headline: string }) {
  return <ul className={styles.facts} aria-label={`What makes ${name} different`}>{countyPicks(fips, headline).map(item => <li key={item.id}><a href={`#${item.section}`}>
    <span>{item.label}</span><strong>{item.show}</strong><small>{whole(item.unit)}</small>
    <i className={styles.spark}><Spark line={item.line} at={item.at} /><b aria-hidden="true"><u>{item.at[0]}</u><u>{item.at.at(-1)}</u></b></i>
    <em>{whole(item.change)}.{item.place && <> {item.place}.</>}</em>
  </a></li>)}</ul>;
}
