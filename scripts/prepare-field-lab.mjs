// Packs what the Field Lab needs from files the site already publishes: which drill-log tile covers which part of Kansas,
// 76 harvests with the rain of the months around them, and the records of the other four (field-lab-tools.mjs). Run: node scripts/prepare-field-lab.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { buildTools } from './field-lab-tools.mjs';

const json = async path => JSON.parse(await readFile(path, 'utf8'));
export const FIRST = 1950, LAST = 2025;

export async function buildFieldLab() {
  const manifest = await json('public/data/subsurface/manifest.json'), weather = await json('app/labs/weather-twin/weather.json'), crops = await json('app/labs/harvest-since-1866/crops.json');
  const tiles = manifest.tiles.filter(tile => tile.wellCount > 0).map(tile => [tile.id, ...tile.bounds, tile.sha256]);
  const state = weather.areas.find(area => area.name === 'Kansas'), start = (FIRST - 1 - weather.first) * 12 + 6, end = (LAST - weather.first) * 12 + 12;
  const rain = state.precip.slice(start, end), pick = crop => crops.crops[crop].yield.slice(FIRST - crops.years[0], LAST - crops.years[0] + 1);
  if (rain.length !== (LAST - FIRST + 1) * 12 + 6 || rain.some(value => typeof value !== 'number')) throw new Error('A month of rain is missing.');
  const yields = { wheat: pick('wheat'), corn: pick('corn') };
  if (Object.values(yields).some(values => values.length !== LAST - FIRST + 1 || values.some(value => typeof value !== 'number'))) throw new Error('A harvest is missing.');
  // How many logs stand at each point of the Light Table's smaller ground file, so the land can light up where drillers left one.
  const map = await json('app/arrive/kansas.generated.json'), { small } = await json('app/light-table/ground.generated.json'), spots = new Uint8Array(small.width * small.height), depths = []; let logs = 0;
  for (const tile of manifest.tiles) for (const well of JSON.parse(gunzipSync(await readFile(`public${tile.url}`)))) {
    if (well.kind !== 'well' || !well.intervals.length) continue; logs++; depths.push(Math.max(...well.intervals.map(item => item.bottom)));
    const [lon, lat] = well.coordinates, column = Math.round((map.at.x + (lon - map.at.lon) * map.at.perLon) / small.step), row = Math.round((map.at.y + (map.at.lat - lat) * map.at.perLat) / small.step), at = row * small.width + column;
    if (column >= 0 && row >= 0 && column < small.width && row < small.height && spots[at] < 255) spots[at]++;
  }
  depths.sort((a, b) => a - b);
  return {
    spots, logs: { logs, half: depths[Math.floor(logs / 2)], ninetieth: depths[Math.floor(logs * 0.9)] },
    tiles: { source: manifest.sources.find(source => source.id === 'kgs-wwc5-logs').url, edition: manifest.sources.find(source => source.id === 'kgs-wwc5-logs').sourceTime, tiles },
    rain: { first: FIRST, last: LAST, rainFrom: `${FIRST - 1}-07`, rain, yields, sources: { rain: weather.source.files.find(file => /pcpn/.test(file.url))?.url ?? weather.source.files[0].url, rainEdition: weather.source.edition, yields: crops.source.url } },
  };
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { tiles, rain, spots, logs } = await buildFieldLab(), folder = 'public/data/field-lab', name = `spots-${createHash('sha256').update(spots).digest('hex').slice(0, 16)}.bin`;
  const { years, ...tools } = await buildTools(), flows = JSON.stringify(years), flowName = `rivers-${createHash('sha256').update(flows).digest('hex').slice(0, 16)}.json`; tools.river.flows = `/data/field-lab/${flowName}`;
  await mkdir(folder, { recursive: true }); for (const old of await readdir(folder)) if (/^(spots|rivers)-/.test(old) && old !== name && old !== flowName) await rm(`${folder}/${old}`);
  await writeFile(`${folder}/${flowName}`, flows); for (const [id, value] of Object.entries(tools)) await writeFile(`app/field-lab/${id}.generated.json`, `${JSON.stringify(value)}\n`);
  await writeFile(`${folder}/${name}`, spots); tiles.spots = `/data/field-lab/${name}`; tiles.logs = logs;
  const print = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  await writeFile('app/field-lab/tiles.generated.json', `${JSON.stringify(tiles)}\n`); await writeFile('app/field-lab/rain.generated.json', `${JSON.stringify(rain)}\n`);
  // The notebook uses these to say when the records behind a kept result have changed.
  await writeFile('app/field-lab/sources.generated.json', `${JSON.stringify({ drill: print(tiles), rain: print(rain), ...Object.fromEntries(Object.entries(tools).map(([id, value]) => [id, print(value)])) })}\n`);
  console.log(logs, `${tiles.tiles.length} tiles, ${rain.rain.length} months, ${rain.yields.wheat.length} harvests`);
}
