import Link from "next/link";
import { COUNTY_PAGES, countyPage } from "../../county-pages";
import { GrainMarketBudget } from "../../field-decision-tools";
import { countyCrops, CROP_LABELS, CROP_ORDER, CROPS_LAST, KANSAS_CROPS_DOWNLOADS, KANSAS_CROPS_SOURCE } from "../../kansas-county-crops";
import { LabEnd, LabPart } from "../../labs/lab-frame.jsx";
import TradeReplay, { FreightSources } from "./trade-replay";
import styles from "./wheat-trade.module.css";
import { YieldPicture } from "./yield-picture";

export const metadata = {
  title: "Kansas grain markets and freight · Kansas Frontier Matrix",
  alternates: { canonical: "https://kansasfrontiermatrix.com/science/wheat-trade" },
  description: "See what an acre of wheat, corn, sorghum or soybeans gave in your Kansas county, work out what you would keep, and replay dated freight and trade reports.",
};

const COUNTIES = [...COUNTY_PAGES].sort((a, b) => a.name.localeCompare(b.name)).map(({ slug, name }) => ({ slug, name }));
/** Shown until a visitor picks a county: one with a long wheat record. */
const FIRST_COUNTY = "sumner";

export default async function WheatTradePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const asked = await searchParams, county = countyPage(typeof asked.county === "string" ? asked.county : "") ?? countyPage(FIRST_COUNTY)!, own = countyCrops(county.fips)!;
  const crops = CROP_ORDER.flatMap(id => { const series = own.crops[id]; return series?.yield.some(value => value !== null) ? [{ id, name: CROP_LABELS[id], first: KANSAS_CROPS_SOURCE.firsts[id], yields: series.yield }] : []; });
  return (
    <main className={`kfm-look ${styles.page}`}>
      <div className={styles.frame}>
        <YieldPicture key={county.slug} county={{ slug: county.slug, name: county.name }} counties={COUNTIES} crops={crops} start={crops.find(item => item.id === asked.crop)?.id ?? crops[0].id} />
        <LabPart title="What would I keep per acre?" hint="Starts with an example">
          <section className={styles.market} id="grain-bids">
            <p>Choose a crop, then enter your own offer, yield and costs. For basis quoted against a futures contract, see the original USDA report.</p>
            <GrainMarketBudget />
          </section>
        </LabPart>
        <LabPart title="Follow the wheat to the Gulf" hint="Dated freight and trade reports"><TradeReplay /></LabPart>
        <LabPart title="Sources and method">
          <p>Bushels an acre are for land that was harvested, as published by USDA for each county through {CROPS_LAST}. In some years USDA published no figure for a county. A county figure is not a forecast for one field.</p>
          <p>Every figure is in <a href={KANSAS_CROPS_DOWNLOADS.dataset[0].href} download>one file</a>. Kansas Frontier Matrix holds no grain prices or freight charges of its own; the links below lead to the USDA reports that do.</p>
          <FreightSources />
        </LabPart>
        <LabEnd><Link href={`/counties/${county.slug}#county-topic-farms`} prefetch={false}>Farms in {county.name}</Link><Link href={`/farm-season?county=${county.slug}`} prefetch={false}>Water in {county.name}</Link><Link href={`/datasets?set=crops&county=${county.slug}`} prefetch={false}>Download the crop table</Link><Link href="/?topic=agriculture" prefetch={false}>Agriculture and soils map</Link></LabEnd>
      </div>
    </main>
  );
}
