// Keeps each week's share of Kansas in severe drought or worse, so Search and the chat can say when the last big drought was.
// The weeks come from this website's own address for the U.S. Drought Monitor's Kansas history.
// Run it now and then, and after a drought ends: node scripts/prepare-drought-weeks.mjs
import { writeFile } from 'node:fs/promises';

const SERIES = 'https://kansasfrontiermatrix.com/api/drought-series';
/** Shares are cumulative: abnormally dry or worse, moderate, severe, extreme, exceptional. */
export function droughtWeeks(series) {
  const weeks = series.weeks.map(({ date, shares }) => {
    if (!/^\d{8}$/.test(date) || shares?.length !== 5 || !shares.every((share, at) => share >= 0 && share <= 100 && (!at || share <= shares[at - 1] + 0.011))) throw new Error(`A week that does not add up: ${date}`);
    return [Number(date), shares[2], shares[4]];
  });
  if (weeks[0]?.[0] !== 20000104 || weeks.length < 1400) throw new Error('The history is not complete.');
  return { retrieved: series.retrievedAt.slice(0, 10), source: 'U.S. Drought Monitor', weeks };
}
export const written = data => `${JSON.stringify(data).replaceAll('],[', '],\n[')}\n`;
if (import.meta.url === `file://${process.argv[1]}`) {
  const response = await fetch(SERIES);
  if (!response.ok) throw new Error(`The website answered ${response.status}.`);
  await writeFile('app/drought-weeks.generated.json', written(droughtWeeks(await response.json())));
}
