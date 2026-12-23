import { PUBLIC_LAB_SNAPSHOTS } from '../public-snapshots.mjs';
import { validStoryBundle } from '../../living-welcome/stories/story-bundle.mjs';
import { safeCell } from '../../living-welcome/stories/record-model.mjs';
import { FLOW_SITES, buildFlowComparison, daysAtFlow, flowAtFrequency, flowCsvRows, flowPeriods, flowSettings } from './flow-model.mjs';

const METHODS = Object.freeze({
  profile: 'kfm.empirical-flow-duration/v1',
  measurement: 'USGS discharge parameter 00060, daily mean statistic 00003, cubic feet per second (ft3/s).',
  pairing: 'Include a date only when both selected gauges report finite nonnegative daily mean discharge; use the same matched dates for both curves.',
  frequency: 'Sort matched daily means descending. Select rank ceil(requestedPercent * matchedDays / 100); include all equal-flow ties when reporting reached days and share. This is an observed value, not an interpolated quantile.',
  threshold: 'Count matched daily means greater than or equal to the applied threshold. Divide by matched days, not calendar days.',
  missing: 'Do not interpolate or replace missing values. Preserve reported zero and retain excluded calendar dates in the daily CSV.',
  qualifiers: 'Retain USGS qualifiers with each reading, including provisional and estimated values; do not infer an unreported quality assessment.',
  chart: 'compressed uses log(1 + flow); linear uses equal flow spacing. The display scale does not change the calculations.',
});
const LIMITS = [
  'Selected gauges drain different areas; discharge alone does not compare runoff per square mile or provide statewide coverage.',
  'Daily means smooth short peaks. This analysis is not a flood stage, flood warning or forecast.',
];
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

/** Use the public bundle after useStoryBundle has checked its exact bytes and schema. */
export function createFlowReport(bundle, settings) {
  const snapshot = PUBLIC_LAB_SNAPSHOTS['river-memory'], source = bundle?.data?.sourceSnapshot;
  if (!validStoryBundle(bundle, 'river-memory') || !source || !digest(source.rawSha256) ||
      typeof source.retrievedAt !== 'string' || !Number.isFinite(Date.parse(source.retrievedAt)) ||
      typeof bundle.built_at !== 'string' || !Number.isFinite(Date.parse(bundle.built_at)) ||
      !Number.isInteger(source.rawBytes) || source.rawBytes <= 0 || typeof source.url !== 'string' || !source.url.startsWith('https://')) {
    throw new Error('The loaded USGS snapshot and source receipt are required.');
  }
  const normalized = flowSettings(Object.fromEntries(Object.entries(settings || {}).map(([key, value]) => [key, String(value)])));
  if (Object.keys(normalized).some(key => normalized[key] !== settings?.[key])) throw new Error('Use the current applied comparison settings.');
  const period = flowPeriods(bundle.data.records).find(option => option.id === normalized.period);
  if (!period) throw new Error('Choose a period available in the loaded snapshot.');
  const comparison = buildFlowComparison(bundle.data.records, period, normalized.first, normalized.second);
  const { count, days, missing, curves } = comparison;
  const results = [normalized.first, normalized.second].map((id, index) => {
    const point = flowAtFrequency(curves[index], count, normalized.frequency);
    const above = count ? daysAtFlow(curves[index], normalized.threshold) : null;
    return {
      siteCode: id, name: FLOW_SITES.find(site => site.id === id).name,
      frequency: { requestedPercent: normalized.frequency, requestedRank: count ? Math.ceil(normalized.frequency * count / 100) : null,
        dischargeCfs: point?.value ?? null, reachedDays: point?.count ?? null, reachedShare: point ? point.count / count : null },
      threshold: { dischargeCfs: normalized.threshold, atOrAboveDays: above, atOrAboveShare: above === null ? null : above / count },
    };
  });
  return {
    days,
    receipt: {
      schema: 'kfm.river-flow-analysis/v1', scope: 'local-analysis-of-public-source-snapshot',
      selection: { ...normalized, from: period.from, to: period.to, unit: 'ft3/s' },
      coverage: { calendarDays: days.length, matchedDays: count, excludedDays: days.length - count,
        missingDaysByGauge: Object.fromEntries([normalized.first, normalized.second].map((id, index) => [id, missing[index]])) },
      results, method: { ...METHODS },
      publicSnapshot: { path: snapshot.path, sha256: snapshot.sha256, bytes: snapshot.bytes, preparedAt: bundle.built_at },
      sourceSnapshot: { ...source }, sources: bundle.sources.map(item => ({ ...item })),
      limits: [...LIMITS], sourceLimits: [...bundle.data.limits],
      interpretation: 'Reproducible view settings, descriptive calculations and source metadata; not a source-admission or release receipt.',
    },
  };
}

/** Keep the original six daily columns first; append the applied analysis and provenance. */
export function flowReportCsv({ receipt, days }) {
  const { selection: s, coverage: c, results: [a, b], publicSnapshot: p, sourceSnapshot: raw } = receipt;
  const daily = flowCsvRows(days, s.first, s.second);
  const header = ['period_from', 'period_to', 'frequency_percent', 'threshold_cfs', 'chart_scale', 'matched_days',
    'first_frequency_flow_cfs', 'first_frequency_reached_days', 'first_threshold_days',
    'second_frequency_flow_cfs', 'second_frequency_reached_days', 'second_threshold_days',
    'method_profile', 'public_snapshot_path', 'public_snapshot_sha256', 'public_snapshot_prepared_at',
    'raw_source_url', 'raw_source_sha256', 'raw_source_retrieved_at'];
  const metadata = [s.from, s.to, s.frequency, s.threshold, s.scale, c.matchedDays,
    a.frequency.dischargeCfs, a.frequency.reachedDays, a.threshold.atOrAboveDays,
    b.frequency.dischargeCfs, b.frequency.reachedDays, b.threshold.atOrAboveDays,
    receipt.method.profile, p.path, p.sha256, p.preparedAt, raw.url, raw.rawSha256, raw.retrievedAt];
  return [[...daily[0], ...header], ...daily.slice(1).map(row => [...row, ...metadata].map(safeCell))];
}
