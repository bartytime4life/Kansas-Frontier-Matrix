"use client";

// The Microscope. Pick a depth in a tube of mud, chalk in how much of its pollen is grass, then count the real grains one at
// a time and watch the share jump about before it settles. Counting them 200 times over shows how many are enough.
import { useMemo, useRef, useState } from "react";
import core from "./microscope.generated.json";
import { CLOSE, countAgain, COUNTS, deal, FIRST_DEPTH, grassShare, levelAt, mudRange, sharesAlong, total, type CoreFile } from "./microscope-model";
import { depthY, KIND_COLORS, paintCore, paintCount, paintLens, TALL } from "./microscope-paint";
import { near, isQuiet, place, useStage, type Box } from "./stage";
import { microscopeFact, microscopeTable } from "./tool-facts";
import { Know } from "./tool-foot";
import type { Goal } from "./next-step";
import styles from "./tool.module.css";
import own from "./microscope.module.css";

const FILE = core as unknown as CoreFile, STOPS = [10, 25, 50, 100, 200, 1000], NAMES = ["Grass", "Trees, shrubs", "Sagebrush", "Other plants"];
function setUp(depth: number, turn: number) { const level = levelAt(FILE, depth)!, order = deal(level, turn); return { level, order, along: sharesAlong(order), n: total(level), end: grassShare(level), trust: countAgain(level) }; }
export type MicroscopeStart = { depth: number; deal: number };

export function Microscope({ start, onNext }: { start: MicroscopeStart | null; onNext: (goal: Goal) => void }) {
  const [depth, setDepth] = useState(start && levelAt(FILE, start.depth) ? start.depth : FIRST_DEPTH), [turn, setTurn] = useState(start?.deal ?? 1), [guess, setGuess] = useState(45), [touched, setTouched] = useState(false), [seen, setSeen] = useState(0), [crowd, setCrowd] = useState(false), [ready, setReady] = useState(false);
  const { level, order, along, n, end, trust } = useMemo(() => setUp(depth, turn), [depth, turn]), done = seen >= n;
  const motion = useRef({ out: 0, glide: 0, held: false, speed: 0, goal: 0, crowd: 0, chart: { x: 0, y: 0, width: 1, height: 1 } as Box, tube: { x: 0, y: 0, width: 1, height: 1 } as Box }), chart = useRef<HTMLDivElement>(null), tube = useRef<HTMLDivElement>(null), lens = useRef<HTMLButtonElement>(null);

  const { board, head, foot, wake } = useStage((draw, { width, height, top, bottom, phone }, passed, quiet) => {
    const hand = motion.current, room = bottom - top, short = height < 560; let moving = false;
    const glow = draw.createRadialGradient(width * 0.4, height * 0.45, 0, width * 0.4, height * 0.45, Math.max(width, height) * 0.7); glow.addColorStop(0, "#241b11"); glow.addColorStop(1, "#090705"); draw.fillStyle = glow; draw.fillRect(0, 0, width, height);
    // Holding counts slowly at first, one grain at a time, then faster.
    if (hand.held && hand.goal < n) { hand.speed = Math.min(75, hand.speed + passed * (hand.speed < 6 ? 1.6 : 17)); hand.goal = Math.min(n, hand.goal + hand.speed * passed); } if (hand.held) moving = true;
    const next = hand.held ? hand.goal : near(hand.glide, hand.goal, 9, passed, quiet); if (next !== hand.glide) { hand.glide = next; moving = true; } const now = Math.min(n, Math.round(hand.glide - 0.001 + 0.0005)); if (now !== seen) setSeen(now);
    if (crowd && hand.crowd < COUNTS) { hand.crowd = quiet ? COUNTS : Math.min(COUNTS, hand.crowd + passed * 95); moving = true; if (hand.crowd >= COUNTS) setReady(true); }
    const tubeWide = phone ? 30 : 46, tubeBox = { x: phone ? 14 : Math.max(26, width * 0.05), y: top + 14, width: tubeWide, height: room - 22 }; hand.tube = tubeBox;
    const out = near(hand.out, now >= n ? 1 : 0, 3.2, passed, quiet); if (out !== hand.out) { hand.out = out; moving = true; }
    let glass, chartBox: Box; if (phone && !short) { const radius = Math.max(16, Math.min((width - 118) / 2, (room - 40) * 0.29)); glass = { x: 88 + (width - 102) / 2, y: top + radius + 20, radius }; const from = glass.y + radius + 40; tubeBox.height = radius * 2 + 26; chartBox = { x: 56, y: from, width: width - 74, height: Math.max(70, bottom - 30 - from) };
      // On a phone the answer needs its room: the lens moves beside the chart when the count is done.
      if (now >= n) { const small = Math.max(16, Math.min(62, (width - 230) / 2, room / 2 - 22)), left = 58; tubeBox.height = room - 22; glass = { x: left + small + 13, y: top + room / 2, radius: small }; const start = left + small * 2 + 72; chartBox = { x: start, y: top + 18, width: width - start - 14, height: room - 52 }; } }
    else { const radius = Math.max(16, Math.min(room / 2 - 26, width * 0.18)), left = tubeBox.x + tubeWide + (short ? 72 : 130); glass = { x: left + radius, y: top + room / 2 + 2, radius }; const from = left + radius * 2 + Math.max(64, width * 0.06); chartBox = { x: from, y: top + 34, width: width - from - Math.max(28, width * 0.05), height: room - 82 }; } hand.chart = chartBox;
    paintCore(draw, FILE, tubeBox, depth, phone || short, !(phone && !short && now >= n)); paintLens(draw, glass, order, hand.glide, out); paintCount(draw, chartBox, { along, seen: now, guess, touched, crowd: crowd ? trust.runs : [], crowdShown: hand.crowd, trust: trust.grains, end: now >= n ? end : null });
    place(tube.current, { ...tubeBox, x: tubeBox.x - 8, width: tubeWide + 16 }); place(chart.current, chartBox); place(lens.current, { x: glass.x - glass.radius, y: glass.y - glass.radius, width: glass.radius * 2, height: glass.radius * 2 }); return moving;
  });

  const reset = () => { Object.assign(motion.current, { glide: 0, goal: 0, held: false, speed: 0, crowd: 0 }); setSeen(0); setCrowd(false); setReady(false); };
  const pick = (next: number) => { if (next === depth) return; reset(); setDepth(next); history.replaceState(null, "", `${location.pathname}?tool=microscope&depth=${next}&deal=${turn}`); };
  const count = (many: number) => { const hand = motion.current; hand.goal = Math.min(n, Math.round(Math.max(hand.goal, seen) + many)); setTouched(true); wake(); };
  const hold = (on: boolean) => { const hand = motion.current; if (on === hand.held || (on && done)) return; if (on && isQuiet()) { count(STOPS.find(stop => stop > seen)! - seen); return; } hand.held = on; if (on) { hand.speed = 1.5; hand.goal = Math.min(n, Math.floor(hand.glide) + 1); setTouched(true); } else hand.goal = Math.min(n, Math.ceil(hand.glide)); wake(); };
  const drag = (event: React.PointerEvent) => { if (seen || (event.type === "pointermove" && !event.buttons)) return; const { chart: box } = motion.current, at = event.clientY - event.currentTarget.getBoundingClientRect().top; if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId); setTouched(true); setGuess(Math.max(0, Math.min(TALL, Math.round((1 - at / box.height) * TALL)))); };
  const core2 = (event: React.PointerEvent) => { if (event.type === "pointermove" && !event.buttons) return; if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId); const at = event.clientY - event.currentTarget.getBoundingClientRect().top + motion.current.tube.y; pick(FILE.levels.reduce((best, item) => Math.abs(depthY(FILE, motion.current.tube, item[0]) - at) < Math.abs(depthY(FILE, motion.current.tube, best) - at) ? item[0] : best, FILE.levels[0][0])); };
  const arrows = (event: React.KeyboardEvent) => { const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[event.key]; if (!by) return 0; event.preventDefault(); return by; };

  const meters = `${(depth / 100).toFixed(1)} meters`, early = Math.round(along[Math.min(9, n - 1)]), [low, high] = mudRange(level), kinds = [0, 1, 2, 3].map(kind => { let sum = 0; for (let i = 0; i < seen; i++) if (order[i] === kind) sum++; return sum; });
  const settled = useMemo(() => { let last = 0; along.forEach((share, i) => { if (Math.abs(share - end) > CLOSE) last = i + 1; }); return last + 1; }, [along, end]);
  const heading = !seen ? "How much of this old pollen is grass?" : crowd && ready ? `Count ${trust.grains} before you trust it` : done ? Math.abs(early - end) > CLOSE ? "The first ten grains misled you" : `Grass settled at ${Math.round(end)}%` : `${seen} ${seen === 1 ? "grain" : "grains"}, ${Math.round(along[seen - 1])}% grass`;
  const caption = !seen ? `Real grains, from mud ${meters} under Cheyenne Bottoms. Drag the chalk line to your guess, then count.` : crowd ? ready ? `These are ${COUNTS} counts of the same ${n} grains, each in its own order. From ${trust.grains} on, 19 in 20 stay within ${CLOSE} points.` : `Counting the same ${n} grains again and again, each time in a new order.` : done ? `The first 10 said ${early}%. All ${n} say ${Math.round(end)}%. This count stayed within ${CLOSE} points only after ${settled}.` : seen < 30 ? "Each grain moves it a lot. Keep counting." : "It is settling. Each new grain moves it less.";

  return <div className={`${styles.tool} ${own.microscope}`} data-seen={seen}>
    <canvas ref={board} className={styles.picture} aria-hidden="true" />
    <header ref={head} className={styles.head}><h1>{heading}</h1><p role="status">{caption}</p></header>
    <div ref={tube} className={styles.grip} role="slider" tabIndex={0} aria-label="Depth in the mud" aria-orientation="vertical" aria-valuemin={FILE.levels[0][0]} aria-valuemax={FILE.levels.at(-1)![0]} aria-valuenow={depth} aria-valuetext={`${meters} down, ${n} grains`} onPointerDown={core2} onPointerMove={core2} onKeyDown={event => { const by = arrows(event), at = FILE.levels.indexOf(level); if (by) pick(FILE.levels[Math.max(0, Math.min(FILE.levels.length - 1, at - by))][0]); }} />
    <button ref={lens} type="button" className={own.lens} tabIndex={-1} aria-hidden="true" onClick={() => count(1)} />
    <div ref={chart} className={styles.grip} data-still={seen > 0} role="slider" tabIndex={seen ? -1 : 0} aria-label="My guess: percent of grains that are grass" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={TALL} aria-valuenow={guess} aria-valuetext={`${guess} percent`} aria-disabled={seen > 0} onPointerDown={drag} onPointerMove={drag} onKeyDown={event => { const by = arrows(event); if (by && !seen) { setTouched(true); setGuess(Math.max(0, Math.min(TALL, guess + by))); } }} />
    <div ref={foot} className={styles.foot}>
      <ul className={own.kinds} aria-label="Kinds of grain counted so far">{NAMES.map((name, kind) => <li key={name}><i style={{ background: KIND_COLORS[kind] }} />{name}{seen > 0 && <b>{kinds[kind]}</b>}</li>)}</ul>
      <div className={styles.buttons}>
        {!done && <button type="button" className={styles.main} onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); hold(true); }} onPointerUp={() => hold(false)} onPointerCancel={() => hold(false)} onContextMenu={event => event.preventDefault()} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); if (!event.repeat) hold(true); } }} onKeyUp={event => { if (event.key === "Enter" || event.key === " ") hold(false); }} onBlur={() => hold(false)} onClick={event => { if (event.detail === 0 && !motion.current.held) count(1); }}>Hold to count</button>}
        {!done && seen > 0 && <button type="button" onClick={() => count(n)}>Count the rest</button>}
        {done && !crowd && <button type="button" className={styles.main} onClick={() => { setCrowd(true); wake(); }}>Count them {COUNTS} times</button>}
        {done && <button type="button" onClick={() => { reset(); setTurn(turn + 1); history.replaceState(null, "", `${location.pathname}?tool=microscope&depth=${depth}&deal=${turn + 1}`); }}>Count again</button>}
        {done && <button type="button" onClick={() => onNext({ tool: "drill", at: "-98.65,38.47" })}>Next: drill where this mud lay</button>}
      </div>
      {done && <Know sure={<>The mud holds far more pollen than these {n} grains, so its own share could be {low} to {high} percent. Pollen in mud is not a map of what grew: some plants shed much more than others.</>}
        take={{ fact: microscopeFact(level, trust), state: { tool: "microscope", depth, deal: turn }, file: `cheyenne-bottoms-pollen-${depth}cm`, table: () => microscopeTable(FILE, level, order), art: draw => { draw.fillStyle = "#17110b"; draw.fillRect(0, 0, 1200, 1200); paintLens(draw, { x: 300, y: 345, radius: 235 }, order, n, 1); paintCount(draw, { x: 660, y: 110, width: 470, height: 450 }, { along, seen: n, guess, touched: true, crowd: [], crowdShown: 0, trust: 0, end }); return { x: 60, y: 745, width: 1080, size: 1 }; } }}>
        <p>Each mark on the tube is one of 100 levels of mud from Cheyenne Bottoms, 2.2 to 19.2 meters down. A scientist counted 26 to 500 grains at each one and sorted them. The four groups here are the ones in the file. When the count is done, the lens shows every grain at once, sorted by kind, so each slice is that kind&rsquo;s share. The denominator is every tree, shrub and herb grain; spores and water plants are left out.</p>
        <p>How many grains there were of each kind is the record. The order you meet them in is dealt at random, because the file doesn&rsquo;t say. The grains you see are drawings of each kind&rsquo;s usual shape, not photos.</p>
        <p>To find how many are enough, we dealt the same grains {COUNTS} times and noted when each count came within {CLOSE} points of the full count for good. The jagged line in the tube, at 5.9 meters, is a gap where time is missing, so depths on each side can&rsquo;t be joined. The ages in the file aren&rsquo;t calendar dates, so none are shown.</p>
        <p>Counts: <a href={FILE.source.doi}>G. G. Fredlund, 1995</a>, kept by the <a href={FILE.source.url}>North American Pollen Database at NOAA</a>. The full lab: <a href="/labs/pollen-core">Cheyenne Bottoms pollen</a>.</p>
      </Know>}
    </div>
  </div>;
}
