"use client";

// The opening view. A finished picture of Kansas in the current light is on screen first; the 3D map takes its place when
// it is ready. Without 3D, a flat map of the same counties does the same job.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { COUNTY_STRETCH, FRAMES, MARGIN, OPENING_STRETCH } from "./frame";
import { ARRIVE_KEY, drawn, FROM_OPENING, findPlaces, gaugeLight, gaugesNow, kansasTime, lightsOn, OPENING_PICTURE, parseRemembered, readingNear, sceneAt, openingSky, spreadReadings, sunFrom, type ArriveMap, type Choice, type Town } from "../arrive-model";
import type { MetarObservation } from "../aviation-weather";
import { SURFACE_OBS_API_PATH, validSurfaceEnvelope } from "../surface-obs";
import { SiteMenu } from "../site-menu";
import { useFeed } from "../today/use-feed";
import { drawnLights, HEART_WIDTHS } from "../city-lights";
import type { Rivers } from "../light-table-model";
import type { ArriveScene } from "./scene";
import styles from "./arrive.module.css";

type Props = { startedAt: number; ground: { href: string; step: number; width: number; height: number }; riversHref: string; feet: Record<string, number>; counties: readonly { fips: string; name: string; slug: string }[] };
type Weather = { retrievedAt: string; records: MetarObservation[] };
const QUIET = "(prefers-reduced-motion: reduce)", DAY = 86_400_000;
/** Seconds the whole day takes when the visitor taps the clock. */
const DAY_SECONDS = 20;
// The airports of cities most people can place. When too few of them have reported, any Kansas airport will do.
const STATIONS = ["KICT", "KTOP", "KGCK", "KHYS", "KGLD", "KSLN", "KPTS", "KEMP", "KOJC", "KLBL"], wellKnown = <T extends { station: string }>(records: readonly T[]) => { const known = records.filter(item => STATIONS.includes(item.station)); return known.length > 4 ? known : records; };
const KNOWN = ["Wichita", "Topeka", "Hays", "Garden City", "Kansas City", "Salina", "Dodge City", "Goodland", "Emporia", "Pittsburg"], NO_NAMES: { id: string; name: string; degrees: number | null; lon: number; lat: number }[] = [];
const isWeather = (value: unknown): value is Weather => validSurfaceEnvelope(value);
const isRivers = (value: unknown): value is { data: { features: Parameters<typeof gaugesNow>[0] } } => Array.isArray((value as { data?: { features?: unknown } } | null)?.data?.features);
const remember = (change: object) => { try { localStorage.setItem(ARRIVE_KEY, JSON.stringify({ ...parseRemembered(localStorage.getItem(ARRIVE_KEY)), ...change })); } catch { /* storage is blocked: nothing is kept */ } };
const rgb = (color: readonly number[]) => `rgb(${color.map(value => Math.round(value * 255)).join(" ")})`;

export function Arrive({ startedAt, ground, riversHref, feet, counties }: Props) {
  const [now, setNow] = useState(startedAt), [day, setDay] = useState<{ from: number; at: number } | null>(null);
  const [picked, setPicked] = useState<string | null>(null), [town, setTown] = useState<string | null>(null), [last, setLast] = useState<string | null>(null);
  const [view, setView] = useState<"still" | "3d" | "flat">("still"), [map, setMap] = useState<ArriveMap | null>(null), [towns, setTowns] = useState<readonly Town[]>([]);
  const [hover, setHover] = useState<{ fips: string; x: number; y: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null), tags = useRef<HTMLDivElement>(null), live = useRef<ArriveScene | null>(null), go = useRef<HTMLAnchorElement>(null), field = useRef<HTMLInputElement>(null);
  const county = counties.find(item => item.fips === picked) ?? null, before = counties.find(item => item.fips === last) ?? null;
  const ms = day?.at ?? now, sun = sunFrom(ms), dark = sun.altitude < -1, playing = day !== null;

  const pick = useCallback((fips: string, name: string | null = null) => { setPicked(fips); setTown(name); setDay(null); setHover(null); remember({ county: fips }); }, []);
  const clear = () => { setPicked(null); setTown(null); requestAnimationFrame(() => field.current?.focus()); };

  // The clock and the light move with the real minute.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the kept county exists only in this browser
    setNow(Date.now()); try { setLast(parseRemembered(localStorage.getItem(ARRIVE_KEY)).county ?? null); } catch { /* storage is blocked */ }
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const weather = useFeed(view === "still" ? null : SURFACE_OBS_API_PATH, isWeather, 5 * 60_000);
  // An answer more than two hours old is no longer "right now".
  const records = useMemo(() => (weather.data?.records ?? []).filter(record => now - Date.parse(record.observedAt) < 2 * 3_600_000), [weather.data, now]);
  const flow = useFeed(view === "still" ? null : "/api/live-context?feed=usgs-streamflow", isRivers, 15 * 60_000);
  const rivers = useMemo(() => playing ? [] : gaugesNow(flow.data?.data.features ?? [], now), [flow.data, playing, now]);
  const [narrow, setNarrow] = useState(false);
  const readings = useMemo(() => playing || picked ? [] : spreadReadings(wellKnown(records), narrow ? 6 : 10), [records, playing, picked, narrow]);

  // Known towns keep their names on the land when no temperature has come in.
  const names = useMemo(() => picked || playing ? NO_NAMES : readings.length ? readings.map(item => ({ id: item.station, name: item.place, degrees: item.degrees as number | null, lon: item.lon, lat: item.lat })) : KNOWN.flatMap(name => { const own = towns.find(item => item[0] === name && (item[5] ?? 0) > 4000); return own ? [{ id: name, name, degrees: null, lon: own[3], lat: own[4] }] : []; }), [readings, towns, picked, playing]);
  const words = useRef<HTMLDivElement>(null);

  // The map's shapes, the towns and the 3D code are all fetched after the first picture is up.
  useEffect(() => {
    let gone = false;
    const host = stage.current!, start = async () => {
      setNarrow(innerWidth < 700);
      const [shapes, list] = await Promise.all([import("./kansas.generated.json"), import("../kansas-place-search.generated.json")]);
      if (gone) return;
      const shape = shapes.default as unknown as ArriveMap, places = list.default as unknown as Town[];
      setMap(shape); setTowns(places);
      try {
        const { startArrive } = await import("./scene");
        const made = await startArrive({
          host, frame: frame.current!, map: shape, towns: places, ground, reduced: matchMedia(QUIET).matches, onPick: fips => pick(fips),
          onHover: (fips, x, y) => { const box = host.getBoundingClientRect(); setHover(fips ? { fips, x: x - box.left, y: y - box.top } : null); },
          // A name that would cover another, or the words above, waits its turn. The ones listed first go first.
          onPlace: spots => {
            const box = host.getBoundingClientRect(), under = (words.current?.getBoundingClientRect().bottom ?? 0) - box.top, beside = innerHeight < 560 && innerWidth >= 540, taken: [number, number][] = [];
            [...tags.current?.querySelectorAll<HTMLElement>("[data-reading]") ?? []].forEach((node, i) => {
              const spot = spots[i], half = 8 + (node.textContent?.length ?? 0) * 4, clear = Boolean(spot?.shown) && (beside ? spot.x - half > (words.current?.getBoundingClientRect().right ?? 0) : spot.y > under + 46) && spot.y < box.height - 90 && spot.x > half && spot.x < box.width - half && taken.every(([x, y]) => Math.abs(x - spot.x) > 84 || Math.abs(y - spot.y) > 46);
              node.style.opacity = clear ? "1" : "0"; if (clear) { taken.push([spot.x, spot.y]); node.style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px)`; }
            });
          },
          onLost: () => { live.current?.dispose(); live.current = null; setView("flat"); },
        });
        if (gone) { made.dispose(); return; }
        live.current = made; setView("3d");
        void fetch(riversHref).then(response => response.json()).then(value => made.rivers(value)).catch(() => { /* The land is whole without its rivers. */ });
      } catch { if (!gone) setView("flat"); }
    };
    // After the first paint, so the words and the picture never wait for the map.
    const wait = "requestIdleCallback" in window ? requestIdleCallback(() => void start(), { timeout: 600 }) : setTimeout(() => void start(), 120);
    return () => { gone = true; if ("cancelIdleCallback" in window) cancelIdleCallback(wait as number); else clearTimeout(wait); live.current?.dispose(); live.current = null; };
  }, [ground, riversHref, pick]);
  useEffect(() => { live.current?.show({ ms, picked, hover: hover?.fips ?? null, names, gauges: rivers }); }, [ms, picked, hover?.fips, names, rivers, view]);

  // Tapping the clock runs one whole day and comes back to now.
  useEffect(() => {
    if (!playing) return;
    const from = Date.now(), quiet = matchMedia(QUIET).matches;
    if (quiet) {
      let step = 0;
      const timer = setInterval(() => { step++; setDay(step > 8 ? null : { from, at: from + (step / 8) * DAY }); }, 1500);
      return () => clearInterval(timer);
    }
    let id = 0; const began = performance.now();
    const tick = (time: number) => { const share = Math.max(0, time - began) / (DAY_SECONDS * 1000); if (share >= 1) { setDay(null); return; } setDay({ from, at: from + share * DAY }); id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing]);

  useEffect(() => { if (picked) go.current?.focus({ preventScroll: true }); }, [picked]);
  // The county is already framed as its own page will first show it, so the page is told to take over from there.
  const leave = () => { if (picked && view === "3d") try { sessionStorage.setItem(FROM_OPENING, picked); sessionStorage.setItem(OPENING_PICTURE, live.current?.picture() ?? ""); } catch { /* storage is blocked: the page starts from its beginning */ } };

  // This page answers at "/", which is also the map's address, and the server would answer Back with the map. So on the way
  // out this step in the history is given the opening's own address, and on the way in the address is "/" again.
  useEffect(() => { if (location.pathname === "/arrive") history.replaceState(history.state, "", "/"); }, []);
  const comeBackHere = () => history.replaceState(history.state, "", "/arrive");
  const out = (event: React.MouseEvent) => {
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
    if (!link || link.hasAttribute("data-site-menu") || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    // The menu's links load a page in full, like the others here. Map is remembered like the link at the foot.
    if (link.closest("[data-site-panel]")) { event.stopPropagation(); if (link.getAttribute("href") === "/") remember({ map: true }); }
    comeBackHere();
  };

  const place = map?.counties.find(item => item.fips === picked);
  const near = place && map ? readingNear(records, map.at.lon + (place.label[0] - map.at.x) / map.at.perLon, map.at.lat - (place.label[1] - map.at.y) / map.at.perLat) : null;
  const note = playing ? "Sun, moon and stars as they move over Kansas in the next 24 hours. The lights come on in the east first."
    : view === "still" ? "" : [records.length ? `Temperatures were measured at airports, latest at ${kansasTime(Math.max(...records.map(record => Date.parse(record.observedAt))))}.` : weather.failed || weather.data ? "Live temperatures aren't available right now." : "",
      "Gold lights are towns, one light for every 100 people.", rivers.length ? "Blue dots are river gauges, larger where more water is moving." : "",
      flow.failed && !rivers.length ? "Live river readings aren't available right now." : "",
      view === "flat" ? "" : `Hills are drawn ${picked ? COUNTY_STRETCH : OPENING_STRETCH} times taller than life.`].filter(Boolean).join(" ");
  const over = hover && hover.fips !== picked && counties.find(item => item.fips === hover.fips), sky = openingSky(sun.altitude, sun.morning), still = sceneAt(ms);

  return <div className={styles.arrive} onClickCapture={out} data-view={view} data-dark={dark} data-picked={Boolean(county)} style={{ "--top": rgb(sky.top), "--middle": rgb(sky.middle), "--horizon": rgb(sky.horizon), "--floor": rgb(sky.floor), "--wide": FRAMES.wide.ratio, "--tall": FRAMES.tall.ratio, "--over": MARGIN.x, "--above": MARGIN.y } as React.CSSProperties}>
    <div className={styles.stage} ref={stage}>
      <div className={styles.frame} ref={frame}>{view !== "flat" && <picture className={styles.still}>
        <source media="(max-aspect-ratio: 4/5)" type="image/avif" srcSet={`/arrive/${still}-tall.avif`} />
        <source type="image/avif" media="not all and (max-aspect-ratio: 4/5)" srcSet={`/arrive/${still}-wide.avif`} />
        <source media="(max-aspect-ratio: 4/5)" srcSet={`/arrive/${still}-tall.webp`} />
        <img src={`/arrive/${still}-wide.webp`} alt="" fetchPriority="high" />
      </picture>}</div>
      {view === "flat" && map && <FlatMap map={map} towns={towns} feet={feet} ms={ms} picked={picked} names={names} gauges={rivers} riversHref={riversHref} onPick={fips => pick(fips)} />}
    </div>
    <div className={styles.tags} ref={tags} aria-hidden="true">
      {view === "3d" && names.map(item => <span key={item.id} data-reading><b>{item.degrees === null ? null : <strong>{item.degrees}°</strong>}{item.name}</b></span>)}
      {over && <span className={styles.tip} style={{ transform: `translate(${hover.x}px, ${hover.y}px)` }}><b>{over.name}</b></span>}
    </div>

    <nav className={styles.menu} aria-label="Site" onSubmitCapture={comeBackHere}><SiteMenu small /></nav>
    <div className={styles.words} ref={words}>
      <p className={styles.name}>Kansas Frontier Matrix</p>
      {county ? <>
        <h1 key={county.fips} className={styles.county}>{county.name}</h1>
        <p className={styles.line} role="status">{[town && `${town} is here.`, `About ${feet[county.fips].toLocaleString("en-US")} feet above the sea.`, near && `${near.degrees}° at the ${near.place} airport at ${kansasTime(Date.parse(near.observedAt))}.`].filter(Boolean).join(" ")}</p>
        <p className={styles.act}><a ref={go} className={styles.go} href={`/counties/${county.slug}`} onClick={leave}>Go to {county.name} <span aria-hidden="true">→</span></a><button type="button" className={styles.quiet} onClick={clear}>Choose another</button></p>
      </> : playing ? <h1 className={styles.time} aria-live="off">{kansasTime(ms)}</h1> : <>
        <h1>This is Kansas, right now.</h1>
        <PlaceField ref={field} counties={counties} towns={towns} onPick={choice => pick(choice.fips, choice.town)} />
        {before && <p className={styles.back}><a href={`/counties/${before.slug}`}>Back to {before.name}</a></p>}
      </>}
    </div>

    <div className={styles.foot}>
      <button type="button" className={styles.clock} onClick={() => { setPicked(null); setTown(null); setDay(playing ? null : { from: Date.now(), at: Date.now() }); }} aria-label={playing ? "Stop and return to now" : `${kansasTime(now)} in Kansas. Play the next 24 hours`}>
        <i aria-hidden="true" data-night={dark} />{playing ? "Back to now" : kansasTime(now)}</button>
      <p className={styles.note}>{note}</p>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full page load, so the server answers with the map */}
      <a className={styles.map} href="/" onClick={() => remember({ map: true })}>Full map and topics</a>
    </div>
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- only shown without JavaScript */}
    <noscript><p className={styles.noscript}><a href="/counties">Choose from all 105 counties</a></p></noscript>
  </div>;
}

function PlaceField({ ref, counties, towns, onPick }: { ref: React.RefObject<HTMLInputElement | null>; counties: Props["counties"]; towns: readonly Town[]; onPick: (choice: Choice) => void }) {
  const [words, setWords] = useState(""), [at, setAt] = useState(0), [open, setOpen] = useState(false), id = useId();
  const found = useMemo(() => findPlaces(words, counties, towns), [words, counties, towns]), shown = open && words.trim() !== "", here = Math.min(at, found.length - 1);
  const choose = (choice: Choice | undefined) => { if (choice) { setOpen(false); onPick(choice); } else ref.current?.focus(); };
  // Words typed before the page was ready are kept. Sent that early, they go to the site's search.
  useEffect(() => {
    const early = ref.current?.value;
    if (early) { setWords(early); setOpen(document.activeElement === ref.current); }
  }, [ref]);
  return <form className={styles.ask} role="search" action="/knowledge" onSubmit={event => { event.preventDefault(); setOpen(true); choose(found[here]); }}>
    <label htmlFor={`${id}-field`}>Which county is yours?</label>
    <div className={styles.field}>
      <input id={`${id}-field`} ref={ref} name="term" type="text" value={words} placeholder="County or town" autoComplete="off" autoCapitalize="words" spellCheck={false} enterKeyHint="go"
        role="combobox" aria-expanded={shown && found.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={shown && found.length ? `${id}-${here}` : undefined}
        onChange={event => { setWords(event.target.value); setAt(0); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        onKeyDown={event => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setOpen(true); if (found.length) setAt((here + (event.key === "ArrowDown" ? 1 : found.length - 1)) % found.length); }
          else if (event.key === "Escape") { setOpen(false); setWords(""); }
        }} />
      <button type="submit" aria-label="Find this place"><span aria-hidden="true">→</span></button>
      <ul id={`${id}-list`} role="listbox" aria-label="Matching places" hidden={!shown || !found.length}>
        {found.map((choice, i) => <li key={`${choice.fips}-${choice.town}`} id={`${id}-${i}`} role="option" aria-selected={i === here} onPointerDown={event => event.preventDefault()} onClick={() => choose(choice)}>{choice.town ? <><b>{choice.town}</b> {choice.county}</> : <b>{choice.county}</b>}</li>)}
      </ul>
    </div>
    <p className={styles.hint} role="status">{shown && !found.length ? "No Kansas county or town by that name." : "Or tap the map."}</p>
  </form>;
}

// Bluestem green on the low ground in the east, wheat gold and then clay red as the land climbs west, as in the 3D view.
const HEIGHTS = ["#5f6f22", "#8b7d2b", "#b8923a", "#bf8936", "#b47134"];
/** The same choice without 3D: the same land, rivers, town lights and names, drawn flat. */
function FlatMap({ map, towns, feet, ms, picked, names, gauges, riversHref, onPick }: { names: readonly { id: string; name: string; degrees: number | null; lon: number; lat: number }[]; gauges: ReturnType<typeof gaugesNow>; riversHref: string; map: ArriveMap; towns: readonly Town[]; feet: Record<string, number>; ms: number; picked: string | null; onPick: (fips: string) => void }) {
  const [rivers, setRivers] = useState<Rivers | null>(null), own = map.counties.find(county => county.fips === picked), night = lightsOn(sunFrom(ms).altitude), power = 0.55 + 0.45 * night;
  useEffect(() => { let gone = false; void fetch(riversHref).then(response => response.json()).then((value: Rivers) => { if (!gone) setRivers(value); }).catch(() => { /* The map is whole without its rivers. */ }); return () => { gone = true; }; }, [riversHref]);
  const lit = useMemo(() => drawnLights(map, towns.filter(town => town[5]).map(([, , , lon, lat, people]) => { const [x, y] = drawn(map, lon, lat); return { x, y, people: people! }; })), [map, towns]);
  const streams = useMemo(() => (rivers?.rivers ?? []).flatMap(river => river.lines).map(line => `M${line.map(([lon, lat]) => drawn(map, lon, lat).map(value => value.toFixed(1)).join(" ")).join("L")}`).join(""), [map, rivers]);
  const outline = useMemo(() => map.counties.map(county => county.path).join(""), [map]);
  return <svg className={styles.flat} viewBox={`-8 -40 ${map.width + 16} ${map.height + 70}`} aria-hidden="true">
    <path d={outline} transform="translate(0 16)" className={styles.edge} />
    {map.counties.map(county => <path key={county.fips} d={county.path} fill={HEIGHTS[Math.min(4, Math.max(0, Math.floor((feet[county.fips] - 800) / 580)))]} opacity={own && own !== county ? 0.45 : 1} style={{ filter: `brightness(${1.05 - 0.62 * night})` }} onClick={() => onPick(county.fips)}><title>{county.name}</title></path>)}
    {own && <path d={own.path} className={styles.own} />}
    <g className={styles.marks} pointerEvents="none">
      <path d={streams} stroke="#2f9fd0" strokeWidth={5} opacity={0.22} /><path d={streams} stroke="#8fe0f7" strokeWidth={1.3} />
      <g opacity={power}><path d={lit.hundreds} stroke="#ff9d2e" strokeWidth={7} opacity={0.06} /><path d={lit.hundreds} stroke="#ffd79a" strokeWidth={1.5} opacity={0.85} />{lit.hearts.map((d, i) => <g key={i}><path d={d} stroke="#ff9d2e" strokeWidth={HEART_WIDTHS[i] * 3.6} opacity={0.2} /><path d={d} stroke="#fff0cf" strokeWidth={HEART_WIDTHS[i]} /></g>)}</g>
      {gauges.map(gauge => { const [x, y] = drawn(map, gauge.lon, gauge.lat); return <circle key={gauge.site} cx={x} cy={y} r={gaugeLight(gauge.flow) / 2.6} className={styles.water} />; })}
    </g>
    <g pointerEvents="none">{names.map(item => { const [x, y] = drawn(map, item.lon, item.lat); if (names.slice(0, names.indexOf(item)).some(other => { const [ox, oy] = drawn(map, other.lon, other.lat); return Math.abs(ox - x) < 200 && Math.abs(oy - y) < 60; })) return null; const half = item.name.length * 10 + 8, middle = Math.max(half, Math.min(map.width - half, x)); return <text key={item.id} x={middle} y={Math.max(20, y - 6)}>{item.degrees !== null && <tspan x={middle} dy="-1.05em" className={styles.degrees}>{item.degrees}°</tspan>}<tspan x={middle} dy={item.degrees === null ? 0 : "1.05em"}>{item.name}</tspan></text>; })}</g>
  </svg>;
}
