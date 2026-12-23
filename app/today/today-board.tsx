"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import type { FeatureCollection } from "geojson";
import type { MetarObservation } from "../aviation-weather";
import { alertInForce, alertsForCounty, WHOLE_STATE, type CountyAlert } from "../county-alerts";
import {
  clockTime, countyDrought, countySmoke, droughtBands, droughtSentence, flowWords, gaugeReadings, miles, namedCounties, nearestObservation, share, weatherWords,
  type TodayCounty,
} from "../county-today";
import { usdmDateLabel, type DroughtMap } from "../drought-monitor";
import { FROST_API_PATH, validFrostDates, type FrostDates } from "../frost-dates";
import { GDD_API_PATH, validDegreeDays, type DegreeDaysReading } from "../growing-degree-days";
import { RAIN_NORMAL_API_PATH, validRainNormal, type RainNormalReading } from "../rain-normal";
import { heatIndexF, relativeHumidity, skyCover, SURFACE_OBS_API_PATH, toF, validSurfaceEnvelope, windChillF } from "../surface-obs";
import { KeepButton } from "../my-places/keep-button";
import { KeptCounties } from "../my-places/kept-counties";
import explore from "../explore/explore.module.css";
import styles from "./today.module.css";
import { useFeed, type FeedState } from "./use-feed";

type FeedAnswer = { retrievedAt: string; data: FeatureCollection };
type AlertAnswer = { retrievedAt: string; countyAlerts: CountyAlert[] };
type SmokeAnswer = FeedAnswer & { smokeCoverage?: { missingDays?: string[] } };
type WeatherAnswer = { retrievedAt: string; records: MetarObservation[] };

const row = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isFeed = (value: unknown): value is FeedAnswer => row(value) && typeof value.retrievedAt === "string" && row(value.data) && Array.isArray(value.data.features);
const isAlerts = (value: unknown): value is AlertAnswer => row(value) && typeof value.retrievedAt === "string" && Array.isArray(value.countyAlerts);
const isDrought = (value: unknown): value is DroughtMap => row(value) && typeof value.date === "string" && row(value.data) && Array.isArray(value.data.features);
const isWeather = (value: unknown): value is WeatherAnswer => validSurfaceEnvelope(value);

const MINUTE = 60_000, HOUR = 60 * MINUTE;
const COMPASS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
const SKY: Record<string, string> = { clear: "clear sky", few: "a few clouds", scattered: "scattered clouds", broken: "mostly cloudy", overcast: "overcast", obscured: "sky hidden" };
const mph = (knots: number) => Math.round(knots * 1.150779);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDay = (date: string) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`;
const GAUGES_SHOWN = 3;
/** The Mesonet lists its stations in capitals. */
const stationName = (name: string) => name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s/-])[a-z]/g, letter => letter.toUpperCase()) : name;

function Card<T>({ title, feed, wide, children }: { title: string; feed: FeedState<T>; wide?: boolean; children: (data: T) => ReactNode }) {
  return <section className={wide ? `${styles.card} ${styles.wide}` : styles.card} aria-label={title} aria-busy={feed.loading}>
    <h2>{title}</h2>
    {feed.data !== null ? children(feed.data) : feed.failed
      ? <><p>This source did not answer, so nothing is shown. That does not mean there is nothing to report.</p><button type="button" onClick={feed.retry}>Try again</button></>
      : <p className={styles.waiting}>Reading…</p>}
    {feed.data !== null && feed.failed && <p className={styles.note}>The latest refresh failed. This is the last answer received.</p>}
  </section>;
}

function Alerts({ data, county, now }: { data: AlertAnswer; county: TodayCounty; now: number }) {
  const alerts = alertsForCounty(data.countyAlerts, county.fips, now), checked = clockTime(data.retrievedAt, county.fips, now);
  const unplaced = data.countyAlerts.filter(alert => alertInForce(alert, now) && !alert.counties.length).length;
  return <>
    {alerts.length ? <ul className={styles.alerts}>{alerts.map(alert => {
      const until = alert.ends ?? alert.expires;
      const starts = alert.onset && Date.parse(alert.onset) > now ? `Starts ${clockTime(alert.onset, county.fips, now)}. ` : "";
      return <li key={alert.id} data-severity={alert.severity ?? "Unknown"}><strong>{alert.event}</strong><span>{starts}{until ? `Until ${clockTime(until, county.fips, now)}.` : "No end time given."}{alert.senderName && ` ${alert.senderName}.`}</span></li>;
    })}</ul> : <p className={styles.lead}>No active alert names {county.name}.</p>}
    <p className={styles.note}>Checked {checked}.{unplaced > 0 && ` ${unplaced} more Kansas ${unplaced === 1 ? "alert does" : "alerts do"} not say which counties.`} <a href={`https://forecast.weather.gov/MapClick.php?lat=${county.center[1]}&lon=${county.center[0]}`}>Full alerts and forecast at weather.gov</a></p>
  </>;
}

function Weather({ data, county, now }: { data: WeatherAnswer; county: TodayCounty; now: number }) {
  const nearest = nearestObservation(data.records, county.center);
  if (!nearest) return <p>No airport station near {county.name} has reported in the past 90 minutes.</p>;
  const { record, km } = nearest, temperature = toF(record.tempC!);
  const humidity = record.dewpointC === null ? null : relativeHumidity(record.tempC!, record.dewpointC);
  const felt = record.windKt !== null && windChillF(temperature, record.windKt) !== null ? windChillF(temperature, record.windKt) : humidity === null ? null : heatIndexF(temperature, humidity);
  const wind = record.windKt === null ? "Wind not reported" : record.windKt === 0 ? "Calm"
    : `Wind ${record.windVariable || record.windDirDeg === null ? "variable" : `from the ${COMPASS[Math.round(record.windDirDeg / 45) % 8]}`} at ${mph(record.windKt)} mph${record.gustKt ? `, gusts to ${mph(record.gustKt)}` : ""}`;
  const sky = [weatherWords(record.weather), SKY[skyCover(record)]].filter(Boolean).join(", ");
  return <>
    <p className={styles.big}>{Math.round(temperature)}°F</p>
    {felt !== null && Math.abs(felt - temperature) >= 1 && <p>Feels like {Math.round(felt)}°F</p>}
    {sky && <p>{sky[0].toUpperCase() + sky.slice(1)}</p>}
    <p>{wind}{humidity !== null && `. Humidity ${Math.round(humidity)}%`}</p>
    <p className={styles.note}>{record.name?.replace(/,.*$/, "") ?? record.station} ({record.station}), {miles(km)} from the middle of the county, at {clockTime(record.observedAt, county.fips, now)}.</p>
  </>;
}

function Rivers({ data, county, now }: { data: FeedAnswer; county: TodayCounty; now: number }) {
  if (!county.gauges.length) return <p>No USGS gauge in {county.name} is listed as reporting flow.</p>;
  const readings = gaugeReadings(county.gauges, data.data);
  const list = (items: typeof readings) => <ul className={styles.gauges}>{items.map(gauge => <li key={gauge.site}>
    <a href={`https://waterdata.usgs.gov/monitoring-location/USGS-${gauge.site}/`}>{gauge.name}</a>
    <strong>{gauge.value === null ? gauge.note : flowWords(gauge.value)}</strong>
    {gauge.observedAt && <span>{clockTime(gauge.observedAt, county.fips, now)}</span>}
    <KeepButton kind="rivers" id={gauge.site} name={gauge.name} compact />
  </li>)}</ul>;
  return <>
    {list(readings.slice(0, GAUGES_SHOWN))}
    {readings.length > GAUGES_SHOWN && <details><summary>Show {readings.length - GAUGES_SHOWN} more {readings.length - GAUGES_SHOWN === 1 ? "gauge" : "gauges"}</summary>{list(readings.slice(GAUGES_SHOWN))}</details>}
    <p className={styles.note}>Provisional flow, not a flood forecast. <Link href={`/counties/${county.slug}#county-rivers`}>Flow in past years</Link></p>
  </>;
}

function Drought({ map, outlines, county }: { map: DroughtMap; outlines: FeatureCollection; county: TodayCounty }) {
  const reading = countyDrought(map, outlines, county.fips);
  if (!reading) return <p>The county outline is missing, so its share cannot be measured.</p>;
  const bands = droughtBands(reading);
  return <>
    <p className={styles.lead}>{droughtSentence(reading)}</p>
    <div className={styles.bands} aria-hidden="true">{bands.map(band => <i key={band.id} style={{ width: `${band.share}%`, background: band.color }} />)}</div>
    <ul className={styles.key}>{bands.map(band => <li key={band.id}><i style={{ background: band.color }} aria-hidden="true" />{band.name} {share(band.share)}</li>)}</ul>
    <p className={styles.note}>Map for {usdmDateLabel(map.date)}. A new one comes out each Thursday.</p>
  </>;
}

function Smoke({ data, outlines, county, now }: { data: SmokeAnswer; outlines: FeatureCollection; county: TodayCounty; now: number }) {
  const smoke = countySmoke(data.data, outlines, county.fips), missing = data.smokeCoverage?.missingDays ?? [];
  const density = smoke && (smoke.density === "NA" ? "Smoke of unstated density" : `${smoke.density} smoke`);
  return <>
    <p className={styles.lead}>{smoke ? `${density} was drawn over ${smoke.percent >= 99.95 ? "all" : share(smoke.percent)} of the county in the past 24 hours.` : "No smoke was drawn over the county in the past 24 hours."}</p>
    <p className={styles.note}>Checked {clockTime(data.retrievedAt, county.fips, now)}.{missing.length > 0 && ` NOAA's file for ${missing.map(longDay).join(" and ")} (UTC) is not available yet.`} Seen from satellites, so clouds and night can hide smoke. It does not say how smoky the air is at the ground.</p>
  </>;
}

function Frost({ data, year }: { data: FrostDates; year: number }) {
  if (data.state !== "ready" || !data.station) return <p>No airport station near enough has daily lows for {year}.</p>;
  return <>
    <dl className={styles.dates}>
      <div><dt>Last spring freeze</dt><dd>{!data.springKnown ? "Not certain, days are missing" : data.lastSpring ? longDay(data.lastSpring) : "None recorded"}</dd></div>
      <div><dt>First fall freeze</dt><dd>{!data.fallKnown ? "Not certain, days are missing" : data.firstFall ? longDay(data.firstFall) : "None yet"}</dd></div>
      {data.frostFreeDays !== null && <div><dt>Days between</dt><dd>{data.frostFreeDays}</dd></div>}
    </dl>
    <p className={styles.note}>Lows of 32°F or colder in {year} at {stationName(data.station.name)} airport, {miles(data.station.km)} from the middle of the county.</p>
  </>;
}

function Rain({ data, year, point }: { data: DegreeDaysReading; year: number; point: readonly [number, number] }) {
  const [asked, setAsked] = useState(false);
  const [lon, lat] = point;
  const accept = useCallback((value: unknown): value is RainNormalReading => validRainNormal(value, lon, lat, year), [lon, lat, year]);
  const normal = useFeed(asked ? RAIN_NORMAL_API_PATH(lon, lat, year) : null, accept);
  if (data.state !== "ready" || !data.station || typeof data.rainInches !== "number") return <p>No airport station near enough has daily rain for {year}.</p>;
  const usual = normal.data?.normal, percent = normal.data?.percentOfNormal ?? null;
  return <>
    <p className={styles.big}>{data.rainDaysMissing ? "At least " : ""}{data.rainInches.toFixed(2)} in</p>
    <p>Rain from April 1 {data.daysPending ? "so far" : "to October 31"}, {year}.{data.rainDaysMissing ? ` ${data.rainDaysMissing} of ${214 - (data.daysPending ?? 0)} days have no reading, so the real total may be higher.` : ""}</p>
    {!asked ? <button type="button" onClick={() => setAsked(true)}>Compare with earlier years</button>
      : normal.loading ? <p role="status">Reading ten earlier seasons. This can take a minute.</p>
      : normal.failed ? <><p role="status">The earlier seasons could not be read.</p><button type="button" onClick={normal.retry}>Try again</button></>
      : <p role="status">{usual?.average == null ? "Too few earlier seasons are complete to give an average." : `The April to October average of ${usual.years} earlier years is ${usual.average.toFixed(2)} in.${percent === null ? " This season has days missing or still to come, so it is not compared." : ` This season had ${percent}% of that.`}`}</p>}
    <p className={styles.note}>Measured at {stationName(data.station.name)} airport, {miles(data.station.km)} from the middle of the county. Includes melted snow.</p>
  </>;
}

/** Two feeds shown as one card: ready when both are, failed when either is. */
function both<A, B>(a: FeedState<A>, b: FeedState<B>): FeedState<{ a: A; b: B }> {
  return { data: a.data !== null && b.data !== null ? { a: a.data, b: b.data } : null, failed: a.failed || b.failed, loading: a.loading || b.loading,
    retry: () => { if (a.failed) a.retry(); if (b.failed) b.retry(); } };
}

function Readings({ county, year, alerts, now }: { county: TodayCounty; year: number; alerts: FeedState<AlertAnswer>; now: number }) {
  const point = [Number(county.center[0].toFixed(5)), Number(county.center[1].toFixed(5))] as const, [lon, lat] = point;
  const weather = useFeed(SURFACE_OBS_API_PATH, isWeather, 5 * MINUTE);
  const flow = useFeed("/api/live-context?feed=usgs-streamflow", isFeed, 15 * MINUTE);
  const drought = useFeed("/api/drought-monitor", isDrought, 6 * HOUR);
  const smoke = useFeed<SmokeAnswer>("/api/live-context?feed=noaa-hms-smoke", isFeed, 30 * MINUTE);
  const outlines = useFeed("/api/live-context?feed=census-counties", isFeed);
  const acceptFrost = useCallback((value: unknown): value is FrostDates => validFrostDates(value, lon, lat, year), [lon, lat, year]);
  const acceptRain = useCallback((value: unknown): value is DegreeDaysReading => validDegreeDays(value, lon, lat, year), [lon, lat, year]);
  const frost = useFeed(FROST_API_PATH(lon, lat, year), acceptFrost), rain = useFeed(GDD_API_PATH(lon, lat, year), acceptRain);
  return <div className={styles.grid}>
    <Card title="Weather alerts" feed={alerts} wide>{data => <Alerts data={data} county={county} now={now} />}</Card>
    <Card title="Weather now" feed={weather}>{data => <Weather data={data} county={county} now={now} />}</Card>
    <Card title="Rivers" feed={flow}>{data => <Rivers data={data} county={county} now={now} />}</Card>
    <Card title="Drought" feed={both(drought, outlines)}>{({ a, b }) => <Drought map={a} outlines={b.data} county={county} />}</Card>
    <Card title="Smoke" feed={both(smoke, outlines)}>{({ a, b }) => <Smoke data={a} outlines={b.data} county={county} now={now} />}</Card>
    <Card title={`Frost, ${year}`} feed={frost}>{data => <Frost data={data} year={year} />}</Card>
    <Card title={`Season rain, ${year}`} feed={rain}>{data => <Rain key={county.fips} data={data} year={year} point={point} />}</Card>
  </div>;
}

export function TodayBoard({ counties, initial, year, map }: { counties: readonly TodayCounty[]; initial: string | null; year: number; map: { width: number; height: number } }) {
  const [slug, setSlug] = useState(initial);
  // The clock moves once a minute so an alert that has ended drops off between refreshes.
  const [now, setNow] = useState(() => Date.now());
  const alerts = useFeed("/api/live-context?feed=nws-alerts", isAlerts, 2 * MINUTE);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    const back = () => setSlug(new URLSearchParams(location.search).get("county"));
    window.addEventListener("popstate", back);
    return () => { clearInterval(timer); window.removeEventListener("popstate", back); };
  }, []);
  const county = counties.find(entry => entry.slug === slug) ?? null;
  const pick = (next: string) => {
    if (!next || next === slug) return;
    setSlug(next);
    window.history.pushState(null, "", `/today?county=${next}`);
  };
  const named = namedCounties((alerts.data?.countyAlerts ?? []).filter(alert => alertInForce(alert, now)));
  const shaded = (fips: string) => named.has(fips) || named.has(WHOLE_STATE);
  return <>
    <article className={explore.article}>
      <h1>{county ? `Today in ${county.name}` : "Today in my county"}</h1>
      <KeptCounties counties={counties} current={slug} onPick={pick} />
      <div className={styles.top}>
        <div>
          <label className={styles.pick}>County
            <select value={county?.slug ?? ""} onChange={event => pick(event.target.value)}>
              <option value="" disabled>Choose a county</option>
              {counties.map(entry => <option key={entry.slug} value={entry.slug}>{entry.name}</option>)}
            </select>
          </label>
          {county ? <><p><KeepButton kind="counties" id={county.fips} name={county.name} /></p><p><Link href={`/counties/${county.slug}`}>Its history and records →</Link></p></>
            : <p>Choose a county from the list or the map to see its alerts, weather, rivers, drought, smoke, frost and rain.</p>}
        </div>
        <figure className={styles.map}>
          <svg viewBox={`0 0 ${map.width} ${map.height}`} aria-hidden="true">
            {counties.map(entry => <path key={entry.fips} d={entry.path} className={shaded(entry.fips) ? styles.named : styles.county} onClick={() => pick(entry.slug)}><title>{entry.name}</title></path>)}
            {county && <path d={county.path} className={styles.here} />}
          </svg>
          <figcaption>{alerts.data ? named.size ? <><i aria-hidden="true" />Named in an active weather alert</> : "No active alert names a Kansas county" : alerts.failed ? "Alerts could not be read" : "Reading alerts…"}</figcaption>
        </figure>
      </div>
    </article>
    {county && <Readings county={county} year={year} alerts={alerts} now={now} />}
  </>;
}
