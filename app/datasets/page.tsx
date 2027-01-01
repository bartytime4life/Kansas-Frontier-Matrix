import type { Metadata } from "next";
import Link from "next/link";
import { COUNTY_PAGES } from "../county-pages";
import { fileSize } from "../county-history";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import { DATASET_GROUPS, type DatasetFile } from "../dataset-downloads";
import { TABLE_VIEWS, tableView, viewsOf } from "../data-tables";
import { NO_VALUE, PAGE_ROWS, tableFile, tablePage } from "../table-rows";
import { CountyChoice, OlderLinks } from "./county-choice";
import { DownloadCheck } from "./download-check";
import styles from "./datasets.module.css";

const title = "Data", description = "Choose a topic, see the table and download it. Free Kansas figures by county: weather, rivers, crops, people, jobs, earthquakes and history.";
const url = `${PUBLIC_SITE_ORIGIN}/datasets`;
export const metadata: Metadata = {
  title: "Data · Kansas Frontier Matrix", description, alternates: { canonical: url },
  openGraph: { title, description, url, type: "website", images: [{ url: `${PUBLIC_SITE_ORIGIN}/og-guided.png`, width: 1731, height: 909, alt: "Kansas Frontier Matrix map" }] },
};

type Query = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const datasets = DATASET_GROUPS.flatMap(group => group.datasets);
const files = datasets.flatMap(dataset => dataset.files);
const references = datasets.flatMap(({ id, release, files }) => files.map(({ name, bytes, sha256 }) => ({ id, release, name, bytes, sha256 })));
const COUNTIES = [...COUNTY_PAGES].sort((a, b) => a.name.localeCompare(b.name)).map(({ slug, name, fips }) => ({ slug, name, fips }));
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const count = (value: number) => value.toLocaleString("en-US");
const NUMBERS = ["number", "dollars", "percent"];

export default async function Page({ searchParams }: Query) {
  const query = await searchParams, askedSet = one(query.set), askedTopic = one(query.topic);
  const group = DATASET_GROUPS.find(item => item.datasets.some(set => set.id === askedSet)) ?? DATASET_GROUPS.find(item => item.id === askedTopic) ?? DATASET_GROUPS[0];
  const set = group.datasets.find(item => item.id === askedSet) ?? group.datasets[0], view = tableView(set.id, one(query.file)), file = tableFile(view);
  const county = COUNTIES.find(item => item.slug === one(query.county)) ?? null, asked = /^[1-9]\d{0,4}$/.test(one(query.page)) ? Number(one(query.page)) : 1;
  const table = tablePage(view, { fips: county?.fips, page: asked, sectors: TABLE_VIEWS.find(item => item.file === "sectors") });
  const here = county && table.hasCounties ? county : null;
  const at = (part: Record<string, string>) => `/datasets?${new URLSearchParams({ ...part, ...(county ? { county: county.slug } : {}) })}`;
  const steps = (page: number) => at({ set: set.id, file: view.file, ...(page > 1 ? { page: String(page) } : {}) });
  const first = (table.page - 1) * PAGE_ROWS + 1, others = set.files.filter(item => item !== file), named = (item: DatasetFile) => viewsOf(set.id).find(other => `${other.file}.csv` === item.name);

  return <main className={`kfm-look kfm-paper ${styles.page}`}>
    <OlderLinks />
    <header className={`kfm-start ${styles.start}`}><h1>Data</h1><p>Choose a topic, see the table, take it with you. Everything here is free and needs no account.</p></header>
    <nav className={styles.topics} aria-label="Topics">{DATASET_GROUPS.map(item => <Link key={item.id} href={at({ topic: item.id })} prefetch={false} scroll={false} aria-current={item === group ? "true" : undefined}>{item.title}</Link>)}</nav>
    {group.datasets.length > 1 && <nav className={styles.sets} aria-label={`Tables about ${group.title.toLowerCase()}`}>{group.datasets.map(item => <Link key={item.id} href={at({ set: item.id })} prefetch={false} scroll={false} aria-current={item === set ? "true" : undefined}>{item.title}</Link>)}</nav>}

    <section className={styles.table} aria-labelledby="data-table-title">
      <h2 id="data-table-title">{set.title}{here && ` in ${here.name}`}</h2>
      <p>{view.label}. {file.about}</p>
      <div className={styles.tools}>
        {table.hasCounties && <form action="/datasets"><input type="hidden" name="set" value={set.id} /><input type="hidden" name="file" value={view.file} />
          <label htmlFor="data-county">County</label><div><CountyChoice chosen={here?.slug ?? ""} counties={COUNTIES} /><button type="submit">Show</button></div></form>}
        <div className={styles.take}>
          {here && table.total > 0 && <a className="kfm-button kfm-main" href={`/api/county-table?${new URLSearchParams({ set: set.id, file: view.file, county: here.slug })}`} download>Download {here.name}</a>}
          <a className={here && table.total > 0 ? "kfm-button" : "kfm-button kfm-main"} href={file.href} download>Download {here ? "every county" : "this table"}<span>CSV, {fileSize(file.bytes)}</span></a>
        </div>
      </div>
      {table.total ? <>
        <p className={styles.count}>{count(first)} to {count(first + table.rows.length - 1)} of {count(table.total)} rows{view.newest && ", newest first"}</p>
        <div className={styles.scroll} role="region" aria-labelledby="data-table-title" tabIndex={0}><table>
          <thead><tr>{table.columns.map(([name, label, kind]) => <th key={name} scope="col" className={NUMBERS.includes(kind) ? styles.figure : undefined}>{label}</th>)}</tr></thead>
          <tbody>{table.rows.map((row, i) => <tr key={i}>{row.map((value, j) => { const [name, , kind] = table.columns[j], own = NUMBERS.includes(kind) ? styles.figure : ["year", "date", "decade", "month"].includes(kind) ? styles.short : ["change", "place", "designated_area"].includes(name) ? styles.wide : undefined, inside = value === NO_VALUE ? <><span aria-hidden="true">{value}</span><span className={styles.hidden}>no figure</span></> : value; return j ? <td key={j} className={own}>{inside}</td> : <th key={j} scope="row" className={own}>{inside}</th>; })}</tr>)}</tbody>
        </table></div>
        {table.pages > 1 && <nav className={styles.steps} aria-label="More rows">{table.page > 1 && <Link href={steps(table.page - 1)} prefetch={false} scroll={false}>Previous</Link>}<span>Page {count(table.page)} of {count(table.pages)}</span>{table.page < table.pages && <Link href={steps(table.page + 1)} prefetch={false} scroll={false}>Next</Link>}</nav>}
      </> : <p role="status" className={styles.empty}>This table has no rows for {here?.name}. That means no figure was published, not zero.</p>}
      {(set.know || table.blanks || table.more > 0) && <p className={styles.know}><strong>Good to know:</strong> {set.know} {table.blanks && `${NO_VALUE} means no figure was published. `}{table.more > 0 && `The file has ${table.more} more ${table.more === 1 ? "column" : "columns"}.`}</p>}
      {others.length > 0 && <div className={styles.others}><h3>Also here</h3><ul>{others.map(item => { const other = named(item); return <li key={item.name}>
        {other ? <Link href={at({ set: set.id, file: other.file })} prefetch={false} scroll={false}>{other.label}</Link> : <a href={item.href} download>Map shapes, {fileSize(item.bytes)}</a>}<p>{item.about}</p></li>; })}</ul></div>}
      <details className={styles.more}><summary>Source and method</summary><dl>
        <dt>Years</dt><dd>{set.years}</dd>
        <dt>Source</dt><dd>{set.sources.map(source => <span key={source.url}><a href={source.url}>{source.title}</a>, {source.publisher}</span>)}</dd>
        <dt>Terms</dt><dd>{set.terms.text}{set.terms.url && <> <a href={set.terms.url}>Read the license</a></>}</dd>
        <dt>Release</dt><dd><code>{set.release}</code></dd>
        <dt>File checks</dt><dd>{set.files.map(item => <span key={item.name}>{item.name}<br /><code>{item.sha256}</code></span>)}{set.checksums.map((href, i) => <span key={href}><a href={href}>File checks{i > 0 ? ` ${i + 1}` : ""}</a></span>)}</dd>
      </dl></details>
    </section>

    <section className={styles.next} aria-labelledby="data-next"><h2 id="data-next">More</h2><ul>
      <li>{here ? <Link href={`/counties/${here.slug}#county-topic-${group.id}`}>{here.name}’s own page</Link> : <Link href="/compare">Compare two counties</Link>}<p>{here ? "The same figures as pictures and plain sentences." : "The same figures, side by side."}</p></li>
      <li><Link href="/data-library">The record collections</Link><p>The original records behind the site, and old newspapers.</p></li>
    </ul>
      <details className={styles.more}><summary>All {files.length} files in one list</summary><ul className={styles.files}>{DATASET_GROUPS.map(item => <li key={item.id}><h3>{item.title}</h3><ul>{item.datasets.flatMap(dataset => dataset.files.map(entry => <li key={entry.href}><a href={entry.href} download>{entry.name}</a><span>{dataset.title} · {entry.format} · {fileSize(entry.bytes)}</span></li>))}</ul></li>)}</ul>
        <p>CSV files open in any spreadsheet. GeoJSON files are map shapes, for mapping software.</p></details>
      <DownloadCheck references={references} />
    </section>
  </main>;
}
