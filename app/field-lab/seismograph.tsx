"use client";

// The Seismograph. Every recorded Kansas earthquake of magnitude 2.5 or more is a stroke on the paper and a stone in the
// sieve. Guess how many will be left at 3.5, shake, then guess again at 4 and see how fast the big ones run out.
import { useEffect, useMemo, useRef, useState } from "react";
import data from "./seismograph.generated.json";
import { biggest, FIRST_SIZE, missed, NEXT_SIZE, rarity, reaching, type QuakeFile } from "./seismograph-model";
import { paintPaper, paintSieve } from "./seismograph-paint";
import { lift, loosen, makeStones, pileHeight, settle, step, type Stones } from "./seismograph-stones";
import { near, place, useStage, type Box } from "./stage";
import { quakeFact, quakeTable } from "./tool-facts";
import { Know } from "./tool-foot";
import type { Goal } from "./next-step";
import styles from "./tool.module.css";
import own from "./seismograph.module.css";

const FILE = data as unknown as QuakeFile, ALL = FILE.quakes.length, SHAKE = 3.2, MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const when = (date: string) => { const [year, month] = date.split("-").map(Number); return `${MONTHS[month - 1]} ${year}`; };

const TOP = biggest(FILE), tagOf = (rows: QuakeFile["quakes"]) => (at: number) => ({ size: String(rows[at][1]), place: FILE.counties[rows[at][2]], year: rows[at][0].slice(0, 4), top: rows[at] === TOP });

export function Seismograph({ start, onNext }: { start: number | null; onNext: (goal: Goal) => void }) {
  const first = start ?? FIRST_SIZE, [size, setSize] = useState(first), [shaken, setShaken] = useState(FILE.least), /* The smallest size poured into the tray. */ [pour, setPour] = useState(FILE.least), [guess, setGuess] = useState(Math.round(ALL / 2)), [touched, setTouched] = useState(false), [phase, setPhase] = useState<"guess" | "shake" | "know">("guess");
  const poured = useMemo(() => FILE.quakes.filter(quake => quake[1] >= pour), [pour]), had = poured.length, left = useMemo(() => reaching(FILE, size), [size]), top = TOP, grip = useRef<HTMLDivElement>(null);
  const hand = useRef<{ stones: Stones | null; full: number; since: number; from: number; holes: number; spare: number; built: number; pour: number; close: number; tray: Box }>({ stones: null, full: 1, since: 0, from: FILE.least, holes: FILE.least, spare: 0, built: 0, pour: FILE.least, close: 0, tray: { x: 0, y: 0, width: 1, height: 1 } });

  const { board, head, foot, wake } = useStage((draw, { width, height, top: from, bottom, phone }, passed, quiet) => {
    const now = hand.current, short = height < 560, wide = Math.min(width - (phone ? 52 : 150), 980), left2 = (width - wide) / 2, paper: Box = { x: left2 - 13, y: from + 6, width: wide + 26, height: short ? 54 : phone ? 78 : 104 }, sieveTop = paper.y + paper.height + (phone ? 26 : 32), tray: Box = { x: left2, y: sieveTop, width: wide, height: Math.max(60, bottom - (phone ? 26 : 34) - sieveTop) }; now.tray = tray;
    const table = draw.createLinearGradient(0, 0, 0, height); table.addColorStop(0, "#1b242b"); table.addColorStop(0.7, "#0e1418"); table.addColorStop(1, "#080b0d"); draw.fillStyle = table; draw.fillRect(0, 0, width, height);
    // A new shape of tray means a new pile, settled out of sight, with whatever already fell left out.
    if (now.stones && now.pour === pour && now.stones.width === tray.width && Math.abs(tray.height / now.built - 1) < 0.2) lift(now.stones, tray.height); else { now.built = tray.height; now.pour = pour; now.stones = makeStones(poured.map(quake => quake[1]), tray.width, tray.height); settle(now.stones); now.full = pileHeight(now.stones); if (now.holes > pour) { for (let i = 0; i < had; i++) if (now.stones.size[i] < now.holes) now.stones.out[i] = 2; settle(now.stones, 420); } }
    const stones = now.stones; let sway = 0, moving = false;
    if (phase === "shake") {
      moving = true; now.since += quiet ? SHAKE : passed; const part = Math.min(1, now.since / SHAKE), eased = part * part * (3 - 2 * part), swing = Math.sin(Math.min(1, part) * Math.PI) ** 0.6; now.holes = now.from + (size - now.from) * eased; sway = quiet ? 0 : Math.sin(now.since * 21) * swing * (phone ? 5 : 9);
      if (quiet) { for (let i = 0; i < had; i++) if (stones.size[i] < size) stones.out[i] = 2; settle(stones, 700); now.holes = size; setPhase("know"); setShaken(size); }
      else { loosen(stones, now.holes, now.since); now.spare = Math.min(4 / 120, now.spare + passed); const speed = Math.cos(now.since * 21) * swing * (phone ? 105 : 190); while (now.spare > 1 / 120) { step(stones, -speed * 0.55, 1 / 120); now.spare -= 1 / 120; } if (part >= 1) { loosen(stones, size, 9); now.holes = size; if (stones.still > 20 || now.since > SHAKE + 3) { setPhase("know"); setShaken(size); } } }
    } else if (stones.still < 30 && !quiet && now.since) { now.spare = Math.min(4 / 120, now.spare + passed); while (now.spare > 1 / 120) { step(stones, 0, 1 / 120); now.spare -= 1 / 120; } moving = true; }
    const close = near(now.close, phase === "know" ? 1 : 0, 3, passed, quiet); if (close !== now.close) { now.close = close; moving = true; }
    paintSieve(draw, tray, stones, { holes: now.holes, sway, guess: touched || phase === "guess" ? guess : null, high: now.full, all: had, dragging: phase === "guess", close, tag: tagOf(poured) }); paintPaper(draw, FILE, paper, phase === "guess" ? shaken : now.holes, phone);
    place(grip.current, tray); return moving;
  });
  useEffect(() => { if (phase !== "know") return; history.replaceState(null, "", `${location.pathname}?tool=seismograph&size=${size}`); }, [phase, size]);

  const shake = () => { Object.assign(hand.current, { since: 0, from: shaken, spare: 0 }); if (hand.current.stones) hand.current.stones.still = 0; setTouched(true); setPhase("shake"); wake(); };
  const ask = (next: number) => { setSize(next); setPour(shaken); setGuess(Math.round(reaching(FILE, shaken) / 2)); setTouched(false); setPhase("guess"); };
  const over = () => { hand.current.stones = null; hand.current.holes = FILE.least; hand.current.since = 0; hand.current.close = 0; setPour(FILE.least); setShaken(FILE.least); setSize(FIRST_SIZE); setGuess(Math.round(ALL / 2)); setTouched(false); setPhase("guess"); };
  const drag = (event: React.PointerEvent) => { if (phase !== "guess" || (event.type === "pointermove" && !event.buttons)) return; if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId); const { tray, full } = hand.current, at = event.clientY - event.currentTarget.getBoundingClientRect().top; setTouched(true); setGuess(Math.max(0, Math.min(had, Math.round((tray.height - at) / full * had)))); };
  const keys = (event: React.KeyboardEvent) => { const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 50, PageDown: -50 }[event.key]; if (!by || phase !== "guess") return; event.preventDefault(); setTouched(true); setGuess(Math.max(0, Math.min(had, guess + by * (event.shiftKey ? 10 : had > 200 ? 5 : 1)))); };

  const heading = phase === "guess" ? `How many reached magnitude ${size}?` : phase === "shake" ? "Shaking out the small ones" : left / ALL < 0.02 ? `Only ${left} reached ${size}` : left / ALL < 0.15 ? "Nearly all of them were small" : "Most of them were small";
  const caption = phase === "guess" ? had === ALL ? `Each stone is one of ${ALL} Kansas earthquakes of magnitude 2.5 or more. Drag the chalk to where the pile will be, then shake.` : `Now the ${had} that are left fill the sieve. Drag the chalk to where they'll be at ${size}.` : phase === "shake" ? `The holes are opening to ${size}. Everything smaller drops out.` : `${left < ALL * 0.02 ? `That is ${rarity(left, ALL)}` : `${left} of ${ALL} reached ${size}, ${rarity(left, ALL)}`}${left < ALL * 0.02 ? ` of the ${ALL}` : ""}. You guessed ${guess}, ${missed(guess, left)}.`;

  return <div className={`${styles.tool} ${own.seismograph}`} data-seen={phase}>
    <canvas ref={board} className={styles.picture} aria-hidden="true" />
    <header ref={head} className={styles.head}><h1>{heading}</h1><p role="status">{caption}</p></header>
    <div ref={grip} className={`${styles.grip} ${own.grip}`} data-still={phase !== "guess"} role="slider" tabIndex={phase === "guess" ? 0 : -1} aria-label={`My guess: earthquakes that reached ${size}`} aria-orientation="vertical" aria-valuemin={0} aria-valuemax={had} aria-valuenow={guess} aria-valuetext={`${guess} of ${had}`} aria-disabled={phase !== "guess"} onPointerDown={drag} onPointerMove={drag} onKeyDown={keys} />
    <div ref={foot} className={styles.foot}>
      <div className={styles.buttons}>
        {phase !== "know" && <button type="button" className={styles.main} data-busy={phase === "shake"} disabled={phase === "shake"} onClick={shake}>Shake the sieve</button>}
        {phase === "know" && size < NEXT_SIZE && <button type="button" className={styles.main} onClick={() => ask(size < FIRST_SIZE ? FIRST_SIZE : NEXT_SIZE)}>Now guess {size < FIRST_SIZE ? FIRST_SIZE : NEXT_SIZE}</button>}
        {phase === "know" && size >= NEXT_SIZE && <button type="button" onClick={over}>Fill it again</button>}
        {phase === "know" && size >= NEXT_SIZE && <button type="button" className={styles.main} onClick={() => onNext({ county: FILE.counties[top[2]] })}>Next: drill in {FILE.counties[top[2]]} County</button>}
      </div>
      {phase === "know" && <Know sure={size >= NEXT_SIZE ? <>From {ALL} at 2.5, to {reaching(FILE, 3)} at 3, {reaching(FILE, 3.5)} at 3.5 and {reaching(FILE, 4)} at 4. The largest was {top[1]}, in {FILE.counties[top[2]]} County in {when(top[0])}. This counts the past. It can&rsquo;t say when the next one comes.</> : <>Small ones were often missed before 2014, when there were fewer instruments, so nothing under 2.5 is counted.</>}
        take={{ fact: quakeFact(FILE, size, left), state: { tool: "seismograph", size }, file: `kansas-earthquakes-${size}`, table: () => quakeTable(FILE, size), art: draw => { draw.fillStyle = "#121a20"; draw.fillRect(0, 0, 1200, 1200); const tray: Box = { x: 90, y: 262, width: 1020, height: 330 }, pile = makeStones(FILE.quakes.map(quake => quake[1]), tray.width, tray.height); settle(pile, 260); for (let i = 0; i < ALL; i++) if (pile.size[i] < size) pile.out[i] = 2; paintSieve(draw, tray, pile, { holes: size, sway: 0, guess: null, high: 1, all: ALL, dragging: false, close: 1, tag: tagOf(FILE.quakes), print: 1.6 }); paintPaper(draw, FILE, { x: 77, y: 62, width: 1046, height: 140 }, size, false); return { x: 60, y: 745, width: 1080, size: 1 }; } }}>
        <p>The stones are every earthquake of magnitude 2.5 or more that the U.S. Geological Survey lists inside Kansas, from August 1981 to December 2025: {ALL} of them. Mine blasts and collapses are left out. Each stroke on the paper is one of them, at its date and as tall as its magnitude.</p>
        <p>Fewer instruments watched Kansas before 2014, so many small earthquakes were never listed. That is why the paper is nearly empty until then, and why it can&rsquo;t show by itself how much the shaking grew.</p>
        <p>Magnitude is not a plain ruler: one step up means the ground moves ten times as far. The stones are only slightly bigger for bigger earthquakes, so you can count by the height of the pile. When the shaking stops, the view moves in on the stones that are left and sets them out in the order they came. Counts drop quickly from size to size, but not by the same amount each time.</p>
        <p>Source: <a href="https://earthquake.usgs.gov/earthquakes/search/">USGS earthquake catalog</a>, public domain. The full lab: <a href="/labs/earthquakes">Earthquakes</a>. All the rows: <a href="/datasets">Datasets</a>.</p>
      </Know>}
    </div>
  </div>;
}
