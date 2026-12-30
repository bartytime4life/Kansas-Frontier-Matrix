import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { friendlyAddress, sendToRightPage } from '../server/friendly-addresses.mjs';

test('a mistyped address goes to the page it means', () => {
  for (const [from, to] of [['/map', '/kansas'], ['/map?topic=water', '/?topic=water'], ['/arrive', '/kansas'], ['/arrive?place=riley', '/kansas?place=riley'], ['/explorer', '/?map=expert'], ['/explorer?layers=roads', '/?layers=roads'], ['/chat', '/?kfm-chat=1'], ['/games', '/all-pages#games'], ['/search?term=wheat', '/knowledge?term=wheat'],
    ['/labs/observatory', '/compare?what=places'], ['/labs/observatory?county=20055&view=equity#population-balance', '/compare?what=places&county=20055&view=equity#population-balance'],
    ['/science/compare?year=2022&compare=2020', '/compare?what=years&year=2022&compare=2020'], ['/labs/signals?preset=soil', '/compare?what=records&preset=soil'], ['/Labs/Signals', '/compare?what=records'],
    ['/labs', '/science?show=charts'], ['/labs/', '/science?show=charts'], ['/labs?story=river-memory&view=abc', '/science?show=charts&story=river-memory&view=abc'], ['/labs?find=water', '/science?show=charts&find=water'],
    ['/topics', '/kansas'], ['/explore', '/all-pages#guides'], ['/today', '/counties'], ['/today?county=riley', '/counties/riley#county-today'], ['/today?county=riley&from=mail', '/counties/riley?from=mail#county-today'], ['/today?county=nowhere', '/counties?county=nowhere'], ['/Today', '/counties'],
    ['/research', '/science?show=sources'], ['/research?compare=a,b&q=well', '/science?show=sources&compare=a,b&q=well'], ['/lab', '/science'],
    ['/counties/Johnson', '/counties/johnson'], ['/counties/johnson-county', '/counties/johnson'], ['/counties/Johnson%20County', '/counties/johnson'], ['/counties/johnson-county-ks', '/counties/johnson'],
    ['/county/riley', '/counties/riley'], ['/counties/St.%20John', '/counties/st-john'], ['/Counties', '/counties'], ['/labs/River-Flow?a=1', '/labs/river-flow?a=1']])
    assert.equal(friendlyAddress(from), to, from);
});

test('right addresses, files, data requests and odd input are left alone', () => {
  for (const url of ['/', '/counties', '/counties/johnson', '/labs/river-flow', '/counties/', '/api/Search', '/assets/Index-AbC.js', '/share/Kansas.png', '/nope', '/history/prentis-1909', '//evil.example/Map', '/%E0%A4%A', '/Map\\x', '/downloads'])
    assert.equal(friendlyAddress(url), null, url);
});

test('no redirect hides a real page, every one stays on this site and settles after one step', async () => {
  const text = await readFile('server/friendly-addresses.mjs', 'utf8');
  const words = [...text.match(/const PLACES = \{([\s\S]*?)\};/)[1].matchAll(/'(\/[a-z.]+)': '([^']+)'/g)];
  assert.ok(words.length > 15);
  for (const [, from, to] of words) {
    await assert.rejects(access(`app${from}/page.tsx`), undefined, `${from} is a page of its own`);
    await assert.rejects(access(`app${from}/page.jsx`), undefined, `${from} is a page of its own`);
    assert.match(to, /^\/(?!\/)/);
    assert.equal(friendlyAddress(to), null, `${to} needs no second step`);
  }
});

test('only reads are redirected', () => {
  const ask = method => { const seen = {}; const done = sendToRightPage({ method, url: '/map', resume() {} }, { writeHead: (status, headers) => Object.assign(seen, { status, ...headers }), end() {} }); return { done, ...seen }; };
  assert.deepEqual(ask('GET'), { done: true, status: 302, Location: '/kansas', 'Cache-Control': 'no-store' });
  assert.deepEqual(ask('POST'), { done: false });
});
