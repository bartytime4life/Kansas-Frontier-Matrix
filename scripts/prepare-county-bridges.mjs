// Writes app/labs/county-bridges.generated.json: each county's bridge figures, worked out from the whole state list
// by the same code the page used to run in the browser. Run it after scripts/prepare-labs-bridges.py:
// node scripts/prepare-county-bridges.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';
import { countyBridges } from '../app/labs/county-model.mjs';

export const OUT = 'app/labs/county-bridges.generated.json';
export async function countyBridgeFile() {
  const { path, sha256 } = PUBLIC_LAB_SNAPSHOTS['built-kansas'], bundle = JSON.parse(await readFile(`public${path}`, 'utf8'));
  const { kind, inventoryAsOf, coverage, limits } = bundle.data;
  // The list itself and its long record of requests stay in the source file, which the page links to.
  return { from: { path, sha256 }, story: bundle.story, built_at: bundle.built_at, observed: bundle.observed, sources: bundle.sources,
    data: { kind, inventoryAsOf, coverage, limits, ...countyBridges(bundle) } };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await writeFile(OUT, `${JSON.stringify(await countyBridgeFile())}\n`);
