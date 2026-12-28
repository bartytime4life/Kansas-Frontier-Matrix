import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { startProdServer } from 'vinext/server/prod-server';
import { installPublicDelivery } from '../server/browser-headers.mjs';
import { DATASETS, PENDING_DATASETS } from '../scripts/local-data/datasets.mjs';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';
import { createHash } from 'node:crypto';

test('production atlas serves its assets and retains the story publication boundary', async t => {
  const { server, port } = await startProdServer({ port: 0, host: '127.0.0.1', outDir: 'dist' });
  installPublicDelivery(server);
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${port}`;
  const response = await fetch(origin + '/labs?story=climate-stripes');
  assert.equal(response.status, 200);
  const html = await response.text();
  for (const text of ['County Observatory','Signal Studio','Climate Stripes','Research collections','Source observatory','Your research reports','Return to the map']) assert.ok(html.includes(text), text);
  assert.match(html,/id="research-labs"/);
  assert.match(html,/value="snapshot">Bundled snapshots/);
  assert.match(html,/href="\/science"[^>]*aria-current="true"[^>]*>Labs</);
  assert.ok(html.indexOf('Search by topic or source')<html.indexOf('Preview County Observatory and Signal Studio'));
  assert.doesNotMatch(html,/Kansas county population preview|KANSAS \/ NOAA COMPLETE-YEAR RECORD|Data arriving|In the works/);
  for (const href of ['/science','/labs/county-coverage','/labs/heat-and-rain','/labs/county-drought','/labs/soil-profile','/labs/daily-air-quality','/labs/sunlight-and-sky','/labs/source-records?study=deep-time-column','/labs/source-records?study=inland-sea','/labs/source-records?study=species','/labs/pollen-core','/labs/harvest-history','/labs/reports']) assert.ok(html.includes(`href="${href}"`),href);
  assert.ok(html.includes('retained source data'));
  assert.ok(!html.includes('kfm-story-bundle-v1'), 'no private snapshot is embedded in the HTML');
  assert.ok(!html.includes('127.0.0.1:4360'), 'no owner-PC address is a public dependency');
  const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"?]+\.(?:js|css))"/g)].map(match => match[1]))];
  assert.ok(assets.length > 0);
  for (const path of assets) assert.equal((await fetch(origin + path)).status, 200, path);
  for (const [route, expected] of [['/labs/observatory', 'Where do the patterns live?'], ['/labs/signals', 'Question the connection.'], ['/labs/county-coverage', 'County coverage']]) {
    const reply = await fetch(origin + route); assert.equal(reply.status, 200, route);
    const content = await reply.text();
    // The county content waits for exact-byte public data in the browser.
    assert.ok(content.includes(route === '/labs/observatory' ? 'County Observatory' : expected), route);
    assert.ok(!content.includes('127.0.0.1'), route);
  }
  for (const [id, snapshot] of Object.entries(PUBLIC_LAB_SNAPSHOTS)) {
    const reply = await fetch(origin + snapshot.path);
    assert.equal(reply.status, 200, id);
    const bytes = Buffer.from(await reply.arrayBuffer());
    assert.equal(bytes.length, snapshot.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), snapshot.sha256);
    assert.equal(JSON.parse(bytes).story, id);
  }
  assert.ok(PENDING_DATASETS.has('stories'));
  assert.ok(!DATASETS.has('stories'));
  const data = await fetch(origin + '/api/local-data/stories?story=climate-stripes');
  assert.equal(data.status, 404, 'production must not serve private preview bundles');
  const body = await data.text();
  assert.ok(!body.includes('kfm-story-bundle-v1'));
  for(const route of ['/labs/reports','/labs/source-records?study=species','/labs/pollen-core','/labs/harvest-history'])assert.equal((await fetch(origin+route)).status,200,route);
  assert.equal((await fetch(origin+'/api/research-records?study=invalid')).status,400);
  const home = await (await fetch(origin + '/all-pages')).text();
  assert.ok(home.includes('href="/labs"'), 'the list behind the menu links to the atlas');

  // The existing canonical-host redirect must preserve the new route and selection.
  const redirect = await new Promise((resolve, reject) => {
    const req = request(origin + '/labs?story=river-memory', { headers: { Host: 'www.kansasfrontiermatrix.com' } }, res => {
      res.resume();
      resolve({ status: res.statusCode, location: res.headers.location });
    });
    req.on('error', reject); req.end();
  });
  assert.deepEqual(redirect, { status: 308, location: 'https://kansasfrontiermatrix.com/labs?story=river-memory' });
});
