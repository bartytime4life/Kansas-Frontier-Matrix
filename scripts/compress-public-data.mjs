// Write a Brotli copy beside each public data file in the finished build, so the Node server sends the
// small copy instead of the full file. The original stays in place, and browsers decode to its exact bytes.
// Only dist/client is written. Hashed JS and CSS are handled by stage-public-client-assets.mjs.
import { readdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';

const compress = promisify(brotliCompress);
const DATA_FILE = /\.(?:json|geojson|csv|txt|svg|bin)$/;
const SKIP = new Set(['assets', '.vite']);
const MIN_BYTES = 1024;

export async function compressPublicData(clientRoot) {
  const root = resolve(clientRoot), queue = [];
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name);
    if (entry.isFile() && DATA_FILE.test(entry.name) && !SKIP.has(relative(root, path).split(/[\\/]/)[0])) queue.push(path);
  }
  const result = { files: 0, originalBytes: 0, brotliBytes: 0 };
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let path = queue.pop(); path; path = queue.pop()) {
      const bytes = await readFile(path);
      if (bytes.length < MIN_BYTES) continue;
      const packed = await compress(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length } });
      if (packed.length >= bytes.length * 0.95) continue;
      // Rename so an interrupted build never leaves half a file for the server to send.
      await writeFile(`${path}.br.tmp`, packed);
      await rename(`${path}.br.tmp`, `${path}.br`);
      result.files++; result.originalBytes += bytes.length; result.brotliBytes += packed.length;
    }
  }));
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.info(`KFM public data compressed ${JSON.stringify(await compressPublicData('dist/client'))}`);
}
