"use client";

// The Storm Counter. Guess whether Kansas records more tornadoes than it used to, watch each decade's come down out of the
// cloud, then leave out the weak ones and see the answer turn around. The record changed as well as the sky.
import { useMemo, useRef, useState } from "react";
import data from "./storms.generated.json";
import { luckReach } from "./luck";
import { near, isQuiet, paintPile, place, useStage, write, type Box } from "./stage";
import { countIn, decades, levelName, LEVELS, stormClimb, stormWords, TIMES, wrongStorms, type Least, type StormFile } from "./storms-model";
import { paintDecades, paintGuess, paintSky, RATING_COLORS, SCALES, STEEP } from "./storms-paint";
import { stormFact, stormTable } from "./tool-facts";
import { Know } from "./tool-foot";
import type { Goal } from "./next-step";
import styles from "./tool.module.css";
import own from "./storms.module.css";

const FILE = data as unknown as StormFile, ALL = decades(FILE), FIFTIES = countIn(ALL[0], 0), TOP = 1300, FAQ = "https://www.spc.noaa.gov/faq/tornado/", PAPER = "https://www.spc.noaa.gov/publications/mccarthy/tor30yrs.pdf";

export function StormCounter({ onNext }: { onNext: (goal: Goal) => void }) {
  const [guess, setGuess] = useState(FIFTIES), [touched, setTouched] = useState(false), [phase, setPhase] = useState<"guess" | "run" | "know">("guess"), [least, setLeast] = useState<Least>(0), [tried, setTried] = useState<readonly Least[]>([0]), [luck, setLuck] = useState<"" | "drop" | "done">(""), grip = useRef<HTMLDivElement>(null);
  const said = stormWords(FILE, least), steady = stormClimb(FILE, least), wrong = useMemo(() => luck ? wrongStorms(FILE, least) : [], [luck, least]), beaten = wrong.filter(value => value >= Math.abs(steady)).length;
  const hand = useRef({ shown: ALL.map((_, i): number => i ? 0 : 1), lengths: ALL.map(decade => countIn(decade, 0)), steep: STEEP as number, seconds: 0, run: 0, fell: 0, dropped: 0, box: { x: 0, y: 0, width: 1, height: 1 } as Box });

  const { board, head, foot, wake } = useStage((draw, area, passed, quiet) => {
    const { width, height, top, bottom, phone } = area, now = hand.current, base = top + (phone ? 12 : 18), side = phone ? 12 : Math.max(40, width * 0.06), box: Box = { x: side, y: base, width: width - side * 2, height: bottom - base - (phone ? 46 : 58) }; now.box = box; if (!quiet) now.seconds += passed; let moving = !quiet;
    if (luck) {
      draw.fillStyle = "#0c1412"; draw.fillRect(0, 0, width, height); const pit: Box = { x: phone ? 20 : width * 0.12, y: top + 10, width: phone ? width - 40 : width * 0.76, height: bottom - top - 56 }; if (now.dropped < TIMES + 90) { now.fell += passed; now.dropped = quiet ? TIMES + 90 : Math.min(TIMES + 90, 700 * Math.max(0, now.fell - 0.2) ** 1.6); moving = true; if (now.dropped >= TIMES + 90) setLuck("done"); } else moving = false;
      draw.fillStyle = "#33463d"; draw.fillRect(pit.x, pit.y + pit.height, pit.width, 4); paintPile(draw, pit, wrong, now.dropped, [160, 200, 180]); write(draw, "No change", pit.x, pit.y + pit.height + 26, { size: 15 }); write(draw, "Steady change every year", pit.x + pit.width, pit.y + pit.height + 26, { size: 15, align: "right" });
      if (now.dropped >= TIMES + 90) { const at = pit.x + Math.abs(steady) * pit.width, up = pit.y + pit.height * 0.13; draw.strokeStyle = "#ffe08a"; draw.lineWidth = 4; draw.shadowColor = "rgba(255, 215, 120, .8)"; draw.shadowBlur = 14; draw.beginPath(); draw.moveTo(at, up); draw.lineTo(at, pit.y + pit.height); draw.stroke(); draw.shadowBlur = 0; write(draw, "The real years", at + 9, up - 8, { size: 18, weight: 700, color: "#ffe9b0" }); } place(grip.current, { x: 0, y: 0, width: 0, height: 0 }); return moving;
    }
    if (phase === "run") { now.run += passed; now.shown = ALL.map((_, i) => i === 0 || quiet ? 1 : Math.max(0, Math.min(1, (now.run - (i - 1) * 0.62) / 0.75)) ** 0.7); moving = true; if (now.shown.every(value => value >= 1)) setPhase("know"); }
    // Fewer to count: they draw up into the cloud, then we move closer. More to count: we step back first.
    const wide = SCALES[least], back = wide > now.steep; if (back || now.lengths.every((value, i) => Math.abs(value - countIn(ALL[i], least)) < 12)) now.steep = near(now.steep, wide, 5, passed, quiet);
    if (!back || now.steep > wide * 0.9) now.lengths = now.lengths.map((value, i) => near(value, countIn(ALL[i], least), 4.5, passed, quiet)); paintSky(draw, area, base, now.seconds); paintDecades(draw, box, ALL, { shown: now.shown, least, lengths: now.lengths, steep: now.steep, seconds: now.seconds, quiet, phone, between: least === 0 ? () => paintGuess(draw, box, ALL.length, FIFTIES, guess, phase === "guess") : undefined }); place(grip.current, box); return moving;
  });

  const run = () => { Object.assign(hand.current, { run: 0 }); setTouched(true); setPhase("run"); wake(); }, choose = (next: Least) => { setLeast(next); setLuck(""); if (!tried.includes(next)) setTried([...tried, next]); };
  const drag = (event: React.PointerEvent) => { if (phase !== "guess" || (event.type === "pointermove" && !event.buttons)) return; if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId); const box = event.currentTarget.getBoundingClientRect(), at = (event.clientY - box.top) / box.height * STEEP; setTouched(true); setGuess(Math.max(0, Math.min(TOP, Math.round(at / 10) * 10))); };
  const keys = (event: React.KeyboardEvent) => { const by = { ArrowUp: -10, ArrowLeft: -10, ArrowDown: 10, ArrowRight: 10, PageUp: -100, PageDown: 100 }[event.key]; if (!by || phase !== "guess") return; event.preventDefault(); setTouched(true); setGuess(Math.max(0, Math.min(TOP, guess + by))); };
  const reach = wrong.length ? luckReach(wrong, tried.length) : 0, direction = steady > 0 ? "climbed" : "fell", turned = tried.includes(2) || tried.includes(3);
  const heading = phase === "guess" ? "Does Kansas get more tornadoes than it used to?" : phase === "run" ? "Counting every one on record" : luck ? luck === "drop" ? "Could it be luck?" : Math.abs(steady) > reach ? "Luck rarely does that" : "Luck could do that" : said.title;
  const caption = phase === "guess" ? `Each small funnel is one tornado. The 1950s had ${FIFTIES} on record. ${touched ? "Now count the rest." : "Drag the chalk down for more in the 2000s, or up for fewer."}` : phase === "run" ? "One small funnel for each tornado that began in Kansas." : luck ? luck === "drop" ? "Dealing the years out in the wrong order, over and over." : `We dealt the years into the wrong order ${TIMES.toLocaleString("en-US")} times. ${beaten.toLocaleString("en-US")} of them ${direction} as steadily as the real ones.` : `${said.words}${least || turned ? "" : " Now leave out the weak ones."}`;

  return <div className={`${styles.tool} ${own.storms}`} data-seen={phase}>
    <canvas ref={board} className={styles.picture} aria-hidden="true" />
    <header ref={head} className={styles.head}><h1>{heading}</h1><p role="status">{caption}</p></header>
    <div ref={grip} className={`${styles.grip} ${own.grip}`} data-still={phase !== "guess"} role="slider" tabIndex={phase === "guess" ? 0 : -1} aria-label="My guess: tornadoes recorded in the 2000s" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={TOP} aria-valuenow={guess} aria-disabled={phase !== "guess"} onPointerDown={drag} onPointerMove={drag} onKeyDown={keys} />
    <div ref={foot} className={styles.foot}>
      {phase === "know" && <div className={own.levels} role="group" aria-label="Which tornadoes to count">{LEVELS.map(level => <button key={level} type="button" aria-pressed={least === level} aria-label={levelName(level)} onClick={() => choose(level)}><i style={{ background: RATING_COLORS[level] }} />{level === 0 ? "Every one" : <>{level}<span> or stronger</span><em>+</em></>}</button>)}</div>}
      <div className={styles.buttons}>
        {phase === "guess" && <button type="button" className={styles.main} onClick={run}>Count them</button>}
        {phase === "run" && <button type="button" onClick={() => { hand.current.run = 99; wake(); }}>Show all of them</button>}
        {phase === "know" && !turned && <button type="button" className={styles.main} onClick={() => choose(2)}>Leave out the weak ones</button>}
        {phase === "know" && turned && (luck ? <button type="button" onClick={() => setLuck("")}>Back to the sky</button> : <button type="button" className={styles.ask} onClick={() => { const quiet = isQuiet(); Object.assign(hand.current, { dropped: quiet ? TIMES + 90 : 0, fell: 0 }); setLuck(quiet ? "done" : "drop"); }}>Could it be luck?</button>)}
        {phase === "know" && turned && <button type="button" onClick={() => onNext({ tool: "loom", place: "20", a: "rain-year", b: "tornadoes" })}>Next: do wet years bring tornadoes?</button>}
      </div>
      {phase === "know" && turned && <Know sure={<><b>More tornadoes, or more people looking?</b> This record can&rsquo;t say. Radar and more watchers now catch <a href={FAQ}>weak ones that once went unseen</a>, and older ratings came from <a href={PAPER}>newspaper stories, which could exaggerate</a>.</>}
        take={{ fact: stormFact(FILE, least), state: { tool: "storms" }, file: `kansas-tornadoes-rated-${least}-up`, table: () => stormTable(FILE, least), art: draw => { paintSky(draw, { width: 1200, height: 700, bottom: 700 }, 90, 0); paintDecades(draw, { x: 60, y: 90, width: 1080, height: 520 }, ALL, { shown: ALL.map(() => 1), least, lengths: ALL.map(decade => countIn(decade, least)), steep: SCALES[least], seconds: 0, quiet: true, phone: false }); draw.fillStyle = "#0a0806"; draw.fillRect(0, 690, 1200, 510); return { x: 60, y: 765, width: 1080, size: 1 }; } }}>
        <p>These are the {FILE.years.flat().reduce((a, b) => a + b, 0).toLocaleString("en-US")} tornadoes from {FILE.first} to {FILE.last} that began in Kansas, in NOAA&rsquo;s list. Each is counted once, however far it went. Ratings run from 0, the weakest, to 5. The 2020s have only {ALL.at(-1)!.years} years so far.</p>
        <p>A tornado is rated by what it left behind, so one over open grass may get a low rating or none. {ALL.reduce((sum, decade) => sum + decade.ratings[6], 0)} have no rating, all since 2016. They count under &ldquo;Every one&rdquo; and are left out of the rest.</p>
        <p>The weakest rating went from {ALL[0].ratings[0]} in the 1950s to {ALL[5].ratings[0]} in the 2000s. NOAA says the added reports are almost all weak tornadoes, and came as radar improved in the 1990s. Neither the climb nor the fall is a clean measure of the sky.</p>
        <p>For luck, we ask how steadily the yearly count climbs or falls: 0 is not at all, 1 is every year. This one scores {Math.abs(steady).toFixed(2)}{reach ? `, and luck passes ${reach.toFixed(2)} one time in 20 after the ${tried.length} ways you have counted` : ""}. Busy years come in runs, so we deal the years in runs of five.</p>
        <p>Source: <a href={FILE.source}>NOAA Storm Prediction Center</a>, public domain. The full lab: <a href="/labs/tornado-season">Tornado season</a>.</p>
      </Know>}
    </div>
  </div>;
}
