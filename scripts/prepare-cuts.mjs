// Packs the cuts through the ground for the model's "The cut": 52 lines from the south border to the north, each with the
// deepest driller's log at every two miles, from the Drill's own files in public/data/subsurface and the water levels beside
// them. A layer's words are sorted with the Drill's own rules, so the two always agree. Feet are rounded to whole feet.
// No network. Run after those files change: node scripts/prepare-cuts.mjs
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { gunzipSync, gzipSync } from 'node:zlib';
import ts from 'typescript';

const native = createRequire(import.meta.url), cache = new Map();
async function load(path) {
  if (cache.has(path)) return cache.get(path);
  const modules = {}, exports = {}; cache.set(path, exports);
  const code = ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true } }).outputText;
  for (const [, name] of code.matchAll(/require\("([^"]+)"\)/g)) {
    if (!name.startsWith('.')) { modules[name] = native(name); continue; }
    const file = new URL(name, new URL(path, 'file:///')).pathname.slice(1);
    modules[name] = file.endsWith('.json') ? JSON.parse(await readFile(file, 'utf8')) : await load(/\.(mjs|ts)$/.test(file) ? file : `${file}.ts`);
  }
  new Function('exports', 'require', code)(exports, name => modules[name]); return exports;
}
const { readLog } = await load('app/field-lab/drill-model.ts'), { drawn } = await load('app/arrive-model.ts'), { LINES, STEPS, SHOWN_FEET, KIND_OF, GAP, lineAt, lineLatitude, stepAt } = await load('app/arrive/cuts.ts');
const map = JSON.parse(await readFile('app/arrive/kansas.generated.json', 'utf8')), un = async file => JSON.parse(gunzipSync(await readFile(file))), folder = 'public/data/subsurface', manifest = JSON.parse(await readFile(`${folder}/manifest.json`, 'utf8'));
const best = Array.from({ length: LINES }, () => Array(STEPS).fill(null)); let read = 0;
for (const { id } of manifest.tiles) {
  const waterFile = `public/data/field-lab/deep/water/${id}.json.gz`, water = existsSync(waterFile) ? await un(waterFile) : {};
  for (const record of await un(`${folder}/${id}.json.gz`)) {
    if (record.kind !== 'well' || !record.intervals.length) continue; const [lon, lat] = record.coordinates; if (lat < 37 || lat >= 40) continue;
    const [x] = drawn(map, lon, lat); if (x < 0 || x >= 1000) continue;
    const log = readLog(record); if (!log) continue; read++;
    const line = lineAt(lat), step = stepAt(x), off = Math.abs(lat - lineLatitude(line)), had = best[line][step];
    if (!had || log.depth > had.log.depth || log.depth === had.log.depth && (off < had.off || off === had.off && log.id < had.log.id)) best[line][step] = { off, log, water: water[record.id] ?? -1 };
  }
}
const lines = best.map(row => row.flatMap((item, step) => {
  if (!item) return []; const { log, water } = item, layers = [];
  for (const { bottom, words, ground } of log.layers) {
    const kind = words === null ? GAP : KIND_OF[ground], foot = Math.min(SHOWN_FEET, Math.round(bottom)), before = layers.length ? layers.at(-1)[0] : 0;
    if (kind === undefined) throw new Error(`GROUND ${ground}`); if (foot <= before) continue;
    if (layers.at(-1)?.[1] === kind) layers.at(-1)[0] = foot; else layers.push([foot, kind]);
  }
  return layers.length ? [[step, Math.round(log.lon * 1e5), Math.round(log.lat * 1e5), log.year ?? 0, Math.round(log.depth), Math.round(water), ...layers.flat()]] : [];
}));
const bytes = gzipSync(JSON.stringify({ captured: manifest.capturedAt ?? manifest.captured, lines }), { level: 9 }), sha256 = createHash('sha256').update(bytes).digest('hex');
await mkdir('public/data/subsurface/cuts', { recursive: true }); await writeFile('public/data/subsurface/cuts/cuts.json.gz', bytes);
await writeFile('app/arrive/cuts.generated.json', `${JSON.stringify({ source: 'Kansas Geological Survey water well records (WWC5)', captured: manifest.capturedAt ?? manifest.captured, read, logs: lines.reduce((sum, row) => sum + row.length, 0), perLine: lines.map(row => row.length), bytes: bytes.length, sha256 })}\n`);
console.log({ read, bytes: bytes.length, perLine: lines.map(row => row.length).join(' ') });
