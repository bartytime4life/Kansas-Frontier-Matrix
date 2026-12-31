import {
  CLIMATE_FIRST_YEAR, KANSAS_CLIMATE_DOWNLOADS, KANSAS_CLIMATE_SOURCE, RECENT_PERIOD, climateAnomalies, climateSummary, climateYears, countyClimate,
} from "../kansas-county-climate";
import { PDSI_LABELS, PDSI_RAMP, TEMP_EDGES, TEMP_LABELS, TEMP_RAMP, degreesDelta, divergingClass, pdsiClass, pdsiText } from "../climate-scales";
import { fileSize } from "../county-history";
import { CountyChart } from "./county-charts";
import { ClimateStripes } from "./climate-stripes";
import { CountyFold } from "./county-fold";
import { THING } from "../chart-colors.mjs";
import styles from "./counties.module.css";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const f1 = (value: number) => value.toFixed(1);
const warmerCooler = (delta: number) => Math.abs(delta) < 0.05 ? "the same as" : `${Math.abs(delta).toFixed(1)} °F ${delta > 0 ? "warmer than" : "cooler than"}`;
const pdsiClassName = (value: number) => PDSI_LABELS[pdsiClass(value)].replace(/ \(.*\)$/, "").toLowerCase();

export function ScaleKey({ colors, labels, label }: { colors: readonly string[]; labels: readonly string[]; label: string }) {
  return <ul className={styles.scaleKey} aria-label={label}>{colors.map((color, i) => <li key={color + i}><i style={{ background: color }} aria-hidden="true" />{labels[i]}</li>)}</ul>;
}

export function CountyClimateSection({ fips, name }: { fips: string; name: string }) {
  const climate = countyClimate(fips);
  if (!climate) return null;
  const source = KANSAS_CLIMATE_SOURCE, [first, last] = source.years, [b0, b1] = source.baseline, [n0, n1] = source.normalsPeriod;
  const summary = climateSummary(climate), anomalies = climateAnomalies(climate), years = climateYears();
  const decades = Array.from(new Set(years.map(year => Math.floor(year / 10) * 10)));
  const decadeRows = decades.map(decade => {
    const idx = years.map((year, i) => [year, i] as const).filter(([year]) => Math.floor(year / 10) * 10 === decade).map(([, i]) => i);
    const avg = (series: number[]) => idx.reduce((sum, i) => sum + series[i], 0) / idx.length;
    return { decade, span: `${years[idx[0]]}–${years[idx.at(-1)!]}`, temp: avg(climate.temp), precip: avg(climate.precip), pdsi: avg(climate.pdsi), dry: idx.filter(i => climate.pdsi[i] <= -3).length };
  });
  return <CountyFold id="county-climate" title="Climate" gist={`${f1(summary.recentTemp)} °F average, ${RECENT_PERIOD[0]}–${RECENT_PERIOD[1]}`}>
    <p>From {RECENT_PERIOD[0]} to {RECENT_PERIOD[1]}, {name} averaged <strong>{f1(summary.recentTemp)}&nbsp;°F</strong> over the year, {warmerCooler(summary.warming)} its {b0}–{b1} average of {f1(summary.baseTemp)}&nbsp;°F. It got {f1(summary.recentPrecip)} inches of rain and melted snow in an average year, {summary.precipChange >= 0 ? `${f1(summary.precipChange)}% more` : `${f1(-summary.precipChange)}% less`} than in {b0}–{b1}. These are NOAA&rsquo;s county estimates, built from weather stations in and around the county.</p>
    <ul className={styles.climateFacts}>
      <li><span>Warmest year</span><strong>{summary.warmest.year}</strong><em>{f1(summary.warmest.value)} °F average</em></li>
      <li><span>Hottest summer</span><strong>{summary.hottestSummer.year}</strong><em>{f1(summary.hottestSummer.value)} °F, June–August</em></li>
      <li><span>Driest year</span><strong>{summary.driest.year}</strong><em>{summary.driest.value.toFixed(2)} inches</em></li>
      <li><span>Wettest year</span><strong>{summary.wettest.year}</strong><em>{summary.wettest.value.toFixed(2)} inches</em></li>
      <li><span>Deepest drought</span><strong>{summary.worstDrought.year}</strong><em>drought index {pdsiText(summary.worstDrought.value)} at its lowest month</em></li>
    </ul>

    <h4>Each year&rsquo;s temperature, against {b0}–{b1}</h4>
    <ClimateStripes
      label={`Stripes for each year ${first} to ${last}, colored by how much warmer or cooler ${name} was than its ${b0}–${b1} average`}
      first={first} worth={{ index: years.indexOf(summary.warmest.year), word: "Warmest" }}
      colors={anomalies.temp.map(delta => TEMP_RAMP[divergingClass(TEMP_EDGES, delta)])}
      notes={anomalies.temp.map((delta, i) => `· ${f1(climate.temp[i])} °F · ${Math.abs(delta) < 0.05 ? "same as" : `${degreesDelta(delta).replace("−", "")} ${delta > 0 ? "warmer" : "cooler"} than`} the ${b0}–${b1} average`)}
    />
    <ScaleKey colors={TEMP_RAMP} labels={TEMP_LABELS} label="Temperature stripe colors" />

    <h4>Precipitation each year</h4>
    <CountyChart
      kind="bars" format="inches" label={`Bar chart of ${name}'s total precipitation each year, ${first} to ${last}`}
      series={[{ key: "precip", label: "Rain and snow", color: THING.water }]} high="Wettest"
      rows={years.map((year, i) => ({ x: String(year), values: [climate.precip[i]], note: `${anomalies.precipShare[i]}% of the ${b0}–${b1} average` }))}
      labelEvery={20} height={220}
    />

    <h4>Drought and wet spells</h4>
    <ClimateStripes
      label={`Stripes for each year ${first} to ${last}, colored by ${name}'s average Palmer Drought Severity Index`}
      first={first} worth={{ index: climate.pdsi.indexOf(Math.min(...climate.pdsi)), word: "Driest" }}
      colors={climate.pdsi.map(value => PDSI_RAMP[pdsiClass(value)])}
      notes={climate.pdsi.map((value, i) => `· drought index ${pdsiText(value)} on average (${pdsiClassName(value)}) · lowest month ${pdsiText(climate.pdsiMin[i])}`)}
    />
    <ScaleKey colors={PDSI_RAMP} labels={PDSI_LABELS} label="Drought stripe colors" />
    <p className={styles.source}>The Palmer Drought Severity Index weighs rain against the water that heat and plants draw out of the soil. Zero is normal for the county; −3 or lower is severe drought. {name} averaged severe drought or worse in {summary.droughtYears} of the {years.length} years.</p>

    <h4>A typical year, {n0}–{n1}</h4>
    <div className={styles.chartPair}>
      <CountyChart
        kind="line" format="degrees" label={`Line chart of ${name}'s average daily high and average temperature by month, ${n0} to ${n1}`}
        series={[{ key: "high", label: "Average daily high", short: "Daily high", color: THING.heat }, { key: "mean", label: "Average temperature", short: "Average", beside: true }]} high="Hottest"
        rows={MONTHS.map((month, i) => ({ x: month, values: [climate.normals.high[i], climate.normals.temp[i]] }))}
        height={220}
      />
      <CountyChart
        kind="bars" format="inches" label={`Bar chart of ${name}'s average precipitation by month, ${n0} to ${n1}`}
        series={[{ key: "precip", label: "Average rain and snow", color: THING.water }]} high="Wettest"
        rows={MONTHS.map((month, i) => ({ x: month, values: [climate.normals.precip[i]] }))}
        height={220}
      />
    </div>

    <details>
      <summary>Decade by decade</summary>
      <div className={styles.tableScroll} role="group" aria-label="Climate by decade table" tabIndex={0}><table className={styles.table}>
        <caption className={styles.source}>Averages of the years in each decade; the drought column counts years averaging −3 or lower</caption>
        <thead><tr><th scope="col">Years</th><th scope="col">Temperature</th><th scope="col">Precipitation</th><th scope="col">Drought index</th><th scope="col">Severe-drought years</th></tr></thead>
        <tbody>{decadeRows.map(row => <tr key={row.decade}><th scope="row">{row.span}</th><td>{f1(row.temp)}&nbsp;°F</td><td>{row.precip.toFixed(1)} in</td><td>{pdsiText(row.pdsi)}</td><td>{row.dry}</td></tr>)}</tbody>
      </table></div>
    </details>
    <p className={styles.source}>How these numbers were made: NOAA&rsquo;s nClimDiv database takes daily records from weather stations, mostly volunteer cooperative observers, adjusts temperatures for changes in observing time, instruments and station moves, spreads them over a grid of about 5 km, and averages the grid over the county. They are modelled estimates, not readings from one thermometer, and early decades rest on fewer stations. NOAA revises recent years each month; this is the {source.edition.replace(/^v[\d.]+-(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3")} edition. Annual figures are computed from NOAA&rsquo;s monthly values.</p>
    <p className={styles.source}>Figures: <a href={source.noaa.url}>{source.noaa.title}</a>, {source.noaa.publisher} (public domain; <a href={source.noaa.doi}>dataset DOI</a>, <a href={source.noaa.method}>method</a>).</p>
    <p className={styles.source}>All counties in two files: {KANSAS_CLIMATE_DOWNLOADS.dataset.map((file, i) => <span key={file.name}>{i > 0 && " and "}<a href={file.href} download>{file.name} ({fileSize(file.bytes)})</a></span>)}. <a href={KANSAS_CLIMATE_DOWNLOADS.checksums}>Checksums</a>. From {source.dataset} ({source.release}). Years start at {CLIMATE_FIRST_YEAR}.</p>
  </CountyFold>;
}
