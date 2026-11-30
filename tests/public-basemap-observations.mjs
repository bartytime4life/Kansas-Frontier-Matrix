// Public capture exports finite observations, never raw provider URLs, request
// IDs, coordinates, headers, bodies, error messages/stacks or unknown fields.
export const PUBLIC_ORIGIN = 'https://kansasfrontiermatrix.com';
export const CAPTURE_URL = PUBLIC_ORIGIN + '/?topic=aviation&topics=aviation&base=aviation-chart&proj=globe&l=&ctx=&basemapTrace=1';
const choose = (value, choices, fallback = null) => choices.includes(value) ? value : fallback;
const finite = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const status = value => Number.isInteger(value) && value >= 100 && value <= 599 ? value : null;
const sources = ['openmaptiles', 'ne2_shaded', 'basemap-relief-dem', 'orientation-kansas', 'esri-imagery',
  'kansas-ng911-2024', 'photoreal-openmaptiles', 'osm-context', 'usgs-topo-context'];
const events = ['attached', 'styledataloading', 'styledata', 'style.load', 'sourcedataloading', 'sourcedata',
  'sourcedataabort', 'error', 'idle', 'resize', 'movestart', 'moveend', 'zoomstart', 'zoomend',
  'rotateend', 'pitchend', 'visibilitychange', 'navigation'];
const relation = value => choose(value, ['current', 'different', 'unknown'], 'unknown');
const view = value => choose(value, ['intersects', 'outside', 'unknown'], 'unknown');

export function publicIdentity(value) {
  if (!value || value.profile !== 'kfm.godaddy-application-inputs/v1' || value.application !== 'urdng3v1vk'
      || !/^sha256:[a-f0-9]{64}$/.test(value.sourceDigest) || count(value.sourceFileCount) === null) {
    throw new Error('PUBLIC_IDENTITY_INVALID');
  }
  return {
    profile: value.profile, application: value.application, sourceDigest: value.sourceDigest,
    sourceFileCount: value.sourceFileCount,
    sourceCommit: typeof value.sourceCommit === 'string' && /^[a-f0-9]{40}$/.test(value.sourceCommit) ? value.sourceCommit : null,
    commitState: choose(value.commitState, ['CLEAN_CHECKOUT', 'WORKTREE_MODIFIED', 'GIT_UNAVAILABLE', 'UNTRACKED_APPLICATION_INPUTS'], 'UNKNOWN'),
  };
}

export function identityMatches(expected, observed) {
  return expected.application === observed.application && expected.profile === observed.profile
    && expected.sourceDigest === observed.sourceDigest && expected.sourceFileCount === observed.sourceFileCount;
}

export function traceSnapshot(value) {
  if (!value || finite(value.startedAtEpochMs) === null || !Array.isArray(value.events) || value.events.length > 512
      || ['droppedEvents', 'uncorrelatedTiles', 'collectorErrors'].some(key => count(value[key]) === null)) {
    throw new Error('NATIVE_TRACE_INVALID');
  }
  const row = input => {
    if (!input || typeof input !== 'object') throw new Error('NATIVE_TRACE_INVALID');
    return {
      event: choose(input.event, events, 'unknown'), at: finite(input.at), generation: count(input.generation),
      basemap: choose(input.basemap, ['standard', 'midnight', 'prairie', 'aviation-chart'], 'other'),
      source: choose(input.source, sources), sourceInstance: count(input.sourceInstance),
      sourceRelation: relation(input.sourceRelation), tile: count(input.tile),
      tileState: choose(input.tileState, ['loaded', 'errored', 'loading', 'reloading', 'expired', 'unloaded']),
      status: status(input.status), cancelled: input.cancelled === true,
      viewport: [count(input.viewport?.[0]), count(input.viewport?.[1])],
      hidden: input.hidden === true, viewRelation: view(input.viewRelation),
    };
  };
  return {
    startedAtEpochMs: value.startedAtEpochMs, events: value.events.map(row),
    firstFailure: value.firstFailure === null ? null : row(value.firstFailure),
    firstFailureView: value.firstFailureView === null ? null : {
      at: finite(value.firstFailureView?.at), scope: relation(value.firstFailureView?.scope), relation: view(value.firstFailureView?.relation),
    },
    droppedEvents: value.droppedEvents, uncorrelatedTiles: value.uncorrelatedTiles, collectorErrors: value.collectorErrors,
  };
}

function laneFor(url) {
  try {
    const value = new URL(url);
    if (value.protocol !== 'https:') return 'other';
    if (value.hostname === 's3.amazonaws.com' && value.pathname.startsWith('/elevation-tiles-prod/terrarium/')) return 'basemap-relief';
    if (value.hostname === 'tiles.openfreemap.org') return 'basemap-vector';
    if (value.origin === PUBLIC_ORIGIN && value.pathname === '/api/governed/v1/layers') return 'governed-catalog';
    if (value.origin === PUBLIC_ORIGIN && value.pathname === '/api/aviation/traffic') return 'aircraft';
  } catch { /* Malformed/unknown URLs remain unclassified and are never exported. */ }
  return 'other';
}

export function networkCollector({ eventLimit = 512, requestLimit = 4096 } = {}) {
  const requests = new Map(), records = [], firstFailureByLane = {}, counts = {};
  let sequence = 0, droppedEvents = 0, unmatchedEvents = 0, untrackedRequests = 0;
  const append = row => {
    counts[row.lane] ??= { requests: 0, httpErrors: 0, failed: 0, cancelled: 0, completed: 0 };
    const totals = counts[row.lane];
    if (row.event === 'request') totals.requests++;
    if (row.status >= 400) totals.httpErrors++;
    if (row.cancelled) totals.cancelled++;
    else if (row.event === 'failed') totals.failed++;
    if (row.event === 'finished') totals.completed++;
    if (!row.cancelled && (row.status >= 400 || row.event === 'failed')) firstFailureByLane[row.lane] ??= { ...row };
    if (records.length === eventLimit) { records.shift(); droppedEvents++; }
    records.push(row);
  };
  return {
    observe(method, input) {
      if (!['Network.requestWillBeSent', 'Network.responseReceived', 'Network.loadingFailed', 'Network.loadingFinished'].includes(method)) return;
      if (method === 'Network.requestWillBeSent') {
        if (!requests.has(input.requestId) && requests.size >= requestLimit) { untrackedRequests++; return; }
        const previous = requests.get(input.requestId);
        if (previous && input.redirectResponse) append({ ...previous, event: 'redirect', at: finite(input.timestamp),
          wallTime: finite(input.wallTime), status: status(input.redirectResponse.status), cancelled: false, cors: null });
        requests.set(input.requestId, { request: ++sequence, lane: laneFor(input.request?.url) });
      }
      const request = requests.get(input.requestId);
      if (!request) { unmatchedEvents++; return; }
      const event = { 'Network.requestWillBeSent': 'request', 'Network.responseReceived': 'response',
        'Network.loadingFailed': 'failed', 'Network.loadingFinished': 'finished' }[method];
      append({ ...request, event, at: finite(input.timestamp), wallTime: finite(input.wallTime),
        status: status(input.response?.status), cancelled: input.canceled === true || input.errorText === 'net::ERR_ABORTED',
        cors: input.corsErrorStatus?.corsError === 'MissingAllowOriginHeader' ? 'MISSING_ALLOW_ORIGIN' : input.corsErrorStatus ? 'CORS_OTHER' : null });
      if (event === 'failed' || event === 'finished') requests.delete(input.requestId);
    },
    snapshot() {
      return structuredClone({ events: records, firstFailureByLane, counts, requestCount: sequence,
        droppedEvents, unmatchedEvents, untrackedRequests, activeRequests: requests.size });
    },
  };
}

export function compactTrace(trace) {
  return { ...trace, events: trace.events.slice(-12), capturedEvents: trace.events.length };
}
