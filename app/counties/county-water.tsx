import { KANSAS_WATERSHEDS_DOWNLOADS, KANSAS_WATERSHEDS_SOURCE, KANSAS_WATERSHEDS_TOTALS, countyWater, readableStation, recordYear, usgsStationHref } from "../kansas-watersheds";
import { fileSize, historyDate } from "../county-history";
import { number } from "../county-pages";
import styles from "./counties.module.css";

export function CountyWaterSection({ fips, name }: { fips: string; name: string }) {
  const water = countyWater(fips);
  if (!water) return null;
  const { gauges, watersheds } = water;
  const reporting = gauges.filter(gauge => gauge.reporting).length;
  const oldest = gauges.reduce<string | null>((first, gauge) => gauge.begin && (!first || gauge.begin < first) ? gauge.begin : first, null);
  const source = KANSAS_WATERSHEDS_SOURCE;
  return <section aria-labelledby="county-water">
    <h2 id="county-water">Watersheds and stream gauges</h2>
    <p>{gauges.length === 0
      ? <>No USGS stream gauge with a daily discharge record stands in {name}.</>
      : <>USGS has measured daily stream flow at {gauges.length} {gauges.length === 1 ? "gauge" : "gauges"} in {name}{oldest && <>, starting {historyDate(oldest)}</>}. {reporting === 0 ? "None still reports." : `${reporting} still ${reporting === 1 ? "reports" : "report"}.`}</>} {watersheds.length > 0 && <>{watersheds.length} small {watersheds.length === 1 ? "watershed (HUC12) is" : "watersheds (HUC12) are"} centred in the county.</>}</p>
    {gauges.length > 0 && <table className={`${styles.table} ${styles.placesTable}`}>
      <thead><tr><th scope="col">Gauge</th><th scope="col">Status</th><th scope="col">Daily flow record</th><th scope="col">Drains (sq mi)</th></tr></thead>
      <tbody>{gauges.map(gauge => <tr key={gauge.site}>
        <td><a href={usgsStationHref(gauge.site)} target="_blank" rel="noopener noreferrer" title={`${gauge.name} · USGS ${gauge.site}`}>{readableStation(gauge.name)} ↗</a></td>
        <td>{gauge.reporting ? "Reporting" : "Record ended"}</td>
        <td>{recordYear(gauge.begin)}–{gauge.reporting ? "today" : recordYear(gauge.end)}</td>
        <td>{gauge.drainageSqMi === null ? "" : number(gauge.drainageSqMi)}</td>
      </tr>)}</tbody>
    </table>}
    {watersheds.length > 0 && <details>
      <summary>Watersheds centred in {name}</summary>
      <ul className={styles.places}>{watersheds.map(shed => <li key={shed.huc12}>{shed.name} <em>HUC {shed.huc12} · {number(Math.round(shed.areaSqKm))} km²{shed.gauges > 0 && ` · ${shed.gauges} ${shed.gauges === 1 ? "gauge" : "gauges"}`}</em></li>)}</ul>
    </details>}
    <p className={styles.source}>A watershed is listed under the county that holds one point inside it; most watersheds cross county lines. A gauge on a river that forms a county line can be listed under the county across the river. &ldquo;Reporting&rdquo; means USGS listed a daily value within 30 days of {historyDate(source.nwisRetrieved)}. For today&rsquo;s flow, open the gauge&rsquo;s USGS page or the map&rsquo;s streamflow layer. This section gives no flood stage or safety information.</p>
    <p className={styles.source}>Watersheds: <a href={source.watersheds.url}>{source.watersheds.title}</a>, {source.watersheds.publisher}. Gauges: <a href={source.gauges.url}>{source.gauges.title}</a>, {source.gauges.publisher}. Both are public domain.</p>
    <p className={styles.source}>All {number(KANSAS_WATERSHEDS_TOTALS.watersheds)} watersheds and {number(KANSAS_WATERSHEDS_TOTALS.gauges)} gauges in one file each: <a href={KANSAS_WATERSHEDS_DOWNLOADS.dataset[0].href} download>watersheds CSV</a>, <a href={KANSAS_WATERSHEDS_DOWNLOADS.dataset[1].href} download>gauges CSV</a>, <a href={KANSAS_WATERSHEDS_DOWNLOADS.dataset[2].href} download>watershed outlines GeoJSON ({fileSize(KANSAS_WATERSHEDS_DOWNLOADS.dataset[2].bytes)})</a>. <a href={KANSAS_WATERSHEDS_DOWNLOADS.checksums}>Checksums</a>. From {source.dataset} ({source.release}), with checksums checked when the page is built.</p>
  </section>;
}
