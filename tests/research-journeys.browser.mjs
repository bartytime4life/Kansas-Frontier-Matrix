// Three research journeys written for a Chrome that is already open. Each gets a new Chrome with an empty profile here,
// because they count saved reports and would find the ones another journey left behind.
// Needs a built site at KFM_NODE_TEST_ORIGIN: node --test tests/research-journeys.browser.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const origin = process.env.KFM_NODE_TEST_ORIGIN ?? 'http://127.0.0.1:5182', chrome = process.env.KFM_TEST_CHROME ?? 'google-chrome';
const JOURNEYS = ['kansas-record-renewal', 'research-literature-continuity', 'research-report-portability'];
const ended = child => child.exitCode !== null || child.signalCode !== null ? Promise.resolve() : new Promise(resolve => child.once('exit', resolve));

for (const journey of JOURNEYS) test(journey.replaceAll('-', ' '), { timeout: 180_000 }, async t => {
  const profile = await mkdtemp(join(tmpdir(), 'kfm-journey-'));
  const browser = spawn(chrome, ['--headless=new', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore' });
  let failed; browser.on('error', error => { failed = error; });
  t.after(async () => { if (!failed) { browser.kill(); await ended(browser); } await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
  let port; // Chrome writes the port it chose into its profile.
  for (let i = 0; i < 150 && !port && !failed; i++) { port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0]; if (!port) await new Promise(resolve => setTimeout(resolve, 100)); }
  assert.ok(port, `Chrome did not start: ${failed?.message ?? 'no port'}`);
  const run = spawn(process.execPath, [`tests/${journey}.browser.mjs`], { env: { ...process.env, KFM_RECORD_ORIGIN: origin, KFM_CDP_ORIGIN: `http://127.0.0.1:${port}`, KFM_WORKSPACE_SCREENSHOTS: join(profile, 'pictures') } });
  let said = ''; for (const stream of [run.stdout, run.stderr]) stream.on('data', text => { said += text; });
  await ended(run);
  assert.equal(run.exitCode, 0, said.slice(-3000));
});
