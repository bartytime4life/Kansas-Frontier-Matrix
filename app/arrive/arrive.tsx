"use client";

// The opening view. A finished picture of Kansas in the current light is on screen first; the 3D map takes its place when
// it is ready. Without 3D, a flat map of the same counties does the same job.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { ARRIVE_KEY, drawn, findPlaces, gaugeLight, gaugesNow, kansasTime, lightsOn, paletteAt, parseRemembered, readingNear, sceneAt, spreadReadings, sunFrom, townLight, type ArriveMap, type Choice, type SceneName, type Town } from "../arrive-model";
import type { MetarObservation } from "../aviation-weather";
import { SURFACE_OBS_API_PATH, validSurfaceEnvelope } from "../surface-obs";
import { useFeed } from "../today/use-feed";
import type { ArriveScene } from "./scene";
import styles from "./arrive.module.css";

type Props = { startedAt: number; scene: SceneName; groundHref: string; feet: Record<string, number>; counties: readonly { fips: string; name: string; slug: string }[] };
type Weather = { retrievedAt: string; records: MetarObservation[] };
const QUIET = "(prefers-reduced-motion: reduce)", DAY = 86_400_000;
/** Seconds the whole day takes when the visitor taps the clock. */
const DAY_SECONDS = 20;
const isWeather = (value: unknown): value is Weather => validSurfaceEnvelope(value);
const isRivers = (value: unknown): value is { data: { features: Parameters<typeof gaugesNow>[0] } } => Array.isArray((value as { data?: { features?: unknown } } | null)?.data?.features);
const remember = (change: object) => { try { localStorage.setItem(ARRIVE_KEY, JSON.stringify({ ...parseRemembered(localStorage.getItem(ARRIVE_KEY)), ...change })); } catch { /* storage is blocked: nothing is kept */ } };
const rgb = (color: readonly number[]) => `rgb(${color.map(value => Math.round(value * 255)).join(" ")})`;

export function Arrive({ startedAt, scene, groundHref, feet, counties }: Props) {
  const [now, setNow] = useState(startedAt), [day, setDay] = useState<{ from: number; at: number } | null>(null);
  const [picked, setPicked] = useState<string | null>(null), [town, setTown] = useState<string | null>(null), [leaving, setLeaving] = useState(false), [last, setLast] = useState<string | null>(null);
  const [view, setView] = useState<"still" | "3d" | "flat">("still"), [map, setMap] = useState<ArriveMap | null>(null), [towns, setTowns] = useState<readonly Town[]>([]);
  const [hover, setHover] = useState<{ fips: string; x: number; y: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null), tags = useRef<HTMLDivElement>(null), live = useRef<ArriveScene | null>(null), go = useRef<HTMLAnchorElement>(null), field = useRef<HTMLInputElement>(null);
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
  const readings = useMemo(() => playing || picked ? [] : spreadReadings(records, narrow ? 5 : 9), [records, playing, picked, narrow]);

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
          host, map: shape, towns: places, groundHref, reduced: matchMedia(QUIET).matches, onPick: fips => pick(fips),
          onHover: (fips, x, y) => { const box = host.getBoundingClientRect(); setHover(fips ? { fips, x: x - box.left, y: y - box.top } : null); },
          onPlace: spots => {
            [...tags.current?.querySelectorAll<HTMLElement>("[data-reading]") ?? []].forEach((node, i) => { const spot = spots[i]; node.style.visibility = spot?.shown ? "visible" : "hidden"; if (spot) node.style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px)`; });
          },
          onLost: () => { live.current?.dispose(); live.current = null; setView("flat"); },
        });
        if (gone) { made.dispose(); return; }
        live.current = made; setView("3d");
      } catch { if (!gone) setView("flat"); }
    };
    // After the first paint, so the words and the picture never wait for the map.
    const wait = "requestIdleCallback" in window ? requestIdleCallback(() => void start(), { timeout: 600 }) : setTimeout(() => void start(), 120);
    return () => { gone = true; if ("cancelIdleCallback" in window) cancelIdleCallback(wait as number); else clearTimeout(wait); live.current?.dispose(); live.current = null; };
  }, [groundHref, pick]);
  useEffect(() => { live.current?.show({ ms, picked, readings, rivers, leaving }); }, [ms, picked, readings, rivers, leaving, view]);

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
  const leave = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button || view !== "3d" || matchMedia(QUIET).matches) return;
    event.preventDefault(); setLeaving(true);
    const { href } = event.currentTarget; setTimeout(() => location.assign(href), 850);
  };
  // Coming Back restores this page exactly as it was left, mid-dive.
  useEffect(() => { const back = () => setLeaving(false); addEventListener("pageshow", back); return () => removeEventListener("pageshow", back); }, []);

  const place = map?.counties.find(item => item.fips === picked);
  const near = place && map ? readingNear(records, map.at.lon + (place.label[0] - map.at.x) / map.at.perLon, map.at.lat - (place.label[1] - map.at.y) / map.at.perLat) : null;
  const note = playing ? "Sun, moon and stars as they move over Kansas in the next 24 hours. The lights come on in the east first."
    : view === "still" ? "" : [records.length ? `Temperatures were measured at airports, latest at ${kansasTime(Math.max(...records.map(record => Date.parse(record.observedAt))))}.` : weather.failed || weather.data ? "Live temperatures aren't available right now." : "",
      dark ? `Gold lights are towns${rivers.length ? " and blue dots are river gauges, larger where there is more" : ", larger where more people live"}.` : rivers.length ? "Blue dots are river gauges, larger where more water is moving." : "",
      flow.failed && !rivers.length ? "Live river readings aren't available right now." : "",
      dark || view === "flat" ? "" : "Hills are drawn 40 times taller than life."].filter(Boolean).join(" ");
  const over = hover && hover.fips !== picked && counties.find(item => item.fips === hover.fips), sky = paletteAt(sun.altitude), still = view === "still" ? scene : sceneAt(ms);

  return <div className={styles.arrive} data-view={view} data-dark={dark} data-picked={Boolean(county)} data-leaving={leaving} style={{ "--top": rgb(sky.top), "--middle": rgb(sky.middle), "--horizon": rgb(sky.horizon), "--below": rgb(sky.below) } as React.CSSProperties}>
    <div className={styles.stage} ref={stage}>
      {view !== "flat" && <picture className={styles.still}>
        <source media="(max-aspect-ratio: 4/5)" srcSet={`/arrive/${still}-tall.webp`} width={780} height={1688} />
        <img src={`/arrive/${still}-wide.webp`} width={1600} height={1000} alt="" fetchPriority="high" />
      </picture>}
      {view === "flat" && map && <FlatMap map={map} towns={towns} feet={feet} ms={ms} picked={picked} readings={readings} rivers={rivers} onPick={fips => pick(fips)} />}
    </div>
    <div className={styles.tags} ref={tags} aria-hidden="true">
      {view === "3d" && readings.map(item => <span key={item.station} data-reading><b>{item.degrees}°</b></span>)}
      {over && <span className={styles.tip} style={{ transform: `translate(${hover.x}px, ${hover.y}px)` }}><b>{over.name}</b></span>}
    </div>

    <div className={styles.words}>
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
  return <form className={styles.ask} role="search" action="/counties" onSubmit={event => { event.preventDefault(); setOpen(true); choose(found[here]); }}>
    <label htmlFor={`${id}-field`}>Which county is yours?</label>
    <div className={styles.field}>
      <input id={`${id}-field`} ref={ref} type="text" value={words} placeholder="County or town" autoComplete="off" autoCapitalize="words" spellCheck={false} enterKeyHint="go"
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

const HEIGHTS = ["#4d6a45", "#667a49", "#8c8350", "#ad935c", "#c9b283"];
/** The same choice without 3D: counties shaded by their average height, with the town lights after dark. */
function FlatMap({ map, towns, feet, ms, picked, readings, rivers, onPick }: { readings: ReturnType<typeof spreadReadings>; rivers: ReturnType<typeof gaugesNow>; map: ArriveMap; towns: readonly Town[]; feet: Record<string, number>; ms: number; picked: string | null; onPick: (fips: string) => void }) {
  const night = lightsOn(sunFrom(ms).altitude), own = map.counties.find(county => county.fips === picked);
  return <svg className={styles.flat} viewBox={`-8 -8 ${map.width + 16} ${map.height + 34}`} aria-hidden="true">
    <path d={map.counties.map(county => county.path).join("")} transform="translate(0 18)" className={styles.edge} />
    {map.counties.map(county => <path key={county.fips} d={county.path} fill={HEIGHTS[Math.min(4, Math.max(0, Math.floor((feet[county.fips] - 800) / 580)))]} onClick={() => onPick(county.fips)}><title>{county.name}</title></path>)}
    <g pointerEvents="none">
      <path d={map.counties.map(county => county.path).join("")} fill="#07102a" opacity={night * 0.72} />
      {night > 0 && <g opacity={night}>{towns.filter(town => town[5]).map(town => { const [x, y] = drawn(map, town[3], town[4]); return <circle key={`${town[0]}-${town[2]}`} cx={x} cy={y} r={townLight(town[5]!) / 5} className={styles.light} />; })}</g>}
      {rivers.map(gauge => { const [x, y] = drawn(map, gauge.lon, gauge.lat); return <circle key={gauge.site} cx={x} cy={y} r={gaugeLight(gauge.flow) / 2.6} className={styles.water} />; })}
      {own && <path d={own.path} className={styles.own} />}
      {readings.map(item => { const [x, y] = drawn(map, item.lon, item.lat); return <text key={item.station} x={Math.max(40, Math.min(map.width - 40, x))} y={Math.max(34, y)}>{item.degrees}°</text>; })}
    </g>
  </svg>;
}
