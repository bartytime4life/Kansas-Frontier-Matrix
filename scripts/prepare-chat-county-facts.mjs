// Builds server/kansas-county-facts.generated.json, the checked facts that go to the public chat's AI with a question
// about a Kansas county (server/kansas-county-facts.mjs): its part of the state, founding date, largest town and
// latest population. Every value is copied from a released dataset in data/, whose checksums are checked first:
//   part of the state   kansas-county-farms-v1, the USDA crop-reporting district that the county page names
//   founding date       county-history-v2, the date of the law that created the county, with later renewals
//   largest town        kansas-places-v1, the place with the most people in the latest census
//   latest population   kansas-county-population-estimates-v1, the latest Census Bureau estimate
// No network. Run after one of these datasets changes: node scripts/prepare-chat-county-facts.mjs
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { countyLives, shiftDay } from './prepare-county-family-tree.mjs';
import { HISTORY_SOURCE, readHistoryInputs } from './prepare-county-history.mjs';
import { FARMS_SOURCE, readFarmInputs } from './prepare-kansas-county-farms.mjs';
import { eraName } from './prepare-kansas-county-map.mjs';
import { POPULATION_SOURCE, readPopulationInputs } from './prepare-kansas-county-population.mjs';
import { PLACES_SOURCE, readPlacesInputs } from './prepare-kansas-places.mjs';

export const CHAT_FACTS_FILE = 'server/kansas-county-facts.generated.json';
export const readChatFactInputs = async () => ({
  history: await readHistoryInputs(), farms: await readFarmInputs(), places: await readPlacesInputs(), population: await readPopulationInputs(),
});

export function buildChatCountyFacts({ history, farms, places, population }) {
  const lives = Map.groupBy(countyLives(history.versions).filter(life => life[0].fips), life => life[0].fips);

  const census = Math.max(...places.population.map(row => Number(row.year)));
  const counted = new Map(places.population.filter(row => Number(row.year) === census).map(row => [row.place_id, Number(row.population)]));
  const towns = Map.groupBy(places.places.filter(place => place.status === 'current' && counted.has(place.place_id)), place => place.county_fips);

  const year = Math.max(...population.rows.map(row => Number(row.year)));
  const estimates = new Map(population.rows.filter(row => Number(row.year) === year).map(row => [row.county_fips, row]));
  // The chat words this figure as a July 1 estimate. A census year would need other words.
  for (const row of estimates.values()) if (!row.basis.startsWith('postcensal estimate July 1')) throw new Error(`CHAT_FACTS_POPULATION_BASIS ${row.basis}`);

  const counties = Object.fromEntries(farms.rows.map(({ fips, county, district }) => {
    const [first, ...again] = lives.get(fips), name = eraName(first[0]);
    const [largest, second] = towns.get(fips).toSorted((a, b) => counted.get(b.place_id) - counted.get(a.place_id));
    if (second && counted.get(second.place_id) === counted.get(largest.place_id)) throw new Error(`CHAT_FACTS_LARGEST_TOWN_TIE ${county}`);
    return [county, {
      fips, part: district, founded: first[0].start_date, foundedAs: name === county ? null : name,
      // Dissolved and created again by a later law. Washington moved to other land in 1857 with no day between.
      again: again.map((life, i) => {
        const dissolved = shiftDay([first, ...again][i].at(-1).end_date, 1), founded = life[0].start_date;
        return { dissolved: dissolved === founded ? null : dissolved, founded };
      }),
      town: largest.name, townPeople: counted.get(largest.place_id), people: Number(estimates.get(fips).population),
    }];
  }).sort(([a], [b]) => a.localeCompare(b)));
  if (Object.keys(counties).length !== 105) throw new Error(`CHAT_FACTS_COUNTY_COUNT ${Object.keys(counties).length}`);
  return {
    sources: { part: FARMS_SOURCE.release, founded: HISTORY_SOURCE.release, town: PLACES_SOURCE.release, people: POPULATION_SOURCE.release },
    census, estimate: `${year}-07-01`, counties,
  };
}

/** One county to a line, so a change to the data shows as a change to its counties. */
export const chatFactsText = ({ counties, ...table }) => `${JSON.stringify(table).slice(0, -1)},"counties":{\n${Object.entries(counties)
  .map(([county, facts]) => `${JSON.stringify(county)}:${JSON.stringify(facts)}`).join(',\n')}\n}}\n`;

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const table = buildChatCountyFacts(await readChatFactInputs());
  await writeFile(CHAT_FACTS_FILE, chatFactsText(table));
  console.log(`wrote ${CHAT_FACTS_FILE}: ${Object.keys(table.counties).length} counties, census ${table.census}, estimate ${table.estimate}`);
}
