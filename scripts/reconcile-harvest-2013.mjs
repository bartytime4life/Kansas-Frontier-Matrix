// Offline, deterministic correction of the retained v1 overview projection.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { HARVEST_FORMAT, HARVEST_OVERVIEW_FORMAT, HARVEST_SOURCE, harvestYearUrl, parseHarvest2013Evidence, validateHarvest } from '../app/labs/harvest-history/harvest-model.mjs';
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export async function reconcileHarvest2013(snapshot,evidence,processedAt) {
  await validateHarvest(snapshot);
  if (snapshot.format !== HARVEST_OVERVIEW_FORMAT || snapshot.records.length !== 25 || JSON.stringify(snapshot.unreadYears) !== '[2013]' || evidence.year !== 2013) throw Error('Expected the original 25-year projection with only the 2013 gap.');
  const {primary,corroboration} = evidence;
  const crops = parseHarvest2013Evidence(primary,corroboration);
  const receipt = {kind:'historical-publication',url:primary.url,title:primary.title,originalOverviewUrl:harvestYearUrl(2013),originalOverviewStatus:'HTTP 403 — original capture not retrieved',processedAt,primary,corroboration,transcribedRowsSha256:digest(primary),corroborationSha256:digest(corroboration)};
  const payload = {format:HARVEST_FORMAT,capturedAt:snapshot.capturedAt,source:HARVEST_SOURCE,records:[...snapshot.records,{year:2013,crops,receipt}].sort((a,b)=>a.year-b.year),unreadYears:[]};
  return validateHarvest({...payload,projectionSha256:digest(payload)});
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [original,processedAt,output] = process.argv.slice(2);
  if (!original || !processedAt || !output) throw Error('Usage: node scripts/reconcile-harvest-2013.mjs ORIGINAL_V1_JSON PROCESSED_AT_UTC OUTPUT_JSON');
  const evidence = JSON.parse(readFileSync(new URL('../app/labs/harvest-history/harvest-2013-evidence.json',import.meta.url),'utf8'));
  const result = await reconcileHarvest2013(JSON.parse(readFileSync(original,'utf8')),evidence,processedAt);
  writeFileSync(output,JSON.stringify(result,null,2)+'\n');
  console.log(result.projectionSha256);
}
