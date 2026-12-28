import { KANSAS_PLACES_DOWNLOADS, KANSAS_PLACES_SOURCE, KANSAS_PLACES_TOTAL, PLACE_KIND_LABELS, countedSpan, countyPlaces, splitPlaces } from "../kansas-places";
import { fileSize } from "../county-history";
import { number } from "../county-pages";
import { CountyFold } from "./county-fold";
import styles from "./counties.module.css";

export function CountyTownsSection({ fips, name }: { fips: string; name: string }) {
  const list = countyPlaces(fips);
  if (!list.length) return null;
  const { counted, historical } = splitPlaces(list);
  const current = counted.filter(place => place.status === "current");
  const cities = current.filter(place => place.kind === "city").length, cdps = current.length - cities;
  const gone = counted.length - current.length;
  const source = KANSAS_PLACES_SOURCE;
  return <CountyFold id="county-towns" title="Towns and places" gist={counted.length === 0 ? "No counted places" : `${cities} ${cities === 1 ? "city" : "cities"}${cdps > 0 ? ` and ${cdps} other counted ${cdps === 1 ? "place" : "places"}` : ""} in 2020`}>
    <p>{counted.length === 0 ? `The census table lists no counted places in ${name}.` : <>The census counted {cities} {cities === 1 ? "city" : "cities"}{cdps > 0 && <> and {cdps} census-designated {cdps === 1 ? "place" : "places"}</>} in {name} in 2020.{gone > 0 && <> {gone === 1 ? "One more place was" : `${gone} more places were`} counted earlier but not in 2020.</>}</>}{historical.length > 0 && <> USGS also lists {historical.length} historical {historical.length === 1 ? "town or post" : "towns and posts"} here.</>}</p>
    {counted.length > 0 && <div className={styles.tableScroll} role="group" aria-label="Towns table" tabIndex={0}><table className={`${styles.table} ${styles.placesTable}`}>
      <thead><tr><th scope="col">Place</th><th scope="col">Kind</th><th scope="col">Counted</th><th scope="col">Last count</th><th scope="col">Highest count</th></tr></thead>
      <tbody>{counted.map(place => <tr key={place.name}>
        <td>{place.name}</td>
        <td>{PLACE_KIND_LABELS[place.kind]}{place.status !== "current" && " (not counted in 2020)"}</td>
        <td>{countedSpan(place)}</td>
        <td>{place.latest ? `${number(place.latest[1])} (${place.latest[0]})` : ""}</td>
        <td>{place.peak ? `${number(place.peak[1])} (${place.peak[0]})` : ""}</td>
      </tr>)}</tbody>
    </table></div>}
    {historical.length > 0 && <>
      <h3>Historical towns and military posts</h3>
      <ul className={styles.places}>{historical.map(place => <li key={place.name}>{place.name} <em>{PLACE_KIND_LABELS[place.kind].toLowerCase()}</em></li>)}</ul>
      <p className={styles.source}>USGS records these as historical features without dates, so the page cannot say when they were founded or abandoned.</p>
    </>}
    <p className={styles.source}>&ldquo;Counted&rdquo; gives the first and last census with a count in the Kansas Statistical Abstract table. It is not a founding date: the table has counts for only 28 places in 1900, so most places start in 1910 or later. A count covers the place as bounded that year, so annexations change what it measures.</p>
    <p className={styles.source}>Counts: <a href={source.counts.url}>{source.counts.title}</a>, {source.counts.publisher}. Locations: <a href={source.places.url}>{source.places.title}</a>, {source.places.publisher}, and <a href={source.historical.url}>{source.historical.title}</a>, {source.historical.publisher}. Each place is assigned to the county whose current boundary contains its point.</p>
    <p className={styles.source}>All {number(KANSAS_PLACES_TOTAL)} places in one file: <a href={KANSAS_PLACES_DOWNLOADS.dataset[0].href} download>places CSV</a>, <a href={KANSAS_PLACES_DOWNLOADS.dataset[1].href} download>census counts CSV</a>, <a href={KANSAS_PLACES_DOWNLOADS.dataset[2].href} download>Linked Places GeoJSON ({fileSize(KANSAS_PLACES_DOWNLOADS.dataset[2].bytes)})</a>. <a href={KANSAS_PLACES_DOWNLOADS.checksums}>Checksums</a>. From {source.dataset} ({source.release}), with checksums checked when the page is built.</p>
  </CountyFold>;
}
