import { KANSAS_WATERSHEDS_DOWNLOADS, KANSAS_WATERSHEDS_SOURCE, KANSAS_WATERSHEDS_TOTALS, type CountyGauge, countyWater, readableStation, recordYear, usgsStationHref } from "../kansas-watersheds";
import { fileSize, historyDate } from "../county-history";
import { number } from "../county-pages";
import { CountyFold } from "./county-fold";
import styles from "./counties.module.css";

export function CountyWaterSection({ fips, name }: { fips: string; name: string }) {
  const water = countyWater(fips);
  if (!water) return null;
  const { gauges, watersheds } = water;
  const reporting = gauges.filter(gauge => gauge.reporting).length;
  const oldest = gauges.reduce<string | null>((first, gauge) => gauge.begin && (!first || gauge.begin < first) ? gauge.begin : first, null);
  const source = KANSAS_WATERSHEDS_SOURCE;
  return <CountyFold id="county-water" title="Watersheds and stream gauges" gist={gauges.length === 0 ? "No stream gauge" : `${gauges.length} stream ${gauges.length === 1 ? "gauge" : "gauges"}, ${reporting} still reporting`}>
    <p>{gauges.length === 0
      ? <>No USGS stream gauge with a daily discharge record stands in {name}.</>
      : <>USGS has measured daily stream flow at {gauges.length} {gauges.length === 1 ? "gauge" : "gauges"} in {name}{oldest && <>, starting {historyDate(oldest)}</>}. {reporting === 0 ? "None still reports." : `${reporting} still ${reporting === 1 ? "reports" : "report"}.`}</>} {watersheds.length > 0 && <>{watersheds.length} small {watersheds.length === 1 ? "watershed (HUC12) is" : "watersheds (HUC12) are"} centred in the county.</>}</p>
    {gauges.length > 0 && <GaugeTimeline gauges={gauges} through={source.nwisRetrieved} name={name} />}
    {gauges.length > 0 && <div className={styles.tableScroll} role="group" aria-label="Stream gauges table" tabIndex={0}><table className={`${styles.table} ${styles.placesTable}`}>
      <thead><tr><th scope="col">Gauge</th><th scope="col">Status</th><th scope="col">Daily flow record</th><th scope="col">Drains (sq mi)</th></tr></thead>
      <tbody>{gauges.map(gauge => <tr key={gauge.site}>
        <td><a href={usgsStationHref(gauge.site)} target="_blank" rel="noopener noreferrer" title={`${gauge.name} · USGS ${gauge.site}`}>{readableStation(gauge.name)} ↗</a></td>
        <td>{gauge.reporting ? "Reporting" : "Record ended"}</td>
        <td>{recordYear(gauge.begin)}–{gauge.reporting ? "today" : recordYear(gauge.end)}</td>
        <td>{gauge.drainageSqMi === null ? "" : number(gauge.drainageSqMi)}</td>
      </tr>)}</tbody>
    </table></div>}
    {watersheds.length > 0 && <details>
      <summary>Watersheds centred in {name}</summary>
      <ul className={styles.places}>{watersheds.map(shed => <li key={shed.huc12}>{shed.name} <em>HUC {shed.huc12} · {number(Math.round(shed.areaSqKm))} km²{shed.gauges > 0 && ` · ${shed.gauges} ${shed.gauges === 1 ? "gauge" : "gauges"}`}</em></li>)}</ul>
    </details>}
    <p className={styles.source}>A watershed is listed under the county that holds one point inside it; most watersheds cross county lines. A gauge on a river that forms a county line can be listed under the county across the river. &ldquo;Reporting&rdquo; means USGS listed a daily value within 30 days of {historyDate(source.nwisRetrieved)}. For today&rsquo;s flow, open the gauge&rsquo;s USGS page or the map&rsquo;s streamflow layer. This section gives no flood stage or safety information.</p>
    <p className={styles.source}>Watersheds: <a href={source.watersheds.url}>{source.watersheds.title}</a>, {source.watersheds.publisher}. Gauges: <a href={source.gauges.url}>{source.gauges.title}</a>, {source.gauges.publisher}. Both are public domain.</p>
    <p className={styles.source}>All {number(KANSAS_WATERSHEDS_TOTALS.watersheds)} watersheds and {number(KANSAS_WATERSHEDS_TOTALS.gauges)} gauges in one file each: <a href={KANSAS_WATERSHEDS_DOWNLOADS.dataset[0].href} download>watersheds CSV</a>, <a href={KANSAS_WATERSHEDS_DOWNLOADS.dataset[1].href} download>gauges CSV</a>, <a href={KANSAS_WATERSHEDS_DOWNLOADS.dataset[2].href} download>watershed outlines GeoJSON ({fileSize(KANSAS_WATERSHEDS_DOWNLOADS.dataset[2].bytes)})</a>. <a href={KANSAS_WATERSHEDS_DOWNLOADS.checksums}>Checksums</a>. From {source.dataset} ({source.release}), with checksums checked when the page is built.</p>
  </CountyFold>;
}

/** One bar per gauge from its first to its last daily value: how far back the county's stream record reaches. */
export function GaugeTimeline({ gauges, through, name }: { gauges: CountyGauge[]; through: string; name: string }) {
  const rows = gauges.filter(gauge => gauge.begin).slice().sort((a, b) => a.begin.localeCompare(b.begin));
  if (!rows.length) return null;
  const year = (iso: string) => Number(iso.slice(0, 4)) + (Number(iso.slice(5, 7)) - 1) / 12;
  const start = Math.floor(year(rows[0].begin) / 10) * 10, end = Math.ceil(year(through));
  const left = 168, right = 12, row = 18, top = 6, width = 680, height = top + rows.length * row + 24;
  const x = (value: number) => left + ((value - start) / (end - start)) * (width - left - right);
  const ticks = [];
  for (let tick = start; tick <= end; tick += end - start > 80 ? 20 : 10) ticks.push(tick);
  return <>
    <p className={styles.timelineKey}><span><i className={styles.spanLive} style={{ background: "#00a888" }} aria-hidden="true" />Still reporting</span><span><i style={{ background: "#4b5d70" }} aria-hidden="true" />Record ended</span></p>
    <div className={styles.timelineScroll} role="group" aria-label="Record timeline" tabIndex={0}><svg className={styles.timeline} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Timeline of daily flow records at ${rows.length} USGS gauges in ${name}, ${start} to ${end}; the table below lists each record`}>
    {ticks.map(tick => <g key={tick}>
      <line x1={x(tick)} x2={x(tick)} y1={top} y2={height - 20} className={styles.grid} />
      <text x={x(tick)} y={height - 6} textAnchor="middle" className={styles.axis}>{tick}</text>
    </g>)}
    {rows.map((gauge, index) => {
      const y = top + index * row, from = x(year(gauge.begin)), to = x(gauge.reporting ? year(through) : year(gauge.end || gauge.begin));
      return <g key={gauge.site} className={styles.timelineRow}>
        <title>{`${readableStation(gauge.name)}: ${recordYear(gauge.begin)}–${gauge.reporting ? "today" : recordYear(gauge.end)}`}</title>
        <text x={left - 8} y={y + 12} textAnchor="end" className={styles.axis}>{shortStation(readableStation(gauge.name))}</text>
        <rect x={from} y={y + 4} width={Math.max(3, to - from)} height={10} rx={3} className={gauge.reporting ? styles.spanLive : styles.spanEnded} />
        {gauge.reporting && <circle cx={to} cy={y + 9} r={3.5} className={styles.liveDot} />}
      </g>;
    })}
  </svg></div>
  </>;
}

const shortStation = (text: string) => text.length > 26 ? `${text.slice(0, 25)}…` : text;
