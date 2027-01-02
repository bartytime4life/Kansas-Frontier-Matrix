"use client";

// The Light Table: Kansas made of light. Its ground lifts away from what lies beneath, and any county rises. The handle, the layer names, the county list and
// the plumb line's findings are ordinary controls and text, so everything works without the 3D scene or a mouse.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { ArriveMap } from "../arrive-model";
import { readGround } from "../journey/scene";
import { drawn, findings, FLAT_STRETCH, LAYER_IDS, LAYER_NAMES, layerWords, STRETCH, undrawn, type Below, type Counts, type LayerId, type Rivers, type Surface } from "../light-table-model";
import { readView, USUAL, viewAddress, type SharedView } from "../light-table-address";
import { COUNTY_STRETCH } from "../light-table-ground";
import { FAIR_MAGNITUDE, censusOf, depthIn, FIRST_YEAR, LAST_YEAR, PLAY_SECONDS, secondsAt, yearAt, yearWords, type TableStory, type Years } from "../light-table-years";
import { FlatTable } from "./flat";
import type { GroundFiles, Label, LightTable as Scene, Risen, Touch } from "./scene";
import styles from "./light-table.module.css";
import { SiteMenu } from "../site-menu";

type Props = { map: ArriveMap; groundHref: string; ground: GroundFiles; hrefs: { surface: string; below: string; rivers: string; people: string; wells: string }; counts: Counts; feet: Record<string, number>; stories: readonly TableStory[]; heading: string };
type Spot = { x: number; y: number; chosen: Touch | null };
/** Whether a browser can fill the screen does not change while the page is open. */
const never = () => () => undefined;
/** With the screen filled for a group, this long without a touch puts everything back for the next person. */
const ALONE = 120_000;
const QUIET = "(prefers-reduced-motion: reduce)";
const read = async (href: string) => { const response = await fetch(href); if (!response.ok) throw new Error(href); return response.json(); };

export function LightTable({ map, groundHref, ground: files, hrefs, counts, feet, stories, heading }: Props) {
  const [open, setOpen] = useState(0), [focus, setFocus] = useState<LayerId | null>(null), [spot, setSpot] = useState<Spot | null>(null), [passed, setPassed] = useState(0);
  const [surface, setSurface] = useState<Surface | null>(null), [below, setBelow] = useState<Below | null>(null), [view, setView] = useState<"still" | "3d" | "flat" | "none">("still"), [under, setUnder] = useState(false);
  const [hover, setHover] = useState<{ light: Touch; x: number; y: number } | null>(null), [inset, setInset] = useState({ top: 90, right: 0, bottom: 90, left: 0 }), [failed, setFailed] = useState(false);
  const stage = useRef<HTMLDivElement>(null), names = useRef<HTMLDivElement>(null), scene = useRef<Scene | null>(null), ground = useRef<ReturnType<typeof readGround> | null>(null), root = useRef<HTMLDivElement>(null), panel = useRef<HTMLElement>(null);
  const scale = useRef<HTMLDivElement>(null), room = useRef(0), [turn, setTurn] = useState(0), [span, setSpan] = useState<Risen | null>(null);
  const [tall, setTall] = useState<{ at: (x: number, y: number) => number } | null>(null);

  // The years: one clock, run by the 3D scene, or by a plain timer when there is none.
  const [big, setBig] = useState(false), filled = useRef(false);
  const [tour, setTour] = useState<{ year: number; seconds: number; running: boolean } | null>(null), [years, setYears] = useState<Years | null>(null), [waiting, setWaiting] = useState(false), [lost, setLost] = useState(false);
  const [rivers, setRivers] = useState<Rivers | null>(null);
  // What the 3D scene has to take over when it is ready after the years have started.
  const kept = useRef({ years, tour }); useEffect(() => { kept.current = { years, tour }; }, [years, tour]);
  const leave = useCallback(() => { setTour(null); scene.current?.stop(); }, []);
  const to = (seconds: number, running: boolean) => { scene.current?.play(seconds, running); setTour({ year: Math.floor(yearAt(seconds)), seconds, running }); };
  const begin = async (from: number | null = null) => {
    setWaiting(true); setLost(false);
    try {
      const [towns, wells] = years ? [years.towns, years.wells] : await Promise.all([read(hrefs.people), read(hrefs.wells)]) as [Years["towns"], Years["wells"]];
      const loaded = years ?? { towns, wells }; if (!years) setYears(loaded);
      setSpot(null); setFocus(null); setOpen(0); scene.current?.years(loaded); if (from === null) to(0, true); else to(from === LAST_YEAR ? PLAY_SECONDS : secondsAt(from + 0.7), false);
    } catch { setLost(true); }
    setWaiting(false);
  };
  useEffect(() => { if (!tour?.running || view === "3d") return; const timer = setTimeout(() => setTour(now => { if (!now) return now; const seconds = Math.min(PLAY_SECONDS, now.seconds + 0.5); return { year: Math.floor(yearAt(seconds)), seconds, running: seconds < PLAY_SECONDS }; }), 500); return () => clearTimeout(timer); }, [tour, view]);

  const drop = useCallback((x: number, y: number, chosen: Touch | null) => { setSpot({ x, y, chosen }); setPassed(0); leave(); }, [leave]);
  // The words follow the light down, but a slow device never holds them back for more than a few seconds.
  useEffect(() => { if (!spot) return; const timer = setTimeout(() => setPassed(LAYER_IDS.length), 4000); return () => clearTimeout(timer); }, [spot]);
  const pull = useCallback((by: number) => { leave(); setOpen(now => Math.max(0, Math.min(1, now + by))); }, [leave]);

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
          host, map, surface: top, ground: files, stories, reduced: matchMedia(QUIET).matches,
          onTouch: drop, onHover: (light, x, y) => setHover(light ? { light, x, y } : null), onPull: pull, onPassed: count => setPassed(now => Math.max(now, count)), onUnder: setUnder, onYear: (year, seconds, running) => setTour({ year, seconds, running }),
          onLabels: labels => write(scale.current, labels, room.current, filled.current ? 1.5 : 1), onRisen: setSpan,
          onLayers: heights => { // A name stands level with its layer, and never on top of the heading or the name above it.
            const row = host.clientHeight < 520 || host.clientWidth < 760 ? 34 : filled.current ? 62 : 46, head = document.querySelector("h1")?.parentElement?.getBoundingClientRect(); let floor = (head && host.clientWidth < 760 ? head.bottom - host.getBoundingClientRect().top + 40 : 60) - row;
            for (const node of names.current?.querySelectorAll<HTMLElement>("[data-layer]") ?? []) { floor = Math.max(floor + row, heights[node.dataset.layer as LayerId]); node.style.setProperty("--y", `${floor.toFixed(1)}px`); } },
          onLost: () => { scene.current?.dispose(); scene.current = null; setView("flat"); },
        });
        if (gone) { made.dispose(); return; }
        scene.current = made; setView("3d");
        if (kept.current.years) { made.years(kept.current.years); if (kept.current.tour) made.play(kept.current.tour.seconds, kept.current.tour.running); }
        void deeper.then(value => scene.current?.below(value), () => undefined);
        // Rivers and the finer ground only add to a view that is already whole, so either may fail quietly.
        void (read(hrefs.rivers) as Promise<Rivers>).then(value => { if (!gone) { setRivers(value); scene.current?.rivers(value); } }, () => undefined).then(() => host.clientWidth >= 900 ? scene.current?.sharpen() : undefined).catch(() => undefined);
      } catch { await heights; if (gone) return; setView("flat"); void (read(hrefs.rivers) as Promise<Rivers>).then(value => { if (!gone) setRivers(value); }, () => undefined); }
    };
    const wait = "requestIdleCallback" in window ? requestIdleCallback(() => void start(), { timeout: 600 }) : setTimeout(() => void start(), 120);
    return () => { gone = true; if ("cancelIdleCallback" in window) cancelIdleCallback(wait as number); else clearTimeout(wait); scene.current?.dispose(); scene.current = null; };
  }, [groundHref, files, hrefs, map, stories, drop, pull]);

  const county = useMemo(() => spot && map.counties.find(item => item.fips === countyOf(map, spot.x, spot.y)), [map, spot]);
  const found = useMemo(() => {
    if (!spot || !surface || !below) return [];
    const [lon, lat] = undrawn(map, spot.x, spot.y);
    return findings({ surface, below, feet: tall ? tall.at(spot.x, spot.y) : feet[county?.fips ?? ""] ?? 0, lon, lat, chosen: spot.chosen });
  }, [spot, surface, below, tall, map, feet, county]);
  const touches = useMemo(() => found.flatMap(item => item.index === null ? [] : [{ layer: item.layer, index: item.index }]), [found]);

  const story = tour && stories.find(item => item.year === tour.year), telling = Boolean(story);
  useEffect(() => { room.current = spot ? inset.right : 0; }, [spot, inset]);
  // The model stands in the part of the screen the words and the panel leave free.
  useEffect(() => {
    const measure = () => {
      const box = root.current?.getBoundingClientRect(); if (!box) return;
      const phone = box.width < 760 || box.width < box.height * 0.8, card = panel.current?.getBoundingClientRect();
      setInset(telling ? (phone ? { top: 50, right: 6, bottom: Math.min(300, box.height * 0.4), left: 6 } : { top: 20, right: 20, bottom: view === "flat" ? box.height * 0.42 : 70, left: box.width * 0.3 })
        : phone ? { top: spot ? 64 : 110, right: 46, bottom: card ? box.bottom - card.top + 4 : 120, left: 6 }
        : { top: spot ? 60 : 40, right: card ? box.right - card.left + 10 : 110, bottom: big ? 90 : 60, left: open > 0.3 ? (big ? 210 : 130) : 40 });
    };
    measure(); const watch = new ResizeObserver(measure); if (root.current) watch.observe(root.current); if (panel.current) watch.observe(panel.current);
    return () => watch.disconnect();
  }, [spot, open, found, big, telling, view]);
  // A county rises while the ground is down. Once the ground is overhead, the line drops through the layers instead.
  const rise = county && open < 0.3 ? county.fips : null;
  useEffect(() => { scene.current?.show({ open, focus, spot, rise, turn, found: touches, inset }); }, [open, focus, spot, rise, turn, touches, inset, view]);

  const again = useCallback(() => { leave(); setOpen(0); setFocus(null); setSpot(null); scene.current?.home(); if (location.search) history.replaceState(history.state, "", location.pathname); }, [leave]);

  // A sent link opens on the same view, once the model can show it.
  const asked = useRef<SharedView | null | undefined>(undefined);
  useEffect(() => {
    if (!surface || (view !== "3d" && view !== "flat") || asked.current === null) return;
    asked.current = null; const wanted = readView(location.search, new Set(map.counties.map(item => item.slug))); if (!wanted) return;
    queueMicrotask(() => {
      const { place, year, angle } = wanted, item = place && "county" in place ? map.counties.find(row => row.slug === place.county) : undefined, [x, y] = item ? item.label : place && "lon" in place ? drawn(map, place.lon, place.lat) : [0, 0];
      setOpen(wanted.open); setFocus(wanted.layer); const fits = place && countyOf(map, x, y); if (fits) drop(x, y, null);
      scene.current?.look(angle, year !== null || Boolean(fits && wanted.open < 0.3));
      if (year !== null) void begin(year);
    });
  }, [surface, view]); // eslint-disable-line react-hooks/exhaustive-deps -- read once, when the model is ready
  const [said, setSaid] = useState("");
  const share = async () => {
    const at = spot && undrawn(map, spot.x, spot.y), middle = county && spot && spot.x === county.label[0] && spot.y === county.label[1];
    const link = `${location.origin}${location.pathname}${viewAddress({ open, layer: focus, place: middle ? { county: county.slug } : at ? { lon: at[0], lat: at[1] } : null, year: tour?.year ?? null, angle: scene.current?.angle() ?? USUAL })}`;
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { try { await navigator.share({ title: "The Light Table", url: link }); } catch { /* closed without sending */ } return; }
    try { await navigator.clipboard.writeText(link); setSaid("The link is copied. It opens this same view."); } catch { setSaid(`Copy this link: ${link}`); }
  };

  // Filling the screen hides what leads away from the model and makes the words large enough for a room.
  const canFill = useSyncExternalStore(never, () => Boolean(document.fullscreenEnabled), () => false);
  useEffect(() => {
    const changed = () => { const on = document.fullscreenElement === root.current; filled.current = on; setBig(on); setSaid(""); for (const item of root.current?.querySelectorAll<HTMLDetailsElement>("details[open]") ?? []) item.open = false; };
    document.addEventListener("fullscreenchange", changed); return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  const playing = Boolean(tour?.running);
  useEffect(() => {
    if (!big || playing) return; const host = root.current!; let timer = setTimeout(again, ALONE);
    const touched = () => { clearTimeout(timer); timer = setTimeout(again, ALONE); }, kinds = ["pointerdown", "pointermove", "wheel", "keydown", "input"];
    for (const kind of kinds) host.addEventListener(kind, touched, { passive: true }); return () => { clearTimeout(timer); for (const kind of kinds) host.removeEventListener(kind, touched); };
  }, [big, playing, again]);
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
  const words = useMemo(() => tour && years && below ? yearWords(tour.year, years, below.quakes) : null, [tour?.year, years, below]); // eslint-disable-line react-hooks/exhaustive-deps -- only the year matters
  // Without 3D, the same drawing is given only that year's records.
  const then = useMemo(() => {
    if (!tour || !years || !surface || !below || view !== "flat") return null; const at = censusOf(years.towns, tour.year), winter = Math.min(years.wells.last, tour.year);
    return { surface: { ...surface, towns: years.towns.places.flatMap(([lon, lat, title, counts]) => counts[at] === null ? [] : [[lon, lat, counts[at], title, ""] as const]) },
      below: { ...below, wells: years.wells.wells.flatMap(well => { const depth = depthIn(well, years.wells.first, winter); return depth === null ? [] : [[well[0], well[1], depth, well[2]] as const]; }), quakes: below.quakes.filter(quake => quake[3] >= FAIR_MAGNITUDE && Number(quake[4].slice(0, 4)) <= tour.year) } };
  }, [tour?.year, years, surface, below, view]); // eslint-disable-line react-hooks/exhaustive-deps -- only the year matters
  const caption = lost ? "The earlier years did not load. Try Play again." : tour ? (tour.running ? "" : words ? `${tour.year}: ${story ? `${story.title}, ${story.when}, ${story.towns.join(", ")}. ` : ""}${words.words}. ${words.note}` : "") : failed && !below ? (surface ? "The wells and earthquakes did not load. Reload the page to try again." : "The records did not load. Reload the page to try again.")
    : focus ? layerWords(focus, counts, view === "flat") : under ? "You are under Kansas. Blue threads are wells, red lights are earthquakes, and the gold ones above are towns." 
    : open > 0.05 ? "Every light is a record. The gap under the ground is only for viewing." : rise && view === "3d" ? (span ? `Brighter ground is higher. The lines are ${span.lines} feet of height apart, and the ground is drawn about ${COUNTY_STRETCH} times taller than life.` : "") : spot ? "" : "Gold lights are towns, one light for every 100 people. Blue lines are rivers. Touch a county, or lift the handle to see what is underneath.";

  return <div ref={root} className={styles.table} data-view={view} data-open={open > 0.05} data-spot={Boolean(spot)} data-tour={Boolean(tour)} data-big={big}>
    <div ref={stage} className={styles.stage} role="application" tabIndex={0} aria-label="Model of Kansas. Arrow keys turn it, plus and minus move closer or away, Home returns it." onKeyDown={keys}>
      {(view === "still" || view === "none") && <picture className={styles.still}>
        <source media="(max-aspect-ratio: 4/5)" srcSet="/light-table/closed-tall.webp" width={780} height={1688} />
        <img src="/light-table/closed-wide.webp" width={1600} height={1000} alt="" fetchPriority="high" />
      </picture>}
      {view === "flat" && surface && <FlatTable map={map} rivers={rivers} surface={then?.surface ?? surface} below={then?.below ?? below} feet={feet} open={tour ? (tour.year < 1961 ? 0 : 1) : open} focus={focus} spot={spot} found={touches} inset={inset} marked={story ? story.fips : county ? [county.fips] : []} onTouch={drop} />}
      {hover && surface && <p className={styles.tip} style={{ transform: `translate(${hover.x}px, ${hover.y}px)` }} aria-hidden="true"><span>{name(hover.light)}</span></p>}
      {view === "3d" && <div ref={scale} className={styles.scale} aria-hidden="true" />}
    </div>

    <header className={styles.head}>
      <div className={styles.back}><SiteMenu small /></div>
      <h1>{heading}</h1>
      <p className={styles.caption} role="status">{caption}</p>
    </header>

    {tour && words && <div className={styles.year} data-story={Boolean(story)}><b>{tour.year}</b>{story ? <><span>{story.title}</span><i>{story.when} · {story.towns.join(", ")}</i>{!big && <a href={`/kansas-through-time#story-${story.id}`}>Read this story</a>}</> : <><span>{words.words}</span>{words.note && <i>{words.note}</i>}</>}</div>}

    <div ref={names} className={styles.names} role="group" aria-label="Bring one layer forward" data-flat={view === "flat"} inert={open < 0.35 || Boolean(tour)}>
      {LAYER_IDS.map(id => <button key={id} type="button" data-layer={id} aria-pressed={focus === id} onClick={() => setFocus(focus === id ? null : id)}><i aria-hidden="true" />{LAYER_NAMES[id]}</button>)}
    </div>

    <Handle open={open} onOpen={value => { leave(); setOpen(value); }} />

    {spot && found.length > 0 && <section ref={panel} className={styles.panel} aria-labelledby="plumb-title">
      <div className={styles.title}><h2 id="plumb-title">{county ? county.name : "This spot"}</h2><button type="button" onClick={() => setSpot(null)} aria-label="Lift the plumb line">×</button></div>
      <div className={styles.near}><p>{spot.chosen ? "Nearest the light you touched" : county && spot.x === county.label[0] && spot.y === county.label[1] ? "Nearest the middle of the county" : "Nearest the spot you touched"}</p>{rise && view === "3d" && <button type="button" className={styles.replay} onClick={() => { setPassed(0); setTurn(turn + 1); }}>Raise it again</button>}</div>
      <ol aria-live="polite">{found.map((item, i) => <li key={item.layer} data-layer={item.layer} data-on={i < shown} aria-hidden={i >= shown}>
        <span>{LAYER_NAMES[item.layer]}</span><b>{item.big}</b> {item.small}{item.note && <em>{item.note}</em>}{item.layer === "land" && span && <em>The county runs from about {tens(span.low)} to {tens(span.high)} feet.</em>}{item.link && i < shown && <>{" "}<a href={item.link.href}>{item.link.label}</a></>}
      </li>)}</ol>
      {county && <Link className={styles.county} href={`/counties/${county.slug}`} prefetch={false}>All of {county.name} →</Link>}
    </section>}

    <div className={styles.foot}>
      {tour ? <div className={styles.clock} role="group" aria-label="Kansas through the years">
        <button type="button" className={styles.play} aria-label={tour.running ? "Pause" : tour.seconds >= PLAY_SECONDS ? "Play again" : "Play"} onClick={() => to(tour.seconds >= PLAY_SECONDS ? 0 : tour.seconds, !tour.running)}><Sign pause={tour.running} /></button>
        <label><span>Year</span><input type="range" min={FIRST_YEAR} max={LAST_YEAR} step={1} value={tour.year} onChange={event => { const year = Number(event.target.value); to(year === LAST_YEAR ? PLAY_SECONDS : secondsAt(year + 0.7), false); }} /></label>
      </div> : <button type="button" className={styles.play} disabled={waiting || !surface || !below} onClick={() => void begin()}><Sign pause={false} /><span>{waiting ? "Loading the years" : `Play ${FIRST_YEAR} to ${LAST_YEAR}`}</span></button>}
      <label><span>Raise a county</span>
        <select value={county?.fips ?? ""} onChange={event => { const item = map.counties.find(row => row.fips === event.target.value); if (item) { setOpen(0); drop(item.label[0], item.label[1], null); } else setSpot(null); }}>
          <option value="">Choose a county</option>{map.counties.map(item => <option key={item.fips} value={item.fips}>{item.name}</option>)}
        </select></label>
      {(open > 0 || spot || tour) && <button type="button" className={styles.quiet} onClick={again}>Put it back</button>}
      <details className={styles.about} name="light-table-more"><summary>Share</summary><div className={styles.share}>
        <button type="button" onClick={() => void share()}>Send this view</button>
        {canFill && <button type="button" onClick={() => void root.current?.requestFullscreen().catch(() => setSaid("This browser would not fill the screen."))}>Fill the screen</button>}
        {canFill && <p>Filling the screen makes the words larger, for a classroom or a room full of people. After two minutes without a touch it starts over.</p>}
        <p role="status">{said}</p>
      </div></details>
      {big && <button type="button" className={`${styles.quiet} ${styles.leave}`} onClick={() => void document.exitFullscreen()}>Leave full screen</button>}
      <details className={styles.about} name="light-table-more"><summary>How this is drawn</summary><div>
        <p>Every light is one record: a measured height of the ground, a mapped river, a town with a {counts.census} census count, a well measured in winter {counts.winter}, or an earthquake in the U.S. Geological Survey catalog from {counts.years[0]} to {counts.years[1]}. The ground is lit from the southeast so its shape shows. The dark, the glow around each light and the haze far away are only a setting.</p>
        <p>Each gold light stands for 100 people in the 2020 census. A town&rsquo;s lights are spread around it, wider where more people live, so where one of them falls is not a record.</p>
        <p>{view === "flat" ? <>Depth to water is drawn about {FLAT_STRETCH.water} times deeper than life, and earthquake depth {FLAT_STRETCH.deep} times.</> : <>Each layer has its own height scale, because one scale cannot show them all. The land is about {STRETCH.land} times taller than life, depth to water about {STRETCH.water.toLocaleString("en-US")} times, and earthquake depth about {STRETCH.deep} times. </>} The gaps are only for viewing.</p>
        <p>A county rises in one piece, drawn about {COUNTY_STRETCH} times taller than life. Heights are from the U.S. Geological Survey, about every 145 meters in a county and 330 meters across the state.</p>
        <p>Play shows each year only what was counted, measured or recorded then: towns at each census, wells each winter from {counts.winters[0]} to {counts.winters[1]}, and earthquakes on their own dates. A town or well with no figure goes dark. Different wells were measured in different winters, so a change in their number is not a change in the water. Only earthquakes of magnitude {FAIR_MAGNITUDE} or more play, because smaller ones were often missed before 2014. It slows down for the five <Link href="/kansas-through-time#stories">Kansas stories</Link> since {FIRST_YEAR} that this site tells, and outlines the counties where each one happened.</p>
        <p>Wells are measurements at single points, so nothing is drawn between them. Winter {counts.winter} is the latest on record. Winters after 2015 show only the wells the state still reads, mostly in the west. Earthquake depths are uncertain, and many are listed at exactly 5 km because no depth could be worked out. More small earthquakes have been caught since 2014, partly because more instruments are listening.</p>
        <p>Sources: rivers from the <a href="https://www.usgs.gov/3d-hydrography-program">USGS 3D Hydrography Program</a>; ground from the U.S. Geological Survey&rsquo;s 3D Elevation Program; census counts from the Kansas Statistical Abstract, with places from the U.S. Census Bureau and the Geographic Names Information System; wells from the <a href="https://api.waterdata.usgs.gov/">USGS Water Data</a> service to winter 2015 and after that from the <a href="https://geohydro.kgs.ku.edu/geohydro/wizard/">Kansas Geological Survey</a>; earthquakes from the <a href="https://earthquake.usgs.gov/data/comcat/">USGS ANSS catalog</a>. The source of the well readings after 2015 is the Kansas Geological Survey website at http://www.kgs.ku.edu/. All Rights Reserved. The tables are free on <Link href="/datasets">Dataset downloads</Link>.</p>
        <p><Link href="/all-pages">Everything on the site</Link></p>
      </div></details>
    </div>
    <noscript><p className={styles.noscript}>This model needs JavaScript. The same records are on the <Link href="/counties">county pages</Link>.</p></noscript>
  </div>;
}

const Sign = ({ pause }: { pause: boolean }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={pause ? "M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" : "M8 4.8v14.4L19.4 12z"} /></svg>;
const tens = (feet: number) => (Math.round(feet / 10) * 10).toLocaleString("en-US");
/** Writes the names that stand on the model, most important first. A name that would cover another is left out. */
function write(host: HTMLElement | null, labels: readonly Label[], right: number, scale: number) {
  if (!host) return;
  const kept = new Set<string>(), taken: [number, number, number, number][] = [], width = host.clientWidth - right;
  for (const label of labels) {
    if (label.shown < 0.02) continue;
    const wide = Math.max(label.words.length, label.note?.length ?? 0) * (label.kind === "height" ? 16 : 8.6) * scale + 14, tall = (label.note ? 42 : 22) * scale, end = label.kind === "end" || label.kind === "story", x = Math.max(wide / 2 + 4, Math.min(width - wide / 2 - 4, label.kind === "height" ? label.x + wide / 2 + 34 : label.x)), y = label.kind === "height" ? label.y : label.y - (end ? 46 : 12);
    const box: [number, number, number, number] = [x - wide / 2, y - tall, x + wide / 2, y + 4]; if (label.kind !== "height" && (label.x < -20 || label.x > width + 20 || taken.some(other => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1]))) continue;
    taken.push(box); kept.add(label.id);
    let node = host.querySelector<HTMLElement>(`[data-id="${CSS.escape(label.id)}"]`);
    if (!node) { node = document.createElement("span"); node.dataset.id = label.id; node.dataset.kind = label.kind; node.append(document.createElement("b")); if (label.note) node.append(document.createElement("i")); host.append(node); }
    if (node.firstChild!.textContent !== label.words) node.firstChild!.textContent = label.words; if (label.note && node.lastChild!.textContent !== label.note) node.lastChild!.textContent = label.note;
    node.style.opacity = label.shown.toFixed(2); node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`; node.style.setProperty("--lean", `${(label.x - x).toFixed(1)}px`);
  }
  for (const node of [...host.children] as HTMLElement[]) if (!kept.has(node.dataset.id!)) node.remove();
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
