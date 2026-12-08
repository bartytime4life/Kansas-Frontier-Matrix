import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import {welcomeScientificBrowserFixtures} from './welcome-scientific-browser-fixtures.mjs';

const origin=new URL('http://127.0.0.1:5182');
async function request(fixtures,path){
  let response;
  const handled=await fixtures.intercept({requestId:'offline-request',request:{url:new URL(path,origin).href}},async(method,value)=>{assert.equal(method,'Fetch.fulfillRequest');response=value;});
  return {handled,response,body:response&&Buffer.from(response.body,'base64').toString()};
}

test('offline KDWP transport keeps adapter metadata and one clearly synthetic safe display polygon',async()=>{
  const before=Date.now(),fixtures=await welcomeScientificBrowserFixtures(origin);
  const {handled,response,body}=await request(fixtures,'/api/live-context?feed=kdwp-wildlife-areas'),payload=JSON.parse(body);
  assert.equal(handled,true);assert.equal(response.responseCode,200);assert.equal(fixtures.hits.kdwp,1);
  assert.equal(payload.feed,'kdwp-wildlife-areas');assert.equal(payload.state,'ready');assert.equal(payload.truncated,false);
  assert.match(payload.source,/OFFLINE SYNTHETIC FIXTURE · KDWP public wildlife areas/);assert.match(payload.limitation,/one invented display polygon, not provider data/);
  assert.equal(payload.upstreamUpdatedAt,null);assert.ok(Date.parse(payload.retrievedAt)>=before&&Date.parse(payload.retrievedAt)<=Date.now());assert.equal(new Date(payload.retrievedAt).toISOString(),payload.retrievedAt);
  assert.equal(payload.featureCount,payload.data.features.length);assert.equal(payload.featureCount,1,'fixture count is never the live provider count');
  const feature=payload.data.features[0];assert.equal(feature.properties.featureId,feature.id);assert.match(feature.properties.name,/OFFLINE FIXTURE/);assert.equal(feature.properties.retrievedAt,payload.retrievedAt);assert.equal(feature.properties.evidenceRole,'EXTERNAL_CONTEXT_ONLY');
  assert.equal(feature.properties.dataRole,'KDWP public wildlife area polygon');assert.equal(feature.geometry.type,'Polygon');
  const ring=feature.geometry.coordinates[0];assert.deepEqual(ring[0],ring.at(-1));assert.ok(ring.every(([lon,lat])=>Number.isFinite(lon)&&Number.isFinite(lat)&&lon>=-102.1&&lon<=-94.5&&lat>=36.9&&lat<=40.1));
  const source=(await readFile('app/live-context.ts','utf8')).match(/id: "kdwp-wildlife-areas"[\s\S]*?sourceUrl: "([^"]+)"/);
  assert.ok(source);assert.equal(feature.properties.recordUrl,source[1]);assert.equal(new URL(feature.properties.recordUrl).protocol,'https:');
});

test('offline KDWP outage is isolated from GBIF and unrelated feeds remain unhandled',async()=>{
  const successful=await welcomeScientificBrowserFixtures(origin),fixtures=await welcomeScientificBrowserFixtures(origin);fixtures.failKdwp();
  assert.equal((await request(successful,'/api/live-context?feed=kdwp-wildlife-areas')).response.responseCode,200,'cold failure fixture leaves the independent successful fixture intact');
  assert.equal(fixtures.hits.kdwp,0,'fresh fixture counts do not include the successful case');
  const outage=await request(fixtures,'/api/live-context?feed=kdwp-wildlife-areas');assert.equal(outage.response.responseCode,503);assert.match(JSON.parse(outage.body).error,/OFFLINE SYNTHETIC KDWP outage/);assert.equal(JSON.parse(outage.body).data,undefined);
  const animals=await request(fixtures,'/api/event-atlas/tile?kind=fauna&date=2025-01-01&z=4&x=3&y=6');assert.equal(animals.response.responseCode,200);assert.ok(animals.response.responseHeaders.some(header=>header.name==='Content-Type'&&header.value==='image/png'));assert.equal(fixtures.hits.animals,1);
  assert.equal(successful.hits.kdwp,1);assert.equal(successful.hits.animals,0,'the cold failure and animal reads do not mutate the successful fixture');
  assert.equal((await request(fixtures,'/api/live-context?feed=kdwp-wiha-access')).handled,false,'no blanket success response for other providers');
});

test('the source-status browser journey targets the actual Layers action inside the topic wrapper',async()=>{
  const page=await readFile('app/page.tsx','utf8'),browser=await readFile('tests/explorer-startup.browser.mjs','utf8');
  const ast=ts.createSourceFile('page.tsx',page,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let actions;
  function visit(node){if(ts.isJsxElement(node)&&node.openingElement.attributes.properties.some(attribute=>attribute.name?.getText(ast)==='className'&&attribute.initializer?.text==='map-topic-actions'))actions=node;ts.forEachChild(node,visit);}visit(ast);
  const buttons=actions.children.filter(node=>ts.isJsxElement(node)&&node.openingElement.tagName.getText(ast)==='button');
  assert.match(buttons[1].getText(ast),/openAtlasPanel\("layers"\)/);assert.doesNotMatch(buttons[1].getText(ast),/revealCategoryTool|Wildlife tools/);
  assert.match(browser,/const layersTrigger=width<600\?'\.map-mobile-actions > button:first-child':'\.map-topic-actions > button:nth-of-type\(2\)'/);
});
