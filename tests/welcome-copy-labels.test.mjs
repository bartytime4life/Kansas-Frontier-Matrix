import test from 'node:test';
import assert from 'node:assert/strict';
import {ASSISTANT_SURFACES,assistantSurfaceLabel} from '../app/assistant-surfaces.mjs';
import {collectionCount} from '../app/living-welcome/record-links.mjs';

test('collection counts agree in number',()=>{
 assert.equal(collectionCount(1),'1 catalogued collection');
 assert.equal(collectionCount(0),'0 catalogued collections');
 assert.equal(collectionCount(35),'35 catalogued collections');
});

test('Ask KFM subtitles never repeat "About" and keep proper names',()=>{
 assert.equal(assistantSurfaceLabel('About KFM'),'About KFM');
 assert.equal(assistantSurfaceLabel('Earth Engine'),'About Earth Engine');
 assert.equal(assistantSurfaceLabel('Civic atlas'),'About civic atlas');
 for(const surface of ASSISTANT_SURFACES){
  const label=assistantSurfaceLabel(surface.title);
  assert.doesNotMatch(label,/^About about\b/i,surface.id);
  assert.doesNotMatch(label,/\bkfm\b/,`${surface.id}: KFM keeps its capitals`);
 }
});
