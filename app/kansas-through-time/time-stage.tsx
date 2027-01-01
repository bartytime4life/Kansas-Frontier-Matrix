"use client";

// The first screen of /kansas-through-time: a solid Kansas, a huge year and one control. Dragging the land, the year
// control or the arrow keys moves the year, and every county rises or sinks to its own figure. A finished picture is up
// first; the 3D model follows once the page is quiet. The flat map does the same job without 3D graphics.
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import Link from "next/link";
import type { TimeData, TimeLayerId } from "../kansas-through-time";
import type { KansasStory } from "../kansas-stories";
import type { TimeMap } from "./time-explorer";
import type { TimeScene, TimeShape } from "./time-scene";
import type { TimeSound } from "./time-sound";
import { RULES, stand, statewide, mostOf } from "./time-stand";
import styles from "./time-stage.module.css";
import { SiteMenu } from "../site-menu";

export const MAIN: readonly { id: TimeLayerId; label: string }[] = [{ id: "temp", label: "Heat" }, { id: "rain", label: "Rain" }, { id: "people", label: "People" }, { id: "wheat", label: "Wheat" }];
export type Reading = { value: number | null; period: string } | null;
type Props = {
  data: TimeData; map: TimeMap; groundHref: string; year: number; layerId: TimeLayerId; playing: boolean; view: "map" | "3d"; picked: string | null; stories: readonly KansasStory[]; story: KansasStory | null;
  /** The measure's full name. */
  title: string;
  /** Said in place of the line under the land while a measure is on its way, or when it could not be fetched. */
  notice: string | null;
  /** The figures behind the picture: one county's reading, how it is written, and the shapes in force. */
  read: (fips: string, year: number) => Reading; write: (value: number | null) => string; tell: (value: number) => string; lines: readonly { id: string }[];
  onYear: (year: number) => void; onLayer: (layer: TimeLayerId) => void; onPlay: () => void; onView: (view: "map" | "3d") => void; onPick: (fips: string | null) => void; onStory: (story: KansasStory | null) => void;
  /** Every measure, for the panel behind "More", and the flat map. */
  measures: ReactNode; children: ReactNode;
};
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Every year of the temperature record with its exact total. The chart's own means are rounded, which can swap two close years. */
const heatOf = (data: TimeData) => data.heat.map((value, i) => ({ at: data.climateYears[0] + i, value }));

/** The warmest and coldest years on the statewide temperature record. */
export function extremes(data: TimeData) {
  const years = heatOf(data), by = (better: (a: number, b: number) => boolean) => years.reduce((best, item) => better(item.value, best.value) ? item : best).at;
  return { warmest: by((a, b) => a > b), coldest: by((a, b) => a < b) };
}

/** The page opens on the newest year of the record from this one on, and on the warmest year before it. */
const OPENS_ON_NEWEST = 2026;
export const openingYear = (data: TimeData) => data.climateYears[1] >= OPENS_ON_NEWEST ? data.climateYears[1] : extremes(data).warmest;

const nth = (value: number) => `${value}${value % 100 > 10 && value % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][value % 10] ?? "th"}`;
/** How the newest year ranks, from whichever end is nearer: "2025 was the 21st warmest of 131 years, averaged over the 105 counties." */
export function rankWords(data: TimeData) {
  const years = heatOf(data), { at, value } = years.at(-1)!, above = years.filter(item => item.value > value).length, below = years.filter(item => item.value < value).length;
  const tied = years.length - above - below > 1, warm = above <= below, place = Math.min(above, below) + 1;
  return `${at} ${tied ? "tied for" : "was"} the ${place === 1 ? "" : `${nth(place)} `}${warm ? "warmest" : "coldest"} of ${years.length} years, averaged over the ${data.counties.length} counties.`;
}

/** The one line under the land. */
export function lineFor({ data, layerId, year, county, reading, tell, label, from, flat = false }: { data: TimeData; layerId: TimeLayerId; year: number; county: string | null; reading: Reading; tell: (value: number) => string; label: string; from: number; flat?: boolean }) {
  if (year < from) return `No ${layerId === "people" || layerId === "density" ? "census counts" : `${label.toLowerCase()} records`} yet. These are the counties the law had drawn by ${year}.`;
  if (county) return reading && reading.value !== null ? `${county}: ${tell(reading.value)}${/census|s$/.test(reading.period) ? `, ${reading.period}` : ""}` : `${county} has no figure here.`;
  if (layerId === "temp") {
    const { warmest, coldest } = extremes(data), apart = Math.abs(warmest - coldest);
    if (year === warmest) return "The warmest year on record. Drag back and find the coldest.";
    if (year === coldest) return `You found it. The coldest year came exactly ${apart} years ${coldest < warmest ? "before" : "after"} the warmest.`;
    if (year === data.climateYears[1]) return rankWords(data);
  }
  return flat ? `${label} in ${year}` : RULES[layerId].says;
}

export function TimeStage({ data, map, groundHref, year, layerId, playing, view, title, notice, picked, stories, story, read, write, tell, lines, onYear, onLayer, onPlay, onView, onPick, onStory, measures, children }: Props) {
  const [state, setState] = useState<"still" | "3d" | "none">("still"), [more, setMore] = useState(false), [sound, setSound] = useState(false), [near, setNear] = useState<KansasStory | null>(null), [hover, setHover] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null), host = useRef<HTMLDivElement>(null), dock = useRef<HTMLDivElement>(null), head = useRef<HTMLParagraphElement>(null), tags = useRef<HTMLDivElement>(null), panel = useRef<HTMLElement>(null);
  const scene = useRef<TimeScene | null>(null), player = useRef<TimeSound | null>(null), marks = useRef<string[]>([]);
  const span = data.last - data.first + 1, rule = RULES[layerId], most = useMemo(() => mostOf(data, layerId), [data, layerId]);
  const names = useMemo(() => new Map(data.counties.map(county => [county.fips, county])), [data]);
  const shapes = useMemo((): TimeShape[] => [...map.eras.filter(era => era.kind === "county" || era.kind === "extinct"), ...map.counties.map(county => ({ id: county.fips, fips: county.fips, path: county.path }))], [map]);
  const bars = useMemo(() => statewide(data, layerId), [data, layerId]);
  const flat = view === "map" || state === "none", shown = hover ?? picked;

  // The tallest or most unusual counties carry their own names, so the picture can be read without touching it.
  const named = useMemo(() => {
    const found = data.counties.flatMap(({ fips }) => { const value = read(fips, year)?.value; return value === null || value === undefined ? [] : [{ fips, value }]; });
    if (!found.length) return [];
    found.sort((a, b) => b.value - a.value);
    const unusual = rule.usual ? [Math.abs(rule.share(found[0].value, most)) >= Math.abs(rule.share(found.at(-1)!.value, most)) ? found[0] : found.at(-1)!] : found[0].value > 0 ? found.slice(0, 2) : [];
    const own = shown ? found.filter(item => item.fips === shown) : [];
    return (own.length ? own : unusual).map(({ fips, value }) => ({ fips, name: names.get(fips)!.name.replace(/ County$/, ""), text: layerId === "drought" ? `drought index ${write(value)}` : write(value) }));
  }, [data, read, write, year, rule, most, shown, names, layerId]);
  useEffect(() => { marks.current = named.map(item => item.fips); });

  // ---- Dragging the land: it follows the finger, keeps rolling when let go, and settles on a year ----
  const onPickNow = useRef(onPick), turned = useRef(false), wheel = useRef({ id: -1, x: 0, from: 0, at: 0, speed: 0, time: 0, frame: 0 });
  useEffect(() => { onPickNow.current = fips => onPick(fips === picked ? null : fips); });
  const roll = useCallback((at: number) => { const next = Math.max(data.first, Math.min(data.last, at)); wheel.current.at = next; onYear(Math.round(next)); }, [data.first, data.last, onYear]);
  const down = (event: PointerEvent) => { if (event.button || flat) return; cancelAnimationFrame(wheel.current.frame); turned.current = false; wheel.current = { id: event.pointerId, x: event.clientX, from: year, at: year, speed: 0, time: event.timeStamp, frame: 0 }; };
  const move = (event: PointerEvent) => {
    const now = wheel.current; if (now.id !== event.pointerId) return;
    const far = event.clientX - now.x; if (!turned.current && Math.abs(far) < 7) return;
    if (!turned.current) { turned.current = true; (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); }
    const before = now.at, seconds = Math.max(0.001, (event.timeStamp - now.time) / 1000);
    roll(now.from + (far / Math.max(320, host.current!.clientWidth)) * 95);
    now.speed = now.speed * 0.6 + ((now.at - before) / seconds) * 0.4; now.time = event.timeStamp;
  };
  const up = (event: PointerEvent) => {
    const now = wheel.current; if (now.id !== event.pointerId) return;
    now.id = -1; if (!turned.current || calm() || event.timeStamp - now.time > 90) return;
    let last = performance.now();
    const spin = (time: number) => { const seconds = Math.min(0.05, (time - last) / 1000); last = time; now.speed *= Math.exp(-seconds * 2.6); roll(now.at + now.speed * seconds); if (Math.abs(now.speed) > 3 && now.at > data.first && now.at < data.last) now.frame = requestAnimationFrame(spin); };
    now.frame = requestAnimationFrame(spin);
  };
  const stop = () => cancelAnimationFrame(wheel.current.frame);
  useEffect(() => { const now = wheel.current; return () => cancelAnimationFrame(now.frame); }, []);

  // ---- The 3D model, after the picture ----
  useEffect(() => {
    if (view !== "3d" || !host.current) return;
    let gone = false, idle = 0;
    const label = () => {
      const width = host.current?.clientWidth ?? 0, taken: { x: number; y: number }[] = [];
      marks.current.forEach((fips, i) => {
        const tag = tags.current?.children[i] as HTMLElement | undefined, at = scene.current?.spot(fips);
        if (!tag || !at) return;
        const half = tag.offsetWidth / 2 + 8, x = Math.max(half, Math.min(width - half, at.x)), y = at.y - 46, clash = taken.some(other => Math.abs(other.x - x) < half * 2 && Math.abs(other.y - y) < 34);
        tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`; tag.style.opacity = at.shown && !clash ? "1" : "0";
        if (!clash) taken.push({ x, y });
      });
    };
    const start = async () => {
      try {
        const { startTimeScene } = await import("./time-scene");
        if (gone || !host.current) return;
        const made = await startTimeScene({
          host: host.current, shapes, labels: new Map(map.counties.map(county => [county.fips, county.label])), width: map.width, height: map.height, groundHref, reduced: calm(), onDraw: label,
          clear: () => { const box = root.current!.getBoundingClientRect(), words = head.current!.getBoundingClientRect(), base = dock.current!.getBoundingClientRect(); return { top: words.top - box.top + words.height * (box.height > box.width ? 0.95 : box.height < 520 ? 0.42 : 0.7), bottom: box.bottom - base.top + 8 }; },
          onTap: fips => { if (!turned.current) onPickNow.current(fips); }, onHover: setHover, onLost: () => { scene.current?.dispose(); scene.current = null; setState("none"); },
        });
        if (gone) { made.dispose(); return; }
        scene.current = made; setState("3d");
      } catch { if (!gone) setState("none"); }
    };
    const soon = () => { idle = window.setTimeout(start, 60); };
    if (document.readyState === "complete") soon(); else addEventListener("load", soon, { once: true });
    return () => { gone = true; clearTimeout(idle); removeEventListener("load", soon); scene.current?.dispose(); scene.current = null; setState(now => now === "none" ? now : "still"); };
  }, [view, shapes, map, groundHref]);

  useEffect(() => {
    if (state !== "3d") return;
    const drawn = new Set(lines.map(line => line.id));
    scene.current?.show({ usual: rule.usual, rung: rule.rung, picked: shown, marked: story?.counties ?? [], along: (year - data.first) / (span - 1), standing: shape => drawn.has(shape.id) ? stand(layerId, shape.fips ? read(shape.fips, year)?.value : null, most) : null });
  }, [state, year, layerId, shown, story, lines, rule, most, read, data.first, span]);

  // ---- A story is offered only once the year has come to rest beside it ----
  useEffect(() => {
    const wait = setTimeout(() => setNear(playing || story ? null : stories.find(item => item.year === year) ?? stories.find(item => Math.abs(item.year - year) === 1) ?? null), 380);
    return () => clearTimeout(wait);
  }, [year, playing, story, stories]);
  const offer = near && !story && !more && Math.abs(near.year - year) <= 1 ? near : null;
  const open = Boolean(story);
  useEffect(() => { if (open) panel.current?.focus({ preventScroll: true }); }, [open]);

  // ---- One note for each new figure ----
  const heard = useMemo(() => {
    const own = picked ? Array.from({ length: span }, (_, i) => { const reading = read(picked, data.first + i); return reading && reading.value !== null ? { ...reading, value: rule.share(reading.value, most) } : null; }) : null;
    const whole = own ?? Array.from({ length: span }, (_, i) => { const item = bars.find(bar => data.first + i >= bar.at && data.first + i < bar.at + bar.span); return item ? { value: rule.usual ? rule.share(item.value, most) : item.value, period: String(item.at) } : null; });
    const values = whole.flatMap(item => item ? [item.value] : []), low = Math.min(...values), high = Math.max(...values);
    return whole.map(item => item ? { period: item.period, share: high > low ? (item.value - low) / (high - low) : 0.5 } : null);
  }, [picked, read, data.first, span, rule, most, bars]);
  const lastNote = useRef("");
  useEffect(() => {
    if (!sound || story || !rule.higher) return;
    const note = heard[year - data.first], key = `${layerId} ${picked} ${note?.period}`;
    if (note && key !== lastNote.current) player.current?.play(note.share);
    lastNote.current = key;
  }, [sound, story, year, heard, layerId, picked, rule, data.first]);
  useEffect(() => () => player.current?.stop(), []);
  const listen = async () => {
    if (sound) { player.current?.stop(); player.current = null; setSound(false); return; }
    let context: AudioContext | null = null;
    try { context = new AudioContext(); void context.resume(); /* inside the tap, which is what lets a phone play it */ const { startTimeSound } = await import("./time-sound"); player.current?.stop(); player.current = startTimeSound(context); lastNote.current = ""; setSound(true); } catch { void context?.close(); /* No sound on this device: the button stays off. */ }
  };

  const county = picked ? names.get(picked)! : null, reading = picked ? read(picked, year) : null, first = bars[0]?.at ?? data.first, over = year > (bars.at(-1)?.at ?? data.last) + (bars.at(-1)?.span ?? 1) - 1;
  const period = read(data.counties[0].fips, year)?.period, since = period && /census|s$/.test(period) && !county ? period : null;
  const gaps = useMemo(() => data.counties.some(({ fips }) => { const value = read(fips, year)?.value; return value === null || value === undefined; }), [data, read, year]);
  const words = lineFor({ data, layerId, year, county: county?.name ?? null, reading, tell, label: title, from: first, flat });
  const /* How far a bar stands from the usual, or from zero: always an ordinary scale. */ far = (value: number) => rule.usual ? Math.abs(rule.rise(value, most) - rule.usual) : value, reach = Math.max(...bars.map(bar => far(bar.value)), 1e-9), x = (at: number) => ((at - data.first) / span) * 1000;
  const barColor = (value: number) => `rgb(${stand(layerId, rule.usual ? value : (value / reach) * most, most).tone.map(part => Math.round(part * 255)).join(" ")})`;

  return <section ref={root} className={styles.stage} data-view={flat ? "map" : state} data-story={open} aria-label="Hold time in your hand">
    <div className={styles.bar}>
      <SiteMenu small />
      <span className={styles.tools}>
        <select aria-label="Your county" value={picked ?? ""} onChange={event => onPick(event.target.value || null)}><option value="">Your county</option>{data.counties.map(item => <option key={item.fips} value={item.fips}>{item.name.replace(/ County$/, "")}</option>)}</select>
        <button type="button" aria-pressed={sound} aria-label="Sound" disabled={!rule.higher} title={rule.higher ? undefined : "This measure is not played as sound"} onClick={listen}>♪<span> {sound ? "Sound on" : "Sound"}</span></button>
        <button type="button" disabled={state === "none"} onClick={() => onView(view === "map" ? "3d" : "map")}>{flat ? "3D" : "Map"}</button>
      </span>
    </div>
    <h1 className={styles.name}>Kansas through time</h1>
    <p ref={head} className={styles.year} aria-hidden="true">{year}</p>
    <div ref={host} className={styles.land} hidden={flat} aria-hidden="true" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {state === "still" && !flat && <picture className={styles.still}>
        <source media="(max-aspect-ratio: 1/1)" srcSet="/through-time/first-tall.webp" width={624} height={1350} />
        <img src="/through-time/first-wide.webp" width={1440} height={900} alt="" fetchPriority="high" />
      </picture>}
    </div>
    {flat && <div className={styles.flat}>{children}</div>}
    <div ref={tags} className={styles.tags} hidden={flat || state !== "3d"} aria-hidden="true">{named.map(item => <span key={item.fips}><b>{item.name}</b> {item.text}</span>)}</div>

    <div ref={dock} className={styles.dock}>
      <div className={styles.offer} aria-live="polite">{offer && <button type="button" onClick={() => onStory(offer)}><b>{offer.when}</b> {offer.title}. <u>Read the story</u></button>}</div>
      <p className={styles.words} role={notice ? "status" : undefined}>{notice ?? (over ? `These figures end in ${data.last < year ? data.last : bars.at(-1)!.at + bars.at(-1)!.span - 1}.` : words)}</p>
      <p className={styles.key}>{sound && rule.higher && !heard.some(Boolean) ? `${county?.name ?? "Kansas"} has no figures here, so there is nothing to play.` : sound && rule.higher ? `You are hearing ${county ? county.name : "Kansas"}, one note for each new figure. ${rule.higher} is higher.` : <>{since && `Showing the ${since}. `}{year < first ? "Gray means there is no figure." : flat ? "Color shows the figure. The key is just below." : rule.key}{gaps && year >= first && " Gray means there is no figure."}</>} {county && <Link href={county.href}>All of {county.name}</Link>}</p>
      <div className={styles.measures}>
        {MAIN.map(item => <button key={item.id} type="button" aria-pressed={item.id === layerId} onClick={() => { stop(); onLayer(item.id); }}>{item.label}</button>)}
        <button type="button" aria-expanded={more} aria-controls="time-measures" onClick={() => setMore(!more)}>More</button>
      </div>
      <div className={styles.control}>
        <button type="button" className={styles.play} onClick={() => { stop(); onPlay(); }} aria-label={playing ? "Pause" : "Play the years"}><svg viewBox="0 0 24 24" aria-hidden="true">{playing ? <path d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <path d="M8 4.5v15l12-7.5z" />}</svg></button>
        <div className={styles.rail}>
          <svg viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true">
            {bars.map(bar => { const tall = Math.max(1.5, (far(bar.value) / reach) * (rule.usual ? 29 : 58)), upward = !rule.usual || rule.share(bar.value, most) >= 0; return <rect key={bar.at} x={x(bar.at) + 0.6} width={(bar.span / span) * 1000 - 1.2} y={rule.usual ? (upward ? 30 - tall : 30) : 60 - tall} height={tall} fill={barColor(bar.value)} opacity={year >= bar.at && year < bar.at + bar.span ? 1 : 0.72} />; })}
          </svg>
          <span className={styles.points} aria-hidden="true">{stories.map(item => <i key={item.id} data-near={offer?.id === item.id || story?.id === item.id} style={{ left: `${x(item.year + 0.5) / 10}%` }} />)}</span>
          <input type="range" min={data.first} max={data.last} value={year} aria-label="Year" aria-valuetext={`${year}. ${words}`} onPointerDown={stop} onChange={event => { stop(); onYear(Number(event.target.value)); }} />
          <span className={styles.ticks} aria-hidden="true">{[data.first, 1900, 1950, 2000, data.last].map(tick => <i key={tick} style={{ left: `${x(tick + 0.5) / 10}%` }}>{tick}</i>)}</span>
        </div>
      </div>
    </div>

    <div id="time-measures" className={styles.more} hidden={!more} onClick={event => { if ((event.target as HTMLElement).closest("button")) setMore(false); }}>{measures}</div>
    {story && <aside ref={panel} tabIndex={-1} className={styles.story} aria-label={story.title} onKeyDown={event => { if (event.key === "Escape") onStory(null); }}>
      <button type="button" className={styles.close} aria-label="Close the story" onClick={() => onStory(null)}>×</button>
      <p className={styles.when}>{story.when}</p><h2>{story.title}</h2><p className={styles.place}>{story.place}</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {story.image && <figure><img src={story.image.src} width={story.image.width} height={story.image.height} alt={story.image.alt} /><figcaption>{story.image.caption} <a href={story.image.href}>{story.image.credit}</a>{story.image.license && <>, <a href={story.image.license.href}>{story.image.license.name}</a></>}</figcaption></figure>}
      <p>{story.text}</p>{story.mapNote && <p className={styles.place}>{story.mapNote}</p>}
      <p className={styles.place}>Sources: {story.sources.map((source, i) => <span key={source.href}>{i > 0 && "; "}<a href={source.href}>{source.label}</a></span>)}</p>
    </aside>}
  </section>;
}
