"use client";

// The Shadow Stick. Guess how long a stick's shadow is at midday, go out and measure it, and your own line crosses Kansas.
// Two people far apart, north and south, can put their shadows together and get the size of the Earth.
import { useEffect, useRef, useState } from "react";
import type { ArriveMap } from "../arrive-model";
import { countyTimeZone } from "../county-today";
import file from "./kit.generated.json";
import { dayAfter, dayWords, MOST, today, townOf, TOWNS } from "./kit-store";
import { PaperSheet, PlaceList, useKit } from "./kit-parts";
import { earthFact, milesOff, shadowFact, shadowTable } from "./kit-facts";
import { earthFrom, METER, milesPerDegree, readMark, sendMark, shadowAt, solarNoon, sunNorth, together, type Try } from "./shadow-model";
import { laid, paintEarth, SHOW } from "./earth-paint";
import { loadHills, type Ground } from "./kit-hills";
import { layMap, paintField, paintLine, ROOM } from "./shadow-paint";
import { place, useStage, type Box } from "./stage";
import type { Goal } from "./next-step";
import { Know } from "./tool-foot";
import styles from "./tool.module.css";
import own from "./kit.module.css";

const CM = 2.54, lonOf = (id: string) => townOf(id)!.lon, whole = (value: number) => Math.round(value).toLocaleString("en-US"), SWEEP = 2.9, step = (value: number) => Math.round(value * 4) / 4;
/** Two far-apart towns for the worked example, each with the shadow it should have that day, to the nearest half inch. */
const SAMPLE = [TOWNS.find(town => town.name === "Liberal")!, TOWNS.find(town => town.name === "Oberlin")!] as const;
const sample = (i: 0 | 1, date: string): Try => ({ date, stick: METER, town: SAMPLE[i].id, shadow: Math.round(shadowAt(SAMPLE[i].lat, SAMPLE[i].lon, date, METER) * 2) / 2 });

export function ShadowStick({ map, ground, onNext }: { map: ArriveMap; ground: Ground; onNext: (goal: Goal) => void }) {
  const { kit, lost, change } = useKit(), { shadow: saved, unit, stick } = kit, mine = (list: readonly Try[], town: string | null) => list.filter(item => item.town === town);
  const [phase, setPhase] = useState<"guess" | "go" | "measure" | "know" | "earth">(() => saved.out ? "go" : mine(saved.tries, kit.town).length ? "know" : "guess");
  const [value, setValue] = useState(saved.guess ?? METER), [typed, setTyped] = useState<string | null>(null), [day, setDay] = useState(today), [place2, setPlace] = useState<"" | "go" | "measure" | "stay">(""), [sending, setSending] = useState(false), [said, setSaid] = useState(""), [example, setExample] = useState(false), [miles, setMiles] = useState(0);
  const town = example ? SAMPLE[0] : townOf(kit.town), tries = example ? [sample(0, day)] : mine(saved.tries, kit.town), read = tries.length ? together(tries, lonOf) : null, other = example ? sample(1, day) : saved.other, friend = other ? townOf(other.town) : null;
  const earth = read && town && other && friend ? earthFrom(read, together([other], lonOf), town.lat, friend.lat) : null, finished = !!earth?.around && miles > 0 && miles >= Math.round(earth.around / 100) * 100, last = tries.at(-1), hand = useRef({ swept: 0, known: 0, seconds: 0, tip: 0, box: { x: 0, y: 0, width: 1, height: 1 } as Box }), grip = useRef<HTMLDivElement>(null);

  // The hills are only for looks. If they can't be fetched, as outdoors with no signal, Kansas is drawn plain.
  const [hills, setHills] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => { let gone = false; void loadHills(ground).then(board => { if (!gone) setHills(board); }).catch(() => undefined); return () => { gone = true; }; }, [ground]);

  // A shadow sent by somebody else comes after the # in the address, which the browser never sends to the site.
  useEffect(() => { const sent = readMark(location.hash, id => !!townOf(id)); if (!location.hash) return; const timer = setTimeout(() => { history.replaceState(null, "", `${location.pathname}${location.search}`); if (!sent) { setSaid("The shadow in that link could not be read."); return; } change({ shadow: { ...saved, other: sent } }); setSaid(`A shadow came with your link, from near ${townOf(sent.town)!.name} on ${dayWords(sent.date)}. Measure yours, and the two together give the size of the Earth.`); }); return () => clearTimeout(timer); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- only the address it was opened with

  const { board, head, foot, wake } = useStage((draw, area, passed, quiet) => {
    const now = hand.current; if (phase === "earth" && earth?.around && town && friend) {
      const was = now.seconds; now.seconds = quiet ? SHOW : Math.min(SHOW, now.seconds + passed); const south = town.lat < friend.lat ? [town, friend] : [friend, town], count = quiet ? earth.around : laid(earth.around, now.seconds), shown = Math.round(count / 100) * 100; if (shown !== miles) setMiles(shown);
      paintEarth(draw, area, { land: file.land, latitudes: [south[0].lat, south[1].lat], names: [south[0].name, south[1].name], angle: earth.angle, sunNorth: sunNorth(last!.date, town.lon), around: earth.around, miles: earth.miles, seconds: now.seconds, phone: area.phone, quiet }); place(grip.current, { x: 0, y: 0, width: 0, height: 0 }); return now.seconds < SHOW || was < SHOW;
    }
    if (phase === "know" && read && town) {
      const side = area.phone ? 8 : 60, box: Box = { x: side, y: area.top + 26, width: area.width - side * 2, height: Math.max(60, area.bottom - area.top - 52) }; now.seconds += passed; now.swept = quiet ? 1 : Math.min(1, now.seconds / SWEEP); if (now.swept >= 1) now.known = quiet ? 1 : Math.min(1, now.known + passed * 1.6); const t = now.swept, soft = t * t * (3 - 2 * t);
      paintLine(draw, area, map, layMap(map, box), { hills, lat: read.lat, off: read.off, each: read.each, town, swept: now.swept >= 1 ? 1 : soft, known: now.known, phone: area.phone, towns: TOWNS, label: example ? "Example line" : tries.length > 1 ? `Your ${tries.length} tries together` : "Your line" }); place(grip.current, { x: 0, y: 0, width: 0, height: 0 }); return now.known < 1;
    }
    const field = paintField(draw, area, { stick, shadow: Math.max(0.5, value), guess: saved.guess, measured: phase === "measure" }); now.box = field; now.tip = field.tip; place(grip.current, field); return false;
  });

  const rewind = () => Object.assign(hand.current, { swept: 0, known: 0, seconds: 0 }), go = (next: typeof phase) => { rewind(); setTyped(null); setPhase(next); wake(); };
  const limit = (inches: number) => Math.max(0.5, Math.min(2000, inches)), drag = (event: React.PointerEvent) => { if (event.type === "pointermove" && !event.buttons) return; if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId); const box = event.currentTarget.getBoundingClientRect(); setTyped(null); setValue(limit(step((event.clientX - box.left) / box.width * ROOM * stick))); };
  const nudge = (event: React.KeyboardEvent) => { const by = { ArrowRight: 0.25, ArrowUp: 0.25, ArrowLeft: -0.25, ArrowDown: -0.25, PageUp: 5, PageDown: -5 }[event.key]; if (!by) return; event.preventDefault(); setTyped(null); setValue(old => limit(step(old + by))); };
  const shown = (inches: number) => unit === "cm" ? String(Number((inches * CM).toFixed(1))) : String(Number(inches.toFixed(2))), word = unit === "cm" ? "centimeters" : "inches", length = (inches: number) => `${shown(inches)} ${word}`;
  const type = (text: string) => { setTyped(text); const number = Number(text) / (unit === "cm" ? CM : 1); if (text && number >= 0.5 && number <= 2000) setValue(number); };
  const leave = () => { if (!kit.town) { setPlace("go"); return; } change({ shadow: { ...saved, guess: value, out: true } }); go("go"); };
  const pick = (id: string) => { const next = place2; setPlace(""); if (next === "go") { change({ town: id, shadow: { ...saved, guess: value, out: true } }); go("go"); } else change({ town: id }); };
  const begin = () => { setExample(false); setDay(today()); setValue(last && !example ? last.shadow : saved.guess ?? METER); go("measure"); };
  const keep = () => { if (!kit.town) { setPlace("measure"); return; } change({ shadow: { ...saved, out: false, tries: [...saved.tries, { date: day, stick, shadow: Number(value.toFixed(2)), town: kit.town }].slice(-MOST) } }); setSaid(""); go("know"); };
  const send = async () => { const url = `${location.origin}${location.pathname}?tool=shadow${sendMark(last!)}`, text = "I measured a stick\u2019s shadow at midday. Measure yours, and together we get the size of the Earth."; if (navigator.share) { try { await navigator.share({ text, url }); return; } catch (error) { if ((error as Error).name === "AbortError") return; } } try { await navigator.clipboard.writeText(url); setSaid("Link copied."); } catch { setSaid(`Copy this link: ${url}`); } };

  // The next midday worth going out for: today's, unless it has passed by more than ten minutes.
  const now = new Date(), late = town && now.getTime() > solarNoon(today(now), town.lon) + 600_000, goDay = late ? dayAfter(today(now), 1) : today(now), noon = town ? solarNoon(goDay, town.lon) : 0, at = (ms: number) => town ? new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: countyTimeZone(town.county) }).format(ms).replace(/\s/g, "\u00a0") : "";
  const steps = ["Stand a straight stick upright on level ground in the sun. Hang a key on a string beside it to check.", `From ${at(noon - 600_000)} to ${at(noon + 600_000)}, mark the end of the shadow every few minutes.`, "Measure from the foot of the stick to the nearest mark. Use the middle of the shadow\u2019s soft edge."];
  const off = read && town ? milesOff(read, town) : 0, band = read ? read.off * milesPerDegree(read.lat) : 0, close = Math.abs(off) <= band, far = Math.abs(off) > 200, asCm = last && !example && far ? together([{ ...last, shadow: last.shadow / CM }], lonOf) : null, wasCm = asCm && town && Math.abs(milesOff(asCm, town)) < 120;
  const heading = phase === "guess" ? "How long is a stick\u2019s shadow?" : phase === "go" ? `Go out at ${at(noon)}` : phase === "measure" ? "What did you measure?" : phase === "earth" ? miles ? `${whole(miles)} miles around` : "One sun, two shadows" : far ? "Check that one again" : Math.abs(off) < 1 ? `Right on ${town?.name}` : `${whole(Math.abs(off))} ${Math.round(Math.abs(off)) === 1 ? "mile" : "miles"} ${off > 0 ? "north" : "south"} of ${town?.name}`;
  const caption = phase === "guess" ? <>A meter stick, straight up in the sun at midday{town ? ` near ${town.name}` : " in Kansas"}, {dayWords(goDay)}. Drag the shadow to your guess.</> : phase === "go" ? <>{late ? "Tomorrow" : "Today"}, that is when the sun is highest near {town?.name}. <b>Never look at the sun.</b> Watch only the shadow.</> : phase === "measure" ? <>Drag the shadow, or type the number.</> : phase === "earth" ? earth ? finished ? <>The real distance through the poles is about 24,860 miles. {example ? "This is an example, not a measurement." : "You found yours with two sticks."}</> : <>The two sticks stand under the same sun, but the ground between them curves. That bends the shadows {earth.angle.toFixed(1)}° apart.</> : null : far ? <>{wasCm ? "Was that centimeters?" : "This line is a long way from where you stood. It may be the day, the stick or the ruler."} We have not changed it.</> : <>{example ? "Example: a" : "Your"} shadow says {read?.lat.toFixed(1)}° north. {town?.name} is at {town?.lat.toFixed(1)}°. {close ? "That is as close as a stick can tell." : "That is more than careful hands should miss by, so try again."}</>;
  const facts = phase === "earth" && earth?.around && town && friend ? earthFact(earth, town, friend, example) : read && town ? shadowFact(read, town, tries.length, example) : null;

  return <div className={`${styles.tool} ${own.shadow}`} data-seen={phase}>
    <canvas ref={board} className={styles.picture} aria-hidden="true" />
    <header ref={head} className={`${styles.head} ${own.plain}`}><h1>{heading}</h1><p role="status">{caption}</p></header>
    <div ref={grip} className={`${styles.grip} ${own.slide}`} data-still={phase !== "guess" && phase !== "measure"} {...(phase === "guess" || phase === "measure" ? { role: "slider", tabIndex: 0, "aria-label": phase === "guess" ? "My guess: the shadow\u2019s length" : "The shadow I measured", "aria-valuemin": 1, "aria-valuemax": Math.round(ROOM * stick), "aria-valuenow": Math.round(value), "aria-valuetext": length(value) } : {})} onPointerDown={drag} onPointerMove={drag} onKeyDown={nudge} />
    <div ref={foot} className={`${styles.foot} ${own.base}`}>
      {(said || lost) && <p className={own.small} role="status">{said || "This browser won\u2019t keep your numbers, so write them down."}</p>}
      {phase === "guess" && <p className={own.small}>My guess: <b>{length(value)}</b>. The stick is {length(stick)}.</p>}
      {phase === "go" && <ol className={own.steps}>{steps.map(text => <li key={text}>{text}</li>)}</ol>}
      {phase === "measure" && <div className={own.read}>
        <div>Shadow, in {word}<span><button type="button" aria-label="A little shorter" onClick={() => { setTyped(null); setValue(limit(step(value - 0.25))); }}>−</button><input className={own.big} aria-label={`Shadow, in ${word}`} type="number" inputMode="decimal" min={unit === "cm" ? 2 : 1} step="any" value={typed ?? shown(value)} onChange={event => type(event.target.value)} /><button type="button" aria-label="A little longer" onClick={() => { setTyped(null); setValue(limit(step(value + 0.25))); }}>+</button></span></div>
        <label>Stick, in {word}<input key={unit} type="number" inputMode="decimal" step="any" defaultValue={shown(stick)} onChange={event => { const next = Number(event.target.value) / (unit === "cm" ? CM : 1); if (next >= 6 && next <= 240) change({ stick: next }); }} /></label>
        <label>Day<input type="date" value={day} max={today()} onChange={event => { if (event.target.value) setDay(event.target.value); }} /></label>
        <button type="button" onClick={() => { setTyped(null); change({ unit: unit === "cm" ? "in" : "cm" }); }}>Use {unit === "cm" ? "inches" : "cm"}</button></div>}
      <div className={`${styles.buttons} ${own.press}`}>
        {phase === "guess" && <><button type="button" className={styles.main} onClick={leave}>Go outside</button><button type="button" onClick={() => { change({ shadow: { ...saved, guess: value } }); begin(); }}>I have measured it</button><button type="button" onClick={() => { setExample(true); go("know"); }}>See an example</button></>}
        {phase === "go" && <><button type="button" className={styles.main} onClick={begin}>I measured it</button><button type="button" onClick={() => print()}>Print this page</button><button type="button" onClick={() => setPlace("stay")}>Not near {town?.name}?</button></>}
        {phase === "measure" && <><button type="button" className={styles.main} onClick={keep}>Find my line</button>{town && <button type="button" onClick={() => setPlace("stay")}>Near {town.name}</button>}</>}
        {phase === "know" && <>{wasCm && <button type="button" className={styles.ask} onClick={() => { change({ unit: "cm", shadow: { ...saved, tries: saved.tries.map(item => item === last ? { ...item, shadow: Number((item.shadow / CM).toFixed(2)) } : item) } }); go("know"); }}>Yes, centimeters</button>}<button type="button" className={example ? undefined : styles.ask} onClick={example ? () => { setExample(false); go(saved.out ? "go" : "guess"); } : begin}>{example ? "Measure my own" : "Measure again"}</button><button type="button" onClick={() => { if (other && earth?.around) { setMiles(0); go("earth"); } else setSending(true); }}>Measure the Earth</button>{!example && <button type="button" onClick={() => onNext({ tool: "stars" })}>Next: how dark is your sky?</button>}</>}
        {phase === "earth" && <>{!finished ? <button type="button" onClick={() => { hand.current.seconds = SHOW; wake(); }}>Show all of it</button> : <button type="button" onClick={() => { setMiles(0); rewind(); wake(); }}>Watch again</button>}<button type="button" onClick={() => go("know")}>Back to my line</button>{!example && <button type="button" onClick={send}>Send my shadow</button>}</>}
      </div>
      {facts && town && read && (phase === "know" || (phase === "earth" && finished)) && <Know sure={<>{example && <span className={own.sample}>Example, not measured. </span>}{phase === "earth" && earth?.around ? <>It could be anywhere from {whole(Math.round(earth.low! / 100) * 100)} to {whole(Math.round(earth.high! / 100) * 100)} miles. More tries at both ends bring those closer. Eratosthenes did this with one well and one shadow more than 2,200 years ago.</> : <>{tries.length === 1 ? "One try" : `${tries.length} tries together`} could be off by about {whole(band)} miles either way, even with careful hands. {tries.length === 1 ? "One measurement is a guess. Take the stick out, set it again, and see how close you land." : "See how they gather. Several measurements are evidence."}</>}</>}
        take={{ fact: facts, state: { tool: "shadow" }, file: "my-shadow", table: () => shadowTable(tries, read, example), art: draw => { if (phase === "earth" && earth?.around && friend) { const south = town.lat < friend.lat ? [town, friend] : [friend, town]; paintEarth(draw, { width: 1200, height: 760, top: 30, bottom: 740 }, { land: file.land, latitudes: [south[0].lat, south[1].lat], names: [south[0].name, south[1].name], angle: earth.angle, sunNorth: sunNorth(last!.date, town.lon), around: earth.around, miles: earth.miles, seconds: SHOW, phone: false, quiet: true }); } else paintLine(draw, { width: 1200, height: 760 }, map, layMap(map, { x: 70, y: 90, width: 1060, height: 600 }), { hills, lat: read.lat, off: read.off, each: read.each, town, swept: 1, known: 1, phone: false, towns: TOWNS, label: example ? "Example line" : "My line" }); draw.fillStyle = "#0a0806"; draw.fillRect(0, 760, 1200, 440); return { x: 60, y: 835, width: 1080, size: 0.92 }; } }}>
        <p>At its highest, the sun stands 90° above the horizon, less your distance north of the equator, plus how far north the sun is that day. The stick and its shadow give the first number, and the calendar gives the last one. On {dayWords(last!.date, true)} the sun stood {Math.abs(sunNorth(last!.date, town.lon)).toFixed(1)}° {sunNorth(last!.date, town.lon) < 0 ? "south" : "north"} of the equator.</p>
        <p>The band adds three small slips: a quarter inch in the reading, a quarter of the shadow&rsquo;s soft edge, and a stick leaning one degree. Winter is the best time. In June the same slips move the line more than twice as far. Air also bends sunlight a little, and that is taken out.</p>
        {phase === "earth" && earth && <p>The shadows differ by {earth.angle.toFixed(2)}°, and the two towns are {whole(earth.miles)} miles apart from south to north. A whole circle is 360°, so {whole(earth.miles)} × 360 ÷ {earth.angle.toFixed(2)} gives the distance around. If the two days differ, the sun&rsquo;s own movement between them is taken out. The sticks in the picture are drawn far too tall.</p>}
        <p>This is a lesson, not a survey. Your numbers stay on this device. They go to somebody else only if you send them, and a sent link holds your town, the day, the stick and the shadow. Sun: NOAA solar equations. Towns: U.S. Census Bureau and the Geographic Names Information System.</p>
        {!example && <p className={own.small}><button type="button" onClick={() => { change({ shadow: { guess: null, out: false, tries: [], other: null } }); setSaid(""); setValue(METER); go("guess"); }}>Forget my shadows on this device</button></p>}
      </Know>}
    </div>
    {phase === "go" && town && <PaperSheet title="How long is a stick’s shadow?" guess={length(saved.guess ?? value)} care="Never look at the sun. Watch only the shadow." steps={[...steps, `Do this near ${town.name} on ${dayWords(goDay, true)}. On another day, ask the page for the time again.`]} columns={["Day", `Stick (${word})`, `Shortest shadow (${word})`]} ask="Why don’t the three tries match? Which one do you trust, and why?" />}
    {place2 && <PlaceList held={kit.town} why="The sun is highest at a different minute in every town." onPick={pick} onClose={() => setPlace("")} />}
    {sending && <EarthAsk ready={!!other && !example} near={friend?.name ?? ""} canSend={!example && !!last} onSend={send} said={said} onExample={() => { setSending(false); setExample(true); setMiles(0); go("earth"); }} onClose={() => setSending(false)} />}
  </div>;
}

function EarthAsk({ ready, near, canSend, onSend, said, onExample, onClose }: { ready: boolean; near: string; canSend: boolean; onSend: () => void; said: string; onExample: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null); useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className={own.sheet} aria-label="Measure the Earth" onClose={onClose} onClick={event => { if (event.target === dialog.current) dialog.current?.close(); }}><div>
    <h2>{ready ? "Too close together to tell" : "Measure the Earth with a friend"}</h2><p>{ready ? `Your shadow and the one from near ${near} are too much alike. Find somebody farther north or south, 100 miles or more.` : "Find somebody 100 miles or more to your north or south. Send them your shadow. When they measure theirs, the two together give the size of the whole Earth."}</p>
    {canSend && <p>The link holds your nearest town, the day, the stick and the shadow. Only the person you send it to gets them.</p>}
    <div className={own.row}>{canSend && <button type="button" className={own.use} onClick={onSend}>Send my shadow</button>}<button type="button" onClick={onExample}>See an example</button><button type="button" onClick={() => dialog.current?.close()}>Close</button></div><p role="status">{said}</p>
  </div></dialog>;
}
