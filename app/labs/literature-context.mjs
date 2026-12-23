import retained from './literature-context.json' with {type:'json'};
import { LITERATURE_TOPICS } from './source-studies.mjs';
import { validateResearchRead, verifyResearchProjection } from './source-records/read-model.mjs';

export function getRetainedLiterature(topic) {
  return Object.hasOwn(retained.entries, topic) ? retained.entries[topic] : null;
}

/** Checked at build time. The static capture is a dated bibliography, never a
 * successful response from the current provider request. */
export async function validateRetainedLiterature(artifact = retained) {
  const topics = Object.keys(LITERATURE_TOPICS);
  if (artifact?.format !== 'kfm-retained-literature-v1' || typeof artifact.capturedAt !== 'string' || !Number.isFinite(Date.parse(artifact.capturedAt)) ||
      typeof artifact.note !== 'string' || !artifact.entries || Object.keys(artifact.entries).length !== topics.length) throw new Error('Invalid retained bibliography artifact.');
  for (const topic of topics) {
    const reply = artifact.entries[topic];
    if (!Object.hasOwn(artifact.entries, topic) || reply?.retrievedAt !== artifact.capturedAt || !reply?.rows?.length || reply.cache !== 'live') throw new Error('Retained bibliography receipt does not match its capture.');
    await verifyResearchProjection(validateResearchRead(reply, 'research-literature', topic, 'crossref'));
  }
  return topics.length;
}
