"use client";

// What is happening in this county now: the nearest airport's temperature and any weather alert that names the county.
import Link from "next/link";
import { useEffect, useState } from "react";
import { airport } from "../arrive-model";
import type { MetarObservation } from "../aviation-weather";
import { alertsForCounty, type CountyAlert } from "../county-alerts";
import { clockTime, nearestObservation } from "../county-today";
import { SURFACE_OBS_API_PATH, toF, validSurfaceEnvelope } from "../surface-obs";
import { useFeed } from "../today/use-feed";
import styles from "./arrival.module.css";

const MINUTE = 60_000;
const isWeather = (value: unknown): value is { records: MetarObservation[] } => validSurfaceEnvelope(value);
const isAlerts = (value: unknown): value is { countyAlerts: CountyAlert[] } => Array.isArray((value as { countyAlerts?: unknown } | null)?.countyAlerts);

export function CountyNow({ fips, name, slug, center }: { fips: string; name: string; slug: string; center: readonly [number, number] }) {
  // The feeds wait until the page itself has arrived, so they never slow the first picture.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now()), start = () => setTimeout(tick, 0);
    if (document.readyState === "complete") start(); else addEventListener("load", start, { once: true });
    const timer = setInterval(tick, MINUTE); return () => { removeEventListener("load", start); clearInterval(timer); };
  }, []);
  const weather = useFeed(now ? SURFACE_OBS_API_PATH : null, isWeather, 5 * MINUTE), alerts = useFeed(now ? "/api/live-context?feed=nws-alerts" : null, isAlerts, 2 * MINUTE);
  const near = weather.data ? nearestObservation(weather.data.records, center) : null, named = alerts.data && now ? [...new Set(alertsForCounty(alerts.data.countyAlerts, fips, now).map(alert => alert.event))] : [];
  const air = near && now ? <><strong>{Math.round(toF(near.record.tempC!))}°F</strong> at {airport(near.record)}, {clockTime(near.record.observedAt, fips, now)}.</>
    : weather.data ? "No airport near enough has reported a temperature." : weather.failed ? "The latest temperature isn’t available right now." : "Getting the latest temperature.";
  // An alert from an earlier answer is still worth knowing, but only a fresh answer can say that there is none.
  const events = `${named.slice(0, 2).join(", ")}${named.length > 2 ? ` and ${named.length - 2} more` : ""}`;
  const warned = alerts.data && named.length ? <strong>{alerts.failed ? "In force when last checked" : "In force"}: {events}.</strong>
    : alerts.failed ? "Weather alerts aren’t available right now." : alerts.data ? "No weather alert names this county." : "";
  return <p className={styles.now} data-end role="status" aria-label={`Today in ${name}`}><b>Today</b> <span>{air} {warned}</span> <Link href={`/today?county=${slug}`}>More about today</Link></p>;
}
