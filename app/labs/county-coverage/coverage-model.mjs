import { KANSAS_COUNTIES } from '../county-model.mjs';
import { validateDroughtSnapshot } from '../county-drought/drought-model.mjs';
import { safeCell } from '../../living-welcome/stories/record-model.mjs';

export const COVERAGE_SOURCES = Object.freeze([
  { id: 'census-mosaic', label: 'Population', provider: 'U.S. Census Bureau', unit: 'annual estimates',
    vintage: 'Population Estimates Program · Vintage 2025', href: '/compare?what=places',
    note: 'July 1 population estimates. One vintage revises the full 2020–2025 series; 2020 change components cover a partial year.' },
  { id: 'county-conditions', label: 'ACS conditions', provider: 'U.S. Census Bureau', unit: 'five-year periods',
    vintage: 'ACS five-year vintages 2014, 2019 and 2024', href: '/compare?what=places',
    note: 'Income, housing, education and other period estimates retain their margins of error. A record does not mean every measure is available.' },
  { id: 'county-drought', label: 'Drought', provider: 'U.S. Drought Monitor', unit: 'weekly assessments',
    vintage: 'Captured 2020–2025 assessments', href: '/labs/county-drought',
    note: 'Counts assessed weeks, not drought days. A week with no drought is still a reported assessment.' },
  { id: 'air-and-health', label: 'Monitored air', provider: 'U.S. Environmental Protection Agency', unit: 'annual summaries',
    vintage: 'Captured 2000–2025 annual county AQI', href: '/compare?what=places',
    note: 'Only county-years with monitoring records appear. An annual summary may cover fewer than 365 or 366 days; absent records do not mean clean air.' },
]);

export const COVERAGE_STATES = Object.freeze({
  'not-checked': 'Not checked', checking: 'Checking', unavailable: 'Unavailable',
  present: 'Records present', empty: 'No records here',
});
const known = new Map(KANSAS_COUNTIES.map(county => [county.fips, county.name]));
const blank = state => ({ state, records: null, periodsPresent: null, periodsExamined: null,
  missingPeriods: null, firstPeriod: null, lastPeriod: null, periods: [] });
const fail = () => { throw new Error('The captured records do not match the county coverage contract.'); };

function annualPeriods(descriptor) {
  const from = Number(descriptor?.observed?.from), to = Number(descriptor?.observed?.to);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1800 || to > 2100 || from > to) fail();
  return Array.from({ length: to - from + 1 }, (_, index) => String(from + index));
}

function summarizeSource(definition, input, descriptor, droughtManifest) {
  const state = input?.state === 'loading' ? 'checking' : input?.state === 'unavailable' ? 'unavailable' : 'not-checked';
  const cells = new Map(KANSAS_COUNTIES.map(county => [county.fips, blank(state)]));
  const metadata = { ...definition, state, records: null, countiesPresent: null, countiesAbsent: null,
    countiesPartial: null, periodsExamined: null, periodLabel: 'Awaiting verified records', sourceUrls: [],
    capturedAt: descriptor?.retrievedAt ?? null, path: descriptor?.path ?? null,
    sha256: descriptor?.sha256 ?? null, bytes: descriptor?.bytes ?? null,
    error: state === 'unavailable' ? 'The captured file could not be read and verified. Retry this source.' : null };
  if (input?.state !== 'ready') return { metadata, cells };
  try {
    if (!descriptor || !/^[a-f0-9]{64}$/.test(descriptor.sha256) || !Number.isInteger(descriptor.records)) fail();
    const records = new Map(KANSAS_COUNTIES.map(county => [county.fips, []]));
    let periods, sourceUrls, periodLabel;
    if (definition.id === 'county-drought') {
      const snapshot = validateDroughtSnapshot(input.value, droughtManifest);
      periods = snapshot.weeks;
      for (const county of snapshot.counties) {
        if (known.get(county.id) !== county.name) fail();
        records.set(county.id, snapshot.weeks.filter((_week, index) => county.values[index] !== null));
      }
      sourceUrls = snapshot.sources.map(source => source.url);
      periodLabel = snapshot.period.from + ' to ' + snapshot.period.to;
    } else {
      const bundle = input.value;
      if (bundle?.story !== definition.id || bundle?.data?.kind !== 'records' || !Array.isArray(bundle.data.records)) fail();
      if (definition.id === 'county-conditions') {
        const years = Object.keys(bundle.data.sourceDefinitions ?? {}).map(Number).sort((a, b) => a - b);
        if (!years.length || years.some(year => !Number.isInteger(year) || year < 1804 || year > 2100)) fail();
        periods = years.map(year => String(year));
        periodLabel = years.map(year => String(year - 4) + '–' + year).join(', ');
      } else {
        periods = annualPeriods(descriptor);
        periodLabel = periods[0] + '–' + periods.at(-1) + (definition.id === 'census-mosaic' ? ' · July 1 estimates' : ' · calendar years');
      }
      const seen = new Set();
      for (const row of bundle.data.records) {
        const period = String(row.year), key = row.fips + '/' + period;
        if (!known.has(row.fips) || known.get(row.fips) !== row.name || !Number.isInteger(row.year) || !periods.includes(period) || seen.has(key)) fail();
        if (definition.id === 'county-conditions' && row.period !== String(row.year - 4) + '–' + row.year) fail();
        seen.add(key);
        records.get(row.fips).push(period);
      }
      sourceUrls = (bundle.sources ?? []).map(source => source.url).filter(url => typeof url === 'string' && url.startsWith('https://'));
    }
    let total = 0, present = 0, partial = 0;
    for (const [fips, supplied] of records) {
      const sorted = [...supplied].sort();
      total += sorted.length;
      if (sorted.length) present++;
      if (sorted.length && sorted.length < periods.length) partial++;
      cells.set(fips, { state: sorted.length ? 'present' : 'empty', records: sorted.length,
        periodsPresent: sorted.length, periodsExamined: periods.length, missingPeriods: periods.length - sorted.length,
        firstPeriod: sorted[0] ?? null, lastPeriod: sorted.at(-1) ?? null, periods: sorted });
    }
    if (total !== descriptor.records || !sourceUrls.length) fail();
    return { cells, metadata: { ...metadata, state: 'ready', records: total, countiesPresent: present,
      countiesAbsent: KANSAS_COUNTIES.length - present, countiesPartial: partial,
      periodsExamined: periods.length, periodLabel, sourceUrls, error: null } };
  } catch {
    return { cells: new Map(KANSAS_COUNTIES.map(county => [county.fips, blank('unavailable')])),
      metadata: { ...metadata, state: 'unavailable', error: 'County coverage validation failed. No record counts are shown for this source.' } };
  }
}

/** Counts only files already verified by the existing bounded public loaders. No catalog or Dev database inference. */
export function buildCountyCoverage(inputs = {}, descriptors = {}, droughtManifest = null) {
  const sources = COVERAGE_SOURCES.map(source => summarizeSource(source, inputs[source.id], descriptors[source.id], droughtManifest));
  return { scope: 'captured-public-files', sources: sources.map(source => source.metadata),
    rows: KANSAS_COUNTIES.map(county => ({ ...county, cells: Object.fromEntries(sources.map(source => [source.metadata.id, source.cells.get(county.fips)])) })),
    checkedSources: sources.filter(source => source.metadata.state === 'ready').length };
}

export function coverageCsv(model) {
  return [['county_fips', 'county_name', 'dataset', 'coverage_scope', 'status', 'records', 'periods_present', 'periods_examined',
    'periods_without_records', 'first_record_period', 'last_record_period', 'reported_periods', 'source_period', 'source_vintage',
    'captured_at', 'snapshot_sha256', 'snapshot_path', 'provider_urls'],
  ...model.rows.flatMap(county => model.sources.map(source => {
    const cell = county.cells[source.id];
    return [county.fips, county.name, source.id, model.scope, cell.state, cell.records, cell.periodsPresent, cell.periodsExamined,
      cell.missingPeriods, cell.firstPeriod, cell.lastPeriod, cell.periods.join('|'), source.periodLabel, source.vintage,
      source.capturedAt, source.sha256, source.path, source.sourceUrls.join('|')].map(value => safeCell(value ?? ''));
  }))];
}
