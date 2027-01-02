// A browser test nobody runs protects nothing. Every tests/*.browser.mjs file must be named in a workflow, or be started
// or imported by one that is. The file's own name has to be there, so a new test can't be forgotten.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

const read = path => readFile(path, 'utf8');
const files = (await readdir('tests')).filter(name => name.endsWith('.browser.mjs')).sort();
const workflows = await Promise.all((await readdir('.github/workflows')).filter(name => name.endsWith('.yml')).map(async name => [name, (await read(`.github/workflows/${name}`)).replace(/^\s*#.*$/gm, '')]));

test('every browser test runs on GitHub', async () => {
  const run = new Set(files.filter(name => workflows.some(([, text]) => text.includes(`tests/${name}`))));
  for (let size = 0; size !== run.size;) { size = run.size; // Follow what those files import or start.
    for (const name of [...run]) { const text = await read(`tests/${name}`);
      for (const other of files) if (new RegExp(`from '\\./${other.replaceAll('.', '\\.')}'`).test(text)) run.add(other);
      if (name === 'research-journeys.browser.mjs') for (const [, journey] of text.match(/JOURNEYS = \[(.*?)\]/)[1].matchAll(/'([^']+)'/g)) run.add(`${journey}.browser.mjs`); } }
  assert.deepEqual(files.filter(name => !run.has(name)), [], 'these browser tests run in no workflow; add each to .github/workflows/pages-browser.yml');
});

test('a newer commit replaces the older runs of its pull request, and never a run of the live branch', () => {
  for (const [name, text] of workflows) { if (!/^ {2}pull_request:/m.test(text) || name === 'public-basemap-capture.yml') continue;
    assert.match(text, /group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.event\.pull_request\.number \|\| github\.sha \}\}/, name);
    assert.match(text, /cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/, name); }
});
