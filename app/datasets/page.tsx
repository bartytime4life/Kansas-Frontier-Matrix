import type { Metadata } from "next";
import Link from "next/link";
import { fileSize } from "../county-history";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import { DATASET_GROUPS } from "../dataset-downloads";
import { DownloadCheck } from "./download-check";
import explore from "../explore/explore.module.css";
import nav from "../site-navigation.module.css";
import styles from "./datasets.module.css";

const title = "Dataset downloads", description = "Download every Kansas dataset released on this site as free CSV and map files: population, jobs, crops, climate, storms, rivers, groundwater and more, by county.";
const url = `${PUBLIC_SITE_ORIGIN}/datasets`;
export const metadata: Metadata = {
  title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: url },
  openGraph: { title, description, url, type: "website", images: [{ url: `${PUBLIC_SITE_ORIGIN}/og-guided.png`, width: 1731, height: 909, alt: "Kansas Frontier Matrix map" }] },
};

const datasets = DATASET_GROUPS.flatMap(group => group.datasets);
const files = datasets.flatMap(dataset => dataset.files);
const references = datasets.flatMap(({ id, release, files }) => files.map(({ name, bytes, sha256 }) => ({ id, release, name, bytes, sha256 })));

export default function Page() {
  return <main className={explore.page}>
    <header className={explore.header} style={{ maxWidth: 1112 }}><Link href="/">← Kansas map</Link><Link href="/knowledge">Search the datasets</Link></header>
    <div className={explore.index} style={{ maxWidth: 1112 }}>
      <h1>Dataset downloads</h1>
      <p>All {datasets.length} datasets released on this site, in {files.length} files. They are free and need no account. CSV files open in Excel, Google Sheets or any spreadsheet. GeoJSON files are map shapes, for mapping software such as QGIS.</p>
      <p>To see the same figures for one county, open its <Link href="/counties">county page</Link>.</p>
      <nav className={nav.jump} aria-label="Subjects">{DATASET_GROUPS.map(group => <a key={group.id} href={`#${group.id}`}>{group.title}</a>)}</nav>
      <DownloadCheck references={references} />
    </div>
    {DATASET_GROUPS.map(group => <section key={group.id} id={group.id} className={nav.section} aria-labelledby={`${group.id}-title`}>
      <h2 id={`${group.id}-title`}>{group.title}</h2>
      {group.datasets.map(dataset => <article key={dataset.id} id={`dataset-${dataset.id}`} className={styles.dataset} aria-labelledby={`dataset-${dataset.id}-title`}>
        <h3 id={`dataset-${dataset.id}-title`}>{dataset.title}</h3>
        <p className={styles.years}>{dataset.years}</p>
        <p>{dataset.about}</p>
        <ul className={styles.files}>{dataset.files.map(file => <li key={file.href}>
          <a href={file.href} download aria-label={`Download ${file.name}, ${dataset.title}, ${file.format}, ${fileSize(file.bytes)}`}>{file.name}</a>
          <span className={styles.size}>{file.format} · {fileSize(file.bytes)}</span>
          <span className={styles.about}>{file.about}</span>
        </li>)}</ul>
        {dataset.know && <p className={styles.know}><strong>Good to know:</strong> {dataset.know}</p>}
        <details><summary>Source, terms and checksums<span className={styles.hidden}> for {dataset.title}</span></summary>
          <dl>
            <dt>Source</dt><dd>{dataset.sources.map(source => <span key={source.url}><a href={source.url}>{source.title}</a>, {source.publisher}</span>)}</dd>
            <dt>Terms</dt><dd>{dataset.terms.text}{dataset.terms.url && <> <a href={dataset.terms.url}>Read the license</a></>}</dd>
            <dt>Release</dt><dd><code>{dataset.release}</code></dd>
            <dt>SHA-256</dt><dd>{dataset.files.map(file => <span key={file.name}>{file.name}<br /><code>{file.sha256}</code></span>)}<span><a href={dataset.checksums}>Checksum file</a></span></dd>
          </dl>
        </details>
      </article>)}
    </section>)}
  </main>;
}
