import test from 'node:test';
import assert from 'node:assert/strict';
import { startProdServer } from 'vinext/server/prod-server';
import facts from '../app/county-facts.generated.json' with { type: 'json' };
import arrivals from '../app/county-arrival.generated.json' with { type: 'json' };
import pictures from '../app/share-pictures.generated.json' with { type: 'json' };
import { installPublicDelivery } from '../server/browser-headers.mjs';

test('the production server links to the directory and renders all county profiles', async t => {
  const { server, port } = await startProdServer({ port: 0, host: '127.0.0.1', outDir: 'dist' });
  installPublicDelivery(server);
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${port}`;
  const guidesResponse = await fetch(origin + '/explore');
  assert.equal(guidesResponse.status, 200);
  const guides = await guidesResponse.text();
  const directoryLink = guides.indexOf('href="/counties"');
  const firstGuide = guides.indexOf('href="/explore/frontier-trails"');
  assert.ok(directoryLink !== -1 && firstGuide !== -1 && directoryLink < firstGuide);
  assert.ok(guides.includes('href="/records"'));

  const directoryResponse = await fetch(origin + '/counties');
  assert.equal(directoryResponse.status, 200);
  const directory = await directoryResponse.text();
  assert.ok(directory.includes('Search by county name'));
  assert.ok(directory.includes('href="/records"'));
  const links = [...directory.matchAll(/href="(\/counties\/[a-z-]+)"/g)].map(match => match[1]);
  // The map, its ranked table and the name directory each link every county.
  assert.deepEqual([...new Set(links)].sort(), facts.counties.map(({slug}) => `/counties/${slug}`).sort());
  assert.ok(directory.includes('Kansas, county by county'), 'the county map renders on the server');

  for (const { slug, name, fips } of facts.counties) {
    const response = await fetch(`${origin}/counties/${slug}`, { signal: AbortSignal.timeout(10_000) });
    assert.equal(response.status, 200, slug);
    const html = await response.text();
    // The framework's error boundary can also return 200. Require the actual page heading.
    const heading = html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1].replaceAll('<!-- -->', '').replace(/<[^>]+>/g, '');
    assert.equal(heading, name, slug);
    assert.ok(html.replaceAll('<!-- -->', '').includes(`More about ${name}`), slug);
    // The arrival is whole before any script runs: the fact, its figure, its source, the finished picture and the still version.
    const { sentence, show, source } = arrivals.facts[fips], top = html.slice(html.indexOf('id="county-arrival"'), html.indexOf('id="county-everything"'));
    for (const words of [sentence, show, source.label, `/county-arrival/${slug}-wide.webp`, `/county-arrival/${slug}-tall.webp`, 'role="img"', '<noscript>']) assert.ok(top.includes(words.replaceAll("'", '&#x27;').replaceAll('&', words.includes("'") ? '&' : '&amp;')), `${slug} arrival: ${words}`);
    if (source.section) assert.ok(html.includes(`id="${source.section}"`), `${slug} has the section its fact links to: ${source.section}`);
    // A sent link shows this county's own picture, in both kinds of tag, and never the general one.
    const image = `https://kansasfrontiermatrix.com/share/${pictures[slug].wide}`;
    for (const tag of [`<meta property="og:image" content="${image}"/>`, `<meta name="twitter:image" content="${image}"/>`, '<meta name="twitter:card" content="summary_large_image"/>']) assert.ok(html.includes(tag), `${slug} link picture: ${tag}`);
    assert.ok(!html.includes('og-guided.png'), `${slug} general picture`);
    assert.ok(html.includes('people lived in'), `${slug} population`);
    assert.ok(html.includes('<h3 id="county-bridges">Bridges</h3>'), `${slug} bridge inventory`);
    assert.ok(html.includes(`highlighted`) && html.includes('aria-label="What to do next"'), `${slug} locator map and the choices at the end`);
    assert.ok([5, 6].includes([...top.matchAll(/<li><a href="#(county-[a-z]+)"/g)].filter(([, id]) => html.includes(`<h3 id="${id}"`)).length), `${slug} has five or six facts, each leading to its section`);
    assert.equal([...html.matchAll(/data-county-topic="/g)].length, 6, `${slug} has the six topics`);
    assert.ok(html.includes('Census Bureau comparison method'), `${slug} survey methodology`);
    assert.ok(html.includes(`href="/compare?what=places&amp;county=${fips}"`), `${slug} Observatory link`);
    if (slug === 'anderson') {
      assert.ok(html.includes('17.5% (±3.3)'));
      assert.ok(html.includes('Difference uncertain'));
    }
  }
});

test('links to the journey, the games and other county pages show the right picture, and link readers may fetch it', async t => {
  const { server, port } = await startProdServer({ port: 0, host: '127.0.0.1', outDir: 'dist' });
  installPublicDelivery(server);
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${port}`, picture = async path => { const html = await (await fetch(origin + path)).text(), of = name => html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]+)"`))?.[1].replace('https://kansasfrontiermatrix.com', ''); assert.equal(of('og:image'), of('twitter:image'), path); return of('og:image'); };
  const seen = { '/journey': 'journey', '/journey?county=riley': 'riley', '/journey?county=nowhere': 'journey', '/kansas-guess': 'kansas-guess', '/older-map': 'older-map', '/today?county=riley': 'riley', '/county-family-tree?county=riley': 'riley', '/county-poster?county=riley': 'riley' };
  for (const [path, name] of Object.entries(seen)) assert.equal(await picture(path), `/share/${pictures[name].wide}`, path);
  assert.match(await (await fetch(`${origin}/today`)).text(), /<meta property="og:title" content="Today in my county"/, 'a page without a county keeps its own words');
  for (const file of Object.values(pictures.riley)) { const response = await fetch(`${origin}/share/${file}`); assert.equal(response.status, 200); assert.equal(response.headers.get('content-type'), 'image/jpeg'); await response.arrayBuffer(); }
  // The rule for everyone else keeps addresses with a question mark out of search results.
  const robots = await (await fetch(`${origin}/robots.txt`)).text(), [everyone, previews] = robots.split(/\n\n/);
  assert.doesNotMatch(everyone, /Allow:/); assert.match(everyone, /^Disallow: \/\*\?\*$/m);
  assert.match(previews, /^User-agent: Twitterbot$/m); assert.match(previews, /^Allow: \/\*\?county=$/m);
  for (const line of everyone.match(/^Disallow: .*$/gm)) assert.ok(previews.includes(line), line);
});
