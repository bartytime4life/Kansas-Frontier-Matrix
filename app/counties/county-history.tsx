import { COUNTY_HISTORY_BOX, COUNTY_HISTORY_DOWNLOADS, COUNTY_HISTORY_SOURCE, boundarySummary, fileSize, historyCitation, countyHistory, historyDate, populationSeries, readableChange } from "../county-history";
import { number } from "../county-pages";
import { answerCountyQuestion } from "../county-history-answers";
import { newspaperLinks } from "../county-newspapers";
import styles from "./counties.module.css";

const CHART = { width: 640, height: 220, left: 8, right: 8, top: 18, bottom: 28 };

export function CountyHistorySection({ fips, name }: { fips: string; name: string }) {
  const history = countyHistory(fips);
  if (!history) return null;
  const { versions } = history, current = versions.at(-1)!;
  const { counted, peak } = populationSeries(history);
  const { moves, currentSince, otherChanges } = boundarySummary(history);
  const first = counted[0], last = counted.at(-1)!;
  const slot = (CHART.width - CHART.left - CHART.right) / history.population.length;
  const height = CHART.height - CHART.top - CHART.bottom;
  const source = COUNTY_HISTORY_SOURCE;
  const papers = newspaperLinks(name, history.created);
  return <section aria-labelledby="county-history">
    <h2 id="county-history">History</h2>
    <p>{name} was created on <strong>{historyDate(history.created)}</strong>. {moves === 0
      ? "Its boundary has not moved since."
      : `Its boundary moved ${moves} ${moves === 1 ? "time" : "times"} after that; the current boundary dates from ${historyDate(currentSince)}.`}{otherChanges > 0 && ` The atlas also records ${otherChanges === 1 ? "one change" : `${otherChanges} changes`}, such as a new name, that left the boundary where it was.`}</p>
    <p>The census first counted {name} in {first[0]}, at {number(first[1])} people. It counted {number(last[1])} in {last[0]}.{peak[0] !== last[0] && ` The highest count was ${number(peak[1])} in ${peak[0]}.`}</p>

    <h3>Boundaries through time</h3>
    <p className={styles.source}>Each drawing shows one boundary, shaded, with the current boundary as a dashed line. All drawings for {name} share one scale.</p>
    <ol className={styles.boundaries}>
      {versions.map((version, index) => <li key={version.start}>
        <svg viewBox={`0 0 ${COUNTY_HISTORY_BOX} ${COUNTY_HISTORY_BOX}`} role="img" aria-label={`${name} boundary from ${historyDate(version.start)}`}>
          <path d={version.path} className={styles.boundaryShape} />
          {index !== versions.length - 1 && <path d={current.path} className={styles.boundaryCurrent} />}
        </svg>
        <div>
          <strong>{historyDate(version.start)} – {version.end === source.boundaries.through ? "today" : historyDate(version.end)}</strong>
          <span>{readableChange(version.change)}{index > 0 && !version.boundaryChanged && " The boundary did not move."}</span>
          <em>About {number(version.areaSqMi)} square miles · {version.citation}</em>
        </div>
      </li>)}
    </ol>

    <h3>Census population, 1860–2020</h3>
    <svg className={styles.chart} viewBox={`0 0 ${CHART.width} ${CHART.height}`} role="img" aria-label={`Bar chart of ${name} census population from 1860 to 2020`}>
      {history.population.map(([year, people], index) => {
        const x = CHART.left + index * slot, barHeight = people === null ? 0 : Math.max(1, (people / peak[1]) * height);
        return <g key={year}>
          {people !== null && <rect x={x + slot * 0.15} y={CHART.top + height - barHeight} width={slot * 0.7} height={barHeight} className={styles.bar}><title>{`${year}: ${number(people)}`}</title></rect>}
          {index % 2 === 0 && <text x={x + slot / 2} y={CHART.height - 8} textAnchor="middle" className={styles.axis}>{year}</text>}
        </g>;
      })}
      <text x={CHART.left} y={12} className={styles.axis}>{`Highest: ${number(peak[1])} (${peak[0]})`}</text>
    </svg>
    <details>
      <summary>Population table</summary>
      <table className={styles.table}>
        <thead><tr><th scope="col">Census</th><th scope="col">People</th></tr></thead>
        <tbody>{history.population.map(([year, people]) => <tr key={year}><td>{year}</td><td>{people === null ? "Not counted" : number(people)}</td></tr>)}</tbody>
      </table>
    </details>

    <h3>Questions this release answers</h3>
    <p className={styles.source}>These answers are computed from the released table, not written by AI. Each names the release and the checksum of the file it came from. Ask the same questions for any county at <code>/api/county-history/answer?fips={fips}&amp;q=formed</code> (questions: formed, boundary, peak, population with a census year).</p>
    <dl className={styles.answers}>
      {[answerCountyQuestion(fips, name, "formed"), answerCountyQuestion(fips, name, "boundary"), answerCountyQuestion(fips, name, "peak"), answerCountyQuestion(fips, name, "population", 1900)].map(item => <div key={item.question}>
        <dt>{item.question}</dt>
        <dd>{item.answer}{item.evidence && <small>{item.outcome} · {item.evidence.release} · <a href={item.evidence.file}>{item.evidence.file.split("/").at(-1)}</a> {item.evidence.sha256.slice(0, 23)}…</small>}{!item.evidence && <small>{item.outcome} · {item.code}</small>}</dd>
      </div>)}
    </dl>

    <h3>Newspapers</h3>
    <p>Read pages printed in {papers.county} County, decade by decade, at the Library of Congress&rsquo;s Chronicling America. Most digitized Kansas papers are from before 1923, so later decades may show nothing.</p>
    <ul className={styles.decades} aria-label={`Chronicling America pages from ${papers.county} County by decade`}>
      {papers.decades.map(decade => <li key={decade.label}><a href={decade.href} target="_blank" rel="noopener noreferrer">{decade.label} ↗</a></li>)}
    </ul>
    <ul className={styles.newspapers}>
      <li><a href={papers.titles} target="_blank" rel="noopener noreferrer">Digitized {papers.county} County titles ↗</a> at Chronicling America</li>
      <li><a href={papers.kshsDatabase} target="_blank" rel="noopener noreferrer">Kansas Historical Society newspaper database ↗</a>: choose {papers.county} in the County list to see every title on microfilm and which are online</li>
      <li><a href={papers.kshsDigital} target="_blank" rel="noopener noreferrer">Kansas Digital Newspapers ↗</a>: the Historical Society&rsquo;s free open-access portal</li>
    </ul>
    <p className={styles.source}>These are links to the libraries that hold the papers. KFM does not copy or store any newspaper pages.</p>

    <h3>Download and cite</h3>
    <ul className={styles.downloads}>
      <li><a href={history.downloads.population.href} download>Population, 1860–2020 (CSV, {fileSize(history.downloads.population.bytes)})</a><code title={`sha256:${history.downloads.population.sha256}`}>sha256 {history.downloads.population.sha256.slice(0, 16)}…</code></li>
      <li><a href={history.downloads.boundaries.href} download>Boundaries, every version (GeoJSON, {fileSize(history.downloads.boundaries.bytes)})</a><code title={`sha256:${history.downloads.boundaries.sha256}`}>sha256 {history.downloads.boundaries.sha256.slice(0, 16)}…</code></li>
    </ul>
    <p className={styles.source}>Cite as: {historyCitation(name)}</p>
    <p className={styles.source}>All 105 counties in one file: <a href={COUNTY_HISTORY_DOWNLOADS.dataset[0].href} download>population CSV</a>, <a href={COUNTY_HISTORY_DOWNLOADS.dataset[1].href} download>boundary versions CSV</a>, <a href={COUNTY_HISTORY_DOWNLOADS.dataset[2].href} download>boundaries GeoJSON ({fileSize(COUNTY_HISTORY_DOWNLOADS.dataset[2].bytes)})</a>. <a href={COUNTY_HISTORY_DOWNLOADS.checksums}>Checksums</a> · <a href={COUNTY_HISTORY_DOWNLOADS.catalog.href}>Catalogue record (DCAT)</a>. The boundary files carry the CC BY-NC-SA 2.5 license: credit the Newberry Library, use them non-commercially and share changed versions under the same license.</p>

    <p className={styles.source}>The census counted each county as it existed that year. Before about 1890 the boundary often changed between censuses, so early numbers do not cover the same area as later ones. &ldquo;Not counted&rdquo; means the county was not yet organized or the source has no count.</p>
    <p className={styles.source}>Boundaries: <a href={source.boundaries.url}>{source.boundaries.title}</a>, {source.boundaries.publisher}, licensed <a href={source.boundaries.licenseUrl}>{source.boundaries.license}</a>. The drawings are simplified from the atlas; the atlas runs to {historyDate(source.boundaries.through)}. Population: <a href={source.population.url}>{source.population.title}</a>, {source.population.publisher}.</p>
    <p className={styles.source}>This section comes from {source.dataset}, the first dataset released by Kansas Frontier Matrix ({source.release}), with checksums checked when the page is built.</p>
  </section>;
}
