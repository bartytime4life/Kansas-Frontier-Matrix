"use client";

// The Loom, the lab's open bench. Choose a place and two things, guess whether they move together, and weave: one thread for
// every year on record. Threads side by side rise together, an hourglass means opposite, a tangle means no link.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import data from "./loom.generated.json";
import { labSearch } from "./lab-state.mjs";
import { apart, THINGS } from "./loom-things.mjs";
import { findingOf, hasBoth, isRecorded, reachFor, RUNS, thingOf, TIMES, told, weave, when, whyNot, wrongWeaves, type Guess, type Place, type Thing, type Thread } from "./loom-model";
import { along, CHALKED, paintLoom } from "./loom-paint";
import { isQuiet, paintPile, place as lay, useStage, write, type Box } from "./stage";
import { loomFact, loomTable } from "./loom-facts";
import { Know } from "./tool-foot";
import styles from "./tool.module.css";
import { afterWeave, type Goal } from "./next-step";
import own from "./loom.module.css";

type Pair = Readonly<{ place: string; a: string; b: string }>;
export type LoomFile = Readonly<{ folder: string; places: readonly (readonly [string, string, string])[]; first: Place & { id: string } }>;
const FILE = data as unknown as LoomFile, FIRST: Pair = { place: FILE.first.id, a: "heat-summer", b: "corn" }, LONG = 3.6, TAIL = 14, NOTHING: Box = { x: 0, y: 0, width: 0, height: 0 };
const GUESSES: readonly (readonly [Guess, string])[] = [["together", "Rise together"], ["opposite", "One up, one down"], ["none", "No link"]], SAID: Readonly<Record<Guess, string>> = { together: "that they rise together", opposite: "one up, one down", none: "no link" };
const LoomMap = lazy(() => import("./loom-map").then(module => ({ default: module.LoomMap }))), LoomTowns = lazy(() => import("./loom-towns").then(module => ({ default: module.LoomTowns }))), LoomList = lazy(() => import("./loom-list").then(module => ({ default: module.LoomList })));
const kept = new Map<string, Promise<Place>>([[FILE.first.id, Promise.resolve(FILE.first)]]);
function recordsOf(id: string) { const had = kept.get(id); if (had) return had; const asked = fetch(`${FILE.folder}/${id}.json`).then(response => { if (!response.ok) throw new Error("No records"); return response.json() as Promise<Place>; }).catch(error => { kept.delete(id); throw error; }); kept.set(id, asked); return asked; }
const bits = (id: string) => FILE.places.find(item => item[0] === id)![2], keyOf = ({ place, a, b }: Pair) => `${place} ${[a, b].sort().join(" ")}`;
const fits = (pair: Pair) => { const [a, b] = [thingOf(pair.a), thingOf(pair.b)]; return Boolean(a && b && FILE.places.some(item => item[0] === pair.place) && apart(a, b) && hasBoth(bits(pair.place), a.id, b.id)); };
/** Keeps as much of a choice as the place allows. */
function mend(pair: Pair, keep: "a" | "b" = "a"): Pair {
  const here = bits(pair.place), held = keep === "a" ? pair.a : pair.b, first = isRecorded(here, held) ? held : THINGS.find(thing => isRecorded(here, thing.id))!.id, wanted = keep === "a" ? pair.b : pair.a, open = THINGS.filter(thing => !whyNot(here, thingOf(first)!, thing)), other = (open.find(thing => thing.id === wanted) ?? open.find(thing => ["corn", "wheat", "m-rain", "rain-year"].includes(thing.id)) ?? open[0]).id;
  return keep === "a" ? { place: pair.place, a: first, b: other } : { place: pair.place, a: other, b: first };
}
const GROUPS = [...new Set(THINGS.map(thing => thing.group))].map(group => ({ group, things: THINGS.filter(thing => thing.group === group) }));

/** The bench, or the spool that won't weave. The pair and the count of tests are kept while a visitor looks at the towns. */
export function Loom({ start, onNext }: { start: Pair | "towns" | null; onNext: (goal: Goal) => void }) {
  const [towns, setTowns] = useState(start === "towns"), [from, setFrom] = useState(start === "towns" ? null : start), [tried, setTried] = useState<readonly string[]>([]);
  return towns ? <Suspense fallback={null}><LoomTowns onBack={() => setTowns(false)} /></Suspense> : <Bench start={from} tried={tried} onTried={key => { if (!tried.includes(key)) setTried([...tried, key]); }} onTowns={pair => { setFrom(pair); setTowns(true); }} onNext={onNext} />;
}
function Bench({ start, tried, onTried, onTowns, onNext }: { start: Pair | null; tried: readonly string[]; onTried: (key: string) => void; onTowns: (pair: Pair) => void; onNext: (goal: Goal) => void }) {
  const [pair, setPair] = useState<Pair>(FIRST), [here, setHere] = useState<Place>(FILE.first), [guess, setGuess] = useState<Guess | null>(null), [phase, setPhase] = useState<"guess" | "weave" | "know">("guess"), [luck, setLuck] = useState<"" | "drop" | "done">(""), [spot, setSpot] = useState<Thread | null>(null), [open, setOpen] = useState<"" | "map" | "list">(""), [note, setNote] = useState("");
  const a = thingOf(pair.a)!, b = thingOf(pair.b)!, woven = useMemo(() => weave(here, pair.a, pair.b)!, [here, pair]), wrong = useMemo(() => phase === "know" ? wrongWeaves(woven, a.clock) : [], [woven, phase, a]), reach = wrong.length ? reachFor(wrong, Math.max(1, tried.length)) : 1, found = findingOf(woven, a, b, reach);
  const asked = useRef(0), hand = useRef({ woven: 0, dropped: 0, fell: 0, box: NOTHING }), grip = useRef<HTMLDivElement>(null), { threads, match } = woven, count = threads.length;

  const { board, head, foot, wake } = useStage((draw, { width, height, top, bottom, phone }, passed, quiet) => {
    const now = hand.current, short = height < 560; let moving = false;
    if (luck) {
      draw.fillStyle = "#0e0a14"; draw.fillRect(0, 0, width, height); const pit: Box = { x: phone ? 20 : width * 0.12, y: top + 10, width: phone ? width - 40 : width * 0.76, height: Math.max(50, bottom - top - 56) }, size = Math.abs(match);
      if (now.dropped < TIMES + 90) { now.fell += passed; now.dropped = quiet ? TIMES + 90 : Math.min(TIMES + 90, 700 * Math.max(0, now.fell - 0.2) ** 1.6); moving = true; if (now.dropped >= TIMES + 90) setLuck("done"); }
      draw.fillStyle = "#7a5333"; draw.fillRect(pit.x, pit.y + pit.height, pit.width, 5); paintPile(draw, pit, wrong, now.dropped, [214, 170, 205]); write(draw, "A tangle", pit.x, pit.y + pit.height + 26, { size: 15 }); write(draw, "A perfect weave", pit.x + pit.width, pit.y + pit.height + 26, { size: 15, align: "right" });
      if (now.dropped >= TIMES + 90) { const at = pit.x + size * pit.width, up = pit.y + pit.height * 0.13, far = size > 0.6; draw.strokeStyle = "#ffdf9a"; draw.lineWidth = 4; draw.shadowColor = "rgba(255, 210, 130, .8)"; draw.shadowBlur = 14; draw.beginPath(); draw.moveTo(at, up); draw.lineTo(at, pit.y + pit.height); draw.stroke(); draw.shadowBlur = 0; write(draw, `The real ${a.clock}s`, at + (far ? 8 : -8), up - 10, { size: 18, weight: 700, color: "#ffe9b8", align: far || size < 0.2 ? far ? "right" : "left" : "left" }); }
      lay(grip.current, NOTHING); return moving;
    }
    const wide = Math.min(width - (phone ? 48 : 150), 980), above = short ? 38 : phone ? 48 : 54, below = short ? 36 : phone ? 44 : 52, box: Box = { x: (width - wide) / 2, y: top + above, width: wide, height: Math.max(50, bottom - top - above - below) }; now.box = box; lay(grip.current, box);
    if (phase === "weave") { moving = true; now.woven = quiet ? count + TAIL : Math.min(count + TAIL, now.woven + passed * (count + TAIL) / LONG); if (now.woven >= count + TAIL) { setPhase("know"); onTried(keyOf(pair)); } }
    paintLoom(draw, { width, height }, box, { threads, woven: phase === "guess" ? 0 : phase === "know" ? count + TAIL : now.woven, guess, names: [a.short, b.short], waiting: phase === "guess", spot: phase === "know" ? spot : null, phone: phone || short });
    if (phase === "weave" && !quiet) { const at = threads[Math.min(count - 1, Math.floor(now.woven))].at; write(draw, when(a.clock, at), width / 2, box.y + box.height + (phone || short ? 26 : 36), { size: phone || short ? 16 : 20, weight: 700, color: "#fff3de", align: "center", back: "#0e0a14" }); }
    if (phase === "know" && spot) { const text = `${when(a.clock, spot.at)}: ${told(a, spot.a)}, ${told(b, spot.b)}`; write(draw, text, width / 2, box.y + 20, { size: phone ? 14 : 17, weight: 600, color: "#fff6e6", align: "center", back: "rgba(14, 10, 20, .92)" }); }
    return moving;
  });

  const set = (next: Pair, records: Place) => { Object.assign(hand.current, { woven: 0, dropped: 0, fell: 0 }); setPair(next); setHere(records); setGuess(null); setPhase("guess"); setLuck(""); setSpot(null); setNote(""); setOpen(""); };
  // Only the latest choice counts: a slow answer for an earlier place never replaces a newer one.
  const hold = (next: Pair) => { const turn = ++asked.current; if (next.place === pair.place) { set(next, here); return; } recordsOf(next.place).then(records => { if (turn === asked.current) set(next, records); }).catch(() => { if (turn !== asked.current) return; setOpen(""); setNote("That place’s records could not be loaded. Try again in a moment."); }); };
  useEffect(() => { if (!start || !fits(start)) return; let gone = false; const turn = ++asked.current, late = () => gone || turn !== asked.current; recordsOf(start.place).then(records => { if (!late()) set(start, records); }).catch(() => { if (!late()) setNote("Those records could not be loaded, so this is Osage County."); }); return () => { gone = true; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps -- only the address it was opened with

  const weaveIt = () => { asked.current++; hand.current.woven = 0; setPhase("weave"); history.replaceState(null, "", `${location.pathname}${labSearch({ tool: "loom", ...pair })}`); wake(); };
  const choose = (side: "a" | "b") => (event: React.ChangeEvent<HTMLSelectElement>) => { const id = event.target.value; if (id === "towns") { onTowns(pair); return; } hold(mend({ ...pair, [side]: id }, side)); };
  const surprise = () => { for (;;) { const roll = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)], next = { place: roll(FILE.places)[0], a: roll(THINGS).id, b: roll(THINGS).id }; if (fits(next) && keyOf(next) !== keyOf(pair)) { hold(next); return; } } };
  const look = (event: React.PointerEvent) => {
    if (phase !== "know" || luck) return; const { box } = hand.current, edge = event.currentTarget.getBoundingClientRect(), x = event.clientX - edge.left + box.x, y = event.clientY - edge.top + box.y; let best: Thread | null = null, close = 26;
    for (const thread of threads) for (let i = 0; i <= 24; i++) { const [px, py] = along(box, thread.aPlace, thread.bPlace, i / 24), away = Math.hypot(px - x, py - y); if (away < close) { close = away; best = thread; } } if (best !== spot) setSpot(best);
  };
  const step = (event: React.KeyboardEvent) => { const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[event.key]; if (!by || phase !== "know") return; event.preventDefault(); const at = spot ? threads.indexOf(spot) : by > 0 ? -1 : count; setSpot(threads[Math.max(0, Math.min(count - 1, at + by))]); };

  const next = afterWeave(a, b, here.name, here.things.river), beaten = wrong.filter(value => value >= Math.abs(match)).length, span = `${when(a.clock, threads[0].at)} to ${when(a.clock, threads[count - 1].at)}`, title = (thing: Thing) => thing.name.charAt(0).toLowerCase() + thing.name.slice(1), rare = beaten / TIMES < 0.05 && found.clear;
  const heading = phase === "guess" ? "Are these two connected?" : phase === "weave" ? `Weaving ${count} ${a.clock}s` : luck ? luck === "drop" ? "Could it be luck?" : rare ? beaten ? "Luck rarely does that" : "Luck never got that far" : "Luck could do that" : found.title;
  const caption = phase === "guess" ? `${here.name}, ${span}. Each thread is one ${a.clock}, set against ${a.clock === "year" ? "the years around it" : "the same month of other years"}.` : phase === "weave" ? `One thread for each ${a.clock} on record.` : luck ? luck === "drop" ? `Dealing the ${a.clock}s out in the wrong order, over and over.` : `We dealt the ${a.clock}s into the wrong order ${TIMES.toLocaleString("en-US")} times. ${beaten ? `${beaten.toLocaleString("en-US")} of them` : "None of them"} matched as well as the real ones.` : `${found.words} ${guess === found.answer ? "You guessed it." : guess ? `You guessed ${SAID[guess]}.` : ""}`;
  const options = (side: "a" | "b") => GROUPS.map(({ group, things }) => <optgroup key={group} label={`${group}, ${things[0].clock === "month" ? "month by month" : "year by year"}`}>{things.map(thing => { const why = side === "a" ? isRecorded(bits(pair.place), thing.id) ? "" : "not enough years here" : whyNot(bits(pair.place), a, thing); return <option key={thing.id} value={thing.id} disabled={Boolean(why) && thing.id !== pair[side]}>{thing.name}{why ? ` (${why})` : ""}</option>; })}{side === "a" && group === "People" && <option value="towns">Town counts (these won’t weave)</option>}</optgroup>);

  return <div className={`${styles.tool} ${own.loom}`} data-seen={phase}>
    <canvas ref={board} className={styles.picture} aria-hidden="true" />
    <header ref={head} className={styles.head}><h1>{heading}</h1><p role="status">{caption}</p></header>
    <div ref={grip} className={`${styles.grip} ${own.grip}`} data-still={phase !== "know" || Boolean(luck)} role="slider" tabIndex={phase === "know" && !luck ? 0 : -1} aria-label={`The threads, one for each ${a.clock}`} aria-valuemin={0} aria-valuemax={count - 1} aria-valuenow={spot ? threads.indexOf(spot) : 0} aria-valuetext={spot ? `${when(a.clock, spot.at)}: ${a.name}, ${told(a, spot.a)}. ${b.name}, ${told(b, spot.b)}.` : "Use the arrow keys to read each one"} aria-disabled={phase !== "know"} onPointerMove={look} onPointerDown={look} onPointerLeave={event => { if (event.pointerType === "mouse") setSpot(null); }} onKeyDown={step} />
    <div ref={foot} className={styles.foot}>
      {note && <p className={own.note} role="status">{note}</p>}
      {phase === "guess" && <div className={own.set}>
        <div className={own.pick}><label>This<select value={pair.a} onChange={choose("a")}>{options("a")}</select></label><label>and this<select value={pair.b} onChange={choose("b")}>{options("b")}</select></label><div><span aria-hidden="true">in</span><button type="button" onClick={() => setOpen("map")}>{here.name === "Kansas" ? "All of Kansas" : here.name}<span className={styles.unseen}>. Choose another place</span></button></div><div className={own.dice}><span aria-hidden="true">or</span><button type="button" onClick={surprise}>Surprise me</button></div></div>
        <fieldset className={own.guesses}><legend className={styles.unseen}>My guess</legend>{GUESSES.map(([id, name]) => <button key={id} type="button" aria-pressed={guess === id} onClick={() => setGuess(id)}><svg viewBox="0 0 74 34" aria-hidden="true">{CHALKED[id].map(([from, to]) => <path key={from} d={`M3 ${31 - from * 28}C32 ${31 - from * 28} 42 ${31 - to * 28} 71 ${31 - to * 28}`} />)}</svg>{name}</button>)}</fieldset>
      </div>}
      <div className={styles.buttons}>
        {phase === "guess" && <button type="button" className={styles.main} disabled={!guess} onClick={weaveIt}>{guess ? "Weave it" : "Guess first"}</button>}
        {phase === "weave" && <button type="button" onClick={() => { hand.current.woven = count + TAIL; wake(); }}>Show all of it</button>}
        {phase === "know" && !luck && <button type="button" className={styles.ask} onClick={() => { Object.assign(hand.current, { dropped: isQuiet() ? TIMES + 90 : 0, fell: 0 }); setLuck(isQuiet() ? "done" : "drop"); }}>Could it be luck?</button>}
        {luck && <button type="button" onClick={() => setLuck("")}>Back to the loom</button>}
        {phase === "know" && <><button type="button" onClick={() => hold(pair)}>Try another pair</button>{!luck && <button type="button" onClick={surprise}>Surprise me</button>}<button type="button" onClick={() => onNext(next.to)}>{next.words}</button></>}
      </div>
      {phase === "know" && <Know sure={found.clear ? <>A link isn&rsquo;t a cause. {a.root.split(" ").includes("rain") || b.root.split(" ").includes("rain") || a.root === "warmth" || b.root === "warmth" ? "Weather may drive the other, or something else may move both." : "Something else, such as the weather, may move both."}{Math.abs(match) < 0.45 ? " And this one is loose: many years go against it." : ""}</> : <>&ldquo;No link&rdquo; is a real answer. In these records, knowing the one tells you little about the other. A small link could still be hiding.</>}
        take={{ fact: loomFact(here, a, b, woven, found, reach, tried.length), state: { tool: "loom", ...pair }, file: `loom-${pair.place}-${pair.a}-${pair.b}`, table: () => loomTable(here, a, b, woven, `${FILE.folder}/${pair.place}.json`), art: draw => { paintLoom(draw, { width: 1200, height: 660 }, { x: 110, y: 100, width: 980, height: 460 }, { threads, woven: count + TAIL, guess, names: [a.short, b.short], spot: null, phone: false }); draw.fillStyle = "#0a0806"; draw.fillRect(0, 640, 1200, 560); return { x: 60, y: 728, width: 1080, size: 0.94 }; } }}>
        <p>{a.name}: {a.how} {here.things[a.id].at ? `Measured at ${here.things[a.id].at}.` : ""} {a.source}. <a href={a.lab}>{a.labName}</a></p>
        <p>{b.name}: {b.how} {here.things[b.id].at ? `Measured at ${here.things[b.id].at}.` : ""} {b.source}. <a href={b.lab}>{b.labName}</a></p>
        <p>There are {count} {a.clock}s with both. {a.clock === "year" ? "Two things that both climb for decades would look linked, so we take the slow change (a quadratic curve) out of each one first." : "Seasons would make almost everything look linked, so each month is set against the same month of the other years."} Then each {a.clock} runs from its place among one thing&rsquo;s lows and highs to its place among the other&rsquo;s. A {a.clock} missing from either record is left out, never counted as zero.</p>
        <p>The match is the rank correlation: 1 is a perfect ladder, &minus;1 a perfect hourglass, 0 a tangle. This one is {match.toFixed(2).replace("-", "−")}. For luck, we deal the {a.clock}s of the second thing into the wrong order {TIMES.toLocaleString("en-US")} times, in runs of {RUNS[a.clock]}, because {a.clock === "year" ? "wet years and dry years" : "wet months and dry months"} come together. Luck passes {reach.toFixed(2)} one time in 20{tried.length > 1 ? `, after the ${tried.length} tests you have run. Each new test gives luck another chance, so that line moves up.` : ". That line moves up with every test you run."}</p>
        <p>{found.top} is the third of {count} {a.clock}s that stood highest above {a.clock === "year" ? "their time’s trend" : "their season’s usual"}. They may not be the highest plain figures, which the download lists beside them. <button type="button" className={own.more} onClick={() => setOpen("list")}>What isn&rsquo;t on the loom, and why</button></p>
      </Know>}
    </div>
    {open === "map" && <Suspense fallback={null}><LoomMap places={FILE.places.map(([id, name, pairs]) => ({ id, name, both: hasBoth(pairs, pair.a, pair.b) }))} held={pair.place} pair={`${title(a)} and ${title(b)}`} onPick={id => hold(mend({ ...pair, place: id }))} onClose={() => setOpen("")} /></Suspense>}
    {open === "list" && <Suspense fallback={null}><LoomList onClose={() => setOpen("")} /></Suspense>}
  </div>;
}
