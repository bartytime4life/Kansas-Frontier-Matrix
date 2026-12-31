import {
  GROUNDWATER_FIRST, GROUNDWATER_LAST, KANSAS_GROUNDWATER_DOWNLOADS, KANSAS_GROUNDWATER_SOURCE, countyGroundwater, feet, groundwaterWinters, levelChangeText,
} from "../kansas-groundwater";
import { GROUNDWATER_LABELS, GROUNDWATER_RAMP, groundwaterClass } from "../climate-scales";
import { fileSize } from "../county-history";
import { number } from "../county-pages";
import { CountyChart } from "./county-charts";
import { FlowStripes } from "./flow-stripes";
import { CountyFold } from "./county-fold";
import { THING } from "../chart-colors.mjs";
import styles from "./counties.module.css";

const wellHref = (site: string) => `https://waterdata.usgs.gov/monitoring-location/${site}/`;
const shade = (change: number | null) => change === null ? null : GROUNDWATER_RAMP[groundwaterClass(change)];

/** The winter the water had fallen furthest. A county whose water never fell gets no words. */
const lowest = (change: (number | null)[]) => {
  const low = Math.min(0, ...change.filter(value => value !== null));
  return low < 0 ? { row: 0, year: change.indexOf(low), word: "Lowest" } : undefined;
};

export function CountyGroundwaterSection({ fips, name }: { fips: string; name: string }) {
  const water = countyGroundwater(fips);
  if (!water) return null;
  const source = KANSAS_GROUNDWATER_SOURCE, [r0, r1] = source.reference, [l0, l1] = source.lateSpan, winters = groundwaterWinters();
  const lead = water.lead, largest = water.largest;
  const leadChange = lead ? lead.depth.map(depth => depth === null ? null : Math.round((lead.ref - depth) * 10) / 10) : null;
  return <CountyFold id="county-groundwater" title="Groundwater" gist={`${number(water.wells)} ${water.wells === 1 ? "well" : "wells"} measured`}>
    <p>USGS holds winter water levels for {number(water.wells)} {water.wells === 1 ? "well" : "wells"} in {name}, from {water.firstWinter} to {water.lastWinter}. {water.lateChange !== null
      ? <>In the {water.lateWells} {water.lateWells === 1 ? "well" : "wells"} measured both in {r0}–{r1} and in {l0}–{l1}, the water table <strong>{levelChangeText(water.lateChange)}</strong> (the median well).</>
      : water.referenceWells > 0 ? <>{water.referenceWells} {water.referenceWells === 1 ? "well was" : "wells were"} measured in {r0}–{r1}, but none again in {l0}–{l1}, so the page cannot say how far the water has moved since.</>
      : <>None was measured in enough winters of {r0}–{r1} to compare later years with.</>}</p>
    {water.lateChange !== null && <ul className={styles.climateFacts}>
      <li><span>Median well, {r0}s to {l1}</span><strong>{levelChangeText(water.lateChange)}</strong><em>{water.lateWells} {water.lateWells === 1 ? "well" : "wells"}</em></li>
      {largest && <li><span>Largest change</span><strong>{levelChangeText(largest.change)}</strong><em>{feet(largest.ref)} to {feet(largest.recent)} below ground</em></li>}
      <li><span>Wells measured</span><strong>{number(water.wells)}</strong><em>winters {water.firstWinter}–{water.lastWinter}</em></li>
    </ul>}

    {water.change && <>
      <h4>The water table each winter, against {r0}–{r1}</h4>
      <FlowStripes
        label={`Stripes for each winter ${GROUNDWATER_FIRST} to ${GROUNDWATER_LAST}, colored by how far the water table in ${name}'s wells had fallen or risen from their ${r0}–${r1} levels`}
        first={GROUNDWATER_FIRST} worth={lowest(water.change)}
        rows={[
          { label: `Median of ${name}'s ${water.referenceWells} reference ${water.referenceWells === 1 ? "well" : "wells"}`, colors: water.change.map(shade),
            notes: water.change.map(change => change === null ? "· no reference well measured" : `· the water table ${levelChangeText(change)} from ${r0}–${r1} (median well)`) },
          ...(lead && leadChange ? [{ label: `Well ${lead.name}`, colors: leadChange.map(shade),
            notes: lead.depth.map((depth, i) => depth === null ? "· not measured this winter" : `· ${feet(depth)} below ground · ${levelChangeText(leadChange[i]!)} from its ${r0}–${r1} level`) }] : []),
        ]}
      />
      <ul className={styles.scaleKey} aria-label="Groundwater stripe colors">
        {GROUNDWATER_RAMP.map((color, i) => <li key={color + i}><i style={{ background: color }} aria-hidden="true" />{GROUNDWATER_LABELS[i]}</li>)}
        <li><i className={styles.flowGap} aria-hidden="true" />Not measured</li>
      </ul>
    </>}

    {lead && <>
      <h4>Depth to water at well {lead.name}, each winter</h4>
      <CountyChart
        kind="bars" format="feet" label={`Bar chart of the depth to water below land surface at well ${lead.name} in ${name}, winters ${GROUNDWATER_FIRST} to ${GROUNDWATER_LAST}; a taller bar means the water was farther down; winters without a reading have no bar`}
        series={[{ key: "depth", label: "Feet down to the water", color: THING.water }]} high="Deepest"
        rows={winters.map((winter, i) => ({ x: String(winter), values: [lead.depth[i]], note: lead.depth[i] === null ? "Not measured this winter" : undefined }))}
        labelEvery={10} height={200}
      />
      <p className={styles.source}>A taller bar means the water stood farther below the ground. The well&rsquo;s {r0}–{r1} level was {feet(lead.ref)}.</p>
    </>}

    {water.table.length > 0 && <details>
      <summary>Wells measured in both {r0}–{r1} and {l0}–{l1}</summary>
      <div className={styles.tableScroll} role="group" aria-label="Measured wells table" tabIndex={0}><table className={`${styles.table} ${styles.placesTable}`}>
        <thead><tr><th scope="col">Well</th><th scope="col">{r0}–{r1}</th><th scope="col">{l0}–{l1}</th><th scope="col">Change</th><th scope="col">Well depth</th></tr></thead>
        <tbody>{water.table.map(row => <tr key={row.site}>
          <td><a href={wellHref(row.site)} target="_blank" rel="noopener noreferrer" title={row.site}>{row.name} ↗</a></td>
          <td>{feet(row.ref)}</td><td>{feet(row.recent)}</td><td>{levelChangeText(row.change)}</td><td>{row.wellDepth === null ? "" : feet(row.wellDepth)}</td>
        </tr>)}</tbody>
        {water.lateWells > water.table.length && <caption className={styles.source}>The {water.table.length} largest changes of {water.lateWells}; the download has every well</caption>}
      </table></div>
    </details>}
    <p className={styles.source}>Depths are feet from the land surface down to the water in the well, measured in winter (December to March), before irrigation pumping starts; when a well was read more than once in a winter, the median static reading is used. A well&rsquo;s reference level is its average over the winters of {r0}–{r1} it was measured, at least {source.referenceMinWinters} of them. Wells are named by township, range and section. Most western wells reach the High Plains (Ogallala) aquifer; many eastern wells are shallow wells beside rivers. A fall in feet is not a volume of water lost. Readings stop after winter {GROUNDWATER_LAST + 1}, when the state&rsquo;s yearly well network stopped reaching USGS; the Kansas Geological Survey publishes it now.</p>
    <p className={styles.source}>Figures: <a href={source.usgs.url}>{source.usgs.title}</a>, {source.usgs.publisher} (public domain), including readings by Kansas state agencies that USGS stores.</p>
    <p className={styles.source}>All wells in two files: {KANSAS_GROUNDWATER_DOWNLOADS.dataset.map((file, i) => <span key={file.name}>{i > 0 && " and "}<a href={file.href} download>{file.name} ({fileSize(file.bytes)})</a></span>)}. <a href={KANSAS_GROUNDWATER_DOWNLOADS.checksums}>Checksums</a>. From {source.dataset} ({source.release}).</p>
  </CountyFold>;
}
