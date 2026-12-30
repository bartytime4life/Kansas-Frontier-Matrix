"use client";

// The Kansas journey: one map held on screen while the page scrolls through eleven chapters. Scrolling moves the years,
// Play scrolls for you, and the chosen county is followed all the way. The text is ordinary page text, so it reads
// without the 3D map; until that starts, or if it cannot, a flat map shows the same figures.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { KANSAS_STORIES } from "../kansas-stories";
import { LOOKS, chapters, frameAt, number, yourCounty, type ChapterId, type JourneyData } from "../journey-model";
import { nowFrame, nowWords, type NowLive, type NowRivers, type NowWeather } from "../journey-now";
import { STORAGE_KEY, parsePlaces } from "../my-places";
import { SURFACE_OBS_API_PATH, validSurfaceEnvelope } from "../surface-obs";
import { useFeed } from "../today/use-feed";
import { SharePicture } from "../share-picture/share-picture";
import type { Journey3D } from "./scene";
import styles from "./journey.module.css";
import { SiteMenu } from "../site-menu";

const PICTURES: Partial<Record<ChapterId, string>> = { rush: "nicodemus", dust: "dust-bowl", storms: "greensburg" };
/** Seconds Play spends on each chapter. */
const PACE = 11;
const QUIET = "(prefers-reduced-motion: reduce)";

/** The live sources are read once the visitor is this close to the live chapter, and then kept fresh. */
const NEAR_NOW: readonly ChapterId[] = ["storms", "split", "now", "yours"];
const MINUTE = 60_000;
const isWeather = (value: unknown): value is NowWeather => validSurfaceEnvelope(value);
const isRivers = (value: unknown): value is NowRivers => {
  const answer = value as Partial<NowRivers> | null;
  return typeof answer?.retrievedAt === "string" && Array.isArray(answer.data?.features);
};

type Pair = Readonly<{ tall: string; wide: string }>;
export type JourneyShare = Readonly<{ kansas: Pair; counties: Readonly<Record<string, Pair & Readonly<{ fact: string }>>> }>;
type Moment = { chapter: ChapterId; progress: number };

export function Journey({ data, initial, share, url }: { data: JourneyData; initial: string | null; share: JourneyShare; url: string }) {
  const stories = useMemo(() => chapters(data), [data]);
  const [picked, setPicked] = useState<string | null>(initial);
  const [moment, setMoment] = useState<Moment>({ chapter: "ground", progress: 0 });
  const [playing, setPlaying] = useState(false);
  const [view, setView] = useState<"loading" | "3d" | "flat">("loading");
  const [hover, setHover] = useState<{ fips: string; x: number; y: number } | null>(null);
  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), tag = useRef<HTMLDivElement>(null), map = useRef<Journey3D | null>(null);
  const county = data.counties.find(item => item.fips === picked) ?? null;

  const [reading, setReading] = useState(false), [now, setNow] = useState(() => Date.now());
  if (!reading && NEAR_NOW.includes(moment.chapter)) setReading(true);
  const weather = useFeed(reading ? SURFACE_OBS_API_PATH : null, isWeather, 5 * MINUTE), rivers = useFeed(reading ? "/api/live-context?feed=usgs-streamflow" : null, isRivers, 15 * MINUTE);
  useEffect(() => { if (!reading) return; const timer = setInterval(() => setNow(Date.now()), MINUTE); return () => clearInterval(timer); }, [reading]);
  const live = useMemo<NowLive>(() => ({ weather: { data: weather.data, failed: weather.failed }, rivers: { data: rivers.data, failed: rivers.failed } }), [weather.data, weather.failed, rivers.data, rivers.failed]);
  const frame = useMemo(() => moment.chapter === "now" ? nowFrame(data, moment.progress, live, picked, now) : frameAt(data, moment.chapter, moment.progress), [data, moment, live, picked, now]);
  const words = nowWords(data, county, live, now);

  const pick = useCallback((fips: string | null) => {
    setPicked(fips);
    const url = new URL(location.href), slug = data.counties.find(item => item.fips === fips)?.slug;
    if (slug) url.searchParams.set("county", slug); else url.searchParams.delete("county");
    history.replaceState(history.state, "", url);
  }, [data]);

  // A county kept in My places comes along, unless the link already names one.
  useEffect(() => {
    if (initial) return;
    let kept: string | undefined;
    try { kept = parsePlaces(localStorage.getItem(STORAGE_KEY)).counties[0]; } catch { /* storage is blocked: start without a county */ }
    // Through pick, so the address names the county and a copied link carries it.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the kept list exists only in this browser
    if (kept && data.counties.some(item => item.fips === kept)) pick(kept);
  }, [data, initial, pick]);

  // Where the page is: the chapter crossing the middle of the screen, and how far through it.
  useEffect(() => {
    let waiting = 0;
    const read = () => {
      waiting = 0;
      const sections = [...root.current?.querySelectorAll<HTMLElement>("[data-chapter]") ?? []], tall = innerHeight;
      const here = sections.findLast(section => section.getBoundingClientRect().top < tall * 0.5) ?? sections[0];
      if (!here) return;
      const box = here.getBoundingClientRect(), progress = Math.min(1, Math.max(0, (tall * 0.1 - box.top) / Math.max(1, box.height - tall * 1.1)));
      setMoment(old => old.chapter === here.dataset.chapter && Math.abs(old.progress - progress) < 0.0005 ? old : { chapter: here.dataset.chapter as ChapterId, progress });
    };
    const queue = () => { if (!waiting) waiting = requestAnimationFrame(read); };
    read(); addEventListener("scroll", queue, { passive: true }); addEventListener("resize", queue);
    return () => { cancelAnimationFrame(waiting); removeEventListener("scroll", queue); removeEventListener("resize", queue); };
  }, []);

  useEffect(() => {
    let gone = false;
    const host = stage.current!;
    void import("./scene").then(({ startJourney }) => gone ? null : startJourney({
      host, data, reduced: matchMedia(QUIET).matches, onPick: pick,
      onHover: (fips, x, y) => { const box = host.getBoundingClientRect(); setHover(fips ? { fips, x: x - box.left, y: y - box.top } : null); },
      onLabel: (x, y, shown) => { const node = tag.current; if (!node) return;
        // Eastern counties sit at the edge of a phone screen: keep the whole label on it.
        const half = ((node.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0) / 2 + 8, left = Math.max(half, Math.min(host.clientWidth - half, x));
        node.style.transform = `translate(${left.toFixed(1)}px, ${y.toFixed(1)}px)`; node.style.visibility = shown ? "visible" : "hidden"; },
    })).then(started => {
      if (!started) return;
      if (gone) { started.dispose(); return; }
      map.current = started; setView("3d");
    }).catch(() => { if (!gone) setView("flat"); });
    return () => { gone = true; map.current?.dispose(); map.current = null; };
  }, [data, pick]);

  useEffect(() => { map.current?.show({ look: LOOKS[moment.chapter], frame, progress: moment.progress, picked, chapter: moment.chapter }); }, [moment, frame, picked, view]);

  // Play scrolls the page at a steady pace. Any touch, wheel or key hands the page back.
  useEffect(() => {
    if (!playing) return;
    let id = 0, last = performance.now(), at = scrollY, shown = scrollY;
    const quiet = matchMedia(QUIET).matches;
    const end = () => { const box = root.current!.querySelector<HTMLElement>('[data-chapter="yours"]')!.getBoundingClientRect(); return box.top + scrollY; };
    const step = (now: number) => {
      const section = root.current!.querySelector<HTMLElement>("[data-chapter]")!;
      at = Math.min(end(), at + (section.offsetHeight / PACE) * Math.min(0.1, (now - last) / 1000)); last = now;
      // With reduced motion, Play moves in still steps, eight to a chapter, instead of gliding.
      if (!quiet || at >= end() || at - shown >= section.offsetHeight / 8) { shown = at; scrollTo({ top: at, behavior: "instant" }); }
      if (at >= end()) setPlaying(false); else id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    const stop = (event: Event) => { if (!(event.target instanceof Element && event.target.closest("[data-play]"))) setPlaying(false); };
    const events = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    for (const name of events) addEventListener(name, stop, { passive: true });
    return () => { cancelAnimationFrame(id); for (const name of events) removeEventListener(name, stop); };
  }, [playing]);

  const play = () => {
    if (playing) { setPlaying(false); return; }
    if (moment.chapter === "yours") scrollTo({ top: 0, behavior: "instant" });
    setPlaying(true);
  };
  const goTo = (id: ChapterId) => {
    setPlaying(false);
    const section = root.current?.querySelector<HTMLElement>(`[data-chapter="${id}"]`);
    if (section) scrollTo({ top: section.getBoundingClientRect().top + scrollY - innerHeight * (id === "yours" ? 0 : 0.1), behavior: matchMedia(QUIET).matches ? "instant" : "smooth" });
  };
  const own = county && share.counties[county.fips], pair = own ?? share.kansas;
  const send = <p className={styles.start}><SharePicture className={styles.quiet} label="Share this journey" title={county ? `${county.name}, Kansas` : "The Kansas journey"} file={county ? `${county.slug}-county-kansas` : "kansas-journey"}
    alt={own ? `The land of ${county.name}, Kansas, with the words: ${own.fact}` : "Kansas in 3D, every county a column as tall as its 1930 population."} words={own ? `Follow ${county.name} through Kansas history. ${own.fact}` : "Pick your county and follow it through Kansas history."}
    url={county ? `${url}?county=${county.slug}` : url} pictures={{ tall: { src: pair.tall }, wide: { src: pair.wide } }} /></p>;

  const picker = (id: string, label: string) => <label className={styles.picker} htmlFor={id}><span>{label}</span>
    <select id={id} value={picked ?? ""} onChange={event => pick(event.target.value || null)}>
      <option value="">All of Kansas</option>
      {data.counties.map(item => <option key={item.fips} value={item.fips}>{item.name}</option>)}
    </select>
  </label>;
  const over = hover && data.counties.find(item => item.fips === hover.fips);
  const ends = moment.chapter === "yours";

  return <div ref={root} className={styles.journey}>
    <div className={styles.stage} ref={stage} style={{ "--sky": LOOKS[moment.chapter].sky } as React.CSSProperties} data-view={view}>
      {view !== "3d" && <svg className={styles.flat} viewBox={`0 0 ${data.width} ${data.height}`} aria-hidden="true">
        {data.counties.map(item => <path key={item.fips} d={item.path} className={frame.treatyDate || frame.lines ? styles.flatPlain : undefined} fill={LOOKS[moment.chapter].mode === "ground" ? "#4c6650" : frame.colors[item.fips]} />)}
        {frame.treatyDate && data.treaties.filter(area => area.dates[0] <= frame.treatyDate! || area.dates.includes(frame.treatyDate!)).map((area, i) => <path key={i} d={area.path} className={area.dates.includes(frame.treatyDate!) ? styles.flatTreaty : styles.flatEarlier} />)}
        {frame.lines && data.eras.filter(era => era.start <= frame.lines! && era.end >= frame.lines!).map((era, i) => <path key={i} d={era.path} className={styles.flatLine} />)}
        {county && <path d={county.path} className={styles.flatOwn} />}
      </svg>}
      <div ref={tag} className={styles.tag} aria-hidden="true">{county && <span><b>{county.name}</b>{frame.values[county.fips] && <i>{frame.values[county.fips]}</i>}</span>}</div>
      {over && hover && over.fips !== picked && <div className={styles.tip} style={{ left: hover.x, top: hover.y }} aria-hidden="true"><b>{over.name}</b> {frame.values[over.fips]}</div>}
      {!ends && <div className={styles.clock} aria-hidden="true">
        {frame.named && <em>{frame.named}</em>}
        {frame.when && <strong data-long={frame.when.length > 8}>{frame.when}</strong>}
        <span>{frame.unit}</span>
      </div>}
    </div>

    <div className={styles.over}><header className={styles.bar}>
      <SiteMenu small />
      {picker("journey-county-bar", "Following")}
      <button type="button" className={styles.play} data-play onClick={play}>{playing ? "Pause" : ends ? "Play again" : "Play"}</button>
    </header>
    <nav className={styles.dots} aria-label="Chapters">
      {[...stories, { id: "yours" as const, title: "Your turn" }].map(story => <a key={story.id} href={`#${story.id}`} aria-label={story.title} aria-current={story.id === moment.chapter ? "step" : undefined} onClick={event => { event.preventDefault(); goTo(story.id); }}><span>{story.title}</span></a>)}
    </nav></div>

    <div className={styles.chapters}>
      {stories.map((story, i) => {
        const line = county && yourCounty(data, county, story.id), picture = KANSAS_STORIES.find(item => item.id === PICTURES[story.id])?.image;
        return <section key={story.id} id={story.id} data-chapter={story.id} className={styles.chapter} data-live={story.id === "now" || undefined}>
          <div className={styles.card}>
            {i === 0 && <><p className={styles.kicker}>The Kansas journey</p><h1>Watch your county become what it is</h1>{picker("journey-county", "Which county should we follow?")}
              <p className={styles.start}><button type="button" className={styles.play} data-play onClick={play}>{playing ? "Pause" : "Play the journey"}</button><span>or scroll at your own pace</span></p></>}
            <p className={styles.when}>{story.when}</p>
            <h2>{story.title}</h2>
            <p>{story.text}</p>
            {line && <p className={styles.own}>{line}</p>}
            {story.id === "now" && <div className={styles.live}>
              {(["weather", "rivers"] as const).map(part => { const feed = part === "weather" ? weather : rivers; return <p key={part} className={styles.own}>
                <b>{part === "weather" ? "Weather" : "Rivers"}</b> {words[part]} {feed.failed && <button type="button" onClick={feed.retry}>Try again</button>}
              </p>; })}
              <p className={styles.small}>Readings can be late or missing, and river flow is provisional. This is not a warning service.</p>
            </div>}
            {picture && <figure className={styles.picture}>{/* eslint-disable-next-line @next/next/no-img-element -- a fixed local file, already sized */}
              <img src={picture.src} width={picture.width} height={picture.height} alt={picture.alt} loading="lazy" />
              <figcaption>{picture.caption} <a href={picture.href}>{picture.credit}</a></figcaption></figure>}
            {story.link && <p className={styles.more}><Link href={story.id === "now" && county ? `/counties/${county.slug}#county-today` : story.link.href} prefetch={false}>{story.link.label} →</Link></p>}
          </div>
        </section>;
      })}
      <section id="yours" data-chapter="yours" className={`${styles.chapter} ${styles.last}`}>
        <div className={styles.card}>
          <p className={styles.when}>Today</p>
          <h2>{county ? `This is ${county.name} now.` : "Now pick your own place."}</h2>
          {county ? <>
            <p>About {number(county.people[1])} people live here. Keep going with the place you followed.</p>
            <ul className={styles.doors}>
              <li><Link href={`/counties/${county.slug}#county-today`} prefetch={false}><b>Today</b>Warnings, weather, rivers and drought right now</Link></li>
              <li><Link href={`/counties/${county.slug}`} prefetch={false}><b>The whole story</b>Everything the site holds about {county.name}</Link></li>
              <li><Link href={`/county-family-tree?county=${county.slug}`} prefetch={false}><b>Family tree</b>The older counties it was made from</Link></li>
              <li><Link href={`/county-poster?county=${county.slug}`} prefetch={false}><b>Poster</b>Print it or save it</Link></li>
            </ul>
          </> : <>
            <p>Choose a county and the journey will follow it from the beginning.</p>
            {picker("journey-county-end", "Which county?")}
            <ul className={styles.doors}>
              <li><Link href="/counties" prefetch={false}><b>All 105 counties</b>History, people, water, farms and storms</Link></li>
              <li><Link href="/kansas-guess" prefetch={false}><b>Kansas Guess</b>One mystery county a day</Link></li>
            </ul>
          </>}
          {send}
          <p className={styles.start}><button type="button" className={styles.play} data-play onClick={play}>Play again{county ? ` with ${county.name}` : ""}</button></p>
        </div>
      </section>
    </div>
  </div>;
}
