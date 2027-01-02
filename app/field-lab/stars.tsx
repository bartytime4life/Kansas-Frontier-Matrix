"use client";

// The Star Count. Guess how many stars you can see inside Orion, go out and count them, and watch the faint ones go out
// until the sky on the screen matches yours. Then the dark sky comes back.
import { useRef, useState } from "react";
import type { Count, PatternId, Star, Window } from "./stars-model";
import { countyTimeZone } from "../county-today";
import catalog from "../night-sky-catalog.json";
import { dayWords, MOST, today, townOf } from "./kit-store";
import { PaperSheet, PlaceList, useKit } from "./kit-parts";
import { starFact, starTable } from "./kit-facts";
import { FAINTEST, insideOf, leanAt, limitOf, middleCount, nextEvening, PATTERNS, starsOf } from "./stars-model";
import { MOST_STARS, paintNight } from "./stars-paint";
import { isQuiet, near, place, useStage } from "./stage";
import type { Goal } from "./next-step";
import { Know } from "./tool-foot";
import styles from "./tool.module.css";
import own from "./kit.module.css";

const ALL = starsOf(catalog), OUT = 4.2, HELD = 2.4, BACK = 2.6, count = (value: number) => `${value} ${value === 1 ? "star" : "stars"}`;
/** Noon today where the town is, whatever zone this device keeps. */
const noonIn = (zone: string, now = Date.now()) => { const part = (ms: number, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, ...options }).format(ms), late = Date.parse(`${part(now, { dateStyle: "short" })}T18:00:00Z`); return late - (Number(part(late, { hour: "2-digit", hourCycle: "h23" })) - 12) * 3_600_000; };

/** The next good evening at a place, and the pattern that is up. */
const plans = new Map<string, Readonly<{ noon: number; evening: Window | null; pattern: PatternId; lon: number; lat: number }>>();
function plan(id: string | null) {
  const { lon, lat, county } = townOf(id) ?? { lon: -98.4, lat: 38.5, county: "20173" }, noon = noonIn(countyTimeZone(county)), key = `${id} ${noon}`, kept = plans.get(key); if (kept) return kept; const evening = nextEvening(Date.now(), noon, lon, lat);
  const made = { noon, evening, pattern: evening?.pattern ?? "orion" as const, lon, lat }; plans.set(key, made); return made;
}
/** The stars inside a pattern, and how it will stand on that evening. */
const views = new Map<string, Readonly<{ inside: Star[]; lean: number }>>();
function viewOf(pattern: PatternId, id: string | null) {
  const { noon, evening, lon, lat } = plan(id), key = `${pattern} ${id} ${noon}`, kept = views.get(key); if (kept) return kept;
  const made = { inside: insideOf(pattern, ALL), lean: evening ? leanAt(pattern, evening.best, lon, lat) : 0 }; views.set(key, made); return made;
}

export function StarCount({ onNext }: { onNext: (goal: Goal) => void }) {
  const { kit, lost, change } = useKit(), saved = kit.stars, held = kit.town, town = townOf(held), { noon, evening, pattern: offered } = plan(held), last = saved.counts.at(-1);
  const [phase, setPhase] = useState<"guess" | "go" | "measure" | "know">(() => saved.out ? "go" : last ? "know" : "guess"), [value, setValue] = useState(saved.guess ?? 15), [example, setExample] = useState(false), [sky, setSky] = useState<"mine" | "dark">("dark"), [asking, setAsking] = useState<"" | "go" | "stay">(""), [done, setDone] = useState(false), [day, setDay] = useState(today), [counted, setCounted] = useState<PatternId>(offered);
  // Coming back in, the stars are the ones they went out to count, even if another pattern is up by now.
  const pattern = phase === "measure" ? counted : phase === "know" && !example && last ? last.pattern : offered, { name, inside: within, find } = PATTERNS[pattern], { inside, lean } = viewOf(pattern, held), counts = saved.counts.filter(item => item.pattern === pattern);
  const seen = example ? 8 : counts.length ? middleCount(counts) : 0, limit = limitOf(inside, seen), missing = Math.max(0, inside.length - seen), hand = useRef({ seen: 15, passed: 0, seconds: 0, glow: 0, limit: FAINTEST }), grip = useRef<HTMLDivElement>(null);
  const faintest = (shown: number) => { const i = Math.min(inside.length - 1, Math.max(0, Math.ceil(shown) - 1)); return shown >= inside.length ? FAINTEST + 0.2 : shown <= 0 ? 1.6 : inside[i].mag; };
  const { board, head, foot, wake } = useStage((draw, area, passed, quiet) => {
    const now = hand.current; now.seconds += quiet ? 0 : passed; let want = Math.min(value, inside.length);
    if (phase === "know") {
      now.passed += passed; if (quiet) { want = sky === "mine" || !done ? Math.min(seen, inside.length) : inside.length; if (!done && now.passed > 0) setDone(true); }
      else if (!done) { const t = now.passed, target = Math.min(seen, inside.length); want = t < 0.7 ? inside.length : t < 0.7 + OUT ? inside.length + (target - inside.length) * ((t - 0.7) / OUT) : t < 0.7 + OUT + HELD ? target : target + (inside.length - target) * ((t - 0.7 - OUT - HELD) / BACK); if (sky === "dark" && t >= 0.7 && t < 0.7 + OUT + HELD) setSky("mine"); if (sky === "mine" && t >= 0.7 + OUT + HELD) setSky("dark"); if (t >= 0.7 + OUT + HELD + BACK) setDone(true); now.seen = want; }
      else want = sky === "mine" ? Math.min(seen, inside.length) : inside.length;
    } else if (phase === "go") want = inside.length;
    now.seen = near(now.seen, want, 7, passed, quiet); const mag = faintest(now.seen); now.limit = near(now.limit, mag, 5, passed, quiet); now.glow = near(now.glow, Math.max(0, Math.min(1, (5.3 - now.limit) / 2.6)), 5, passed, quiet);
    const track = paintNight(draw, area, { pattern, all: ALL, inside, seen: now.seen, lean, glow: now.glow, limit: now.limit, seconds: now.seconds, phone: area.phone, outline: 1 }, phase === "guess" || phase === "measure" ? value : null); place(grip.current, phase === "guess" || phase === "measure" ? track : { x: 0, y: 0, width: 0, height: 0 }); return !quiet;
  });
  const go = (next: typeof phase) => { Object.assign(hand.current, { passed: 0 }); setDone(false); setSky("dark"); setPhase(next); wake(); }, limited = (next: number) => Math.max(0, Math.min(99, Math.round(next)));
  const drag = (event: React.PointerEvent) => { if (event.type === "pointermove" && !event.buttons) return; if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId); const box = event.currentTarget.getBoundingClientRect(); setValue(limited(Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * MOST_STARS)); };
  const nudge = (event: React.KeyboardEvent) => { const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[event.key]; if (!by) return; event.preventDefault(); setValue(old => limited(old + by)); };
  const leave = (id = kit.town) => { if (!id) { setAsking("go"); return; } change({ town: id, stars: { ...saved, guess: value, out: true, pattern: offered } }); go("go"); }, begin = () => { setExample(false); setCounted(saved.out && saved.pattern ? saved.pattern : offered); setDay(today()); go("measure"); };
  const keep = () => { const item: Count = { date: day, pattern, seen: value }; change({ stars: { ...saved, out: false, pattern: null, counts: [...saved.counts, item].slice(-MOST) } }); go("know"); };

  const say = (ms: number, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: countyTimeZone(town?.county ?? "20173"), ...options }).format(ms), clock = (ms: number) => say(ms, { hour: "numeric", minute: "2-digit" }).replace(/\s/g, "\u00a0"), tonight = evening && say(evening.from, { dateStyle: "short" }) === say(noon, { dateStyle: "short" });
  const steps = ["Go with a grown-up, away from roads and lamps. Put the phone away for 15 minutes, so your eyes open up.", find, "Count every star inside the corners. Leave the corners out. Count three times, and write each one down."];
  const heading = phase === "guess" ? `How many stars can you see inside ${name}?` : phase === "go" ? evening ? tonight ? `Look tonight from ${clock(evening.from)}` : `Look on ${say(evening.from, { weekday: "long", month: "long", day: "numeric" })}` : "Wait for a darker month" : phase === "measure" ? "How many did you count?" : sky === "mine" ? limit.beyond ? "Darker than our list can measure" : `Your sky: ${count(seen)}` : done ? limit.beyond ? "You have a dark sky" : `${count(missing)} ${missing === 1 ? "is" : "are"} hidden from you` : "A dark Kansas sky";
  const caption = phase === "guess" ? <>On a clear night with no moon, where you live. Drag until the sky looks like yours.</> : phase === "go" ? evening ? <>{name[0].toUpperCase() + name.slice(1)} is high and the moon is out of the way until {clock(evening.to + 600_000)}{tonight ? "" : `, starting at ${clock(evening.from)}`}, if the sky is clear. We don&rsquo;t know about clouds.</> : <>The moon and the season are both against you for now.</> : phase === "measure" ? <>Drag, or type the number. The four corners don&rsquo;t count.</> : sky === "mine" ? <>{limit.beyond ? `Our list holds ${inside.length} stars here and stops at magnitude ${FAINTEST}. You saw them all, or more.` : seen ? "Everything fainter than this is lost in the light." : "Even the brightest ones inside are lost in the light."}</> : done ? <>{example && "Example, not measured. "}{limit.beyond ? `You counted ${seen}. Our list stops at ${inside.length}.` : `Under a dark Kansas sky, at least ${inside.length} stars stand ${within}. You counted ${seen}.`}</> : <>At least {inside.length} stars stand {within}.</>;
  const said = phase === "measure" ? pattern === "orion" ? caption : <>Drag, or type the number. The three corners don&rsquo;t count.</> : caption;

  return <div className={`${styles.tool} ${own.stars}`} data-seen={phase}>
    <canvas ref={board} className={styles.picture} aria-hidden="true" />
    <header ref={head} className={`${styles.head} ${own.plain}`}><h1>{heading}</h1><p role="status">{said}</p></header>
    <div ref={grip} className={`${styles.grip} ${own.slide}`} data-still={phase !== "guess" && phase !== "measure"} {...(phase === "guess" || phase === "measure" ? { role: "slider", tabIndex: 0, "aria-label": phase === "guess" ? "My guess: how many stars" : "How many stars I counted", "aria-valuemin": 0, "aria-valuemax": 99, "aria-valuenow": value, "aria-valuetext": count(value) } : {})} onPointerDown={drag} onPointerMove={drag} onKeyDown={nudge} />
    <div ref={foot} className={`${styles.foot} ${own.base}`}>
      {lost && <p className={own.small} role="status">This browser won&rsquo;t keep your numbers, so write them down.</p>}
      {phase === "guess" && <p className={own.small}>My guess: <b>{count(value)}</b>, not counting the corners.</p>}
      {phase === "go" && <ol className={own.steps}>{steps.map(text => <li key={text}>{text}</li>)}</ol>}
      {phase === "measure" && <div className={own.read}><div>Stars inside<span><button type="button" aria-label="One less" onClick={() => setValue(limited(value - 1))}>−</button><input className={own.big} aria-label="Stars inside" type="number" inputMode="numeric" min={0} max={99} value={value} onChange={event => setValue(limited(Number(event.target.value)))} /><button type="button" aria-label="One more" onClick={() => setValue(limited(value + 1))}>+</button></span></div><label>Day<input type="date" value={day} max={today()} onChange={event => { if (event.target.value) setDay(event.target.value); }} /></label><label>Stars of<select value={counted} onChange={event => setCounted(event.target.value as PatternId)}>{(Object.keys(PATTERNS) as PatternId[]).map(id => <option key={id} value={id}>{PATTERNS[id].name.replace(/^the /, "")}</option>)}</select></label></div>}
      <div className={`${styles.buttons} ${own.press}`}>
        {phase === "guess" && <><button type="button" className={styles.main} onClick={() => leave()}>Go outside</button><button type="button" onClick={() => { change({ stars: { ...saved, guess: value } }); begin(); }}>I have counted them</button><button type="button" onClick={() => { setExample(true); go("know"); }}>See an example</button></>}
        {phase === "go" && <><button type="button" className={styles.main} onClick={begin}>I counted them</button><button type="button" onClick={() => print()}>Print this page</button><button type="button" onClick={() => setAsking("stay")}>Not near {town?.name}?</button></>}
        {phase === "measure" && <button type="button" className={styles.main} onClick={keep}>Match my sky</button>}
        {phase === "know" && !done && !isQuiet() && <button type="button" onClick={() => { setDone(true); setSky("dark"); wake(); }}>Show the answer</button>}
        {phase === "know" && done && <>{!limit.beyond && <button type="button" className={styles.ask} onClick={() => { setSky(sky === "mine" ? "dark" : "mine"); wake(); }}>{sky === "mine" ? "Show the dark sky" : example ? "Show that sky" : "Show my sky"}</button>}<button type="button" onClick={example ? () => { setExample(false); go(saved.out ? "go" : "guess"); } : begin}>{example ? "Count my own" : "Count again"}</button>{!example && <button type="button" onClick={() => onNext({ tool: "shadow" })}>Next: measure a shadow</button>}</>}
      </div>
      {phase === "know" && done && <Know sure={<>{example && <span className={own.sample}>Example, not measured. </span>}{limit.beyond ? "Larger magnitudes are fainter stars, and only a dark place shows past 5.5." : `Your sky hides stars fainter than about magnitude ${limit.to.toFixed(1)}. Larger numbers are fainter.`} {example ? "Eyes, haze and a little moonlight all change a count." : counts.length > 1 ? `This uses the middle of your ${counts.length} counts (${counts.map(item => item.seen).join(", ")}).` : "One count is a guess. Count again on another night and see if it holds."}</>}
        take={{ fact: starFact(inside, pattern, seen, example), state: { tool: "stars" }, file: "my-stars", table: () => starTable(inside, pattern, example ? [] : counts, seen, example), art: draw => { paintNight(draw, { width: 1200, height: 800, top: 20, bottom: 830 }, { pattern, all: ALL, inside, seen: Math.min(seen, inside.length), lean, glow: Math.max(0, Math.min(1, (5.3 - faintest(seen)) / 2.6)), limit: faintest(seen), seconds: 0, phone: false, outline: 1 }, null); draw.fillStyle = "#0a0806"; draw.fillRect(0, 800, 1200, 400); return { x: 60, y: 872, width: 1080, size: 0.92 }; } }}>
        <p>The stars are from the Hipparcos catalog: where each one stands, how bright it is, and its color. Our list stops at magnitude {FAINTEST}, which is near the edge of what eyes can see. Stars closer together than 4 minutes of arc look like one, so they count as one.</p>
        <p>The picture leans the way {name} will stand on the next good evening{town ? ` near ${town.name}` : " in the middle of Kansas"}. The glow of the sky is a drawing. Air, age, glasses and haze change what one person sees, so this is a lesson and not a measurement of your town.</p>
        <p>To help scientists with your count, see <a href="https://globeatnight.org/">Globe at Night</a>, which gathers them from around the world. It has its own dates and steps. We don&rsquo;t send it anything for you, and your counts stay on this device.</p>
        {!example && <p className={own.small}><button type="button" onClick={() => { change({ stars: { guess: null, out: false, pattern: null, counts: [] } }); go("guess"); }}>Forget my counts on this device</button></p>}
      </Know>}
    </div>
    {phase === "go" && <PaperSheet title={`How many stars can you see inside ${name}?`} guess={count(saved.guess ?? value)} care="Go with a grown-up. Stay off roads, and ask before you walk on someone’s land." steps={[...steps, evening ? `Good evening to look${town ? ` near ${town.name}` : ""}: ${dayWords(say(evening.from, { dateStyle: "short" }).replace(/^(\d+)\/(\d+)\/(\d+)$/, (_, m, d, y) => `20${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`), true)}, from ${clock(evening.from)} to ${clock(evening.to + 600_000)}, if it is clear.` : ""].filter(Boolean)} columns={["Day", "Time", "Stars inside"]} ask="Who counted the most? Was it their eyes, or where they stood?" />}
    {asking && <PlaceList held={kit.town} why="The sky is dark at a different minute in every town." onPick={id => { const next = asking; setAsking(""); if (next === "go") leave(id); else change({ town: id }); }} onClose={() => setAsking("")} />}
  </div>;
}
