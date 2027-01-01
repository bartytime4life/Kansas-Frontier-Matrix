"use client";

// The Drill. Touch a place, stack a guess in chalk, hold to cut down through the nearest driller's log, and stand the
// column beside the guess. Every control is an ordinary button, and every layer is also a line of text.
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { drawn, type ArriveMap } from "../arrive-model";
import { milesBetween, undrawn, type Surface } from "../light-table-model";
import { inside } from "./place";
import { ChalkBlock, ChalkDefs } from "./chalk";
import { findLog, type Tile } from "./drill-data";
import { deepIndex, findDeep, mineFile, waterLevel } from "./deep-data";
import { deepFinding, deepSureness, guessFeet, guessWords, GUESS_STEP, kindName, layerFeet, LONG_VIEW, UNWRITTEN, type FoundDeep } from "./deep-model";
import { BUILT, fromHere, mineHead, MINES, nearestMine, needsWarning, STAY_OUT, acresWords, type BuiltMine, type Mine, type NearMine } from "./mine-model";
import { MineLand, paintLand, paintMine } from "./mine-land";
import { NAMES_GUIDE } from "./rock-names";
import about from "./deep.generated.json";
import { away, capital, compare, finding, GUESSES, specialOf, list, plainFeet, sureness, type Found, type Guess } from "./drill-model";
import type { DrillScene, Inset, Layout } from "./drill-scene";
import { columnPainter } from "./column-paint";
import { nearestRiver, type Goal } from "./next-step";
import { TakeAway } from "./fact-card";
import { deepFact, deepTable, drillFact, drillTable, landFact, landTable, mineFact, mineTable, MINE_SOURCES } from "./lab-facts";
import { labSearch, mineState, placeOf, placeState } from "./lab-state.mjs";
import styles from "./field-lab.module.css";

export type DrillFiles = Readonly<{ map: ArriveMap; ground: Readonly<{ href: string; step: number; width: number; height: number }>; surface: string; index: Readonly<{ tiles: readonly Tile[]; spots: string; logs: Readonly<{ logs: number; half: number; ninetieth: number }>; edition: string }> }>;
type Place = Readonly<{ lon: number; lat: number; x: number; y: number }>;
type Phase = "where" | "guess" | "drill" | "table" | "deepguess" | "deep" | "deeptable" | "land";
/** How many named rocks a hole needs before it counts as one with its rock written down. */
const NAMES = 3;
const DEEP: readonly Phase[] = ["deepguess", "deep", "deeptable"], MARKS = Array.from({ length: 11 }, (_, i) => i * 1000);
const plainDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
const CITIES = ["Wichita", "Topeka", "Garden City", "Hays", "Salina", "Dodge City", "Goodland", "Pittsburg", "Liberal", "Emporia"], MOST = 5;

export function Drill({ map, ground, surface: surfaceHref, index, start: linked, further, mine: linkedMine, onNext }: DrillFiles & { start: string | null; further: "deep" | "named" | "land" | null; mine: BuiltMine | null; onNext: (goal: Goal) => void }) {
  const start = useMemo(() => linked ? placeOf({ at: linked }) : null, [linked]);
  const [phase, setPhase] = useState<Phase>("where"), [place, setPlace] = useState<Place | null>(null), [found, setFound] = useState<Found | null>(null), [last, setLast] = useState<{ found: Found; near: string } | null>(null), [guess, setGuess] = useState<readonly Guess[]>([]);
  const [layer, setLayer] = useState(-1), [running, setRunning] = useState(false), [surface, setSurface] = useState<Surface | null>(null), [trouble, setTrouble] = useState(""), [beside, setBeside] = useState<"guess" | "last">("guess"), [deeper, setDeeper] = useState<Found | null>(null), [moved, setMoved] = useState(false), [busy, setBusy] = useState(false), [ready, setReady] = useState(false);
  const [far, setFar] = useState<FoundDeep | null>(null), [mark, setMark] = useState(0), [edition, setEdition] = useState("");
  const [water, setWater] = useState<number | null>(null), [mine, setMine] = useState<Mine | null>(null), [nearby, setNearby] = useState<NearMine | null>(null), [choosing, setChoosing] = useState(false), [named, setNamed] = useState<FoundDeep | null>(null), [byName, setByName] = useState(false), [landed, setLanded] = useState(false);
  const ruler = useRef<HTMLDivElement>(null), line = useRef<HTMLDivElement>(null), farLabels = useRef<HTMLDivElement>(null), heads = useRef<HTMLDivElement>(null), lay = useRef<Layout | null>(null), straight = useRef(further), waterLine = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), count = useRef<HTMLSpanElement>(null), labels = useRef<HTMLDivElement>(null), chalk = useRef<HTMLDivElement>(null), names = useRef<HTMLDivElement>(null), feetNames = useRef<HTMLDivElement>(null), panel = useRef<HTMLElement>(null), controls = useRef<HTMLDivElement>(null), scene = useRef<DrillScene | null>(null), go = useRef<HTMLButtonElement>(null);
  const latest = useRef({ phase, found, layer, beside, last, far, mark, water, mine }); useEffect(() => { latest.current = { phase, found, layer, beside, last, far, mark, water, mine }; });
  const depth = useRef(0), free = useRef<Inset | null>(null), reduced = useRef(false), job = useRef(0), nearName = useRef("");

  // ---- Choosing a place ----
  const settle = useCallback(async (next: Place, given?: Found) => {
    const turn = ++job.current; setTrouble(""); setBusy(true); setPlace(next); setMoved(Boolean(given)); scene.current?.aim(next);
    history.replaceState(null, "", `${location.pathname}${labSearch(placeState(next.lon, next.lat))}`);
    try {
      const [log] = await Promise.all([given ?? findLog(index.tiles, [next.lon, next.lat]), new Promise(done => setTimeout(done, given || reduced.current ? 0 : 650))]); if (turn !== job.current) return;
      if (!log) { setTrouble("No driller's log was found near there. Try another spot."); setBusy(false); return; }
      const before = latest.current; if (before.found && !before.mine && before.phase === "table") setLast({ found: before.found, near: nearName.current });
      await scene.current?.descend(log.log); if (turn !== job.current) return;
      depth.current = 0; setFound(log); setLayer(-1); setGuess([]); setDeeper(null); setFar(null); setMark(0); setWater(null); setMine(null); setNearby(null); setBeside("guess"); setLanded(false); setPhase("guess"); setBusy(false);
      // The water level is a small extra: without it the well is drawn as before.
      const tile = index.tiles.find(([, west, south, east, north]) => log.log.lon >= west && log.log.lon < east && log.log.lat >= south && log.log.lat < north); if (tile) waterLevel(tile[0], log.log.id).then(level => { if (turn === job.current && level !== null && level < log.log.depth) setWater(level); }, () => undefined);
    } catch { if (turn === job.current) { setTrouble("The drill logs did not load. Check your connection and touch the spot again."); setBusy(false); } }
  }, [index]);
  const pick = useCallback((x: number, y: number) => { if (latest.current.phase !== "where") return; const [lon, lat] = undrawn(map, x, y); void settle({ lon, lat, x, y }); }, [map, settle]);
  // ---- Drill into a mine: one of three places where the depth is in print ----
  const enter = useCallback(async (next: Mine) => {
    const turn = ++job.current, [x, y] = drawn(map, next.lon, next.lat); setTrouble(""); setBusy(true); setChoosing(false); setPlace({ lon: next.lon, lat: next.lat, x, y }); if (latest.current.phase !== "where") scene.current?.map(); scene.current?.aim({ x, y }); setPhase("where");
    history.replaceState(null, "", `${location.pathname}${labSearch(mineState(next.id))}`); await new Promise(done => setTimeout(done, reduced.current ? 0 : 650)); if (turn !== job.current) return; await scene.current?.descend(next.log); if (turn !== job.current) return;
    depth.current = 0; setFound({ log: next.log, miles: 0 }); setMine(next); setLayer(-1); setGuess([]); setDeeper(null); setFar(null); setMark(0); setWater(null); setNearby(null); setBeside("guess"); setLanded(false); setPhase("guess"); setBusy(false);
  }, [map]);
  const again = () => { job.current++; scene.current?.map(); history.replaceState(null, "", `${location.pathname}?tool=drill`); if (found && !mine) setLast({ found, near }); setPhase("where"); setPlace(null); setMine(null); setNearby(null); setWater(null); setFar(null); setMark(0); setTrouble(""); };

  // ---- Keep going down: the nearest deeper hole, a different one, beside the finished well ----
  const goDeep = useCallback(async (written = false) => {
    const own = latest.current.found?.log; if (!own) return; const turn = ++job.current; setTrouble(""); setBusy(true);
    try {
      const [next, index2] = await Promise.all([findDeep([own.lon, own.lat], own.depth + 1, written ? NAMES : 0), deepIndex()]); if (turn !== job.current) return;
      if (!next) { setTrouble("No deeper hole is on record near here."); setBusy(false); return; }
      setEdition(index2.edition); setFar(next); setByName(written); setNamed(null); setMark(0); setLayer(-1); depth.current = 0; setLanded(false); setPhase("deepguess"); history.replaceState(null, "", `${location.pathname}${labSearch(placeState(own.lon, own.lat, written ? "named" : "deep"))}`);
      await scene.current?.deepen(next.log); if (turn === job.current) setBusy(false);
    } catch { if (turn === job.current) { setTrouble("The deep holes did not load. Check your connection and try again."); setBusy(false); } }
  }, []);
  // ---- The mine near the well: an outline or a mark lying on the land ----
  const showLand = useCallback(() => { const own = latest.current.found?.log; if (!own) return; setPhase("land"); history.replaceState(null, "", `${location.pathname}${labSearch(placeState(own.lon, own.lat, "land"))}`); }, []);
  const lookForMine = useCallback(async () => { const own = latest.current.found?.log; if (!own) return null; const turn = job.current, next = nearestMine(await mineFile(), [own.lon, own.lat]); if (turn === job.current) setNearby(next); return turn === job.current ? next : null; }, []);
  useEffect(() => { if (phase === "deeptable") lookForMine().catch(() => undefined); }, [phase, lookForMine]);
  // The answer leads on to the nearest river with a gauge.
  const [river, setRiver] = useState<Awaited<ReturnType<typeof nearestRiver>> | null>(null), ended = phase === "deeptable" || phase === "land" || (phase === "table" && mine !== null), at = found?.log ?? place;
  useEffect(() => { if (!ended || !at) return; let gone = false; nearestRiver(map, at.lon, at.lat).then(next => { if (!gone) setRiver(next); }, () => undefined); return () => { gone = true; setRiver(null); }; }, [ended, at, map]);
  // When nobody wrote down the rock, the nearest hole where somebody did is one tap away.
  useEffect(() => { if (phase !== "deeptable" || !found || !far || far.log.written) return; let gone = false; const { log } = found; findDeep([log.lon, log.lat], log.depth + 1, NAMES).then(next => { if (!gone && next && next.miles < 6) setNamed(next); }, () => undefined); return () => { gone = true; }; }, [phase, found, far]);
  const markAt = (clientY: number) => { const box = root.current?.getBoundingClientRect(), now = lay.current; if (!box || now?.stage !== "deep") return; const top = now.yOf(0); setMark(guessFeet(((clientY - box.top - top) / (now.yOf(LONG_VIEW) - top)) * LONG_VIEW)); };
  // The chalk line moves from anywhere on the ground, and from its own handle, which lies on top.
  const drag = { onPointerDown: (event: PointerEvent<HTMLElement>) => { event.currentTarget.setPointerCapture(event.pointerId); markAt(event.clientY); }, onPointerMove: (event: PointerEvent<HTMLElement>) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) markAt(event.clientY); } };

  const county = useMemo(() => place && map.counties.find(item => inside(item.path, place.x, place.y)), [map, place]);
  const near = (() => {
    if (mine) return mine.near;
    const at = found?.log ?? place; if (!surface || !at) return county?.name ?? "";
    const best = surface.towns.reduce((close, town) => { const far = milesBetween(at.lon, at.lat, town[0], town[1]); return far < close.far ? { far, name: town[3] } : close; }, { far: Infinity, name: "" }); return `Near ${best.name}`;
  })();
  useEffect(() => { nearName.current = near; }, [near]);

  // ---- The words that stand on the picture, moved without redrawing the page ----
  const place3d = useCallback((layout: Layout) => {
    const now = latest.current, log = now.found?.log, wide = root.current?.clientWidth ?? 0, tall = root.current?.clientHeight ?? 0; lay.current = layout;
    if (layout.stage === "deep") {
      if (names.current) names.current.style.opacity = "0"; if (chalk.current) chalk.current.style.opacity = "0"; if (count.current) count.current.textContent = Math.floor(layout.feet).toLocaleString("en-US");
      const shown = layout.settled ? "1" : "0", left = wide < 760 ? 12 : Math.max(24, (layout.beside?.x ?? 0) - (layout.beside?.half ?? 0) - 190), end = layout.now!.x + layout.now!.half * 1.9;
      if (ruler.current) { ruler.current.style.opacity = shown; const room = Math.abs(layout.yOf(1000) - layout.yOf(0)); for (const node of ruler.current.children as unknown as HTMLElement[]) { const feet = Number(node.dataset.feet), y = layout.yOf(feet); node.style.opacity = y < tall - Math.max(20, (free.current?.bottom ?? 0) - 6) && y >= layout.ground - 1 && (room > 26 || feet % 2000 === 0) ? "1" : "0"; node.style.transform = `translate(${left.toFixed(1)}px, ${y.toFixed(1)}px)`; node.style.width = `${(end - left).toFixed(1)}px`; } }
      if (line.current) { const y = layout.yOf(now.mark || Math.max(500, (log?.depth ?? 0) + 200)); line.current.style.opacity = shown; line.current.style.transform = `translate(${left.toFixed(1)}px, ${y.toFixed(1)}px)`; line.current.style.width = `${(end - left).toFixed(1)}px`; }
      if (heads.current) { const [a, b] = heads.current.children as unknown as HTMLElement[]; heads.current.style.opacity = shown; const middle = (layout.beside!.x + layout.now!.x) / 2; for (const [node, x, back] of [[a, middle - 9, -100], [b, middle + 9, 0]] as const) if (node) node.style.transform = `translate(${x.toFixed(1)}px, ${(layout.ground - 10).toFixed(1)}px) translate(${back}%, -100%)`; }
      const host = farLabels.current, own = now.far?.log; if (host && own) {
        const rows = [...host.children] as HTMLElement[], x = layout.now!.x + layout.now!.half * 1.35 + (wide < 760 ? 10 : 20), current = now.phase === "deep" ? now.layer : -1, seen = own.layers.map((item, i) => { const a = layout.yOf(item.top), b = layout.yOf(Math.min(item.bottom, layout.feet)); return { i, y: item.open ? a + Math.min(20, (b - a) / 2) : (a + b) / 2, thick: b - a, rare: specialOf(item) !== null, on: layout.feet > item.top + 1e-6 && b > a }; }).filter(item => item.on).map(item => ({ ...item, y: Math.max(item.y, layout.ground + (rows[item.i]?.offsetHeight || 38) / 2 + 3) })).sort((a, b) => Number(b.i === current) - Number(a.i === current) || Number(b.rare) - Number(a.rare) || b.thick - a.thick), taken: [number, number][] = [], kept = new Map<number, number>();
        for (const item of seen) { const high = rows[item.i]?.offsetHeight || 38; if (taken.some(([y, h]) => Math.abs(y - item.y) < (h + high) / 2 + 3)) continue; taken.push([item.y, high]); kept.set(item.i, item.y); }
        rows.forEach((node, i) => { const y = kept.get(i); node.style.opacity = y === undefined ? "0" : "1"; node.dataset.now = String(i === current && own.layers.length > 1); if (y !== undefined) node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateY(-50%)`; });
      }
      return;
    }
    if (names.current) { const kept = names.current; layout.names.forEach(({ name, x, y }) => { const node = kept.querySelector<HTMLElement>(`[data-name="${name}"]`); if (node) { node.style.transform = `translate(${Math.max(name.length * 4 + 4, Math.min(wide - name.length * 4 - 4, x)).toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`; } }); kept.style.opacity = layout.names.length ? "1" : "0"; }
    if (count.current && layout.stage === "hole") count.current.textContent = Math.floor(layout.feet).toLocaleString("en-US");
    const box = chalk.current; if (box && layout.ring && layout.now) {
      const drilling = now.phase === "drill"; let x = layout.ring.x, top = layout.ground + 16, width = layout.ring.half * 2, height = Math.max(120, Math.min(tall * 0.42, tall - top - (controls.current?.offsetHeight ?? 0) - 28));
      if (drilling) { width = Math.min(wide < 760 ? 40 : 84, width); height = width * 2.6; x = wide < 760 ? Math.max(width / 2 + 10, layout.ring.x - layout.ring.half * 1.5) : Math.max(28, wide * 0.07) + width / 2; top = tall * (wide < 760 ? 0.32 : 0.42); }
      if (now.phase === "table" && layout.beside) { width = layout.now.half * 2; x = layout.beside.x; top = layout.beside.top; height = Math.max(6, layout.beside.bottom - layout.beside.top); }
      box.style.transform = `translate(${(x - width / 2).toFixed(1)}px, ${top.toFixed(1)}px)`; box.style.width = `${width.toFixed(1)}px`; box.style.height = `${height.toFixed(1)}px`; box.style.opacity = now.mine || now.phase === "table" && (now.beside === "last" || top < 40) ? "0" : "1";
    }
    const under = feetNames.current; if (under && layout.now && layout.beside) { const [left, right] = under.children as unknown as HTMLElement[]; const need = left && right ? (left.offsetWidth + right.offsetWidth) / 2 + 10 : 0, push = Math.max(0, need - (layout.now.x - layout.beside.x)) / 2; for (const [node, spot, side] of [[left, layout.beside, -push], [right, layout.now, push]] as const) if (node) node.style.transform = `translate(${(spot.x + side).toFixed(1)}px, ${(layout.now.bottom + 14).toFixed(1)}px) translateX(-50%)`; under.style.opacity = layout.stage === "table" && layout.settled ? "1" : "0"; }
    // Each layer's words stand beside it. Where layers are too thin for all the words, the thickest win; the list has them all.
    const host = labels.current; if (host && log && layout.now) {
      const rows = [...host.children] as HTMLElement[], x = (layout.stage === "table" ? layout.now.x + layout.now.half : layout.ring!.x + layout.ring!.half * 1.32) + (wide < 760 ? 12 : 26), floor = layout.stage === "table" ? layout.now.bottom : layout.ring!.bottom;
      const seen = log.layers.map((item, i) => { const reached = layout.stage === "table" ? item.bottom : Math.min(item.bottom, layout.feet), a = Math.max(wide < 760 ? 130 : 110, layout.yOf(item.top)), b = Math.min(floor, layout.yOf(reached)); return { i, y: (a + b) / 2, thick: b - a, rare: specialOf(item) !== null || Boolean(item.hollow), on: item.words !== null && (layout.stage === "table" || layout.feet > item.top + 1e-6) && b > a + 0.5 }; });
      const wet = now.water !== null && now.phase !== "guess" && (layout.stage === "table" || layout.feet > now.water) ? layout.yOf(now.water) : null, blue = waterLine.current; if (wet !== null && rows[log.layers.length]) seen.push({ i: log.layers.length, y: wet, thick: 0, rare: true, on: layout.stage === "table" || wet > (wide < 760 ? 130 : 110) });
      if (blue) { const half = layout.now.half * 1.06; blue.style.opacity = wet !== null && (layout.stage === "table" || wet > 74) ? "1" : "0"; if (wet !== null) { blue.style.transform = `translate(${(layout.now.x - half).toFixed(1)}px, ${wet.toFixed(1)}px)`; blue.style.width = `${(half * 2).toFixed(1)}px`; } }
      const taken: [number, number][] = [], current = layout.stage === "hole" ? now.layer : -1; const order = seen.filter(item => item.on).sort((a, b) => Number(b.i === current) - Number(a.i === current) || Number(b.rare) - Number(a.rare) || b.thick - a.thick), shown = new Set<number>();
      for (const item of order) { const high = rows[item.i].offsetHeight || 40; if (taken.some(([y, h]) => Math.abs(y - item.y) < (h + high) / 2 + 3)) continue; taken.push([item.y, high]); shown.add(item.i); }
      rows.forEach((node, i) => { node.style.opacity = shown.has(i) ? "1" : "0"; node.style.transitionDuration = shown.has(i) ? "" : "0s"; node.dataset.now = String(i === current); if (shown.has(i)) node.style.transform = `translate(${x.toFixed(1)}px, ${seen[i].y.toFixed(1)}px) translateY(-50%)`; });
    }
  }, []);
  const onFeet = useCallback((feet: number, at: number, done: boolean) => {
    depth.current = feet;
    setLanded(done); if (latest.current.layer !== at) { latest.current.layer = at; setLayer(at); }
    if (done && latest.current.phase === "deep") { setRunning(false); setTimeout(() => setPhase("deeptable"), reduced.current ? 0 : 900); return; }
    if (done) { const own = latest.current.mine; setRunning(false); setTimeout(() => { setPhase("table"); const next = own ? "alone" : latest.current.last ? "last" : "guess"; setBeside(next === "last" ? "last" : "guess"); scene.current?.table(next); }, reduced.current ? 0 : own ? 2600 : 900); }
  }, []);

  useEffect(() => {
    let gone = false; reduced.current = matchMedia("(prefers-reduced-motion: reduce)").matches;
    void (async () => {
      const top = await fetch(surfaceHref).then(response => response.json() as Promise<Surface>).catch(() => null); if (gone) return; setSurface(top);
      const cities = CITIES.flatMap(name => { const town = top?.towns.find(item => item[3] === name); return town ? [[name, ...drawn(map, town[0], town[1])] as const] : []; });
      const options = { host: stage.current!, map, ground, spots: index.spots, cities, reduced: reduced.current, onPick: pick, onFeet, onLayout: place3d };
      // If the 3D graphics stop, the flat drill takes over at the same depth, or with the same columns on the table.
      const flat = async () => { const { startFlatDrill } = await import("./drill-flat"); return startFlatDrill({ ...options, from: () => { const { found: own, phase: at, beside: what, last: other, far: down, mark: guessed, mine: dug } = latest.current; return own && at !== "where" ? { far: DEEP.includes(at) ? down?.log : null, guessed, log: own.log, last: other?.found.log ?? null, feet: depth.current, table: at === "table" ? dug ? "alone" : what : null, inset: free.current } : null; } }); };
      let made: DrillScene;
      try { made = await (await import("./drill-scene")).startDrill({ ...options, onLost: () => { scene.current?.dispose(); scene.current = null; void flat().then(next => { if (gone) next.dispose(); else { scene.current = next; setRunning(false); } }); } }); } catch { made = await flat(); }
      if (gone) { made.dispose(); return; } scene.current = made; setReady(true);
      if (linkedMine) void enter(BUILT[linkedMine]); else if (start) { const [x, y] = drawn(map, ...start); if (map.counties.some(item => inside(item.path, x, y))) void settle({ lon: start[0], lat: start[1], x, y }); }
    })();
    return () => { gone = true; scene.current?.dispose(); scene.current = null; };
  }, [map, ground, surfaceHref, index, start, linkedMine, enter, pick, onFeet, place3d, settle]);

  // A link to a deep hole opens on that question, with the water well already standing beside it.
  useEffect(() => { const on = straight.current; if (!on || phase !== "guess" || !found) return; straight.current = null; if (on === "deep" || on === "named") void goDeep(on === "named"); else void lookForMine().then(next => { if (next?.kind === "built") void enter(next.mine); else if (next) showLand(); }, () => undefined); }, [phase, found, goDeep, lookForMine, enter, showLand]);
  // The button somebody pressed goes away with each step. Without this, a keyboard or a screen reader is sent back to the top of the page.
  const guide = useRef<HTMLSpanElement>(null); useEffect(() => { if (document.activeElement !== document.body) return; if (phase === "deepguess") guide.current?.focus({ preventScroll: true }); else if (phase === "table" || phase === "deeptable" || phase === "land") panel.current?.focus({ preventScroll: true }); }, [phase]);
  useEffect(() => { if (mark) scene.current?.mark(mark); if (lay.current?.stage === "deep") place3d(lay.current); }, [mark, phase, far, water, place3d]);

  // The picture stands in the part of the screen the words leave free.
  useEffect(() => {
    const measure = () => {
      const box = root.current?.getBoundingClientRect(); if (!box) return; const phone = box.width < 760, card = panel.current?.getBoundingClientRect(), foot = controls.current?.offsetHeight ?? 0;
      const inset: Inset = DEEP.includes(phase) ? phone ? { top: phase === "deeptable" ? 142 : 226, right: 104, bottom: phase === "deeptable" ? (card ? box.bottom - card.top : 260) + 8 : foot + 12, left: 40 } : { top: 196, right: phase === "deeptable" ? (card ? box.right - card.left : 380) + 200 : 60, bottom: phase === "deeptable" ? 40 : foot + 18, left: phase === "deeptable" ? 220 : 60 } : phase === "where" ? { top: phone ? 150 : 148, right: phone ? 4 : 20, bottom: foot + (phone ? 40 : 10), left: phone ? 4 : 20 } : phase === "table" && mine ? phone ? { top: 84, right: 40, bottom: (card ? box.bottom - card.top : 260) + 6, left: 0 } : { top: 110, right: (card ? box.right - card.left : 380) + 40, bottom: 60, left: 40 } : phase === "table" ? phone ? { top: 78, right: 132, bottom: (card ? box.bottom - card.top : 260) + 44, left: 6 } : { top: 110, right: (card ? box.right - card.left : 380) + 230, bottom: 84, left: 30 } : { top: phone ? 150 : 120, right: phone && phase === "drill" ? 134 : phone ? 8 : 30, bottom: foot + 16, left: phone && phase === "drill" ? 24 : phone ? 8 : 30 };
      free.current = inset; scene.current?.inset(inset);
    };
    measure(); const watch = new ResizeObserver(measure); for (const node of [root.current, panel.current, controls.current]) if (node) watch.observe(node); return () => watch.disconnect();
  }, [phase, ready, found, far, mine]);

  // A deeper log nearby is offered when this one is short.
  useEffect(() => { if (phase !== "table" || !found || mine || found.log.depth >= 40) return; let gone = false; const { log } = found; findLog(index.tiles, [log.lon, log.lat], Math.max(60, log.depth * 3)).then(next => { if (!gone && next && next.miles < 12) setDeeper(next); }, () => undefined); return () => { gone = true; }; }, [phase, found, mine, index]);

  // ---- The hold button: hold it, or tap once to let it run and again to stop ----
  const pressed = useRef(0), latched = useRef(false);
  const isDeep = DEEP.includes(phase), can = isDeep ? mark > 0 && !busy : mine ? true : guess.length > 0, onward = () => { const next = isDeep ? "deep" : "drill"; latest.current.phase = next; setPhase(next); };
  const press = (time: number) => { if (!can) return; if (latched.current && running) { latched.current = false; pressed.current = 0; run(false); return; } pressed.current = time; latched.current = false; run(true); };
  // The flat drill can finish a hole within the same press, so the step is known before the drill moves.
  const run = (on: boolean) => { if (reduced.current) { if (on) { onward(); scene.current?.step(); } return; } if (on) onward(); setRunning(on); scene.current?.hold(on); };
  const release = (time: number) => { if (!pressed.current) return; const quick = time - pressed.current < 280; pressed.current = 0; if (quick) latched.current = true; else run(false); };

  const log = found?.log, now = log && layer >= 0 ? log.layers[layer] : null, same = log && compare(guess, log), add = (kind: Guess) => setGuess(old => old.length < MOST ? [...old, kind] : old);
  const farNow = far && layer >= 0 ? far.log.layers[layer] : null;
  const heading = phase === "land" && nearby ? mineHead(nearby) : phase === "guess" && mine ? mine.name : phase === "deepguess" ? "How deep did the next hole go?" : phase === "where" ? "What is under Kansas?" : phase === "guess" ? "What do you think is down there?" : null;
  const caption = trouble || (phase === "deepguess" ? busy ? "Standing back to fit it in" : mark ? "That is your guess. Now hold to drill." : `Drag the chalk line down. Your water well is the short one, ${log ? plainFeet(log.depth) : ""} deep.` : phase === "where" ? busy ? "Finding the nearest driller's log" : !ready ? "Laying out the map of Kansas" : `Touch a spot to drill there. Gold is where drillers left ${index.logs.logs.toLocaleString("en-US")} written logs.` : phase === "guess" && mine ? "Hold to drill down to the mine." : phase === "guess" ? guess.length ? guess.length < MOST ? "Add another layer below it, or start drilling." : "That is your guess. Now hold to drill." : `${near}. Stack your guess from the top down.` : "");

  return <div ref={root} className={styles.drill} data-phase={phase} data-mine={mine?.id} data-running={running}>
    <ChalkDefs />
    <div ref={stage} className={styles.stage} />
    <div ref={names} className={styles.cities} aria-hidden="true">{CITIES.map(name => <span key={name} data-name={name}>{name}</span>)}</div>

    <header className={styles.head}>
      {heading ? <h1>{heading}</h1> : phase === "drill" || phase === "deep" ? <h1 className={styles.feet}><span ref={count}>0</span> <small>feet down</small></h1> : <h1 className={styles.small}>{near}{county ? `, ${county.name}` : ""}</h1>}
      {phase !== "drill" && phase !== "deep" && <p role="status">{caption}</p>}
      {phase === "deep" && farNow?.plain && <p className={styles.means} key={farNow.words} aria-hidden="true">{farNow.plain}</p>}
      <p className={styles.unseen} role="status">{phase === "deep" && farNow ? `${plainFeet(farNow.top)}: ${farNow.words}. ${farNow.plain ?? ""}` : phase === "drill" && now ? now.words === null ? "Nothing written down here" : `${plainFeet(now.top)}: ${now.words}` : ""}</p>
    </header>

    {isDeep && log && far && <>
      <div ref={ruler} className={styles.ruler} aria-hidden="true">{MARKS.map(feet => <i key={feet} data-feet={feet}><span>{feet ? feet.toLocaleString("en-US") : "Ground"}</span></i>)}</div>
      {phase === "deepguess" && !busy && <div className={styles.grab} {...drag} />}
      <div ref={line} className={styles.line} data-set={mark > 0}><svg aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 300 6"><path d="M0 3H300" /></svg>
        {phase === "deepguess" ? <span ref={guide} {...(busy ? {} : drag)} role="slider" tabIndex={0} aria-label="Your guess, in feet" aria-orientation="vertical" aria-valuemin={GUESS_STEP} aria-valuemax={LONG_VIEW} aria-valuenow={mark || GUESS_STEP} aria-valuetext={mark ? plainFeet(mark) : "Not set yet"} onKeyDown={event => { const by = ({ ArrowDown: GUESS_STEP, ArrowUp: -GUESS_STEP, PageDown: 1000, PageUp: -1000 } as Record<string, number>)[event.key]; if (by) { event.preventDefault(); setMark(guessFeet((mark || Math.round(log.depth)) + by)); } }}>{mark ? plainFeet(mark) : "Drag me down"}</span> : <span>Your guess</span>}</div>
      <div ref={heads} className={styles.heads} aria-hidden="true"><p><b>Water well</b>{plainFeet(log.depth)}</p><p><b>{phase === "deeptable" ? kindName(far.hole) : "Next hole"}</b>{phase === "deeptable" ? plainFeet(far.log.depth) : "?"}</p></div>
      <div ref={farLabels} className={styles.labels} aria-hidden="true">{far.log.layers.map((item, i) => <p key={i}><b>{item.words}</b><i>{layerFeet(item)}</i></p>)}</div>
    </>}
    {phase !== "where" && phase !== "land" && !mine && !isDeep && <div ref={chalk} className={styles.chalk} data-phase={phase} data-empty={!guess.length}>
      {guess.map((kind, i) => phase === "guess" ? <button key={i} type="button" onClick={() => setGuess(guess.filter((_, k) => k !== i))} aria-label={`Take ${kind} off, layer ${i + 1}`}><ChalkBlock kind={kind} first={!i} last={i === guess.length - 1} /><span>{capital(kind)}</span></button> : <div key={i}><ChalkBlock kind={kind} first={!i} last={i === guess.length - 1} />{phase === "table" && <span>{capital(kind)}</span>}</div>)}
    </div>}
    {log && (phase === "drill" || phase === "table") && <div ref={labels} className={styles.labels} aria-hidden="true">{log.layers.map((item, i) => <p key={i}><b>{item.words === null ? "" : capital(item.words)}</b><i>{plainFeet(item.top).replace(/ f.*/, "")} to {plainFeet(item.bottom)}</i></p>)}{water !== null && <p className={styles.wet}><b>Water stood here</b><i>{plainFeet(water)} down</i></p>}</div>}
    {log && water !== null && (phase === "drill" || phase === "table") && <div ref={waterLine} className={styles.water} aria-hidden="true" />}
    {log && phase === "table" && !mine && <div ref={feetNames} className={styles.under} aria-hidden="true"><p>{beside === "last" && last ? <><b>{last.near}</b>{plainFeet(last.found.log.depth)}</> : <b>Your guess</b>}</p><p><b>{beside === "last" ? near : "Driller's log"}</b>{plainFeet(log.depth)}</p></div>}

    {phase === "table" && log && found && same && !mine && <section ref={panel} tabIndex={-1} className={styles.panel} aria-label="What the log says">
      <p className={styles.big}>{finding(log, water)}</p>
      {log.depth < 30 && <p>Short holes are common. Half of these logs stop by {index.logs.half} feet.</p>}
      <p>{same.both.length ? `You both have ${list(same.both)}. ` : ""}{same.guess.length ? `You also drew ${list(same.guess)}. ` : ""}{same.log.length ? `The driller ${same.both.length ? "also " : ""}wrote ${list(same.log)}.` : ""}</p>
      <p className={styles.sure}>{sureness(log, found.miles, moved)}{water !== null && " The blue line is where the water stood on the day the well was made."} <a href={log.link}>See the state&rsquo;s record</a></p>
      <div className={styles.buttons}>
        <button type="button" className={styles.main} disabled={busy} onClick={() => void goDeep()}>{busy ? "Looking for a deeper hole" : "Keep going down"}</button>
        <button type="button" onClick={again}>Drill another place</button>
        {deeper && <button type="button" onClick={() => { const [x, y] = drawn(map, deeper.log.lon, deeper.log.lat); void settle({ lon: deeper.log.lon, lat: deeper.log.lat, x, y }, { log: deeper.log, miles: deeper.miles }); }}>Try a {plainFeet(deeper.log.depth).replace(" feet", "-foot")} hole {away(deeper.miles)} away</button>}
        {last && <button type="button" onClick={() => { const next = beside === "last" ? "guess" : "last"; setBeside(next); scene.current?.table(next); }}>{beside === "last" ? "Compare with my guess" : "Compare with my last hole"}</button>}
      </div>
      <div className={styles.take}><TakeAway take={{ fact: drillFact(log, near), state: placeState(log.lon, log.lat), file: `kansas-${log.id}`, table: () => drillTable(log, index.edition, water), art: draw => { columnPainter(draw).column(log, 210, 80, 130, 1040 / log.depth, log.depth, 1200, null); return { x: 420, y: 150, width: 710, size: 1.22 }; } }} /></div>
      <details><summary>All {log.written} layers, in the driller&rsquo;s words</summary><ol>{log.layers.map((item, i) => <li key={i}><button type="button" onClick={() => scene.current?.choose(i)} onBlur={() => scene.current?.choose(null)}><i>{plainFeet(item.top).replace(/ f.*/, "")} to {plainFeet(item.bottom)}</i> {item.words === null ? "Nothing written down" : capital(item.words)}</button></li>)}</ol></details>
      <details><summary>How this is drawn</summary><p>The depths and words come from the Kansas Geological Survey&rsquo;s water well records (WWC5), edition of {index.edition}. Each layer&rsquo;s color follows the driller&rsquo;s words. The grain is a picture of that material, not of this sample. The pace of the drill is ours: slower where the words mean harder ground. When a driller named two materials, both are drawn in patches. Layers with no plain material name are gray with a slanted line. The blue line is the water level in the same well&rsquo;s record, edition of {plainDate(about.sources[2].date)}. Nothing is drawn between two holes, because nobody wrote that down.</p><p>The source of this material is the Kansas Geological Survey website at <a href="https://www.kgs.ku.edu/">kgs.ku.edu</a>. All Rights Reserved.</p><p>More: <a href="/light-table">pull Kansas apart on the Light Table</a>.</p></details>
    </section>}

    {phase === "deeptable" && log && found && far && <section ref={panel} tabIndex={-1} className={styles.panel} aria-label="What the deep hole says">
      <p className={styles.big}>{deepFinding(far, log.depth)}</p>
      <p>{guessWords(mark, far.hole.depth)}{far.log.written ? "" : " The record says how deep it went, but nobody wrote down the rock."}</p>
      {nearby && <p>{mineHead(nearby)}</p>}
      <div className={styles.buttons}>
        {nearby && <button type="button" className={styles.main} onClick={() => nearby.kind === "built" ? void enter(nearby.mine) : showLand()}>{nearby.kind === "built" ? "Drill into the mine" : /mine/.test(mineHead(nearby)) ? "See the mine" : "See where people dug"}</button>}
        <button type="button" className={nearby ? undefined : styles.main} onClick={again}>Drill another place</button>
        {named && <button type="button" onClick={() => void goDeep(true)}>Try a hole with its rock written down, {away(named.miles)} away</button>}
        {river && <button type="button" onClick={() => onNext({ tool: "river", gauge: river.gauge.id })}>Next: {/River$/.test(river.gauge.river) ? "the " : ""}{river.gauge.river}, {away(river.miles)} away</button>}
      </div>
      <p className={styles.sure}>{deepSureness(far.hole, far.miles)} <a href={far.hole.link}>See the state&rsquo;s record</a></p>
      {far.log.written > 0 && <details><summary>{far.log.written === 1 ? "The rock name" : `The ${far.log.written} rock names`}, in plain words</summary><ol className={styles.meanings}>{far.log.layers.map((item, i) => item.words === UNWRITTEN ? null : <li key={i}><button type="button" onClick={() => scene.current?.choose(i)} onBlur={() => scene.current?.choose(null)}><b>{item.words}</b> <i>{layerFeet(item)}</i><span>{item.plain}</span></button></li>)}</ol></details>}
      <div className={styles.take}><TakeAway take={{ fact: deepFact(far, log, near), state: placeState(log.lon, log.lat, byName ? "named" : "deep"), file: `kansas-deep-${far.hole.id}`, table: () => deepTable(far, log, { deep: edition, shallow: index.edition }), art: draw => { const paint = columnPainter(draw), scale = 1040 / far.log.depth; paint.column(log, 110, 80, 60, scale, log.depth, 1200, null); paint.column(far.log, 270, 80, 60, scale, far.log.depth, 1200, null); return { x: 420, y: 150, width: 710, size: 1.22 }; } }} /></div>
      <details><summary>How this is drawn</summary><p>These are two different holes, drawn to one scale from the same ground. The distance between them is not drawn. Both are drawn far wider than they are, because a real hole is only inches across. Plain gray means nobody wrote down the rock. A color starts where a driller or geologist placed that name, and runs to where the record says it ends. When the record gives no end, the color fades out. The colors only tell the names apart. Salt and coal with both ends on record are drawn as salt and coal. Only names that many holes share are shown. The words for each name follow the Survey&rsquo;s <a href={NAMES_GUIDE}>guide to the rocks of Kansas</a>. The depth, kind and place come from the Kansas Geological Survey&rsquo;s oil and gas well file and its list of rock tops, both of {plainDate(edition)}. The Survey does not promise every name is right. Plans that were never drilled and holes that turn sideways are left out.</p><p>The source of this material is the Kansas Geological Survey website at <a href="https://www.kgs.ku.edu/">kgs.ku.edu</a>. All Rights Reserved.</p></details>
    </section>}

    {phase === "table" && log && mine && <section ref={panel} tabIndex={-1} className={styles.panel} aria-label="What the drill broke into">
      <p className={styles.big}>{mine.found}</p>
      <p>{mine.more}</p>
      {mine.old && <p className={styles.danger}>{STAY_OUT}</p>}
      <div className={styles.buttons}><button type="button" className={styles.main} onClick={again}>Drill another place</button>{river && <button type="button" onClick={() => onNext({ tool: "river", gauge: river.gauge.id })}>Next: {/River$/.test(river.gauge.river) ? "the " : ""}{river.gauge.river}, {away(river.miles)} away</button>}</div>
      <p className={styles.sure}>{mine.sure} <a href={mine.link}>Read the source</a></p>
      <div className={styles.take}><TakeAway take={{ fact: mineFact(mine), state: mineState(mine.id), file: `kansas-${mine.id}-mine`, table: () => mineTable(mine), art: draw => { paintMine(draw, mine); return { x: 460, y: 150, width: 680, size: 1.16 }; } }} /></div>
      <details><summary>How this is drawn</summary><p>The depths come from {mine.source}. The town is marked, not the mine. The height of the room is to scale. Its width and its pillars are only a picture of how such mines are cut. Plain gray means this source does not say what the rock is.</p></details>
    </section>}
    {phase === "land" && log && nearby && nearby.kind !== "built" && <>
      <div className={styles.landStage}><MineLand near={nearby} /></div>
      <section ref={panel} tabIndex={-1} className={styles.panel} aria-label="The mine near here">
        <p className={styles.big}>{nearby.kind === "outline" ? `Miners dug coal under ${acresWords(nearby.acres)} here, before 1977.` : nearby.dug === "not recorded" ? "The state's list does not say what was dug here." : `What was dug here: ${nearby.dug}.`}</p>
        <p>{fromHere(nearby)} {nearby.kind === "outline" ? "The state has a map of where the miners went, but not how deep." : `The state's list gives only a point${nearby.state === "left" ? ", and says it is abandoned" : nearby.state === "working" ? ", and says it is active" : ""}.`}</p>
        {needsWarning(nearby) && <p className={styles.danger}>{STAY_OUT}</p>}
        <p className={styles.sure}><a href={MINE_SOURCES[nearby.kind].link}>{MINE_SOURCES[nearby.kind].name}</a>, {nearby.kind === "outline" ? `read ${plainDate(about.sources[4].date)}. The state says its map is not complete.` : `last changed ${plainDate(about.sources[3].date)}.`}</p>
        <div className={styles.buttons}><button type="button" className={styles.main} onClick={again}>Drill another place</button>{river && <button type="button" onClick={() => onNext({ tool: "river", gauge: river.gauge.id })}>Next: {/River$/.test(river.gauge.river) ? "the " : ""}{river.gauge.river}, {away(river.miles)} away</button>}</div>
        <div className={styles.take}><TakeAway take={{ fact: landFact(nearby, near), state: placeState(log.lon, log.lat, "land"), file: "kansas-mine-near-here", table: () => landTable(nearby, near, nearby.kind === "outline" ? about.sources[4].date : about.sources[3].date), art: draw => { paintLand(draw, nearby); return { x: 80, y: 690, width: 1040, size: 1 }; } }} /></div>
        <details><summary>How this is drawn</summary><p>{nearby.kind === "outline" ? "The shape is the state's outline of the old workings, simplified by up to 40 feet. " : "The mark shows only that a pit or mine is on the list. Its size and shape are not recorded. "}We leave out its exact place and its name on purpose, and give the distance to the nearest mile.</p></details>
      </section>
    </>}

    {phase !== "table" && phase !== "deeptable" && phase !== "land" && <div ref={controls} className={styles.controls}>
      {phase === "where" && <div className={styles.dig}>{choosing ? MINES.map(id => <button key={id} type="button" disabled={!ready || busy} onClick={() => void enter(BUILT[id])}>{BUILT[id].name}</button>) : <button type="button" disabled={!ready || busy} onClick={() => setChoosing(true)}>Drill into a mine</button>}{choosing && <button type="button" onClick={() => setChoosing(false)}>Back to the map</button>}</div>}
      {phase === "where" && !choosing && <label className={styles.county}><span>Or choose a county</span><select value="" disabled={!ready || busy} onChange={event => { const item = map.counties.find(row => row.fips === event.target.value); if (item) pick(item.label[0], item.label[1]); }}><option value="">All 105</option>{map.counties.map(item => <option key={item.fips} value={item.fips}>{item.name}</option>)}</select></label>}
      {phase === "guess" && !mine && <div className={styles.tray} role="group" aria-label="Add a layer to your guess">{GUESSES.map(kind => <button key={kind} type="button" disabled={guess.length >= MOST} onClick={() => add(kind)}><i><ChalkBlock kind={kind} /></i>{capital(kind)}</button>)}</div>}
      {(phase === "guess" || phase === "drill" || phase === "deepguess" || phase === "deep") && <button ref={go} type="button" className={styles.hold} style={landed ? { visibility: "hidden" } : undefined} disabled={!can} aria-pressed={running}
        onPointerDown={event => { if (event.button) return; event.currentTarget.setPointerCapture(event.pointerId); press(event.timeStamp); }} onPointerUp={event => release(event.timeStamp)} onPointerCancel={() => { pressed.current = 0; run(false); }} onContextMenu={event => event.preventDefault()}
        onKeyDown={event => { if ((event.key === " " || event.key === "Enter") && !event.repeat) press(event.timeStamp); if (event.key === " " || event.key === "Enter") event.preventDefault(); }} onKeyUp={event => { if (event.key === " " || event.key === "Enter") { event.preventDefault(); release(event.timeStamp); } }}>{running ? "Drilling" : phase === "drill" || phase === "deep" ? "Hold to keep going" : "Hold to drill"}</button>}
    </div>}
  </div>;
}
