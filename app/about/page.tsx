import type { Metadata } from "next";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import Link from "next/link";
import "./about.css";
import buildIdentity from "../build-info.generated.json";

export const metadata: Metadata = {
  title: "About · Kansas Frontier Matrix",
  description: "What Kansas Frontier Matrix is, how to use it, what its labels mean and where the records come from.",
  alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/about` },
};

const labels = [
  ["Official figure", "The number an agency published. We show its date and who published it."],
  ["Estimate or model", "Worked out from samples or a model, such as many census and drought figures. The page says so."],
  ["Forecast", "An official forecast, clearly marked. We never make one of our own."],
  ["Preliminary", "The agency may still correct it. River readings from this week are an example."],
  ["Withheld", "The agency has a figure but keeps it back, often to protect a farm or a business."],
  ["Not recorded", "There is no figure. A gap is never shown as zero."],
] as const;

const referenceSources = [
  ["U.S. Census Bureau: maps and boundaries", "https://tigerweb.geo.census.gov/", "County lines, population and housing."],
  ["USGS: The National Map", "https://www.usgs.gov/the-national-map-data-delivery/gis-data-download", "Elevation, rivers, roads and place names."],
  ["USGS: water data", "https://waterdata.usgs.gov/", "River gauges and wells."],
  ["NOAA: climate at a glance", "https://www.ncei.noaa.gov/access/monitoring/climate-at-a-glance/", "Temperature, rain and drought since 1895."],
  ["USDA: crops and cattle", "https://www.nass.usda.gov/Statistics_by_State/Kansas/", "Harvests, acres and cattle by county."],
  ["Kansas Department of Transportation: maps", "https://www.ksdot.gov/about/our-organization/divisions/planning-and-development/kansas-maps-and-gis-resources", "Roads, bridges and traffic counts."],
  ["AirNow: what the air quality index means", "https://www.airnow.gov/aqi/aqi-basics", "How to read the colors and numbers."],
] as const;

export default function AboutPage() {
  const repositoryUrl = "https://github.com/bartytime4life/Kansas-Frontier-Matrix";
  const sourceUrl = buildIdentity.sourceCommit ? `${repositoryUrl}/tree/${buildIdentity.sourceCommit}` : repositoryUrl;
  return <div className="kfm-look about-page">
    <a className="skip-link" href="#about-main">Skip to the guide</a>
    <main className="about-content" id="about-main" tabIndex={-1}>
      <header className="kfm-start">
        <h1>About</h1><p>Kansas Frontier Matrix shows public records about Kansas, now and in the past, and says where each one came from.</p>
      </header>

      <nav className="about-section-links" aria-label="On this page"><a href="#workflow">How to use it</a><a href="#labels">What the labels mean</a><a href="#sources">Where it comes from</a><a href="#project">Contact and code</a></nav>

      <section className="about-section" id="workflow">
        <div className="about-section-heading"><h2>Start with a question, finish with a report</h2></div>
        <div className="about-workflow-grid">
          <article><span>1</span><h3>Pick a place</h3><p>Search for a county or a town on <Link href="/kansas">the map</Link>, or choose one from <Link href="/counties">all 105 counties</Link>.</p></article>
          <article><span>2</span><h3>Pick a topic</h3><p>Weather, Water, Farms, People, Ground or History. The map and the county page answer with one figure first.</p></article>
          <article><span>3</span><h3>Compare it</h3><p>Go back in time, or set <Link href="/compare">two counties or two years</Link> side by side.</p></article>
          <article><span>4</span><h3>Take it with you</h3><p><Link href="/datasets">Download the table</Link>, print a county page or build <Link href="/labs/reports">a report</Link>. All of it is free.</p></article>
        </div>
      </section>

      <section className="about-section" id="labels">
        <div className="about-section-heading"><h2>What the labels mean</h2></div>
        <div className="about-state-table">{labels.map(([label, meaning]) => <article key={label}><strong>{label}</strong><p>{meaning}</p></article>)}</div>
      </section>

      <section className="about-section" id="limits">
        <div className="about-section-heading"><h2>What it can’t tell you</h2></div>
        <ul className="about-list">
          <li>Two things near each other on a map, or rising together on a chart, may have nothing to do with each other.</li>
          <li>It is not a survey, a property record or a legal map, and it does not replace official warnings. For those, go to <a href="https://www.weather.gov/">weather.gov</a>.</li>
          <li>Ask KFM can be wrong or leave things out. Check its answers against the page it names.</li>
          <li>Records about private people, and exact places that need protecting, are left out.</li>
        </ul>
      </section>

      <section className="about-section" id="sources">
        <div className="about-section-heading"><h2>Where it comes from</h2><p>Every figure names its source beside it. These are the ones used most. <Link href="/science?show=sources">See every source</Link>.</p></div>
        <div className="about-reference-list">
          {referenceSources.map(([title, href, note]) => <article key={href}><div><h3>{title}</h3><p>{note}</p></div><a href={href} target="_blank" rel="noreferrer" aria-label={`Open ${title}`}>Open <span aria-hidden="true">↗</span></a></article>)}
        </div>
      </section>

      <section className="about-section" id="project">
        <div className="about-section-heading"><h2>Contact and code</h2></div>
        <p>Kansas Frontier Matrix is made by Andy Barta. To ask a question or report a mistake, write to <a href="mailto:Andy.barta.pro@gmail.com">Andy.barta.pro@gmail.com</a>.</p>
        <details className="about-history"><summary>For developers</summary>
          <ul><li><a href={sourceUrl}>{buildIdentity.sourceCommit ? "The code this site was built from" : "The project’s code"}</a></li><li><a href={`${repositoryUrl}/blob/main/CONTRIBUTING.md`}>How to contribute</a></li><li><a href="/api/build">Build details</a></li></ul>
          <p className="about-build-note">Build check: <code>{buildIdentity.sourceDigest}</code></p>
        </details>
      </section>
    </main>
  </div>;
}
