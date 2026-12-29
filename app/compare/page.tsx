import type { Metadata } from "next";
import Link from "next/link";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import CountyObservatory from "../labs/observatory/CountyObservatory.jsx";
import SignalStudio from "../labs/signals/SignalStudio.jsx";
import ScienceComparison from "../science/compare/comparison-client";
import { COMPARE_CHOICES, compareChoice } from "./compare-address.mjs";
import styles from "./compare.module.css";

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const TITLES: Record<string, [title: string, about: string]> = {
  places: ["Compare two places", "Two Kansas counties side by side: people, income, schooling, bridges and air quality."],
  years: ["Compare two years", "Two years of rain, drought, air quality and sunlight in Topeka, Wichita or Dodge City."],
  records: ["Compare two records", "Two yearly Kansas records on one chart, to see whether they rise and fall together."],
};

export async function generateMetadata({ searchParams }: Search): Promise<Metadata> {
  const { id } = compareChoice((await searchParams).what), [title, description] = TITLES[id];
  return { title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/compare` } };
}

export default async function ComparePage({ searchParams }: Search) {
  const chosen = compareChoice((await searchParams).what).id;
  return <main className={`kfm-look kfm-paper ${styles.page}`} data-compare={chosen}>
    <header className={`kfm-start ${styles.start}`}><h1>Compare</h1><p>Pick two of something in Kansas and see how they differ.</p></header>
    <nav className={`kfm-own ${styles.choices}`} aria-label="What to compare">{COMPARE_CHOICES.map(({ id, title, about }) =>
      <Link key={id} href={`/compare?what=${id}`} prefetch={false} aria-current={id === chosen ? "page" : undefined}><b>{title}</b><span>{about}</span></Link>)}</nav>
    {chosen === "places" ? <CountyObservatory /> : chosen === "years" ? <ScienceComparison /> : <SignalStudio />}
  </main>;
}
