import assert from 'node:assert/strict';
import test from 'node:test';
import { publicIdentity, identityMatches, traceSnapshot, networkCollector } from './public-basemap-observations.mjs';
import { capture } from './public-basemap-capture.mjs';

const identity = { profile: 'kfm.godaddy-application-inputs/v1', application: 'urdng3v1vk',
  sourceDigest: 'sha256:' + 'a'.repeat(64), sourceFileCount: 1596, sourceCommit: null, commitState: 'WORKTREE_MODIFIED' };
const event = { event: 'error', at: 0, generation: 2, basemap: 'aviation-chart', source: 'basemap-relief-dem',
  sourceInstance: 1, sourceRelation: 'current', tile: 7, tileState: 'errored', status: 503, cancelled: false,
  viewport: [1440, 900], hidden: false, viewRelation: 'intersects' };
const trace = { startedAtEpochMs: 1800000000000, events: [event], firstFailure: event,
  firstFailureView: { at: 20, scope: 'different', relation: 'unknown' }, droppedEvents: 3, uncorrelatedTiles: 1, collectorErrors: 0 };

test('ordinary test/import cannot start a public capture without explicit opt-in', async () => {
  const previous = process.env.KFM_PUBLIC_BASEMAP_CAPTURE;
  delete process.env.KFM_PUBLIC_BASEMAP_CAPTURE;
  try { await assert.rejects(capture(), /PUBLIC_CAPTURE_REQUIRES_EXPLICIT_OPT_IN/); }
  finally {
    if (previous === undefined) delete process.env.KFM_PUBLIC_BASEMAP_CAPTURE;
    else process.env.KFM_PUBLIC_BASEMAP_CAPTURE = previous;
  }
});

test('public identity comparison binds application, profile, digest and count, not a falsely inferred commit', () => {
  assert.deepEqual(publicIdentity({ ...identity, token: 'SECRET' }), identity);
  assert.ok(identityMatches(identity, publicIdentity(identity)));
  for (const [key, value] of [['application', 'other'], ['profile', 'other'], ['sourceDigest', 'sha256:' + 'b'.repeat(64)], ['sourceFileCount', 1595]]) {
    assert.equal(identityMatches(identity, { ...identity, [key]: value }), false);
  }
});

test('invalid public identities fail before capture', () => {
  for (const value of [null, {}, { ...identity, sourceDigest: 'URL?token=SECRET' }, { ...identity, sourceFileCount: -1 }]) {
    assert.throws(() => publicIdentity(value), /PUBLIC_IDENTITY_INVALID/);
  }
});

test('native trace preserves event-time and later-view evidence and excludes unexpected sensitive fields', () => {
  const raw = structuredClone(trace);
  raw.events[0].url = 'https://provider.invalid/3/4/5?token=SECRET';
  raw.firstFailure.error = { message: 'SECRET', coordinates: [1, 2] };
  raw.firstFailureView.camera = [1, 2];
  raw.payload = 'SECRET';
  assert.deepEqual(traceSnapshot(raw), trace);
  assert.ok(!JSON.stringify(traceSnapshot(raw)).includes('SECRET'));
});

test('unregistered trace values are not exported as free-form strings', () => {
  const raw = structuredClone(trace);
  raw.events[0] = { ...event, event: 'SECRET', source: 'SECRET', basemap: 'SECRET', tileState: 'SECRET', status: 700, sourceRelation: 'SECRET', viewRelation: 'SECRET' };
  const cleaned = traceSnapshot(raw);
  assert.equal(cleaned.events[0].source, null);
  assert.equal(cleaned.events[0].status, null);
  assert.ok(!JSON.stringify(cleaned).includes('SECRET'));
});

test('missing native counters are invalid, not zero-error observations', () => {
  for (const field of ['droppedEvents', 'uncorrelatedTiles', 'collectorErrors']) {
    const raw = structuredClone(trace);
    delete raw[field];
    assert.throws(() => traceSnapshot(raw), /NATIVE_TRACE_INVALID/);
  }
  assert.throws(() => traceSnapshot({ ...trace, events: Array(513).fill(event) }), /NATIVE_TRACE_INVALID/);
});

test('page network keeps relief, catalog and cancellations distinct without leaking requests', () => {
  const collector = networkCollector();
  const request = (id, url) => collector.observe('Network.requestWillBeSent', { requestId: id, timestamp: 1, wallTime: 2, request: { url, headers: { authorization: 'SECRET' } } });
  request('RAW_ID_1', 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/1/2/3.png?token=SECRET');
  collector.observe('Network.loadingFailed', { requestId: 'RAW_ID_1', timestamp: 3, canceled: true, errorText: 'net::ERR_ABORTED' });
  request('RAW_ID_2', 'https://kansasfrontiermatrix.com/api/governed/v1/layers');
  collector.observe('Network.responseReceived', { requestId: 'RAW_ID_2', timestamp: 4, response: { status: 503, headers: { secret: 'SECRET' } } });
  request('RAW_ID_3', 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/1/2/4.png');
  collector.observe('Network.loadingFailed', { requestId: 'RAW_ID_3', timestamp: 5, errorText: 'SECRET', corsErrorStatus: { corsError: 'MissingAllowOriginHeader' } });
  const packet = collector.snapshot(), serialized = JSON.stringify(packet);
  assert.equal(packet.counts['basemap-relief'].cancelled, 1);
  assert.equal(packet.firstFailureByLane['governed-catalog'].status, 503);
  assert.equal(packet.firstFailureByLane['basemap-relief'].request, 3);
  assert.equal(packet.firstFailureByLane['basemap-relief'].cors, 'MISSING_ALLOW_ORIGIN');
  for (const sensitive of ['SECRET', 'RAW_ID', 'https:', 'terrarium', 'headers']) assert.ok(!serialized.includes(sensitive));
});

test('bounded network history retains the first failure and reports loss explicitly', () => {
  const collector = networkCollector({ eventLimit: 2, requestLimit: 1 });
  collector.observe('Network.requestWillBeSent', { requestId: '1', request: { url: 'https://tiles.openfreemap.org/1/2/3' } });
  collector.observe('Network.requestWillBeSent', { requestId: '2', request: { url: 'https://other.invalid' } });
  collector.observe('Network.loadingFailed', { requestId: '2' });
  collector.observe('Network.loadingFailed', { requestId: '1' });
  collector.observe('Network.requestWillBeSent', { requestId: '3', request: { url: 'https://other.invalid' } });
  collector.observe('Network.loadingFinished', { requestId: '3' });
  const packet = collector.snapshot();
  assert.equal(packet.events.length, 2);
  assert.equal(packet.droppedEvents, 2);
  assert.equal(packet.untrackedRequests, 1);
  assert.equal(packet.unmatchedEvents, 1);
  assert.equal(packet.firstFailureByLane['basemap-vector'].request, 1);
  assert.equal(packet.activeRequests, 0);
});
