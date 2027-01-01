import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import { guideMapHref, landingGuide } from "../landing-guides";
import { LabEnd, LabPart } from "../labs/lab-frame.jsx";
import { OFFICIAL_CONTEXT_BY_ID } from "../live-context";
import styles from "./explore.module.css";

export function guideMetadata(slug: string): Metadata {
  const guide = landingGuide(slug);
  if (!guide) return {};
  const url = `${PUBLIC_SITE_ORIGIN}/explore/${guide.slug}`;
  return {
    title: `${guide.title} · Kansas Frontier Matrix`,
    description: guide.description,
    alternates: { canonical: url },
    openGraph: { title: guide.title, description: guide.description, url, type: "website", images: [{ url: `${PUBLIC_SITE_ORIGIN}/og-guided.png`, width: 1731, height: 909, alt: "Kansas Frontier Matrix map" }] },
    twitter: { card: "summary_large_image", title: guide.title, description: guide.description, images: [`${PUBLIC_SITE_ORIGIN}/og-guided.png`] },
  };
}

/** With an `opening`, the page starts on a picture of its own and its words wait in closed parts below. */
export function GuidePage({ slug, opening, method }: { slug: string; opening?: ReactNode; method?: ReactNode }) {
  const guide = landingGuide(slug);
  if (!guide) notFound();
  const href = guideMapHref(guide);
  const ideas = <ul className={styles.ideas}>{guide.ideas.map(idea => <li key={idea}>{idea}</li>)}</ul>;
  const layers = <ul className={styles.layers}>{guide.layers.map(id => {
    const source = OFFICIAL_CONTEXT_BY_ID[id];
    return <li key={id}><strong>{source.title}</strong><span>{source.organization}</span><p>{source.legend}</p>
      <a href={source.sourceUrl} target="_blank" rel="noreferrer">Provider page ↗</a></li>;
  })}</ul>;
  const caution = <p className={styles.caution}>{guide.caution} These layers come straight from their sources, and we have not checked them.</p>;
  if (opening) return <main className={`kfm-look ${styles.page} ${styles.pictured}`}><div className={styles.frame}>
    {opening}
    <LabPart title="What the big map shows" hint="And things to try there"><div className={styles.article}>{guide.intro.map(paragraph => <p key={paragraph.slice(0, 40)}>{paragraph}</p>)}{ideas}</div></LabPart>
    <LabPart title="Sources and method"><div id="sources" className={styles.article}>{method}{layers}{caution}</div></LabPart>
    <LabEnd><a href={href}>Open the big map of Kansas</a>{guide.relatedLab && <Link href={guide.relatedLab.href}>{guide.relatedLab.label}</Link>}</LabEnd>
  </div></main>;
  return <main className={`kfm-look ${styles.page}`}>
    <article className={styles.article}>
      <p className={styles.kicker}>{guide.kicker}</p>
      <h1>{guide.title}</h1>
      {guide.intro.map(paragraph => <p key={paragraph.slice(0, 40)}>{paragraph}</p>)}
      <p><a className={styles.cta} href={href}>Open this map →</a></p>
      <h2>Things to try</h2>
      {ideas}
      {guide.relatedLab && <p><Link href={guide.relatedLab.href}>{guide.relatedLab.label} →</Link></p>}
      <h2>What the map shows</h2>
      {layers}
      {caution}
      <p><a className={styles.cta} href={href}>Open this map →</a></p>
    </article>
  </main>;
}
