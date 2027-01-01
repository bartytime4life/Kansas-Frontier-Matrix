import type { Metadata } from "next";
import Link from "next/link";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import explore from "../explore/explore.module.css";
import { LabEnd, LabPart } from "../labs/lab-frame.jsx";
import { LatestBoard } from "./latest-board";

const title = "Latest Kansas numbers", description = "Road work, fires, drought, reported crime, prisons, water wells, wetlands and wildlife in Kansas, updated from each agency's own records.";
export const metadata: Metadata = {
  title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/latest` },
  openGraph: { title, description, url: `${PUBLIC_SITE_ORIGIN}/latest`, type: "website", images: [{ url: `${PUBLIC_SITE_ORIGIN}/og-guided.png`, width: 1731, height: 909, alt: "Kansas Frontier Matrix map" }] },
};

export default function Page() {
  return <main className={`kfm-look ${explore.page} ${explore.pictured}`}><div className={explore.frame}>
    <LatestBoard>
      <LabPart title="Before you use a number"><div id="before-you-use" className={explore.article}>
        <p>Each set of numbers shows its own dates and source. The totals and comparisons are worked out here from each agency&rsquo;s records. The agency has not checked them. For anything that matters, open the source.</p>
        <p>The picture compares the figures that are checked every hour, over the days we have kept. The one shown first moved most for its size.</p>
        <p className={explore.caution}>This page is not a warning service. For road closures use <a href="https://www.kandrive.gov/">KanDrive</a>. For weather and fire danger use <a href="https://www.weather.gov/">weather.gov</a> or local officials.</p>
      </div></LabPart>
      <LabEnd><Link href="/datasets">Download data</Link><Link href="/counties">County pages</Link><a href="https://www.kandrive.gov/">Road closures at KanDrive</a></LabEnd>
    </LatestBoard>
  </div></main>;
}
