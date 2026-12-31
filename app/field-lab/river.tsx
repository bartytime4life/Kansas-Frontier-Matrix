"use client";

// The River Gauge. Draw the line you expect for a river across the years, then the recorded water runs in over it.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import data from "./river.generated.json";
import { cfs, poolTime, reachFor, readRiver, riverWords, TIMES, wrongRivers, type Flow, type RiverFile } from "./river-model";
import { paintRiver, type Span } from "./river-paint";
import { isQuiet, near, paintPile, place, useStage, write, type Box } from "./stage";
import { riverFact, riverTable } from "./tool-facts";
import { Know } from "./tool-foot";
import { afterRiver, type Goal, type NextStep } from "./next-step";
import styles from "./tool.module.css";
import own from "./river.module.css";

const FILE = data as unknown as RiverFile, POINTS = 61, FLAT: readonly number[] = Array.from({ length: POINTS }, () => 0.45), KNOBS = [0, 12, 24, 36, 48, 60], RiverMap = lazy(() => import("./river-map").then(module => ({ default: module.RiverMap })));
let every: Promise<Record<string, Flow>> | null = null; const allFlows = () => every ??= fetch(FILE.flows).then(response => { if (!response.ok) throw new Error("No rivers"); return response.json() as Promise<Record<string, Flow>>; }).catch(error => { every = null; throw error; });

export function RiverGauge({ start, onNext }: { start: string | null; onNext: (goal: Goal) => void }) {
  const known = (id: string | null) => FILE.gauges.some(gauge => gauge.id === id) ? id! : FILE.first.id;
  const [id, setId] = useState(FILE.first.id), [flow, setFlow] = useState<Flow>(FILE.first.years), [guess, setGuess] = useState(FLAT), [drawn, setDrawn] = useState(false), [phase, setPhase] = useState<"guess" | "run" | "know">("guess"), [year, setYear] = useState(0), [choosing, setChoosing] = useState(false), [note, setNote] = useState(""), [asked, setAsked] = useState<readonly string[]>([]), [luck, setLuck] = useState<"" | "drop" | "done">("");
  const gauge = FILE.gauges.find(item => item.id === id)!, river = useMemo(() => readRiver(flow), [flow]), wrong = useMemo(() => phase === "know" ? wrongRivers(flow) : [], [flow, phase]), reach = wrong.length ? reachFor(wrong, Math.max(1, asked.length)) : 1, said = riverWords(river, reach), span: Span = [flow[0][0], flow.at(-1)![0]];
  const [ahead, setAhead] = useState<{ id: string; step: NextStep } | null>(null), next = ahead?.id === id ? ahead.step : null;
  useEffect(() => { if (phase !== "know") return; let gone = false; void afterRiver(gauge).then(step => { if (!gone) setAhead({ id: gauge.id, step }); }); return () => { gone = true; }; }, [phase, gauge]);
  const hand = useRef({ at: 0, known: 0, dropped: 0, fell: 0, seconds: 0, box: { x: 0, y: 0, width: 1, height: 1 } as Box, last: null as [number, number] | null }), board2 = useRef<HTMLDivElement>(null);

  const { board, head, foot, wake } = useStage((draw, { width, height, top, bottom, phone }, passed, quiet) => {
    const now = hand.current, left = phone ? 62 : Math.max(100, width * 0.08), box: Box = { x: left, y: top + (phone ? 46 : 36), width: width - left - (phone ? 16 : Math.max(36, width * 0.05)), height: Math.max(60, bottom - top - (phone ? 92 : 82)) }; now.box = box; let moving = false;
    if (phase === "run") { moving = true; now.seconds += passed; const long = 6.4; now.at = quiet ? 1 : Math.min(1, now.at + passed / long); const reached = Math.floor(span[0] + (span[1] - span[0]) * now.at); if (reached !== year) setYear(reached); if (now.at >= 1) { setPhase("know"); if (!asked.includes(id)) setAsked([...asked, id]); } }
    const shown = near(now.known, phase === "know" && !luck ? 1 : 0, 4, passed, quiet); if (shown !== now.known) { now.known = shown; moving = true; }
    const upTo = phase === "guess" ? span[0] - 1 : phase === "know" ? span[1] : span[0] + (span[1] - span[0]) * now.at;
    if (!luck) { paintRiver(draw, { width, height }, box, { flow, river, span, guess, upTo, known: now.known, drawn: drawn || phase !== "guess", quiet, seconds: now.seconds, phone }); if (phase === "know" && !quiet) { now.seconds += passed; moving = true; } place(board2.current, box); return moving; }
    const bed = draw.createLinearGradient(0, 0, 0, height); bed.addColorStop(0, "#07141d"); bed.addColorStop(1, "#04090d"); draw.fillStyle = bed; draw.fillRect(0, 0, width, height); const pit: Box = { x: phone ? 20 : width * 0.12, y: top + 10, width: phone ? width - 40 : width * 0.76, height: bottom - top - 56 }, steady = Math.abs(river.steady);
    if (now.dropped < TIMES + 90) { now.fell += passed; now.dropped = quiet ? TIMES + 90 : Math.min(TIMES + 90, 700 * Math.max(0, now.fell - 0.2) ** 1.6); moving = true; if (now.dropped >= TIMES + 90) setLuck("done"); }
    draw.fillStyle = "#3d2c1c"; draw.fillRect(pit.x, pit.y + pit.height, pit.width, 5); paintPile(draw, pit, wrong, now.dropped, [148, 196, 214]); write(draw, "No change", pit.x, pit.y + pit.height + 26, { size: 15 }); write(draw, "Steady change every year", pit.x + pit.width, pit.y + pit.height + 26, { size: 15, align: "right" });
    if (now.dropped >= TIMES + 90) { const at = pit.x + steady * pit.width, up = pit.y + pit.height * 0.13, far = steady > 0.6; draw.strokeStyle = "#ffdf9a"; draw.lineWidth = 4; draw.shadowColor = "rgba(255, 210, 130, .8)"; draw.shadowBlur = 14; draw.beginPath(); draw.moveTo(at, up); draw.lineTo(at, pit.y + pit.height); draw.stroke(); draw.shadowBlur = 0; write(draw, "The real years", at + (far ? 8 : -8), up - 10, { size: 18, weight: 700, color: "#ffe9b8", align: far ? "right" : "left" }); }
    place(board2.current, { x: 0, y: 0, width: 0, height: 0 }); return moving;
  });

  const hold = (next: string, rows: Flow) => { Object.assign(hand.current, { at: 0, known: 0, dropped: 0, fell: 0 }); setId(next); setFlow(rows); setGuess(FLAT); setDrawn(false); setPhase("guess"); setLuck(""); setNote(""); setChoosing(false); };
  const pick = (next: string) => { if (next === FILE.first.id) { hold(next, FILE.first.years); return; } allFlows().then(flows => hold(next, flows[next])).catch(() => { setChoosing(false); setNote("The other rivers could not be loaded. Try again in a moment."); }); };
  useEffect(() => { if (!start || known(start) === FILE.first.id) return; let gone = false; allFlows().then(flows => { if (!gone) hold(start, flows[start]); }).catch(() => { if (!gone) setNote("That river could not be loaded, so this is the Arkansas River."); }); return () => { gone = true; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps -- only the address it was opened with

  const run = () => { Object.assign(hand.current, { at: 0, known: 0, seconds: 0 }); setDrawn(true); setYear(span[0]); setPhase("run"); history.replaceState(null, "", `${location.pathname}?tool=river&gauge=${id}`); wake(); };
  // A finger draws the whole stretch it passes over, however fast it moves.
  const sketch = (event: React.PointerEvent) => {
    // A finger rarely reaches the very edge, so close to it counts as the first or last year.
    if (phase !== "guess" || (event.type === "pointermove" && !event.buttons)) return; const box = event.currentTarget.getBoundingClientRect(), x = event.clientX - box.left, at = x < 14 ? 0 : x > box.width - 14 ? POINTS - 1 : Math.round(x / box.width * (POINTS - 1)), high = Math.max(0, Math.min(1, 1 - (event.clientY - box.top) / box.height)); if (event.type === "pointerdown") { event.currentTarget.setPointerCapture(event.pointerId); hand.current.last = null; }
    const [from, was] = hand.current.last ?? [at, high]; hand.current.last = [at, high]; setDrawn(true); setGuess(old => old.map((value, i) => { if (i >= Math.min(from, at) && i <= Math.max(from, at)) return from === at ? high : was + (high - was) * (i - from) / (at - from); return !drawn && from === at ? value + (high - value) * Math.exp(-(((i - at) / 6) ** 2)) : value; }));
  };
  const nudge = (knob: number) => (event: React.KeyboardEvent) => { const by = { ArrowUp: 0.03, ArrowRight: 0.03, ArrowDown: -0.03, ArrowLeft: -0.03, PageUp: 0.15, PageDown: -0.15 }[event.key]; if (!by || phase !== "guess") return; event.preventDefault(); setDrawn(true); setGuess(old => old.map((value, i) => Math.max(0, Math.min(1, value + by * Math.max(0, 1 - Math.abs(i - KNOBS[knob]) / 12))))); };

  const name = `${gauge.river} ${gauge.where}`, beaten = wrong.filter(value => value >= Math.abs(river.steady)).length, isFirst = id === FILE.first.id, wrote = (i: number) => cfs(guess[i] * river.top);
  const heading = phase === "guess" ? `How has ${/River$/.test(gauge.river) ? "the " : ""}${gauge.river} changed?` : phase === "run" ? String(year || span[0]) : luck ? luck === "drop" ? "Could it be luck?" : beaten / TIMES < 0.05 && said.clear ? beaten ? "Luck rarely does that" : "Luck never got that far" : "Luck could do that" : said.title;
  const caption = phase === "guess" ? `The gauge ${gauge.where}, ${span[0]} to ${span[1]}. Draw the line you expect, then let the water in.` : phase === "run" ? name : luck ? luck === "drop" ? "Dealing the years out in the wrong order, over and over." : `We dealt the years into the wrong order ${TIMES.toLocaleString("en-US")} times. ${beaten ? `${beaten.toLocaleString("en-US")} of them` : "None of them"} changed as steadily as the real ones.` : said.words;
  const then = poolTime(river.then.usual), late = poolTime(river.now.usual);

  return <div className={`${styles.tool} ${own.river}`} data-seen={phase}>
    <canvas ref={board} className={styles.picture} aria-hidden="true" />
    <header ref={head} className={styles.head}><h1>{heading}</h1><p role="status">{caption}</p></header>
    <div ref={board2} className={`${styles.grip} ${own.sketch}`} data-still={phase !== "guess"} role="group" aria-label="My guess: the river's flow through the years" onPointerDown={sketch} onPointerMove={sketch}>{phase === "guess" && KNOBS.map((at, knob) => <span key={at} role="slider" tabIndex={0} aria-orientation="vertical" aria-label={`My guess for ${Math.round(span[0] + (span[1] - span[0]) * at / (POINTS - 1))}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(guess[at] * 100)} aria-valuetext={`${wrote(at)} cubic feet a second`} style={{ left: `${at / (POINTS - 1) * 100}%`, bottom: `${guess[at] * 100}%` }} onKeyDown={nudge(knob)} />)}</div>
    <div ref={foot} className={styles.foot}>
      {note && <p className={own.note} role="status">{note}</p>}
      <div className={styles.buttons}>
        {phase === "guess" && <button type="button" className={styles.main} onClick={run}>Let the water in</button>}
        {phase === "run" && <button type="button" onClick={() => { hand.current.at = 1; wake(); }}>Show all of it</button>}
        {phase === "know" && !luck && <button type="button" className={styles.ask} onClick={() => { Object.assign(hand.current, { dropped: isQuiet() ? TIMES + 90 : 0, fell: 0 }); setLuck(isQuiet() ? "done" : "drop"); }}>Could it be luck?</button>}
        {luck && <button type="button" onClick={() => setLuck("")}>Back to the river</button>}
        {phase !== "run" && <button type="button" onClick={() => setChoosing(true)}>{phase === "know" ? "Try a river near you" : "Another river"}</button>}
        {phase === "know" && <button type="button" style={next ? undefined : { visibility: "hidden" }} onClick={() => next && onNext(next.to)}>{next?.words ?? "Next"}</button>}
      </div>
      {phase === "know" && <Know sure={isFirst ? <>The usual flow once filled an Olympic pool in {then}. Now it would take {late}. The Kansas Geological Survey puts most of the drop on <a href="https://www.kgs.ku.edu/Hydro/UARC/background.html">water used upstream in Colorado</a>.</> : <>{then === "never" ? "The usual flow then was zero." : `The usual flow once filled an Olympic pool in ${then}.`} {late === "never" ? "Now the usual year is dry." : late === then ? "It still does." : `Now it takes ${late}.`} Dams, wells and canals change rivers as well as weather, and this gauge can&rsquo;t say which.</>}
        take={{ fact: riverFact(gauge, river, said.clear, reach), state: { tool: "river", gauge: id }, file: `river-flow-${id}`, table: () => riverTable(FILE, gauge, flow, river), art: draw => { paintRiver(draw, { width: 1200, height: 700 }, { x: 120, y: 70, width: 1020, height: 520 }, { flow, river, span, guess, upTo: span[1], known: 1, drawn: true, quiet: true, seconds: 0, phone: false }); draw.fillStyle = "#0a0806"; draw.fillRect(0, 690, 1200, 510); return { x: 60, y: 765, width: 1080, size: 0.96 }; } }}>
        <p>Each year&rsquo;s water is the average flow for a water year, October to September, at gauge {id} in {gauge.county} County: {flow.length} complete years. A year that wasn&rsquo;t fully recorded is hatched or left out, never drawn as dry. {river.dry ? `${river.dry} recorded years averaged zero.` : ""} {river.most[1] > river.top ? `${river.most[0]} ran off the top of the board, so its number is written there.` : ""}</p>
        <p>We compared the middle year {river.then.name.startsWith("before") ? river.then.name : `from ${river.then.name}`} with the middle year {river.now.name.startsWith("since") ? river.now.name : `from ${river.now.name}`}, because one flood can&rsquo;t move a middle.</p>
        <p>For luck, we ask how steadily flow climbs or falls with the years: 0 is not at all, 1 is every year. This river scores {Math.abs(river.steady).toFixed(2)}. Wet years come in runs, so we deal the years in runs of five, {TIMES.toLocaleString("en-US")} times. Luck passes {reach.toFixed(2)} one time in 20, {asked.length > 1 ? `after the ${asked.length} rivers you have tried. Each new river gives luck another chance, so that line moves up.` : "and that line moves up with every river you try."}</p>
        <p>Source: <a href="https://waterdata.usgs.gov/">USGS National Water Information System</a>, public domain. The full lab: <a href="/labs/river-flow">River flow</a>. All the rows: <a href="/datasets">Datasets</a>.</p>
      </Know>}
    </div>
    {choosing && <Suspense fallback={null}><RiverMap gauges={FILE.gauges} held={id} onPick={pick} onClose={() => setChoosing(false)} /></Suspense>}
  </div>;
}
