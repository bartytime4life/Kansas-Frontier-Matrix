// The small pictures on the Labs page. Each is drawn from the same records its lab uses.
// Run `node scripts/build-lab-marks.mjs` after one of those files changes; tests/labs-page.test.mjs says when it is needed.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const LAB_MARKS_FILE = 'app/science/lab-marks.json';
const json = async path => JSON.parse(await readFile(path, 'utf8'));
const numbered = (values, first) => ({ values, first: String(first), last: String(first + values.length - 1) });

export async function labMarks() {
  const [weather, previews, fires, crops, wells, flow] = [await json('app/labs/weather-twin/weather.json'), await json('app/labs/record-previews.json'), await json('app/labs/flint-hills-fires/flint-hills-fires.json'),
    await json('app/labs/harvest-since-1866/crops.json'), await json('app/labs/black-gold/oil-gas.json'), await readFile('public/data/kansas-river-flow/v1/gauge_annual_flow.csv', 'utf8')];
  // Whole years only: a year with a missing month is left out at the end of the record, never filled.
  const months = weather.areas.find(area => area.name === 'Kansas').temp, years = Math.floor(months.length / 12);
  const warmth = Array.from({ length: years }, (_, at) => Number((months.slice(at * 12, at * 12 + 12).reduce((sum, value) => sum + value, 0) / 12).toFixed(1)));
  const river = flow.trim().split('\n').slice(1).map(row => row.split(',')).filter(row => row[0] === '06887000').map(([, year, mean]) => [Number(year), Math.round(Number(mean))]);
  const seen = fires.years.filter(year => year.whole), quakes = previews['shaking-ground'].values, offices = previews['boom-and-ghost-towns'].values;
  const checked = (rows, what) => { rows.forEach((row, at) => { if (at && row[0] !== rows[at - 1][0] + 1) throw Error(`${what} skips a year`); }); return numbered(rows.map(row => row[1]), rows[0][0]); };
  const last = offices.findLastIndex(row => row.value > 0);
  return {
    'weather-twin': { kind: 'stripes', ...numbered(warmth, weather.first) },
    'tornado-season': { kind: 'bars', values: previews['tornado-season'].values.map(row => row.value), first: 'January', last: 'December' },
    'river-flow': { kind: 'area', ...checked(river, 'The river record') },
    earthquakes: { kind: 'bars', ...checked(quakes.filter(row => row.label !== '2026').map(row => [Number(row.label), row.value]), 'The earthquake record') },
    'flint-hills-fires': { kind: 'bars', ...checked(seen.map(year => [year.year, year.acres]), 'The fire record') },
    'harvest-since-1866': { kind: 'lines', values: crops.crops.wheat.harvested, second: crops.crops.corn.harvested, first: String(crops.years[0]), last: String(crops.years[1]) },
    'black-gold': { kind: 'area', ...numbered(wells.state.oil, wells.state.years[0]) },
    'ghost-towns': { kind: 'bars', values: offices.slice(0, last + 1).map(row => row.value), first: offices[0].label, last: offices[last].label },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeFile(LAB_MARKS_FILE, `{\n${Object.entries(await labMarks()).map(([id, mark]) => `  ${JSON.stringify(id)}: ${JSON.stringify(mark)}`).join(',\n')}\n}\n`);
}
