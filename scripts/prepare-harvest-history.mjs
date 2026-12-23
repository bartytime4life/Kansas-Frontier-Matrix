// Recreate the grouped Kansas harvest projection from inspected, year-specific
// USDA HTML text extractions. The wrapper's title and redirect are checked;
// hashes are of the inspected HTML strings, never claimed raw response bytes.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { HARVEST_OVERVIEW_FORMAT, HARVEST_OVERVIEW_SOURCE, HARVEST_CROPS, HARVEST_YEARS, harvestYearUrl, harvestFinalUrl, harvestTitle, validateHarvestShape } from '../app/labs/harvest-history/harvest-model.mjs';

const hash = text => createHash('sha256').update(text, 'utf8').digest('hex');
const demand = (condition, message) => { if (!condition) throw Error(message); };
const header = ['Commodity', 'Planted All Purpose Acres', 'Harvested Acres', 'Yield', 'Production', 'Price per Unit', 'Value of Production in Dollars'];
const cells = (row, tag) => [...row.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)(?=<\\/${tag}>|<${tag}\\b|$)`, 'gi'))].map(m => m[1].trim().replace(/\s+/g, ' '));
const count = value => {
  demand(typeof value === 'string' && /^(?:0|[1-9]\d{0,2}(?:,\d{3})*|[1-9]\d*)$/.test(value), 'Missing or nonnumeric acreage/production');
  const n = Number(value.replaceAll(',', ''));
  demand(Number.isSafeInteger(n), 'Invalid integer source value');
  return n;
};
const only = (array, message) => { demand(array.length === 1, message); return array[0]; };

export function parseHarvestExtract(input) {
  const { year, requestedUrl, finalUrl, title, html } = input || {};
  demand(HARVEST_YEARS.includes(year) && requestedUrl === harvestYearUrl(year) &&
    [harvestYearUrl(year), harvestFinalUrl(year)].includes(finalUrl) && title === harvestTitle(year) &&
    typeof html === 'string' && Buffer.byteLength(html) <= 200000, 'Unexpected annual overview identity or extract size');
  const tr = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(m => m[1]);
  only(tr.map(row => cells(row, 'th')).filter(r => JSON.stringify(r) === JSON.stringify(header)), 'Missing or repeated official crop table header');
  const rows = tr.map(row => cells(row, 'td')).filter(row => row.length > 0);
  const crops = {};
  for (const crop of HARVEST_CROPS) {
    const row = only(rows.filter(r => r[0] === crop.record && r.some(v => /^\d+(?:\.\d)? BU \/ ACRE$/.test(v))), `Missing or repeated annual grain row: ${crop.record}`);
    const yi = row.findIndex(v => /^\d+(?:\.\d)? BU \/ ACRE$/.test(v)), before = row.slice(1, yi), prod = /^([\d,]+) BU$/.exec(row[yi + 1] || '');
    demand(prod, `Unexpected grain production unit: ${crop.record}`);
    let plantedAcres, harvestedAcres;
    if (crop.plantedRecord) {
      // The cleaned extracts either preserve the blank all-purpose cell or
      // omit it. The unit-bearing yield and immediately preceding harvested
      // acreage disambiguate the grain measure. All-purpose planting is in
      // its own exact named row; silage/across-practice subdivisions are not used.
      demand(before.length === 1 || before.length === 2 && before[0] === '', `Unexpected grain acreage fields: ${crop.record}`);
      harvestedAcres = count(before.at(-1));
      const plant = only(rows.filter(r => r[0] === crop.plantedRecord && r.length > 1 && r[1] !== '' && r.slice(2).every(x => x === '')), `Missing or repeated all-purpose planting: ${crop.plantedRecord}`);
      plantedAcres = count(plant[1]);
    } else {
      demand(before.length === 2, `Unexpected planted and harvested acreage fields: ${crop.record}`);
      plantedAcres = count(before[0]); harvestedAcres = count(before[1]);
    }
    const yieldBuPerAcre = Number(row[yi].split(' ')[0]), productionBu = count(prod[1]);
    crops[crop.id] = { plantedAcres, harvestedAcres, yieldBuPerAcre, productionBu };
  }
  return { year, crops, receipt: { url: requestedUrl, finalUrl, title, inspectedHtmlBytes: Buffer.byteLength(html), inspectedHtmlSha256: hash(html) } };
}

export function prepareHarvestHistory(extracts, capturedAt) {
  const records = extracts.map(parseHarvestExtract).sort((a, b) => a.year - b.year);
  demand(new Set(records.map(row => row.year)).size === records.length, 'Duplicate source year');
  const unreadYears = HARVEST_YEARS.filter(year => !records.some(row => row.year === year));
  const payload = { format: HARVEST_OVERVIEW_FORMAT, capturedAt, source: HARVEST_OVERVIEW_SOURCE, records, unreadYears };
  return validateHarvestShape({ ...payload, projectionSha256: hash(JSON.stringify(payload)) });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [directory, capturedAt] = process.argv.slice(2);
  demand(directory && capturedAt, 'Usage: node scripts/prepare-harvest-history.mjs EXTRACT_DIRECTORY CAPTURE_PROCESSED_AT_UTC');
  const inputs = readdirSync(directory).filter(name => /^source-\d{4}\.json$/.test(name)).sort().map(name => {
    const data = JSON.parse(readFileSync(join(directory, name), 'utf8'));
    demand(name === `source-${data.year}.json`, 'Source wrapper filename/year mismatch'); return data;
  });
  const snapshot = prepareHarvestHistory(inputs, capturedAt);
  writeFileSync(new URL('../app/labs/harvest-history/harvest-history.json', import.meta.url), JSON.stringify(snapshot, null, 2) + '\n');
  console.log(`Derived ${snapshot.records.length} checked annual tables, ${snapshot.records.length * HARVEST_CROPS.length} crop-years, unread years ${snapshot.unreadYears.join(', ')}; ${snapshot.projectionSha256}`);
}

