// Generate a dated, bounded bibliography context from inspected public
// Crossref metadata. The input stays outside the application; no abstracts,
// authors, locations, full texts or unselected records are shipped.
import { readFile, writeFile } from 'node:fs/promises';
import { LITERATURE_TOPICS, literatureIndexUrl } from '../app/labs/source-studies.mjs';
import { projectCrossrefLiterature } from '../server/record-research.mjs';
import { validateResearchRead, verifyResearchProjection } from '../app/labs/source-records/read-model.mjs';

function sameQuery(input, expected) {
  const a = new URL(input), b = new URL(expected);
  return a.origin === b.origin && a.pathname === b.pathname && !a.username && !a.password && !a.hash &&
    JSON.stringify([...a.searchParams].sort()) === JSON.stringify([...b.searchParams].sort());
}

const path = process.argv[2];
if (!path) throw new Error('Supply the inspected public literature-metadata capture outside the application.');
const capture = JSON.parse(await readFile(path, 'utf8'));
if (capture.format !== 'kfm-literature-metadata-capture-v1' || typeof capture.capturedAt !== 'string' || !Number.isFinite(Date.parse(capture.capturedAt)) ||
    !Array.isArray(capture.captures) || capture.captures.length !== Object.keys(LITERATURE_TOPICS).length) throw new Error('Unexpected literature capture.');
const entries = {};
for (const item of capture.captures) {
  if (!Object.hasOwn(LITERATURE_TOPICS, item.topic) || Object.hasOwn(entries, item.topic) || !sameQuery(item.url, literatureIndexUrl(item.topic, 'crossref'))) throw new Error('Capture does not match a fixed Crossref query.');
  const reply = projectCrossrefLiterature(item.receivedMetadata, { topic: item.topic, index: 'crossref' }, capture.capturedAt);
  if (!reply.rows.length) throw new Error('No qualified bibliography leads in the inspected capture.');
  await verifyResearchProjection(validateResearchRead(reply, 'research-literature', item.topic, 'crossref'));
  entries[item.topic] = reply;
}
const artifact = {
  format: 'kfm-retained-literature-v1', capturedAt: capture.capturedAt,
  note: 'Dated, inspected Crossref metadata; capture processing time is not provider observation time. These are retained reading leads, independent of current index availability, not scientific findings or an evidence release.',
  entries: Object.fromEntries(Object.keys(LITERATURE_TOPICS).map(topic => [topic, entries[topic]])),
};
await writeFile(new URL('../app/labs/literature-context.json', import.meta.url), JSON.stringify(artifact, null, 2) + '\n');
console.log('Prepared retained bibliography:', Object.entries(artifact.entries).map(([topic, reply]) => `${topic} ${reply.rows.length}/${reply.loaded}`).join(', '));
