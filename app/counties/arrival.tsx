"use client";

// The top of a county page: about seven seconds in which all of Kansas lines up by one figure and the visitor's county
// lifts out. The name, the fact and a finished picture are in the page before any of this runs, and stay if it can't.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeepButton } from "../my-places/keep-button";
import { SharePicture } from "../share-picture/share-picture";
import { CountyNow } from "./county-now";
import { FROM_OPENING, OPENING_PICTURE } from "../arrive-model";
import { ARRIVED_KEY, BEATS, counted, counting, eraYear, isFirstVisit, openingPicture, redrawnBy, riverMoment, type CountyFact } from "./arrival-model";
import type { Arrival as Live } from "./arrival-load";
import type { GroundFile, Inset, Tag } from "./arrival-scene";
import styles from "./arrival.module.css";

/** A county to name in the line-up, with its figure as words. */
export type Beside = Readonly<{ fips: string; name: string; slug: string; show: string }>;
export type ArrivalProps = Readonly<{
  /** The fact as one flat, still picture, drawn on the server. */ still: React.ReactNode;
  /** Six facts, each with its change over time, drawn on the server. */ facts: React.ReactNode; /** Its middle, as longitude and latitude. */ center: readonly [number, number];
  /** The county's own picture to send. */ share: Readonly<{ pictures: Readonly<{ tall: string; wide: string }>; url: string; source: string }>;
  fips: string; name: string; slug: string; fact: CountyFact; caption: string; scale: string; beside: readonly Beside[]; ahead: string | null;
  /** Every county's figure, in the order of `order`, or null for a fact that isn't a ranking. */ order: readonly string[]; values: readonly (number | null)[] | null;
  files: Readonly<{ surface: string; rivers: string; state: GroundFile; county: GroundFile }>;
}>;
type Mode = "waiting" | "playing" | "done" | "lineup";
/** Where the line-up stands still when a visitor asks for it again. */
const LINED = BEATS.ownDone + 0.35;

/** The size of the screen and what the page's own words cover, measured only when they change. */
type Room = { width: number; height: number; blocked: readonly number[][]; line: Inset; end: Inset };
const NONE: Inset = { top: 0, right: 0, bottom: 0, left: 0 };

/** Writes the names that stand on the land, most important first. A name that would cover another, or the page's own words, is left out. */
function write(host: HTMLElement, tags: readonly Tag[], { width, height, blocked }: Room) {
  const box = { width, height }, taken = [...blocked], kept = new Set<string>();
  for (const tag of tags) {
    if (tag.shown < 0.02) continue;
    const big = tag.kind === "county", wide = Math.max(tag.words.length, tag.note?.length ?? 0) * (big ? 10.5 : tag.kind === "height" ? 14 : 9) + 16, tall = tag.note ? (big ? 52 : 42) : 24, over = tag.kind === "end" ? 40 : big ? 26 : 10;
    const x = Math.max(wide / 2 + 8, Math.min(box.width - wide / 2 - 8, tag.kind === "height" ? tag.x + wide / 2 + 14 : tag.x)), y = Math.max(tall + 8, tag.kind === "height" ? tag.y + 10 : tag.y - over), at = [x - wide / 2, y - tall, x + wide / 2, y + 2];
    if (tag.x < -10 || tag.x > box.width + 10 || tag.y < -box.height * 0.2 || tag.y > box.height || taken.some(other => at[0] < other[2] && at[2] > other[0] && at[1] < other[3] && at[3] > other[1])) continue;
    taken.push(at); kept.add(tag.id);
    let node = host.querySelector<HTMLElement>(`[data-id="${CSS.escape(tag.id)}"]`);
    if (!node) { node = document.createElement("span"); node.dataset.id = tag.id; node.dataset.kind = tag.kind; node.append(document.createElement("b"), document.createElement("i")); host.append(node); }
    if (node.firstChild!.textContent !== tag.words) node.firstChild!.textContent = tag.words;
    if (node.lastChild!.textContent !== (tag.note ?? "")) node.lastChild!.textContent = tag.note ?? "";
    node.style.opacity = tag.shown.toFixed(2); node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`; node.style.setProperty("--lean", `${(tag.x - x).toFixed(1)}px`); node.style.setProperty("--drop", `${Math.max(4, over - 2)}px`);
  }
  for (const node of [...host.children] as HTMLElement[]) if (!kept.has(node.dataset.id!)) node.remove();
}

export function Arrival(props: ArrivalProps) {
  const { fips, name, slug, fact, caption, scale, beside, ahead, share } = props, next = beside.find(item => item.fips === ahead) ?? null;
  const router = useRouter(), [flat, setFlat] = useState(false), [mode, setMode] = useState<Mode>("done"), [ready, setReady] = useState(false), [failed, setFailed] = useState(false);
  const section = useRef<HTMLElement>(null), stage = useRef<HTMLDivElement>(null), tags = useRef<HTMLDivElement>(null), words = useRef<HTMLDivElement>(null), foot = useRef<HTMLDivElement>(null), number = useRef<HTMLElement>(null), year = useRef<HTMLElement>(null), note = useRef<HTMLElement>(null);
  const live = useRef<Live | null>(null), loading = useRef<Promise<Live | null> | null>(null), clock = useRef({ seconds: BEATS.end as number, to: BEATS.end as number, rate: 1, frame: 0, last: 0, slow: 0, frames: 0 }), look = useRef({ yaw: 0, tilt: 0, toYaw: 0, toTilt: 0 }), now = useRef<Mode>("done"), room = useRef<Room>({ width: 1, height: 1, blocked: [], line: NONE, end: NONE });
  const ranked = props.values !== null, act = fact.kind === "rank" ? "line" : fact.kind;
  const change = useCallback((value: Mode) => { now.current = value; setMode(value); }, []);

  const measure = useCallback(() => {
    const own = section.current, panel = words.current, low = foot.current; if (!own || !panel || !low) return;
    const box = stage.current!.getBoundingClientRect(), at = (node: Element) => { const rect = node.getBoundingClientRect(); return [rect.left - box.left, rect.top - box.top, rect.right - box.left, rect.bottom - box.top]; };
    // What the words really cover: each line of them, not the column they stand in.
    const texts = [...panel.children].filter(node => node.clientHeight > 0), source = panel.querySelector("[data-end]")!, tall = box.width < box.height, side = tall ? 0 : at(panel)[2] * 0.9, busy = now.current === "playing" || now.current === "waiting";
    room.current = { width: box.width, height: box.height, blocked: [...texts.map(at), ...(busy ? [] : [at(low)])], line: tall ? { top: at(panel)[3], right: 0, bottom: busy ? 50 : box.height - at(low)[1], left: 0 } : { top: 40, right: 0, bottom: 30, left: side }, end: tall ? { top: at(source)[3], right: 0, bottom: box.height - at(low)[1], left: 0 } : { ...NONE, left: side, bottom: box.height - at(low)[1] } };
  }, []);
  useEffect(() => { const watch = new ResizeObserver(measure); watch.observe(section.current!); watch.observe(stage.current!); watch.observe(words.current!); return () => watch.disconnect(); }, [measure]);

  /** Moves the clock toward where it is going, draws one moment, and stops asking for frames once everything is still. */
  const step = useRef<(time: number) => void>(() => {});
  const wake = useCallback(() => { const own = clock.current; if (!own.frame) { own.last = 0; own.frame = requestAnimationFrame(time => step.current(time)); } }, []);
  useEffect(() => { measure(); wake(); }, [measure, mode, ready, wake]);
  useEffect(() => {
    step.current = time => {
      const own = clock.current, view = look.current, scene = live.current; own.frame = 0; if (!scene) return;
      const elapsed = own.last ? time - own.last : 0, passed = Math.min(0.12, elapsed / 1000); own.last = time;
      // Three slow frames out of eight are enough to draw less from then on.
      if (elapsed > 0 && elapsed < 1000) { own.frames++; own.slow += elapsed; if (own.frames === 8) { if (own.slow / 8 > 36) scene.lower(); own.frames = own.slow = 0; } }
      const gap = own.to - own.seconds, move = Math.sign(gap) * passed * own.rate; own.seconds = Math.abs(move) >= Math.abs(gap) ? own.to : own.seconds + move;
      const near = 1 - Math.exp(-passed * 11); view.yaw += (view.toYaw - view.yaw) * near; view.tilt += (view.toTilt - view.tilt) * near; const turning = Math.abs(view.toYaw - view.yaw) + Math.abs(view.toTilt - view.tilt) > 0.05;
      scene.show(own.seconds, view);
      if (number.current && act === "first") number.current.textContent = own.seconds < BEATS.wave ? "" : Math.round(fact.value * counting(own.seconds)).toLocaleString("en-US");
      if (number.current && ranked) number.current.textContent = own.seconds < BEATS.own + 0.1 ? "" : own.seconds >= BEATS.ownDone || fact.value < 100 || !Number.isInteger(fact.value) ? fact.show : Math.round(fact.value * counted(own.seconds)).toLocaleString("en-US");
      if (year.current && note.current && act === "borders") { const at = eraYear(own.seconds, fact); year.current.textContent = String(Math.min(new Date().getFullYear(), Math.floor(at))); note.current.textContent = redrawnBy(at, fact.changes); }
      if (year.current && note.current && act === "river") { const moment = riverMoment(own.seconds, fact); year.current.textContent = String(moment.year); note.current.textContent = moment.note; }
      section.current!.dataset.beat = own.seconds < BEATS.wave - 0.1 ? "find" : own.seconds < BEATS.own ? "line" : own.seconds < BEATS.ownDone ? "own" : own.seconds < BEATS.fall ? "held" : own.seconds < BEATS.end ? "lift" : "end";
      if (own.seconds !== own.to || turning) own.frame = requestAnimationFrame(next => step.current(next)); else { own.last = 0; if (now.current === "playing") change("done"); }
    };
  }, [act, change, fact, ranked]);

  const load = useCallback(() => loading.current ??= (async () => {
    try {
      const { loadArrival } = await import("./arrival-load"); if (!stage.current) return null;
      const made = await loadArrival({
        host: stage.current, props, named: new Map([[fips, fact.show], ...beside.map(item => [item.fips, item.show] as const)]),
        space: () => room.current, onTags: list => { if (tags.current) write(tags.current, list, room.current); }, onLost: () => { live.current = null; setReady(false); setFailed(true); change("done"); },
      });
      if (!stage.current) { made.dispose(); return null; }
      live.current = made; return made;
    } catch { setFailed(true); change("done"); return null; }
  // The county never changes while the page is open: another county is another page.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  })(), [change]);

  const go = useCallback((from: number, to: number, rate: number) => { const own = clock.current; own.seconds = from; own.to = to; own.rate = rate; look.current = { yaw: look.current.yaw, tilt: look.current.tilt, toYaw: 0, toTilt: 0 }; wake(); }, [wake]);
  const play = useCallback(async (from = 0) => { setFlat(false); if (now.current !== "waiting") change("waiting"); const scene = await load(); if (!scene || now.current !== "waiting") return; look.current = { yaw: 0, tilt: 0, toYaw: 0, toTilt: 0 }; scene.show(from); setReady(true); change("playing"); go(from, BEATS.end, 1); }, [change, go, load]);
  const finish = useCallback(() => { const own = clock.current; if (now.current === "waiting") { change("done"); own.seconds = own.to = BEATS.end; } else if (now.current === "playing") { change("done"); go(BEATS.end, BEATS.end, 1); } }, [change, go]);
  /** Goes back to the fact: the 3D line-up, or the still picture for less motion, for no 3D, and for facts that don't rank anyone. */
  const recall = async () => {
    if (flat) { setFlat(false); change("done"); return; }
    if (failed || !ranked || matchMedia("(prefers-reduced-motion: reduce)").matches) { setFlat(true); change("lineup"); return; }
    const scene = await load(); if (!scene) { setFlat(true); change("lineup"); return; } if (!ready) { scene.show(BEATS.end); setReady(true); } if (now.current === "lineup") { change("playing"); go(clock.current.seconds, BEATS.end, 1); } else { change("lineup"); go(clock.current.seconds, LINED, 2.6); }
  };

  useEffect(() => {
    let gone = false; const own = clock.current;
    if (isFirstVisit(fips, ARRIVED_KEY)) {
      const picture = openingPicture(fips, FROM_OPENING, OPENING_PICTURE); if (picture) { section.current!.style.setProperty("--start", `url(${picture})`); section.current!.dataset.opening = "true"; }
      now.current = "waiting"; section.current!.removeAttribute("data-first");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- whether this is the first visit exists only in this browser
      setMode("waiting");
      const begin = async () => { const scene = await load(); if (gone || !scene || now.current !== "waiting") return;
        try { sessionStorage.removeItem(FROM_OPENING); sessionStorage.removeItem(OPENING_PICTURE); sessionStorage.setItem(ARRIVED_KEY, `${sessionStorage.getItem(ARRIVED_KEY) ?? ""} ${fips}`); } catch { /* storage is blocked: it plays again next time */ }
        scene.show(0); setReady(true); change("playing"); go(0, BEATS.end, 1); };
      // On a slow connection the finished picture comes back, and nothing moves by surprise later.
      const late = setTimeout(() => { if (now.current === "waiting") finish(); }, 9000); void begin().finally(() => clearTimeout(late));
    }
    return () => { gone = true; cancelAnimationFrame(own.frame); own.frame = 0; live.current?.dispose(); live.current = null; loading.current = null; };
  }, [change, finish, fips, go, load]);

  // Any tap, key or scroll goes straight to the finished frame.
  useEffect(() => {
    if (mode !== "playing" && mode !== "waiting") return;
    const names = ["pointerdown", "keydown", "wheel", "touchmove"] as const; for (const item of names) addEventListener(item, finish, { passive: true });
    return () => { for (const item of names) removeEventListener(item, finish); };
  }, [mode, finish]);

  const hold = useRef<{ x: number; y: number; moved: number } | null>(null);
  const turn = (yaw: number, tilt: number) => { const view = look.current; view.toYaw += yaw; view.toTilt = Math.max(-28, Math.min(34, view.toTilt + tilt)); wake(); };
  /** The land wakes under the first finger on it, so a returning visitor never pays for 3D they don't touch. */
  const waiting = () => now.current === "waiting";
  const touch = async () => { if (ready || failed || flat || waiting()) return; const scene = await load(); if (scene && !waiting()) { scene.show(BEATS.end); setReady(true); } };
  const keys = (event: React.KeyboardEvent) => { const by = { ArrowLeft: 14, ArrowRight: -14 }[event.key]; if (!by) return; event.preventDefault(); void touch().then(() => turn(by, 0)); };
  const lined = mode === "lineup", kind = `${name.length > 11 ? "long" : name.length > 8 ? "middle" : "short"}`;

  return <section ref={section} id="county-arrival" className={styles.arrival} data-mode={mode} data-3d={ready && !flat} data-flat={flat} data-light={fact.light} data-act={act} data-beat="end" suppressHydrationWarning aria-labelledby="county-name"
    style={{ "--letters": Math.max(6, name.length), "--end-wide": `url(/county-arrival/${slug}-wide.webp)`, "--end-tall": `url(/county-arrival/${slug}-tall.webp)` } as React.CSSProperties}>
    <div className={styles.end} role="img" aria-label={`${name} County lifted out of the ground of Kansas in one piece, with its hills, rivers and towns lit.`} />
    <div className={styles.start} aria-hidden="true" />
    <div ref={stage} className={styles.stage} role="group" tabIndex={failed || flat ? -1 : 0} aria-hidden={flat || undefined} aria-label={lined ? "All 105 counties lined up" : `The land of ${name} County. The left and right arrow keys turn it.`} onKeyDown={keys} onPointerEnter={event => { if (event.pointerType === "mouse") void touch(); }}
      onPointerDown={event => { if (event.button) return; void touch(); hold.current = { x: event.clientX, y: event.clientY, moved: 0 }; if (event.pointerType === "mouse") event.currentTarget.setPointerCapture(event.pointerId); }}
      onPointerMove={event => { const from = hold.current; if (!from || now.current === "playing") return; const dx = event.clientX - from.x, dy = event.clientY - from.y; from.x = event.clientX; from.y = event.clientY; from.moved += Math.abs(dx) + Math.abs(dy); if (from.moved > 5) turn(-dx * 0.3, event.pointerType === "mouse" ? dy * 0.2 : 0); }}
      onPointerUp={event => { const from = hold.current; hold.current = null; if (!from || from.moved > 5 || now.current !== "lineup") return; const box = event.currentTarget.getBoundingClientRect(), other = live.current?.slugAt(event.clientX - box.left, event.clientY - box.top); if (other && other !== slug) router.push(`/counties/${other}`); }} onPointerCancel={() => { hold.current = null; }} />
    <div className={styles.still}>{props.still}</div>
    <noscript><style>{`#county-arrival{--still:block}#county-arrival button,#county-arrival [role=status]>span{display:none}`}</style></noscript>
    <div ref={tags} className={styles.tags} aria-hidden="true" />
    <div ref={words} className={styles.words}>
      <h1 id="county-name" className={styles.name} data-long={kind}>{name}<span> County</span></h1>
      <p className={styles.fact}>{fact.sentence}</p>
      <p className={styles.figure}><b>{fact.show}<i ref={number as React.RefObject<HTMLElement>} aria-hidden="true" /></b> <span>{fact.unit}</span>{(act === "borders" || act === "river") && <em aria-hidden="true"><strong ref={year as React.RefObject<HTMLElement>} /><small ref={note as React.RefObject<HTMLElement>} /></em>}</p>
      <p className={styles.source}><a href={fact.source.section ? `#${fact.source.section}` : fact.source.href}>{fact.source.label}{ranked && fact.year ? `, ${fact.year}` : ""}</a></p>
      <CountyNow fips={fips} name={`${name} County`} slug={slug} center={props.center} />
      <p className={styles.caption} aria-hidden="true"><strong>{caption}</strong><span>{scale}</span></p>
    </div>
    <div ref={foot} className={styles.foot}>
      <div className={styles.lined} hidden={!lined}>{ranked && next && <Link className={styles.go} href={`/counties/${next.slug}`}>{next.name} County, {next.show} →</Link>}<button type="button" onClick={() => void recall()}>Back to {name}</button>{!flat && <span>Or tap any county.</span>}</div>
      <div className={styles.act} hidden={lined}>
        {props.facts}
        <span className={styles.small}>
          <KeepButton kind="counties" id={fips} name={`${name} County`} compact />
          <SharePicture label="Share" title={`A picture of ${name} County`} alt={`The land of ${name} County, Kansas, with the words: ${fact.sentence} ${fact.show} ${fact.unit}. ${share.source}`} file={`${slug}-county-kansas`} words={`${name} County, Kansas. ${fact.sentence}`} url={share.url} pictures={{ tall: { src: share.pictures.tall }, wide: { src: share.pictures.wide } }} />
          <button type="button" onClick={() => void recall()}>{{ line: "See the line-up", river: "See every year", first: "See the count", borders: fact.changes ? "See every shape" : "See the shape" }[act]}</button>
          {!failed && <button type="button" onClick={() => void play()}>Play again</button>}
        </span>
      </div>
    </div>
  </section>;
}
