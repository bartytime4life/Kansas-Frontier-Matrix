import test from 'node:test';
import assert from 'node:assert/strict';

// Production Fetch handler acceptance, not a browser or hosting claim.
test('built civic route renders discovery tools without a configured database or AI', async () => {
  const { default: handler } = await import('../dist/server/index.js');
  const response = await handler(new Request('https://kansasfrontiermatrix.com/civic'));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  const html = await response.text();
  for (const label of ['Your civic source desk', 'Who do I ask in my county?', 'Your moral compass', 'Copy question', 'Source check &amp; limitations']) assert.ok(html.includes(label), label);
  const finney = await (await handler(new Request('https://kansasfrontiermatrix.com/civic?county=finney'))).text();
  assert.ok(finney.includes('Who do I ask in Finney County?'));
  assert.match(html, /not establish that records are loaded into KFM/);
  assert.match(html, /No candidate ranking or candidate records are loaded here/);
  assert.match(html, /href="\/assistant"[^>]*>Ask KFM</);
  assert.doesNotMatch(html, /civic_county_reference_points|sqlite-intake-result|county-directory-candidates-research/);
});

test('built list of everything exposes civic navigation', async () => {
  const { default: handler } = await import('../dist/server/index.js');
  const response = await handler(new Request('https://kansasfrontiermatrix.com/all-pages'));
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /href="\/civic"/);
  assert.match(html, /Civic atlas/);
});
