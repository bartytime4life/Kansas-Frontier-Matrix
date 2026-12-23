import assert from 'node:assert/strict';
import test from 'node:test';
import { comparisonCsv, comparisonExportFilename, comparisonJson } from '../app/science/compare/comparison-report.mjs';
import { comparisonChange } from '../app/science/compare/comparison-change.mjs';

const point = (value, valid, expected) => ({ value, valid, expected });
const capture = (year, digit) => ({ year, url: `https://example.invalid/${year}.zip`, sha256: digit.repeat(64),
  bytes: 1200, capturedAt: '2026-11-26T12:00:00Z', providerCreated: '2026-11-24' });

function fixture() {
  return {
    schema: 'kfm.science-comparison/v1', scope: 'provider-context', location: { id: 'topeka', name: 'Topeka and Shawnee County' },
    selection: { year: 2025, compareYear: 2024 }, limitations: ['No shared spatial footprint or daily clock.'],
    series: [{
      id: 'climate', label: 'Precipitation, liquid equivalent', kind: 'observed', unit: 'mm', supportUnit: 'days',
      location: { id: 'test-station', name: 'Topeka station', scale: 'station' }, timeStandard: 'Station observation day',
      method: 'Sum quantified daily precipitation', limitation: 'Partial support retains only qualified observations',
      attribution: 'Test provider, "Weather archive"', documentation: 'https://example.invalid/method', labPath: '/labs/heat-and-rain',
      display: { url: '/science-data/test.json', sha256: 'a'.repeat(64), bytes: 1234 },
      sources: [capture(2024, 'b'), capture(2025, 'c'), capture(2023, 'd')],
      annual: { selected: point(12.5, 360, 365), comparison: point(32, 366, 366) },
      monthly: [
        { month: 1, selected: point(null, 0, 31), comparison: point(0, 31, 31) },
        { month: 2, selected: point(0, 20, 28), comparison: point(6.3, 29, 29) },
      ],
    }],
  };
}

function readCsv(text) {
  const [headers, ...rows] = text.trimEnd().split('\r\n').map((line) =>
    Array.from(`${line},`.matchAll(/(?:"((?:[^"]|"")*)"|()),/g), ([, quoted]) => quoted?.replaceAll('""', '"') ?? ''));
  return rows.map((row) => Object.fromEntries(headers.map((column, index) => [column, row[index]])));
}

test('CSV binds each report row to year-specific provider and display identities', () => {
  const report = fixture();
  const [annual, missing, february, previous, previousJanuary, previousFebruary] = readCsv(comparisonCsv(report));
  assert.equal(annual.calendar_year, '2025');
  assert.equal(annual.selection_role, 'selected');
  assert.equal(annual.period, 'annual');
  assert.equal(annual.calendar_month, '');
  assert.equal(annual.scope, 'provider-context');
  assert.equal(annual.metric, 'Precipitation, liquid equivalent');
  assert.equal(annual.unit, 'mm');
  assert.equal(annual.time_standard, 'Station observation day');
  assert.equal(annual.geographic_support, 'station');
  assert.equal(annual.attribution, report.series[0].attribution);
  assert.equal(annual.snapshot_sha256, 'a'.repeat(64));
  assert.equal(annual.snapshot_url, '/science-data/test.json');
  assert.equal(annual.source_urls, 'https://example.invalid/2025.zip');
  assert.equal(annual.source_capture_sha256, 'c'.repeat(64));
  assert.equal(annual.source_captured_at, '2026-11-26T12:00:00Z');
  assert.deepEqual(JSON.parse(annual.provider_sources_json), [capture(2025, 'c')]);
  assert.deepEqual(JSON.parse(annual.comparison_limitations_json), report.limitations);
  assert.equal(previous.source_urls, 'https://example.invalid/2024.zip');
  assert.equal(previous.selection_role, 'comparison');
  assert.equal(previousFebruary.expected_count, '29');
  assert.equal(previousJanuary.value, '0');
  assert.equal(previousJanuary.support_state, 'complete-support');
  assert.equal(february.value, '0');
  assert.equal(february.support_state, 'partial-support');
  assert.equal(missing.period, 'monthly');
  assert.equal(missing.calendar_month, '1');
  assert.equal(missing.value, '');
  assert.equal(missing.support_state, 'unavailable');
  assert.equal(missing.valid_count, '0');
  assert.equal(missing.expected_count, '31');
  assert.equal(annual.change_value, '');
  assert.equal(annual.change_coverage, 'partial');
  assert.equal(february.change_value, '');
  assert.equal(february.change_coverage, 'partial');
  assert.equal(missing.change_value, '');
  assert.equal(missing.change_coverage, 'missing');
});

test('text exports neutralize formula-like prefixes while leaving negative numbers numeric', () => {
  const report = fixture();
  const [series] = report.series;
  series.location.name = '\u200b\t=1+1';
  series.label = '  +1+1';
  series.timeStandard = '@SUM(1,1)';
  series.attribution = '－SUM(1,1)';
  series.annual.selected.value = -3.5;
  const [first] = readCsv(comparisonCsv(report));
  assert.equal(first.metric, "'  +1+1");
  assert.equal(first.place, "'\u200b\t=1+1");
  assert.equal(first.time_standard, "'@SUM(1,1)");
  assert.equal(first.attribution, "'－SUM(1,1)");
  assert.equal(first.value, '-3.5');
});

test('JSON is deterministic and preserves unavailable values, limitations, and provider metadata', () => {
  const report = fixture();
  const expected = structuredClone(report);
  expected.changeDirection = { fromYear: 2024, toYear: 2025, method: 'selected-minus-comparison' };
  expected.series[0].annual.change = { value: null, unit: 'mm', coverage: 'partial' };
  expected.series[0].monthly[0].change = { value: null, unit: 'mm', coverage: 'missing' };
  expected.series[0].monthly[1].change = { value: null, unit: 'mm', coverage: 'partial' };
  assert.equal(comparisonJson(report), comparisonJson(structuredClone(report)));
  assert.deepEqual(JSON.parse(comparisonJson(report)), expected);
  assert.deepEqual(report, fixture());
  assert.equal(comparisonExportFilename(report, 'csv'), 'kfm-science-comparison-2025-vs-2024.csv');
  assert.equal(comparisonExportFilename(report, 'json'), 'kfm-science-comparison-2025-vs-2024.json');
  assert.throws(() => comparisonExportFilename(report, 'html'));
  assert.throws(() => comparisonJson({ ...report, selection: { year: 2025, compareYear: 2025 } }));
  assert.throws(() => comparisonJson({ ...report, series: [] }));
  assert.throws(() => comparisonCsv(null));
});

test('changes keep their explicit direction on both CSV roles, including an earlier selected year and real zero', () => {
  const report = fixture();
  report.selection = { year: 2024, compareYear: 2025 };
  const [series] = report.series;
  series.annual = { selected: point(0, 366, 366), comparison: point(5, 365, 365) };
  series.monthly = [
    { month: 1, selected: point(0, 31, 31), comparison: point(0, 31, 31) },
    { month: 2, selected: point(20, 29, 29), comparison: point(15, 28, 28) },
  ];
  const before = structuredClone(report);
  const [annual, january, february, previous] = readCsv(comparisonCsv(report));
  for (const row of [annual, previous]) {
    assert.equal(row.change_from_year, '2025');
    assert.equal(row.change_to_year, '2024');
    assert.equal(row.change_value, '-5');
    assert.equal(row.change_unit, 'mm');
    assert.equal(row.change_coverage, 'complete');
    assert.equal(row.change_method, 'selected-minus-comparison');
    assert.deepEqual(JSON.parse(row.change_provider_sources_json), [capture(2024, 'b'), capture(2025, 'c')]);
  }
  assert.equal(january.change_value, '0');
  assert.equal(january.change_coverage, 'complete');
  assert.equal(february.change_value, '5');
  const exported = JSON.parse(comparisonJson(report));
  assert.deepEqual(exported.changeDirection, { fromYear: 2025, toYear: 2024, method: 'selected-minus-comparison' });
  assert.deepEqual(exported.series[0].annual.change, { value: -5, unit: 'mm', coverage: 'complete' });
  assert.deepEqual(exported.series[0].monthly.map(pair => pair.change.value), [0, 5]);
  assert.deepEqual(report, before);
});

test('a percentage measure exports percentage-point changes and withholds unusable periods in both formats', () => {
  const report = fixture();
  const [series] = report.series;
  Object.assign(series, { id: 'drought', unit: '%', supportUnit: 'assessments' });
  series.annual = { selected: point(20, 53, 53), comparison: point(35, 52, 52) };
  series.monthly = [
    { month: 1, selected: point(0, 5, 5), comparison: point(0, 4, 4) },
    { month: 2, selected: point(20, 4, 4), comparison: point(15, 5, 5) },
    { month: 3, selected: point(10, 4, 5), comparison: point(15, 5, 5) },
    { month: 4, selected: point(10, 5, 5), comparison: point(null, 0, 5) },
    { month: 5, selected: point(10, 0, 0), comparison: point(15, 5, 5) },
  ];
  const [annual, ...months] = readCsv(comparisonCsv(report));
  assert.equal(annual.change_value, '-15');
  assert.equal(annual.change_unit, 'percentage points');
  assert.deepEqual(months.slice(0, 5).map(row => [row.change_value, row.change_coverage]),
    [['0', 'complete'], ['5', 'complete'], ['', 'partial'], ['', 'missing'], ['', 'invalid']]);
  const [exported] = JSON.parse(comparisonJson(report)).series;
  assert.deepEqual(exported.annual.change, { value: -15, unit: 'percentage points', coverage: 'complete' });
  assert.deepEqual(exported.monthly.map(pair => [pair.change.value, pair.change.coverage]),
    [[0, 'complete'], [5, 'complete'], [null, 'partial'], [null, 'missing'], [null, 'invalid']]);
});

test('change calculation refuses false full coverage and non-finite arithmetic', () => {
  const complete = point(3, 31, 31);
  for (const bad of [point(4, 0, 0), point(4, 32, 31), point(4, -1, 31), point(4, 1.5, 31),
    point(4, 31, 31.5), point(4, NaN, 31), point(4, 31, Infinity), point(4, undefined, 31)]) {
    for (const pair of [{ selected: bad, comparison: complete }, { selected: complete, comparison: bad }]) {
      assert.deepEqual(comparisonChange(pair, 'AQI'), { value: null, unit: 'AQI', coverage: 'invalid' });
    }
  }
  for (const value of [null, undefined, NaN, Infinity, -Infinity, '4']) {
    assert.deepEqual(comparisonChange({ selected: point(value, 31, 31), comparison: complete }, 'AQI'),
      { value: null, unit: 'AQI', coverage: 'missing' });
  }
  assert.deepEqual(comparisonChange({ selected: point(Number.MAX_VALUE, 1, 1), comparison: point(-Number.MAX_VALUE, 1, 1) }, 'mm'),
    { value: null, unit: 'mm', coverage: 'invalid' });
});

test('area identity survives exports and distinguishes the two new comparison filenames', () => {
  const report = fixture();
  for (const [id, name] of [['wichita', 'Wichita and Sedgwick County'], ['dodge-city', 'Dodge City and Ford County']]) {
    const moved = { ...report, location: { id, name } };
    assert.equal(comparisonExportFilename(moved, 'csv'), `kfm-science-comparison-${id}-2025-vs-2024.csv`);
    assert.deepEqual(JSON.parse(comparisonJson(moved)).location, { id, name });
    assert.equal(readCsv(comparisonCsv(moved))[0].comparison_place, name);
  }
});
