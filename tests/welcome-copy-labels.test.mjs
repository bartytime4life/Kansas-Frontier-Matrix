import test from 'node:test';
import assert from 'node:assert/strict';
import {collectionCount} from '../app/living-welcome/record-links.mjs';

test('collection counts agree in number',()=>{
 assert.equal(collectionCount(1),'1 catalogued collection');
 assert.equal(collectionCount(0),'0 catalogued collections');
 assert.equal(collectionCount(35),'35 catalogued collections');
});
