"use client";

// The Light Table: Kansas as a solid model that pulls apart into layers. The handle, the layer names, the county list and
// the plumb line's findings are ordinary controls and text, so everything works without the 3D scene or a mouse.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { ArriveMap } from "../arrive-model";
import { readGround } from "../journey/scene";
import { findings, LAYER_IDS, LAYER_NAMES, layerWords, STRETCH, undrawn, type Below, type Counts, type LayerId, type Surface } from "../light-table-model";
import { FlatTable } from "./flat";
import type { LightTable as Scene, Touch } from "./scene";
import styles from "./light-table.module.css";

type Props = { map: ArriveMap; groundHref: string; hrefs: { surface: string; below: string }; counts: Counts; feet: Record<string, number>; heading: string };
type Spot = { x: number; y: number; chosen: Touch | null };
const QUIET = "(prefers-reduced-motion: reduce)";
const read = async (href: string) => { const response = await fetch(href); if (!response.ok) throw new Error(href); return response.json(); };

export function LightTable({ map, groundHref, hrefs, counts, feet, heading }: Props) {
  const [open, setOpen] = useState(0), [focus, setFocus] = useState<LayerId | null>(null), [spot, setSpot] = useState<Spot | null>(null), [passed, setPassed] = useState(0);
  const [surface, setSurface] = useState<Surface | null>(null), [below, setBelow] = useState<Below | null>(null), [view, setView] = useState<"still" | "3d" | "flat" | "none">("still"), [under, setUnder] = useState(false);
  const [hover, setHover] = useState<{ light: Touch; x: number; y: number } | null>(null), [inset, setInset] = useState({ top: 90, right: 0, bottom: 90, left: 0 }), [failed, setFailed] = useState(false);
  const stage = useRef<HTMLDivElement>(null), names = useRef<HTMLDivElement>(null), scene = useRef<Scene | null>(null), ground = useRef<ReturnType<typeof readGround> | null>(null), root = useRef<HTMLDivElement>(null), panel = useRef<HTMLElement>(null);
  const [tall, setTall] = useState<{ at: (x: number, y: number) => number } | null>(null);

  const drop = useCallback((x: number, y: number, chosen: Touch | null) => { setSpot({ x, y, chosen }); setPassed(0); }, []);
  const pull = useCallback((by: number) => setOpen(now => Math.max(0, Math.min(1, now + by))), []);

  // The picture is up first; then the towns and the 3D model, then the wells and earthquakes.
  useEffect(() => {
    let gone = false;
    const host = stage.current!, start = async () => {
      let top: Surface;
      try { top = await read(hrefs.surface) as Surface; } catch { if (!gone) { setFailed(true); setView("none"); } return; }
      if (gone) return;
      setSurface(top);
      const deeper = read(hrefs.below) as Promise<Below>;
      deeper.then(value => { if (!gone) setBelow(value); }, () => { if (!gone) setFailed(true); });
      const heights = read(groundHref).then(readGround).then(value => {
        ground.current = value;
        if (!gone) setTall({ at: (x, y) => value.feet[Math.max(0, Math.min(value.height - 1, Math.round(y / value.step))) * value.width + Math.max(0, Math.min(value.width - 1, Math.round(x / value.step)))] });
      }).catch(() => undefined);
      try {
        const { startLightTable } = await import("./scene");
        const made = await startLightTable({
          host, map, surface: top, groundHref, reduced: matchMedia(QUIET).matches,
          onTouch: drop, onHover: (light, x, y) => setHover(light ? { light, x, y } : null), onPull: pull, onPassed: setPassed, onUnder: setUnder,
          onLayers: heights => { // A name stands level with its layer, and never on top of the heading or the name above it.
            const row = host.clientHeight < 520 || host.clientWidth < 760 ? 34 : 46, head = document.querySelector("h1")?.parentElement?.getBoundingClientRect(); let floor = (head && host.clientWidth < 760 ? head.bottom - host.getBoundingClientRect().top + 40 : 60) - row;
            for (const node of names.current?.querySelectorAll<HTMLElement>("[data-layer]") ?? []) { floor = Math.max(floor + row, heights[node.dataset.layer as LayerId]); node.style.setProperty("--y", `${floor.toFixed(1)}px`); } },
          onLost: () => { scene.current?.dispose(); scene.current = null; setView("flat"); },
        });
        if (gone) { made.dispose(); return; }
        scene.current = made; setView("3d"); deeper.then(value => scene.current?.below(value), () => undefined);
      } catch { await heights; if (!gone) setView("flat"); }
    };
    const wait = "requestIdleCallback" in window ? requestIdleCallback(() => void start(), { timeout: 600 }) : setTimeout(() => void start(), 120);
    return () => { gone = true; if ("cancelIdleCallback" in window) cancelIdleCallback(wait as number); else clearTimeout(wait); scene.current?.dispose(); scene.current = null; };
  }, [groundHref, hrefs, map, drop, pull]);

  const county = useMemo(() => spot && map.counties.find(item => item.fips === countyOf(map, spot.x, spot.y)), [map, spot]);
  const found = useMemo(() => {
    if (!spot || !surface || !below) return [];
    const [lon, lat] = undrawn(map, spot.x, spot.y);
    return findings({ surface, below, feet: tall ? tall.at(spot.x, spot.y) : feet[county?.fips ?? ""] ?? 0, lon, lat, chosen: spot.chosen });
  }, [spot, surface, below, tall, map, feet, county]);
  const touches = useMemo(() => found.flatMap(item => item.index === null ? [] : [{ layer: item.layer, index: item.index }]), [found]);

  // The model stands in the part of the screen the words and the panel leave free.
  useEffect(() => {
    const measure = () => {
      const box = root.current?.getBoundingClientRect(); if (!box) return;
      const phone = box.width < 760 || box.width < box.height * 0.8, card = panel.current?.getBoundingClientRect();
      setInset(phone ? { top: spot ? 64 : 128, right: 46, bottom: card ? box.bottom - card.top + 4 : 120, left: 6 }
        : { top: 108, right: card ? box.right - card.left + 10 : 110, bottom: 84, left: open > 0.3 ? 130 : 40 });
    };
    measure(); const watch = new ResizeObserver(measure); if (root.current) watch.observe(root.current); if (panel.current) watch.observe(panel.current);
    return () => watch.disconnect();
  }, [spot, open, found]);
  useEffect(() => { scene.current?.show({ open, focus, spot, county: county?.fips ?? null, found: touches, inset }); }, [open, focus, spot, county, touches, inset, view]);

  const again = () => { setOpen(0); setFocus(null); setSpot(null); scene.current?.home(); };
  const keys = (event: React.KeyboardEvent) => {
    const turns: Record<string, [number, number]> = { ArrowLeft: [12, 0], ArrowRight: [-12, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] };
    if (turns[event.key]) scene.current?.turn(...turns[event.key]); else if (event.key === "+" || event.key === "=") scene.current?.closer(1.2); else if (event.key === "-") scene.current?.closer(1 / 1.2); else if (event.key === "Home") scene.current?.home(); else return;
    event.preventDefault();
  };
  const shown = view === "3d" ? passed : found.length, name = (light: Touch) => {
    if (light.layer === "people") { const [, , people, title] = surface!.towns[light.index]; return `${title}, ${people.toLocaleString("en-US")}`; }
    if (light.layer === "water") return `Well, ${Math.max(0, Math.round(below!.wells[light.index][2]))} feet to water`;
    const [, , km, magnitude, date] = below!.quakes[light.index]; return `Magnitude ${magnitude.toFixed(1)}, ${date.slice(0, 4)}, ${km} km down`;
  };
  const caption = failed && !below ? (surface ? "The wells and earthquakes did not load. Reload the page to try again." : "The records did not load. Reload the page to try again.")
    : under ? "You are under Kansas, looking up. Every star is a town." : focus ? layerWords(focus, counts)
    : open > 0.05 ? "Every light is a record. The gaps between layers are only for viewing." : spot ? "" : "Lift the handle, or touch a place.";

  return <div ref={root} className={styles.table} data-view={view} data-open={open > 0.05} data-spot={Boolean(spot)}>
    <div ref={stage} className={styles.stage} role="application" tabIndex={0} aria-label="Model of Kansas. Arrow keys turn it, plus and minus move closer or away, Home returns it." onKeyDown={keys}>
      {(view === "still" || view === "none") && <picture className={styles.still}>
        <source media="(max-aspect-ratio: 4/5)" srcSet="/light-table/closed-tall.webp" width={780} height={1688} />
        <img src="/light-table/closed-wide.webp" width={1600} height={1000} alt="" fetchPriority="high" />
      </picture>}
      {view === "flat" && surface && <FlatTable map={map} surface={surface} below={below} feet={feet} open={open} focus={focus} spot={spot} found={touches} inset={inset} county={county?.fips ?? null} onTouch={drop} />}
      {hover && surface && <p className={styles.tip} style={{ transform: `translate(${hover.x}px, ${hover.y}px)` }} aria-hidden="true"><span>{name(hover.light)}</span></p>}
    </div>

    <header className={styles.head}>
      <Link href="/" className={styles.back}>← Kansas map</Link>
      <h1>{heading}</h1>
      <p className={styles.caption} role="status">{caption}</p>
    </header>

    <div ref={names} className={styles.names} role="group" aria-label="Bring one layer forward" data-flat={view === "flat"} inert={open < 0.35}>
      {LAYER_IDS.map(id => <button key={id} type="button" data-layer={id} aria-pressed={focus === id} onClick={() => setFocus(focus === id ? null : id)}><i aria-hidden="true" />{LAYER_NAMES[id]}</button>)}
    </div>

    <Handle open={open} onOpen={setOpen} />

    {spot && found.length > 0 && <section ref={panel} className={styles.panel} aria-labelledby="plumb-title">
      <div className={styles.title}><h2 id="plumb-title">{county ? county.name : "This spot"}</h2><button type="button" onClick={() => setSpot(null)} aria-label="Lift the plumb line">×</button></div>
      <ol aria-live="polite">{found.map((item, i) => <li key={item.layer} data-layer={item.layer} data-on={i < shown} aria-hidden={i >= shown}>
        <span>{LAYER_NAMES[item.layer]}</span><b>{item.big}</b> {item.small}{item.note && <em>{item.note}</em>}{item.link && i < shown && <>{" "}<a href={item.link.href}>{item.link.label}</a></>}
      </li>)}</ol>
      {county && <Link className={styles.county} href={`/counties/${county.slug}`} prefetch={false}>All of {county.name} →</Link>}
    </section>}

    <div className={styles.foot}>
      <label><span>Drop a line in</span>
        <select value={county?.fips ?? ""} onChange={event => { const item = map.counties.find(row => row.fips === event.target.value); if (item) drop(item.label[0], item.label[1], null); else setSpot(null); }}>
          <option value="">Choose a county</option>{map.counties.map(item => <option key={item.fips} value={item.fips}>{item.name}</option>)}
        </select></label>
      {(open > 0 || spot) && <button type="button" className={styles.quiet} onClick={again}>Put it back</button>}
      <details className={styles.about}><summary>How this is drawn</summary><div>
        <p>Every point of light is one record: a town with a {counts.census} census count, a well measured in winter {counts.winter}, or an earthquake in the U.S. Geological Survey catalog from {counts.years[0]} to {counts.years[1]}. The table and the dark are only a setting.</p>
        <p>Each layer has its own height scale, because one scale cannot show them all. The land is about {STRETCH.land} times taller than life, depth to water about {STRETCH.water} times, and earthquake depth {STRETCH.deep} times. The gaps between the layers are only for viewing.</p>
        <p>Wells are measurements at single points, so nothing is drawn between them. Winter {counts.winter} is the latest with wells measured across the state. Earthquake depths are uncertain, and many are listed at exactly 5 km because no depth could be worked out. More small earthquakes have been caught since 2014, partly because more instruments are listening.</p>
        <p>Sources: ground from the U.S. Geological Survey&rsquo;s 3D Elevation Program; census counts from the Kansas Statistical Abstract, with places from the U.S. Census Bureau and the Geographic Names Information System; wells from the <a href="https://api.waterdata.usgs.gov/">USGS Water Data</a> service; earthquakes from the <a href="https://earthquake.usgs.gov/data/comcat/">USGS ANSS catalog</a>. The tables are free on <Link href="/datasets">Dataset downloads</Link>.</p>
        <p><Link href="/all-pages">All pages</Link></p>
      </div></details>
    </div>
    <noscript><p className={styles.noscript}>This model needs JavaScript. The same records are on the <Link href="/counties">county pages</Link>.</p></noscript>
  </div>;
}

/** Which county a drawing point is in, by the even-odd rule on each outline, so it works with or without the 3D scene. */
const rings = new Map<string, number[][][]>();
function countyOf(map: ArriveMap, x: number, y: number) {
  for (const county of map.counties) {
    let own = rings.get(county.fips);
    if (!own) { own = county.path.split("M").filter(Boolean).map(part => [...part.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map(pair => [Number(pair[1]), Number(pair[2])])); rings.set(county.fips, own); }
    let inside = false;
    for (const ring of own) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, ay] = ring[i], [bx, by] = ring[j]; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside; }
    if (inside) return county.fips;
  }
  return null;
}

/** The one large control. Drag it up, tap it, or use the arrow keys, Page Up, Home and End. */
function Handle({ open, onOpen }: { open: number; onOpen: React.Dispatch<React.SetStateAction<number>> }) {
  const track = useRef<HTMLDivElement>(null), held = useRef<{ from: number; at: number; moved: boolean } | null>(null);
  const set = (value: number) => onOpen(Math.max(0, Math.min(1, value)));
  const keys = (event: React.KeyboardEvent) => {
    // Steps add to the latest value, so holding a key down never loses one.
    const steps: Record<string, number> = { ArrowUp: 0.1, ArrowRight: 0.1, ArrowDown: -0.1, ArrowLeft: -0.1, PageUp: 0.25, PageDown: -0.25, Home: -1, End: 1 };
    if (event.key in steps) onOpen(now => Math.max(0, Math.min(1, Math.round((now + steps[event.key]) * 100) / 100)));
    else if (event.key === "Enter" || event.key === " ") onOpen(now => now > 0.5 ? 0 : 1); else return;
    event.preventDefault();
  };
  return <div ref={track} className={styles.track} style={{ "--open": open } as React.CSSProperties}>
    <span className={styles.pull} aria-hidden="true">{open > 0.05 ? "" : "Pull up"}</span>
    <div className={styles.knob} role="slider" tabIndex={0} aria-label="Pull Kansas apart" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(open * 100)} aria-valuetext={open < 0.02 ? "Closed" : open > 0.98 ? "Fully apart" : `${Math.round(open * 100)} percent apart`} onKeyDown={keys}
      onPointerDown={event => { if (event.button) return; event.currentTarget.setPointerCapture(event.pointerId); held.current = { from: event.clientY, at: open, moved: false }; }}
      onPointerMove={event => { const hold = held.current; if (!hold) return; const by = hold.from - event.clientY; if (Math.abs(by) > 4) hold.moved = true; if (hold.moved) set(hold.at + by / Math.max(80, (track.current!.clientHeight - event.currentTarget.clientHeight))); }}
      onPointerUp={() => { const hold = held.current; held.current = null; if (hold && !hold.moved) set(open > 0.5 ? 0 : 1); }} onPointerCancel={() => { held.current = null; }}>
      <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M11 16l9-8 9 8M11 24l9 8 9-8" /></svg>
    </div>
  </div>;
}
