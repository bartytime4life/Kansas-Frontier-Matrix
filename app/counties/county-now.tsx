"use client";

// What is happening in this county now: the nearest airport's temperature on the first screen's "Today" line, and any weather
// alert that names the county in a button beside the menu, where it shows from the start and while the opening plays.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { airport } from "../arrive-model";
import type { MetarObservation } from "../aviation-weather";
import { alertsForCounty, type CountyAlert } from "../county-alerts";
import { alertTimes, clockTime, nearestObservation, shortTime } from "../county-today";
import { SURFACE_OBS_API_PATH, toF, validSurfaceEnvelope } from "../surface-obs";
import { useFeed } from "../today/use-feed";
import styles from "./arrival.module.css";

const MINUTE = 60_000, PLACE = "county-warning";
/** Where the warning goes: empty, and no space taken, when no alert names the county. Screen readers hear it when it fills. */
export const CountyWarningPlace = () => <div id={PLACE} className={styles.warningPlace} role="status" />;

function Warning({ alerts, fips, now, old }: { alerts: readonly CountyAlert[]; fips: string; now: number; old: boolean }) {
  const [first] = alerts, others = new Set(alerts.map(alert => alert.event)).size - 1, { starts, until } = alertTimes(first, fips, now, shortTime);
  const when = old ? "when last checked" : starts ? `starts ${starts}` : until ? `until ${until}` : "no end time given";
  // On a phone the county's name stands under the button. With large or wide letters the button grows, and the name moves down.
  const button = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const link = button.current, page = document.getElementById("county-arrival"); if (!link || !page) return;
    const watch = new ResizeObserver(() => page.style.setProperty("--warning-end", `${Math.ceil(link.getBoundingClientRect().bottom - page.getBoundingClientRect().top)}px`));
    watch.observe(link); return () => { watch.disconnect(); page.style.removeProperty("--warning-end"); };
  }, []);
  return <a ref={button} className={styles.warning} href="#county-today" data-severe={first.severity === "Extreme" || first.severity === "Severe"}>
    <strong>{first.event}</strong>
    <span>{others > 0 && `+${others} more, `}{when}</span>
  </a>;
}

const isWeather = (value: unknown): value is { records: MetarObservation[] } => validSurfaceEnvelope(value);
const isAlerts = (value: unknown): value is { countyAlerts: CountyAlert[] } => Array.isArray((value as { countyAlerts?: unknown } | null)?.countyAlerts);

export function CountyNow({ fips, name, center }: { fips: string; name: string; center: readonly [number, number] }) {
  // The feeds wait until the page itself has arrived, so they never slow the first picture.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now()), start = () => setTimeout(tick, 0);
    if (document.readyState === "complete") start(); else addEventListener("load", start, { once: true });
    const timer = setInterval(tick, MINUTE); return () => { removeEventListener("load", start); clearInterval(timer); };
  }, []);
  const weather = useFeed(now ? SURFACE_OBS_API_PATH : null, isWeather, 5 * MINUTE), alerts = useFeed(now ? "/api/live-context?feed=nws-alerts" : null, isAlerts, 2 * MINUTE);
  const near = weather.data ? nearestObservation(weather.data.records, center) : null, named = alerts.data && now ? alertsForCounty(alerts.data.countyAlerts, fips, now) : [];
  const air = near && now ? <><strong>{Math.round(toF(near.record.tempC!))}°F</strong> at {airport(near.record)}, {clockTime(near.record.observedAt, fips, now)}.</>
    : weather.data ? "No airport near enough has reported a temperature." : weather.failed ? "The latest temperature isn’t available right now." : "Getting the latest temperature.";
  // An alert from an earlier answer is still worth knowing, but only a fresh answer can say that there is none.
  const warned = named.length ? "" : alerts.failed ? "Weather alerts aren’t available right now." : alerts.data ? "No weather alert names this county." : "";
  const place = named.length ? document.getElementById(PLACE) : null;
  return <>
    <p className={styles.now} data-end role="status" aria-label={`Today in ${name}`}><b>Today</b> <span>{air} {warned}</span> <a href="#county-today">More about today</a></p>
    {place && now && createPortal(<Warning alerts={named} fips={fips} now={now} old={alerts.failed} />, place)}
  </>;
}
