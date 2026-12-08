// A retained statewide harvest record, not a forecast or a live provider read.
export const HARVEST_ROUTE = '/labs/harvest-history';
export const HARVEST_FORMAT = 'kfm-harvest-history-context-v1';
export const HARVEST_SOURCE = Object.freeze({
  provider: 'USDA NASS · State Agriculture Overview', state: 'Kansas',
  from: 2000, to: 2025, geography: 'Statewide annual estimates',
});
export const HARVEST_YEARS = Object.freeze(Array.from({ length: 26 }, (_, i) => 2000 + i));
export const harvestYearUrl = year => `https://nass.usda.gov/Quick_Stats/Ag_Overview/stateOverview.php?state=Kansas&year=${year}`;
export const harvestFinalUrl = year => `https://sb.nass.usda.gov/Quick_Stats/Ag_Overview/stateOverview.php?state=Kansas&year=${year}`;
export const harvestTitle = year => `USDA/NASS ${year} State Agriculture Overview for Kansas`;
export const HARVEST_CROPS = Object.freeze([
  { id: 'wheat', label: 'Winter wheat', record: 'WHEAT, WINTER', plantedRecord: null, color: '#e7bd79' },
  { id: 'corn', label: 'Corn grain', record: 'CORN, GRAIN', plantedRecord: 'CORN', color: '#a4d3a0' },
  { id: 'sorghum', label: 'Sorghum grain', record: 'SORGHUM, GRAIN', plantedRecord: 'SORGHUM', color: '#e2a399' },
  { id: 'soybeans', label: 'Soybeans', record: 'SOYBEANS', plantedRecord: null, color: '#82cfd1' },
]);
export const HARVEST_METRICS = Object.freeze([
  { id: 'production', key: 'productionBu', label: 'Grain production', unit: 'bushels', axisUnit: 'million bu' },
  { id: 'yield', key: 'yieldBuPerAcre', label: 'Reported grain yield', unit: 'bushels / harvested acre', axisUnit: 'bu / acre' },
  { id: 'harvested', key: 'harvestedAcres', label: 'Harvested for grain', unit: 'acres', axisUnit: 'million acres' },
  { id: 'planted', key: 'plantedAcres', label: 'All-purpose area planted', unit: 'acres', axisUnit: 'million acres' },
]);
export const HARVEST_LIMIT = 'These are retained annual statewide USDA estimates, not field measurements or a forecast. Historic published values can be revised. Corn and sorghum planted acres include all uses; harvested acres and production refer to grain, not silage. Their difference is not a crop-loss estimate. Bushels are commodity-specific units, not a common mass; do not sum crops or infer comparative physical productivity. Unread years are capture gaps, not zero or proof of missing USDA data.';
export const HARVEST_ACCOUNTING_METHOD = 'Each retained row reconciles reported production to harvested grain acres × reported grain yield. Split the change from year A to B symmetrically: area change × mean of the two reported yields, plus yield change × mean of the two harvested areas. The terms add to the reported production difference. This is arithmetic accounting, not attribution to weather, management, irrigation or any other cause.';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) => object(value) && Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
const integer = (value, lo, hi) => Number.isSafeInteger(value) && value >= lo && value <= hi;
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const yearValid = year => HARVEST_YEARS.includes(year);
export const harvestCrop = id => HARVEST_CROPS.find(c => c.id === id) || null;
export const harvestMetric = id => HARVEST_METRICS.find(m => m.id === id) || null;
export const harvestCoverage = snapshot => `${HARVEST_SOURCE.from}–${HARVEST_SOURCE.to} · ${snapshot.records.length} retained years · ${snapshot.unreadYears.length === 1 ? snapshot.unreadYears[0] + ' gap' : snapshot.unreadYears.length ? snapshot.unreadYears.length + ' capture gaps' : 'complete annual capture'}`;
const fail = () => { throw Error('Invalid retained Kansas harvest projection.'); };
const yieldTenths = v => Math.round(v * 10);

export function validateHarvestShape(snapshot) {
  if (!exact(snapshot, ['format', 'capturedAt', 'source', 'records', 'unreadYears', 'projectionSha256']) || snapshot.format !== HARVEST_FORMAT ||
      typeof snapshot.capturedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(snapshot.capturedAt) || !Number.isFinite(Date.parse(snapshot.capturedAt)) ||
      JSON.stringify(snapshot.source) !== JSON.stringify(HARVEST_SOURCE) || !sha(snapshot.projectionSha256) ||
      !Array.isArray(snapshot.records) || snapshot.records.length < 2 || snapshot.records.length > HARVEST_YEARS.length) fail();
  let previous = 0;
  for (const row of snapshot.records) {
    if (!exact(row, ['year', 'crops', 'receipt']) || !yearValid(row.year) || row.year <= previous ||
        !exact(row.crops, HARVEST_CROPS.map(c => c.id))) fail();
    const receipt = row.receipt;
    if (!exact(receipt, ['url', 'finalUrl', 'title', 'inspectedHtmlBytes', 'inspectedHtmlSha256']) ||
        receipt.url !== harvestYearUrl(row.year) || ![harvestYearUrl(row.year), harvestFinalUrl(row.year)].includes(receipt.finalUrl) ||
        receipt.title !== harvestTitle(row.year) || !integer(receipt.inspectedHtmlBytes, 1, 200000) || !sha(receipt.inspectedHtmlSha256)) fail();
    for (const crop of HARVEST_CROPS) {
      const v = row.crops[crop.id];
      if (!exact(v, ['plantedAcres', 'harvestedAcres', 'yieldBuPerAcre', 'productionBu']) ||
          !integer(v.plantedAcres, 1, 20000000) || !integer(v.harvestedAcres, 1, v.plantedAcres) ||
          typeof v.yieldBuPerAcre !== 'number' || !Number.isFinite(v.yieldBuPerAcre) || v.yieldBuPerAcre <= 0 || v.yieldBuPerAcre > 500 ||
          Math.abs(yieldTenths(v.yieldBuPerAcre) - v.yieldBuPerAcre * 10) > 1e-8 || !integer(v.productionBu, 1, 3000000000) ||
          v.harvestedAcres * yieldTenths(v.yieldBuPerAcre) !== v.productionBu * 10) fail();
    }
    previous = row.year;
  }
  const observed = new Set(snapshot.records.map(r => r.year));
  if (JSON.stringify(snapshot.unreadYears) !== JSON.stringify(HARVEST_YEARS.filter(y => !observed.has(y)))) fail();
  return snapshot;
}

export async function validateHarvest(snapshot) {
  validateHarvestShape(snapshot);
  const { projectionSha256, ...payload } = snapshot;
  const bytes = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(payload)));
  const actual = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
  if (actual !== projectionSha256) throw Error('Retained harvest fingerprint did not match.');
  return snapshot;
}

export function harvestSelection(snapshot, input = {}) {
  input = input || {};
  const years = snapshot.records.map(r => r.year);
  let yearA = years.includes(input.yearA) ? input.yearA : years[0];
  let yearB = years.includes(input.yearB) ? input.yearB : years.at(-1);
  if (yearA >= yearB) { yearA = years[0]; yearB = years.at(-1); }
  return { crop: harvestCrop(input.crop)?.id || 'wheat', metric: harvestMetric(input.metric)?.id || 'production', yearA, yearB };
}

export function harvestHistoryHref(settings) {
  const { crop, metric, yearA, yearB, snapshotSha256 } = settings || {};
  if (!harvestCrop(crop) || !harvestMetric(metric) || !yearValid(yearA) || !yearValid(yearB) || yearA >= yearB || !sha(snapshotSha256)) return null;
  return HARVEST_ROUTE + '?' + new URLSearchParams({ crop, metric, a: String(yearA), b: String(yearB), snapshot: snapshotSha256 });
}

export function harvestSelectionFromSearch(snapshot, search) {
  const p = new URLSearchParams(search), single = k => p.getAll(k).length === 1 ? p.get(k) : null;
  const readYear = k => /^\d{4}$/.test(single(k) || '') ? Number(single(k)) : null;
  const input = { crop: single('crop'), metric: single('metric'), yearA: readYear('a'), yearB: readYear('b') };
  const selection = harvestSelection(snapshot, input);
  const badYear = p.has('a') && selection.yearA !== input.yearA || p.has('b') && selection.yearB !== input.yearB;
  return { selection, notice: p.has('snapshot') && single('snapshot') !== snapshot.projectionSha256
    ? 'The linked capture differs from this retained projection. Your exact saved report remains intact; this is a separate current retained view.'
    : badYear ? 'The requested comparison years are not available together in this retained capture. Showing its supported comparison.' : '' };
}

export function harvestSeries(snapshot, crop, metric, from = HARVEST_SOURCE.from, to = HARVEST_SOURCE.to) {
  const m = harvestMetric(metric);
  if (!m || !harvestCrop(crop)) return [];
  const byYear = new Map(snapshot.records.map(row => [row.year, row]));
  return HARVEST_YEARS.filter(year => year >= from && year <= to).map(year => ({ year, value: byYear.get(year)?.crops[crop][m.key] ?? null }));
}

export function harvestComparison(snapshot, input) {
  const selection = harvestSelection(snapshot, input), a = snapshot.records.find(r => r.year === selection.yearA), b = snapshot.records.find(r => r.year === selection.yearB);
  const first = a.crops[selection.crop], second = b.crops[selection.crop];
  const ya = yieldTenths(first.yieldBuPerAcre), yb = yieldTenths(second.yieldBuPerAcre);
  // Integer arithmetic at twentieths of a bushel (area × average yield).
  const area20 = (second.harvestedAcres - first.harvestedAcres) * (ya + yb);
  const yield20 = (yb - ya) * (first.harvestedAcres + second.harvestedAcres);
  const productionChange = second.productionBu - first.productionBu;
  if (area20 + yield20 !== productionChange * 20) fail();
  return { selection, a, b, first, second, productionChange, areaTerm: area20 / 20, yieldTerm: yield20 / 20,
    measures: HARVEST_METRICS.map(m => ({ ...m, first: first[m.key], second: second[m.key], change: m.id === 'yield' ? (yb - ya) / 10 : second[m.key] - first[m.key] })) };
}

const cell = v => '"' + String(v ?? '').replaceAll('"', '""') + '"';
export function harvestCsv(snapshot, input) {
  const s = harvestSelection(snapshot, input), crop = harvestCrop(s.crop), byYear = new Map(snapshot.records.map(row => [row.year, row]));
  const rows = HARVEST_YEARS.filter(y => y >= s.yearA && y <= s.yearB).map(year => {
    const row = byYear.get(year), v = row?.crops[s.crop];
    return [year, crop.label, v?.plantedAcres, v?.harvestedAcres, v?.yieldBuPerAcre, v?.productionBu,
      row ? 'retained annual estimate' : 'year not retrieved', harvestYearUrl(year), row?.receipt.inspectedHtmlSha256,
      snapshot.capturedAt, snapshot.projectionSha256];
  });
  return [['Harvest year', 'Crop', 'All-purpose planted acres', 'Harvested grain acres', 'Reported yield (BU / ACRE)', 'Reported production (BU)', 'Capture status', 'Requested annual overview URL', 'Inspected HTML text SHA-256', 'Extraction processed at (UTC)', 'Projection SHA-256'], ...rows].map(r => r.map(cell).join(',')).join('\r\n');
}

export function harvestExportJSON(snapshot, input) {
  const comparison = harvestComparison(snapshot, input);
  const { selection, productionChange, areaTerm, yieldTerm } = comparison;
  return JSON.stringify({ format: 'kfm-harvest-history-export-v1', status: 'retained-provider-context-not-admitted', selection, productionChange, areaTerm, yieldTerm, method: HARVEST_ACCOUNTING_METHOD, note: HARVEST_LIMIT, snapshot }, null, 2);
}
