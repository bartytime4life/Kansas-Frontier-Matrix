import { HOUSING_COUNTIES, HOUSING_FIRST, HOUSING_LAST, KANSAS_HOUSING, KANSAS_HOUSING_DOWNLOADS, KANSAS_HOUSING_SOURCE, busiestYear, countyHousing } from "../kansas-county-housing";
import { ordinal } from "../kansas-county-cattle";
import { fileSize } from "../county-history";
import { CountyChart } from "./county-charts";
import { CountyFold } from "./county-fold";
import styles from "./counties.module.css";

const NUMBER = new Intl.NumberFormat("en-US");
const DOLLARS = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const homes = (count: number) => `${NUMBER.format(count)} ${count === 1 ? "home" : "homes"}`;

function listYears(years: number[]) {
  return years.length === 1 ? String(years[0]) : `${years.slice(0, -1).join(", ")} and ${years[years.length - 1]}`;
}

export function CountyHousingSection({ fips, name }: { fips: string; name: string }) {
  const county = countyHousing(fips);
  const source = <>
    <p className={styles.source}>A permit is permission to build: most homes start within months, some a year later, a few never. Only places that issue building permits report, and much of rural Kansas has none, so a county&rsquo;s figure counts the homes authorized in its permit places, not every home built there. A year with no bar had no homes permitted, or, where the text above says so, no reporting permit place at all; neither means nothing was built. The Census Bureau fills in for permit offices that did not answer all year ({KANSAS_HOUSING_SOURCE.imputedPercent}% of Kansas units). Manufactured homes, additions and repairs are not counted. Values are the construction cost on the permits, in dollars of each year, without land.</p>
    <p className={styles.source}>Figures: <a href={KANSAS_HOUSING_SOURCE.bps.url}>{KANSAS_HOUSING_SOURCE.bps.title}</a>, {KANSAS_HOUSING_SOURCE.bps.publisher} (public domain).</p>
    <p className={styles.source}>All counties and years: {KANSAS_HOUSING_DOWNLOADS.dataset.map((file, i) => <span key={file.name}>{i ? ", " : ""}<a href={file.href} download>{file.name} ({fileSize(file.bytes)})</a></span>)}. <a href={KANSAS_HOUSING_DOWNLOADS.checksums}>Checksums</a>. From {KANSAS_HOUSING_SOURCE.dataset} ({KANSAS_HOUSING_SOURCE.release}), with checksums checked when the page is built.</p>
  </>;
  if (!county) {
    return <CountyFold id="county-housing" title="New homes" gist={"No permits on record"}>
      <p>No place in {name} reported building permits to the Census Bureau from {HOUSING_FIRST} to {HOUSING_LAST}, so there is no count of new homes here. That does not mean none were built.</p>
      {source}
    </CountyFold>;
  }
  const years = Array.from({ length: HOUSING_LAST - HOUSING_FIRST + 1 }, (_, k) => HOUSING_FIRST + k);
  const last = years.length - 1;
  const now = county.units[last];
  const apartments = county.apartments[last];
  const missing = years.filter((_, i) => county.units[i] === null);
  const busiest = busiestYear(county);
  const valuePerHome = now && county.value[last] !== null ? Math.round(county.value[last]! / now) : null;
  const share = Math.round((county.total / KANSAS_HOUSING.units.reduce((sum, value) => sum + value, 0)) * 1000) / 10;
  const tied = county.ties > 1;

  return <CountyFold id="county-housing" title="New homes" gist={now === null ? `No figure for ${HOUSING_LAST}` : `${homes(now)} permitted, ${HOUSING_LAST}`}>
    <p>From {HOUSING_FIRST} to {HOUSING_LAST}, permit offices in {name} authorized {homes(county.total)}{share >= 0.1 ? `, ${share.toFixed(1)}% of all the homes permitted in Kansas` : ""}. The busiest year was {busiest.year}, with {homes(busiest.units)}.{now !== null ? <> In {HOUSING_LAST} there {now === 1 ? "was" : "were"} {homes(now)}{now > 0 && apartments ? <>, {NUMBER.format(apartments)} of them in buildings of five or more</> : null}.</> : <> No permit office reported for {HOUSING_LAST}.</>}{missing.length ? <> No permit place reported in {missing.length <= 4 ? listYears(missing) : `${missing.length} of the years`}.</> : null}</p>
    <ul className={styles.climateFacts}>
      <li><span>New homes permitted, {HOUSING_LAST}</span><strong>{now === null ? "No data" : NUMBER.format(now)}</strong><em>{county.reported[last] !== null && now !== null && county.reported[last] !== now ? `${NUMBER.format(county.reported[last]!)} reported, rest estimated` : "as reported"}</em></li>
      <li><span>Since {HOUSING_FIRST}</span><strong>{NUMBER.format(county.total)}</strong><em>{county.rank === 1 && !tied ? "the most" : ordinal(county.rank)}{tied ? " (tied)" : ""} of {HOUSING_COUNTIES} counties</em></li>
      <li><span>Busiest year</span><strong>{busiest.year}</strong><em>{homes(busiest.units)}</em></li>
      {valuePerHome !== null && <li><span>Building cost per home, {HOUSING_LAST}</span><strong>{DOLLARS.format(valuePerHome)}</strong><em>on the permits, without land</em></li>}
    </ul>

    <h4>Homes permitted each year, by size of building</h4>
    <CountyChart
      kind="stacked" format="count" labelEvery={5} height={220}
      label={`Stacked bar chart of new homes permitted in ${name} each year from ${HOUSING_FIRST} to ${HOUSING_LAST}, split into single-family homes, buildings of two to four homes, and buildings of five or more${missing.length ? `; no bar in ${missing.join(", ")}, when no permit place reported` : ""}`}
      series={[{ key: "single", label: "Single-family" }, { key: "small", label: "2 to 4 homes" }, { key: "apartments", label: "5 or more" }]}
      rows={years.map((year, i) => ({ x: String(year), values: [county.single[i], county.small[i], county.apartments[i]], ...(county.units[i] === null ? { note: "no permit data" } : {}) }))}
    />
    {source}
  </CountyFold>;
}
