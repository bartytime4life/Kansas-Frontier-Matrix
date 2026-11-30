import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const recipe = JSON.parse(await readFile(new URL('./maplibre-dem-retry.patch.json', import.meta.url), 'utf8'));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// The hosted npm build has its own dependency graph. Apply only the exact
// reviewed 6.9.0 bytes; neither a version update nor unknown file may be patched.
export async function applyMapLibreDemRetry(packageRoot = join(projectRoot, 'node_modules/maplibre-gl')) {
  const installed = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
  if (installed.version !== recipe.version) throw new Error(`MapLibre DEM patch requires ${recipe.version}; found ${installed.version}`);
  const prepared = [];
  for (const file of recipe.files) {
    const path = join(packageRoot, file.path), original = await readFile(path), digest = sha256(original);
    if (digest === file.after) { prepared.push({ path, file, state: 'already-patched' }); continue; }
    if (digest !== file.before) throw new Error(`Unrecognized MapLibre bytes: ${file.path}`);
    let content = original.toString('utf8');
    for (const replacement of file.replacements) {
      if (content.split(replacement.from).length !== 2) throw new Error(`MapLibre patch match is not unique: ${file.path}`);
      content = content.replace(replacement.from, replacement.to);
    }
    const bytes = Buffer.from(content);
    if (sha256(bytes) !== file.after) throw new Error(`MapLibre patched digest mismatch: ${file.path}`);
    prepared.push({ path, file, bytes, state: 'applied' });
  }
  // Validate the entire input set before changing any file. A partially applied
  // known patch can resume safely; unknown bytes fail before further writes.
  for (const item of prepared) if (item.bytes) await writeFile(item.path, item.bytes);
  return { version: installed.version, files: prepared.map(({ file, state }) => ({ path: file.path, state, sha256: file.after })) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = await applyMapLibreDemRetry();
  console.log(`[maplibre] verified DEM retry patch for ${result.version}: ${result.files.length} files`);
}
