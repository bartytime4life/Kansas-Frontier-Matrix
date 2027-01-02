"use client";

// The model at the front door: Kansas as one solid piece of land, with a place, a topic and a time. A finished picture is
// on screen first and the 3D land takes its place when it is ready. Without 3D, a flat map of the same counties does the
// same job. The address remembers what is shown, so Back, reload and a sent link show the same thing.
import type { FeatureCollection } from "geojson";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ARRIVE_KEY, FROM_OPENING, gaugesNow, kansasTime, OPENING_PICTURE, openingSky, parseRemembered, readingNear, sceneAt, spreadReadings, sunFrom, drawn, type ArriveMap, type Town } from "../arrive-model";
import type { MetarObservation } from "../aviation-weather";
import { alertInForce, byWeight, WHOLE_STATE, type CountyAlert } from "../county-alerts";
import { usdmDateLabel, validDroughtMap } from "../drought-monitor";
import { isEmbeddedSiteRuntime } from "../embed-runtime";
import type { Rivers } from "../light-table-model";
import { SiteMenu } from "../site-menu";
import { SURFACE_OBS_API_PATH, validSurfaceEnvelope } from "../surface-obs";
import { labSearch, placeState } from "../field-lab/lab-state.mjs";
import { useFeed } from "../today/use-feed";
import { answerFor, type Era, type Facts, historyYears, type Standout, standoutFor, standoutPair, type Story, WELL_LOGS } from "./answers";
import { FIRST_LINE, KINDS, LINES, lineAt, lineY, logAt, logWords, madeOf, NO_LOG, UNCLEAR, WATER } from "./cuts";
import { Card, type CardPanel } from "./card";
import { HoldButtons } from "./hold-buttons";
import { nameSheet, nearNames, type Box } from "./near-names";
import { paceOf } from "./pace";
import { FRAMES, MARGIN, OPENING_STRETCH } from "./frame";
import { droughtMap, smokeMap, type LiveMap } from "./live";
import { fromAddress, START, subjectAddress, toAddress, type Shown } from "./model-address";
import { PlaceField } from "./place-field";
import { RAIN, RAIN_ENDS } from "./radar-colors";
import { RadarTime } from "./radar-time";
import { RoleAsks, RoleChoice, RoleKit } from "./role-kit";
import { roleOf, type RoleAsk, type RoleTable } from "./roles";
import type { ArriveScene, Named, Paint, Tracks, Weather } from "./scene";
import { NAMED, WARNED } from "./signs";
import { big, isLive, LOOKS, NO_FIGURE, optionName, sourceIn, stepOf, TOPICS, topicOf, type Table, type TopicId } from "./topics";
import { deepestIn, townsOnLines, useCuts } from "./use-cuts";
import { TOWN, TOWN_DOT, TRACK_KINDS, trackKind, yearWords } from "./tornadoes";
import { TOUR, TOUR_COUNTY } from "./tour";
import { useRadar } from "./use-radar";
import { radarWords, strongestWind, warningsNow, windOf, windsNow, windWords } from "./weather";
import styles from "./model.module.css";

// Only a device without 3D asks for the flat map.
const NO_MARKS: readonly string[] = [];
const FlatMap = lazy(() => import("./flat-map").then(({ FlatMap }) => ({ default: FlatMap })));
/** What the server sends along for the address asked for. Everything else is fetched when it is chosen. */
export type Loaded = Readonly<{ tables: Readonly<Record<string, Table>>; eras: readonly Era[] | null; stories: readonly Story[] | null }>;
type Props = { /** What sets the county in the address apart, so its card is whole from the first picture. */ standout: Standout | null; startedAt: number; first: Shown; loaded: Loaded; edition: string; ground: { href: string; step: number; width: number; height: number }; riversHref: string; feet: Record<string, number>; roleTables: readonly RoleTable[]; counties: readonly { fips: string; name: string; slug: string }[] };
type Feed = { retrievedAt: string; data: FeatureCollection };
export type Tag = Named & Readonly<{ name: string; value: string | null }>;
type Gauges = Record<string, readonly (readonly [string, string])[]>;

const isWeather = (value: unknown): value is { records: MetarObservation[] } => validSurfaceEnvelope(value);
const isFeed = (value: unknown): value is Feed => Array.isArray((value as Feed | null)?.data?.features);
const isAlerts = (value: unknown): value is { countyAlerts: CountyAlert[]; data?: FeatureCollection } => Array.isArray((value as { countyAlerts?: unknown } | null)?.countyAlerts);
const isBorders = (value: unknown): value is { eras: Era[]; stories?: Story[] } => Array.isArray((value as { eras?: unknown } | null)?.eras);
const isGauges = (value: unknown): value is { gauges: Gauges } => typeof (value as { gauges?: unknown } | null)?.gauges === "object";
const QUIET = "(prefers-reduced-motion: reduce)", MINUTE = 60_000, HOUR = 60 * MINUTE;
// The airports of cities most people can place. When too few of them have reported, any Kansas airport will do.
const STATIONS = ["KICT", "KTOP", "KGCK", "KHYS", "KGLD", "KSLN", "KPTS", "KEMP", "KOJC", "KLBL"];
const KNOWN = ["Wichita", "Topeka", "Hays", "Garden City", "Kansas City", "Salina", "Dodge City", "Goodland", "Emporia", "Pittsburg"];
const BORDERS = ["#6d5d45", "#8a7350", "#58684f", "#7b6a58", "#9a8258", "#66745a"];
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
const NO_STORIES: readonly Story[] = [];
/** An upright phone tall enough to have room to spare. Shorter screens keep their own fitted places (model.module.css). */
const PHONE = "(max-width: 760px) and (min-height: 641px) and (max-aspect-ratio: 4/5)";
const rgb = (color: readonly number[]) => `rgb(${color.map(value => Math.round(value * 255)).join(" ")})`;
const remember = (county: string) => { try { localStorage.setItem(ARRIVE_KEY, JSON.stringify({ ...parseRemembered(localStorage.getItem(ARRIVE_KEY)), county })); } catch { /* storage is blocked: nothing is kept */ } };
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric" });
/** "3:15 PM", with the day when that was not today. */
const when = (ms: number, now: number) => DAY.format(ms) === DAY.format(now) ? kansasTime(ms) : `${kansasTime(ms)} on ${DAY.format(ms)}`;
const ICONS: Record<TopicId, string> = {
  weather: "M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 11 3.6 3.6 0 0 0 7 18Z", water: "M12 3c3.6 4.6 5.6 7.7 5.6 10.6a5.6 5.6 0 0 1-11.2 0C6.4 10.700 8.400 7.600 12 3Z",
  farms: "M12 21V9m0 0c0-3 1.500-4.500 0-6-1.500 1.500 0 3 0 6Zm0 3.500c-3 0-4.500-1.500-4.500-4 3 0 4.500 1.500 4.500 4Zm0 0c3 0 4.500-1.500 4.500-4-3 0-4.500 1.500-4.500 4Zm0 5c-3 0-4.500-1.500-4.500-4 3 0 4.500 1.500 4.500 4Zm0 0c3 0 4.500-1.500 4.500-4-3 0-4.500 1.500-4.500 4Z",
  people: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-6 8c0-3.300 2.700-5.500 6-5.500s6 2.200 6 5.500M16.500 11.500a2.500 2.500 0 1 0-1.300-4.600M17 13.700c2.400.4 4 2.300 4 5.300", ground: "M2.500 19 9 7l4 6.500 2.500-3.500 6 9Z", history: "M12 7v5l3.500 2M4 12a8 8 0 1 0 2.600-5.900M4 4v4h4",
};

/** The yearly tables: the ones the page came with, and the others once they are asked for. */
function useTables(first: Loaded["tables"], edition: string) {
  const [tables, setTables] = useState(first), [failed, setFailed] = useState<ReadonlySet<string>>(new Set()), asked = useRef(new Set(Object.keys(first)));
  const load = useCallback((id: string) => {
    if (isLive(id) || id === "borders" || id === "cut" || asked.current.has(id)) return;
    asked.current.add(id);
    void fetch(`/api/kansas-figures?id=${id}&v=${edition}`).then(async response => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return await response.json() as Table; })
      .then(table => { setTables(own => ({ ...own, [id]: table })); setFailed(now => new Set([...now].filter(other => other !== id))); }).catch(() => { asked.current.delete(id); setFailed(now => new Set([...now, id])); });
  }, [edition]);
  return { tables, failed, load };
}

/** How far below the words a chosen county's name must stand: its own two lines, drawn upward, and a little air. */
const ROOM = 58;
const saying = ({ lead, unit }: { lead: string; unit: string }) => `${lead} ${unit}`.trim();

export function Model({ standout: early, startedAt, first, loaded, edition, ground, riversHref, feet, roleTables, counties }: Props) {
  const [now, setNow] = useState(startedAt), [seen, setSeen] = useState(first), [town, setTown] = useState<string | null>(null), [panel, setPanel] = useState<CardPanel>(null), [last, setLast] = useState<string | null>(null);
  const [view, setView] = useState<"still" | "3d" | "flat">("still"), [map, setMap] = useState<ArriveMap | null>(null), [towns, setTowns] = useState<readonly Town[]>([]), [hover, setHover] = useState<{ fips: string; x: number; y: number } | null>(null), [narrow, setNarrow] = useState(false), [roomy, setRoomy] = useState(false), [kitAsked, setKitAsked] = useState<boolean | null>(null), [playing, setPlaying] = useState(false), [{ moved, close: near, full }, setHeld] = useState({ moved: false, close: false, full: false });
  const stage = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null), tags = useRef<HTMLDivElement>(null), byName = useRef<HTMLDivElement>(null), /** What the names close up need to know at every move: the towns already named, and whether rivers are drawn. */ nearby = useRef({ said: new Set<string>() as ReadonlySet<string>, rivers: true, full: false }), head = useRef<HTMLDivElement>(null), title = useRef<HTMLHeadingElement>(null), field = useRef<HTMLInputElement>(null), scene = useRef<ArriveScene | null>(null);
  const { tables, failed, load } = useTables(loaded.tables, edition), { picked, other, topic, shown } = seen;
  const county = counties.find(item => item.fips === picked) ?? null, second = counties.find(item => item.fips === other) ?? null, group = topicOf(topic), look = LOOKS[shown], table = tables[shown] ?? null, up = view !== "still", role = roleOf(seen.role), /** Beside the land where there is room for both; elsewhere only when asked for. */ kit = Boolean(role) && !picked && (kitAsked ?? roomy), /** The same tools, opened from a county's card and set to that county. */ toolsHere = Boolean(role && county) && panel === "tools";

  /** Where the land's middle stands on a phone, from the top of the model. The 3D land is told when it moves. */
  const [mid, setMid] = useState<number | null>(null);

  // ---- The address ----
  // At "/" the server could answer Back with the map that also lives there, so this step is given the model's own address first.
  const settle = useCallback(() => { if (location.pathname === "/" && !isEmbeddedSiteRuntime()) history.replaceState(history.state, "", "/kansas"); }, []);
  const latestSeen = useRef(seen), writing = useRef<{ timer: ReturnType<typeof setTimeout>; address: string } | null>(null);
  /** A year still waiting to be written into the address is written now. */
  const write = useCallback(() => { if (writing.current) { clearTimeout(writing.current.timer); history.replaceState(history.state, "", writing.current.address); writing.current = null; } }, []);
  // The short tour tells about the view it chose. Any other way to another view ends it: Back, a topic, a county, a year.
  const [tour, setTour] = useState<number | null>(null), closer = useRef<ReturnType<typeof setTimeout>>(undefined), touring = useRef(false);
  const endTour = useCallback(() => { clearTimeout(closer.current); setTour(null); }, []);
  const go = useCallback((change: Partial<Shown>, quietly = false, wait = 250) => {
    if (touring.current) touring.current = false; else endTour();
    // Another map, or a year chosen by hand, stops the years. Another county doesn't.
    if (!quietly && ("topic" in change || "year" in change)) setPlaying(false);
    const next = { ...latestSeen.current, ...change }, address = `/kansas${toAddress(next, counties)}`; latestSeen.current = next; setSeen(next); setHover(null);
    // Inside another site's frame the address belongs to that site.
    if (isEmbeddedSiteRuntime()) return;
    settle();
    if (quietly) { clearTimeout(writing.current?.timer); writing.current = { address, timer: setTimeout(write, wait) }; return; }
    write(); if (address !== location.pathname + location.search) history.pushState(null, "", address);
  }, [counties, settle, write, endTour]);
  useEffect(() => {
    const back = () => { if (location.pathname !== "/" && location.pathname !== "/kansas") return; clearTimeout(writing.current?.timer); writing.current = null; const next = fromAddress(location.search, counties); latestSeen.current = next; setSeen(next); setTown(null); setPanel(null); setKitAsked(null); setPlaying(false); endTour(); load(next.shown); };
    const older = location.search ? null : subjectAddress(location.hash); if (older) { history.replaceState(history.state, "", `/kansas${older}`); back(); }
    addEventListener("popstate", back); return () => { removeEventListener("popstate", back); clearTimeout(writing.current?.timer); };
  }, [counties, load, endTour]);

  // While the ground is cut, the line moves to the county that was chosen.
  const through = useCallback((fips: string) => { const own = latestSeen.current.shown === "cut" && map?.counties.find(item => item.fips === fips); return own && map ? { line: lineAt(map.at.lat - (own.label[1] - map.at.y) / map.at.perLat) } : {}; }, [map]);
  const pick = useCallback((fips: string, name: string | null = null) => { go({ picked: fips, other: null, ...through(fips) }); setTown(name); setPanel(null); setLast(fips); remember(fips); }, [go, through]);
  // The short tour. Each stop is a view the address can name, so Back, a sent link and Close all leave the visitor somewhere real.
  const stopAt = (index: number) => {
    const stop = TOUR[index]; clearTimeout(closer.current); setTour(index); setTown(null); setPanel(null); load(stop.to.shown);
    touring.current = true; go({ ...START, ...stop.to, picked: stop.county ? last ?? TOUR_COUNTY : null });
    if (stop.county) closer.current = setTimeout(() => scene.current?.fill(true), 900);
  };
  const choose = (id: TopicId, option?: string) => { const next = option ?? topicOf(id)!.options[0]; load(next); go({ topic: id, shown: next, year: id === topic ? seen.year : null }); };
  // Focus the newly visible heading in this commit. A later frame can steal focus from the next search.
  const pendingHeading = useRef(false);
  const focusHeading = useCallback(() => { pendingHeading.current = true; }, []);
  useLayoutEffect(() => {
    if (!pendingHeading.current) return;
    pendingHeading.current = false;
    title.current?.focus({ preventScroll: true });
  });
  const work = (id: string) => { const first = roleOf(id)!.views[0]; load(first.shown); setKitAsked(null); go({ ...START, role: id, topic: first.topic, shown: first.shown }); focusHeading(); };
  // On a phone the card would cover the answer, so it closes.
  const ask = ({ topic: about, shown: what, year }: RoleAsk) => { load(what); setKitAsked(null); setPanel(null); go({ topic: about, shown: what, year }); /* A county's own card takes the focus as it comes back with the answer. */ if (!picked) focusHeading(); };
  const asks = role && <RoleAsks role={role} now={seen} onAsk={ask} />;
  const shut = useCallback(() => { setKitAsked(false); focusHeading(); }, [focusHeading]);
  const close = useCallback(() => { go({ picked: null, other: null }); setTown(null); setPanel(null); focusHeading(); }, [go, focusHeading]);
  const home = () => { go(START); setTown(null); setPanel(null); focusHeading(); };
  // A tap on the land while a second county is being chosen chooses it.
  const tapped = useRef<(fips: string) => void>(() => {}), touched = useRef<(place: number | null, x: number, y: number, tapped: boolean) => void>(() => {});
  useEffect(() => { tapped.current = fips => { if (panel === "compare" && picked && fips !== picked) { go({ other: fips }); setPanel(null); } else pick(fips); }; }, [panel, picked, go, pick]);
  useEffect(() => { const key = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open]")) { if (toolsHere) setPanel(null); else if (latestSeen.current.picked) close(); else if (kit) shut(); } }; addEventListener("keydown", key); return () => removeEventListener("keydown", key); }, [close, kit, shut, toolsHere]);
  useEffect(() => { const wide = matchMedia("(min-width: 961px) and (min-height: 640px)"), fit = () => setRoomy(wide.matches); fit(); wide.addEventListener("change", fit); return () => wide.removeEventListener("change", fit); }, []);

  // A button pressed before this code was here was remembered by the page (app/kansas/page.tsx). It is answered now.
  useEffect(() => {
    const kept = window as Window & { kfmKeep?: (event: MouseEvent) => void; kfmEarly?: HTMLElement }, early = kept.kfmEarly;
    if (kept.kfmKeep) removeEventListener("click", kept.kfmKeep, true);
    delete kept.kfmKeep; delete kept.kfmEarly;
    if (early?.isConnected) early.click();
  }, []);

  // ---- Live readings, asked for only while they are shown ----
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the kept county exists only in this browser
    setNow(Date.now()); try { setLast(parseRemembered(localStorage.getItem(ARRIVE_KEY)).county ?? null); } catch { /* storage is blocked */ }
    const timer = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(timer);
  }, []);
  const airy = topic === null || topic === "weather" && shown === "now", wet = topic === null || topic === "water" && shown === "now", dry = shown === "drought", smoky = shown === "smoke", /** The weather of this hour has the land to itself. */ stormy = topic === "weather" && shown === "now";
  const weather = useFeed(up && airy ? SURFACE_OBS_API_PATH : null, isWeather, 5 * MINUTE), flow = useFeed(up && wet ? "/api/live-context?feed=usgs-streamflow" : null, isFeed, 15 * MINUTE), alerts = useFeed(up && airy ? "/api/live-context?feed=nws-alerts" : null, isAlerts, 2 * MINUTE);
  const drought = useFeed(up && dry ? "/api/drought-monitor" : null, validDroughtMap, 6 * HOUR), smoke = useFeed(up && smoky ? "/api/live-context?feed=noaa-hms-smoke" : null, isFeed, 30 * MINUTE), outlines = useFeed(up && (dry || smoky) ? "/api/live-context?feed=census-counties" : null, isFeed);
  const borders = useFeed(topic === "history" && !loaded.eras ? `/api/kansas-figures?id=borders&v=${edition}` : null, isBorders), gaugeNames = useFeed(up && topic === "water" && picked ? `/api/kansas-figures?id=gauges&v=${edition}` : null, isGauges);
  const eras = loaded.eras ?? borders.data?.eras ?? null, stories = loaded.stories ?? borders.data?.stories ?? NO_STORIES;
  // A temperature more than two hours old is no longer "right now". When there is nothing newer, the last ones stay up with their time.
  const { records, stale } = useMemo(() => { const all = weather.data?.records ?? [], fresh = all.filter(record => now - Date.parse(record.observedAt) < 2 * HOUR); return fresh.length ? { records: fresh, stale: false } : { records: all, stale: all.length > 0 }; }, [weather.data, now]);
  const measured = records.length ? Math.max(...records.map(record => Date.parse(record.observedAt))) : null;
  const gauges = useMemo(() => wet ? gaugesNow((flow.data?.data.features ?? []) as Parameters<typeof gaugesNow>[0], now) : [], [flow.data, now, wet]);
  const active = useMemo(() => (alerts.data?.countyAlerts ?? []).filter(alert => alertInForce(alert, now)).sort(byWeight), [alerts.data, now]);
  const radar = useRadar(map, up && stormy, now), { stop: stopRadar } = radar, rain = radar.picture?.image ?? null;
  const weatherNow = useMemo<Weather | null>(() => stormy && map ? { rain, winds: stale ? [] : windsNow(records, STATIONS, narrow ? 1.2 : 0.62), warnings: warningsNow(map, active, alerts.data?.data?.features ?? [], counties.map(item => item.fips)) } : null, [stormy, map, rain, stale, records, narrow, active, alerts.data, counties]);
  useEffect(() => { if (!stormy) stopRadar(); }, [stormy, stopRadar]);
  // ---- The cut through the ground ----
  const cutting = topic === "ground" && shown === "cut", line = seen.line ?? FIRST_LINE, { logs, cut, failed: noLogs } = useCuts(cutting, map, line), along = useMemo(() => townsOnLines(towns), [towns]), [onCut, setOnCut] = useState<{ place: number; x: number; y: number } | null>(null);
  const live = useMemo<LiveMap | null>(() => dry && drought.data && outlines.data ? droughtMap(drought.data, outlines.data.data) : smoky && smoke.data && outlines.data ? smokeMap(smoke.data.data, outlines.data.data) : null, [dry, smoky, drought.data, smoke.data, outlines.data]);
  const liveDay = dry && drought.data ? `Map of ${usdmDateLabel(drought.data.date)}.` : smoky && smoke.data ? `Checked at ${when(Date.parse(smoke.data.retrievedAt), now)}.` : null;

  // ---- Time ----
  const eraYears = useMemo(() => eras ? historyYears(eras, stories, new Date(startedAt).getUTCFullYear()) : null, [eras, stories, startedAt]);
  const years = topic === "history" ? eraYears : table?.years ?? null, at = !years ? 0 : seen.year === null ? years.length - 1 : Math.max(0, years.findLastIndex(value => value <= seen.year!)), newest = years?.at(-1) ?? 0, latest = !years || at === years.length - 1;

  const twisting = topic === "weather" && shown === "tornadoes", paths = twisting ? table?.paths : undefined, yearNow = years?.[at];
  // History's towns: each town of today from the year a post office first opened under its name in its county. Fetched only for History.
  const [posts, setPosts] = useState<Readonly<{ towns: number; years: Readonly<Record<string, number>> }> | null>(null), past = topic === "history";
  useEffect(() => { if (!past || posts) return; let gone = false; void import("./town-posts.generated.json").then(file => { if (!gone) setPosts(file.default); }).catch(() => { /* The county lines are whole without the towns. */ }); return () => { gone = true; }; }, [past, posts]);
  const founded = useMemo(() => posts && map ? towns.flatMap(([name, kind, county, lon, lat]) => { const year = kind === "city" || kind === "CDP" ? posts.years[`${name}|${county}`] : undefined; if (!year) return []; const [x, y] = drawn(map, lon, lat); return [[year, Math.round(x * 10), Math.round(y * 10)] as const]; }) : null, [posts, map, towns]);
  const tracks = useMemo<Tracks | null>(() => yearNow === undefined ? null : paths ? { key: String(yearNow), list: paths[yearNow] ?? [] } : past && founded ? { key: `towns-${yearNow}`, list: founded.filter(([year]) => year <= yearNow).map(([, x, y]) => [x, y, x, y, TOWN, 0, 0] as const) } : null, [paths, yearNow, past, founded]);
  const story = topic === "history" && !latest ? stories.find(item => item.year === yearNow) ?? null : null;
  const marked = story?.fips ?? NO_MARKS;
  // The years play only when asked, one published year at a time, and stop at the newest or when the page is out of sight.
  const running = playing && !latest;
  useEffect(() => {
    if (!running || !years) return;
    const next = at + 1, timer = setTimeout(() => { if (next === years.length - 1) setPlaying(false); go({ year: next === years.length - 1 ? null : years[next] }, true, 1500); }, paceOf(years, at, matchMedia(QUIET).matches));
    return () => clearTimeout(timer);
  }, [running, years, at, go]);
  useEffect(() => { const gone = () => { if (document.hidden) setPlaying(false); }; document.addEventListener("visibilitychange", gone); return () => document.removeEventListener("visibilitychange", gone); }, []);
  const play = () => { if (running) { setPlaying(false); return; } if (latest) go({ year: years![0] }, true, 1500); setPlaying(true); };

  // ---- What the land shows ----
  const paint = useMemo<Paint | null>(() => {
    if (topic === "history") { if (!years || !eras) return null; const day = `${Math.min(2000, years[at])}-12-31`; return { key: `borders-${years[at]}`, fills: {}, blank: "#3c4048", shapes: eras.filter(era => era.start <= day && era.end >= day).map(era => ({ path: era.path, fill: BORDERS[[...era.name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % BORDERS.length] })) }; }
    const colored = (key: string, value: (fips: string) => number | null | undefined): Paint => ({ key, shapes: null, blank: NO_FIGURE, fills: Object.fromEntries(counties.flatMap(({ fips }) => { const own = value(fips); return own === null || own === undefined ? [] : [[fips, look.steps[stepOf(look, own)][1]]]; })) });
    if (live) return colored(`${live.kind}-${JSON.stringify(Object.values(live.values))}`, fips => live.values[fips]);
    if (table && look && years) return colored(`${shown}-${years[at]}`, fips => table.by[fips][at]);
    return null;
  }, [topic, shown, table, look, years, at, eras, counties, live]);
  /** Counties with a figure, the one worth naming first: the highest, the lowest, or the furthest from its usual. */
  const order = useMemo(() => table ? counties.flatMap(({ fips }) => { const value = table.by[fips][at]; return value === null || value === undefined ? [] : [{ fips, value }]; }).sort((a, b) => shown === "warmth" ? Math.abs(b.value) - Math.abs(a.value) : look.low ? a.value - b.value : b.value - a.value) : [], [table, counties, at, look, shown]);
  const spot = useCallback((fips: string) => { const own = map?.counties.find(item => item.fips === fips); return own && map ? { lon: map.at.lon + (own.label[0] - map.at.x) / map.at.perLon, lat: map.at.lat - (own.label[1] - map.at.y) / map.at.perLat } : null; }, [map]);
  useEffect(() => { touched.current = (place, x, y, pressed) => {
    const log = place === null ? null : logAt(logs, place), box = stage.current!.getBoundingClientRect();
    if (pressed) { if (!log) return; write(); settle();
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- the Drill loads in full, like every page opened from here, so the 3D land is let go
      location.href = `/field-lab${labSearch(placeState(log.lon, log.lat))}`; } else setOnCut(now => place === null ? now && null : { place, x: x - box.left, y: y - box.top });
  }; }, [logs, write, settle]);
  const names = useMemo<readonly Tag[]>(() => {
    const tag = (fips: string): Tag[] => { const place = spot(fips), value = table?.by[fips][at]; return place ? [{ id: fips, name: counties.find(item => item.fips === fips)!.name.replace(" County", ""), value: look && table && value !== null && value !== undefined ? look.short(value) : null, ...place }] : []; }, own = [picked, other].flatMap(fips => fips ? tag(fips) : []);
    if (story) return [...own, ...story.fips.filter(fips => fips !== picked && fips !== other).flatMap(tag)];
    // The largest towns on the line and a little north of it, far enough apart to read.
    if (cutting && map) { const lat = map.at.lat - (lineY(map, line) - map.at.y) / map.at.perLat, apart = narrow ? 1.9 : 0.85, kept: Town[] = []; for (const town of towns.filter(town => (town[5] ?? 0) > 0 && town[4] >= lat - 0.03 && town[4] <= lat + 0.3).sort((a, b) => b[5]! - a[5]!)) if (kept.every(other => Math.abs(other[3] - town[3]) > apart)) kept.push(town); return [...own, ...kept.slice(0, narrow ? 4 : 8).map(([name, , county, lon, lat2]) => ({ id: `${name}-${county}`, name, value: null, lon, lat: lat2 }))]; }
    if (table) return [...own, ...order.filter(item => item.value !== 0 && item.fips !== picked && item.fips !== other).slice(0, narrow ? 3 : 5).flatMap(item => tag(item.fips))];
    if (picked || !airy) return own;
    const known = records.filter(record => STATIONS.includes(record.station)), readings = spreadReadings(known.length > 4 ? known : records, narrow ? 6 : 10);
    // Known towns keep their names on the land when no temperature has come in.
    return readings.length ? readings.map(item => ({ id: item.station, name: item.place, value: `${item.degrees}°`, lon: item.lon, lat: item.lat })) : KNOWN.flatMap(name => { const town = towns.find(item => item[0] === name && (item[5] ?? 0) > 4000); return town ? [{ id: name, name, value: null, lon: town[3], lat: town[4] }] : []; });
  }, [look, table, order, at, airy, picked, other, records, spot, counties, narrow, towns, cutting, map, line, story]);

  // ---- The land itself. The map's shapes, the towns and the 3D code are all fetched after the first picture is up. ----
  const groundFile = useRef(ground);
  useEffect(() => {
    let gone = false;
    let streams: Rivers["rivers"] = [];
    const host = stage.current!, sheet = nameSheet(byName.current!), start = async () => {
      setNarrow(innerWidth < 700);
      try {
        const [shapes, list] = await Promise.all([import("./kansas.generated.json"), import("../kansas-place-search.generated.json")]); if (gone) return;
        const shape = shapes.default as unknown as ArriveMap, places = list.default as unknown as Town[]; setMap(shape); setTowns(places);
        const { startArrive } = await import("./scene");
        const made = await startArrive({
          host, frame: frame.current!, map: shape, towns: places, ground: groundFile.current, reduced: matchMedia(QUIET).matches, onPick: fips => tapped.current(fips), onCut: (...on) => touched.current(...on),
          onHover: (fips, x, y) => { const box = host.getBoundingClientRect(); setHover(fips ? { fips, x: x - box.left, y: y - box.top } : null); },
          space: () => {
            const on = host.getBoundingClientRect(), side = innerHeight < 560 && innerWidth > innerHeight, wide = on.width > 760, card = document.querySelector("[data-card]")?.getBoundingClientRect(), words = head.current!, foot = document.querySelector("[data-controls]")?.getBoundingClientRect().top ?? innerHeight, edge = wide ? 74 : 8;
            // A card stands at the right, at the left of a phone held sideways, and at the foot of a phone.
            return { left: (side ? card?.right ?? words.querySelector("h1")!.getBoundingClientRect().right : on.left) - on.left + edge, right: (card && wide && !side ? card.left : on.right) - on.left - (wide ? 56 : 8), top: (side ? 62 : words.getBoundingClientRect().bottom + 12) - on.top, bottom: Math.min(foot + 22, card && !wide ? card.top - 8 : Infinity) - on.top };
          },
          embedded: isEmbeddedSiteRuntime(), onHold: setHeld,
          onLost: () => { scene.current?.dispose(); scene.current = null; setView("flat"); },
          // A name that would cover another, the words, the card or the controls waits its turn. The ones listed first go first.
          finer: async fips => { const file = (await import("../light-table/ground.generated.json")).default, [hash, x, y, width, height] = file.counties[fips as keyof typeof file.counties] as [string, number, number, number, number]; return { href: `/data/light-table/ground/${fips}-${hash}.bin`, step: file.countyStep, x, y, width, height }; },
          onPlace: (spots, view) => {
            const under = head.current?.getBoundingClientRect().bottom ?? 0, taken: [number, number][] = [], card = document.querySelector("[data-card]")?.getBoundingClientRect(), foot = document.querySelector("[data-controls]")?.getBoundingClientRect().top ?? innerHeight, beside = innerHeight < 560 && innerWidth > innerHeight, wordsEnd = beside ? head.current?.querySelector("h1")?.getBoundingClientRect().right ?? 0 : 0;
            [...tags.current?.querySelectorAll<HTMLElement>("[data-tag]") ?? []].forEach((node, i) => {
              const seen = spots[i], own = node.dataset.own === "true", half = own ? Math.max(42, (node.firstElementChild as HTMLElement).offsetWidth / 2 + 6) : 42,
                // A chosen county keeps its name and figure near the top or the side of the land: they move just clear of the words and the edge.
                at = seen && own ? { ...seen, x: Math.min(innerWidth - half, Math.max(half, seen.x)), y: !beside && seen.y > under ? Math.max(seen.y, under + ROOM) : seen.y } : seen, covered = card && at && at.x > card.left - 30 && at.y > card.top - 4 && at.x < card.right + 30;
              const clear = Boolean(at?.shown) && !(own && nearby.current.full) && !covered && (beside ? at.x > wordsEnd + 30 : at.y >= under + (own ? ROOM : 48)) && at.y < foot + 20 && at.x > 34 && at.x < innerWidth - 34 && taken.every(([x, y]) => Math.abs(x - at.x) > 78 || Math.abs(y - at.y) > 44);
              node.style.opacity = clear ? "1" : "0"; if (clear) { taken.push([at.x, at.y]); node.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`; }
            });
            // How deep the cut goes, beside its west end, or on it where there is no room beside it.
            tags.current?.querySelectorAll<HTMLElement>("[data-depth]").forEach((node, i) => { const at = view.depths?.[i], clear = Boolean(at) && at!.x > -4 && at!.y > under && at!.y < foot && at!.x < innerWidth - 60; node.style.opacity = clear ? "1" : "0"; if (clear) { node.dataset.side = at!.x > 62 ? "out" : "in"; node.style.transform = `translate(${at!.x.toFixed(1)}px, ${at!.y.toFixed(1)}px)`; } });
            // Close up, towns and rivers take the room that is left.
            const turner = document.querySelector("[data-turn]")?.getBoundingClientRect(), blocks: Box[] = [...taken.map(([x, y]) => ({ left: x - 42, right: x + 42, top: y - 46, bottom: y + 10 })), ...card ? [card] : [], ...turner ? [turner] : [], ...beside ? [{ left: 0, top: 0, right: wordsEnd + 10, bottom: innerHeight }] : []];
            sheet.lay(view.ready && view.near > 1.15 ? nearNames({ towns: places, rivers: nearby.current.rivers ? streams : [], said: nearby.current.said, where: view.where, scale: view.scale, room: { left: 6, right: innerWidth - 6, top: beside ? 62 : under + 8, bottom: Math.min(innerHeight, foot) }, taken: blocks, most: innerWidth < 700 ? 16 : 40, kept: sheet.kept }) : []);
          },
        });
        if (gone) { made.dispose(); return; }
        scene.current = made; setView("3d");
        void fetch(riversHref).then(response => response.json()).then((value: Rivers) => { streams = value.rivers; made.rivers(value); }).catch(() => { /* The land is whole without its rivers. */ });
      } catch { if (!gone) setView("flat"); }
    };
    // After the first paint, so the words and the picture never wait for the map.
    const wait = "requestIdleCallback" in window ? requestIdleCallback(() => void start(), { timeout: 600 }) : setTimeout(() => void start(), 120);
    return () => { gone = true; if ("cancelIdleCallback" in window) cancelIdleCallback(wait as number); else clearTimeout(wait); scene.current?.dispose(); scene.current = null; };
  }, [riversHref]);
  const riversShown = topic === null || topic === "water" || topic === "ground" && (shown === "now" || cutting);
  useEffect(() => { nearby.current = { said: new Set(names.map(item => item.name)), rivers: riversShown, full }; }, [names, riversShown, full]);
  useEffect(() => { scene.current?.show({ ms: now, picked, other, hover: hover?.fips ?? null, marked, names, gauges, paint, weather: weatherNow, tracks, cut, rivers: riversShown, lights: topic === null, card: Boolean(picked) || kit }); }, [now, picked, other, hover?.fips, marked, mid, names, gauges, paint, weatherNow, tracks, cut, topic, riversShown, view, kit]);

  // ---- Words ----
  const sun = sunFrom(now), sky = openingSky(sun.altitude, sun.morning), still = sceneAt(now), top = order[0], lead = counties.find(item => item.fips === top?.fips), state = table?.state?.[at] ?? null;
  // On a phone the land stands in the middle of the room between the words and the controls, however tall those are for this topic.
  const wordsBox = useRef<HTMLDivElement>(null), controlsBox = useRef<HTMLDivElement>(null), spare = Boolean(topic) && !role && !picked && !cutting;
  useLayoutEffect(() => {
    const words = wordsBox.current, controls = controlsBox.current, root = words?.closest<HTMLElement>("[data-view]"); if (!words || !controls || !root) return;
    const fit = () => { if (!spare || !matchMedia(PHONE).matches) { setMid(null); return; } const from = root.getBoundingClientRect().top, top = words.getBoundingClientRect().bottom, bottom = controls.getBoundingClientRect().top + 30; setMid(Math.round((top + bottom) / 2 - from)); };
    const watch = new ResizeObserver(fit); watch.observe(words); watch.observe(controls); watch.observe(root); fit(); return () => watch.disconnect();
  }, [spare]);
  const heading = !topic ? "This is Kansas, right now." : cutting ? "What lies under Kansas" : topic === "history" ? (latest ? "Today’s 105 counties" : `The counties of ${years![at]}`) : look ? years ? look.title(years[at], latest) : look.label : { weather: "Kansas weather, right now", water: "Kansas rivers, right now", ground: "The shape of the land" }[topic as "weather" | "water" | "ground"];
  const words = (() => {
    if (!topic) return "Choose your work, a topic or your county.";
    if (cutting) return noLogs ? "The drillers’ logs didn’t load. Reload the page to try again." : !logs ? "Getting the drillers’ logs." : "One cut from west to east. Each stripe is what one driller wrote down.";
    if (topic === "history") return !eras ? borders.failed ? "The older maps didn’t load. Reload the page to try again." : "Getting the older maps." : latest ? "Slide back to see how the lines were drawn." : story ? `${story.when}: ${story.title}. ${story.place}.` : `${paint?.shapes?.length ?? 0} counties, as the law drew them on December 31.${tracks ? ` ${tracks.list.length} of today’s towns had a post office under their name.` : ""}`;
    if (dry || smoky) {
      const source = dry ? drought : smoke; if (!live) return source.failed || outlines.failed ? `The ${dry ? "drought" : "smoke"} map isn’t available right now.` : `Getting the latest ${dry ? "drought" : "smoke"} map.`;
      const many = Object.values(live.values).filter(value => value >= (dry ? 1 : 0)).length, where = many === 105 ? "every county" : `${many} ${many === 1 ? "county" : "counties"}`;
      return dry ? many ? `${where[0].toUpperCase() + where.slice(1)} ${many === 1 || many === 105 ? "has" : "have"} drought over at least half of ${many === 1 || many === 105 ? "its" : "their"} land.` : "No county has drought over half of its land." : many ? `Smoke was drawn over ${where}.` : "No smoke was drawn over Kansas.";
    }
    if (look) return failed.has(shown) ? "These figures didn’t load. Tap the choice again to try once more." : !table ? "Getting the figures." : tracks ? yearWords(years![at], tracks.list) : !top || !lead ? "No county figures were published for this year." : top.value === 0 ? "None were recorded." : state !== null ? `${big(state)} ${look.unit} in all. ${lead.name} ${latest && shown === "people" ? "has the most" : look.most}.` : `${order.length < 105 ? `Of the ${order.length} counties with a figure, ${lead.name}` : lead.name} ${look.most}: ${look.say(top.value)}.`;
    if (topic === "weather") return [radar.none ? "The radar isn’t available right now." : radar.missing && radar.time ? `The radar picture of ${kansasTime(Date.parse(radar.time))} didn’t come.` : radar.picture ? radarWords(radar.picture, radar.picture.time, radar.newest ? now : Date.parse(radar.picture.time)) : "Getting the latest radar picture.",
      alerts.failed && !alerts.data ? "Weather alerts aren’t available right now." : !alerts.data ? "Getting the latest alerts." : active.length ? `In force: ${[...new Set(active.map(alert => alert.event.toLowerCase()))].slice(0, 2).join(" and ")}.` : "No weather alert is in force."].join(" ");
    if (topic === "water") return flow.failed && !flow.data ? "River readings aren’t available right now." : "Each dot is a river gauge. A larger dot means more water moving past it.";
    return "Kansas climbs from the low ground in the east to the high plains in the west.";
  })();
  const temperatures = measured !== null ? `${stale ? "The last temperatures came in" : "Temperatures measured at airports, latest"} at ${when(measured, now)}.` : weather.failed ? "Temperatures aren’t available right now." : "", stretch = view === "flat" ? "" : `Hills are drawn ${OPENING_STRETCH} times taller than life.`;
  const gale = stormy && !stale ? strongestWind(records) : null;
  const note = !topic ? [temperatures, "Gold lights are towns.", gauges.length ? "Blue dots are river gauges." : flow.failed ? "River readings aren’t available right now." : "", stretch, view === "3d" ? "Drag to turn Kansas." : ""] : stormy ? [temperatures, gale ? gale.mph < 1 ? "The air is calm at every airport." : `Arrows point where the wind blows. The strongest is ${windWords(gale)}, at ${gale.place}.` : ""] : topic === "water" && shown === "now" ? [flow.data ? `Readings from the past day, checked at ${when(Date.parse(flow.data.retrievedAt), now)}.` : ""] : cutting ? ["The deepest log every 2 miles along the line. Depths are drawn more than 1,000 times deeper than life.", logs ? "Tap a stripe to drill there." : ""] : topic === "ground" && shown === "now" ? [stretch]
    : live ? [liveDay, dry ? "A county takes the driest level that covers at least half of it." : "Clouds and night can hide smoke."] : twisting && tracks ? ["Each line joins a tornado’s reported start and end. A dot has no reported end.", "Fewer were reported in early years, so they are undercounted."] : look && table ? [`${look.basis}, ${years![at]}.`, look.after && years![at] > look.after.year ? look.after.more : look.more && !look.times ? "" : look.more] : topic === "history" && eras ? ["County lines as the law set them.", founded ? `A dot is a town of today, from the year a post office opened under its name. ${posts!.towns - founded.length} towns with no such office on the list are never shown.` : ""] : [];
  const from = topic === null ? null : cutting ? { name: "Kansas Geological Survey", href: WELL_LOGS.href } : look ? (({ source: name, href }) => ({ name, href }))(sourceIn(look, years?.[at])) : topic === "history" ? { name: "Newberry Library", href: "https://digital.newberry.org/ahcb/" } : topic === "ground" ? { name: "U.S. Geological Survey", href: "https://www.usgs.gov/3d-elevation-program" } : topic === "water" ? { name: "U.S. Geological Survey", href: "https://waterdata.usgs.gov/" } : { name: "Aviation Weather Center", href: "https://aviationweather.gov/" };
  const windAt = (station?: string) => { const own = records.find(record => record.station === station); return own && own.windKt !== null ? windWords(windOf(own)) : null; };
  const [standouts, setStandouts] = useState<Readonly<Record<string, Standout>> | undefined>(() => early && first.picked ? { [first.picked]: early } : undefined);
  useEffect(() => {
    let gone = false; if (up) import("../county-arrival.generated.json").then(({ default: list }) => { if (!gone) setStandouts(list.facts as unknown as Record<string, Standout>); }, () => { /* the card then opens on what is happening now */ });
    return () => { gone = true; };
  }, [up]);
  const factsOf = (fips: string): Facts => { const place = spot(fips); return {
    topic, shown, table, at, live, liveDay, stale, waiting: cutting ? !logs && !noLogs : look && !dry && !smoky ? !table && !failed.has(shown) : topic === "history" ? !eras && !borders.failed : topic !== "ground" && (!up || (dry || smoky ? !live && !drought.failed && !smoke.failed && !outlines.failed : topic === "water" ? !gaugeNames.data && !gaugeNames.failed || !flow.data && !flow.failed : !weather.data && !weather.failed)),
    near: place ? readingNear(records, place.lon, place.lat) : null, wind: windAt(place ? readingNear(records, place.lon, place.lat)?.station : undefined), warnings: [...new Set(active.filter(alert => alert.counties.includes(fips) || alert.counties.includes(WHOLE_STATE)).map(alert => alert.event))], alertsKnown: Boolean(alerts.data), flow: flow.data?.data ?? null, gauges: gaugeNames.data ? gaugeNames.data.gauges[fips] ?? [] : null, feet: feet[fips], eras: eras ?? [], log: cutting && logs && map ? deepestIn(logs, map, fips) : null,
  }; };
  const answer = (fips: string) => answerFor(fips, factsOf(fips));
  // Before a topic is chosen the card opens on what sets the county apart. Two counties are compared by what is happening now.
  // With no temperature to compare, each stands for what sets it apart.
  const apart = ({ fips, slug }: { fips: string; slug: string }) => { const fact = topic ? undefined : standouts?.[fips]; return fact ? standoutFor(fact, slug, factsOf(fips)) : null; };
  let main = county && (second ? null : apart(county)) || (county ? answer(county.fips) : null), beside = second ? answer(second.fips) : null;
  if (county && second && !topic && (main?.lead === "No reading" || beside?.lead === "No reading")) { const [a, b] = [apart(county), apart(second)]; if (a && b) [main, beside] = standoutPair({ name: county.name, answer: a, warnings: factsOf(county.fips).warnings }, { name: second.name, answer: b, warnings: factsOf(second.fips).warnings }); }
  // With a county chosen, the way to the Drill is on its card and opens at the county's middle.
  const middle = !picked ? null : cutting ? logs && map ? deepestIn(logs, map, picked) : null : shown === "deep" ? spot(picked) : null, pointed = onCut && cutting ? logAt(logs, onCut.place) : null, drill = middle ? `/field-lab${labSearch(placeState(middle.lon, middle.lat))}` : null;
  const over = hover && hover.fips !== picked && counties.find(item => item.fips === hover.fips), overValue = over ? live ? live.values[over.fips] ?? null : table ? table.by[over.fips][at] ?? null : undefined : undefined;
  const legend = cutting ? [...KINDS.filter((_, kind) => kind !== UNCLEAR || logs?.some(log => log.layers.some(layer => layer[2] === UNCLEAR))).map(([name, color]) => [color, name] as const), [WATER, "Water level"] as const, [NO_LOG, "No log"] as const] : look && (table || live) ? [...look.steps.map(([, color, name]) => [color, name] as const), ...table && order.length < 105 ? [[NO_FIGURE, "No figure published"] as const] : [], ...tracks ? TRACK_KINDS.filter((_, kind) => tracks.list.some(track => trackKind(track[4]) === kind)) : []] : past && tracks?.list.length ? [[TOWN_DOT, "Town with a post office under its name"] as const] : weatherNow ? [...weatherNow.warnings.named.size ? [[NAMED, "Named in an alert"] as const] : [], ...weatherNow.warnings.shapes.length ? [[WARNED, "Storm warning area"] as const] : []] : null, raining = Boolean(radar.picture?.any);

  // ---- Leaving. The county page takes over from the live land; a topic's colors would mean nothing there. ----
  const leave = () => { if (picked && !topic && view === "3d" && !moved) try { sessionStorage.setItem(FROM_OPENING, picked); sessionStorage.setItem(OPENING_PICTURE, scene.current?.picture() ?? ""); } catch { /* storage is blocked: the page starts from its beginning */ } };
  const out = (event: React.MouseEvent) => {
    write(); const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
    if (!link || link.hasAttribute("data-site-menu") || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    // The menu's links load a page in full, like the others here, so the 3D land is let go.
    if (link.closest("[data-site-panel]")) event.stopPropagation(); write(); settle();
  };

  return <div className={styles.model} onClickCapture={out} data-topic={topic ?? "none"} data-weather={stormy || undefined} data-cut={cutting || undefined} data-tour={tour === null ? undefined : true} data-view={view} data-near={near} data-picked={Boolean(county) || kit} data-role={role?.id} style={{ "--top": rgb(sky.top), "--middle": rgb(sky.middle), "--horizon": rgb(sky.horizon), "--floor": rgb(sky.floor), "--wide": FRAMES.wide.ratio, "--tall": FRAMES.tall.ratio, "--over": MARGIN.x, "--above": MARGIN.y, ...mid === null ? {} : { "--mid": `${mid}px` } } as React.CSSProperties}>
    <div className={styles.stage} ref={stage} onPointerDown={tour === null ? undefined : endTour}>
      <div className={styles.frame} ref={frame}>{view !== "flat" && <picture className={styles.still}>
        <source media="(max-aspect-ratio: 4/5)" type="image/avif" srcSet={`/arrive/${still}-tall.avif`} />
        <source type="image/avif" media="not all and (max-aspect-ratio: 4/5)" srcSet={`/arrive/${still}-wide.avif`} />
        <source media="(max-aspect-ratio: 4/5)" srcSet={`/arrive/${still}-tall.webp`} />
        <img src={`/arrive/${still}-wide.webp`} alt="" fetchPriority="high" />
      </picture>}</div>
      {view === "flat" && map && <Suspense><FlatMap map={map} towns={towns} feet={feet} ms={now} picked={picked} other={other} marked={marked} names={names} gauges={gauges} paint={paint} weather={weatherNow} tracks={tracks} cut={cut} onCut={place => touched.current(place, 0, 0, true)} rivers={riversShown} lights={topic === null} riversHref={riversHref} onPick={fips => tapped.current(fips)} /></Suspense>}
    </div>
    {/* Every town here has its own county page and a place in the search, so these are left out of what is read aloud. */}
    <div className={styles.byName} ref={byName} hidden={view !== "3d"} aria-hidden="true" />
    <div className={styles.tags} ref={tags} aria-hidden="true">
      {view === "3d" && names.map(item => <span key={item.id} data-tag data-own={item.id === picked || item.id === other}><b>{item.value && <strong>{item.value}</strong>}{item.name}</b></span>)}
      {cutting && view === "3d" && ["Ground", "100 ft", "200 ft", "300 ft"].map(name => <span key={name} data-depth><i>{name}</i></span>)}
      {onCut && cutting && <span className={styles.tip} style={{ transform: `translate(${onCut.x}px, ${onCut.y}px)` }}><b>{pointed ? `${logWords(pointed)}. ${capital(madeOf(pointed) ?? "no plain words")}.` : "No driller’s log here"}</b></span>}
      {over && <span className={styles.tip} style={{ transform: `translate(${hover.x}px, ${hover.y}px)` }}><b>{over.name}{overValue !== undefined && (overValue === null ? ": no figure" : `: ${look.say(overValue)}`)}</b></span>}
    </div>
    <div className={styles.head} ref={head}>
      <div className={styles.bar}><nav aria-label="Site" onSubmitCapture={settle}><SiteMenu small /></nav><p className={styles.name}>{topic || picked ? <button type="button" onClick={home} aria-label="Kansas Frontier Matrix, back to the start">Kansas Frontier Matrix</button> : "Kansas Frontier Matrix"}</p><PlaceField ref={field} label="Find a county or town" counties={counties} towns={towns} last={picked ? null : last} onPick={choice => pick(choice.fips, choice.town)} /></div>
      <div className={styles.words} ref={wordsBox}><h1 key={`${topic}-${shown}`} ref={title} tabIndex={-1}>{heading}</h1><p role="status" aria-live={running || radar.running ? "off" : "polite"}>{tour === null ? words : TOUR[tour].say}</p>
        {tour !== null && <div className={styles.tour} role="group" aria-label={`A short tour, stop ${tour + 1} of ${TOUR.length}`}><span aria-hidden="true">{tour + 1} of {TOUR.length}</span><button type="button" disabled={tour === 0} onClick={() => stopAt(tour - 1)}>Back</button>{tour < TOUR.length - 1 ? <button type="button" data-next onClick={() => stopAt(tour + 1)}>Next</button> : <button type="button" data-next onClick={endTour}>Done</button>}<button type="button" aria-label="Close the tour" onClick={endTour}>Close</button></div>}</div>
      {role ? !county && <>{asks}{!kit && <p className={styles.work}><button type="button" onClick={() => setKitAsked(true)}>Tools and data</button><button type="button" onClick={home}>Change work</button></p>}</> : !topic && !county && <><RoleChoice onPick={work} /><p className={styles.work}><button type="button" onClick={() => stopAt(0)}>Show me around</button></p></>}
    </div>
    {county && !toolsHere && <Card key={county.fips} still={!running} full={full} onFill={view === "3d" ? () => scene.current?.fill(!full) : null} drill={drill} county={county} other={second} town={town} shown={shown} table={table} at={at} zero={shown !== "warmth" && shown !== "levels"} answer={main!} part={role ? `#county-topic-${role.county}` : ""} work={role ? role.few ?? role.many : null} second={beside} counties={counties} towns={towns} focus={up} open={panel} onOpen={setPanel} onOther={fips => go({ other: fips })} onLeave={leave} onClose={close} />}
    {county && role && toolsHere && <RoleKit key={`${role.id}-${county.fips}`} role={role} tables={roleTables} here={{ fips: county.fips, slug: county.slug, middle: spot(county.fips), name: county.name, figure: saying(answer(county.fips)) }} focus asks={asks} onChange={home} onClose={() => setPanel(null)} />}
    {role && kit && <RoleKit key={role.id} role={role} tables={roleTables} focus={kitAsked === true} asks={asks} onChange={home} onClose={shut} />}
    <div className={styles.controls} ref={controlsBox} data-controls>
      {view === "3d" && <HoldButtons onStep={step => scene.current?.hold(step)} />}
      {(legend?.length || raining) ? <ul className={styles.legend} aria-label="What the colors mean">{raining && <li><i className={styles.rain} style={{ background: `linear-gradient(90deg, ${RAIN.join(", ")})` }} />{RAIN_ENDS}</li>}{legend?.map(([color, name]) => <li key={name}><i style={{ background: color }} />{name}</li>)}</ul> : null}
      <div className={styles.row}>
        {!role && group && group.options.length > 1 && <div className={styles.options} role="group" aria-label={`${group.label}: what to show`}>{group.options.map(id => <button key={id} type="button" aria-pressed={shown === id} onPointerEnter={() => load(id)} onFocus={() => load(id)} onClick={() => choose(group.id, id)}>{optionName(id, group)}</button>)}</div>}
        {cutting && <div className={styles.time} data-line><span className={styles.year} aria-hidden="true"><small>Through</small> {along[line] ?? "open country"}</span><label><span className={styles.hidden}>Where the ground is cut, from south to north</span><input type="range" min={0} max={LINES - 1} value={line} aria-valuetext={`Through ${along[line] ?? "open country"}`} onChange={event => { const next = Number(event.target.value); setOnCut(null); go({ line: next === FIRST_LINE ? null : next }, true); }} style={{ "--at": `${(line / (LINES - 1)) * 100}%` } as React.CSSProperties} /><span className={styles.ends} aria-hidden="true"><i>South</i><i>North</i></span></label></div>}
        {stormy && <RadarTime radar={radar} />}
        {years && <div className={styles.time}>{years.length > 1 && <button type="button" className={styles.play} onClick={play} aria-label={running ? "Pause the years" : "Play the years"}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={running ? "M7 5h3.500v14H7zM13.500 5H17v14h-3.500z" : "M8 4.500v15l12-7.500z"} /></svg></button>}<span className={styles.year} aria-hidden="true">{years[at]}</span><label><span className={styles.hidden}>Year</span><input type="range" min={0} max={years.length - 1} value={at} aria-valuetext={String(years[at])} onChange={event => { const next = Number(event.target.value); setPlaying(false); go({ year: next === years.length - 1 ? null : years[next] }, true); }} style={{ "--at": `${(at / Math.max(1, years.length - 1)) * 100}%` } as React.CSSProperties} />{topic === "history" && <span className={styles.marks} aria-hidden="true">{stories.map(item => { const i = years.indexOf(item.year); return i < 0 ? null : <i key={item.id} data-on={item === story || undefined} style={{ left: `${(i / Math.max(1, years.length - 1)) * 100}%` }} />; })}</span>}<span className={styles.ends} aria-hidden="true"><i>{years[0]}</i><i>{newest}</i></span></label><button type="button" disabled={latest} onClick={() => go({ year: null })}>{topic === "history" ? "Today" : "Latest"}</button></div>}
      </div>
      <p className={styles.note}><span>{note.filter(Boolean).join(" ")}</span>{from && <> Source{stormy || past && founded ? "s" : ""}: {stormy && <><a href="https://nowcoast.noaa.gov/">NOAA radar</a>, <a href="https://www.weather.gov/">National Weather Service</a>, </>}<a href={from.href}>{from.name}</a>{past && founded && <>, <a href="https://doi.org/10.7910/DVN/NUKCNA">Blevins and Helbock, US Post Offices</a></>}.</>}{topic === "history" && <> <a href={story ? `/kansas-through-time#story-${story.id}` : "/kansas-through-time"}>{story ? "Read this story" : "Watch the stories of Kansas through time"}</a></>}{shown === "deep" && !picked && <> <a href="/field-lab?tool=drill">Drill down and see what is there</a></>}</p>
      <div className={styles.topics} style={{ "--count": role?.views.length ?? 6 } as React.CSSProperties} role="group" aria-label={role ? `Maps for ${role.many}` : "Topic"}>{role ? role.views.map(item => <button key={item.label} type="button" aria-pressed={topic === item.topic && shown === item.shown} onPointerEnter={() => load(item.shown)} onFocus={() => load(item.shown)} onClick={() => choose(item.topic, item.shown)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[item.topic]} /></svg>{item.label}</button>) : TOPICS.map(item => <button key={item.id} type="button" aria-pressed={topic === item.id} onPointerEnter={() => load(item.options[0])} onFocus={() => load(item.options[0])} onClick={() => topic === item.id ? go({ topic: null, shown: "now", year: null }) : choose(item.id)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[item.id]} /></svg>{item.label}</button>)}</div>
    </div>
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- only shown without JavaScript */}
    <noscript><p className={styles.noscript}><a href="/counties">Choose from all 105 counties</a></p></noscript>
  </div>;
}
