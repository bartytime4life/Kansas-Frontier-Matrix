import test from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../scripts/local-data/recovered-catalog.json' with {type:'json'};
import {recoveredTopics} from '../app/recovered-topics.mjs';
import {NEWSPAPER_TERMS,RECORD_COLLECTIONS,recordLinksFor} from '../app/living-welcome/record-links.mjs';
import {modelUrl} from '../scripts/lib/typescript-model.mjs';

const browser=await import(await modelUrl('app/data-library/collection-browser.ts'));
const biology=['ecology','geology','science','history'];

test('PBDB occurrences and references remain fossil data in the catalog and homepage source links',()=>{
  for(const id of ['observations-pbdb-occurrences','observations-pbdb-references']){
    assert.ok(catalog.some(collection=>collection.id===id),`${id} is a real catalog collection`);
    assert.deepEqual(recoveredTopics(id),biology,id);
    assert.deepEqual(RECORD_COLLECTIONS.find(collection=>collection.id===id).topics,biology,id);
  }
  for(const topic of ['people','government']){
    assert.ok(!RECORD_COLLECTIONS.some(collection=>collection.id.startsWith('observations-pbdb-')&&collection.topics.includes(topic)),topic);
    assert.ok(!recordLinksFor(topic).collections.some(collection=>collection.id.startsWith('observations-pbdb-')),topic);
  }
});

test('known biological families keep their subject when table names contain occurrences or references',()=>{
  for(const family of ['pbdb','idigbio','neotoma','p3k14c']){
    for(const database of ['observations','bulk']){
      for(const table of ['occurrences','references']){
        assert.deepEqual(recoveredTopics(`${database}-${family}-${table}`),biology);
      }
    }
  }
  for(const id of ['observations-nces-ccd-schools','observations-nces-edge-school-locations','observations-census-acs-values']){
    assert.ok(catalog.some(collection=>collection.id===id));
    assert.deepEqual(recoveredTopics(id),['people','government','places'],id);
  }
});

test('an embedded or partial family name cannot assign an unrelated collection to that family',()=>{
  for(const id of ['observations-fixture-occurrences','observations-fixture-nces-schools','observations-ncesish-schools','bulk-fixture-usgs-earthquakes','observations-fixture-faa-obstacles']){
    assert.deepEqual(recoveredTopics(id),['history','places','evidence'],id);
  }
  assert.deepEqual(recoveredTopics('observations-usgs-htmc-maps'),['history','places','evidence']);
  assert.deepEqual(recoveredTopics('observations-iem-vtec-events'),['weather','science','disaster']);
  assert.deepEqual(recoveredTopics('observations-ghcndex-values'),['weather','science','disaster']);
});

test('homepage catalog links preserve the selected subject using the existing metadata search',()=>{
  const collections=catalog.map(collection=>({...collection,topics:recoveredTopics(collection.id)}));
  for(const topic of Object.keys(NEWSPAPER_TERMS)){
    const links=recordLinksFor(topic),url=new URL(links.libraryUrl,'https://example.test');
    assert.equal(url.pathname,'/data-library');
    const selection=browser.readCollectionSelection(url.search,collections);
    assert.deepEqual(selection,{id:'',find:topic,mappedOnly:false});
    const matching=new Set(browser.matchingCollections(collections,selection.find).map(collection=>collection.id));
    for(const collection of collections.filter(collection=>collection.topics.includes(topic))){
      assert.ok(matching.has(collection.id),`${topic}: ${collection.id} remains discoverable`);
    }
  }
  assert.equal(recordLinksFor('unknown').libraryUrl,'/data-library');
});
