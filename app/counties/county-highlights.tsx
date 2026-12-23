import { countyHistory, populationSeries } from "../county-history";
import { number } from "../county-pages";
import { countyStorms } from "../kansas-county-storms";
import { countyQuakes } from "../kansas-county-earthquakes";
import { countyFarms } from "../kansas-county-farms";
import { countyPlaces } from "../kansas-places";
import { countyWater } from "../kansas-watersheds";
import { countyFlowGauges } from "../kansas-river-flow";
import { countyGroundwater } from "../kansas-groundwater";
import { countyCrops } from "../kansas-county-crops";
import { countyCattle } from "../kansas-county-cattle";
import { countyIncome } from "../kansas-county-income";
import { countyInsurance } from "../kansas-county-insurance";
import { countyPopulation } from "../kansas-county-population";
import { countyAge } from "../kansas-county-age";
import { countyJobs } from "../kansas-county-jobs";
import { climateSummary, countyClimate } from "../kansas-county-climate";
import styles from "./counties.module.css";

type Tile = { href: string; label: string; value: string; note: string };

/** Headline figures from each released section, each a link down to the section that explains it. */
export function countyHighlightTiles(fips: string): Tile[] {
  const tiles: Tile[] = [];
  const history = countyHistory(fips);
  if (history) {
    const { peak, counted } = populationSeries(history);
    const last = counted.at(-1)!;
    const moves = history.versions.filter(version => version.boundaryChanged).length;
    tiles.push({ href: "#county-history", label: "Created", value: history.created.slice(0, 4), note: moves === 0 ? "boundary unchanged since" : `boundary moved ${moves === 1 ? "once" : `${moves} times`} since` });
    tiles.push({ href: "#county-history", label: "Census peak", value: number(peak[1]), note: peak[0] === last[0] ? `in ${peak[0]}, the latest census` : `in ${peak[0]}; ${number(last[1])} in ${last[0]}` });
  }
  const climate = countyClimate(fips);
  if (climate) {
    const summary = climateSummary(climate);
    tiles.push({ href: "#county-climate", label: "Warmest year", value: String(summary.warmest.year), note: `${summary.warmest.value.toFixed(1)} °F average, since 1895` });
  }
  const storms = countyStorms(fips);
  if (storms) tiles.push({ href: "#county-storms", label: "Storm records", value: number(storms.events), note: `${number(storms.groups.tornado)} tornadoes since 1950` });
  const quakes = countyQuakes(fips);
  if (quakes) tiles.push({ href: "#county-earthquakes", label: "Earthquakes", value: number(quakes.earthquakes), note: quakes.earthquakes ? `${number(quakes.m3)} of magnitude 3 or more` : "none located since 1973" });
  const farms = countyFarms(fips);
  if (farms) tiles.push({ href: "#county-farms", label: "Farms, 2022", value: number(farms.farms), note: `${farms.percentInFarms.at(-1)![1].toFixed(0)}% of land in farms` });
  const water = countyWater(fips);
  if (water && water.gauges.length) tiles.push({ href: "#county-water", label: "Stream gauges", value: number(water.gauges.length), note: `${water.gauges.filter(gauge => gauge.reporting).length} still reporting` });
  return tiles;
}

export function CountyHighlights({ fips }: { fips: string }) {
  const tiles = countyHighlightTiles(fips);
  if (!tiles.length) return null;
  return <ul className={styles.tiles} aria-label="Highlights">
    {tiles.map(tile => <li key={tile.label}><a href={tile.href}><span>{tile.label}</span><strong>{tile.value}</strong><em>{tile.note}</em></a></li>)}
  </ul>;
}

/** Section links for the sticky bar; a section with no data for this county is left out. */
export function countyJumpLinks(fips: string): [id: string, label: string][] {
  const links: [string, string][] = [["county-glance", "At a glance"], ["county-bridges", "Bridges"]];
  if (countyHistory(fips)) links.push(["county-history", "History"]);
  if (countyPopulation(fips)) links.push(["county-population", "Population"]);
  if (countyAge(fips)) links.push(["county-age", "Ages"]);
  if (countyPlaces(fips).length) links.push(["county-towns", "Towns"]);
  if (countyIncome(fips)) links.push(["county-income", "Income"]);
  if (countyInsurance(fips)) links.push(["county-insurance", "Insurance"]);
  if (countyJobs(fips)) links.push(["county-jobs", "Jobs"]);
  links.push(["county-housing", "New homes"]);
  if (countyWater(fips)) links.push(["county-water", "Water"]);
  if (countyFlowGauges(fips).length) links.push(["county-rivers", "Rivers"]);
  if (countyGroundwater(fips)) links.push(["county-groundwater", "Groundwater"]);
  if (countyClimate(fips)) links.push(["county-climate", "Climate"]);
  if (countyStorms(fips)) links.push(["county-storms", "Storms"]);
  if (countyFarms(fips)) links.push(["county-farms", "Farms"]);
  if (countyCrops(fips)) links.push(["county-crops", "Crops"]);
  if (countyCattle(fips)?.latest) links.push(["county-cattle", "Cattle"]);
  if (countyQuakes(fips)) links.push(["county-earthquakes", "Earthquakes"]);
  links.push(["county-map", "On the map"]);
  return links;
}
