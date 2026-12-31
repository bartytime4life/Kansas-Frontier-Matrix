"use client";

// The Rain Window. Slide a window over eighteen months and 76 harvests line up from driest to wettest for that window. The
// first window is the visitor's guess, and stays marked in chalk. Everything moves with buttons and arrow keys too.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import file from "./rain.generated.json";
import { againstUsual, CALENDAR_YEAR, luckLine, monthName, MONTHS, result, sameWindow, shuffles, study, windowWords, type Crop, type RainFile, type Study, type Window } from "./rain-model";
import { TakeAway } from "./fact-card";
import { rainFact, rainTable } from "./lab-facts";
import { labSearch } from "./lab-state.mjs";
import { luckTop, paintField, paintLuck, stillField, type Field, type Plant } from "./rain-paint";
import type { Goal } from "./next-step";
import styles from "./rain.module.css";

const DATA = file as unknown as RainFile & typeof file, YEARS = DATA.last - DATA.first + 1, SHUFFLES = 2000, QUIET = "(prefers-reduced-motion: reduce)";
const PLANTING: Record<Crop, string> = { wheat: "Kansas wheat is usually planted from mid-September to the end of October and cut by mid-July, so its rain starts falling the year before.", corn: "Kansas corn is usually planted from mid-April to early June and cut from mid-September on, so it grows through the summer." };
const PLANTING_SOURCE = "https://www.govinfo.gov/content/pkg/GOVPUB-A-PURL-gpo22297/pdf/GOVPUB-A-PURL-gpo22297.pdf";
type Luck = Readonly<{ results: readonly number[]; done: boolean }>;

export function RainWindow({ start, onNext }: { start: { crop: string; from: number; to: number } | null; onNext: (goal: Goal) => void }) {
  const [window, setWindow] = useState<Window>(start ? [start.from, start.to] : CALENDAR_YEAR), [crop, setCrop] = useState<Crop>(start?.crop === "corn" ? "corn" : "wheat"), [guess, setGuess] = useState<Window | null>(null), [tried, setTried] = useState<Readonly<Record<Crop, readonly Window[]>>>({ wheat: [], corn: [] }), [luck, setLuck] = useState<Luck | null>(null), [tip, setTip] = useState<{ at: number; x: number; y: number } | null>(null), [line, setLine] = useState(0.226);
  const canvas = useRef<HTMLCanvasElement>(null), foot = useRef<HTMLDivElement>(null), head = useRef<HTMLElement>(null), wake = useRef<() => void>(() => undefined), marks = useRef<HTMLDivElement>(null);
  const found = useMemo(() => study(DATA, crop, window), [crop, window]), windows = tried[crop], said = result(found, crop, window, line);
  const state = useRef<{ found: Study; crop: Crop; ran: boolean; luck: Luck | null; tip: number | null }>({ found, crop, ran: false, luck: null, tip: null });
  useEffect(() => { state.current = { found, crop, ran: guess !== null, luck, tip: tip?.at ?? null }; wake.current(); }, [found, crop, guess, luck, tip]);

  // Each new window is one more chance for luck, so the line it has to beat moves up. Worked out when the hand rests.
  const count = (next: Window, which: Crop) => setTried(old => old[which].some(item => sameWindow(item, next)) ? old : { ...old, [which]: [...old[which], next] });
  useEffect(() => { if (!windows.length) return; const timer = setTimeout(() => setLine(luckLine(shuffles(DATA, crop, windows, SHUFFLES))), 160); return () => clearTimeout(timer); }, [crop, windows]);
  const move = useCallback((next: Window) => { setWindow(old => sameWindow(old, next) ? old : next); setLuck(null); setTip(null); if (guess) count(next, crop); }, [guess, crop]);
  const rain = () => { setGuess(window); count(window, crop); }, swap = (next: Crop) => { setCrop(next); setLuck(null); setTip(null); if (guess) count(window, next); };

  // The address keeps up once the hand rests, so a copied link opens the same months with the answer hidden.
  const place = { tool: "rain" as const, crop, from: window[0], to: window[1] };
  useEffect(() => { if (!guess) return; const timer = setTimeout(() => history.replaceState(null, "", `${location.pathname}${labSearch({ tool: "rain", crop, from: window[0], to: window[1] })}`), 500); return () => clearTimeout(timer); }, [guess, crop, window]);

  // ---- The picture ----
  useEffect(() => {
    const board = canvas.current!, draw = board.getContext("2d")!, quiet = matchMedia(QUIET).matches, plants: (Plant & { fresh: boolean })[] = Array.from({ length: YEARS }, () => ({ x: 0, high: 0, rain: 0, over: 0, lit: 1, lean: 0, fresh: true }));
    let frame = 0, before = 0, shown = 0, words = 0, dropped = 0, real = 0, pile = 0, last: Luck | null = null, since = 0, gone = false;
    const field = (): Field => { const width = board.clientWidth, height = board.clientHeight, side = Math.max(14, width * 0.055), top = head.current?.offsetHeight ?? 130, base = height - (foot.current?.offsetHeight ?? 240) - (width < 760 ? 44 : 52), room = base - top; return { width, height, left: side, right: width - side, sky: top + 6, rainEnd: top + room * 0.34, ground: base, tall: room * 0.62 }; };
    const tick = (time: number) => {
      frame = 0; if (gone) return; const passed = before ? Math.min(0.05, (time - before) / 1000) : 1 / 60; before = time; let moving = false; const now = state.current, area = field(), space = (area.right - area.left) / YEARS, { found: seen } = now;
      const ease = (from: number, to: number, speed: number) => { if (quiet) return to; const next = from + (to - from) * (1 - Math.exp(-speed * passed)); if (Math.abs(to - next) < 0.0015 * Math.max(1, Math.abs(to))) return to; moving = true; return next; };
      if (now.luck?.results !== last?.results) dropped = real = since = 0; last = now.luck; if (last) { since += passed; const goal = last.results.length + 90; dropped = quiet ? goal : Math.min(goal, 700 * Math.max(0, since - 0.35) ** 1.6); if (dropped < goal) moving = true; else if (real < 1) { real = quiet ? 1 : Math.min(1, real + passed * 1.5); moving = true; } }
      pile = ease(pile, last ? 1 : 0, 7); shown = ease(shown, now.ran && !last ? 1 : 0, 3.2); words = ease(words, now.ran && !last ? 1 : 0, 4);
      const most = Math.max(...seen.harvest), wettest = Math.max(...seen.rain), rank = new Array<number>(YEARS); if (now.ran) seen.order.forEach((year, i) => { rank[year] = i; }); else for (let i = 0; i < YEARS; i++) rank[i] = i;
      plants.forEach((plant, year) => {
        const x = area.left + (rank[year] + 0.5) * space, high = (seen.harvest[year] / most) * area.tall, rainy = Math.max(2, (Math.max(0, seen.rain[year]) / wettest) * (area.rainEnd - area.sky)); if (plant.fresh || plant.x === 0) { plant.fresh = false; plant.x = x; plant.high = quiet ? high : 0; }
        // Plants nearer their new place set off first, so the field parts and closes like a crowd.
        const old = plant.x; plant.x = ease(plant.x, x, 3.4 + (year % 7) * 0.35); plant.lean = quiet ? 0 : Math.max(-0.5, Math.min(0.5, (plant.x - old) / Math.max(1, passed * 1400))); plant.high = ease(plant.high, high, 5); plant.rain = ease(plant.rain, rainy, 5); plant.over = ease(plant.over, (seen.harvest[year] - seen.usual) / (seen.usual * 0.3), 6); plant.lit = ease(plant.lit, now.tip === null || now.tip === year ? 1 : 0.3, 10);
      });
      const ratio = Math.min(2, devicePixelRatio || 1); if (board.width !== Math.round(area.width * ratio) || board.height !== Math.round(area.height * ratio)) { board.width = Math.round(area.width * ratio); board.height = Math.round(area.height * ratio); } draw.setTransform(ratio, 0, 0, ratio, 0, 0); draw.clearRect(0, 0, area.width, area.height);
      if (pile < 1) { draw.save(); draw.globalAlpha = 1; paintField(draw, area, pile > 0 ? plants.map(plant => ({ ...plant, lit: plant.lit * (1 - pile) })) : plants, now.crop, { usual: (seen.usual / most) * area.tall, rainShown: shown, words: words * (1 - pile) }); draw.restore(); }
      if (last) paintLuck(draw, area, last.results, dropped, seen.match, real, now.crop);
      if (last && real >= 1 && !last.done) setLuck(old => old && !old.done ? { ...old, done: true } : old);
      const host = marks.current; if (host) { host.style.setProperty("--ground", `${area.ground}px`); host.style.setProperty("--usual", `${area.ground - (seen.usual / most) * area.tall}px`); host.style.setProperty("--luck", `${luckTop(area)}px`); host.style.setProperty("--left", `${area.left}px`); host.style.setProperty("--wide", `${area.right - area.left}px`); }
      if (moving) frame = requestAnimationFrame(tick); else before = 0;
    };
    wake.current = () => { if (!frame && !gone) frame = requestAnimationFrame(tick); }; const watch = new ResizeObserver(() => wake.current()); for (const node of [board, foot.current, head.current]) if (node) watch.observe(node); wake.current();
    return () => { gone = true; cancelAnimationFrame(frame); watch.disconnect(); };
  }, []);

  const touch = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!guess || luck) return; const box = event.currentTarget.getBoundingClientRect(), side = Math.max(14, box.width * 0.055), at = Math.floor(((event.clientX - box.left - side) / (box.width - side * 2)) * YEARS); if (at < 0 || at >= YEARS) { setTip(null); return; }
    const year = found.order[at]; setTip(old => old?.at === year ? old : { at: year, x: box.left + side + ((at + 0.5) / YEARS) * (box.width - side * 2), y: event.clientY - box.top });
  };
  const beaten = luck ? luck.results.filter(value => value >= Math.abs(found.match)).length : 0, tries = `${windows.length} ${windows.length === 1 ? "window" : "windows"}`;
  const heading = !guess ? `Which months of rain make the ${crop}?` : luck ? luck.done ? !beaten ? "Luck never got that far" : beaten / SHUFFLES < 0.05 ? "Luck rarely does that" : "Luck could do that" : "Could it be luck?" : said.title;
  const caption = !guess ? "Each plant is one Kansas harvest, 1950 to 2025. Slide the window over the months you think matter." : luck ? luck.done ? `We dealt the harvests to the wrong years ${SHUFFLES.toLocaleString("en-US")} times and tried your ${tries} each time. ${beaten ? `${beaten.toLocaleString("en-US")} of them matched` : "None of them matched"} as well as the real years.` : "Dealing the harvests out to the wrong years, over and over." : said.words;

  return <div className={styles.rain} data-ran={Boolean(guess)} data-luck={Boolean(luck)}>
    <canvas ref={canvas} className={styles.field} aria-hidden="true" onPointerMove={event => { if (event.pointerType === "mouse") touch(event); }} onPointerDown={touch} onPointerLeave={() => setTip(null)} />
    <header ref={head} className={styles.head}><h1>{heading}</h1><p role="status">{caption}</p></header>
    <div ref={marks} className={styles.marks} aria-hidden="true">
      {guess && !luck && <><span className={styles.usual}>A usual harvest</span><span className={styles.dry}><b>Driest {found.third}</b> {againstUsual(found.dry)}</span><span className={styles.wet}><b>Wettest {found.third}</b> {againstUsual(found.wet)}</span></>}
      {luck && <><span className={styles.dry}>No pattern</span><span className={styles.wet}>Perfect line</span>{luck.done && <span className={styles.real} style={{ "--at": Math.abs(found.match) } as React.CSSProperties}>The real years</span>}</>}
    </div>
    {tip && <p className={styles.tip} style={{ left: `clamp(100px, ${tip.x}px, calc(100% - 100px))` }}><b>{DATA.first + tip.at}</b> {found.rain[tip.at].toFixed(1)} inches, {againstUsual(found.harvest[tip.at] - found.usual)}</p>}

    <div ref={foot} className={styles.foot}>
      <Strip window={window} guess={guess && !sameWindow(guess, window) ? guess : null} onMove={move} crop={crop} />
      {!guess ? <button type="button" className={styles.main} onClick={rain}>Let it rain</button> : <div className={styles.row}>
        <Meter match={found.match} line={line} first={study(DATA, crop, guess).match} tries={tries} clear={said.clear} />
        <div className={styles.buttons}>
          {luck ? <button type="button" onClick={() => setLuck(null)}>Back to the field</button> : <button type="button" className={styles.ask} onClick={() => setLuck({ results: shuffles(DATA, crop, windows, SHUFFLES), done: false })}>Could it be luck?</button>}
          <span className={styles.crops} role="group" aria-label="Crop">{(["wheat", "corn"] as const).map(id => <button key={id} type="button" aria-pressed={crop === id} onClick={() => swap(id)}>{id === "wheat" ? "Wheat" : "Corn"}</button>)}</span>
          <button type="button" className={styles.next} onClick={() => onNext({ tool: "loom", place: "20", a: crop === "wheat" ? "warm-winter" : "heat-summer", b: crop })}>Next: does {crop === "wheat" ? "winter warmth" : "summer heat"} matter too?</button>
        </div>
      </div>}
      {guess && <div className={styles.know}>
        <p>{said.clear && !luck ? <span className={styles.planting}>{PLANTING[crop]} <a href={PLANTING_SOURCE}>USDA</a>. </span> : null}Rising together doesn&rsquo;t prove one causes the other.</p>
        <div className={styles.take}><TakeAway take={{ fact: rainFact(found, crop, window, line, windows.length, DATA), state: place, file: `kansas-${crop}-rain-${window[0]}-${window[1]}`, table: () => rainTable(DATA, crop, window, found), art: draw => { const area: Field = { width: 1200, height: 700, left: 60, right: 1140, sky: 0, rainEnd: 190, ground: 600, tall: 370 }, still = stillField(found, area); paintField(draw, area, still.plants, crop, { usual: still.usual, rainShown: 1, words: 1 }); return { x: 60, y: 745, width: 1080, size: 1 }; } }} />
        <details><summary>Show the work</summary><div>
          <p>{PLANTING[crop]} <a href={PLANTING_SOURCE}>USDA planting dates</a>.</p>
          <p>Every figure is for the whole state. For each harvest year from {DATA.first} to {DATA.last} we added up the rain in the window, then took the slow change over the years out of both the rain and the yields, because farming improved and two rising lines always look linked. The plants stand as tall as what is left, in bushels an acre.</p>
          <p>The match is a correlation: 0 is no pattern and 1 a perfect line. Trying more windows gives luck more chances, so the line to beat, which luck passes one time in 20, rises with every one you try. All 171 windows together would put it near 0.37. No year was left out.</p>
          <p>Rain: <a href={DATA.sources.rain}>NOAA nClimDiv</a>, edition {DATA.sources.rainEdition.replace(/(\d{4})(\d\d)(\d\d)/, "$1-$2-$3")}. Yields: <a href="https://www.nass.usda.gov/Statistics_by_State/Kansas/">USDA National Agricultural Statistics Service</a>, all of the state&rsquo;s {crop}{crop === "corn" ? " for grain, watered fields included" : ""}. More: <a href="/labs/harvest-since-1866">crops since 1866</a> and <a href="/labs/weather-twin">weather twin</a>.</p>
        </div></details></div></div>}
    </div>
  </div>;
}

/** How well the harvests line up, against how well luck alone could do. */
function Meter({ match, line, first, tries, clear }: { match: number; line: number; first: number; tries: string; clear: boolean }) {
  const at = (value: number) => ({ "--at": Math.min(1, Math.abs(value)) } as React.CSSProperties);
  return <div className={styles.meter} data-clear={clear}><p><b>{match < 0 ? "Opposite match" : "Match"} {Math.abs(match).toFixed(2)}</b> <span><span className={styles.tries}>{tries} tried. </span>Luck alone can reach {line.toFixed(2)}.</span></p>
    <div className={styles.track} aria-hidden="true"><i className={styles.lucky} style={at(line)} /><i className={styles.first} style={at(first)} /><i className={styles.now} style={at(match)} /></div>
    <p className={styles.ends} aria-hidden="true"><span>No pattern</span><span>Perfect line</span></p></div>;
}

/** Eighteen months with a window over them. Drag the window or either edge, or use the arrow keys on an edge. */
function Strip({ window: [from, to], guess, onMove, crop }: { window: Window; guess: Window | null; onMove: (window: Window) => void; crop: Crop }) {
  const strip = useRef<HTMLDivElement>(null), held = useRef<{ part: "from" | "to" | "all"; start: number; was: Window } | null>(null);
  const month = (x: number) => { const box = strip.current!.getBoundingClientRect(); return ((x - box.left) / box.width) * MONTHS; }, inside = (value: number) => Math.max(0, Math.min(MONTHS - 1, value));
  const down = (event: React.PointerEvent) => {
    if (event.button) return; const at = month(event.clientX), reach = Math.max(0.7, (30 / strip.current!.clientWidth) * MONTHS), near = [Math.abs(at - from), Math.abs(at - to - 1)]; let part: "from" | "to" | "all" = Math.min(...near) < reach ? near[0] <= near[1] ? "from" : "to" : "all", was: Window = [from, to];
    // A touch outside the window brings it there.
    if (part === "all" && (at < from || at > to + 1)) { const wide = to - from, next = Math.max(0, Math.min(MONTHS - 1 - wide, Math.round(at - wide / 2 - 0.5))); was = [next, next + wide]; onMove(was); part = "all"; }
    held.current = { part, start: at, was }; event.currentTarget.setPointerCapture(event.pointerId);
  };
  const drag = (event: React.PointerEvent) => {
    const hand = held.current; if (!hand) return; const at = month(event.clientX), [a, b] = hand.was;
    if (hand.part === "from") onMove([Math.min(to, inside(Math.round(at))), to]); else if (hand.part === "to") onMove([from, Math.max(from, inside(Math.round(at) - 1))]); else { const by = Math.max(-a, Math.min(MONTHS - 1 - b, Math.round(at - hand.start))); onMove([a + by, b + by]); }
  };
  const keys = (part: "from" | "to") => (event: React.KeyboardEvent) => { const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key]; if (!by) return; event.preventDefault(); if (event.shiftKey) { if (from + by >= 0 && to + by < MONTHS) onMove([from + by, to + by]); } else if (part === "from") onMove([Math.max(0, Math.min(to, from + by)), to]); else onMove([from, Math.min(MONTHS - 1, Math.max(from, to + by))]); };
  const box = (window: Window) => ({ "--from": window[0], "--count": window[1] - window[0] + 1 } as React.CSSProperties), told = (value: number) => value < 6 ? `${monthName(value)}, the year before harvest` : `${monthName(value)}, harvest year`;
  return <div className={styles.months}>
    <p className={styles.years} aria-hidden="true"><span>Year before</span><span>Harvest year</span></p>
    <div ref={strip} className={styles.strip} onPointerDown={down} onPointerMove={drag} onPointerUp={() => { held.current = null; }} onPointerCancel={() => { held.current = null; }}>
      {Array.from({ length: MONTHS }, (_, i) => <span key={i} data-in={i >= from && i <= to} aria-hidden="true"><b>{monthName(i).slice(0, 3)}</b><i>{monthName(i)[0]}</i></span>)}
      {guess && <div className={styles.guess} style={box(guess)}><span>Your guess</span></div>}
      <div className={styles.window} style={box([from, to])}>
        <button type="button" role="slider" aria-label={`First month of rain for the ${crop}`} aria-valuemin={0} aria-valuemax={to} aria-valuenow={from} aria-valuetext={told(from)} onKeyDown={keys("from")} /><button type="button" role="slider" aria-label={`Last month of rain for the ${crop}`} aria-valuemin={from} aria-valuemax={MONTHS - 1} aria-valuenow={to} aria-valuetext={told(to)} onKeyDown={keys("to")} />
      </div>
    </div>
    <p className={styles.unseen} role="status">Rain from {windowWords([from, to])}</p>
  </div>;
}
