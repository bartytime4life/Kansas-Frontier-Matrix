import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import {CLIENT_ADDRESS_HEADER,normalizeClientAddress,stampClientAddress,clientAddressKey} from '../server/client-address.mjs';
import {installPublicDelivery} from '../server/browser-headers.mjs';

test('visitor addresses normalize to one IPv4 address or one IPv6 /64', () => {
 for (const [input, expected] of [
  ['203.0.113.7', '203.0.113.7'], [' 203.0.113.7 ', '203.0.113.7'], ['::ffff:203.0.113.7', '203.0.113.7'],
  ['2001:db8:1:2::1', '2001:db8:1:2::/64'], ['2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd', '2001:db8:1:2::/64'],
  ['[2001:DB8:1:2::99]', '2001:db8:1:2::/64'], ['2001:db8::1', '2001:db8:0:0::/64'], ['::1', '0:0:0:0::/64'],
 ]) assert.equal(normalizeClientAddress(input), expected, input);
 for (const bad of [undefined, '', 'unknown', '203.0.113.7, 198.51.100.2', '203.0.113.256', 'fe80::1%eth0', '1.2.3.4:5678', 'x'.repeat(65), ['203.0.113.7']])
  assert.equal(normalizeClientAddress(bad), null, String(bad));
 assert.equal(normalizeClientAddress('2001:db8:1:2::1'), normalizeClientAddress('2001:db8:1:2:ffff::7'), 'one subscriber /64 shares a key');
 assert.notEqual(normalizeClientAddress('2001:db8:1:2::1'), normalizeClientAddress('2001:db8:1:3::1'));
});

test('only the edge header is trusted, and a client-sent internal header is always removed', () => {
 const stamp = (headers, env = {}) => { const request = {headers: {...headers}}; stampClientAddress(request, env); return request.headers[CLIENT_ADDRESS_HEADER]; };
 assert.equal(stamp({'cf-connecting-ip': '203.0.113.7'}), '203.0.113.7');
 assert.equal(stamp({[CLIENT_ADDRESS_HEADER]: '198.51.100.9'}), undefined, 'a visitor cannot choose its own bucket');
 assert.equal(stamp({[CLIENT_ADDRESS_HEADER]: '198.51.100.9', 'cf-connecting-ip': '203.0.113.7'}), '203.0.113.7');
 assert.equal(stamp({'x-forwarded-for': '198.51.100.9, 203.0.113.7', 'x-real-ip': '198.51.100.9'}), undefined, 'proxy hops are never a visitor address');
 assert.equal(stamp({'cf-connecting-ip': 'not-an-address'}), undefined);
 assert.equal(stamp({'true-client-ip': '203.0.113.7', 'cf-connecting-ip': '198.51.100.9'}, {KFM_CLIENT_ADDRESS_HEADER: 'True-Client-IP'}), '203.0.113.7');
 assert.equal(stamp({'cf-connecting-ip': '203.0.113.7'}, {KFM_CLIENT_ADDRESS_HEADER: 'none'}), undefined);
 assert.equal(stamp({'cf-connecting-ip': '203.0.113.7'}, {KFM_CLIENT_ADDRESS_HEADER: 'bad header!'}), undefined);
});

test('routes accept only keys the delivery layer writes', () => {
 assert.equal(clientAddressKey('203.0.113.7'), '203.0.113.7');
 assert.equal(clientAddressKey('2001:db8:1:2::/64'), '2001:db8:1:2::/64');
 for (const bad of [null, '', '2001:db8:1:2::1', '203.0.113.7, 198.51.100.2', '2001:db8::/48', 'anything']) assert.equal(clientAddressKey(bad), null, String(bad));
});

test('the Node delivery layer stamps the edge address before the application sees the request', async () => {
 const seen = [];
 const server = http.createServer((request, response) => { seen.push(request.headers[CLIENT_ADDRESS_HEADER] ?? null); response.end('ok'); });
 installPublicDelivery(server);
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 try {
  const url = `http://127.0.0.1:${server.address().port}/`;
  await (await fetch(url, {headers: {'cf-connecting-ip': '2001:db8:1:2::5', [CLIENT_ADDRESS_HEADER]: '198.51.100.9'}})).text();
  await (await fetch(url, {headers: {[CLIENT_ADDRESS_HEADER]: '198.51.100.9'}})).text();
  assert.deepEqual(seen, ['2001:db8:1:2::/64', null]);
 } finally { await new Promise(resolve => server.close(resolve)); }
});
