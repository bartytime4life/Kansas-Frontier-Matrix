import { CATTLE_FIRST, CATTLE_LABELS, CATTLE_LAST, CATTLE_ORDER, KANSAS_CATTLE_DOWNLOADS, KANSAS_CATTLE_SOURCE, cattleValue, countyCattle, head, ordinal } from "../kansas-county-cattle";
import { fileSize } from "../county-history";
import { CountyChart } from "./county-charts";
import { CountyFold } from "./county-fold";
import styles from "./counties.module.css";

const NUMBER = new Intl.NumberFormat("en-US");
const TABLE_YEARS = 10;

/** "up 279,000 head (3.4 times as many)" or "down 5,900 head". */
function change(from: number, to: number) {
  const diff = to - from;
  if (diff === 0) return "the same";
  const times = from > 0 && to / from >= 1.5 ? ` (${(to / from).toFixed(1)} times as many)` : "";
  return `${diff > 0 ? "up" : "down"} ${head(Math.abs(diff))}${times}`;
}

// Cattle have no color of their own on the site, so these four are told apart by name, by dashes and by shade.
const LOOK = { all: { short: "All cattle", color: "#e3eaf1" }, beef: { short: "Beef cows", color: "#a9bccd" }, milk: { short: "Milk cows", color: "#7489a0" }, feed: { short: "On feed", color: "#a37bff" } } as const;

export function CountyCattleSection({ fips, name }: { fips: string; name: string }) {
  const county = countyCattle(fips);
  if (!county?.latest) return null;
  const { first, latest, peak, feedPeak } = county;
  const years = Array.from({ length: CATTLE_LAST - CATTLE_FIRST + 1 }, (_, k) => CATTLE_FIRST + k);
  // Every series keeps its own color and place in every county, even where it has no value.
  const series = CATTLE_ORDER.map(id => ({ key: id, label: CATTLE_LABELS[id], ...LOOK[id] }));
  const rows = years.map(year => ({ x: String(year), values: CATTLE_ORDER.map(id => cattleValue(county, id, year)) }));
  const table = years.slice(-TABLE_YEARS).reverse();
  const beefYear = years.findLast(year => cattleValue(county, "beef", year) !== null);
  const [, feedLast] = KANSAS_CATTLE_SOURCE.feedYears;

  return <CountyFold id="county-cattle" title="Cattle" gist={`${NUMBER.format(latest.head)} head, January 1, ${latest.year}`}>
    <p>USDA&rsquo;s National Agricultural Statistics Service estimates how many cattle are on hand in every county each January 1. On January 1, {latest.year}, {name} held {head(latest.head)}, {latest.rank === 1 ? "the most of any Kansas county" : `the ${ordinal(latest.rank)} most of the ${latest.of} counties NASS published`}.{first && first.year < latest.year ? <> In {first.year} it held {head(first.head)}.</> : null}{peak && peak.year !== latest.year ? <> Its largest herd on record was {head(peak.head)} in {peak.year}.</> : null}</p>
    <ul className={styles.climateFacts}>
      <li><span>Cattle, January 1, {latest.year}</span><strong>{NUMBER.format(latest.head)}</strong><em>{ordinal(latest.rank)} of {latest.of} counties</em></li>
      {first && first.year < latest.year && <li><span>Since {first.year}</span><strong>{change(first.head, latest.head).replace(/ \(.*\)$/, "")}</strong><em>from {head(first.head)}</em></li>}
      {feedPeak && <li><span>Most on feed</span><strong>{NUMBER.format(feedPeak.head)}</strong><em>in {feedPeak.year}; county figures stop in {feedLast}</em></li>}
      {beefYear !== undefined && <li><span>Beef cows, {beefYear}</span><strong>{NUMBER.format(cattleValue(county, "beef", beefYear)!)}</strong><em>the herd that raises the calves</em></li>}
    </ul>

    <h4>Cattle on hand each January 1</h4>
    <CountyChart
      kind="line" format="head" dots={false} labelEvery={5} height={240}
      label={`Line chart of all cattle and calves, beef cows, milk cows and cattle on feed in ${name} each January 1, ${CATTLE_FIRST} to ${CATTLE_LAST}; years NASS did not publish are gaps in the lines`}
      series={series} rows={rows}
    />

    <details>
      <summary>Cattle on hand, the last {TABLE_YEARS} years</summary>
      <div className={styles.tableScroll} role="group" aria-label="Cattle table" tabIndex={0}><table className={styles.table}>
        <thead><tr><th scope="col">January 1</th>{CATTLE_ORDER.map(id => <th scope="col" key={id}>{CATTLE_LABELS[id]}</th>)}</tr></thead>
        <tbody>{table.map(year => <tr key={year}>
          <th scope="row">{year}</th>
          {CATTLE_ORDER.map(id => { const value = cattleValue(county, id, year); return <td key={id}>{value === null ? "–" : NUMBER.format(value)}</td>; })}
        </tr>)}</tbody>
      </table></div>
    </details>
    <p className={styles.source}>All cattle and calves counts every animal: cows, heifers, steers, bulls and calves. Beef cows and milk cows are part of it, and so are cattle on feed, the animals being fattened in feedlots for slaughter, so the lines overlap and do not add up. A gap or a dash is a year NASS did not publish for {name}: it folds counties with too few reports, or that would disclose one operation, into a combined row for the district, so a gap is not a zero. NASS stopped publishing cattle on feed by county after {feedLast}, and publishes milk cows for only a few counties now.</p>
    <p className={styles.source}>Figures: <a href={KANSAS_CATTLE_SOURCE.nass.url}>{KANSAS_CATTLE_SOURCE.nass.title}</a>, {KANSAS_CATTLE_SOURCE.nass.publisher} (public domain).</p>
    <p className={styles.source}>All counties in one file: <a href={KANSAS_CATTLE_DOWNLOADS.dataset[0].href} download>county_cattle_years.csv ({fileSize(KANSAS_CATTLE_DOWNLOADS.dataset[0].bytes)})</a>. <a href={KANSAS_CATTLE_DOWNLOADS.checksums}>Checksums</a>. From {KANSAS_CATTLE_SOURCE.dataset} ({KANSAS_CATTLE_SOURCE.release}).</p>
  </CountyFold>;
}
