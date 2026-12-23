// Disposable CI fixture only. No operational database/host parameter is accepted.
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import mysql from 'mysql2/promise';
import { PipelineStore } from '../server/pipeline-store.mjs';
import { canonical, sha, recipeDigest, MAX_PACKAGE, verifyProfile } from '../server/pipeline-contract.mjs';

export async function syntheticWaterRelease() {
  const snapshotBytes = await readFile('tests/fixtures/governed-water/snapshot.json');
  const snapshot = JSON.parse(snapshotBytes);
  const decision = JSON.parse(await readFile('tests/fixtures/governed-water/decision.json', 'utf8'));
  const now = Date.now(), stamp = offset => new Date(now + offset).toISOString();
  Object.assign(decision, { reviewed_at: stamp(-120000), released_at: stamp(-60000), expires_at: stamp(3600000) });
  assert.equal(decision.reviewer, 'synthetic-reviewer');
  assert.equal(decision.releaser, 'synthetic-releaser');
  const projection = { snapshot, decision }, bytes = Buffer.from(canonical(projection));
  const keys = generateKeyPairSync('ed25519');
  const publicKey = keys.publicKey.export({ format: 'pem', type: 'spki' });
  const recipe = await recipeDigest();
  const profile = { format: 'kfm-pc-release-delegation-v1', id: 'synthetic-water-browser', sourceId: 'water', recipeSha256: recipe,
    approver: 'synthetic-browser-fixture', validFrom: stamp(-300000), expiresAt: stamp(3600000),
    rights: 'redistribution-allowed', sensitivity: 'public', sourceRef: 'kfm://synthetic/source', rightsRef: 'kfm://synthetic/rights',
    reviewRef: 'kfm://synthetic/review', releaseProfileRef: 'kfm://synthetic/release-profile',
    maxBytes: MAX_PACKAGE, maxRows: 1000, staleAfterSeconds: 7200, role: 'governed-package' };
  const approval = { profile, signature: sign(null, Buffer.from(canonical(profile)), keys.privateKey).toString('base64url') };
  verifyProfile(approval, publicKey, { now, recipe, sourceId: 'water' });
  const manifest = { format: 'kfm-pc-release-transfer-v1', sourceId: 'water', recipeSha256: recipe,
    byteLength: bytes.length, payloadSha256: sha(bytes), approval, expectedActive: null };
  return { projection, manifest, releaseId: sha(canonical(manifest)), publicKey,
    record: { synthetic: true, packageId: decision.package_id, snapshotSha256: sha(snapshotBytes), snapshotBytes: snapshotBytes.length,
      projectionSha256: sha(bytes), profileSha256: sha(canonical(profile)), publicKeySha256: sha(publicKey), decision,
      observations: JSON.parse(snapshot.artifacts['candidate.json']).observations } };
}

export async function createWaterBrowserFixture({ origin, artifacts }) {
  assert.equal(process.env.CI, 'true', 'MySQL/browser composition runs only in disposable CI');
  assert.equal(process.env.KFM_REVIEWED_WATER_BROWSER, '1');
  assert.equal(origin.origin, 'http://127.0.0.1:5182');
  const host = process.env.KFM_WATER_BROWSER_MYSQL_HOST;
  assert.match(host ?? '', /^172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/, 'only the inspected CI Docker bridge is permitted');
  const database = `kfm_water_browser_${process.pid}_${randomBytes(6).toString('hex')}`;
  assert.match(database, /^kfm_water_browser_\d+_[a-f0-9]{12}$/);
  const bootstrap = await mysql.createConnection({ host: '127.0.0.1', port: 13317, user: 'root', password: 'kfm-disposable-test-only' });
  let pool, child, created = false, runtime = '';
  const cleanup = async () => {
    if (child && child.exitCode === null) {
      child.kill('SIGTERM');
      await Promise.race([new Promise(resolve => child.once('exit', resolve)), new Promise(resolve => setTimeout(resolve, 3000))]);
      if (child.exitCode === null) child.kill('SIGKILL');
    }
    if (pool) await pool.end();
    if (created) await bootstrap.query('DROP DATABASE ' + database);
    await bootstrap.end();
    await writeFile(join(artifacts, 'runtime.log'), runtime);
  };
  try {
    await bootstrap.query('CREATE DATABASE ' + database); created = true;
    pool = mysql.createPool({ host: '127.0.0.1', port: 13317, user: 'root', password: 'kfm-disposable-test-only', database, connectionLimit: 3 });
    const sql = await readFile('server/pipeline-schema.sql', 'utf8');
    for (const query of sql.replace(/--[^\n]*/g, '').split(';').map(value => value.trim()).filter(Boolean)) await pool.query(query);
    await pool.query('CREATE TABLE private_sentinel (id INT PRIMARY KEY, value TEXT)');
    await pool.query('INSERT INTO private_sentinel VALUES (1, ?)', ['KFM_SYNTHETIC_PRIVATE_WATER_BROWSER']);
    await pool.execute('UPDATE kfm_pipeline_control SET paused=FALSE WHERE id=1');
    const fixture = await syntheticWaterRelease(), store = new PipelineStore(pool);
    await store.stage(fixture.releaseId, fixture.manifest, Date.now());
    const fingerprint = async () => {
      const value = {};
      for (const table of ['kfm_pipeline_control', 'kfm_pipeline_nonces', 'kfm_pipeline_releases', 'kfm_pipeline_heads', 'kfm_pipeline_events', 'private_sentinel']) {
        const [rows] = await pool.query('SELECT * FROM ' + table);
        const bytes = Buffer.from(canonical(rows.sort((a, b) => canonical(a).localeCompare(canonical(b)))));
        value[table] = { rows: rows.length, bytes: bytes.length, sha256: sha(bytes) };
      }
      return value;
    };
    const record = { ...fixture.record, releaseId: fixture.releaseId, schemaSha256: sha(sql),
      mysqlVersion: (await pool.query('SELECT VERSION() AS version'))[0][0].version,
      storage: 'new disposable MySQL schema; six fingerprinted tables; setup/transition writes only' };
    child = spawn(process.execPath, ['server/start.mjs'], { env: { ...process.env, NODE_ENV: 'production', PORT: '5182',
      KFM_PIPELINE_ENABLED: 'true', KFM_DATABASE_CONNECTION_TRANSPORT: 'provider-private-network',
      KFM_PIPELINE_APPROVER_PUBLIC_KEY: fixture.publicKey, DB_HOST: host, DB_PORT: '3306', DB_NAME: database,
      DB_USER: 'root', DB_PASSWORD: 'kfm-disposable-test-only', KFM_PIPELINE_SCHEMA_APPLY_SHA256: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
    const log = bytes => { runtime = (runtime + bytes).slice(-512 * 1024); };
    child.stdout.on('data', log); child.stderr.on('data', log);
    let ready = false;
    for (let attempt = 0; attempt < 60; attempt++) {
      assert.equal(child.exitCode, null, 'the actual Node server stays running');
      try { if ((await fetch(new URL('/api/build', origin), { signal: AbortSignal.timeout(2000) })).ok) { ready = true; break; } } catch {}
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    assert.ok(ready, 'actual built Node application starts');
    return { record, fingerprint, cleanup,
      activate: () => store.commit(fixture.releaseId, null, fixture.projection, Date.now()),
      withdraw: () => store.withdraw(fixture.releaseId, fixture.releaseId, Date.now()),
      corrupt: () => pool.execute('UPDATE kfm_pipeline_releases SET projection_json=? WHERE release_id=?', ['{"syntheticCorruption":true}', fixture.releaseId]),
      async restore() {
        // Fixture restoration, not an operational rollback or approval action.
        await pool.execute("UPDATE kfm_pipeline_releases SET state='COMMITTED',projection_json=? WHERE release_id=?", [canonical(fixture.projection), fixture.releaseId]);
        await pool.execute("UPDATE kfm_pipeline_heads SET release_id=? WHERE source_id='water'", [fixture.releaseId]);
      },
    };
  } catch (error) { await cleanup(); throw error; }
}
