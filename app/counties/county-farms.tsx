import { KANSAS_FARMS_DOWNLOADS, KANSAS_FARMS_SOURCE, KANSAS_FARMS_STATE, countyFarms, salesFromThousands } from "../kansas-county-farms";
import { fileSize } from "../county-history";
import { number } from "../county-pages";
import { CountyChart } from "./county-charts";
import { CountyFold } from "./county-fold";
import styles from "./counties.module.css";

export function CountyFarmsSection({ fips, name }: { fips: string; name: string }) {
  const farms = countyFarms(fips);
  if (!farms) return null;
  const source = KANSAS_FARMS_SOURCE;
  const year = source.censusYear;
  const withheld = farms.cropSalesK === null || farms.livestockSalesK === null;
  const [first, last] = [farms.percentInFarms[0], farms.percentInFarms.at(-1)!];
  return <CountyFold id="county-farms" title="Farms" gist={`${number(farms.farms)} farms, ${year}`}>
    <p>The {year} Census of Agriculture counted {number(farms.farms)} farms in {name}, with {number(farms.landInFarms)} acres of land in farms and {number(farms.harvested)} acres of cropland harvested. {withheld
      ? <>NASS withheld the county&rsquo;s sales figures to avoid disclosing individual operations.</>
      : <>Farms sold {salesFromThousands(farms.cropSalesK!)} in crops and {salesFromThousands(farms.livestockSalesK!)} in livestock and livestock products.</>} {name} is in the {farms.district} crop-reporting district.</p>
    <CountyChart
      kind="line" format="percent" label={`Line chart of the share of ${name}'s land in farms, ${first[0]} to ${last[0]}, with Kansas for comparison`}
      series={[{ key: "county", label: name }, { key: "state", label: "All of Kansas" }]}
      rows={farms.percentInFarms.map(([census, percent]) => ({ x: String(census), values: [percent, KANSAS_FARMS_STATE.percentInFarms[String(census) as keyof typeof KANSAS_FARMS_STATE.percentInFarms] ?? null] }))}
      height={220}
    />
    <div className={styles.tableScroll} role="group" aria-label="Farms table" tabIndex={0}><table className={styles.table}>
      <caption className={styles.source}>Share of the county&rsquo;s land in farms, census years</caption>
      <thead><tr>{farms.percentInFarms.map(([census]) => <th scope="col" key={census}>{census}</th>)}</tr></thead>
      <tbody><tr>{farms.percentInFarms.map(([census, percent]) => <td key={census}>{percent.toFixed(1)}%</td>)}</tr></tbody>
    </table></div>
    <p className={styles.source}>The share went from {first[1].toFixed(1)}% in {first[0]} to {last[1].toFixed(1)}% in {last[0]}. NASS counts every acre of a farm in the county where the operation is based, so a share can change when operations change, not only when land does, and can pass 100%. Sales are in {year} dollars. Crop-by-crop acres and yields, and cattle numbers, year by year, are in the Crops and Cattle sections below.</p>
    <p className={styles.source}>Figures: <a href={source.census.url}>{source.census.title}</a>, {source.census.publisher} (public domain), as compiled in the <a href={source.tables.url}>{source.tables.title}</a>, {source.tables.publisher}.</p>
    <p className={styles.source}>All counties in one file: <a href={KANSAS_FARMS_DOWNLOADS.dataset[0].href} download>county_farms.csv ({fileSize(KANSAS_FARMS_DOWNLOADS.dataset[0].bytes)})</a>. <a href={KANSAS_FARMS_DOWNLOADS.checksums}>Checksums</a>. From {source.dataset} ({source.release}), with checksums checked when the page is built.</p>
  </CountyFold>;
}
