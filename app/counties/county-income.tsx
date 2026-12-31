import { INCOME_COUNTIES, INCOME_FIRST, INCOME_LAST, KANSAS_INCOME, KANSAS_INCOME_DOWNLOADS, KANSAS_INCOME_SOURCE, countyIncome, dollars, incomeValue, percent } from "../kansas-county-income";
import { ordinal } from "../kansas-county-cattle";
import { fileSize } from "../county-history";
import { CountyChart } from "./county-charts";
import { CountyFold } from "./county-fold";
import { THING } from "../chart-colors.mjs";
import styles from "./counties.module.css";

const TABLE_YEARS = 10;

export function CountyIncomeSection({ fips, name }: { fips: string; name: string }) {
  const county = countyIncome(fips);
  const year = INCOME_LAST;
  const income = incomeValue(county, "income", year), poverty = incomeValue(county, "poverty", year);
  if (!county || income === null || poverty === null) return null;
  const kansasIncome = incomeValue(KANSAS_INCOME, "income", year)!, kansasPoverty = incomeValue(KANSAS_INCOME, "poverty", year)!;
  const child = incomeValue(county, "child", year);
  // Income as a share of the Kansas median in the same year: dollars of one year compared with dollars of that year only.
  const share = (y: number) => {
    const own = incomeValue(county, "income", y), state = incomeValue(KANSAS_INCOME, "income", y);
    return own === null || state === null ? null : Math.round((own / state) * 100);
  };
  const shareFirst = share(INCOME_FIRST), shareLast = share(year)!;
  const years = Array.from({ length: INCOME_LAST - INCOME_FIRST + 1 }, (_, k) => INCOME_FIRST + k);
  const missing = KANSAS_INCOME_SOURCE.missing.join(" and ");
  const range = (key: "poverty" | "child", y: number) => `${percent(incomeValue(county, `${key}Lo`, y)!)} to ${percent(incomeValue(county, `${key}Hi`, y)!)}`;
  const table = years.slice(-TABLE_YEARS).reverse();

  return <CountyFold id="county-income" title="Income and poverty" gist={`${percent(poverty)} in poverty, ${year}`}>
    <p>The Census Bureau estimates every county&rsquo;s median household income and the share of its people living below the poverty line each year. In {year} the middle household in {name} had an income of about {dollars(income)}, {shareLast}% of the Kansas median of {dollars(kansasIncome)} and the {ordinal(county.rank.income)} highest of the {INCOME_COUNTIES} counties. An estimated {percent(poverty)} of its people lived in poverty (likely {range("poverty", year)}), against {percent(kansasPoverty)} statewide.</p>
    <ul className={styles.climateFacts}>
      <li><span>Median household income, {year}</span><strong>{dollars(income)}</strong><em>{ordinal(county.rank.income)} of {INCOME_COUNTIES} counties; Kansas {dollars(kansasIncome)}</em></li>
      <li><span>People in poverty, {year}</span><strong>{percent(poverty)}</strong><em>likely {range("poverty", year)}; Kansas {percent(kansasPoverty)}</em></li>
      {child !== null && <li><span>Children in poverty, {year}</span><strong>{percent(child)}</strong><em>under 18; likely {range("child", year)}</em></li>}
      {shareFirst !== null && <li><span>Against the Kansas median</span><strong>{shareFirst}% → {shareLast}%</strong><em>of the state&rsquo;s median income, {INCOME_FIRST} to {year}</em></li>}
    </ul>

    <h4>Median household income</h4>
    <CountyChart
      kind="line" format="dollars" dots={false} labelEvery={5} height={220}
      label={`Line chart of median household income in ${name} and in Kansas, ${INCOME_FIRST} to ${INCOME_LAST}, in dollars of each year; ${missing} have no county estimate and are gaps`}
      series={[{ key: "county", label: name }, { key: "kansas", label: "Kansas", beside: true }]} high="Highest"
      rows={years.map(y => ({ x: String(y), values: [incomeValue(county, "income", y), incomeValue(KANSAS_INCOME, "income", y)] }))}
    />
    <h4>Share of people in poverty</h4>
    <CountyChart
      kind="line" format="percent" dots={false} labelEvery={5} height={220}
      label={`Line chart of the share of all people and of children under 18 in poverty in ${name}, and of all people in Kansas, ${INCOME_FIRST} to ${INCOME_LAST}; ${missing} are gaps`}
      series={[{ key: "all", label: `${name}, all ages`, short: "All ages", color: THING.people }, { key: "child", label: `${name}, under 18`, short: "Under 18", color: "#fad3e2" }, { key: "kansas", label: "Kansas, all ages", short: "Kansas", beside: true }]} high="Highest"
      rows={years.map(y => ({ x: String(y), values: [incomeValue(county, "poverty", y), incomeValue(county, "child", y), incomeValue(KANSAS_INCOME, "poverty", y)] }))}
    />

    <details>
      <summary>Estimates and their ranges, the last {TABLE_YEARS} years</summary>
      <div className={styles.tableScroll} role="group" aria-label="Income and poverty table" tabIndex={0}><table className={styles.table}>
        <thead><tr><th scope="col">Year</th><th scope="col">Median household income</th><th scope="col">Likely range</th><th scope="col">People in poverty</th><th scope="col">Likely range</th><th scope="col">Children in poverty</th></tr></thead>
        <tbody>{table.map(y => <tr key={y}>
          <th scope="row">{y}</th>
          <td>{dollars(incomeValue(county, "income", y)!)}</td>
          <td>{dollars(incomeValue(county, "incomeLo", y)!)} – {dollars(incomeValue(county, "incomeHi", y)!)}</td>
          <td>{percent(incomeValue(county, "poverty", y)!)}</td>
          <td>{range("poverty", y)}</td>
          <td>{percent(incomeValue(county, "child", y)!)}</td>
        </tr>)}</tbody>
      </table></div>
    </details>
    <p className={styles.source}>These are model estimates, not counts: the Census Bureau combines survey answers with federal tax and program records, and gives a 90% range for each figure. Small counties have wide ranges, so a difference of a point or two between them may not be real. Incomes are in dollars of each year, not adjusted for inflation; the share of the Kansas median compares a county with the state in the same year. There are no county estimates for {missing}, so the lines have gaps there. In 2005 the estimates switched from the Current Population Survey to the American Community Survey, and a change across 2004 and 2005 can partly be the method. Poverty counts college students living off campus, so counties with a university read higher.</p>
    <p className={styles.source}>Estimates: <a href={KANSAS_INCOME_SOURCE.saipe.url}>{KANSAS_INCOME_SOURCE.saipe.title}</a>, {KANSAS_INCOME_SOURCE.saipe.publisher} (public domain).</p>
    <p className={styles.source}>All counties in one file: <a href={KANSAS_INCOME_DOWNLOADS.dataset[0].href} download>county_income_years.csv ({fileSize(KANSAS_INCOME_DOWNLOADS.dataset[0].bytes)})</a>, and Kansas as a whole: <a href={KANSAS_INCOME_DOWNLOADS.dataset[1].href} download>kansas_income_years.csv ({fileSize(KANSAS_INCOME_DOWNLOADS.dataset[1].bytes)})</a>. <a href={KANSAS_INCOME_DOWNLOADS.checksums}>Checksums</a>. From {KANSAS_INCOME_SOURCE.dataset} ({KANSAS_INCOME_SOURCE.release}).</p>
  </CountyFold>;
}
