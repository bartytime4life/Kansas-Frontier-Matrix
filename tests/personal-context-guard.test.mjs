import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';

const GUARD = resolve('scripts/repo-hygiene/personal_context_guard.py');
const hasPython = spawnSync('python3', ['--version']).status === 0;

function repoWith(files) {
  const dir = mkdtempSync(join(tmpdir(), 'kfm-guard-'));
  const git = (...args) => execFileSync('git', args, {cwd: dir, stdio: 'pipe'});
  git('init', '-q'); git('config', 'user.email', 't@example.invalid'); git('config', 'user.name', 't');
  writeFileSync(join(dir, 'base.txt'), 'base\n'); git('add', '.'); git('commit', '-qm', 'base');
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), {recursive: true});
    writeFileSync(join(dir, path), text);
  }
  git('add', '.');
  return dir;
}
const run = (dir, env = {}) => spawnSync('python3', [GUARD], {cwd: dir, encoding: 'utf8', env: {...process.env, KFM_PRIVATE_TERMS_FILE: join(dir, 'none'), ...env}});

test('personal-context guard blocks home details in staged lines', {skip: !hasPython}, () => {
  const dir = repoWith({'docs/runbook.md': [
    'Copy from `alex@tower:/home/alex/Projects/data/`.', // personal-context: allow
    'LAN address 192.168.86.22.',
    'Mounted at /run/media/dev/f975f1e2-a926-4040-8bc5-cbea4335d8bf/store.', // personal-context: allow
    'Author host alex@mac.lan.', // personal-context: allow
  ].join('\n') + '\n'});
  const result = run(dir);
  assert.equal(result.status, 1);
  for (const rule of ['ssh-style home path', 'private LAN address', 'removable-disk UUID path', 'LAN host name']) assert.match(result.stderr, new RegExp(rule));
});

test('personal-context guard allows placeholders, URLs, test addresses and marked lines', {skip: !hasPython}, () => {
  const dir = repoWith({
    'docs/ok.md': 'See /home/user/kfm and https://agency.gov/home/showpublisheddocument/1, version 10.1.2.\nKept on purpose 10.0.0.1 personal-context: allow\n',
    'tests/relay.test.mjs': "const gateway='http://192.168.1.2:8787';\n",
  });
  const result = run(dir);
  assert.equal(result.status, 0, result.stderr);
});

test('personal-context guard reads private terms from an untracked file without printing them', {skip: !hasPython}, () => {
  const dir = repoWith({'docs/host.md': 'The import came from tower last week.\n'});
  writeFileSync(join(dir, 'terms.txt'), '# private\ntower\n');
  const result = run(dir, {KFM_PRIVATE_TERMS_FILE: join(dir, 'terms.txt')});
  assert.equal(result.status, 1);
  assert.match(result.stderr, /private term from your local list/);
  assert.doesNotMatch(result.stderr, /tower/);
});

test('personal-context guard does not echo a built-in match that holds a private word', {skip: !hasPython}, () => {
  const dir = repoWith({'docs/host.md': 'Copy from alex@tower' + ':/home/alex/data/.\n'});
  writeFileSync(join(dir, 'terms.txt'), 'tower\n');
  const result = run(dir, {KFM_PRIVATE_TERMS_FILE: join(dir, 'terms.txt')});
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ssh-style home path/);
  assert.doesNotMatch(result.stderr, /tower/);
});

test('personal-context guard ignores coordinate pairs and catches bare home folders', {skip: !hasPython}, () => {
  assert.equal(run(repoWith({'docs/shape.svg': '<path d="M10.8 1.6 L172.20 3.4"/>\n'})).status, 0);
  const result = run(repoWith({'docs/run.md': 'cd /home/' + 'andrew\nHOME="/Users/' + 'andrew"\n'}));
  assert.equal(result.status, 1);
  assert.equal(result.stderr.match(/personal home directory/g).length, 2);
});

test('personal-context guard hides a private word in a file path', {skip: !hasPython}, () => {
  const dir = repoWith({'docs/private-tower.md': 'notes from private-tower\n'});
  writeFileSync(join(dir, 'terms.txt'), 'private-tower\n');
  const result = run(dir, {KFM_PRIVATE_TERMS_FILE: join(dir, 'terms.txt')});
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stderr, /private-tower/);
});
