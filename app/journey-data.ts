// Data for /journey, built on the server from the released county tables. The page receives plain arrays, so no source
// table ships to the browser. Every number is a released figure; nothing is interpolated.
import ground from "./journey/ground.generated.json";
import { COUNTY_PAGES } from "./county-pages";
import { boundarySummary, countyHistory } from "./county-history";
import { KANSAS_MAP } from "./kansas-county-map";
import { countyClimate, KANSAS_CLIMATE_SOURCE } from "./kansas-county-climate";
import { countyFlowShares, RIVER_FLOW_SOURCE } from "./kansas-river-flow";
import { countyGroundwater, KANSAS_GROUNDWATER_SOURCE } from "./kansas-groundwater";
import { countyStorms, KANSAS_STORMS_SOURCE } from "./kansas-county-storms";
import { countyWater, readableStation } from "./kansas-watersheds";
import { changeSinceFirst, countyPopulation, KANSAS_POPULATION, POPULATION_FIRST, POPULATION_LAST } from "./kansas-county-population";
import { TREATY_LANDS, treatyDates } from "./labs/treaty-lands/treaty-model";
import { DUST, FLOOD, type JourneyCounty, type JourneyData } from "./journey-model";

// Royce area 430 carries another nation's dates in the Forest Service file, so the journey leaves it out.
const TREATY_AREAS = TREATY_LANDS.areas.filter(area => area.number !== "430");

let built: JourneyData | null = null;
export function journeyData(): JourneyData {
  if (built) return built;
  const drawing = new Map(KANSAS_MAP.counties.map(county => [county.fips, county]));
  const censusYears = countyHistory(COUNTY_PAGES[0].fips)!.population.map(([year]) => year);
  const [stormFirst, stormLast] = KANSAS_STORMS_SOURCE.years as [number, number];
  const stormDecades = Array.from({ length: Math.floor(stormLast / 10) - Math.floor(stormFirst / 10) + 1 }, (_, i) => Math.floor(stormFirst / 10) * 10 + i * 10);
  const slice = <T,>(row: readonly T[] | null | undefined, start: number, [from, to]: readonly [number, number]) => row ? row.slice(from - start, to - start + 1) : null;
  const counties = COUNTY_PAGES.map((county): JourneyCounty => {
    const history = countyHistory(county.fips)!, shape = drawing.get(county.fips)!, storms = countyStorms(county.fips);
    const decades = new Map((storms?.decades ?? []).map(row => [row.decade, Object.values(row.counts).reduce((sum, value) => sum + value, 0)]));
    const people = countyPopulation(county.fips)!.people;
    return {
      fips: county.fips, name: county.name, slug: county.slug, path: shape.path, label: shape.label,
      feet: (ground.counties as Record<string, number>)[county.fips],
      created: history.created, moves: boundarySummary(history).moves,
      census: censusYears.map(year => history.population.find(([census]) => census === year)?.[1] ?? null),
      drought: slice(countyClimate(county.fips)!.pdsi, KANSAS_CLIMATE_SOURCE.years[0], DUST)!,
      rivers: slice(countyFlowShares(county.fips), RIVER_FLOW_SOURCE.years[0], FLOOD),
      wells: countyGroundwater(county.fips)?.change ?? null,
      storms: stormDecades.map(decade => decades.get(decade) ?? 0),
      tornadoes: storms?.groups.tornado ?? 0,
      people: [people[0], people.at(-1)!],
      center: county.center, gauges: (countyWater(county.fips)?.gauges ?? []).filter(gauge => gauge.reporting).map(gauge => [gauge.site, readableStation(gauge.name)] as const),
      growth: people.map((_, i) => changeSinceFirst(people, i)),
    };
  });
  built = {
    width: KANSAS_MAP.width, height: KANSAS_MAP.height, groundHref: ground.href, counties, censusYears,
    // Lines stop changing long before the atlas ends; the journey only draws them through 1890.
    eras: KANSAS_MAP.eras.filter(era => era.start <= "1890-12-31" && era.kind !== "noncounty").map(({ start, end, path }) => ({ start, end, path })),
    treaties: TREATY_AREAS.map(area => ({ path: area.path, dates: area.dates.map(item => item.date), nations: area.nations })),
    treatyDates: treatyDates(TREATY_AREAS),
    wellYears: KANSAS_GROUNDWATER_SOURCE.years, stormDecades, stormLast,
    growthYears: [POPULATION_FIRST, POPULATION_LAST],
    kansas: [KANSAS_POPULATION[0], KANSAS_POPULATION.at(-1)!],
    kansasGrowth: changeSinceFirst(KANSAS_POPULATION, KANSAS_POPULATION.length - 1),
  };
  return built;
}
