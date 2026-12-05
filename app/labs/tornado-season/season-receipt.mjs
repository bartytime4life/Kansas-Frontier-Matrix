import { validStoryBundle } from '../../living-welcome/stories/story-bundle.mjs';
import { PUBLIC_LAB_SNAPSHOTS } from '../public-snapshots.mjs';
import { busiestDate, mapCoverage, PERIODS, seasonQuery, seasonRows, seasonSettings, summarizeSeason, summarizeYears } from './season-model.mjs';

const METHODS = Object.freeze({
  trackCount: 'Count each source row reported as starting in Kansas in the selected window.',
  dayCount: 'Count each distinct reported date with one or more selected tracks.',
  busiestDate: 'Use the earliest date when multiple dates share the highest track count.',
  annualComparison: 'Use every year in the selected period for the selected month or all months. Include years with zero matching records. For an even number of years, average the two middle values.',
  map: 'Count starts and two-point paths inside the map frame separately from all selected tracks.',
});

/** The Lab calls this only with a bundle verified by the public snapshot loader. */
export function createSeasonReceipt(bundle, settings, publicOrigin) {
  const snapshot = PUBLIC_LAB_SNAPSHOTS['tornado-tracks'];
  const source = bundle?.data?.sourceSnapshot;
  if (!validStoryBundle(bundle, 'tornado-tracks') || bundle.data.records.length !== snapshot.records ||
      !source || !/^[a-f0-9]{64}$/.test(source.rawSha256 ?? '') ||
      !Number.isInteger(source.rawBytes) || source.rawBytes <= 0 ||
      typeof source.url !== 'string' || !source.url.startsWith('https://') ||
      source.retrievedAt !== snapshot.retrievedAt) {
    throw new Error('The loaded NOAA snapshot and source receipt are required.');
  }
  const applied = seasonSettings({ ...settings, month: String(settings?.month), year: String(settings?.year) });
  if (Object.keys(applied).some(key => applied[key] !== settings?.[key])) throw new Error('Use the current applied season settings.');

  const period = PERIODS.find(option => option.id === applied.period);
  const { months, ...periodTotals } = summarizeSeason(bundle.data.records, period);
  const selected = applied.month ? [months[applied.month - 1]] : months;
  const rows = seasonRows(selected, applied.year);
  const coverage = mapCoverage(rows);
  const replayUrl = new URL('/labs/tornado-season', publicOrigin);
  replayUrl.search = seasonQuery(applied).toString();

  return {
    schema: 'kfm.tornado-season-analysis/v1',
    scope: 'local-analysis-of-public-source-snapshot',
    replayUrl: replayUrl.href,
    selection: { ...applied, fromYear: period.from, toYear: period.to, month: applied.month || null, year: applied.year || null },
    results: {
      tracks: rows.length,
      days: new Set(rows.map(row => row.date)).size,
      busiestDate: busiestDate(selected, applied.year),
      map: { starts: coverage.starts.length, endpointPaths: coverage.paths.length },
    },
    periodTotals,
    annualComparison: summarizeYears(selected, period),
    method: { ...METHODS },
    publicSnapshot: { path: snapshot.path, sha256: snapshot.sha256, bytes: snapshot.bytes, preparedAt: bundle.built_at },
    sourceSnapshot: { url: source.url, retrievedAt: source.retrievedAt, rawSha256: source.rawSha256, rawBytes: source.rawBytes },
    sourceLimits: [...bundle.data.limits],
  };
}
