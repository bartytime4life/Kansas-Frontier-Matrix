import { AGE_COUNTIES, AGE_FIRST, AGE_GROUPS, AGE_LAST, KANSAS_AGE, KANSAS_AGE_DOWNLOADS, KANSAS_AGE_SOURCE, MEDIAN_FIRST, countyAge, pyramidShares } from "../kansas-county-age";
import { ordinal } from "../kansas-county-cattle";
import { fileSize } from "../county-history";
import { CountyChart } from "./county-charts";
import { CountyFold } from "./county-fold";
import styles from "./counties.module.css";

const NUMBER = new Intl.NumberFormat("en-US");
// The third and fourth county chart series colors (SERIES_COLORS in county-charts): the line chart below uses the
// first two for its age groups, so men and women never share a color with them.
const MEN = "#00a888", WOMEN = "#d28e05";

/** Age-and-sex pyramid: the last year as bars, the first year as an outline, both as shares of the county's people. */
export function AgePyramid({ name, groups, before, first, last }: { name: string; groups: [number, number][]; before: [number, number][]; first: number; last: number }) {
  const now = pyramidShares(groups), then = pyramidShares(before);
  const rows = AGE_GROUPS.length, rowH = 16, top = 22, half = 200, mid = 44, width = half * 2 + mid, height = top + rows * rowH + 22;
  const max = Math.max(...now.flat(), ...then.flat());
  const scale = Math.ceil(max) || 1;
  const w = (value: number) => (value / scale) * (half - 8);
  const y = (i: number) => top + (rows - 1 - i) * rowH;
  const outline = (side: 0 | 1) => then.map(([men, women], i) => {
    const value = side ? women : men, x = side ? half + mid + w(value) : half - w(value);
    return `${i ? "L" : "M"}${x.toFixed(1)},${(y(i) + rowH).toFixed(1)}L${x.toFixed(1)},${y(i).toFixed(1)}`;
  }).join("");
  return <figure className={styles.pyramid}>
    <svg viewBox={`-18 0 ${width + 36} ${height}`} className={styles.chart} role="img"
      aria-label={`Population pyramid of ${name}: men on the left and women on the right in five-year age groups, as shares of all its people; bars for ${last}, outline for ${first}. The full numbers are in the table below.`}>
      <text x={half - 4} y={14} textAnchor="end" className={styles.axis}>Men</text>
      <text x={half + mid + 4} y={14} className={styles.axis}>Women</text>
      {AGE_GROUPS.map((label, i) => {
        const [men, women] = now[i], [m0, f0] = groups[i];
        return <g key={label}>
          <rect x={half - w(men)} y={y(i) + 2} width={w(men)} height={rowH - 2} rx={2} fill={MEN}><title>{`${label}, men, ${last}: ${NUMBER.format(m0)} (${men.toFixed(1)}%); ${first}: ${NUMBER.format(before[i][0])} (${then[i][0].toFixed(1)}%)`}</title></rect>
          <rect x={half + mid} y={y(i) + 2} width={w(women)} height={rowH - 2} rx={2} fill={WOMEN}><title>{`${label}, women, ${last}: ${NUMBER.format(f0)} (${women.toFixed(1)}%); ${first}: ${NUMBER.format(before[i][1])} (${then[i][1].toFixed(1)}%)`}</title></rect>
          <text x={half + mid / 2} y={y(i) + rowH - 3} textAnchor="middle" className={`${styles.axis} ${i % 2 ? styles.ageBetween : ""}`}>{label}</text>
        </g>;
      })}
      <path d={outline(0)} className={styles.pyramidThen} />
      <path d={outline(1)} className={styles.pyramidThen} />
      {[0, scale].map(tick => <g key={tick}>
        <text x={half - w(tick)} y={height - 6} textAnchor="middle" className={styles.axis}>{tick}%</text>
        {tick > 0 && <text x={half + mid + w(tick)} y={height - 6} textAnchor="middle" className={styles.axis}>{tick}%</text>}
      </g>)}
    </svg>
    <figcaption className={styles.legend}>
      <span><i className={styles.legendSwatch} style={{ background: MEN }} aria-hidden="true" />Men, {last}</span>
      <span><i className={styles.legendSwatch} style={{ background: WOMEN }} aria-hidden="true" />Women, {last}</span>
      <span><i className={styles.legendLine} style={{ borderColor: "#e6edf5", borderStyle: "solid" }} aria-hidden="true" />{first}</span>
    </figcaption>
  </figure>;
}

export function CountyAgeSection({ fips, name }: { fips: string; name: string }) {
  const county = countyAge(fips);
  if (!county) return null;
  const years = Array.from({ length: AGE_LAST - AGE_FIRST + 1 }, (_, k) => AGE_FIRST + k);
  const last = years.length - 1;
  const groups = county.pyramid[AGE_LAST], before = county.pyramid[AGE_FIRST];
  const older = county.older[last], young = county.young[last];
  const tied = county.oldestTies > 1, lowest = county.oldestRank + county.oldestTies - 1 === AGE_COUNTIES;
  const median = county.median[last], medianBase = county.median[MEDIAN_FIRST - AGE_FIRST];
  const kansasOlder = KANSAS_AGE.older[last];
  return <CountyFold id="county-age" title="Ages" gist={`${older.toFixed(1)}% are 65 or older`}>
    <p>On July 1, {AGE_LAST}, {older.toFixed(1)}% of {name}&rsquo;s people were 65 or older (Kansas: {kansasOlder.toFixed(1)}%) and {young.toFixed(1)}% were under 20. In {AGE_FIRST} those shares were {county.older[0].toFixed(1)}% and {county.young[0].toFixed(1)}%.{county.olderMore[last] ? <> It now has more people 65 and older than under 20.</> : null}{median !== null ? <> Its median age, as the Census Bureau publishes it, is {median.toFixed(1)}, {lowest ? "the lowest" : county.oldestRank === 1 ? "the highest" : `the ${ordinal(county.oldestRank)} highest`}{tied ? `, tied with ${county.oldestTies - 1 === 1 ? "one other county" : `${county.oldestTies - 1} other counties`},` : ""} of the {AGE_COUNTIES} counties.</> : null}</p>
    <ul className={styles.climateFacts}>
      {median !== null && <li><span>Median age, {AGE_LAST}</span><strong>{median.toFixed(1)}</strong><em>{medianBase !== null ? `${medianBase.toFixed(1)} in ${MEDIAN_FIRST}; ` : ""}{lowest ? "youngest" : `${ordinal(county.oldestRank)} oldest`}{tied ? " (tied)" : ""} of {AGE_COUNTIES}</em></li>}
      <li><span>65 and older, {AGE_LAST}</span><strong>{older.toFixed(1)}%</strong><em>{county.older[0].toFixed(1)}% in {AGE_FIRST}</em></li>
      <li><span>Under 20, {AGE_LAST}</span><strong>{young.toFixed(1)}%</strong><em>{county.young[0].toFixed(1)}% in {AGE_FIRST}</em></li>
      <li><span>85 and older, {AGE_LAST}</span><strong>{NUMBER.format(county.oldest[last])}</strong><em>{NUMBER.format(county.oldest[0])} in {AGE_FIRST}</em></li>
    </ul>

    <h4>Who lives here, by age, {AGE_FIRST} and {AGE_LAST}</h4>
    <AgePyramid name={name} groups={groups} before={before} first={AGE_FIRST} last={AGE_LAST} />

    <h4>Young and old, each year</h4>
    <CountyChart
      kind="line" format="percent" dots={false} labelEvery={5} height={220}
      label={`Line chart of the share of ${name}'s people under 20 and 65 or older each year from ${AGE_FIRST} to ${AGE_LAST}: under 20 went from ${county.young[0].toFixed(1)}% to ${young.toFixed(1)}%, 65 and older from ${county.older[0].toFixed(1)}% to ${older.toFixed(1)}%`}
      series={[{ key: "young", label: "Under 20" }, { key: "older", label: "65 and older" }]}
      rows={years.map((year, i) => ({ x: String(year), values: [county.young[i], county.older[i]] }))}
    />

    <details>
      <summary>Every age group, {AGE_FIRST} and {AGE_LAST}</summary>
      <div className={styles.tableScroll} role="group" aria-label="Ages table" tabIndex={0}><table className={styles.table}>
        <thead><tr><th scope="col">Age</th><th scope="col">Men, {AGE_FIRST}</th><th scope="col">Women, {AGE_FIRST}</th><th scope="col">Men, {AGE_LAST}</th><th scope="col">Women, {AGE_LAST}</th></tr></thead>
        <tbody>{AGE_GROUPS.map((label, i) => <tr key={label}>
          <th scope="row">{label}</th>
          <td>{NUMBER.format(before[i][0])}</td><td>{NUMBER.format(before[i][1])}</td><td>{NUMBER.format(groups[i][0])}</td><td>{NUMBER.format(groups[i][1])}</td>
        </tr>)}</tbody>
      </table></div>
    </details>
    <p className={styles.source}>Every figure is the Census Bureau&rsquo;s July 1 estimate (intercensal to 2019, Vintage 2025 after), not a count. In a small county the oldest groups hold only a few dozen people, so a small change looks large. The Census Bureau publishes county median age from {MEDIAN_FIRST}; for earlier years none is shown, rather than one worked out from five-year groups. &ldquo;Under 20&rdquo; is used because the groups split at 15&ndash;19. The estimates report two sexes.</p>
    <p className={styles.source}>Figures: <a href={KANSAS_AGE_SOURCE.popest.url}>{KANSAS_AGE_SOURCE.popest.title}</a>, {KANSAS_AGE_SOURCE.popest.publisher} (public domain).</p>
    <p className={styles.source}>All counties and years: {KANSAS_AGE_DOWNLOADS.dataset.map((file, i) => <span key={file.name}>{i ? ", " : ""}<a href={file.href} download>{file.name} ({fileSize(file.bytes)})</a></span>)}. <a href={KANSAS_AGE_DOWNLOADS.checksums}>Checksums</a>. From {KANSAS_AGE_SOURCE.dataset} ({KANSAS_AGE_SOURCE.release}), with checksums checked when the page is built.</p>
  </CountyFold>;
}
