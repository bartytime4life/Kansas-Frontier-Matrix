import { INSURANCE_COUNTIES, INSURANCE_FIRST, INSURANCE_LAST, KANSAS_INSURANCE, KANSAS_INSURANCE_DOWNLOADS, KANSAS_INSURANCE_SOURCE, countyInsurance, likelyRange, uninsuredIn } from "../kansas-county-insurance";
import { ordinal } from "../kansas-county-cattle";
import { fileSize } from "../county-history";
import { CountyChart } from "./county-charts";
import { CountyFold } from "./county-fold";
import { THING } from "../chart-colors.mjs";
import styles from "./counties.module.css";

const TABLE_YEARS = 10;
const NUMBER = new Intl.NumberFormat("en-US");
const pct = (value: number) => `${value.toFixed(1)}%`;

export function CountyInsuranceSection({ fips, name }: { fips: string; name: string }) {
  const county = countyInsurance(fips);
  if (!county) return null;
  const year = INSURANCE_LAST, last = year - INSURANCE_FIRST;
  const rate = county.all.percent[last], kansasRate = KANSAS_INSURANCE.all.percent[last];
  const first = county.all.percent[0];
  const range = (series: "all" | "children" | "lowIncomeAdults", y: number) => likelyRange(county, y, series).map(pct).join(" to ");
  const change = rate - first;
  const tied = county.ties > 1;
  const standing = county.rank === 1 && !tied ? "the lowest share of the" : `the ${ordinal(county.rank)} lowest${tied ? " (tied)" : ""} of the`;
  const years = Array.from({ length: INSURANCE_LAST - INSURANCE_FIRST + 1 }, (_, k) => INSURANCE_FIRST + k);
  const table = years.slice(-TABLE_YEARS).reverse();

  return <CountyFold id="county-insurance" title="Health insurance" gist={`${pct(rate)} under 65 uninsured, ${year}`}>
    <p>The Census Bureau estimates how many people under 65 in every county have no health insurance. In {year} about {NUMBER.format(county.uninsured[last])} people under 65 in {name} had none: {pct(rate)} (likely {range("all", year)}), {standing} {INSURANCE_COUNTIES} counties, against {pct(kansasRate)} statewide. In {INSURANCE_FIRST} it was {pct(first)}.</p>
    <ul className={styles.climateFacts}>
      <li><span>Uninsured under 65, {year}</span><strong>{pct(rate)}</strong><em>likely {range("all", year)}; Kansas {pct(kansasRate)}</em></li>
      <li><span>Children under 19, {year}</span><strong>{pct(county.children.percent[last])}</strong><em>likely {range("children", year)}</em></li>
      <li><span>Low-income adults, {year}</span><strong>{pct(county.lowIncomeAdults.percent[last])}</strong><em>18 to 64, at or below 138% of the poverty line</em></li>
      <li><span>Since {INSURANCE_FIRST}</span><strong>{change > 0 ? "+" : change < 0 ? "−" : ""}{Math.abs(change).toFixed(1)} points</strong><em>{pct(first)} → {pct(rate)}</em></li>
    </ul>

    <h4>Share of people without health insurance</h4>
    <CountyChart
      kind="line" format="percent" dots={false} labelEvery={4} height={220}
      label={`Line chart of the share without health insurance in ${name}: everyone under 65, children under 19, and adults 18 to 64 at or below 138% of the poverty line, with Kansas under 65, ${INSURANCE_FIRST} to ${INSURANCE_LAST}`}
      series={[{ key: "all", label: `${name}, under 65`, short: "Under 65", color: THING.people }, { key: "children", label: `${name}, under 19`, short: "Under 19", color: "#fad3e2" }, { key: "low", label: `${name}, low-income adults`, short: "Low income", color: "#b0567d" }, { key: "kansas", label: "Kansas, under 65", short: "Kansas", beside: true }]} high="Highest"
      rows={years.map(y => ({ x: String(y), values: [uninsuredIn(county, y), uninsuredIn(county, y, "children"), uninsuredIn(county, y, "lowIncomeAdults"), uninsuredIn(KANSAS_INSURANCE, y)] }))}
    />

    <details>
      <summary>Estimates and their ranges, the last {TABLE_YEARS} years</summary>
      <div className={styles.tableScroll} role="group" aria-label="Health insurance table" tabIndex={0}><table className={styles.table}>
        <thead><tr><th scope="col">Year</th><th scope="col">Under 65 uninsured</th><th scope="col">Likely range</th><th scope="col">People</th><th scope="col">Under 19</th><th scope="col">Low-income adults</th></tr></thead>
        <tbody>{table.map(y => { const i = y - INSURANCE_FIRST; return <tr key={y}>
          <th scope="row">{y}</th>
          <td>{pct(county.all.percent[i])}</td>
          <td>{range("all", y)}</td>
          <td>{NUMBER.format(county.uninsured[i])}</td>
          <td>{pct(county.children.percent[i])}</td>
          <td>{pct(county.lowIncomeAdults.percent[i])}</td>
        </tr>; })}</tbody>
      </table></div>
    </details>
    <p className={styles.source}>These are model estimates, not counts: the Census Bureau combines the American Community Survey with tax and program records and gives a 90% range for each figure. Small counties have wide ranges, so a difference of a point or two between counties may not be real. Insured means covered by any health insurance when surveyed; coverage from the Indian Health Service alone does not count. People 65 and older are not estimated, because nearly all have Medicare. Low-income adults are those 18 to 64 at or below 138% of the poverty line, the income limit for Medicaid in states that expanded it. The pandemic disrupted the 2020 survey these estimates are built on.</p>
    <p className={styles.source}>Estimates: <a href={KANSAS_INSURANCE_SOURCE.sahie.url}>{KANSAS_INSURANCE_SOURCE.sahie.title}</a>, {KANSAS_INSURANCE_SOURCE.sahie.publisher} (public domain).</p>
    <p className={styles.source}>All counties, ages and income groups: <a href={KANSAS_INSURANCE_DOWNLOADS.dataset[0].href} download>county_insurance_years.csv ({fileSize(KANSAS_INSURANCE_DOWNLOADS.dataset[0].bytes)})</a>. <a href={KANSAS_INSURANCE_DOWNLOADS.checksums}>Checksums</a>. From {KANSAS_INSURANCE_SOURCE.dataset} ({KANSAS_INSURANCE_SOURCE.release}).</p>
  </CountyFold>;
}
