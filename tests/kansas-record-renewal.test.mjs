import assert from 'node:assert/strict';
import test from 'node:test';
import {friendlyAddress} from '../server/friendly-addresses.mjs';
import {existsSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {STORIES} from '../app/living-welcome/stories/registry.mjs';
import {RECORD_COUNTS,RECORD_FAMILIES,recordMode,recordRoute,matchesRecordFamily} from '../app/labs/record-catalog.mjs';
import {SOURCE_STUDIES} from '../app/labs/source-studies.mjs';
import {DATASETS,PENDING_DATASETS} from '../scripts/local-data/datasets.mjs';
import {RECOVERED_COLLECTIONS} from '../scripts/local-data/recovered.mjs';
import previews from '../app/labs/record-previews.json' with {type:'json'};
import {atlasScienceDirectory} from '../app/science/atlas-directory.mjs';

test('all 34 original perspectives have one real destination in 21 nonduplicate research collections',()=>{
 const ids=RECORD_FAMILIES.flatMap(f=>f.members.map(s=>s.id));assert.deepEqual([...ids].sort(),STORIES.map(s=>s.id).sort());assert.equal(new Set(ids).size,STORIES.length);assert.equal(RECORD_COUNTS.families,21);assert.equal(RECORD_COUNTS.archive,8);assert.equal(RECORD_COUNTS.provider,2);assert.equal(RECORD_COUNTS.snapshots,9);assert.equal(RECORD_COUNTS.guided,15);
 const routes=new Set();for(const story of STORIES){const href=recordRoute(story);assert.ok(!routes.has(href),href);routes.add(href);assert.notEqual(recordMode(story),'unavailable');const path=friendlyAddress(href)?.split('?')[0]??href.split('?')[0];assert.ok(['jsx','tsx'].some(ext=>existsSync(`app${path}/page.${ext}`)),href);}
 assert.equal(RECORD_FAMILIES.filter(f=>f.members.length>1).length,12);assert.ok(RECORD_FAMILIES.some(f=>f.id==='river-memory'&&matchesRecordFamily(f,{query:'River Flow Lab'})));assert.ok(RECORD_FAMILIES.some(f=>f.id==='deep-time-column'&&matchesRecordFamily(f,{query:'Inland Sea',availability:'provider'})));
});
test('connected source cards use already-public archive collections and never activate held bundles',()=>{
 assert.ok(!DATASETS.has('stories'));assert.ok(PENDING_DATASETS.has('stories'));assert.ok(DATASETS.has('recovered-observations'));
 for(const [id,s] of Object.entries(SOURCE_STUDIES)){if(!s.collection)continue;const c=RECOVERED_COLLECTIONS.find(x=>x.id===s.collection);assert.ok(c&&c.database==='observations',id);for(const col of s.columns)assert.ok(c.columns.includes(col.key),`${id}/${col.key}`);for(const col of s.columns)assert.doesNotMatch(col.key,/latitude|longitude|^(?:lat|lng|geometry|address|phone|birthday|family_json|operator|lease_kid|sitename|site_name|collection_no)$/i);}
});
test('preview marks are deterministically derived from verified retained snapshot bytes, not fabricated curves',()=>{
 assert.equal(Object.keys(previews).length,34);execFileSync(process.execPath,['scripts/build-record-previews.mjs','--check']);for(const p of Object.values(previews)){assert.ok((p.sourceHashes.length||/^[a-f0-9]{64}$/.test(p.projectionSha256))&&p.sourceHashes.every(hash=>/^[a-f0-9]{64}$/.test(hash)));assert.ok(p.scope&&p.note&&p.coverage);assert.ok(p.values.length||p.image);assert.ok(p.values.every(v=>v.value===null||Number.isFinite(v.value)));}assert.equal(previews['deep-time-column'].kind,'range');assert.equal(previews['deep-time-column'].values.length,4);assert.equal(previews.species.values.length,6);assert.equal(previews['neon-terrain'].contextOnly,true);assert.match(previews['neon-terrain'].provider,/USGS/);assert.doesNotMatch(readFileSync('app/living-welcome/stories/StoryLab.jsx','utf8'),/WaitingSketch|story-waiting-sketch/);
});
test('Science directory exposes every perspective as a distinct canonical link, plus reports and literature',()=>{
 const directory=atlasScienceDirectory([]),paths=new Set(directory.map(e=>e.href));for(const story of STORIES)assert.ok(paths.has(recordRoute(story)),story.id);assert.ok(paths.has('/labs/source-records?study=fossil-period'));assert.ok(paths.has('/labs/reports'));assert.ok(paths.has('/labs/source-records?study=research-literature'));
 const source=readFileSync('app/living-welcome/stories/StorySection.jsx','utf8');assert.doesNotMatch(source,/WaitingSketch|Data arriving|In the works|useStoryBundle/);assert.match(source,/RecordCard/);
});
