import type { Metadata } from "next";
import Link from "next/link";
import { PUBLIC_SITE_ORIGIN } from "../../crawler-discovery";
import explore from "../../explore/explore.module.css";
import { CropsChart } from "./crops-chart";
import styles from "./crops.module.css";
import { CROPS_SINCE_1866, FIRST_YEAR, LAST_YEAR, SAMPLING_HISTORY, WHEAT_HISTORY } from "./crops-model";

const title = `Kansas crops since ${FIRST_YEAR}`, description = `Follow Kansas wheat, corn, sorghum and soybeans from ${FIRST_YEAR} to ${LAST_YEAR}: acres, yields and bushels for every year on record.`;
export const metadata: Metadata = { title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/labs/harvest-since-1866` } };

export default function Page() {
  return <main className={explore.page}>
    <header className={explore.header}><Link href="/labs" prefetch={false}>← Labs</Link><a href="/labs/harvest-history">Compare two harvests, 2000–2025</a></header>
    <article className={explore.article}>
      <p className={explore.kicker}>Statewide crop record</p>
      <h1>{title}</h1>
      <p>Kansas was a corn state before it was a wheat state. Pick what to show, then move along the years to see how the four big grain crops traded places.</p>
    </article>
    <CropsChart />
    <article className={explore.article}>
      <h2>Can 1880 be compared with today?</h2>
      <p>Broadly, yes. Closely, no. The way the numbers were gathered changed, so a small difference between distant years may not be real.</p>
      <ul className={styles.notes}>
        <li><strong>From 1866</strong>, volunteers in each county judged how acres and harvests had changed since the year before. The figures were tied to the latest census and revised when a new one came out.</li>
        <li><strong>From 1922</strong>, rural mail carriers handed out questionnaires, and many more farmers reported on their own farms.</li>
        <li><strong>By 1965</strong>, crop acres were also measured from randomly chosen pieces of land in all 48 connected states, the basis of modern estimates.</li>
      </ul>
      <p>This history is from USDA’s <a href={SAMPLING_HISTORY}>Sampling Methods in Agriculture (PDF)</a>. Kansas also ran its own count from 1872, and the two sometimes disagreed until they were joined in 1924, according to <a href={WHEAT_HISTORY}>Kansas Wheat History (PDF)</a>.</p>
      <h2>Reading the numbers</h2>
      <ul className={styles.notes}>
        <li>Wheat here is all wheat. Winter wheat is listed on its own only from 1909, and it was at least 98% of the crop every year since.</li>
        <li>Corn and sorghum harvests are grain only. Acres planted include fields later cut for silage, so planted minus harvested is not all crop loss.</li>
        <li>Records start later for some crops: soybeans in 1924 and sorghum in 1929. Sorghum was grown in Kansas before that; these records do not cover it.</li>
        <li>A bushel of one crop does not weigh the same as a bushel of another. Acres are the fairer way to compare crops.</li>
        <li>{LAST_YEAR + 1} is left out because its corn, sorghum and soybean figures are still forecasts.</li>
      </ul>
      <h2>Where this comes from</h2>
      <p>USDA National Agricultural Statistics Service, <a href="https://www.nass.usda.gov/datasets">Quick Stats crops file</a>, read on {CROPS_SINCE_1866.source.capturedAt}. All {LAST_YEAR - FIRST_YEAR + 1} years of wheat figures were compared with the tables in Kansas Wheat History and match. Wheat planted in 1909–1918 comes from that booklet. USDA may still revise recent years.</p>
    </article>
  </main>;
}
