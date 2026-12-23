// Descriptive consecutive-day runs over the lab's qualified station readings.
// These thresholds do not define formal heatwaves, frost damage or hazards.
const DAY = 86400000;
const KINDS = Object.freeze({ heat: 'tmax', frost: 'tmin', wet: 'prcp' });
const finite = value => typeof value === 'number' && Number.isFinite(value);

export function analyseClimateEvents(analysis, { kind = 'heat', minimumDays = 2 } = {}) {
  if (!Object.hasOwn(KINDS, kind) || !Number.isInteger(minimumDays) || minimumDays < 1 || minimumDays > 366) {
    throw new Error('Choose heat, frost or wet events and a minimum duration from 1 to 366 days.');
  }
  const { year, month, heatC, wetMm, days } = analysis ?? {};
  if (!Number.isInteger(year) || year < 2020 || year > 2025 || !Number.isInteger(month) || month < 0 || month > 12 ||
      !finite(heatC) || heatC < -60 || heatC > 60 || !finite(wetMm) || wetMm < 0.1 || wetMm > 500 || !Array.isArray(days)) {
    throw new Error('Use the current qualified climate analysis.');
  }
  const first = Date.UTC(year, month ? month - 1 : 0, 1);
  const last = month ? Date.UTC(year, month, 1) : Date.UTC(year + 1, 0, 1);
  const expectedDays = (last - first) / DAY;
  if (days.length !== expectedDays || days.some((day, index) => day.date !== new Date(first + index * DAY).toISOString().slice(0, 10))) {
    throw new Error('Event analysis requires a complete, ordered observation calendar.');
  }
  const element = KINDS[kind];
  const states = days.map(day => {
    const reading = day[element];
    const valid = reading?.state === 'reported' && finite(reading.value) && Number.isInteger(reading.raw) && reading.value === reading.raw / 10;
    return !valid ? 'unavailable-day' : (
      kind === 'heat' ? reading.value >= heatC : kind === 'frost' ? reading.value <= 0 : reading.value >= wetMm
    ) ? 'matching-day' : 'nonmatching-day';
  });
  const events = [];
  let run = null;
  function finish(endBoundary) {
    if (!run) return;
    if (run.days >= minimumDays) {
      const { totalTenths, ...event } = run;
      events.push({ ...event, totalMm: kind === 'wet' ? totalTenths / 10 : null, endBoundary });
    }
    run = null;
  }
  for (let index = 0; index < days.length; index++) {
    if (states[index] !== 'matching-day') {
      finish(states[index]);
      continue;
    }
    const day = days[index];
    if (!run) run = { from: day.date, to: day.date, days: 0, peakC: null, totalTenths: 0,
      startBoundary: index === 0 ? 'selection-edge' : states[index - 1] };
    run.to = day.date;
    run.days++;
    if (kind === 'wet') run.totalTenths += day.prcp.raw;
    else run.peakC = run.peakC === null ? day[element].value : (kind === 'heat' ? Math.max : Math.min)(run.peakC, day[element].value);
  }
  finish('selection-edge');
  events.sort((a, b) => b.days - a.days || a.from.localeCompare(b.from));
  const validDays = states.filter(state => state !== 'unavailable-day').length;
  return { station: analysis.station, source: analysis.source,
    selection: { year, month, kind, minimumDays, heatC, wetMm },
    period: { from: days[0].date, to: days.at(-1).date },
    support: { expectedDays, validDays, unavailableDays: expectedDays - validDays,
      matchingDays: states.filter(state => state === 'matching-day').length }, events };
}

export function climateEventReceipt(analysis, descriptor) {
  if (descriptor?.id !== analysis.station?.id || JSON.stringify(descriptor.source) !== JSON.stringify(analysis.source) ||
      typeof descriptor.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(descriptor.sha256) ||
      !Number.isInteger(descriptor.bytes) || descriptor.bytes < 1 ||
      descriptor.url !== `/science-data/daily-climate/${descriptor.id.toLowerCase()}-${descriptor.sha256.slice(0, 16)}.json`) {
    throw new Error('Event evidence must match the current station snapshot.');
  }
  const { station, source, selection, period, support, events } = analysis;
  return { schema: 'kfm.daily-climate-events/v1', scope: 'provider-context', station, selection, period, support, events,
    source, snapshot: { url: descriptor.url, sha256: descriptor.sha256, bytes: descriptor.bytes },
    method: { id: 'kfm.qualified-calendar-runs/v1',
      rule: selection.kind === 'heat' ? 'Qualified TMAX >= heatC' : selection.kind === 'frost' ? 'Qualified TMIN <= 0 C' : 'Qualified daily PRCP >= wetMm',
      ranking: 'Maximal runs of consecutive observation dates, longest first; equal durations use earliest start date.',
      boundaries: 'A nonmatching or unavailable reading ends a run. Selection edges and unavailable neighbors leave continuation unknown.' },
    documentation: 'https://www.ncei.noaa.gov/pub/data/ghcn/daily/readme.txt',
    limitations: [
      'Descriptive station-day runs, not formal heatwave, frost damage, storm, drought or hazard classifications.',
      'Only qualified readings count. No gaps are filled; trace and partial-period precipitation cannot extend a wet run.',
      'Durations count confirmed matching days inside the selected month or year. Runs can continue outside the selection or across an unavailable neighbor.',
      'Station observation dates do not establish hourly exposure, timing, county-wide conditions or forecasts.',
      'Captured source hashes identify local bytes; they are not provider-issued checksums or KFM source admission.',
    ] };
}

const cell = value => `"${String(value ?? '').replaceAll('"', '""')}"`;

export function climateEventCsv(analysis, descriptor) {
  const receipt = climateEventReceipt(analysis, descriptor);
  const { station, selection, support, source, snapshot } = receipt;
  const columns = ['station_id', 'station_name', 'year', 'month', 'event_kind', 'minimum_days', 'heat_C', 'wet_mm',
    'event_from', 'event_to', 'confirmed_days', 'peak_C', 'quantified_precipitation_mm', 'start_boundary', 'end_boundary',
    'expected_days', 'valid_days', 'unavailable_days', 'matching_days', 'method_id', 'source_url', 'source_sha256',
    'captured_at', 'snapshot_url', 'snapshot_sha256'];
  // An explicit support-only row retains zero-events versus unavailable-data evidence.
  const rows = (analysis.events.length ? analysis.events : [null]).map(event => [
    station.id, station.name, selection.year, selection.month, selection.kind, selection.minimumDays, selection.heatC, selection.wetMm,
    event?.from, event?.to, event?.days, event?.peakC, event?.totalMm, event?.startBoundary, event?.endBoundary,
    support.expectedDays, support.validDays, support.unavailableDays, support.matchingDays, receipt.method.id,
    source.url, source.sha256, source.capturedAt, snapshot.url, snapshot.sha256,
  ]);
  return [columns, ...rows].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
