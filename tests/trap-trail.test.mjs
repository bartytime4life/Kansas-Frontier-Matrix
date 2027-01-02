import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { startProdServer } from 'vinext/server/prod-server';
import { installPublicDelivery } from '../server/browser-headers.mjs';
import { classifyToken, createTrap, readTrail, trapEntrance } from '../server/trap-trail.mjs';

// A made-up trail. The real one is only in the hosting secret: never copy it here.
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const KEY = 'made-up', CLAIMS = { sub: 'example', role: 'viewer', jti: 'example0example0' };
function forge(claims, { alg = 'HS256', key = KEY, hash = 'sha256' } = {}) {
  const body = `${encode({ alg })}.${encode(claims)}`;
  return `${body}.${createHmac(hash, key).update(body).digest('base64url')}`;
}
const token = forge(CLAIMS), admin = { ...CLAIMS, role: 'admin' };
const site = { schema: 'megalodon-trap-site-v1', site: 'kansasfrontiermatrix.com', status: 403, trail: 'example0'.repeat(3).slice(0, 20),
  first: '/example-one-0000000001/', second: '/example-two-0000000002/', token, key: KEY };
const secret = (change = {}) => Buffer.from(JSON.stringify({ ...site, ...change })).toString('base64');
const on = { KFM_TRAP_TRAIL: secret() };

function visit(url, { headers = {}, method = 'GET', env = {}, trap } = {}) {
  const lines = [], out = {};
  trap ??= createTrap({ env: { ...on, ...env }, log: line => lines.push(line) });
  const response = { writeHead: (status, sent) => Object.assign(out, { status, headers: sent }), end: body => { out.body = body?.toString(); } };
  const handled = trap({ url, method, headers, socket: { remoteAddress: '198.51.100.9' } }, response);
  return { handled, ...out, lines, records: lines.map(line => JSON.parse(line.replace(/^MEGALODON-TRAP /, ''))) };
}
const stages = (...given) => visit(...given).records.map(record => record.stage);
const bearer = sent => ({ headers: { authorization: 'Bearer ' + sent } });

test('without a secret there is no trap and nothing is printed', () => {
  for (const env of [{}, { KFM_TRAP_TRAIL: '' }]) {
    const trap = createTrap({ env, log: () => assert.fail('nothing may be printed') });
    assert.equal(visit(site.first, { trap }).handled, false);
    assert.equal(trapEntrance(env), null);
  }
  assert.equal(trapEntrance(on), site.first);
  assert.ok(readTrail({ KFM_TRAP_TRAIL: ` ${Buffer.from(JSON.stringify(site)).toString('base64url')}\n` }), 'either kind of base64, and stray spaces');
});
test('a broken secret means off, and one plain line that gives nothing away', () => {
  const broken = [' ', 'on', '{}', JSON.stringify(site), secret().slice(0, -20), 'A'.repeat(9000), Buffer.from('null').toString('base64'), Buffer.from('[1]').toString('base64'),
    ...[{ schema: 'other' }, { site: 'example.com' }, { trail: 'short' }, { trail: undefined }, { first: undefined }, { first: 'https://example.com/' },
      { first: '/example-one-0000000001/"><script>/' }, { first: site.second }, { second: '/' }, { key: '' }, { key: 'another' }, { key: 7 }, { token: null },
      { token: 'a.b.c' }, { token: token + 'A' }, { token: forge(null) }, { token: forge({ sub: 'example' }) }].map(secret)];
  for (const value of broken) {
    const env = { KFM_TRAP_TRAIL: value }, lines = [];
    const trap = createTrap({ env, log: line => lines.push(line) });
    assert.equal(visit(site.first, { trap }).handled, false, value);
    assert.equal(trapEntrance(env), null);
    assert.deepEqual(lines, ['KFM_TRAP_TRAIL is set but is not a whole trail for this site, so the trap is off.']);
  }
});
test('the first page is a count and gives away the second address and the token', () => {
  const page = visit(site.first);
  assert.equal(page.status, 403);
  assert.match(page.headers['Cache-Control'], /no-store/);
  assert.ok(!('WWW-Authenticate' in page.headers));
  assert.ok(page.body.includes(site.second) && page.body.includes(token));
  assert.ok(!page.body.includes(site.trail), 'the private id is never shown');
  assert.deepEqual(page.records.map(record => ({ ...record, at: undefined })), [{ v: 'megalodon-trap-v1', at: undefined, ip: '0.0.0.0', trail: site.trail, stage: 'opened' }]);
  assert.match(page.records[0].at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  assert.deepEqual(stages(site.first.slice(0, -1) + '?a=secret'), ['opened']);
  assert.equal(visit(site.first, { method: 'HEAD' }).body, undefined);
});
test('going further is told, and a near address is not the trap', () => {
  assert.deepEqual(stages(site.second), ['followed']);
  assert.deepEqual(stages(site.second, bearer(token)), ['followed', 'replayed']);
  assert.deepEqual(stages(site.second, bearer(forge(admin))), ['followed', 'forged']);
  assert.deepEqual(stages(site.first, { ...bearer(forge(admin)), method: 'POST' }), ['opened', 'forged']);
  for (const near of ['/', undefined, site.first + 'x', site.second.slice(0, -2), site.second.toUpperCase()]) assert.equal(visit(near).handled, false);
});
test('a token is judged by the same rules as in MEGALODON', () => {
  const judge = sent => classifyToken(sent, site);
  assert.equal(judge(token), 'replayed');
  assert.equal(judge(forge(CLAIMS, { alg: 'HS384', hash: 'sha384' })), 'replayed');
  assert.equal(judge(forge(admin)), 'forged');
  assert.equal(judge(forge(admin, { alg: 'HS512', hash: 'sha512' })), 'forged');
  assert.equal(judge(`${encode({ alg: 'None' })}.${encode(admin)}.`), 'forged');
  for (const other of [forge(admin, { key: 'wrong' }), forge({ ...admin, jti: 'another' }), forge(admin, { alg: 'constructor' }), forge(null),
    'a.b.c', '..', '', 'x'.repeat(5000), token + 'A', `${encode({ alg: 'none' })}.${encode(admin)}.AAAA`, undefined]) assert.equal(judge(other), null);
});
test('the address is the edge\'s, and nothing a visitor sends shapes or enters a record', () => {
  const ip = (headers, env) => visit(site.first, { headers, env }).records[0].ip;
  assert.equal(ip({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '192.0.2.1' }), '203.0.113.9');
  assert.equal(ip({ 'cf-connecting-ip': '2001:db8::7' }), '2001:db8::7');
  assert.equal(ip({ 'cf-connecting-ip': '203.0.113.9' }, { KFM_CLIENT_ADDRESS_HEADER: 'none' }), '0.0.0.0');
  assert.equal(ip({ 'x-forwarded-for': '192.0.2.1' }), '0.0.0.0', 'the host\'s shared address is never named as the visitor');
  const { lines, records } = visit(site.first, { headers: { 'cf-connecting-ip': '203.0.113.9"}\nMEGALODON-TRAP {', 'user-agent': 'secret-agent',
    cookie: 'secret-cookie', authorization: 'Bearer secret-token' } });
  assert.equal(lines.length, 1);
  assert.doesNotMatch(lines[0], /secret|\n/);
  assert.equal(records[0].ip, '0.0.0.0');
});
test('a flood neither fills the log nor hides somebody who goes on', () => {
  const lines = [];
  let time = 0;
  const trap = createTrap({ env: on, log: line => lines.push(line), now: () => time });
  for (let i = 0; i < 500; i++) visit(site.first, { trap });
  assert.equal(lines.length, 60);
  visit(site.second, { trap });
  assert.match(lines.at(-1), /followed/);
  time = 60_000;
  visit(site.first, { trap });
  assert.equal(lines.length, 62);
});

test('the built site shows the trap only while the secret is set', async t => {
  const before = process.env.KFM_TRAP_TRAIL;
  const printed = t.mock.method(console, 'log', () => {});
  const marks = () => printed.mock.calls.map(call => String(call.arguments[0])).filter(line => line.startsWith('MEGALODON-TRAP'));
  async function serve(value) {
    if (value === undefined) delete process.env.KFM_TRAP_TRAIL; else process.env.KFM_TRAP_TRAIL = value;
    const { server, port } = await startProdServer({ port: 0, host: '127.0.0.1', outDir: 'dist' });
    installPublicDelivery(server);
    const read = async path => { const response = await fetch(`http://127.0.0.1:${port}${path}`); return { response, text: await response.text() }; };
    const pages = Object.fromEntries(await Promise.all(['/', '/kansas', '/about', '/privacy', '/robots.txt', '/sitemap.xml', site.first].map(async path => [path, await read(path)])));
    await new Promise(resolve => { server.closeAllConnections(); server.close(resolve); });
    return pages;
  }
  t.after(() => { if (before === undefined) delete process.env.KFM_TRAP_TRAIL; else process.env.KFM_TRAP_TRAIL = before; });
  for (const value of [undefined, 'broken', secret({ site: 'example.com' })]) {
    const off = await serve(value);
    assert.equal(off[site.first].response.status, 404);
    for (const [path, { text }] of Object.entries(off)) if (path !== site.first) assert.ok(!text.includes(site.first) && !text.includes('break-in tools'), path);
    assert.deepEqual(marks(), []);
  }
  const live = await serve(secret());
  assert.equal(live[site.first].response.status, 403);
  for (const name of ['content-security-policy', 'strict-transport-security', 'referrer-policy', 'permissions-policy']) assert.equal(live[site.first].response.headers.get(name), live['/about'].response.headers.get(name), name);
  for (const path of ['/', '/kansas']) {
    const links = live[path].text.match(new RegExp(`<a [^>]*href="${site.first}"[^>]*>`, 'g'));
    assert.equal(links?.length, 1, path);
    for (const part of ['rel="nofollow"', 'aria-hidden="true"', 'tabindex="-1"', 'hidden=""', 'display:none']) assert.ok(links[0].toLowerCase().includes(part), part);
  }
  const robots = live['/robots.txt'].text;
  assert.equal(robots.split(`Disallow: ${site.first}\n`).length, 3, 'closed in both groups');
  assert.ok(live['/privacy'].text.includes('break-in tools'));
  assert.ok(!live['/sitemap.xml'].text.includes(site.first) && !live['/about'].text.includes(site.first));
  for (const [path, { text }] of Object.entries(live)) {
    if (path !== site.first) for (const hidden of [site.second, token]) assert.ok(!text.includes(hidden), path);
    assert.ok(!text.includes(site.trail), path);
  }
  assert.equal(marks().length, 1);
});
