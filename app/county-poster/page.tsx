import type { Metadata } from "next";
import Link from "next/link";
import { COUNTY_HISTORY_SOURCE, countyHistory, historyDate } from "../county-history";
import { COUNTY_PAGES, countyPage, countyPath } from "../county-pages";
import { DESIGNS, SIZES, pickDesign, pickSize, posterFile, posterHref, posterSvg, type PosterCounty } from "../county-poster";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import { KANSAS_CLIMATE_SOURCE, RECENT_PERIOD, climateAnomalies, climateSummary, countyClimate } from "../kansas-county-climate";
import { KANSAS_MAP } from "../kansas-county-map";
import { kansasDay } from "../kansas-guess";
import { countyPlaces } from "../kansas-places";
import { countyPreview } from "../share-pictures";
import explore from "../explore/explore.module.css";
import { PosterActions } from "./poster-actions";
import styles from "./poster.module.css";

const title = "County posters and postcards", description = "Make a free poster or postcard of any Kansas county: its climate stripes since 1895, its population since 1860, or its shape. Print it or save it, with the source and date on every one.";
const url = `${PUBLIC_SITE_ORIGIN}/county-poster`;
type Search = Promise<Record<string, string | string[] | undefined>>;
/** A link that names a county shows that county's own picture. */
export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const { county } = await searchParams;
  return {
    title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", images: [{ url: `${PUBLIC_SITE_ORIGIN}/og-guided.png`, width: 1731, height: 909, alt: "Kansas Frontier Matrix map" }] },
    ...countyPreview(county, `${url}?county=${county}`, "posters and postcards"),
  };
}

// Shown until a visitor picks a county.
const EXAMPLE = "riley";

function posterCounty(slug: string): PosterCounty {
  const county = countyPage(slug)!, history = countyHistory(county.fips)!, climate = countyClimate(county.fips)!, summary = climateSummary(climate);
  const { boundaries, population } = COUNTY_HISTORY_SOURCE, { years, baseline, edition, noaa } = KANSAS_CLIMATE_SOURCE;
  const counted = countyPlaces(county.fips).filter(place => place.latest?.[0] === 2020), day = edition.slice(-8);
  return {
    name: county.name, fips: county.fips, created: historyDate(history.created), areaSqMi: history.versions.at(-1)!.areaSqMi,
    largest: counted.length ? counted.reduce((most, place) => place.latest![1] > most.latest![1] ? place : most).name : null,
    climate: {
      first: years[0], last: years[1], departures: climateAnomalies(climate).temp, baseline: baseline.join("–"), recent: RECENT_PERIOD.join("–"),
      recentTemp: summary.recentTemp, warming: summary.warming, publisher: noaa.publisher,
      edition: `edition of ${historyDate(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}`)}`,
    },
    people: history.population, peopleSource: population.publisher,
    shape: history.versions.at(-1)!.path, boundarySource: "Atlas of Historical County Boundaries, Newberry Library", license: boundaries.license,
    map: { width: KANSAS_MAP.width, height: KANSAS_MAP.height, counties: KANSAS_MAP.counties.map(({ fips, path }) => ({ fips, path })) },
  };
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const asked = await searchParams, design = pickDesign(asked.design), size = pickSize(asked.size);
  const county = (typeof asked.county === "string" ? countyPage(asked.county) : undefined) ?? countyPage(EXAMPLE)!, { slug, name } = county;
  const sheet = SIZES.find(item => item.id === size)!, svg = posterSvg(posterCounty(slug), design, size, historyDate(kansasDay(new Date().getTime())));
  const { boundaries, population } = COUNTY_HISTORY_SOURCE, { noaa } = KANSAS_CLIMATE_SOURCE;
  return <main className={explore.page}>
    <header className={explore.header} style={{ maxWidth: 1112 }}><Link href="/">← Kansas map</Link><Link href="/counties">All 105 counties</Link></header>
    <div className={styles.wide}>
      <p className={explore.kicker}>FREE TO PRINT</p>
      <h1>{title}</h1>
      <p>Pick a county and a picture, then print it or save it. Every one carries its source and date.</p>
      <div className={styles.columns}>
        <div>
          <form key={`${slug} ${design} ${size}`} className={styles.form} action="/county-poster">
            <label>County
              <select name="county" defaultValue={slug}>{COUNTY_PAGES.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select>
            </label>
            <input type="hidden" name="design" value={design} /><input type="hidden" name="size" value={size} />
            <button type="submit">Show county</button>
          </form>
          <nav aria-label="Picture"><h2>Picture</h2><ul className={styles.choices}>{DESIGNS.map(item => <li key={item.id}>
            <Link href={posterHref(slug, item.id, size)} prefetch={false} scroll={false} aria-current={item.id === design ? "true" : undefined}><strong>{item.title}</strong><span>{item.about}</span></Link>
          </li>)}</ul></nav>
          <nav aria-label="Size"><h2>Size</h2><ul className={styles.choices}>{SIZES.map(item => <li key={item.id}>
            <Link href={posterHref(slug, design, item.id)} prefetch={false} scroll={false} aria-current={item.id === size ? "true" : undefined}><strong>{item.title}</strong><span>{item.about}</span></Link>
          </li>)}</ul></nav>
        </div>
        <section aria-labelledby="poster-preview">
          <h2 id="poster-preview">{name}</h2>
          <div className={`kfm-print-sheet ${styles.sheet}`} data-size={size} dangerouslySetInnerHTML={{ __html: svg }} />
          <PosterActions key={posterFile(slug, design, size)} svg={svg} file={posterFile(slug, design, size)} width={sheet.pixels} height={Math.round(sheet.pixels * sheet.height / sheet.width)} />
          <p className={styles.note}><Link href={countyPath(county)}>See every number for {name} →</Link></p>
        </section>
      </div>
    </div>
    {/* Printing the page prints only the sheet, whether from the button or the browser's own menu. The site's report styles hide
        everything in print, so the sheet is made visible again. */}
    <style>{`@media print {
  @page { size: ${size === "poster" ? "portrait" : "landscape"}; margin: .4in; }
  body *:not(:has(.kfm-print-sheet)):not(.kfm-print-sheet):not(.kfm-print-sheet *) { display: none !important; }
  .kfm-print-sheet, .kfm-print-sheet * { visibility: visible !important; }
  html, body, body *:has(.kfm-print-sheet) { display: block !important; position: static !important; width: auto !important; max-width: none !important; height: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; border: 0 !important; overflow: visible !important; background: #fff !important; }
}`}</style>
    <article className={explore.article}>
      <h2>Printing</h2>
      <p>The poster is drawn for 18 by 24 inches and shrinks to fit letter paper. For a print shop, save the SVG file, which stays sharp at any size. The postcard prints at 6 by 4 inches on any sheet. Heavy paper works best, and the back is left blank for a note.</p>
      <h2>What you can do with them</h2>
      <p>They are free to print, share and hang up. The county shape poster comes from a library atlas licensed <a href={boundaries.licenseUrl}>{boundaries.license}</a>, so it may be shared with its credit line but not sold.</p>
      <h2>Where the pictures come from</h2>
      <p>The stripes use the <a href={noaa.url}>{noaa.title}</a>, {noaa.publisher}. They are estimates for the whole county, made from weather station records, not readings from one thermometer.</p>
      <p>The population poster uses the <a href={population.url}>{population.title}</a>, {population.publisher}.</p>
      <p>Outlines are simplified from the <a href={boundaries.url}>{boundaries.title}</a>, {boundaries.publisher}. For the land&rsquo;s earlier history, see the <Link href="/labs/treaty-lands">treaty map and timeline</Link>.</p>
    </article>
  </main>;
}
