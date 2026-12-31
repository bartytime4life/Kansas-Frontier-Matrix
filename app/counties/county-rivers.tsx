import {
  FLOW_FIRST_YEAR, FLOW_LAST_YEAR, RIVER_FLOW_DOWNLOADS, RIVER_FLOW_SOURCE, cfs, cfsShort, countyFlowGauges, flowExtremes, flowShares, flowYears, periodMean,
} from "../kansas-river-flow";
import { readableStation, usgsStationHref } from "../kansas-watersheds";
import { FLOW_EDGES, FLOW_LABELS, FLOW_RAMP, divergingClass } from "../climate-scales";
import { fileSize } from "../county-history";
import { number } from "../county-pages";
import { CountyChart } from "./county-charts";
import { FlowStripes } from "./flow-stripes";
import { CountyFold } from "./county-fold";
import { THING } from "../chart-colors.mjs";
import styles from "./counties.module.css";

/** Water years compared on the page: the oldest stretch most long records share, and the last 30 complete years. */
export const EARLY_PERIOD: [number, number] = [FLOW_FIRST_YEAR, 1960];
export const LATE_PERIOD: [number, number] = [FLOW_LAST_YEAR - 29, FLOW_LAST_YEAR];
const MAX_STRIPE_ROWS = 8;
const PERCENT = new Intl.NumberFormat("en-US");
const lowNote = (value: number) => value === 0 ? "no flow all year" : `${cfsShort(value)} on average`;

/** The leanest year at the first gauge that has one, against its own usual flow. */
const driest = (gauges: (number | null)[][]) => {
  const row = gauges.findIndex(shares => shares.some(share => share !== null));
  if (row < 0) return undefined;
  const known = gauges[row].filter(share => share !== null);
  return { row, year: gauges[row].indexOf(Math.min(...known)), word: "Leanest" };
};

export function riverChange(gauge: Parameters<typeof periodMean>[0]) {
  const early = periodMean(gauge, ...EARLY_PERIOD), late = periodMean(gauge, ...LATE_PERIOD);
  if (!early || !late || early.mean === 0) return null;
  return { early, late, change: Math.round((late.mean / early.mean - 1) * 100) };
}

export function CountyRiversSection({ fips, name }: { fips: string; name: string }) {
  const gauges = countyFlowGauges(fips);
  if (!gauges.length) return null;
  const lead = gauges[0], years = flowYears(), [n0, n1] = RIVER_FLOW_SOURCE.normals;
  const leadName = readableStation(lead.name), extremes = flowExtremes(lead), change = riverChange(lead);
  const firstYear = FLOW_FIRST_YEAR + lead.flow.findIndex(value => value !== null);
  const striped = gauges.filter(gauge => gauge.median).slice(0, MAX_STRIPE_ROWS);
  return <CountyFold id="county-rivers" title="River flow" gist={`${gauges.length} ${gauges.length === 1 ? "gauge" : "gauges"} with yearly records`}>
    <p>USGS has measured at least one full year of flow at {gauges.length} {gauges.length === 1 ? "gauge" : "gauges"} in {name}. The longest record is the <strong>{leadName}</strong>: {lead.years} complete {lead.years === 1 ? "year" : "years"} since {firstYear}.{change && <> In water years {LATE_PERIOD[0]}–{LATE_PERIOD[1]} it carried {cfs(change.late.mean)} on average, {change.change === 0 ? "about the same as" : `${Math.abs(change.change)}% ${change.change < 0 ? "less than" : "more than"}`} in the years up to {EARLY_PERIOD[1]} ({cfsShort(change.early.mean)}).</>}</p>
    {extremes && <ul className={`${styles.climateFacts} ${styles.flowFacts}`}>
      <li><span>Highest year</span><strong>{extremes.high.year}</strong><em>{cfsShort(extremes.high.value)} on average</em></li>
      <li><span>Lowest year</span><strong>{extremes.low.year}</strong><em>{lowNote(extremes.low.value)}</em></li>
      {lead.median !== null && <li><span>Typical year, {n0}–{n1}</span><strong>{cfsShort(lead.median)}</strong><em>median of yearly means</em></li>}
      {lead.drainageSqMi !== null && <li><span>Drains</span><strong>{number(lead.drainageSqMi)}</strong><em>square miles upstream</em></li>}
    </ul>}

    <h4>{leadName}, each water year</h4>
    <CountyChart
      kind="bars" format="cfs" label={`Bar chart of the yearly mean flow of the ${leadName}, water years ${FLOW_FIRST_YEAR} to ${FLOW_LAST_YEAR}; years without a complete record have no bar`}
      series={[{ key: "flow", label: "Average flow", color: THING.water }]} high="Fullest"
      rows={years.map((year, i) => ({ x: String(year), values: [lead.flow[i]], note: lead.flow[i] === null ? "No complete record this year" : lead.median ? `${PERCENT.format(Math.round((lead.flow[i]! / lead.median) * 100))}% of the ${n0}–${n1} median` : undefined }))}
      labelEvery={20} height={220}
    />

    {striped.length > 0 && <>
      <h4>Wet and dry years at each gauge</h4>
      <FlowStripes
        label={`Stripes for each water year ${FLOW_FIRST_YEAR} to ${FLOW_LAST_YEAR} at ${striped.length} ${striped.length === 1 ? "gauge" : "gauges"} in ${name}, colored by flow as a share of each gauge's ${n0}–${n1} median`}
        first={FLOW_FIRST_YEAR} worth={driest(striped.map(flowShares))}
        rows={striped.map(gauge => {
          const shares = flowShares(gauge);
          return {
            label: readableStation(gauge.name),
            colors: shares.map(share => share === null ? null : FLOW_RAMP[divergingClass(FLOW_EDGES, share)]),
            notes: gauge.flow.map((value, i) => value === null ? "· no complete record" : `· ${cfsShort(value)} · ${shares[i] === null ? "no median" : `${PERCENT.format(shares[i]!)}%`} of its ${n0}–${n1} median`),
          };
        })}
      />
      <ul className={styles.scaleKey} aria-label="River stripe colors">
        {FLOW_RAMP.map((color, i) => <li key={color + i}><i style={{ background: color }} aria-hidden="true" />{FLOW_LABELS[i]}</li>)}
        <li><i className={styles.flowGap} aria-hidden="true" />No complete record</li>
      </ul>
      {gauges.length > striped.length && <p className={styles.source}>{gauges.length - striped.length} more {gauges.length - striped.length === 1 ? "gauge has" : "gauges have"} no stripes: {striped.length === MAX_STRIPE_ROWS ? `only the ${MAX_STRIPE_ROWS} longest records are drawn, and ` : ""}a gauge needs at least {RIVER_FLOW_SOURCE.normalMinYears} complete years in {n0}–{n1} to have a median to compare with.</p>}
    </>}

    <details>
      <summary>Every gauge in {name}</summary>
      <div className={styles.tableScroll} role="group" aria-label="River flow table" tabIndex={0}><table className={`${styles.table} ${styles.placesTable}`}>
        <thead><tr><th scope="col">Gauge</th><th scope="col">Complete years</th><th scope="col">Median, {n0}–{n1}</th><th scope="col">Highest year</th><th scope="col">Lowest year</th></tr></thead>
        <tbody>{gauges.map(gauge => {
          const ext = flowExtremes(gauge);
          return <tr key={gauge.site}>
            <td><a href={usgsStationHref(gauge.site)} target="_blank" rel="noopener noreferrer" title={`${gauge.name} · USGS ${gauge.site}`}>{readableStation(gauge.name)} ↗</a></td>
            <td>{gauge.years}</td>
            <td>{gauge.median === null ? "" : cfsShort(gauge.median)}</td>
            <td>{ext ? `${ext.high.year} · ${cfsShort(ext.high.value)}` : ""}</td>
            <td>{ext ? `${ext.low.year} · ${cfsShort(ext.low.value)}` : ""}</td>
          </tr>;
        })}</tbody>
      </table></div>
    </details>
    <p className={styles.source}>Each value is the average of a gauge&rsquo;s daily mean flows over one water year, October through September, computed by USGS from approved data. Years with any missing day are left out, not filled in. Flow measures the whole river upstream, often from other counties and states. Dams and reservoirs, irrigation and groundwater pumping change the flow at many gauges, so a long decline is not only weather: on the Arkansas River in western Kansas it follows the fall of the High Plains aquifer and diversions upstream. Water year {RIVER_FLOW_SOURCE.releaseYears[1]} is in the download but not drawn, because USGS had approved it for only some gauges.</p>
    <p className={styles.source}>Figures: <a href={RIVER_FLOW_SOURCE.usgs.url}>{RIVER_FLOW_SOURCE.usgs.title}</a>, {RIVER_FLOW_SOURCE.usgs.publisher} (public domain).</p>
    <p className={styles.source}>All gauges in two files: {RIVER_FLOW_DOWNLOADS.dataset.map((file, i) => <span key={file.name}>{i > 0 && " and "}<a href={file.href} download>{file.name} ({fileSize(file.bytes)})</a></span>)}. <a href={RIVER_FLOW_DOWNLOADS.checksums}>Checksums</a>. From {RIVER_FLOW_SOURCE.dataset} ({RIVER_FLOW_SOURCE.release}).</p>
  </CountyFold>;
}
