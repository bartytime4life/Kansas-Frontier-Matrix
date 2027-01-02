"use client";
import { useEffect, useMemo, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { oneOf, useKept, wholeNumber } from "../../kept-in-address";
import { CountyMap, MapKey } from "../county-map";
import look from "../county-map.module.css";
import table from "../history-timelines/timelines.module.css";
import { LabControls, LabEnd, LabOpening, LabPart, LabPicture, LabSay } from "../lab-frame.jsx";
import { dateAfterKey } from "../rows-over-time-model.mjs";
import { dotsPath, FIRST, inCounty, justClosed, LAST, lasted, lifeText, MOST, OFFICES, OPEN, openIn, PEAK, WAVE, YEARS } from "./post-offices-model";
import styles from "./post-offices.module.css";

type County = { fips: string; name: string; path: string; href: string };
const whole = new Intl.NumberFormat("en-US"), along = (year: number) => `${(year - FIRST) / (LAST - FIRST) * 100}%`;
const AREA = `M0 100${OPEN.map((count, i) => `L${i} ${(100 - count / MOST * 96).toFixed(1)}`).join("")}L${YEARS.length - 1} 100Z`;
const offices = (count: number) => `${whole.format(count)} ${count === 1 ? "post office" : "post offices"}`;

/** How many were open each year, as one shape. Drag it, or use the arrow keys, to change the year. */
function YearStrip({ year, onYear }: { year: number; onYear: (year: number) => void }) {
  const touch = (event: PointerEvent<HTMLDivElement>) => { if (event.type === "pointermove" && !event.buttons) return; const box = event.currentTarget.getBoundingClientRect(); onYear(Math.max(FIRST, Math.min(LAST, Math.round(FIRST + (event.clientX - box.left) / box.width * (LAST - FIRST))))); };
  const keys = (event: KeyboardEvent) => { const next = dateAfterKey(event.key, year - FIRST, YEARS.length); if (next === null) return; event.preventDefault(); onYear(FIRST + next); };
  return <div className={styles.years} role="slider" tabIndex={0} aria-label="Year" aria-valuemin={FIRST} aria-valuemax={LAST} aria-valuenow={year} aria-valuetext={`${year}: ${whole.format(OPEN[year - FIRST])} open`} onPointerDown={touch} onPointerMove={touch} onKeyDown={keys}>
    <svg viewBox={`0 0 ${YEARS.length - 1} 100`} preserveAspectRatio="none" aria-hidden="true"><path d={AREA} /></svg>
    <i style={{ left: along(year) }} />
    {[1860, 1880, 1900, 1920, 1940, 1960, 1980, 2000].map(tick => <span key={tick} style={{ left: along(tick) }} aria-hidden="true">{tick}</span>)}
  </div>;
}

export function PostOfficesMap({ counties, width, height, why, sources, links }: { counties: County[]; width: number; height: number; why: ReactNode; sources: ReactNode; links: ReactNode }) {
  const [year, setYear] = useKept("year", PEAK, wholeNumber(FIRST, LAST)), [picked, setPicked] = useKept<string | null>("county", null, oneOf(counties.map(county => county.fips)));
  const [playing, setPlaying] = useState(false), running = playing && year < LAST;
  useEffect(() => {
    if (!running) return;
    // For a visitor who asks for less motion, the map changes ten years at a time and then holds still.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches, timer = setTimeout(() => setYear(Math.min(LAST, still ? (Math.floor(year / 10) + 1) * 10 : year + 1)), still ? 2000 : 120);
    return () => clearTimeout(timer);
  }, [running, year, setYear]);
  const move = (next: number) => { setPlaying(false); setYear(next); };
  const now = useMemo(() => {
    const open = OFFICES.filter(office => openIn(office, year)), shut = OFFICES.filter(office => justClosed(office, year)), counts = counties.map(() => 0);
    for (const office of open) if (office.county >= 0) counts[office.county]++;
    return { open, shut, counts, dots: dotsPath(open), gone: dotsPath(shut), placed: open.filter(office => office.at).length };
  }, [year, counties]);
  const at = new Map(counties.map((county, i) => [county.fips, i])), count = (fips: string) => now.counts[at.get(fips)!];
  const order = counties.map(county => county.fips).sort((a, b) => count(b) - count(a) || a.localeCompare(b));
  const chosen = picked ? counties[at.get(picked)!] : undefined, own = useMemo(() => picked ? inCounty(counties.findIndex(county => county.fips === picked)) : [], [picked, counties]);
  const changed = OFFICES.filter(office => office.opened === year || office.closed === year), listed = chosen ? own : changed, life = lasted(chosen ? own : OFFICES);
  const shut = chosen ? own.filter(office => justClosed(office, year)).length : now.shut.length;

  return <div className={look.lab}>
    <LabOpening question="When did Kansas have the most post offices?">
      <LabPicture kansas="dates" note={<MapKey title={`${whole.format(now.placed)} of ${whole.format(now.open.length)} have a known place.`} items={[["#7fd6cc", "Open"], ["#e5a13c", `Closed in the last ${WAVE} years`]]} />}>
        <div className={styles.picture}>
          <div className={styles.map}><CountyMap counties={counties} width={width} height={height} order={order} picked={picked} named={Boolean(chosen)} label="County. The arrow keys go from the county with the most open post offices to the fewest." tell={fips => `${counties[at.get(fips)!].name}, ${year}: ${count(fips)} open`} onPick={setPicked} color={() => null}
            art={<><path d={now.gone} className={styles.closed} /><path d={now.dots} className={styles.open} /></>} /></div>
          <YearStrip year={year} onYear={move} />
        </div>
      </LabPicture>
      <LabSay quiet={running}>{chosen ? <>In <strong>{year}</strong>, {chosen.name} had <strong>{offices(count(chosen.fips))}</strong> open.</> : <>In <strong>{year}</strong>, <strong>{offices(now.open.length)}</strong> {now.open.length === 1 ? "was" : "were"} open{year === PEAK ? ", the most in any year" : ""}.</>}{shut > 0 && ` ${whole.format(shut)} had closed in the last ${WAVE} years.`}</LabSay>
      <LabControls>
        <button type="button" className={styles.play} onClick={() => { if (!running && (year === PEAK || year >= LAST)) setYear(FIRST); setPlaying(!running); }}>{running ? "Pause" : "Play the years"}</button>
        <label>County<select value={picked ?? ""} onChange={event => setPicked(event.target.value || null)}><option value="">All of Kansas</option>{counties.map(county => <option key={county.fips} value={county.fips}>{county.name}</option>)}</select></label>
      </LabControls>
    </LabOpening>

    <LabPart title={chosen ? `Every post office in ${chosen.name}` : `What changed in ${year}`} hint={chosen ? `${own.length} on the list` : `${changed.filter(office => office.opened === year).length} opened, ${changed.filter(office => office.closed === year).length} closed`}><section id="post-office-list" className={look.part}>
      {listed.length > 0 ? <div className={table.scroll} role="group" tabIndex={0} aria-label="List of post offices"><table className={table.table}>
        <thead><tr><th scope="col">Post office</th>{!chosen && <th scope="col">County</th>}<th scope="col">Open</th></tr></thead>
        <tbody>{listed.map((office, i) => <tr key={`${office.name}-${office.opened}-${i}`}><td>{office.name}</td>{!chosen && <td>{office.county < 0 ? "Not known" : counties[office.county].name.replace(/ County$/, "")}</td>}<td>{lifeText(office)}</td></tr>)}</tbody>
      </table></div> : <p className={table.status}>None opened or closed.</p>}
    </section></LabPart>
    <LabPart title="How long did they last?" hint={life.middle === null ? "" : `Half closed within ${life.middle} years`}><section id="post-office-life" className={look.words}>
      <p>{life.middle === null ? "None has both an opening and a closing year." : <>Of the {whole.format(life.closed)} {chosen ? `in ${chosen.name} ` : ""}that closed, half had lasted {life.middle} years or less. {whole.format(life.short)} lasted five years or less.</>}</p>
      <p>A closing can also be a new name. The list ends one record and starts another when an office is renamed.</p>
    </section></LabPart>
    <LabPart title="Why did so many close?" hint="Mail came to the farm"><section id="post-office-why" className={look.words}>{why}</section></LabPart>
    <LabPart title="Sources and method"><section id="post-office-sources" className={look.words}>{sources}</section></LabPart>
    <LabEnd>{links}{chosen && <a href={chosen.href}>Open {chosen.name}</a>}</LabEnd>
  </div>;
}
