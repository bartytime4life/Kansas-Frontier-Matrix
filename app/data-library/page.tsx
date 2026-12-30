import type { Metadata } from "next";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import DataLab from "../data-lab/record-lab";
import SourceRecords from "../labs/source-records/source-records.jsx";
import SiteFooter from "../site-footer";
import DataLibrary from "./library";
import { libraryPart } from "./library-address.mjs";
import LibraryParts from "./parts";
import styles from "./parts.module.css";

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const readPart = async (search: Search["searchParams"]) => { const { show } = await search; return libraryPart(new URLSearchParams(typeof show === "string" ? { show } : {})); };

export async function generateMetadata({ searchParams }: Search): Promise<Metadata> {
  const part = await readPart(searchParams);
  return { title: `${part.id === "collections" ? "" : `${part.title} · `}Data library · Kansas Frontier Matrix`,
    description: "Read the original records behind the Kansas map: what each collection holds, where it came from and how fresh it is.",
    alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/data-library` } };
}

export default async function LibraryPage({ searchParams }: Search) {
  const { id } = await readPart(searchParams);
  if (id === "collections") return <DataLibrary />;
  return <main className={`kfm-look ${styles.frame}`} tabIndex={0} aria-labelledby="data-library-heading">
    <div className={styles.top}><header className="kfm-start"><h1 id="data-library-heading">Data library</h1><p>{id === "close" ? "Open one collection, check what it holds and what is missing, and turn it into a short research brief." : "Look up original records from one outside archive at a time."}</p></header>
      <LibraryParts open={id} /></div>
    {id === "close" ? <DataLab /> : <SourceRecords />}
    <SiteFooter />
  </main>;
}
