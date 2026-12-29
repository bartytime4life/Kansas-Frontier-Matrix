import Link from "next/link";
import climate from "../labs/heat-and-rain/snapshot-manifest.json";
import drought from "../labs/county-drought/snapshot-manifest.json";
import soil from "../labs/soil-profile/snapshot-manifest.json";
import air from "../labs/daily-air-quality/snapshot-manifest.json";
import sunlight from "../labs/sunlight-and-sky/snapshot-manifest.json";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import { atlasScienceDirectory } from "./atlas-directory.mjs";
import { nativeScienceDirectory } from "./science-directory.mjs";
import ScienceDataCoverage from "./science-data-coverage";
import ScienceLauncher from "./science-launcher";
import styles from "./science.module.css";
import { PageTools } from "../page-tools";

export const metadata = {
  title: "Labs · Kansas Frontier Matrix",
  description: "Find Kansas science labs, data workspaces, and reports in one searchable catalogue.",
  alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/science` },
};

export default function SciencePage() {
  const manifests = { climate, drought, soil, air, sunlight };
  const entries = atlasScienceDirectory(nativeScienceDirectory(manifests));
  return <main className={`kfm-look ${styles.page}`}><div className={styles.frame}>
    <header className="kfm-start">
      <h1>Labs</h1>
      <p>Pick a lab to look into Kansas weather, water, farms, land and people.</p>
      <PageTools><Link href="/field-lab">Open the Field Lab</Link><a href="#find-a-lab">Find a lab</a><a href="#data-coverage">Data coverage</a></PageTools>
    </header>
    <ScienceLauncher entries={entries} />
    <div className={styles.shortcuts}>
        <Link href="/compare?what=years">Compare two years <span aria-hidden="true">↗</span></Link>
        <Link href="/compare?what=places">Explore a county <span aria-hidden="true">↗</span></Link>
        <Link href="/compare?what=records">Compare annual signals <span aria-hidden="true">↗</span></Link>
        <Link href="/satellites">Explore satellite layers <span aria-hidden="true">↗</span></Link>
      </div>
    <ScienceDataCoverage manifests={manifests} />
    <section className={styles.reading} aria-labelledby="science-reading-heading">
      <div><h2 id="science-reading-heading">Work with the evidence</h2><p>Open a lab to inspect its source, date range, and gaps. Use the research notebook to save a view or return to an investigation on this device.</p></div>
      <Link href="/labs/notebook">Research notebook ↗</Link>
      <Link href="/science/services">Request custom work ↗</Link>
    </section>
  </div></main>;
}
