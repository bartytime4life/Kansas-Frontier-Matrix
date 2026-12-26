import { resolve } from 'node:path';
import { GRAIN_SOURCE, GRAIN_URL, grainCoverageMatches, parseGrainReport } from '../../server/grain-market.mjs';
import { boundedBody, canonical, fail, parse, sha } from '../../server/pipeline-contract.mjs';
import { immutable, readRegular, storageGuard } from '../../server/pipeline-files.mjs';
import { captureReport, extractGrainText, grainCaptureText, reports } from './market-watch.mjs';

const source = reports.find(report => report.id === GRAIN_SOURCE);
const ollama = 'http://127.0.0.1:11434';
const receiptLimit = 16 * 1024;
const digestPattern = /^[a-f0-9]{64}$/;
const decisions = {
  reviewed: ['WITHIN_SCOPE', 'USDA_CORRECTION'],
  held: ['COVERAGE_REVIEW', 'INCONSISTENT_ROWS', 'INSUFFICIENT_EVIDENCE'],
};
const reviewOptions = { temperature: 0, num_predict: 128 };
const reviewSchema = {
  type: 'object',
  required: ['decision', 'finding'],
  additionalProperties: false,
  properties: {
    decision: { enum: Object.keys(decisions) },
    finding: { enum: Object.values(decisions).flat() },
  },
};
const reviewPrompt = [
  'Review these validated USDA Kansas cash-bid rows for private intake.',
  'Scope: current truck delivery at conventional country elevators, USD per bushel, ordinary protein for hard red winter wheat.',
  'Review whether the four supported crops have observations and whether the supplied bid ranges or averages look inconsistent.',
  'Missing coverage on one edition is not evidence of permanent discontinuation. Use held with the matching reason when doubtful.',
  'Choose reviewed with USDA_CORRECTION only when a USDA correction date is supplied, otherwise choose WITHIN_SCOPE.',
  'Return only the decision and finding. Never invent or edit a bid, assert that prices changed, or authorize a release.',
].join(' ');

const reviewPolicy = sha(canonical({ reviewPrompt, reviewSchema, reviewOptions }));
const receiptFormat = 'kfm-grain-ollama-review-v1';

async function existing(path) {
  try { return await readRegular(path, receiptLimit); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return null; }
}

async function ollamaJson(fetcher, path, options) {
  const response = await fetcher(ollama + path, {
    redirect: 'error',
    signal: AbortSignal.timeout(path === '/api/chat' ? 120000 : 10000),
    ...options,
  });
  if (!response.ok) {
    await response.body?.cancel();
    fail('GRAIN_OLLAMA_UNAVAILABLE');
  }
  return parse(await boundedBody(response, 512 * 1024), 512 * 1024);
}

async function verifyModel(fetcher, model) {
  const models = (await ollamaJson(fetcher, '/api/tags'))?.models;
  if (!Array.isArray(models) ||
      !models.some(entry => entry?.name === model.name && entry.digest === model.digest &&
        Number.isSafeInteger(entry.size) && entry.size > 0 && entry.details?.format === 'gguf' && !entry.remote_model && !entry.remote_host)) fail('GRAIN_OLLAMA_MODEL_MISMATCH');
}

function checkReview(review, facts) {
  const expectedFinding = facts.correctionDates.length ? 'USDA_CORRECTION' : 'WITHIN_SCOPE';
  if (!review || !['reviewed', 'held'].includes(review.decision) ||
      !decisions[review.decision].includes(review.finding) ||
      Object.keys(review).length !== 2 ||
      (review.decision === 'reviewed' && (review.finding !== expectedFinding || Object.keys(facts.coverage).length !== 4))) {
    fail('GRAIN_OLLAMA_REVIEW_INVALID');
  }
  return review;
}

async function requestReview(fetcher, model, facts, rows) {
  await verifyModel(fetcher, model);
  const result = await ollamaJson(fetcher, '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: canonical({
      model: model.name,
      stream: false,
      think: false,
      format: reviewSchema,
      options: reviewOptions,
      messages: [
        { role: 'system', content: reviewPrompt },
        { role: 'user', content: canonical({ ...facts, rows }) },
      ],
    }),
  });
  if (result?.model !== model.name || result.done !== true || result.done_reason !== 'stop' ||
      result.message?.role !== 'assistant' || result.message.tool_calls?.length ||
      typeof result.message.content !== 'string' || Buffer.byteLength(result.message.content) > 2048) {
    fail('GRAIN_OLLAMA_REVIEW_INVALID');
  }
  const review = checkReview(parse(Buffer.from(result.message.content), 2048), facts);
  await verifyModel(fetcher, model);
  return review;
}

async function captureReceipt(config, directory, captureSha256, byteLength, clock) {
  const path = resolve(directory, 'capture.json');
  const prior = await existing(path);
  // Keep the initial observation time stable through an interrupted review.
  const retrievedAt = prior ? parse(prior).retrievedAt : clock().toISOString();
  if (typeof retrievedAt !== 'string' || !Number.isFinite(Date.parse(retrievedAt)) ||
      new Date(retrievedAt).toISOString() !== retrievedAt || retrievedAt > clock().toISOString()) {
    fail('GRAIN_CAPTURE_RECEIPT_INVALID');
  }
  const receipt = {
    sourceId: GRAIN_SOURCE, sourceUrl: GRAIN_URL, captureSha256, byteLength, retrievedAt,
    lifecycle: 'WORK/QUARANTINE', releaseState: 'unreleased',
  };
  const encoded = Buffer.from(canonical(receipt));
  const sha256 = sha(encoded);
  await immutable(path, encoded);
  await immutable(resolve(config.root, 'data/receipts/ingest/pc-pipeline', sha256 + '.json'), encoded);
  return { retrievedAt, sha256 };
}

function correctionDates(text, reportDate, retrievedAt) {
  const dates = new Set();
  for (const match of text.matchAll(/Report Correction on (\d{1,2})\/(\d{1,2})\/(\d{4})/g)) {
    const date = [match[3], match[1].padStart(2, '0'), match[2].padStart(2, '0')].join('-');
    if (!Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date ||
        date < reportDate || date > retrievedAt.slice(0, 10)) fail('GRAIN_CORRECTION_DATE_INVALID');
    dates.add(date);
  }
  return [...dates].sort();
}

function requireModelPin(model) {
  if (typeof model?.name !== 'string' || !/^[a-zA-Z0-9_.-]+:[a-zA-Z0-9_.-]+$/.test(model.name) ||
      /(?:^|[:.-])cloud(?:$|[:.-])/i.test(model.name) || !digestPattern.test(model.digest ?? '')) {
    fail('GRAIN_OLLAMA_MODEL_PIN_REQUIRED');
  }
}

function reportFacts(text, candidate) {
  const coverage = {};
  for (const { crop } of candidate.rows) coverage[crop] = (coverage[crop] ?? 0) + 1;
  return {
    sourceId: GRAIN_SOURCE, sourceUrl: GRAIN_URL, reportDate: candidate.reportDate,
    retrievedAt: candidate.retrievedAt, unit: candidate.unit,
    correctionDates: correctionDates(text, candidate.reportDate, candidate.retrievedAt), coverage,
  };
}

export async function checkGrainIntake(config, model, {
  sourceFetcher = fetch, ollamaFetcher = fetch, guard = storageGuard, clock = () => new Date(),
  readText = extractGrainText,
} = {}) {
  requireModelPin(model);
  await guard(config, { reserve: 8 * 1024 * 1024 });
  const body = await captureReport(source, sourceFetcher);
  const captureSha256 = sha(body);
  const retrievedAt = clock().toISOString();
  const text = await readText(body);
  const candidate = parseGrainReport(text, captureSha256, retrievedAt);
  const facts = reportFacts(text, candidate);
  await verifyModel(ollamaFetcher, model);
  const completeCoverage = grainCoverageMatches(candidate.rows);
  return {
    ...facts, captureSha256, byteLength: body.length, model: { name: model.name, digest: model.digest },
    state: completeCoverage ? 'preflight-ready' : 'held',
    ...(completeCoverage ? {} : { reason: 'GRAIN_COVERAGE_REVIEW' }),
    modelInference: 'unverified', releaseState: 'unreleased',
  };
}

export async function intakeGrain(config, model, {
  sourceFetcher = fetch, ollamaFetcher = fetch, guard = storageGuard, clock = () => new Date(),
  readText = grainCaptureText,
} = {}) {
  requireModelPin(model);
  await guard(config, { reserve: 8 * 1024 * 1024 });
  const body = await captureReport(source, sourceFetcher);
  const captureSha256 = sha(body);
  const directory = resolve(config.root, 'data/receipts/ingest/pc-pipeline/grain-review', captureSha256);
  await immutable(resolve(config.root, 'data/quarantine', GRAIN_SOURCE, 'objects/sha256', captureSha256, 'payload'), body);
  const capture = await captureReceipt(config, directory, captureSha256, body.length, clock);
  const text = await readText(config.root, captureSha256);
  const candidate = parseGrainReport(text, captureSha256, capture.retrievedAt);
  if (!grainCoverageMatches(candidate.rows)) {
    return { ...reportFacts(text, candidate), captureSha256, captureReceiptSha256: capture.sha256,
      state: 'held', reason: 'GRAIN_COVERAGE_REVIEW', releaseState: 'unreleased' };
  }
  const payload = Buffer.from(canonical(candidate));
  const payloadSha256 = sha(payload);
  const facts = reportFacts(text, candidate);
  const identity = {
    format: receiptFormat, captureSha256, captureReceiptSha256: capture.sha256,
    payloadSha256, model: { name: model.name, digest: model.digest }, reviewPolicy,
  };
  const reviewPath = resolve(directory, sha(canonical(identity)) + '.json');
  const prior = await existing(reviewPath);
  const review = prior ? checkReview(parse(prior).review, facts) : await requestReview(ollamaFetcher, model, facts, candidate.rows);
  const receipt = { ...identity, ...facts, review, releaseState: 'unreleased' };
  const encoded = Buffer.from(canonical(receipt));
  await immutable(reviewPath, encoded);
  if (review.decision === 'reviewed') {
    await immutable(resolve(config.root, 'data/processed', GRAIN_SOURCE, payloadSha256 + '.json'), payload);
  }
  return {
    ...receipt, state: review.decision === 'reviewed' ? 'reviewed-candidate' : 'held',
    reviewReceiptSha256: sha(encoded), reused: Boolean(prior),
  };
}
