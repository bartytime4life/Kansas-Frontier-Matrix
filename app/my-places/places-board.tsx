"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import type { FeatureCollection } from "geojson";
import type { MetarObservation } from "../aviation-weather";
import { alertsForCounty, type CountyAlert } from "../county-alerts";
import { clockTime, countyDrought, droughtSentence, flowWords, gaugeReadings, miles, nearestObservation, weatherWords } from "../county-today";
import { usdmDateLabel, type DroughtMap } from "../drought-monitor";
import { dropPlace, isKept, keepPlace, MAP_VIEWS_HREF, mapViewNames, MAX_KEPT, movePlace, NO_PLACES, type PlaceKind } from "../my-places";
import { SURFACE_OBS_API_PATH, toF, validSurfaceEnvelope } from "../surface-obs";
import { useFeed, type FeedState } from "../today/use-feed";
import explore from "../explore/explore.module.css";
import styles from "./my-places.module.css";
import { changePlaces, usePlaces, usePlacesUnsaved, useSavedMapViews } from "./use-places";

export type KeepableCounty = Readonly<{ slug: string; name: string; fips: string; center: readonly [number, number]; path: string }>;
/** A USGS gauge listed as reporting flow, and the county it stands in. */
export type KeepableRiver = Readonly<{ site: string; name: string; fips: string }>;

type AlertAnswer = { retrievedAt: string; countyAlerts: CountyAlert[] };
type FeedAnswer = { retrievedAt: string; data: FeatureCollection };
type WeatherAnswer = { retrievedAt: string; records: MetarObservation[] };
const row = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isAlerts = (value: unknown): value is AlertAnswer => row(value) && typeof value.retrievedAt === "string" && Array.isArray(value.countyAlerts);
const isFeed = (value: unknown): value is FeedAnswer => row(value) && typeof value.retrievedAt === "string" && row(value.data) && Array.isArray(value.data.features);
const isDrought = (value: unknown): value is DroughtMap => row(value) && typeof value.date === "string" && row(value.data) && Array.isArray(value.data.features);
const isWeather = (value: unknown): value is WeatherAnswer => validSurfaceEnvelope(value);
const MINUTE = 60_000, HOUR = 60 * MINUTE;

/** One line of a card. A source that did not answer says so, and never reads as good news. */
function Line<T>({ label, feed, children }: { label: string; feed: FeedState<T>; children: (data: T) => ReactNode }) {
  return <div className={styles.line}>
    <dt>{label}</dt>
    <dd>{feed.data !== null ? <>{children(feed.data)}{feed.failed && <small>The latest refresh failed. This is the last answer received.</small>}</>
      : feed.failed ? <>This source did not answer. <button type="button" onClick={feed.retry}>Try again</button></> : "Reading…"}</dd>
  </div>;
}

function AlertLine({ data, county, now }: { data: AlertAnswer; county: KeepableCounty; now: number }) {
  const alerts = alertsForCounty(data.countyAlerts, county.fips, now);
  return <>{alerts.length ? <ul className={styles.alerts}>{alerts.map(alert => {
    const until = alert.ends ?? alert.expires;
    return <li key={alert.id} data-severity={alert.severity ?? "Unknown"}><strong>{alert.event}</strong>{until && ` until ${clockTime(until, county.fips, now)}`}</li>;
  })}</ul> : "No active alert names this county."}<small>Checked {clockTime(data.retrievedAt, county.fips, now)}</small></>;
}

function WeatherLine({ data, county, now }: { data: WeatherAnswer; county: KeepableCounty; now: number }) {
  const nearest = nearestObservation(data.records, county.center);
  if (!nearest) return "No airport station nearby has reported in the past 90 minutes.";
  const { record, km } = nearest, words = weatherWords(record.weather);
  return <><strong>{Math.round(toF(record.tempC!))}°F</strong>{words && `, ${words}`}
    <small>{record.name?.replace(/,.*$/, "") ?? record.station}, {miles(km)} from the middle of the county, at {clockTime(record.observedAt, county.fips, now)}</small></>;
}

function DroughtLine({ map, outlines, fips }: { map: DroughtMap; outlines: FeatureCollection; fips: string }) {
  const reading = useMemo(() => countyDrought(map, outlines, fips), [map, outlines, fips]);
  return reading ? <>{droughtSentence(reading)}<small>Map for {usdmDateLabel(map.date)}</small></> : "The county outline is missing, so its share cannot be measured.";
}

function Tools({ kind, id, name, first, last, onMove, onDrop }: { kind: PlaceKind; id: string; name: string; first: boolean; last: boolean; onMove: (step: -1 | 1) => void; onDrop: () => void }) {
  return <div className={styles.tools}>
    <button type="button" data-move={`${kind}:${id}:-1`} disabled={first} aria-label={`Move ${name} earlier`} onClick={() => onMove(-1)}>↑</button>
    <button type="button" data-move={`${kind}:${id}:1`} disabled={last} aria-label={`Move ${name} later`} onClick={() => onMove(1)}>↓</button>
    <button type="button" aria-label={`Remove ${name}`} onClick={onDrop}>Remove</button>
  </div>;
}

function Adder({ label, full, kind, onAdd, children }: { label: string; full: boolean; kind: PlaceKind; onAdd: (id: string) => void; children: ReactNode }) {
  const [value, setValue] = useState("");
  const submit = (event: FormEvent) => { event.preventDefault(); if (value) { onAdd(value); setValue(""); } };
  return <form className={styles.adder} onSubmit={submit}>
    <label>{label}<select value={value} disabled={full} onChange={event => setValue(event.target.value)}><option value="">{full ? `Full: ${MAX_KEPT} ${kind} kept` : "Choose one"}</option>{children}</select></label>
    <button type="submit" disabled={full || !value}>Keep</button>
  </form>;
}

export function PlacesBoard({ counties, rivers, map }: { counties: readonly KeepableCounty[]; rivers: readonly KeepableRiver[]; map: { width: number; height: number } }) {
  const known = usePlaces(), unsaved = usePlacesUnsaved(), rawViews = useSavedMapViews();
  const places = known ?? NO_PLACES, views = useMemo(() => mapViewNames(rawViews ?? null), [rawViews]);
  const [now, setNow] = useState(() => Date.now());
  const [removed, setRemoved] = useState<{ kind: PlaceKind; id: string; index: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [moved, setMoved] = useState<{ key: string; step: -1 | 1 | 0 } | null>(null);
  const undo = useRef<HTMLButtonElement>(null), heading = useRef<HTMLHeadingElement>(null);
  const anyCounty = places.counties.length > 0, anyRiver = places.rivers.length > 0;
  const alerts = useFeed(anyCounty ? "/api/live-context?feed=nws-alerts" : null, isAlerts, 2 * MINUTE);
  const weather = useFeed(anyCounty ? SURFACE_OBS_API_PATH : null, isWeather, 5 * MINUTE);
  const droughtMap = useFeed(anyCounty ? "/api/drought-monitor" : null, isDrought, 6 * HOUR);
  const outlines = useFeed(anyCounty ? "/api/live-context?feed=census-counties" : null, isFeed);
  const flow = useFeed(anyRiver ? "/api/live-context?feed=usgs-streamflow" : null, isFeed, 15 * MINUTE);
  const drought: FeedState<{ map: DroughtMap; outlines: FeatureCollection }> = {
    data: droughtMap.data && outlines.data ? { map: droughtMap.data, outlines: outlines.data.data } : null,
    failed: droughtMap.failed || outlines.failed, loading: droughtMap.loading || outlines.loading,
    retry: () => { if (droughtMap.failed) droughtMap.retry(); if (outlines.failed) outlines.retry(); },
  };
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(timer); }, []);
  // Removing a card removes the button that was pressed, so the keyboard goes to Undo. A moved card keeps the keyboard on its own buttons, and a restored one takes it back.
  useEffect(() => { if (removed) undo.current?.focus({ preventScroll: true }); }, [removed]);
  useEffect(() => {
    if (!moved) return;
    const button = (step: number) => document.querySelector<HTMLButtonElement>(`[data-move="${moved.key}:${step}"]:not(:disabled)`);
    (moved.step ? button(moved.step) ?? button(-moved.step) : document.querySelector<HTMLElement>(`[data-card="${moved.key}"] h3 a`))?.focus();
  }, [moved]);

  const nameOf = (kind: PlaceKind, id: string) => kind === "counties" ? counties.find(entry => entry.fips === id)?.name ?? `County ${id}` : rivers.find(entry => entry.site === id)?.name ?? `Gauge ${id}`;
  const add = (kind: PlaceKind, id: string) => {
    setRemoved(null);
    setNotice(changePlaces(now => keepPlace(now, kind, id)) ? `${nameOf(kind, id)} is in My places.` : `My places holds ${MAX_KEPT} ${kind}. Remove one before adding another.`);
  };
  const drop = (kind: PlaceKind, id: string) => {
    const index = places[kind].indexOf(id);
    changePlaces(now => dropPlace(now, kind, id));
    setNotice(`${nameOf(kind, id)} was removed.`); setRemoved({ kind, id, index });
  };
  const putBack = () => {
    if (!removed) return;
    const { kind, id, index } = removed;
    setNotice(changePlaces(now => keepPlace(now, kind, id, index)) ? `${nameOf(kind, id)} is back.` : `My places already holds ${MAX_KEPT} ${kind}.`);
    setRemoved(null); setMoved({ key: `${kind}:${id}`, step: 0 });
  };
  const dismiss = () => { setNotice(""); setRemoved(null); heading.current?.focus({ preventScroll: true }); };
  const move = (kind: PlaceKind, id: string, step: -1 | 1) => { setRemoved(null); setNotice(""); changePlaces(now => movePlace(now, kind, id, step)); setMoved({ key: `${kind}:${id}`, step }); };
  const tools = (kind: PlaceKind, id: string, index: number) => <Tools kind={kind} id={id} name={nameOf(kind, id)} first={index === 0} last={index === places[kind].length - 1} onMove={step => move(kind, id, step)} onDrop={() => drop(kind, id)} />;
  const countyOf = (fips: string) => counties.find(entry => entry.fips === fips);

  return <>
    <article className={explore.article}>
      <h1 ref={heading} tabIndex={-1} className={styles.title}>My places</h1>
      <p className={styles.lede}>{known === undefined ? "Loading your places…" : anyCounty || anyRiver ? "The counties and rivers you keep, with their latest readings." : "Keep a few counties and rivers here to see their latest readings together. Pick a county on the map, or use the lists below."}</p>
      {unsaved && <p className={explore.caution}>This browser is not saving your list, so it lasts only until this page is closed or reloaded.</p>}
    </article>
    <div className={styles.status} data-shown={notice !== ""}><p role="status">{notice}</p>{removed && <button ref={undo} type="button" onClick={putBack}>Undo</button>}{notice && <button type="button" aria-label="Dismiss" onClick={dismiss}>×</button>}</div>

    {anyCounty && <section className={styles.section} aria-labelledby="my-counties">
      <h2 id="my-counties">Counties</h2>
      <ul className={styles.grid}>{places.counties.map((fips, index) => {
        const county = countyOf(fips);
        return <li key={fips} className={styles.card} data-card={`counties:${fips}`}>
          <h3>{county ? <Link href={`/counties/${county.slug}#county-today`}>{county.name}</Link> : nameOf("counties", fips)}</h3>
          {county ? <><dl>
            <Line label="Alerts" feed={alerts}>{data => <AlertLine data={data} county={county} now={now} />}</Line>
            <Line label="Weather" feed={weather}>{data => <WeatherLine data={data} county={county} now={now} />}</Line>
            <Line label="Drought" feed={drought}>{data => <DroughtLine {...data} fips={fips} />}</Line>
          </dl>
          <p><Link href={`/counties/${county.slug}#county-today`}>Everything today</Link> · <Link href={`/counties/${county.slug}`}>History and records</Link></p></> : <p>This county is not listed.</p>}
          {tools("counties", fips, index)}
        </li>;
      })}</ul>
    </section>}

    {anyRiver && <section className={styles.section} aria-labelledby="my-rivers">
      <h2 id="my-rivers">Rivers</h2>
      <ul className={styles.grid}>{places.rivers.map((site, index) => {
        const river = rivers.find(entry => entry.site === site), county = river && countyOf(river.fips);
        return <li key={site} className={styles.card} data-card={`rivers:${site}`}>
          <h3><a href={`https://waterdata.usgs.gov/monitoring-location/USGS-${site}/`}>{nameOf("rivers", site)}</a></h3>
          {river && county ? <><dl><Line label="Flow" feed={flow}>{data => {
            const [reading] = gaugeReadings([[site, river.name]], data.data);
            return <><strong>{reading.value === null ? reading.note : flowWords(reading.value)}</strong>{reading.observedAt && <small>{clockTime(reading.observedAt, county.fips, now)}, provisional</small>}</>;
          }}</Line></dl>
          <p><Link href={`/counties/${county.slug}#county-water`}>Gauges in {county.name}</Link></p></> : <p>This gauge is no longer listed as reporting flow.</p>}
          {tools("rivers", site, index)}
        </li>;
      })}</ul>
    </section>}

    <article className={explore.article}>
      <h2>Add a place</h2>
      <div className={styles.adders}>
        <div>
          <Adder label="County" kind="counties" full={places.counties.length >= MAX_KEPT} onAdd={id => add("counties", id)}>
            {counties.filter(county => !isKept(places, "counties", county.fips)).map(county => <option key={county.fips} value={county.fips}>{county.name}</option>)}
          </Adder>
          <Adder label="River gauge, by county" kind="rivers" full={places.rivers.length >= MAX_KEPT} onAdd={id => add("rivers", id)}>
            {counties.map(county => {
              const here = rivers.filter(river => river.fips === county.fips && !isKept(places, "rivers", river.site));
              return here.length > 0 && <optgroup key={county.fips} label={county.name}>{here.map(river => <option key={river.site} value={river.site}>{river.name}</option>)}</optgroup>;
            })}
          </Adder>
          <p>Up to {MAX_KEPT} counties and {MAX_KEPT} river gauges. <Link href="/counties">County pages</Link> have Keep buttons too.</p>
          {known && !places.counties.length && !places.rivers.length && <p className={styles.start}>Nothing is kept yet. <button type="button" className={styles.example} onClick={() => add("counties", "20173")}>Start with Sedgwick County</button></p>}
        </div>
        <svg className={styles.map} viewBox={`0 0 ${map.width} ${map.height}`} aria-hidden="true">
          {counties.map(county => <path key={county.fips} d={county.path} data-kept={isKept(places, "counties", county.fips)}
            onClick={() => { if (known) { if (isKept(places, "counties", county.fips)) drop("counties", county.fips); else add("counties", county.fips); } }}><title>{county.name}</title></path>)}
        </svg>
      </div>
      <h2>Saved map views</h2>
      {views.length > 0 ? <><p>Views you saved on the Kansas map. Open the map&rsquo;s Places panel to go to one.</p><ul>{views.map((name, index) => <li key={index}>{name}</li>)}</ul></>
        : <p>You can also save a map view, with its layers and dates, in the map&rsquo;s Places panel.</p>}
      <p><Link href={MAP_VIEWS_HREF}>Open Places on the map →</Link></p>
    </article>
  </>;
}
