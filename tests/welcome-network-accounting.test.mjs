import test from 'node:test';
import assert from 'node:assert/strict';
import { welcomeNetworkAccounting } from './welcome-network-accounting.mjs';
const origin = 'http://127.0.0.1:5182';
const req = (sessionId, requestId, url) => ({ sessionId, method: 'Network.requestWillBeSent', params: { requestId, request: { url } } });
const finish = (sessionId, requestId, encodedDataLength) => ({ sessionId, method: 'Network.loadingFinished', params: { requestId, encodedDataLength } });
const fail = (sessionId, requestId) => ({ sessionId, method: 'Network.loadingFailed', params: { requestId } });
test('matched receipts classify local assets and do not attribute external or other-session bytes', () => {
 const a = welcomeNetworkAccounting(origin);
 for (const m of [req('a','1',origin+'/welcome/cards/water.webp'),req('b','1',origin+'/assets/index-12345678.js'),req('c','1','https://example.invalid/asset'),finish('c','1',999),finish('b','1',20),finish('a','1',10),finish('a','1',999)]) a.observe(m);
 const s=a.snapshot();
 assert.equal(s.requests,2); assert.equal(s.finished,2); assert.equal(s.transferredBytes,30);
 assert.equal(s.byCategory['card-images'].transferredBytes,10);
 assert.equal(s.byCategory['client-assets'].transferredBytes,20);
 assert.equal(s.complete,true);
 assert.doesNotMatch(JSON.stringify(s), /water\.webp|example\.invalid|12345678/);
});
test('redirects and failed or pending requests remain explicit instead of borrowing another hop byte count', () => {
 const a=welcomeNetworkAccounting(origin);
 for(const m of [req('a','1',origin+'/api/value'),req('a','1','https://example.invalid/'),finish('a','1',500),req('a','2',origin+'/welcome/demos/show.mp4'),fail('a','2'),req('a','3',origin+'/maplibre/runtime.js'),req('a','4',origin+'/'),finish('a','4',0)])a.observe(m);
 const s=a.snapshot();assert.equal(s.requests,4);assert.equal(s.superseded,1);assert.equal(s.failed,1);
 assert.equal(s.pending,1);assert.equal(s.transferredBytes,0);assert.equal(s.complete,false);
 assert.equal(s.byCategory['map-runtime'].pending,1);
 assert.equal(s.byCategory['welcome-media'].failed,1);
 a.observe(finish('a','3',15));assert.equal(a.snapshot().complete,true);
});
test('tracking overflow and invalid byte lengths are visible, bounded and non-authoritative',()=>{
 const a=welcomeNetworkAccounting(origin,1);
 a.observe(req('a','1',origin+'/assets/a.js'));a.observe(req('a','2',origin+'/api/b'));
 a.observe(finish('a','2',900));a.observe(finish('a','1',NaN));a.observe(req(undefined,'3',origin+'/'));a.observe(finish(undefined,'3',100));
 const s=a.snapshot();assert.equal(s.requests,2);assert.equal(s.trackingDropped,1);assert.equal(s.invalidByteLengths,1);assert.equal(s.pending,0);assert.equal(s.transferredBytes,0);assert.equal(s.complete,false);
});
