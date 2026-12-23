import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm,rename,symlink,open,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {CLIENT_ASSET_ENTRY_LIMIT,CLIENT_ASSET_BYTE_LIMIT,copyBuildPublicFiles,forecastPublicClientAssets,inventoryPublicClientAssets,stagePublicClientAssets} from '../scripts/stage-public-client-assets.mjs';
import {gunzipSync,brotliDecompressSync} from 'node:zlib';
async function fixture(){
 const root=await mkdtemp(join(tmpdir(),'kfm-client-assets-'));
 await mkdir(join(root,'dist/client/assets'),{recursive:true});await mkdir(join(root,'public/assets'),{recursive:true});
 return {root,source:join(root,'dist/client/assets'),target:join(root,'public/assets'),close:()=>rm(root,{recursive:true,force:true})};
}
async function retainedEntries(folder,count,start=0){
 for(let index=start;index<count;index++)await writeFile(join(folder,`older-${index}-12345678.js`),'');
}
test('source capacity recovers 4097 files, accepts 8192, and reports raw and compressed overflow without retained writes',async t=>{
 const f=await fixture();t.after(f.close);
 await retainedEntries(f.source,4097);
 const name='older-0-12345678.js',original='export const value="older tab remains supported";\n'.repeat(100);
 await writeFile(join(f.source,name),original);await writeFile(join(f.target,name),original);
 assert.deepEqual(await stagePublicClientAssets(f.root),{files:4097,bytes:Buffer.byteLength(original),added:4096,retained:1});
 assert.equal(await readFile(join(f.target,name),'utf8'),original);
 assert.equal(await readFile(join(f.source,name),'utf8'),original);

 await retainedEntries(f.source,8192,4097);
 const overflow=join(f.source,'overflow-12345678.js');await writeFile(overflow,'');
 const before=(await readdir(f.target)).sort();
 const capacity={scope:'dist/client/assets',observed:8193,limit:8192};
 await assert.rejects(stagePublicClientAssets(f.root),{message:'CLIENT_ASSET_COUNT_LIMIT',capacity});
 const script=fileURLToPath(new URL('../scripts/stage-public-client-assets.mjs',import.meta.url));
 const result=spawnSync(process.execPath,[script],{cwd:f.root,encoding:'utf8',timeout:20000});
 assert.equal(result.error,undefined);assert.equal(result.status,1);assert.equal(result.stdout,'');
 // The host may emit independent Node certificate/proxy warnings at startup.
 // Require our complete failure report without suppressing those warnings.
 assert.deepEqual(result.stderr.trim().split('\n').slice(-2),[
  'CLIENT_ASSET_COUNT_LIMIT '+JSON.stringify(capacity),
  'Inspect retained assets while builds are idle: node scripts/stage-public-client-assets.mjs --inventory',
 ]);
 assert.deepEqual((await readdir(f.target)).sort(),before,'raw overflow and the failed CLI must preserve all retained files');
 // Source maps still count in the raw directory bound even though staging skips them.
 await rename(overflow,overflow+'.map');
 await assert.rejects(stagePublicClientAssets(f.root),{message:'CLIENT_ASSET_COUNT_LIMIT',capacity});
 assert.deepEqual((await readdir(f.target)).sort(),before);
 await rm(overflow+'.map');
 assert.deepEqual(await stagePublicClientAssets(f.root),{files:8192,bytes:Buffer.byteLength(original),added:4095,retained:4097});
 assert.deepEqual(await stagePublicClientAssets(f.root),{files:8192,bytes:Buffer.byteLength(original),added:0,retained:8192});
 const full=(await readdir(f.target)).sort();
 assert.equal(full.length,8192);assert.equal(await readFile(join(f.target,name),'utf8'),original);
 // An optional transport sibling is still an entry and must not bypass the bound.
 await assert.rejects(stagePublicClientAssets(f.root,{compress:true}),{
  message:'CLIENT_ASSET_COUNT_LIMIT',capacity:{scope:'compressed build assets',observed:8193,limit:8192},
 });
 assert.deepEqual((await readdir(f.target)).sort(),full);
 assert.equal(await readFile(join(f.target,name),'utf8'),original);
});
test('source byte and single-file limits remain 256 MiB and 64 MiB before retained writes',async t=>{
 const f=await fixture();t.after(f.close);
 const mib=1024*1024;
 for(let index=0;index<4;index++){
  const handle=await open(join(f.source,`large-${index}-12345678.js`),'wx');
  try{await handle.truncate(64*mib);}finally{await handle.close();}
 }
 await writeFile(join(f.source,'extra-12345678.js'),'x');
 await writeFile(join(f.target,'older-12345678.js'),'preserved');
 await assert.rejects(stagePublicClientAssets(f.root),{
  message:'CLIENT_ASSET_BYTE_LIMIT',capacity:{scope:'dist/client/assets',observed:256*mib+1,limit:256*mib},
 });
 assert.deepEqual(await readdir(f.target),['older-12345678.js']);
 assert.equal(await readFile(join(f.target,'older-12345678.js'),'utf8'),'preserved');
 for(const name of await readdir(f.source))await rm(join(f.source,name));
 const oversized=await open(join(f.source,'oversized-12345678.js'),'wx');
 try{await oversized.truncate(64*mib+1);}finally{await oversized.close();}
 await assert.rejects(stagePublicClientAssets(f.root),{message:'CLIENT_ASSET_FILE_UNSAFE'});
 assert.deepEqual(await readdir(f.target),['older-12345678.js']);
 assert.equal(await readFile(join(f.target,'older-12345678.js'),'utf8'),'preserved');
});
test('combined retained entries are held before writes, then an exact-boundary retry reuses existing files',async t=>{
 const f=await fixture();t.after(f.close);
 await retainedEntries(f.target,CLIENT_ASSET_ENTRY_LIMIT-1);
 await writeFile(join(f.source,'one-12345678.js'),'one');
 await writeFile(join(f.source,'two-12345678.js'),'two');
 const before=(await readdir(f.target)).sort();
 await assert.rejects(stagePublicClientAssets(f.root),{
  message:'CLIENT_ASSET_COUNT_LIMIT',capacity:{scope:'public/assets plus new build',observed:8193,limit:8192},
 });
 assert.deepEqual((await readdir(f.target)).sort(),before,'capacity refusal must not append either new file');
 await rm(join(f.source,'two-12345678.js'));
 assert.deepEqual(await stagePublicClientAssets(f.root),{files:1,bytes:3,added:1,retained:0});
 assert.equal((await readdir(f.target)).length,CLIENT_ASSET_ENTRY_LIMIT);
 assert.deepEqual(await stagePublicClientAssets(f.root),{files:1,bytes:3,added:0,retained:1});
 assert.equal(await readFile(join(f.target,'one-12345678.js'),'utf8'),'one');
});
test('combined retained byte capacity includes unrelated files and refuses before adding bytes',async t=>{
 const f=await fixture();t.after(f.close);
 const retained=join(f.target,'operator-kept.bin');
 const handle=await open(retained,'wx');
 try{await handle.write(Buffer.from('keep'));await handle.truncate(CLIENT_ASSET_BYTE_LIMIT-2);}finally{await handle.close();}
 const before=await stat(retained);
 await writeFile(join(f.source,'index-12345678.js'),'abc');
 await assert.rejects(stagePublicClientAssets(f.root),{
  message:'CLIENT_ASSET_BYTE_LIMIT',capacity:{scope:'public/assets plus new build',observed:256*1024*1024+1,limit:256*1024*1024},
 });
 assert.deepEqual(await readdir(f.target),['operator-kept.bin']);
 assert.equal((await stat(retained)).size,before.size);
 assert.equal((await stat(retained)).mtimeMs,before.mtimeMs);
 await writeFile(join(f.source,'index-12345678.js'),'ab');
 assert.deepEqual(await stagePublicClientAssets(f.root),{files:1,bytes:2,added:1,retained:0});
 assert.equal((await inventoryPublicClientAssets(f.root)).bytes,CLIENT_ASSET_BYTE_LIMIT);
 assert.deepEqual(await stagePublicClientAssets(f.root),{files:1,bytes:2,added:0,retained:1});
 const check=await open(retained,'r');
 try{const buffer=Buffer.alloc(4);await check.read(buffer,0,4,0);assert.equal(buffer.toString(),'keep');}finally{await check.close();}
});
test('capacity reserves compressed siblings before retaining any part of the new build',async t=>{
 const f=await fixture();t.after(f.close);
 await retainedEntries(f.target,CLIENT_ASSET_ENTRY_LIMIT-2);
 const name='index-12345678.js',original='export const value="Kansas";\n'.repeat(200);
 await writeFile(join(f.source,name),original);
 const before=(await readdir(f.target)).sort();
 await assert.rejects(stagePublicClientAssets(f.root,{compress:true}),{
  message:'CLIENT_ASSET_COUNT_LIMIT',capacity:{scope:'public/assets plus new build',observed:8193,limit:8192},
 });
 assert.deepEqual((await readdir(f.target)).sort(),before);
 assert.equal(await readFile(join(f.source,name),'utf8'),original);
 for(const [suffix,decode]of [['gz',gunzipSync],['br',brotliDecompressSync]]){
  assert.equal(decode(await readFile(join(f.source,name+'.'+suffix))).toString(),original);
 }
 // A separately reviewed capacity change is outside staging; only this
 // disposable fixture removes one historical entry to exercise recovery.
 await rm(join(f.target,before[0]));
 const admitted=await stagePublicClientAssets(f.root,{compress:true});
 assert.equal(admitted.added,3);assert.equal((await readdir(f.target)).length,CLIENT_ASSET_ENTRY_LIMIT);
 assert.equal((await stagePublicClientAssets(f.root,{compress:true})).added,0);
});
test('build compression preserves exact JS/CSS bytes and stages deterministic transport siblings',async t=>{
 const f=await fixture();t.after(f.close);
 const originals={'index-a1b2c3d4.js':'export const sample="Kansas atlas";\n'.repeat(200),'style-a1b2c3d4.css':'.atlas{color:#012345}\n'.repeat(200)};
 for(const [name,value]of Object.entries(originals))await writeFile(join(f.source,name),value);
 await writeFile(join(f.source,'small-a1b2c3d4.js'),'export{}');
 const first=await stagePublicClientAssets(f.root,{compress:true});
 assert.equal(first.files,7);assert.equal(first.compression.files,2);
 assert.ok(first.compression.brotliBytes<first.compression.originalBytes);
 assert.ok(first.compression.gzipBytes<first.compression.originalBytes);
 for(const [name,value]of Object.entries(originals)){
  const original=Buffer.from(value);
  assert.deepEqual(await readFile(join(f.source,name)),original);
  assert.deepEqual(await readFile(join(f.target,name)),original);
  for(const [suffix,decode]of [['gz',gunzipSync],['br',brotliDecompressSync]]){
   const bytes=await readFile(join(f.source,name+'.'+suffix));
   assert.deepEqual(decode(bytes),original,'transport decoding preserves source identity');
   assert.deepEqual(await readFile(join(f.target,name+'.'+suffix)),bytes);
  }
 }
 const again=await stagePublicClientAssets(f.root,{compress:true});
 assert.equal(again.added,0);assert.equal(again.retained,7);assert.deepEqual(again.compression,first.compression);
 assert.equal((await readdir(f.source)).some(name=>name.startsWith('.compress-')),false);
});
test('compression refuses conflicting siblings without overwriting them',async t=>{
 const f=await fixture();t.after(f.close);
 await writeFile(join(f.source,'index-a1b2c3d4.js'),'export const value=123;\n'.repeat(200));
 const target=join(f.source,'index-a1b2c3d4.js.br');await writeFile(target,'held bytes');
 await assert.rejects(stagePublicClientAssets(f.root,{compress:true}),/CLIENT_ASSET_COMPRESSION_CONFLICT/);
 assert.equal(await readFile(target,'utf8'),'held bytes');
});
test('stages exact hashed browser files, keeps previous versions, and reruns deterministically',async()=>{
 const f=await fixture();try{
  await writeFile(join(f.source,'index-Dzf-89L_.js'),'export const value=1;');await writeFile(join(f.source,'style-a1b2c3d4.css'),'body{}');
  await writeFile(join(f.source,'index-Dzf-89L_.js.map'),'not shipped');await writeFile(join(f.target,'older-12345678.js'),'old tab');
  assert.deepEqual(await stagePublicClientAssets(f.root),{files:2,bytes:27,added:2,retained:0});
  assert.equal(await readFile(join(f.target,'index-Dzf-89L_.js'),'utf8'),'export const value=1;');
  assert.equal(await readFile(join(f.target,'older-12345678.js'),'utf8'),'old tab');
  const repeated=await stagePublicClientAssets(f.root);assert.equal(repeated.added,0);assert.equal(repeated.retained,2);
  assert.equal((await readdir(f.target)).some(name=>name.startsWith('.stage-')||name.endsWith('.map')),false);
 }finally{await f.close();}
});
test('changed immutable destinations and symlink targets are held without overwriting them',async()=>{
 for(const symbolic of [false,true]){
  const f=await fixture();try{
   const name='index-12345678.js';await writeFile(join(f.source,name),'new');
   const outside=join(f.root,'preserved');await writeFile(outside,'old');
   if(symbolic)await symlink(outside,join(f.target,name));else await writeFile(join(f.target,name),'old');
   await assert.rejects(stagePublicClientAssets(f.root),/CLIENT_ASSET_IMMUTABLE_CONFLICT/);
   assert.equal(await readFile(outside,'utf8'),'old');assert.equal(await readFile(join(f.target,name),'utf8'),'old');
  }finally{await f.close();}
 }
});
test('refuses source symlinks, unexpected files, empty builds and destination directory symlinks',async()=>{
 for(const kind of ['source-link','unexpected','empty','destination-link']){
  const f=await fixture();try{
   const name='index-12345678.js';
   if(kind==='source-link'){await writeFile(join(f.root,'private'),'never copied');await symlink(join(f.root,'private'),join(f.source,name));}
   if(kind==='unexpected')await writeFile(join(f.source,'private.json'),'never copied');
   if(kind==='destination-link'){await writeFile(join(f.source,name),'new');await rm(f.target,{recursive:true});await symlink(f.root,f.target);}
   await assert.rejects(stagePublicClientAssets(f.root),/CLIENT_ASSET_(?:NAME_UNSAFE|BUILD_MISSING|DIRECTORY_UNSAFE)/);
   assert.equal((await readdir(f.root)).includes('index-12345678.js'),false);
  }finally{await f.close();}
 }
});
test('client output preserves static resources and older hashed assets while excluding runtime files',async t=>{
 const f=await fixture();t.after(f.close);
 const publicRoot=join(f.root,'public');
 const clientRoot=join(f.root,'dist/client');
 const path='kfm-archive-cache-v1';
 await mkdir(join(f.target,path));
 await writeFile(join(f.target,path,'result.json'),'synthetic runtime data');
 await writeFile(join(f.target,'operator-kept.bin'),'durable storage');
 await writeFile(join(f.target,'older-12345678.js'),'older tab');
 await writeFile(join(f.target,'older-12345678.js.gz'),'older transport sibling');
 await writeFile(join(f.target,'index-12345678.js'),'different retained bytes');
 await writeFile(join(f.source,'index-12345678.js'),'fresh emitted bytes');
 await mkdir(join(publicRoot,'data'));
 await writeFile(join(publicRoot,'data','snapshot.json'),'public static resource');
 await symlink(join(publicRoot,'data','snapshot.json'),join(f.target,'linked-12345678.js'));

 await copyBuildPublicFiles(publicRoot,clientRoot);

 assert.deepEqual((await readdir(f.source)).sort(),['index-12345678.js','older-12345678.js','older-12345678.js.gz']);
 assert.equal(await readFile(join(f.source,'older-12345678.js'),'utf8'),'older tab');
 assert.equal(await readFile(join(f.source,'index-12345678.js'),'utf8'),'fresh emitted bytes');
 assert.equal(await readFile(join(clientRoot,'data','snapshot.json'),'utf8'),'public static resource');
 assert.equal(await readFile(join(f.target,path,'result.json'),'utf8'),'synthetic runtime data');
 assert.equal(await readFile(join(f.target,'operator-kept.bin'),'utf8'),'durable storage');
 await assert.rejects(stagePublicClientAssets(f.root),/CLIENT_ASSET_IMMUTABLE_CONFLICT/);
});

test('prebuild recovers browser files from legacy copies while postbuild refuses to stage runtime entries',async t=>{
 const f=await fixture();t.after(f.close);
 const path='kfm-terrain-cache-v1';
 for(const directory of [f.source,f.target]){
  await mkdir(join(directory,path));
  await writeFile(join(directory,path,'result.json'),'legacy runtime data');
  await writeFile(join(directory,'operator-kept.bin'),'durable storage');
 }
 await writeFile(join(f.source,'index-12345678.js'),'previous build');
 await assert.rejects(stagePublicClientAssets(f.root),/CLIENT_ASSET_NAME_UNSAFE/);
 assert.deepEqual(await stagePublicClientAssets(f.root,{ifBuilt:true}),{files:1,bytes:14,added:1,retained:0});
 assert.equal(await readFile(join(f.target,'index-12345678.js'),'utf8'),'previous build');
 assert.equal(await readFile(join(f.source,path,'result.json'),'utf8'),'legacy runtime data');
 assert.equal(await readFile(join(f.target,path,'result.json'),'utf8'),'legacy runtime data');

 await mkdir(join(f.source,'unmatched'));
 await assert.rejects(stagePublicClientAssets(f.root,{ifBuilt:true}),/CLIENT_ASSET_NAME_UNSAFE/);
});

test('prebuild may skip an absent build but never an existing malformed one',async()=>{
 const f=await fixture();try{
  await rm(join(f.root,'dist'),{recursive:true});
  assert.equal((await stagePublicClientAssets(f.root,{ifBuilt:true})).skipped,true);
  await assert.rejects(stagePublicClientAssets(f.root),{code:'ENOENT'});
  await mkdir(f.source,{recursive:true});await writeFile(join(f.source,'unhashed.js'),'bad');
  await assert.rejects(stagePublicClientAssets(f.root,{ifBuilt:true}),/CLIENT_ASSET_NAME_UNSAFE/);
 }finally{await f.close();}
});
test('retained inventory identifies review candidates without touching any files',async t=>{
 const f=await fixture();t.after(f.close);
 const files={
  'older-12345678.js':'an earlier browser build',
  'older-12345678.js.br':'paired',
  'alone-12345678.css.gz':'original missing',
  'lost-12345678.js.br':'original is a symlink',
  '.stage-f3081948-ffaa-490b-88bd-edb1ddaf31af':'interrupted staging',
  'unexpected.txt':'unknown file',
 };
 for(const [name,bytes] of Object.entries(files))await writeFile(join(f.target,name),bytes);
 await symlink(join(f.target,'older-12345678.js'),join(f.target,'lost-12345678.js'));
 await mkdir(join(f.target,'unexpected-directory'));
 const expected={
  entries:8,bytes:Object.values(files).reduce((total,bytes)=>total+Buffer.byteLength(bytes),0),
  entryLimit:8192,byteLimit:256*1024*1024,
  compressionWithoutOriginal:[
   {name:'alone-12345678.css.gz',bytes:Buffer.byteLength(files['alone-12345678.css.gz'])},
   {name:'lost-12345678.js.br',bytes:Buffer.byteLength(files['lost-12345678.js.br'])},
  ],
  stagingTemporaries:[
   {name:'.stage-f3081948-ffaa-490b-88bd-edb1ddaf31af',bytes:Buffer.byteLength(files['.stage-f3081948-ffaa-490b-88bd-edb1ddaf31af'])},
  ],
  otherEntries:3,
 };
 assert.deepEqual(await inventoryPublicClientAssets(f.root),expected);
 assert.deepEqual(await inventoryPublicClientAssets(f.root),expected);
 assert.deepEqual(await readdir(f.source),[]);
 assert.deepEqual((await readdir(f.target)).sort(),[...Object.keys(files),'lost-12345678.js','unexpected-directory'].sort());
 for(const [name,bytes] of Object.entries(files))assert.equal(await readFile(join(f.target,name),'utf8'),bytes);
});
test('retained inventory treats missing output as empty and rejects a symlink directory',async t=>{
 const f=await fixture();t.after(f.close);
 await rm(f.target,{recursive:true});
 assert.deepEqual(await inventoryPublicClientAssets(f.root),{
  entries:0,bytes:0,entryLimit:8192,byteLimit:256*1024*1024,
  compressionWithoutOriginal:[],stagingTemporaries:[],otherEntries:0,
 });
 assert.deepEqual(await readdir(join(f.root,'public')),[]);
 await symlink(f.source,f.target);
 await assert.rejects(inventoryPublicClientAssets(f.root),/CLIENT_ASSET_DIRECTORY_UNSAFE/);
});

test('read-only forecast counts the observed union, immutable reuse and source maps without creating assets',async t=>{
 const f=await fixture();t.after(f.close);
 await writeFile(join(f.target,'old-12345678.js'),'keep');
 await writeFile(join(f.target,'same-12345678.js'),'same');
 await writeFile(join(f.target,'operator.bin'),'xx');
 await writeFile(join(f.source,'same-12345678.js'),'same');
 await writeFile(join(f.source,'new-12345678.js'),'new');
 await writeFile(join(f.source,'new-12345678.js.br'),'br');
 await writeFile(join(f.source,'new-12345678.js.map'),'map');
 const beforeTarget=(await readdir(f.target)).sort(),beforeSource=(await readdir(f.source)).sort();
 const result=await forecastPublicClientAssets(f.root);
 assert.deepEqual(result,{
  schema:'kfm-client-asset-forecast/v1',scope:'observed dist/client/assets plus retained public/assets',
  rawEntries:4,skippedMaps:1,candidateEntries:3,candidateBytes:9,
  retainedEntries:3,retainedBytes:10,newEntries:2,newBytes:5,reusedEntries:1,immutableConflicts:0,
  projectedEntries:5,projectedBytes:15,entryLimit:CLIENT_ASSET_ENTRY_LIMIT,byteLimit:CLIENT_ASSET_BYTE_LIMIT,
  entryHeadroom:CLIENT_ASSET_ENTRY_LIMIT-5,byteHeadroom:CLIENT_ASSET_BYTE_LIMIT-15,
  holdReasons:[],reviewState:'OBSERVED_FIT_ONLY',compressionSimulated:false,cleanupAllowed:false,applyAllowed:false,
 });
 assert.deepEqual((await readdir(f.target)).sort(),beforeTarget);
 assert.deepEqual((await readdir(f.source)).sort(),beforeSource);
 assert.equal(await readFile(join(f.target,'old-12345678.js'),'utf8'),'keep');
 await writeFile(join(f.target,'same-12345678.js'),'diff');
 const conflict=await forecastPublicClientAssets(f.root);
 assert.equal(conflict.immutableConflicts,1);assert.equal(conflict.reusedEntries,0);
 assert.deepEqual(conflict.holdReasons,['CLIENT_ASSET_IMMUTABLE_CONFLICT']);
 assert.equal(conflict.reviewState,'HOLD');assert.equal(conflict.applyAllowed,false);
 assert.deepEqual((await readdir(f.target)).sort(),beforeTarget);
});

test('forecast CLI returns a read-only HOLD receipt and nonzero exit on conflict',async t=>{
 const f=await fixture();t.after(f.close);
 await writeFile(join(f.source,'same-12345678.js'),'same');
 await writeFile(join(f.target,'same-12345678.js'),'diff');
 const before=await forecastPublicClientAssets(f.root);
 const script=fileURLToPath(new URL('../scripts/stage-public-client-assets.mjs',import.meta.url));
 const cli=spawnSync(process.execPath,[script,'--forecast'],{cwd:f.root,encoding:'utf8',timeout:20000});
 assert.equal(cli.error,undefined);
 assert.equal(cli.status,1);assert.deepEqual(JSON.parse(cli.stdout),before);
 assert.equal(await readFile(join(f.target,'same-12345678.js'),'utf8'),'diff');
});

test('forecast reports byte headroom and HOLDS over-capacity without mutating retained files',async t=>{
 const f=await fixture();t.after(f.close);
 const retained=join(f.target,'operator.bin'),handle=await open(retained,'wx');
 try{await handle.truncate(CLIENT_ASSET_BYTE_LIMIT-2);}finally{await handle.close();}
 await writeFile(join(f.source,'new-12345678.js'),'abc');
 const before=await stat(retained);
 const result=await forecastPublicClientAssets(f.root);
 assert.equal(result.byteHeadroom,-1);
 assert.equal(result.reviewState,'HOLD');
 assert.deepEqual(result.holdReasons,['CLIENT_ASSET_BYTE_LIMIT']);
 await writeFile(join(f.source,'new-12345678.js'),'ab');
 assert.equal((await forecastPublicClientAssets(f.root)).byteHeadroom,0);
 assert.deepEqual(await readdir(f.target),['operator.bin']);
 const after=await stat(retained);
 assert.equal(after.size,before.size);assert.equal(after.mtimeMs,before.mtimeMs);
});

test('forecast reports entry headroom and does not count same immutable name twice',async t=>{
 const f=await fixture();t.after(f.close);
 await retainedEntries(f.target,CLIENT_ASSET_ENTRY_LIMIT-1);
 await writeFile(join(f.source,'older-0-12345678.js'),'');
 await writeFile(join(f.source,'new-12345678.js'),'x');
 const fit=await forecastPublicClientAssets(f.root);
 assert.equal(fit.entryHeadroom,0);assert.equal(fit.reusedEntries,1);
 await writeFile(join(f.source,'second-12345678.js'),'y');
 const hold=await forecastPublicClientAssets(f.root);
 assert.equal(hold.entryHeadroom,-1);assert.deepEqual(hold.holdReasons,['CLIENT_ASSET_COUNT_LIMIT']);
 assert.equal((await readdir(f.target)).length,CLIENT_ASSET_ENTRY_LIMIT-1);
});

test('forecast does not create a missing retained directory or follow a colliding link',async t=>{
 const f=await fixture();t.after(f.close);
 await rm(f.target,{recursive:true});
 await writeFile(join(f.source,'new-12345678.js'),'new');
 assert.equal((await forecastPublicClientAssets(f.root)).retainedEntries,0);
 await assert.rejects(stat(f.target),{code:'ENOENT'});
 await mkdir(f.target);
 await symlink(join(f.source,'new-12345678.js'),join(f.target,'new-12345678.js'));
 assert.deepEqual((await forecastPublicClientAssets(f.root)).holdReasons,['CLIENT_ASSET_IMMUTABLE_CONFLICT']);
 assert.deepEqual(await readdir(f.target),['new-12345678.js']);
});
