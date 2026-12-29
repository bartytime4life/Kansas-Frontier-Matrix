// The six facts on a county's first screen. Which ones, and why, is decided in ../county-picks.ts.
import { countyPicks } from "../county-picks";
import styles from "./arrival.module.css";

/** A span of years stays on one line. */
const whole = (text: string) => text.replace(/–/g, "\u2060–\u2060");

/** The whole record as one small line, broken where a year has no figure. The words beside it say what it shows. */
function Spark({ line }: { line: readonly (number | null)[] }) {
  const known = line.filter((value): value is number => value !== null), low = Math.min(...known), high = Math.max(...known), flat = high === low;
  let open = false, path = ""; line.forEach((value, i) => { if (value === null) { open = false; return; } path += `${open ? "L" : "M"}${((i / Math.max(1, line.length - 1)) * 100).toFixed(1)} ${(flat ? 12 : 22 - ((value - low) / (high - low)) * 20).toFixed(1)}`; open = true; });
  return <svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><path d={path} /></svg>;
}

export function CountyFirstFacts({ fips, name, headline }: { fips: string; name: string; headline: string }) {
  return <ul className={styles.facts} aria-label={`What makes ${name} different`}>{countyPicks(fips, headline).map(item => <li key={item.id}><a href={`#${item.section}`}>
    <span>{item.label}</span><strong>{item.show}</strong><small>{whole(item.unit)}</small>
    <i className={styles.spark}><Spark line={item.line} /><b aria-hidden="true"><u>{item.years[0]}</u><u>{item.years[1]}</u></b></i>
    <em>{whole(item.change)}.{item.place && <> {item.place}.</>}</em>
  </a></li>)}</ul>;
}
