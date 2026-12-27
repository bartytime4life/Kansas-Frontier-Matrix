// The fact of a county's arrival as one flat, still picture: for a visitor who asked for less motion, for a device
// without 3D, and for a page without scripts. It reads the same figures as the moving scene and says the same thing.
import map from "../kansas-county-map.generated.json";
import { clamp, columnHeights, type CountyFact, type Figure } from "./arrival-model";
import styles from "./arrival.module.css";

type Mark = Readonly<{ at: number; up: number; words: string; note: string; own?: boolean; /** How far down a thin line runs from the words to their bar. */ down?: number }>;
const W = 1000, H = 500, percent = (value: number) => `${(value * 100).toFixed(1)}%`;

/** Bars side by side, a few of them named. A bar that would stand for a missing figure is left out. */
function Bars({ label, bars, marks, foot, lit }: { label: string; bars: readonly (number | null)[]; marks: readonly Mark[]; foot: readonly string[]; lit: ReadonlySet<number> }) {
  const wide = W / bars.length, path = (own: boolean) => bars.map((bar, i) => bar === null || lit.has(i) !== own ? "" : `M${(i * wide + wide * 0.12).toFixed(1)} ${H}v${(-Math.max(1.5, bar * H)).toFixed(1)}h${(wide * 0.76).toFixed(1)}V${H}z`).join("");
  return <div className={styles.bars} role="img" aria-label={label}>
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true"><path className={styles.others} d={path(false)} /><path className={styles.own} d={path(true)} />{marks.map(mark => mark.down === undefined ? null : <path key={mark.words} className={styles.leader} d={`M${mark.at * W} ${H * (1 - mark.up)}V${H * (1 - mark.down)}`} />)}</svg>
    {marks.map(mark => <span key={mark.words} data-own={mark.own} data-edge={mark.at > 0.72 ? "right" : mark.at < 0.28 ? "left" : undefined} style={{ left: percent(mark.at), bottom: percent(mark.up) }} aria-hidden="true"><b>{mark.words}</b><i>{mark.note}</i></span>)}
    <p aria-hidden="true">{foot.map(words => <small key={words}>{words}</small>)}</p>
  </div>;
}

export function StillFact({ fips, fact, figure, counties, beside }: { fips: string; fact: CountyFact; figure: Figure | null; counties: readonly string[]; beside: Readonly<{ fips: string; name: string; show: string }> | undefined }) {
  if (figure) {
    const own = counties.indexOf(fips), { heights } = columnHeights(figure.values, own, "high"), tallest = Math.max(...heights.map(height => height ?? 0));
    const line = counties.map((id, i) => ({ id, height: heights[i] })).filter((item): item is { id: string; height: number } => item.height !== null).sort((a, b) => a.height - b.height), at = (id: string) => line.findIndex(item => item.id === id), up = (id: string) => (line[at(id)].height / tallest) * 0.8, mid = (id: string) => (at(id) + 0.5) / line.length;
    // The neighbor in the ranking is named only where its name can't run into this county's own.
    const marks: Mark[] = [{ at: mid(fips), up: up(fips), words: `${fact.name} County`, note: fact.show, own: true }, ...(beside && Math.abs(up(beside.fips) - up(fips)) > 0.16 ? [{ at: mid(beside.fips), up: up(beside.fips), words: beside.name, note: beside.show }] : [])];
    return <Bars label={`Every county with a figure as one bar, lowest to highest. ${fact.sentence} ${fact.name} County: ${fact.show} ${fact.unit}.`} bars={line.map(item => (item.height / tallest) * 0.8)} marks={marks} foot={["Lowest", "Highest"]} lit={new Set([at(fips)])} />;
  }
  if (fact.kind === "river") {
    const flows = fact.flows!, from = fact.from!, real = flows.filter((flow): flow is number => flow !== null), high = Math.max(...real), low = Math.min(...real), fullest = flows.indexOf(high), leanest = flows.indexOf(low), missing = flows.length - real.length;
    const marks: Mark[] = [{ at: (fullest + 0.5) / flows.length, up: 0.8, words: String(from + fullest), note: "the fullest year", own: true }, { at: (leanest + 0.5) / flows.length, up: Math.abs(leanest - fullest) / flows.length > 0.3 ? 0.3 : 0.5, words: String(from + leanest), note: low === 0 ? "no water all year" : "the leanest year", own: true, down: (low / high) * 0.8 }];
    return <Bars label={`The ${fact.river}'s water at one gauge, one bar a year, ${from} to ${from + flows.length - 1}. Fullest in ${from + fullest}, ${low === 0 ? "dry" : "leanest"} in ${from + leanest}.${missing ? ` ${missing} years were not measured in full and have no bar.` : ""}`} bars={flows.map(flow => flow === null ? null : (flow / high) * 0.8)} marks={marks} foot={[String(from), `Taller means more water that year.${missing ? " A gap wasn’t measured in full." : ""}`, String(from + flows.length - 1)]} lit={new Set([fullest, leanest])} />;
  }
  if (fact.kind === "first") {
    const across = Math.max(2, Math.ceil(Math.sqrt(fact.value * 1.7))), rows = Math.ceil(fact.value / across), size = clamp(8 / Math.sqrt(across), 0.42, 0.7);
    return <div className={styles.shapes} role="img" aria-label={`${fact.show} ${fact.unit}, one dot for each person.`}><svg viewBox={`-1 -1 ${across + 1} ${rows + 1}`} aria-hidden="true"><path className={styles.people} strokeWidth={size} d={Array.from({ length: fact.value }, (_, i) => `M${i % across} ${Math.floor(i / across)}h.01`).join("")} /></svg><p aria-hidden="true"><small>Each dot is one person.</small></p></div>;
  }
  const eras = (map.eras as readonly { fips: string | null; start: string; end: string; path: string }[]).filter(era => era.fips === fips).sort((a, b) => a.start.localeCompare(b.start)), points = (path: string) => [...path.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map(match => [Number(match[1]), Number(match[2])]);
  const all = eras.flatMap(era => points(era.path)), left = Math.min(...all.map(p => p[0])) - 2, top = Math.min(...all.map(p => p[1])) - 2, wide = Math.max(...all.map(p => p[0])) + 2 - left, tall = Math.max(...all.map(p => p[1])) + 2 - top;
  return <div className={styles.shapes} data-many={eras.length > 1} role="img" aria-label={eras.length > 1 ? `The shapes of ${fact.name} County, drawn in ${eras.map(era => era.start.slice(0, 4)).join(", ")}.` : `The shape of ${fact.name} County, the same since ${fact.show}.`}>
    <ul aria-hidden="true">{eras.map((era, i) => <li key={era.start}><svg viewBox={`${left} ${top} ${wide} ${tall}`}><path className={i === eras.length - 1 ? styles.own : styles.others} d={era.path} /></svg><b>{era.start.slice(0, 4)}{i === eras.length - 1 ? " to today" : ""}</b></li>)}</ul>
  </div>;
}
