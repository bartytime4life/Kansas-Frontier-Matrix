import { KANSAS_POPULATION_DOWNLOADS, KANSAS_POPULATION_SOURCE, POPULATION_COUNTIES, POPULATION_FIRST, POPULATION_LAST, changeSinceFirst, countyPopulation, people, signed } from "../kansas-county-population";
import { ordinal } from "../kansas-county-cattle";
import { fileSize } from "../county-history";
import { CountyChart } from "./county-charts";
import { CountyFold } from "./county-fold";
import { THING } from "../chart-colors.mjs";
import styles from "./counties.module.css";

const NUMBER = new Intl.NumberFormat("en-US");
const COMPONENT_ROWS = [
  ["births", "Births"], ["deaths", "Deaths"], ["net_international_migration", "Moved in from abroad, net"],
  ["net_domestic_migration", "Moved from (+) or to (−) the rest of the U.S., net"], ["residual", "Not assigned (residual)"], ["population_change", "Change in the year"],
] as const;

export function CountyPopulationSection({ fips, name }: { fips: string; name: string }) {
  const county = countyPopulation(fips);
  if (!county) return null;
  const years = Array.from({ length: POPULATION_LAST - POPULATION_FIRST + 1 }, (_, k) => POPULATION_FIRST + k);
  const first = county.people[0], latest = county.people.at(-1)!;
  const change = changeSinceFirst(county.people, county.people.length - 1);
  const peakIndex = county.people.reduce((best, value, i) => value > county.people[best] ? i : best, 0);
  const lowIndex = county.people.reduce((best, value, i) => value < county.people[best] ? i : best, 0);
  const [c0, c1] = KANSAS_POPULATION_SOURCE.componentYears;
  const parts = county.components;
  const total = (key: keyof NonNullable<typeof parts>) => parts ? parts[key].reduce((sum, value) => sum + value, 0) : 0;
  const births = total("births"), deaths = total("deaths"), abroad = total("net_international_migration"), domestic = total("net_domestic_migration");
  const componentYears = Array.from({ length: c1 - c0 + 1 }, (_, k) => c0 + k);

  return <CountyFold id="county-population" title="Population year by year" gist={`${NUMBER.format(latest)} people, ${POPULATION_LAST}`}>
    <p>The census counts people every ten years; in between, the Census Bureau estimates every county&rsquo;s population each July 1. {name} had {people(first)} at the {POPULATION_FIRST} census and an estimated {people(latest)} on July 1, {POPULATION_LAST}, {change === 0 ? "the same" : `${Math.abs(change).toFixed(1)}% ${change > 0 ? "more" : "fewer"}`}, the {ordinal(county.rank)} largest of the {POPULATION_COUNTIES} counties.{peakIndex !== 0 && peakIndex !== years.length - 1 ? <> Its highest figure in these years was {NUMBER.format(county.people[peakIndex])} in {years[peakIndex]}.</> : null}{parts ? <> From {c0} to {c1} it recorded {NUMBER.format(births)} births and {NUMBER.format(deaths)} deaths{deaths > births ? ", more deaths than births" : ""}.</> : null}</p>
    <ul className={styles.climateFacts}>
      <li><span>Estimated population, July 1, {POPULATION_LAST}</span><strong>{NUMBER.format(latest)}</strong><em>{ordinal(county.rank)} of {POPULATION_COUNTIES} counties</em></li>
      <li><span>Since the {POPULATION_FIRST} census</span><strong>{change > 0 ? "+" : change < 0 ? "−" : ""}{Math.abs(change).toFixed(1)}%</strong><em>{signed(latest - first)} people</em></li>
      {parts && <li><span>Births minus deaths, {c0}–{c1}</span><strong>{signed(births - deaths)}</strong><em>{NUMBER.format(births)} births, {NUMBER.format(deaths)} deaths</em></li>}
      {parts && <li><span>Net migration, {c0}–{c1}</span><strong>{signed(abroad + domestic)}</strong><em>{signed(abroad)} from abroad, {signed(domestic)} with the rest of the U.S.</em></li>}
    </ul>

    <h4>People each year</h4>
    <CountyChart
      kind="line" format="people" dots={false} labelEvery={5} height={220}
      label={`Line chart of ${name}'s population each year from ${POPULATION_FIRST} to ${POPULATION_LAST}: the ${POPULATION_FIRST} census count, then Census Bureau estimates for July 1; the lowest figure is ${NUMBER.format(county.people[lowIndex])} in ${years[lowIndex]} and the highest ${NUMBER.format(county.people[peakIndex])} in ${years[peakIndex]}`}
      series={[{ key: "people", label: name, color: THING.people }]}
      rows={years.map((year, i) => ({ x: String(year), values: [county.people[i]] }))}
    />

    {parts && <details>
      <summary>Why the population changed, {c0}–{c1}</summary>
      <div className={styles.tableScroll} role="group" aria-label="Population change table" tabIndex={0}><table className={styles.table}>
        <thead><tr><th scope="col">July 1 to July 1</th>{componentYears.map(year => <th scope="col" key={year}>{year - 1}–{String(year).slice(2)}</th>)}</tr></thead>
        <tbody>{COMPONENT_ROWS.map(([key, label]) => <tr key={key}>
          <th scope="row">{label}</th>
          {componentYears.map((year, i) => <td key={year}>{key === "births" || key === "deaths" ? NUMBER.format(parts[key][i]) : signed(parts[key][i])}</td>)}
        </tr>)}</tbody>
      </table></div>
    </details>}
    <p className={styles.source}>Only {POPULATION_FIRST} is a count. The other years are the Census Bureau&rsquo;s estimates, built from birth and death records, tax-return addresses, Medicare enrollment and immigration data. 1981–2019 were revised after the next census; {POPULATION_LAST - 5}–{POPULATION_LAST} will be revised after 2030. For a small county an estimate can be off by more than one year&rsquo;s change, so read the trend, not a single step. The census counts every ten years are in the History section above. The &ldquo;residual&rdquo; is the part of a year&rsquo;s change the Census Bureau does not assign to births, deaths or migration.</p>
    <p className={styles.source}>Figures: <a href={KANSAS_POPULATION_SOURCE.popest.url}>{KANSAS_POPULATION_SOURCE.popest.title}</a>, {KANSAS_POPULATION_SOURCE.popest.publisher} (public domain).</p>
    <p className={styles.source}>All counties: {KANSAS_POPULATION_DOWNLOADS.dataset.map((file, i) => <span key={file.name}>{i ? ", " : ""}<a href={file.href} download>{file.name} ({fileSize(file.bytes)})</a></span>)}. <a href={KANSAS_POPULATION_DOWNLOADS.checksums}>Checksums</a>. From {KANSAS_POPULATION_SOURCE.dataset} ({KANSAS_POPULATION_SOURCE.release}).</p>
  </CountyFold>;
}
