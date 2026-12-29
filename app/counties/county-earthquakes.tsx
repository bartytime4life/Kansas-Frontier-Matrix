import { KANSAS_QUAKES_DOWNLOADS, KANSAS_QUAKES_SOURCE, KANSAS_QUAKES_TOTALS, countyQuakes, magnitude, quakeHref } from "../kansas-county-earthquakes";
import { fileSize, historyDate } from "../county-history";
import { number } from "../county-pages";
import { CountyChart } from "./county-charts";
import { CountyFold } from "./county-fold";
import styles from "./counties.module.css";

/** Every year of the catalog, with a zero where no earthquake was located, so the gaps show. */
export function yearRows(years: [number, number][], first: number, last: number) {
  const counts = new Map(years);
  return Array.from({ length: last - first + 1 }, (_, i) => first + i).map(year => ({ x: String(year), values: [counts.get(year) ?? 0] }));
}

const plural = (count: number, one: string, many: string) => `${number(count)} ${count === 1 ? one : many}`;

export function CountyEarthquakesSection({ fips, name }: { fips: string; name: string }) {
  const quakes = countyQuakes(fips);
  if (!quakes) return null;
  const source = KANSAS_QUAKES_SOURCE;
  const [first, last] = source.years;
  const largest = quakes.strongest[0];
  return <CountyFold id="county-earthquakes" title="Earthquakes" gist={quakes.earthquakes === 0 ? `None located since ${first}` : `${number(quakes.earthquakes)} located since ${first}`}>
    {quakes.earthquakes === 0
      ? <p>The U.S. Geological Survey&rsquo;s catalog lists no earthquake centered in {name} from {first} to {last}. Earthquakes centered in nearby counties or states can still be felt here.</p>
      : <p>The U.S. Geological Survey located {plural(quakes.earthquakes, "earthquake", "earthquakes")} centered in {name} from {first} to {last}, {quakes.since2014 === quakes.earthquakes ? "all of them" : quakes.since2014 === 0 ? "none of them" : number(quakes.since2014)} since 2014. {quakes.m3 > 0 ? <>{plural(quakes.m3, "was", "were")} magnitude 3 or larger, the size people often feel.</> : <>None reached magnitude 3, the size people often feel.</>} {largest && <>The largest was <a href={quakeHref(largest.id)} target="_blank" rel="noopener noreferrer">{magnitude(largest.magnitude)} on {historyDate(largest.date)}, {largest.place} ↗</a>.</>}</p>}
    {quakes.strongest.length > 1 && <>
      <h4>Strongest on record</h4>
      <ol className={styles.newspapers}>{quakes.strongest.map(quake => <li key={quake.id}>
        <a href={quakeHref(quake.id)} target="_blank" rel="noopener noreferrer">{historyDate(quake.date)}: {magnitude(quake.magnitude)} ({quake.magnitudeType}) ↗</a> {quake.place}
      </li>)}</ol>
    </>}
    {quakes.years.length > 0 && <CountyChart
      kind="bars" label={`Bar chart of earthquakes centered in ${name} each year, ${first} to ${last}`}
      series={[{ key: "quakes", label: "earthquakes" }]}
      rows={yearRows(quakes.years, first, last)}
      marker={{ at: "2014", text: "2014: more seismometers" }}
    />}
    {quakes.years.length > 0 && <details>
      <summary>Earthquakes by year</summary>
      <div className={styles.tableScroll} role="group" aria-label="Earthquakes table" tabIndex={0}><table className={styles.table}>
        <thead><tr><th scope="col">Year</th><th scope="col">Earthquakes</th></tr></thead>
        <tbody>{quakes.years.map(([year, count]) => <tr key={year}><td>{year}</td><td>{number(count)}</td></tr>)}</tbody>
      </table></div>
    </details>}
    <p className={styles.source}>Counts are by epicenter, the point where an earthquake started, not where it was felt. Before 2014 few small Kansas earthquakes were located; from 2014 the Kansas Geological Survey&rsquo;s seismic network recorded many more, during the rise in earthquakes linked to wastewater injection in south-central Kansas and northern Oklahoma. So counts from different eras are not comparable, and the catalog says nothing about earthquakes before 1973. Dates are in UTC. This is history, not a forecast: for current earthquakes, see the <a href="https://earthquake.usgs.gov/earthquakes/map/" target="_blank" rel="noopener noreferrer">USGS latest earthquakes map ↗</a>.</p>
    <p className={styles.source}>Earthquakes: <a href={source.catalog.url}>{source.catalog.title}</a>, {source.catalog.publisher} (public domain). Counties assigned by Kansas Frontier Matrix from the current county boundaries.</p>
    <p className={styles.source}>All {number(KANSAS_QUAKES_TOTALS.earthquakes)} Kansas earthquakes as files: {KANSAS_QUAKES_DOWNLOADS.dataset.map((file, index) => <span key={file.name}>{index > 0 && ", "}<a href={file.href} download>{file.name} ({fileSize(file.bytes)})</a></span>)}. <a href={KANSAS_QUAKES_DOWNLOADS.checksums}>Checksums</a>. From {source.dataset} ({source.release}), with checksums checked when the page is built.</p>
  </CountyFold>;
}
