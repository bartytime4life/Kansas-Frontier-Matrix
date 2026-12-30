import type { Metadata } from "next";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import explore from "../explore/explore.module.css";
import { EVERYTHING, SITE_PAGES } from "../site-pages";
import { EverythingList } from "./everything-list";

export const metadata: Metadata = {
  title: `${EVERYTHING.title} · Kansas Frontier Matrix`,
  description: "Every page on Kansas Frontier Matrix in one list you can search: the map, county pages, history, games, science labs, and research and data tools.",
  alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/all-pages` },
};

export default function AllPages() {
  return <main className={`kfm-look ${explore.page}`}>
    <div className={explore.index} style={{ maxWidth: 1112 }}>
      <h1>{EVERYTHING.title}</h1>
      <p>All {SITE_PAGES.length} pages in one list, plus one for each of the 105 counties.</p>
    </div>
    <EverythingList />
  </main>;
}
