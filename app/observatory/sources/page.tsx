import Link from "next/link";
import { SOURCE_DOWNLOADS } from "../../source-downloads";
import { OFFICIAL_CONTEXT_SOURCES } from "../../live-context";
import { SCIENCE_EVENTS, SCIENCE_SUPPORT_LABELS } from "../../science-events";
import SiteFooter from '../../site-footer';
const refs = [
  ["Iowa Environmental Mesonet", "NEXRAD composites: construction, history and limitations", "https://mesonet.agron.iastate.edu/docs/nexrad_composites/", "Read on September 10, 2026"],
  ["Iowa Environmental Mesonet", "OGC web services", "https://mesonet.agron.iastate.edu/ogc/", "What the service offers"],
  ["NOAA NCEI", "Next Generation Weather Radar (NEXRAD)", "https://www.ncei.noaa.gov/products/radar/next-generation-weather-radar", "Official archive access"],
  ["NOAA NESDIS", "Hazard Mapping System smoke product", "https://www.ospo.noaa.gov/products/land/hms.html", "Product documentation"],
  ["NOAA NESDIS", "HMS smoke KML archive", "https://satepsanone.nesdis.noaa.gov/pub/FIRE/web/HMS/Smoke_Polygons/KML/", "One file a day, 2005 to 2026"],
  ["NOAA / AWS Open Data", "High-Resolution Rapid Refresh archive", "https://registry.opendata.aws/noaa-hrrr-pds/", "Forecast archive"],
  ["NASA GIBS", "Available visualizations", "https://nasa-gibs.github.io/gibs-api-docs/available-visualizations/", "Daily imagery and time-dimension documentation"],
  ["USGS", "Water Data APIs", "https://api.waterdata.usgs.gov/", "Read on September 10, 2026"],
  ["Kansas Geological Survey", "Geology and mineral resources", "https://kgs.ku.edu/geology-and-mineral-resources", "Official mapped-geology source"],
  ["Kansas Geological Survey", "State Geology GeMS: Map Unit Polys (14)", "https://services2.arcgis.com/ZOdjAzAQ2B0f85zi/arcgis/rest/services/State_Geology_GeMS/FeatureServer/14", "M-118 (2008); GeMS conversion 2023–24"],
  ["USGS", "Topographic Mine Symbols: 1:24,000 points (8)", "https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/USGS_Topographic_Mine_Symbols/FeatureServer/8", "Counted from old maps"],
  ["USGS", "USMIN Mineral Deposit Database", "https://www.usgs.gov/centers/gggsc/science/usmin-mineral-deposit-database", "The newest mine database"],
  ["GBIF", "Maps API v2", "https://techdocs.gbif.org/en/openapi/v2/maps", "Occurrence density tiles, time and taxonomy filters"],
  ["GBIF", "Best practices for generalizing sensitive species occurrence data", "https://docs.gbif.org/sensitive-species-best-practices/master/en/", "Why places are drawn large"],
];
const Cite = ({ n }: { n: number }) => <a href={refs[n-1][2]} target="_blank" rel="noreferrer">[{n}]</a>;

export const metadata = { alternates: { canonical: "https://kansasfrontiermatrix.com/observatory/sources" }, title: "Sources and coverage · Kansas Frontier Matrix" };
export default function SourcesPage() {
  return <main className="kfm-look event-research">
    <h1>Sources and coverage</h1>
    <p>See where each layer on the Event Observatory map comes from, which dates it covers and what it cannot show. To search every source, open <Link href="/science?show=sources">Subjects and map sources</Link>.</p>
    <h2 id="coverage">What each layer covers</h2>
    <details className="source-download-directory"><summary>Download source data</summary><p>Choose a source’s original download or archive. Provider files retain their own dates, reuse terms and coverage limits.</p><table><thead><tr><th>Source</th><th>Data</th></tr></thead><tbody>{OFFICIAL_CONTEXT_SOURCES.map((source) => <tr key={source.id}><td>{source.shortTitle}</td><td><a href={SOURCE_DOWNLOADS[source.id].href} target="_blank" rel="noreferrer">{SOURCE_DOWNLOADS[source.id].label} ↗</a></td></tr>)}<tr><td>NOAA daily weather</td><td><a href="https://www.ncei.noaa.gov/pub/data/ghcn/daily/" target="_blank" rel="noreferrer">GHCN-D station archives ↗</a></td></tr><tr><td>NOAA storm events</td><td><a href="https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/" target="_blank" rel="noreferrer">Tornado, flood, snow &amp; ice CSV files ↗</a></td></tr><tr><td>Historical maps &amp; routes</td><td><a href="https://ngmdb.usgs.gov/topoview/" target="_blank" rel="noreferrer">USGS topoView editions ↗</a></td></tr></tbody></table></details>
    <div className="research-table-wrap"><table><thead><tr><th>Layer</th><th>Dates</th><th>What you see</th><th>What it can’t show</th></tr></thead><tbody>
      <tr><td>Radar</td><td>From 1995, sharper since February 16, 2011; one picture every 5 minutes</td><td>Rain and storms as radar saw them</td><td>A picture joins several radars that did not scan at the same second. <Cite n={1} /><Cite n={2} /></td></tr>
      <tr><td>Smoke</td><td>From August 5, 2005, with gaps</td><td>Where smoke was seen from above, and how thick</td><td>Not its height, its path or how much was in the air you breathe. <Cite n={4} /><Cite n={5} /></td></tr>
      <tr><td>River flow</td><td>Each gauge has its own years, up to now</td><td>How much water passed, every few minutes or as a daily average</td><td>The gauge at Topeka has daily figures from 1917 and closer ones from 1990. Others start later, and all have gaps. <Cite n={8} /></td></tr>
      <tr><td>Daily weather</td><td>The date you pick, as far back as 1900 at some stations</td><td>Daily maximum/minimum temperature, precipitation, snowfall and snow depth at 19 selected Kansas stations</td><td>Readings at single stations, not for the whole state, and one a day, not hourly. <a href="https://www.ncei.noaa.gov/products/land-based-station/global-historical-climatology-network-daily" target="_blank" rel="noreferrer">NOAA GHCN-D ↗</a></td></tr>
      <tr><td>County figures</td><td>The 2010 or 2020 census, whichever you choose</td><td>All 105 counties, population, housing, land and water area; click a county</td><td>The census year stays the same even when you replay an older day. <a href="https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb" target="_blank" rel="noreferrer">Census source ↗</a></td></tr>
      <tr><td>Raspberry Shake stations</td><td>Stations that were running on the date</td><td>Where small home seismographs stand, with a link to their traces</td><td>The traces are at the source and are at least 30 minutes old. <a href="https://manual.raspberryshake.org/fdsn.html" target="_blank" rel="noreferrer">About the stations ↗</a></td></tr>
      <tr><td>Earthquakes</td><td>The day you pick</td><td>Each earthquake appears at the time it was recorded</td><td>Older lists miss small earthquakes. <a href="https://earthquake.usgs.gov/fdsnws/event/1/" target="_blank" rel="noreferrer">USGS catalog ↗</a></td></tr>
      <tr><td>Satellite pictures</td><td>One picture a day since February 24, 2000, with gaps</td><td>Kansas from above on that day</td><td>Clouds hide the ground, and it is not an old map. <Cite n={7} /></td></tr>
      <tr><td>KGS geology</td><td>One map; its year is not given</td><td>Kinds of rock at the surface</td><td>Not what lies deeper, and not the newest edition. <Cite n={9} /><Cite n={10} /></td></tr>
      <tr><td>Mine symbols</td><td>The map edition you pick, 1934 to 1996, with gaps</td><td>How many mine symbols old maps show in each county</td><td>Not how many mines there are now; one mine can be on several maps. <Cite n={11} /><Cite n={12} /></td></tr>
      <tr><td>Plants and animals</td><td>One year at a time</td><td>How many plant or animal records were made in an area</td><td>Not how many there are, or that they are missing where nobody looked. <Cite n={13} /></td></tr>
    </tbody></table></div>

    <details className="source-download-directory" id="method"><summary>Sources and method</summary>
    <h2>How the pieces fit together</h2>
    <p>The Event Observatory shows records with different clocks on one map. Radar has a picture every five minutes, a river gauge a reading every few minutes, a satellite one picture a day and a census one count in ten years. Each layer keeps its own time, and a gap stays a gap. Nothing is filled in between two readings.</p>
    <p>The map opens on today’s newest picture and looks for a newer one every five minutes until you pick another date. A river reading is shown for at most thirty minutes after it was taken. <Cite n={8} /></p>
    <p>A link you share opens the same place, date and layers. If a source corrects its records later, the link shows the corrected ones.</p>
    <h3>Radar and smoke</h3>
    <p>Radar pictures come from the National Weather Service by way of Iowa State University. Only pictures listed for that exact time are shown. <Cite n={1} /><Cite n={2} /><Cite n={3} /></p>
    <p>Smoke areas are drawn by NOAA from satellite pictures. They show smoke somewhere above the ground, not the air at street level, and the site does not guess how smoke moved between two drawings. NOAA also has a modeled smoke forecast, which is not used here. <Cite n={4} /><Cite n={5} /><Cite n={6} /></p>
    <h3>Ground and old maps</h3>
    <p>Rock types come from the Kansas Geological Survey’s online map. A newer edition from 2008 is linked below. <Cite n={9} /><Cite n={10} /></p>
    <p>Mine symbols were counted by the U.S. Geological Survey from old topographic maps: 4,768 in Kansas over all editions. They are shown by county, not at their exact places. <Cite n={11} /><Cite n={12} /></p>
    <p>Satellite pictures are offered only for days that have one. Clouds and missed strips stay blank. <Cite n={7} /></p>
    <h3>Plants and animals</h3>
    <p>These are counts of records people made: sightings, collections and specimens. More records can mean more visitors, not more animals. Areas are drawn large on purpose, so that nobody can find a rare plant or animal from them. <Cite n={13} /><Cite n={14} /></p>
    <h3>What each kind of event uses</h3>
    <div className="research-table-wrap"><table><thead><tr><th>Event</th><th>Its clock</th><th>How it is drawn</th><th>What is measured</th><th>Source</th></tr></thead><tbody>{SCIENCE_EVENTS.map((event) => <tr key={event.id}><td><strong>{event.glyph} {event.title}</strong></td><td>{event.clock}</td><td>{event.representation}</td><td>{event.measurement}</td><td>{SCIENCE_SUPPORT_LABELS[event.support]} · <a href={event.sourceUrl} target="_blank" rel="noreferrer">{event.sourceLabel} ↗</a></td></tr>)}</tbody></table></div>
    <p>The map’s ruler gives a distance in a straight line over the earth. It is close enough for exploring, not for a survey.</p>
    </details>

    <h2 id="references">Sources and references</h2>
    <ol>{refs.map(([publisher,title,url,date]) => <li key={url}><strong>{publisher}.</strong> <a href={url} target="_blank" rel="noreferrer">{title}</a>. {date}.</li>)}</ol>
    <SiteFooter />
  </main>;
}
