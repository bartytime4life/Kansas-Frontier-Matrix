import test from 'node:test';
import assert from 'node:assert/strict';
import {createCompletedDownloadReader} from './browser-download.mjs';

function browser(){const listeners=new Set(),calls=[];return {listeners,calls,call:async(method,params)=>{calls.push({method,params});},emit(method,params){for(const listener of listeners)listener({method,params});}};}
test('a file that exists before completion is never read as a finished native receipt',async()=>{
 const b=browser();let reads=0;const bytes=Buffer.from('{"ready":true}');const r=await createCompletedDownloadReader(b,'/tmp/download-fixture',{timeoutMs:1000,pollMs:1,read:async()=>{reads++;return bytes;}});
 b.emit('Browser.downloadWillBegin',{guid:'expected',suggestedFilename:'receipt.json'});const result=r.read('receipt.json');b.emit('Browser.downloadProgress',{guid:'expected',state:'inProgress',receivedBytes:3});b.emit('Browser.downloadWillBegin',{guid:'other',suggestedFilename:'other.json'});b.emit('Browser.downloadProgress',{guid:'other',state:'completed',receivedBytes:bytes.length});
 await new Promise(resolve=>setTimeout(resolve,10));assert.equal(reads,0);b.emit('Browser.downloadProgress',{guid:'expected',state:'completed',receivedBytes:bytes.length});assert.deepEqual(JSON.parse(await result),{ready:true});assert.equal(reads,1);assert.equal(b.calls[0].params.eventsEnabled,true);r.dispose();assert.equal(b.listeners.size,0);
});
test('completion may precede disk visibility, but a truncated finalized file fails',async()=>{
 const b=browser(),bytes=Buffer.from('complete');let reads=0;const r=await createCompletedDownloadReader(b,'/tmp/download-fixture',{timeoutMs:1000,pollMs:1,read:async()=>{if(++reads===1){const error=Error('not present');error.code='ENOENT';throw error;}return bytes;}});
 b.emit('Browser.downloadWillBegin',{guid:'a',suggestedFilename:'a.csv'});b.emit('Browser.downloadProgress',{guid:'a',state:'completed',receivedBytes:bytes.length});assert.equal(await r.read('a.csv'),'complete');
 b.emit('Browser.downloadWillBegin',{guid:'b',suggestedFilename:'b.csv'});b.emit('Browser.downloadProgress',{guid:'b',state:'completed',receivedBytes:bytes.length+2});await assert.rejects(r.read('b.csv'),/size differs/);r.dispose();
});
test('canceled or absent native downloads remain failures',async()=>{
 const b=browser(),r=await createCompletedDownloadReader(b,'/tmp/download-fixture',{timeoutMs:20,pollMs:1,read:async()=>{throw Error('Must not read an unfinished file');}});
 b.emit('Browser.downloadWillBegin',{guid:'a',suggestedFilename:'receipt.json'});b.emit('Browser.downloadProgress',{guid:'a',state:'canceled'});await assert.rejects(r.read('receipt.json'),/canceled/);await assert.rejects(r.read('unseen.json'),/did not complete/);await assert.rejects(r.read('../outside.json'),/single native download filename/);r.dispose();
});
