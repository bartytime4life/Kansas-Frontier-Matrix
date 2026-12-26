import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import test from 'node:test';
import { KIT_FILES } from '../scripts/pc-pipeline/bundle.mjs';
import { checkGrainIntake, intakeGrain } from '../scripts/pc-pipeline/grain-intake.mjs';
import { GRAIN_SOURCE, GRAIN_URL, parseGrainReport } from '../server/grain-market.mjs';
import { sha } from '../server/pipeline-contract.mjs';

const model = { name: 'qwen3:8b', digest: 'a'.repeat(64) };
const at = '2026-12-02T00:15:00.000Z';
const raw = Buffer.from('%PDF- fixture');
const corrected = [
  'Kansas Daily Grain Bids',
  'Report Correction on 12/01/2026',
  ...['US #2 Yellow Corn', 'US #2 Sorghum', 'US #1 Soybeans', 'US #1 Hard Red Winter Wheat'].flatMap(commodity => [
    commodity + ' (Bulk)',
    'Country Elevators - Conventional',
    'Region/Location Sale Type Price($/Bu) Price Change Average Freight Delivery',
    ...['Northwest','Southwest','South','West','Central']
      .filter(region => region !== 'Central' || !commodity.includes('Soybeans'))
      .map(region => region + (commodity.includes('Winter Wheat')
        ? ' Bid Ordinary 5.6500 UP 0.2500 5.6500 4.8000 DLVD-T Current'
        : ' Bid 4.0000 UNCH 4.0000 3.9000 DLVD-T Current')),
  ]),
  '         Grain Report for 12/1/2026 - Final',
  'https://mymarketnews.ams.usda.gov/viewReport/2886',
].join('\n');

function mockOllama(decision, { digestAfter = model.digest, doneReason = 'stop' } = {}) {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/api/tags')) {
      return Response.json({ models: [{
        ...model, digest: calls.length === 1 ? model.digest : digestAfter,
        details: { format: 'gguf' }, size: 123,
      }] });
    }
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    return Response.json({
      model: model.name, done: true, done_reason: doneReason,
      message: { role: 'assistant', content: JSON.stringify(decision) },
    });
  };
  return { fetcher, calls };
}

async function setup(t, mock) {
  const root = await mkdtemp(resolve(tmpdir(), 'grain-intake-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const env = {
    guard: async () => {},
    clock: () => new Date(at),
    readText: async () => corrected,
    sourceFetcher: async (url, options) => {
      assert.equal(url, GRAIN_URL);
      assert.equal(options.redirect, 'error');
      return new Response(raw);
    },
    ollamaFetcher: mock.fetcher,
  };
  const path = digest => resolve(root, 'data/processed', GRAIN_SOURCE, digest + '.json');
  return { root, env, path };
}

test('the archived Final footer accepts padded and unpadded dates without changing the normalized date', () => {
  const result = parseGrainReport(corrected, sha(raw), at);
  assert.equal(result.reportDate, '2026-12-01');
  assert.deepEqual(parseGrainReport(corrected.replace('12/1/', '12/01/'), sha(raw), at), result);
  assert.throws(() => parseGrainReport(corrected.replace('12/1/', '12/32/'), sha(raw), at), /GRAIN_REPORT_INVALID/);
  assert.throws(() => parseGrainReport(corrected.replace(' - Final', ' - Prelim'), sha(raw), at), /GRAIN_REPORT_IDENTITY/);
  assert.ok(KIT_FILES.includes('scripts/pc-pipeline/grain-intake.mjs'));
});

test('corrected PDF gets one local review and a replayable private candidate', async t => {
  const mock = mockOllama({ decision: 'reviewed', finding: 'USDA_CORRECTION' });
  const { root, env, path } = await setup(t, mock);
  const first = await intakeGrain({ root }, model, env);
  assert.equal(first.state, 'reviewed-candidate');
  assert.equal(first.releaseState, 'unreleased');
  assert.equal(first.captureSha256, sha(raw));
  assert.equal(sha(await readFile(path(first.payloadSha256))), first.payloadSha256);
  const called = JSON.parse(mock.calls[1].options.body);
  const facts = JSON.parse(called.messages[1].content);
  assert.deepEqual(facts.correctionDates, ['2026-12-01']);
  assert.equal(facts.coverage.Corn, 5);
  assert.equal(facts.rows.length, 19);
  assert.equal(called.tools, undefined);

  await rm(path(first.payloadSha256));
  const replay = await intakeGrain({ root }, model, { ...env, clock: () => new Date('2026-12-03') });
  assert.equal(replay.reused, true);
  assert.equal(replay.reviewReceiptSha256, first.reviewReceiptSha256);
  assert.equal(sha(await readFile(path(first.payloadSha256))), first.payloadSha256);
  assert.equal(mock.calls.length, 3);
});

test('same report date with a changed PDF is reviewed separately', async t => {
  const mock = mockOllama({ decision: 'reviewed', finding: 'USDA_CORRECTION' });
  const { root, env } = await setup(t, mock);
  const first = await intakeGrain({ root }, model, env);
  const changed = await intakeGrain({ root }, model, { ...env, sourceFetcher: async () => new Response('%PDF- corrected') });
  assert.equal(changed.reportDate, first.reportDate);
  assert.notEqual(changed.captureSha256, first.captureSha256);
  assert.notEqual(changed.reviewReceiptSha256, first.reviewReceiptSha256);
  assert.equal(mock.calls.filter(call => call.url.endsWith('/api/chat')).length, 2);
});

test('a model hold never produces a processed candidate', async t => {
  const mock = mockOllama({ decision: 'held', finding: 'COVERAGE_REVIEW' });
  const { root, env, path } = await setup(t, mock);
  const result = await intakeGrain({ root }, model, env);
  assert.equal(result.state, 'held');
  await assert.rejects(readFile(path(result.payloadSha256)), { code: 'ENOENT' });
});

test('model substitution, truncated output, and a false correction finding fail closed', async t => {
  const validReview = { decision: 'reviewed', finding: 'USDA_CORRECTION' };
  const mock = mockOllama(validReview, { digestAfter: 'b'.repeat(64) });
  const { root, env } = await setup(t, mock);
  await assert.rejects(intakeGrain({ root }, model, env), /GRAIN_OLLAMA_MODEL_MISMATCH/);
  await assert.rejects(intakeGrain({ root }, { ...model, name: 'qwen3:8b-cloud' }, env), /GRAIN_OLLAMA_MODEL_PIN_REQUIRED/);
  for (const bad of [
    mockOllama(validReview, { doneReason: 'length' }),
    mockOllama({ decision: 'reviewed', finding: 'WITHIN_SCOPE' }),
  ]) {
    await assert.rejects(intakeGrain({ root }, model, { ...env, ollamaFetcher: bad.fetcher }), /GRAIN_OLLAMA_REVIEW_INVALID/);
  }
  const retry = await intakeGrain({ root }, model, { ...env, ollamaFetcher: mockOllama(validReview).fetcher });
  assert.equal(retry.state, 'reviewed-candidate');
  assert.equal(retry.reused, false);
});

test('preflight verifies the configured mount, PDF evidence and pinned model without writing or running inference', async t => {
  const mock = mockOllama({ decision: 'reviewed', finding: 'USDA_CORRECTION' });
  const { root, env } = await setup(t, mock);
  let guarded = false;
  const result = await checkGrainIntake({ root }, model, {
    ...env,
    guard: async config => { assert.equal(config.root, root); guarded = true; },
    readText: async bytes => {
      assert.ok(guarded);
      assert.deepEqual(bytes, raw);
      return corrected;
    },
  });
  assert.equal(result.state, 'preflight-ready');
  assert.equal(result.modelInference, 'unverified');
  assert.equal(result.captureSha256, sha(raw));
  assert.deepEqual(result.correctionDates, ['2026-12-01']);
  assert.deepEqual(mock.calls.map(call => call.url), ['http://127.0.0.1:11434/api/tags']);
  assert.deepEqual(await readdir(root), []);
});

test('preflight holds a covered report with a supported crop missing', async t => {
  const mock = mockOllama({ decision: 'held', finding: 'COVERAGE_REVIEW' });
  const { root, env } = await setup(t, mock);
  const result = await checkGrainIntake({ root }, model, {
    ...env, readText: async () => corrected.replace('US #2 Sorghum (Bulk)', 'US #2 White Corn (Bulk)'),
  });
  assert.equal(result.state, 'held');
  assert.equal(result.reason, 'GRAIN_COVERAGE_REVIEW');
  assert.equal(result.coverage.Sorghum, undefined);
  assert.deepEqual(await readdir(root), []);
});

test('only a paired blank cents row can precede the matching cash bid', () => {
  const paired = corrected.replace(/(US #2 Sorghum|US #1 Hard Red Winter Wheat) \(Bulk\)\nCountry Elevators - Conventional\nRegion[^\n]+/g,
    (_, crop) => {
      const wheat = crop.includes('Wheat');
      const header = 'Region/Location Sale Type' + (wheat ? ' Protein' : '') +
        ' Basis (¢/Bu) Basis Change Price(¢/Bu) Price Change Average Year Ago Freight Delivery';
      return [crop+' (Bulk)','Country Elevators - Conventional',header,
        wheat ? 'Northwest Bid Ordinary DLVD-T Current' : 'Northwest Bid DLVD-T Current',
        header.replace('Price(¢','Price($')].join('\n\n');
    });
  const parse = text => parseGrainReport(text, sha(raw), at);
  assert.deepEqual(parse(paired.replaceAll('\n','\r\n')), parse(corrected));
  for (const changed of [
    paired.replace('Price(¢','Price($'), paired.replace('Ordinary DLVD','Extra DLVD'),
    paired.replace('Northwest Bid DLVD','Northwest Bid 1.2 DLVD'),
    paired.replace('Northwest Bid DLVD-T Current','Northwest Bid DLVD-T Current\nNorthwest Bid DLVD-T Current'),
    paired.replace('Northwest Bid Ordinary 5','West Bid Ordinary 5'),
    paired + '\nGrain Report for 12/2/2026 - Final',
  ]) assert.throws(() => parse(changed), /GRAIN_LAYOUT_CHANGED|GRAIN_REPORT_IDENTITY/);
});

test('region loss or substitution holds private intake before inference or candidate creation', async t => {
  for (const text of [corrected.replace(/^Northwest Bid .+$/gm,''),corrected.replace('West Bid','East Bid')]) {
    const mock = mockOllama({decision:'reviewed', finding:'USDA_CORRECTION'});
    const {root,env} = await setup(t,mock);
    const result = await intakeGrain({root},model,{...env,readText:async()=>text});
    assert.equal(result.state,'held');
    assert.equal(result.reason,'GRAIN_COVERAGE_REVIEW');
    assert.equal(mock.calls.length,0);
    assert.ok(!(await readdir(resolve(root,'data'))).includes('processed'));
  }
});
