"use client";

// The Drill. Touch a place, stack a guess in chalk, hold to cut down through the nearest driller's log, and stand the
// column beside the guess. Every control is an ordinary button, and every layer is also a line of text.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { drawn, type ArriveMap } from "../arrive-model";
import { milesBetween, undrawn, type Surface } from "../light-table-model";
import { inside } from "./place";
import { ChalkBlock, ChalkDefs } from "./chalk";
import { findLog, type Tile } from "./drill-data";
import { away, capital, compare, finding, GUESSES, list, plainFeet, sureness, type Found, type Guess } from "./drill-model";
import type { DrillScene, Inset, Layout } from "./drill-scene";
import { columnPainter } from "./column-paint";
import { TakeAway } from "./fact-card";
import { drillFact, drillTable } from "./lab-facts";
import { labSearch, placeOf, placeState } from "./lab-state.mjs";
import styles from "./field-lab.module.css";

export type DrillFiles = Readonly<{ map: ArriveMap; ground: Readonly<{ href: string; step: number; width: number; height: number }>; surface: string; index: Readonly<{ tiles: readonly Tile[]; spots: string; logs: Readonly<{ logs: number; half: number; ninetieth: number }>; edition: string }> }>;
type Place = Readonly<{ lon: number; lat: number; x: number; y: number }>;
type Phase = "where" | "guess" | "drill" | "table";
const CITIES = ["Wichita", "Topeka", "Garden City", "Hays", "Salina", "Dodge City", "Goodland", "Pittsburg", "Liberal", "Emporia"], MOST = 5;

export function Drill({ map, ground, surface: surfaceHref, index, start: linked }: DrillFiles & { start: string | null }) {
  const start = useMemo(() => linked ? placeOf({ at: linked }) : null, [linked]);
  const [phase, setPhase] = useState<Phase>("where"), [place, setPlace] = useState<Place | null>(null), [found, setFound] = useState<Found | null>(null), [last, setLast] = useState<{ found: Found; near: string } | null>(null), [guess, setGuess] = useState<readonly Guess[]>([]);
  const [layer, setLayer] = useState(-1), [running, setRunning] = useState(false), [surface, setSurface] = useState<Surface | null>(null), [trouble, setTrouble] = useState(""), [beside, setBeside] = useState<"guess" | "last">("guess"), [deeper, setDeeper] = useState<Found | null>(null), [moved, setMoved] = useState(false), [busy, setBusy] = useState(false), [ready, setReady] = useState(false);
  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), count = useRef<HTMLSpanElement>(null), labels = useRef<HTMLDivElement>(null), chalk = useRef<HTMLDivElement>(null), names = useRef<HTMLDivElement>(null), feetNames = useRef<HTMLDivElement>(null), panel = useRef<HTMLElement>(null), controls = useRef<HTMLDivElement>(null), scene = useRef<DrillScene | null>(null), go = useRef<HTMLButtonElement>(null);
  const latest = useRef({ phase, found, layer, beside, last }); useEffect(() => { latest.current = { phase, found, layer, beside, last }; });
  const depth = useRef(0), free = useRef<Inset | null>(null), reduced = useRef(false), job = useRef(0), nearName = useRef("");

  // ---- Choosing a place ----
  const settle = useCallback(async (next: Place, given?: Found) => {
    const turn = ++job.current; setTrouble(""); setBusy(true); setPlace(next); setMoved(Boolean(given)); scene.current?.aim(next);
    history.replaceState(null, "", `${location.pathname}${labSearch(placeState(next.lon, next.lat))}`);
    try {
      const [log] = await Promise.all([given ?? findLog(index.tiles, [next.lon, next.lat]), new Promise(done => setTimeout(done, given || reduced.current ? 0 : 650))]); if (turn !== job.current) return;
      if (!log) { setTrouble("No driller's log was found near there. Try another spot."); setBusy(false); return; }
      const before = latest.current; if (before.found && before.phase === "table") setLast({ found: before.found, near: nearName.current });
      await scene.current?.descend(log.log); if (turn !== job.current) return;
      depth.current = 0; setFound(log); setLayer(-1); setGuess([]); setDeeper(null); setBeside("guess"); setPhase("guess"); setBusy(false);
    } catch { if (turn === job.current) { setTrouble("The drill logs did not load. Check your connection and touch the spot again."); setBusy(false); } }
  }, [index]);
  const pick = useCallback((x: number, y: number) => { if (latest.current.phase !== "where") return; const [lon, lat] = undrawn(map, x, y); void settle({ lon, lat, x, y }); }, [map, settle]);
  const again = () => { job.current++; scene.current?.map(); history.replaceState(null, "", `${location.pathname}?tool=drill`); if (found) setLast({ found, near }); setPhase("where"); setPlace(null); setTrouble(""); };

  const county = useMemo(() => place && map.counties.find(item => inside(item.path, place.x, place.y)), [map, place]);
  const near = (() => {
    const at = found?.log ?? place; if (!surface || !at) return county?.name ?? "";
    const best = surface.towns.reduce((close, town) => { const far = milesBetween(at.lon, at.lat, town[0], town[1]); return far < close.far ? { far, name: town[3] } : close; }, { far: Infinity, name: "" }); return `Near ${best.name}`;
  })();
  useEffect(() => { nearName.current = near; }, [near]);

  // ---- The words that stand on the picture, moved without redrawing the page ----
  const place3d = useCallback((layout: Layout) => {
    const now = latest.current, log = now.found?.log, wide = root.current?.clientWidth ?? 0, tall = root.current?.clientHeight ?? 0;
    if (names.current) { const kept = names.current; layout.names.forEach(({ name, x, y }) => { const node = kept.querySelector<HTMLElement>(`[data-name="${name}"]`); if (node) { node.style.transform = `translate(${Math.max(name.length * 4 + 4, Math.min(wide - name.length * 4 - 4, x)).toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`; } }); kept.style.opacity = layout.names.length ? "1" : "0"; }
    if (count.current && layout.stage === "hole") count.current.textContent = Math.floor(layout.feet).toLocaleString("en-US");
    const box = chalk.current; if (box && layout.ring && layout.now) {
      const drilling = now.phase === "drill"; let x = layout.ring.x, top = layout.ground + 16, width = layout.ring.half * 2, height = Math.max(120, Math.min(tall * 0.42, tall - top - (controls.current?.offsetHeight ?? 0) - 28));
      if (drilling) { width = Math.min(wide < 760 ? 40 : 84, width); height = width * 2.6; x = wide < 760 ? Math.max(width / 2 + 10, layout.ring.x - layout.ring.half * 1.5) : Math.max(28, wide * 0.07) + width / 2; top = tall * (wide < 760 ? 0.32 : 0.42); }
      if (now.phase === "table" && layout.beside) { width = layout.now.half * 2; x = layout.beside.x; top = layout.beside.top; height = Math.max(6, layout.beside.bottom - layout.beside.top); }
      box.style.transform = `translate(${(x - width / 2).toFixed(1)}px, ${top.toFixed(1)}px)`; box.style.width = `${width.toFixed(1)}px`; box.style.height = `${height.toFixed(1)}px`; box.style.opacity = now.phase === "table" && (now.beside === "last" || top < 40) ? "0" : "1";
    }
    const under = feetNames.current; if (under && layout.now && layout.beside) { const [left, right] = under.children as unknown as HTMLElement[]; for (const [node, spot] of [[left, layout.beside], [right, layout.now]] as const) if (node) node.style.transform = `translate(${spot.x.toFixed(1)}px, ${(layout.now.bottom + 14).toFixed(1)}px) translateX(-50%)`; under.style.opacity = layout.stage === "table" && layout.settled ? "1" : "0"; }
    // Each layer's words stand beside it. Where layers are too thin for all the words, the thickest win; the list has them all.
    const host = labels.current; if (host && log && layout.now) {
      const rows = [...host.children] as HTMLElement[], x = (layout.stage === "table" ? layout.now.x + layout.now.half : layout.ring!.x + layout.ring!.half * 1.32) + (wide < 760 ? 12 : 26), floor = layout.stage === "table" ? layout.now.bottom : layout.ring!.bottom;
      const seen = log.layers.map((item, i) => { const reached = layout.stage === "table" ? item.bottom : Math.min(item.bottom, layout.feet), a = Math.max(wide < 760 ? 130 : 110, layout.yOf(item.top)), b = Math.min(floor, layout.yOf(reached)); return { i, y: (a + b) / 2, thick: b - a, on: item.words !== null && (layout.stage === "table" || layout.feet > item.top + 1e-6) && b > a + 0.5 }; });
      const taken: [number, number][] = [], current = layout.stage === "hole" ? now.layer : -1; const order = seen.filter(item => item.on).sort((a, b) => Number(b.i === current) - Number(a.i === current) || b.thick - a.thick), shown = new Set<number>();
      for (const item of order) { const high = rows[item.i].offsetHeight || 40; if (taken.some(([y, h]) => Math.abs(y - item.y) < (h + high) / 2 + 3)) continue; taken.push([item.y, high]); shown.add(item.i); }
      rows.forEach((node, i) => { node.style.opacity = shown.has(i) ? "1" : "0"; node.style.transitionDuration = shown.has(i) ? "" : "0s"; node.dataset.now = String(i === current); if (shown.has(i)) node.style.transform = `translate(${x.toFixed(1)}px, ${seen[i].y.toFixed(1)}px) translateY(-50%)`; });
    }
  }, []);
  const onFeet = useCallback((feet: number, at: number, done: boolean) => {
    depth.current = feet;
    if (latest.current.layer !== at) { latest.current.layer = at; setLayer(at); }
    if (done) { setRunning(false); setTimeout(() => { setPhase("table"); const next = latest.current.last ? "last" : "guess"; setBeside(next); scene.current?.table(next); }, reduced.current ? 0 : 900); }
  }, []);

  useEffect(() => {
    let gone = false; reduced.current = matchMedia("(prefers-reduced-motion: reduce)").matches;
    void (async () => {
      const top = await fetch(surfaceHref).then(response => response.json() as Promise<Surface>).catch(() => null); if (gone) return; setSurface(top);
      const cities = CITIES.flatMap(name => { const town = top?.towns.find(item => item[3] === name); return town ? [[name, ...drawn(map, town[0], town[1])] as const] : []; });
      const options = { host: stage.current!, map, ground, spots: index.spots, cities, reduced: reduced.current, onPick: pick, onFeet, onLayout: place3d };
      // If the 3D graphics stop, the flat drill takes over at the same depth, or with the same columns on the table.
      const flat = async () => { const { startFlatDrill } = await import("./drill-flat"); return startFlatDrill({ ...options, from: () => { const { found: own, phase: at, beside: what, last: other } = latest.current; return own && at !== "where" ? { log: own.log, last: other?.found.log ?? null, feet: depth.current, table: at === "table" ? what : null, inset: free.current } : null; } }); };
      let made: DrillScene;
      try { made = await (await import("./drill-scene")).startDrill({ ...options, onLost: () => { scene.current?.dispose(); scene.current = null; void flat().then(next => { if (gone) next.dispose(); else { scene.current = next; setRunning(false); } }); } }); } catch { made = await flat(); }
      if (gone) { made.dispose(); return; } scene.current = made; setReady(true);
      if (start) { const [x, y] = drawn(map, ...start); if (map.counties.some(item => inside(item.path, x, y))) void settle({ lon: start[0], lat: start[1], x, y }); }
    })();
    return () => { gone = true; scene.current?.dispose(); scene.current = null; };
  }, [map, ground, surfaceHref, index, start, pick, onFeet, place3d, settle]);

  // The picture stands in the part of the screen the words leave free.
  useEffect(() => {
    const measure = () => {
      const box = root.current?.getBoundingClientRect(); if (!box) return; const phone = box.width < 760, card = panel.current?.getBoundingClientRect(), foot = controls.current?.offsetHeight ?? 0;
      const inset: Inset = phase === "where" ? { top: phone ? 150 : 148, right: phone ? 4 : 20, bottom: foot + (phone ? 40 : 10), left: phone ? 4 : 20 } : phase === "table" ? phone ? { top: 78, right: 132, bottom: (card ? box.bottom - card.top : 260) + 44, left: 6 } : { top: 110, right: (card ? box.right - card.left : 380) + 230, bottom: 84, left: 30 } : { top: phone ? 150 : 120, right: phone && phase === "drill" ? 134 : phone ? 8 : 30, bottom: foot + 16, left: phone && phase === "drill" ? 24 : phone ? 8 : 30 };
      free.current = inset; scene.current?.inset(inset);
    };
    measure(); const watch = new ResizeObserver(measure); for (const node of [root.current, panel.current, controls.current]) if (node) watch.observe(node); return () => watch.disconnect();
  }, [phase, ready, found]);

  // A deeper log nearby is offered when this one is short.
  useEffect(() => { if (phase !== "table" || !found || found.log.depth >= 40) return; let gone = false; const { log } = found; findLog(index.tiles, [log.lon, log.lat], Math.max(60, log.depth * 3)).then(next => { if (!gone && next && next.miles < 12) setDeeper(next); }, () => undefined); return () => { gone = true; }; }, [phase, found, index]);

  // ---- The hold button: hold it, or tap once to let it run and again to stop ----
  const pressed = useRef(0), latched = useRef(false);
  const press = (time: number) => { if (!guess.length) return; if (latched.current && running) { latched.current = false; pressed.current = 0; run(false); return; } pressed.current = time; latched.current = false; run(true); };
  const run = (on: boolean) => { if (reduced.current) { if (on) { setPhase("drill"); scene.current?.step(); } return; } if (on) setPhase("drill"); setRunning(on); scene.current?.hold(on); };
  const release = (time: number) => { if (!pressed.current) return; const quick = time - pressed.current < 280; pressed.current = 0; if (quick) latched.current = true; else run(false); };

  const log = found?.log, now = log && layer >= 0 ? log.layers[layer] : null, same = log && compare(guess, log), add = (kind: Guess) => setGuess(old => old.length < MOST ? [...old, kind] : old);
  const heading = phase === "where" ? "What is under Kansas?" : phase === "guess" ? "What do you think is down there?" : null;
  const caption = trouble || (phase === "where" ? busy ? "Finding the nearest driller's log" : !ready ? "Laying out the map of Kansas" : `Touch a spot to drill there. Gold is where drillers left ${index.logs.logs.toLocaleString("en-US")} written logs.` : phase === "guess" ? guess.length ? guess.length < MOST ? "Add another layer below it, or start drilling." : "That is your guess. Now hold to drill." : `${near}. Stack your guess from the top down.` : "");

  return <div ref={root} className={styles.drill} data-phase={phase} data-running={running}>
    <ChalkDefs />
    <div ref={stage} className={styles.stage} />
    <div ref={names} className={styles.cities} aria-hidden="true">{CITIES.map(name => <span key={name} data-name={name}>{name}</span>)}</div>

    <header className={styles.head}>
      {heading ? <h1>{heading}</h1> : phase === "drill" ? <h1 className={styles.feet}><span ref={count}>0</span> <small>feet down</small></h1> : <h1 className={styles.small}>{near}, {county?.name}</h1>}
      {phase !== "drill" && <p role="status">{caption}</p>}
      <p className={styles.unseen} role="status">{phase === "drill" && now ? now.words === null ? "Nothing written down here" : `${plainFeet(now.top)}: ${now.words}` : ""}</p>
    </header>

    {phase !== "where" && <div ref={chalk} className={styles.chalk} data-phase={phase} data-empty={!guess.length}>
      {guess.map((kind, i) => phase === "guess" ? <button key={i} type="button" onClick={() => setGuess(guess.filter((_, k) => k !== i))} aria-label={`Take ${kind} off, layer ${i + 1}`}><ChalkBlock kind={kind} first={!i} last={i === guess.length - 1} /><span>{capital(kind)}</span></button> : <div key={i}><ChalkBlock kind={kind} first={!i} last={i === guess.length - 1} />{phase === "table" && <span>{capital(kind)}</span>}</div>)}
    </div>}
    {log && (phase === "drill" || phase === "table") && <div ref={labels} className={styles.labels} aria-hidden="true">{log.layers.map((item, i) => <p key={i}><b>{item.words === null ? "" : capital(item.words)}</b><i>{plainFeet(item.top).replace(/ f.*/, "")} to {plainFeet(item.bottom)}</i></p>)}</div>}
    {log && phase === "table" && <div ref={feetNames} className={styles.under} aria-hidden="true"><p>{beside === "last" && last ? <><b>{last.near}</b>{plainFeet(last.found.log.depth)}</> : <b>Your guess</b>}</p><p><b>{beside === "last" ? near : "Driller's log"}</b>{plainFeet(log.depth)}</p></div>}

    {phase === "table" && log && found && same && <section ref={panel} className={styles.panel} aria-label="What the log says">
      <p className={styles.big}>{finding(log)}</p>
      {log.depth < 30 && <p>Short holes are common. Half of these logs stop by {index.logs.half} feet.</p>}
      <p>{same.both.length ? `You both have ${list(same.both)}. ` : ""}{same.guess.length ? `You also drew ${list(same.guess)}. ` : ""}{same.log.length ? `The driller ${same.both.length ? "also " : ""}wrote ${list(same.log)}.` : ""}</p>
      <p className={styles.sure}>{sureness(log, found.miles, moved)} <a href={log.link}>See the state&rsquo;s record</a></p>
      <div className={styles.buttons}>
        <button type="button" className={styles.main} onClick={again}>Drill another place</button>
        {deeper && <button type="button" onClick={() => { const [x, y] = drawn(map, deeper.log.lon, deeper.log.lat); void settle({ lon: deeper.log.lon, lat: deeper.log.lat, x, y }, { log: deeper.log, miles: deeper.miles }); }}>Try a {plainFeet(deeper.log.depth).replace(" feet", "-foot")} hole {away(deeper.miles)} away</button>}
        {last && <button type="button" onClick={() => { const next = beside === "last" ? "guess" : "last"; setBeside(next); scene.current?.table(next); }}>{beside === "last" ? "Compare with my guess" : "Compare with my last hole"}</button>}
      </div>
      <div className={styles.take}><TakeAway take={{ fact: drillFact(log, near), state: placeState(log.lon, log.lat), file: `kansas-${log.id}`, table: () => drillTable(log, index.edition), art: draw => { columnPainter(draw).column(log, 210, 80, 130, 1040 / log.depth, log.depth, 1200, null); return { x: 420, y: 150, width: 710, size: 1.22 }; } }} /></div>
      <details><summary>All {log.written} layers, in the driller&rsquo;s words</summary><ol>{log.layers.map((item, i) => <li key={i}><button type="button" onClick={() => scene.current?.choose(i)} onBlur={() => scene.current?.choose(null)}><i>{plainFeet(item.top).replace(/ f.*/, "")} to {plainFeet(item.bottom)}</i> {item.words === null ? "Nothing written down" : capital(item.words)}</button></li>)}</ol></details>
      <details><summary>How this is drawn</summary><p>The depths and words come from the Kansas Geological Survey&rsquo;s water well records (WWC5), edition of {index.edition}. Each layer&rsquo;s color follows the driller&rsquo;s words. The grain is a picture of that material, not of this sample. The pace of the drill is ours: slower where the words mean harder ground. When a driller named two materials, both are drawn in patches. Layers with no plain material name are gray with a slanted line. Nothing is drawn between two holes, because nobody wrote that down.</p><p>The source of this material is the Kansas Geological Survey website at <a href="https://www.kgs.ku.edu/">kgs.ku.edu</a>. All Rights Reserved.</p><p>More: <a href="/light-table">pull Kansas apart on the Light Table</a>.</p></details>
    </section>}

    {phase !== "table" && <div ref={controls} className={styles.controls}>
      {phase === "where" && <label className={styles.county}><span>Or choose a county</span><select value="" disabled={!ready || busy} onChange={event => { const item = map.counties.find(row => row.fips === event.target.value); if (item) pick(item.label[0], item.label[1]); }}><option value="">All 105</option>{map.counties.map(item => <option key={item.fips} value={item.fips}>{item.name}</option>)}</select></label>}
      {phase === "guess" && <div className={styles.tray} role="group" aria-label="Add a layer to your guess">{GUESSES.map(kind => <button key={kind} type="button" disabled={guess.length >= MOST} onClick={() => add(kind)}><i><ChalkBlock kind={kind} /></i>{capital(kind)}</button>)}</div>}
      {(phase === "guess" || phase === "drill") && <button ref={go} type="button" className={styles.hold} disabled={!guess.length} aria-pressed={running}
        onPointerDown={event => { if (event.button) return; event.currentTarget.setPointerCapture(event.pointerId); press(event.timeStamp); }} onPointerUp={event => release(event.timeStamp)} onPointerCancel={() => { pressed.current = 0; run(false); }} onContextMenu={event => event.preventDefault()}
        onKeyDown={event => { if ((event.key === " " || event.key === "Enter") && !event.repeat) press(event.timeStamp); if (event.key === " " || event.key === "Enter") event.preventDefault(); }} onKeyUp={event => { if (event.key === " " || event.key === "Enter") { event.preventDefault(); release(event.timeStamp); } }}>{running ? "Drilling" : phase === "drill" ? "Hold to keep going" : "Hold to drill"}</button>}
    </div>}
  </div>;
}
