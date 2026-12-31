import { CROP_LABELS, CROP_ORDER, CROPS_FIRST, CROPS_LAST, KANSAS_CROPS_DOWNLOADS, KANSAS_CROPS_SOURCE, acres, bushelsPerAcre, countyCrops, cropValue, type CropId } from "../kansas-county-crops";
import { fileSize } from "../county-history";
import { CountyChart } from "./county-charts";
import { CountyFold } from "./county-fold";
import { THING } from "../chart-colors.mjs";
import styles from "./counties.module.css";

const NUMBER = new Intl.NumberFormat("en-US");
const span = (from: number, to: number) => `${from}–${String(to).slice(-2)}`;

/** "corn for grain (113,600 acres) and winter wheat (68,800 acres)". */
function listCrops(items: { crop: CropId; acres: number }[]) {
  const words = items.map(item => `${CROP_LABELS[item.crop].toLowerCase()} (${acres(item.acres)})`);
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

const SHORT = { winter_wheat: ["Wheat", THING.wheat], corn: ["Corn", THING.corn], sorghum: ["Sorghum", THING.sorghum], soybeans: ["Soybeans", THING.soybeans] } as const;

export function CountyCropsSection({ fips, name }: { fips: string; name: string }) {
  const county = countyCrops(fips);
  if (!county) return null;
  const years = Array.from({ length: CROPS_LAST - CROPS_FIRST + 1 }, (_, k) => CROPS_FIRST + k);
  // Every crop keeps its own color and place in every county, even in years it has no value.
  const series = CROP_ORDER.map(crop => ({ key: crop, label: CROP_LABELS[crop], short: SHORT[crop][0], color: SHORT[crop][1] }));
  const rowsFor = (field: "harvested" | "yield") => years.map(year => ({
    x: String(year), values: CROP_ORDER.map(crop => cropValue(county.crops[crop], crop, field, year)),
  }));
  const compared = CROP_ORDER.filter(crop => county.crops[crop]?.early && county.crops[crop]?.late);
  const irrigated = CROP_ORDER.map(crop => ({ crop, last: county.crops[crop]?.lastIrrigated })).filter(item => item.last && item.last.share > 0)
    .sort((a, b) => b.last!.share - a.last!.share)[0];
  const missingLast = CROP_ORDER.filter(crop => county.crops[crop] && cropValue(county.crops[crop], crop, "harvested", CROPS_LAST) === null);

  return <CountyFold id="county-crops" title="Crops" gist={county.ranking[0] ? `Largest in ${county.latest}: ${CROP_LABELS[county.ranking[0].crop]}` : "Harvests by year"}>
    <p>USDA&rsquo;s National Agricultural Statistics Service estimates how much of each big Kansas field crop every county harvests, every year. {county.ranking.length > 0
      ? <>In {county.latest}, {name} harvested {listCrops(county.ranking)}.</>
      : null} {irrigated && <>In {irrigated.last!.year}, the last year NASS published it for the county, {irrigated.last!.share}% of the {CROP_LABELS[irrigated.crop].toLowerCase()} harvested here was irrigated.</>}</p>
    {compared.length > 0 && <ul className={styles.climateFacts}>
      {compared.map(crop => {
        const { early, late } = county.crops[crop]!;
        return <li key={crop}><span>{CROP_LABELS[crop]} yield</span><strong>{bushelsPerAcre(early!.yield)} → {late!.yield.toFixed(1)}</strong><em>{span(early!.from, early!.to)} against {span(late!.from, late!.to)}</em></li>;
      })}
    </ul>}

    <h4>Acres harvested each year</h4>
    <CountyChart
      kind="line" format="acres" dots={false} labelEvery={10} height={240}
      label={`Line chart of the acres of winter wheat, corn for grain, grain sorghum and soybeans harvested in ${name} each year, ${CROPS_FIRST} to ${CROPS_LAST}; years NASS did not publish are gaps in the lines`}
      series={series} rows={rowsFor("harvested")}
    />
    <h4>Yield, bushels per harvested acre</h4>
    <CountyChart
      kind="line" format="yield" dots={false} labelEvery={10} height={220}
      label={`Line chart of the yield of each crop in ${name}, bushels per harvested acre, ${CROPS_FIRST} to ${CROPS_LAST}; years NASS did not publish are gaps in the lines`}
      series={series} rows={rowsFor("yield")}
    />

    <details>
      <summary>Acres harvested, the last {county.table.length} years</summary>
      <div className={styles.tableScroll} role="group" aria-label="Crops table" tabIndex={0}><table className={styles.table}>
        <thead><tr><th scope="col">Year</th>{CROP_ORDER.map(crop => <th scope="col" key={crop}>{CROP_LABELS[crop]}</th>)}</tr></thead>
        <tbody>{county.table.map(year => <tr key={year}>
          <th scope="row">{year}</th>
          {CROP_ORDER.map(crop => { const value = cropValue(county.crops[crop], crop, "harvested", year); return <td key={crop}>{value === null ? "–" : NUMBER.format(value)}</td>; })}
        </tr>)}</tbody>
      </table></div>
    </details>
    <p className={styles.source}>A gap or a dash is a year NASS did not publish for {name}: it folds counties with too few reports, or that would disclose one farm, into a combined row for the district, so a gap is not a zero. NASS publishes fewer counties separately in recent years{missingLast.length > 0 ? `; for ${CROPS_LAST} it has no ${missingLast.map(crop => CROP_LABELS[crop].toLowerCase()).join(" or ")} figure here` : ""}, and it has no county winter wheat estimates for 2024. Yields compare each crop&rsquo;s first ten years on record with the last ten, as bushels harvested over acres harvested, in years with both. Corn and sorghum are the grain harvest; better seed, fertilizer and irrigation explain much of the rise, not weather alone.</p>
    <p className={styles.source}>Figures: <a href={KANSAS_CROPS_SOURCE.nass.url}>{KANSAS_CROPS_SOURCE.nass.title}</a>, {KANSAS_CROPS_SOURCE.nass.publisher} (public domain).</p>
    <p className={styles.source}>All counties in one file: <a href={KANSAS_CROPS_DOWNLOADS.dataset[0].href} download>county_crop_years.csv ({fileSize(KANSAS_CROPS_DOWNLOADS.dataset[0].bytes)})</a>. <a href={KANSAS_CROPS_DOWNLOADS.checksums}>Checksums</a>. From {KANSAS_CROPS_SOURCE.dataset} ({KANSAS_CROPS_SOURCE.release}).</p>
  </CountyFold>;
}
