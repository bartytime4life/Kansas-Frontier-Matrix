import { KANSAS_STORMS_DOWNLOADS, KANSAS_STORMS_SOURCE, KANSAS_STORMS_TOTALS, LATE_COLUMNS, STORM_COLUMN_LABELS, casualties, countyStorms, damage, declarationHref, declarationKind, sentenceCase, stormEventHref } from "../kansas-county-storms";
import { fileSize, historyDate } from "../county-history";
import { number } from "../county-pages";
import { CountyChart } from "./county-charts";
import { CountyFold } from "./county-fold";
import { THING } from "../chart-colors.mjs";
import styles from "./counties.module.css";

// Floods are water and winter storms are cold. The other kinds have no color elsewhere on the site.
const LOOK = { tornado: { color: "#a37bff" }, hail: { color: "#c3a98a" }, thunderstorm_wind: { short: "Wind", color: "#8496a8" }, flood: { color: THING.water }, winter: { color: THING.cold }, other: { color: "#55687b" } } as const;

export function CountyStormsSection({ fips, name }: { fips: string; name: string }) {
  const storms = countyStorms(fips);
  if (!storms) return null;
  const { groups, strongestTornado, declarations } = storms;
  const source = KANSAS_STORMS_SOURCE;
  const [first, last] = source.years;
  const majors = declarations.filter(item => item.type === "DR").length;
  const harm = casualties(storms.deaths, storms.injuries);
  return <CountyFold id="county-storms" title="Storm history" gist={`${number(storms.events)} records since ${first}`}>
    <p>NOAA recorded {number(storms.events)} severe-weather events in {name} from {first} to {last}, among them {number(groups.tornado)} tornado, {number(groups.hail)} hail, {number(groups.thunderstorm_wind)} thunderstorm wind and {number(groups.flood)} flood records. {harm ? <>Together they caused {harm}{storms.deadliestYear && storms.deaths > 0 ? <>, with the most deaths in {storms.deadliestYear}</> : null}.</> : <>None of them recorded a death or injury.</>} {strongestTornado && <>The strongest rated tornado was <a href={stormEventHref(strongestTornado.eventId)} target="_blank" rel="noopener noreferrer">{strongestTornado.rating} on {historyDate(strongestTornado.date)} ↗</a>.</>}</p>
    <h4>Records by decade</h4>
    <CountyChart
      kind="stacked" label={`Stacked bar chart of NOAA severe-weather records in ${name} by decade and type, ${first} to ${last}`}
      series={STORM_COLUMN_LABELS.map(([key, label]) => ({ key, label, ...LOOK[key] }))}
      rows={storms.decades.map(row => ({
        x: `${row.decade}s`,
        values: STORM_COLUMN_LABELS.map(([key]) => row.decade < 1990 && LATE_COLUMNS.has(key) ? null : row.counts[key]),
        note: [row.deaths > 0 ? `${number(row.deaths)} ${row.deaths === 1 ? "death" : "deaths"}` : "", row.decade < 1990 ? "Only tornado, hail and wind were recorded" : ""].filter(Boolean).join(" · ") || undefined,
      }))}
    />
    <p className={styles.source}>Hail and wind reports rise as more people report them, so the growth in bars is partly reporting, not weather.</p>
    <details>
      <summary>Table: records by decade</summary>
      <div className={styles.tableScroll} role="group" aria-label="Storm records by decade table" tabIndex={0}><table className={styles.table}>
        <thead><tr><th scope="col">Decade</th>{STORM_COLUMN_LABELS.map(([key, label]) => <th scope="col" key={key}>{label}</th>)}<th scope="col">Deaths</th></tr></thead>
        <tbody>{storms.decades.map(row => <tr key={row.decade}>
          <td>{row.decade}s</td>
          {STORM_COLUMN_LABELS.map(([key]) => <td key={key}>{row.decade < 1990 && LATE_COLUMNS.has(key) ? "–" : number(row.counts[key])}</td>)}
          <td>{number(row.deaths)}</td>
        </tr>)}</tbody>
      </table></div>
    </details>
    {storms.notable.length > 0 && <>
      <h4>Most harmful events on record</h4>
      <ol className={styles.newspapers}>{storms.notable.map(event => <li key={event.eventId}>
        <a href={stormEventHref(event.eventId)} target="_blank" rel="noopener noreferrer">{historyDate(event.date)}: {event.type}{event.magnitude && ` (${event.magnitude})`} ↗</a>
        {" "}{[casualties(event.deaths, event.injuries), event.damageProperty ? `${damage(event.damageProperty)} property damage` : "", event.damageCrops ? `${damage(event.damageCrops)} crop damage` : ""].filter(Boolean).join("; ")}
      </li>)}</ol>
    </>}
    <h4>Federal disaster declarations</h4>
    <p>{declarations.length === 0
      ? <>FEMA&rsquo;s records list no federal declaration naming {name}.</>
      : <>{name} was named in {declarations.length} federal {declarations.length === 1 ? "declaration" : "declarations"}, {majors} of {declarations.length === 1 ? "it a major disaster" : "them major disasters"}. The latest: <a href={declarationHref(declarations[0])} target="_blank" rel="noopener noreferrer">{declarations[0].id}, {sentenceCase(declarations[0].title)}, {historyDate(declarations[0].date)} ↗</a>.</>}</p>
    {declarations.length > 1 && <details>
      <summary>All {declarations.length} declarations</summary>
      <ul className={styles.newspapers}>{declarations.map(item => <li key={item.id}><a href={declarationHref(item)} target="_blank" rel="noopener noreferrer">{item.id} ↗</a> {historyDate(item.date)}: {sentenceCase(item.title)} <em>({declarationKind(item.type)})</em></li>)}</ul>
    </details>}
    <p className={styles.source}>NOAA recorded only tornadoes from 1950 to 1954, then tornadoes, thunderstorm wind and hail until 1995, and every event type from 1996. A dash means not recorded, not none. Each record covers one county, so a tornado that crossed three counties counts once in each. Damage is in dollars of the day, as estimated at the time, and many records have none. A federal declaration names the counties that could receive aid; it does not measure damage. This is history, not a forecast: for warnings, use the <a href="https://www.weather.gov/" target="_blank" rel="noopener noreferrer">National Weather Service ↗</a>.</p>
    <p className={styles.source}>Storms: <a href={source.storms.url}>{source.storms.title}</a>, {source.storms.publisher}. Declarations: <a href={source.declarations.url}>{source.declarations.title}</a>, {source.declarations.publisher}. Both are public domain; FEMA does not endorse this site.</p>
    <p className={styles.source}>All {number(KANSAS_STORMS_TOTALS.events)} county records and {KANSAS_STORMS_TOTALS.declarations} declarations as files: {KANSAS_STORMS_DOWNLOADS.dataset.map((file, index) => <span key={file.name}>{index > 0 && ", "}<a href={file.href} download>{file.name} ({fileSize(file.bytes)})</a></span>)}. <a href={KANSAS_STORMS_DOWNLOADS.checksums}>Checksums</a>. From {source.dataset} ({source.release}).</p>
  </CountyFold>;
}
