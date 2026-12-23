import test from 'node:test';
import assert from 'node:assert/strict';
import {recoveredObservations} from '../scripts/local-data/recovered.mjs';
import {c,fixture} from './recovered-fixtures.mjs';
import {modelUrl} from '../scripts/lib/typescript-model.mjs';
const archive=await import(await modelUrl('app/archive-layer-data.ts'));
test('actual SQLite Unicode field parts survive the client response boundary without gaps, overlaps or lost text',async t=>{
 const db=fixture(t),original='é🌾'.repeat(180000);db.prepare('UPDATE kfm_faa_obstacles SET city=? WHERE row_number=1').run(original);
 const page=recoveredObservations.run(db,recoveredObservations.parse({collection:c.id,limit:1}));assert.equal(page.rows[0].values.city.longField,true);
 const reads=[];let start=0;const parts=[];
 do{
  const query={collection:c.id,record:page.rows[0].id,field:'city',start:String(start)};
  const result=await archive.fetchArchive('recovered-observations',query,new AbortController().signal,async url=>{
   const actual=Object.fromEntries(new URL(url,'https://example.test').searchParams);reads.push(actual);
   const produced=recoveredObservations.run(db,recoveredObservations.parse(actual));
   return Response.json({format:'kfm-local-data-v1',dataset:'recovered-observations',generatedAt:'2026-12-01T00:00:00Z',source:{provider:'Synthetic SQLite',notes:'Disposable fixture',coverage:'One record'},...produced,count:produced.rows.length});
  });
  assert.equal(result.fieldChunk.start,start);assert.equal(result.fieldChunk.characters,360000);parts.push(result.rows[0].values.city);start=result.fieldChunk.nextStart;
 }while(start!==null);
 assert.equal(parts.join(''),original);assert.equal(reads.length,11);assert.equal(reads.every((q,index)=>q.start===String(index*32768)&&q.record===page.rows[0].id),true);
});
test('missing and shortened SQLite records remain explicit current responses, not invented text or an inherited snapshot',async t=>{
 const db=fixture(t);
 async function get(record,start){const query={collection:c.id,record,field:'city',start:String(start)},result=recoveredObservations.run(db,recoveredObservations.parse(query));return archive.fetchArchive('recovered-observations',query,new AbortController().signal,async()=>Response.json({format:'kfm-local-data-v1',dataset:'recovered-observations',generatedAt:'2026-12-01T00:00:00Z',source:{provider:'Synthetic SQLite'},...result,count:result.rows.length}));}
 const missing=await get('[9,9]',32768);assert.equal(missing.rows.length,0);assert.equal(missing.fieldChunk.characters,0);assert.equal(missing.fieldChunk.nextStart,null);
 const shortened=await get('[1,1]',32768);assert.equal(shortened.rows[0].values.city,'');assert.equal(shortened.fieldChunk.characters,7);assert.equal(shortened.fieldChunk.nextStart,null);
});
