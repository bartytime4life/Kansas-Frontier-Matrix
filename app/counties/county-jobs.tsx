import { JOBS_COUNTIES, JOBS_FIRST, JOBS_LAST, KANSAS_JOBS_DOWNLOADS, KANSAS_JOBS_SOURCE, SECTOR_NAMES, countyJobs, payPerJob, sectorsByJobs } from "../kansas-county-jobs";
import { ordinal } from "../kansas-county-cattle";
import { fileSize } from "../county-history";
import { CountyChart } from "./county-charts";
import { CountyFold } from "./county-fold";
import styles from "./counties.module.css";

const NUMBER = new Intl.NumberFormat("en-US");
const DOLLARS = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export function CountyJobsSection({ fips, name }: { fips: string; name: string }) {
  const county = countyJobs(fips);
  if (!county) return null;
  const years = Array.from({ length: JOBS_LAST - JOBS_FIRST + 1 }, (_, k) => JOBS_FIRST + k);
  const last = years.length - 1;
  const now = county.emp[last], then = county.emp[0];
  const change = now !== null && then !== null && then > 0 ? Math.round(((now - then) / then) * 1000) / 10 : null;
  const pay = payPerJob(county.payroll[last], now);
  const sectors = sectorsByJobs(county.last);
  const top = sectors[0]?.emp ? sectors[0] : undefined;
  const widest = Math.max(1, ...sectors.map(item => item.emp ?? 0));
  const withheldYears = Object.keys(county.ranges);

  return <CountyFold id="county-jobs" title="Jobs" gist={now === null ? "Number withheld by the source" : `${NUMBER.format(now)} paid employees, ${JOBS_LAST}`}>
    <p>In March {JOBS_LAST}, businesses in {name} had {now === null ? "a withheld number of" : NUMBER.format(now)} paid employees at {NUMBER.format(county.est[last])} establishments{change !== null ? <>, {Math.abs(change).toFixed(1)}% {change >= 0 ? "more" : "fewer"} employees than in {JOBS_FIRST}</> : null}.{top ? <> The largest employer by sector was {lower(SECTOR_NAMES[top.naics])}, with {NUMBER.format(top.emp!)}.</> : null} These are paid jobs at private businesses only: no self-employed, no government, and almost no farm work.</p>
    <ul className={styles.climateFacts}>
      <li><span>Paid employees, March {JOBS_LAST}</span><strong>{now === null ? "Withheld" : NUMBER.format(now)}</strong><em>{ordinal(county.rank)} of {JOBS_COUNTIES} counties</em></li>
      <li><span>Since {JOBS_FIRST}</span><strong>{change === null ? "–" : `${change > 0 ? "+" : change < 0 ? "−" : ""}${Math.abs(change).toFixed(1)}%`}</strong><em>{then === null ? "withheld" : NUMBER.format(then)} in {JOBS_FIRST}</em></li>
      <li><span>Establishments, {JOBS_LAST}</span><strong>{NUMBER.format(county.est[last])}</strong><em>{NUMBER.format(county.est[0])} in {JOBS_FIRST}</em></li>
      {pay !== null && <li><span>Payroll per employee, {JOBS_LAST}</span><strong>{DOLLARS.format(pay)}</strong><em>a year, in {JOBS_LAST} dollars</em></li>}
    </ul>

    <h4>Paid employees each March</h4>
    <CountyChart
      kind="line" format="people" dots={false} labelEvery={5} height={220}
      label={`Line chart of paid private employees in ${name} each March from ${JOBS_FIRST} to ${JOBS_LAST}${withheldYears.length ? `; the line breaks in ${withheldYears.join(", ")}, when the Census Bureau withheld the total` : ""}`}
      series={[{ key: "jobs", label: name }]}
      rows={years.map((year, i) => ({ x: String(year), values: [county.emp[i]], ...(county.ranges[year] ? { note: `withheld (${county.ranges[year]})` } : {}) }))}
    />

    <h4>Where people work, {JOBS_LAST}</h4>
    <div className={styles.tableScroll} role="group" aria-label="Jobs by industry table" tabIndex={0}><table className={`${styles.table} ${styles.sectorTable}`}>
      <thead><tr><th scope="col">Sector</th><th scope="col">Employees, {JOBS_LAST}</th><th scope="col"><span className={styles.visuallyHidden}>Share</span></th><th scope="col">{JOBS_FIRST}</th><th scope="col">Establishments</th></tr></thead>
      <tbody>{sectors.map(item => {
        const before = county.first[item.naics];
        return <tr key={item.naics}>
          <th scope="row">{SECTOR_NAMES[item.naics]}</th>
          <td>{item.emp === null ? <i>withheld{item.range && item.range !== "withheld" ? ` (${item.range})` : ""}</i> : NUMBER.format(item.emp)}</td>
          <td className={styles.sectorBarCell} aria-hidden="true">{item.emp ? <span className={styles.sectorBar} style={{ width: `${Math.max(1, (item.emp / widest) * 100)}%` }} /> : null}</td>
          <td>{before === undefined ? "–" : before.emp === null ? <i>withheld</i> : NUMBER.format(before.emp)}</td>
          <td>{NUMBER.format(item.est)}</td>
        </tr>;
      })}</tbody>
    </table></div>
    <p className={styles.source}>Employees are people on a business&rsquo;s payroll in the week of March 12. County Business Patterns leaves out the self-employed, most government workers (public schools and state universities among them), private households, railroads and most farm workers, so a farming county&rsquo;s real work is larger than this. A sector missing from the list was not published that year (the Census Bureau leaves out sectors with too few businesses), not empty; &ldquo;withheld&rdquo; means the Census Bureau kept the number back to protect a business. Since 2007 it adds a little noise to every count. Industry codes were revised several times, so a few businesses changed sectors between {JOBS_FIRST} and {JOBS_LAST}. Payroll is not adjusted for inflation.</p>
    <p className={styles.source}>Figures: <a href={KANSAS_JOBS_SOURCE.cbp.url}>{KANSAS_JOBS_SOURCE.cbp.title}</a>, {KANSAS_JOBS_SOURCE.cbp.publisher} (public domain).</p>
    <p className={styles.source}>All counties and years: {KANSAS_JOBS_DOWNLOADS.dataset.map((file, i) => <span key={file.name}>{i ? ", " : ""}<a href={file.href} download>{file.name} ({fileSize(file.bytes)})</a></span>)}. <a href={KANSAS_JOBS_DOWNLOADS.checksums}>Checksums</a>. From {KANSAS_JOBS_SOURCE.dataset} ({KANSAS_JOBS_SOURCE.release}), with checksums checked when the page is built.</p>
  </CountyFold>;
}
