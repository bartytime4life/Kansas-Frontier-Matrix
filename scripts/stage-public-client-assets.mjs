// GoDaddy serves public/assets from durable storage. Stage only the same
// immutable browser files already emitted for dist/client/assets; never prune.
import {cp,lstat,mkdir,readdir,readFile,writeFile,link,unlink} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {dirname,basename,resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gzip,brotliCompress,constants} from 'node:zlib';
import {promisify} from 'node:util';
const gzipBytes=promisify(gzip),brotliBytes=promisify(brotliCompress);
const fail=(code,capacity)=>{const error=new Error(code);if(capacity)error.capacity=capacity;throw error;};
// The build stops, and so does a publish, once the staged folder passes either limit. Nothing is pruned,
// so scripts/build-identity.mjs reports how much of each is used (see docs/retained-client-assets-20261122.md).
// Additional entry headroom preserves old tabs without deleting retained files.
// The combined byte ceiling is unchanged; this is not an asset-retention policy.
export const CLIENT_ASSET_ENTRY_LIMIT=8192,CLIENT_ASSET_BYTE_LIMIT=256*1024*1024;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const allowed=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,180}-[A-Za-z0-9_-]{8,}\.(?:js|css|woff2?|ttf|svg|png|jpe?g|webp|avif|wasm)(?:\.(?:br|gz|zst))?$/;
async function directory(path){const info=await lstat(path);if(!info.isDirectory()||info.isSymbolicLink())fail('CLIENT_ASSET_DIRECTORY_UNSAFE');}

// The provider's public/assets directory also holds runtime files. Only hashed
// browser assets belong in the client build, including assets used by old tabs.
// Existing bundler output takes precedence so staging can verify any collision.
export async function copyBuildPublicFiles(publicRoot, clientRoot) {
 const retainedRoot=join(publicRoot,'assets');
 await cp(publicRoot,clientRoot,{
  recursive:true,force:false,dereference:true,
  filter:async source=>{
   if(source===retainedRoot){await directory(source);return true;}
   if(dirname(source)!==retainedRoot)return true;
   return allowed.test(basename(source))&&(await lstat(source)).isFile();
  },
 });
}

async function isLegacyRetainedCopy(entry,destination) {
 if(allowed.test(entry.name)||(!entry.isFile()&&!entry.isDirectory()))return false;
 const retained=await lstat(join(destination,entry.name)).catch(error=>{
  if(error.code==='ENOENT')return undefined;
  throw error;
 });
 return entry.isDirectory()?retained?.isDirectory():retained?.isFile();
}

async function checkRetainedCapacity(destination,items){
 const names=new Set(await readdir(destination));
 let entries=names.size,bytes=0;
 for(const name of names){
  const info=await lstat(join(destination,name));
  // Count every retained entry, including unrelated files and interrupted
  // staging temporaries. Never follow links or decide what can be deleted.
  if(info.isFile())bytes+=info.size;
 }
 for(const item of items){
  // Existing immutable names are verified by the copy loop, not counted twice.
  if(!names.has(item.name)){entries++;bytes+=item.size;}
 }
 if(entries>CLIENT_ASSET_ENTRY_LIMIT)fail('CLIENT_ASSET_COUNT_LIMIT',{scope:'public/assets plus new build',observed:entries,limit:CLIENT_ASSET_ENTRY_LIMIT});
 if(bytes>CLIENT_ASSET_BYTE_LIMIT)fail('CLIENT_ASSET_BYTE_LIMIT',{scope:'public/assets plus new build',observed:bytes,limit:CLIENT_ASSET_BYTE_LIMIT});
}

export async function inventoryPublicClientAssets(root=process.cwd()){
 const publicRoot=resolve(root,'public');
 const retained=join(publicRoot,'assets');
 await directory(publicRoot);
 let names=[];
 try{
  await directory(retained);
  names=(await readdir(retained)).sort();
 }catch(error){if(error.code!=='ENOENT')throw error;}

 const assetFiles=new Map();
 const stagingTemporaries=[];
 let bytes=0, otherEntries=0;
 for(const name of names){
  const info=await lstat(join(retained,name));
  if(!info.isFile()){otherEntries++;continue;}
  bytes+=info.size;
  if(allowed.test(name))assetFiles.set(name,info.size);
  else if(/^\.stage-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(name)){
   stagingTemporaries.push({name,bytes:info.size});
  }else otherEntries++;
 }

 const compressionWithoutOriginal=[];
 for(const [name,size] of assetFiles){
  const original=name.replace(/\.(?:br|gz|zst)$/,'');
  if(original!==name&&!assetFiles.has(original))compressionWithoutOriginal.push({name,bytes:size});
 }
 return {entries:names.length,bytes,entryLimit:CLIENT_ASSET_ENTRY_LIMIT,byteLimit:CLIENT_ASSET_BYTE_LIMIT,
  compressionWithoutOriginal,stagingTemporaries,otherEntries};
}

// Read the observed emitted directory as-is. No staging, compression,
// cleanup, mkdir, or publication. A future build may emit other names.
export async function forecastPublicClientAssets(root=process.cwd()){
 root=resolve(root);
 for(const part of ['dist','dist/client','dist/client/assets','public'])await directory(join(root,part));
 const source=join(root,'dist/client/assets'),destination=join(root,'public/assets');
 const entries=(await readdir(source,{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
 if(entries.length>CLIENT_ASSET_ENTRY_LIMIT)fail('CLIENT_ASSET_COUNT_LIMIT',{scope:'dist/client/assets',observed:entries.length,limit:CLIENT_ASSET_ENTRY_LIMIT});
 const items=[];let candidateBytes=0,skippedMaps=0;
 for(const entry of entries){
  if(entry.name.endsWith('.map')){skippedMaps++;continue;}
  if(!entry.isFile()||!allowed.test(entry.name))fail('CLIENT_ASSET_NAME_UNSAFE');
  const info=await lstat(join(source,entry.name));
  if(!info.isFile()||info.isSymbolicLink()||info.size>64*1024*1024)fail('CLIENT_ASSET_FILE_UNSAFE');
  candidateBytes+=info.size;
  if(candidateBytes>CLIENT_ASSET_BYTE_LIMIT)fail('CLIENT_ASSET_BYTE_LIMIT',{scope:'dist/client/assets',observed:candidateBytes,limit:CLIENT_ASSET_BYTE_LIMIT});
  items.push({name:entry.name,size:info.size});
 }
 if(!items.length)fail('CLIENT_ASSET_BUILD_MISSING');
 let retainedNames=[];
 try{await directory(destination);retainedNames=await readdir(destination);}
 catch(error){if(error.code!=='ENOENT')throw error;}
 const retained=new Map();let retainedBytes=0;
 for(const name of retainedNames){
  const info=await lstat(join(destination,name));
  retained.set(name,info);
  if(info.isFile())retainedBytes+=info.size;
 }
 let newEntries=0,newBytes=0,reusedEntries=0,immutableConflicts=0;
 for(const item of items){
  const existing=retained.get(item.name);
  if(!existing){newEntries++;newBytes+=item.size;continue;}
  if(!existing.isFile()||existing.isSymbolicLink()||existing.size!==item.size){immutableConflicts++;continue;}
  const candidate=await readFile(join(source,item.name)),previous=await readFile(join(destination,item.name));
  if(candidate.length!==item.size||previous.length!==item.size)fail('CLIENT_ASSET_SOURCE_CHANGED');
  if(hash(candidate)!==hash(previous)){immutableConflicts++;continue;}
  reusedEntries++;
 }
 const projectedEntries=retainedNames.length+newEntries,projectedBytes=retainedBytes+newBytes;
 const entryHeadroom=CLIENT_ASSET_ENTRY_LIMIT-projectedEntries,byteHeadroom=CLIENT_ASSET_BYTE_LIMIT-projectedBytes;
 const holdReasons=[];
 if(entryHeadroom<0)holdReasons.push('CLIENT_ASSET_COUNT_LIMIT');
 if(byteHeadroom<0)holdReasons.push('CLIENT_ASSET_BYTE_LIMIT');
 if(immutableConflicts)holdReasons.push('CLIENT_ASSET_IMMUTABLE_CONFLICT');
 return {schema:'kfm-client-asset-forecast/v1',scope:'observed dist/client/assets plus retained public/assets',
  rawEntries:entries.length,skippedMaps,candidateEntries:items.length,candidateBytes,
  retainedEntries:retainedNames.length,retainedBytes,newEntries,newBytes,reusedEntries,immutableConflicts,
  projectedEntries,projectedBytes,entryLimit:CLIENT_ASSET_ENTRY_LIMIT,byteLimit:CLIENT_ASSET_BYTE_LIMIT,
  entryHeadroom,byteHeadroom,holdReasons,reviewState:holdReasons.length?'HOLD':'OBSERVED_FIT_ONLY',
  compressionSimulated:false,cleanupAllowed:false,applyAllowed:false};
}

export async function stagePublicClientAssets(root=process.cwd(),{ifBuilt=false,compress=false}={}){
 root=resolve(root);
 try{for(const part of ['dist','dist/client','dist/client/assets'])await directory(join(root,part));}
 catch(error){if(ifBuilt&&error.code==='ENOENT')return {files:0,bytes:0,added:0,retained:0,skipped:true};throw error;}
 await directory(join(root,'public'));
 const source=join(root,'dist/client/assets'),destination=join(root,'public/assets');
 await mkdir(destination,{recursive:true});await directory(destination);
 const entries=await readdir(source,{withFileTypes:true});
 if(entries.length>CLIENT_ASSET_ENTRY_LIMIT)fail('CLIENT_ASSET_COUNT_LIMIT',{scope:'dist/client/assets',observed:entries.length,limit:CLIENT_ASSET_ENTRY_LIMIT});
 const items=[];let totalBytes=0;
 for(const entry of entries){
  if(entry.name.endsWith('.map'))continue;
  // A pre-upgrade build may have copied durable entries into dist. Recover
  // prior browser files without treating those duplicated entries as emissions.
  if(ifBuilt&&await isLegacyRetainedCopy(entry,destination))continue;
  if(!entry.isFile()||!allowed.test(entry.name))fail('CLIENT_ASSET_NAME_UNSAFE');
  const info=await lstat(join(source,entry.name));
  if(!info.isFile()||info.isSymbolicLink()||info.size>64*1024*1024)fail('CLIENT_ASSET_FILE_UNSAFE');
  totalBytes+=info.size;if(totalBytes>CLIENT_ASSET_BYTE_LIMIT)fail('CLIENT_ASSET_BYTE_LIMIT',{scope:'dist/client/assets',observed:totalBytes,limit:CLIENT_ASSET_BYTE_LIMIT});
  items.push({name:entry.name,size:info.size});
 }
 if(!items.length)fail('CLIENT_ASSET_BUILD_MISSING');
 // The pinned runtime negotiates precompressed siblings, but the build does
 // not emit them. Generate only immutable JS/CSS variants, never source data,
 // HTML, APIs, media or reflected/private responses. Originals stay exact.
 const compression={files:0,originalBytes:0,brotliBytes:0,gzipBytes:0};
 if(compress){
  const byName=new Map(items.map(item=>[item.name,item]));
  for(const item of [...items]){
   if(!/\.(?:js|css)$/.test(item.name)||item.size<1024)continue;
   const bytes=await readFile(join(source,item.name));
   if(bytes.length!==item.size)fail('CLIENT_ASSET_SOURCE_CHANGED');
   item.digest=hash(bytes);
   compression.files++;compression.originalBytes+=bytes.length;
   for(const [suffix,variant] of [
    ['br',await brotliBytes(bytes,{params:{[constants.BROTLI_PARAM_QUALITY]:5,[constants.BROTLI_PARAM_MODE]:constants.BROTLI_MODE_TEXT}})],
    ['gz',await gzipBytes(bytes,{level:6})],
   ]){
    if(variant.length>=bytes.length)continue;
    const name=item.name+'.'+suffix,target=join(source,name),temporary=join(source,'.compress-'+randomUUID());
    const verify=async()=>{
     const info=await lstat(target);
     if(!info.isFile()||info.isSymbolicLink()||info.size!==variant.length||hash(await readFile(target))!==hash(variant))fail('CLIENT_ASSET_COMPRESSION_CONFLICT');
    };
    try{
     await writeFile(temporary,variant,{flag:'wx',mode:0o644});
     try{await link(temporary,target);}catch(error){if(error.code!=='EEXIST')throw error;await verify();}
    }finally{await unlink(temporary).catch(()=>{});}
    if(!byName.has(name)){const added={name,size:variant.length};byName.set(name,added);items.push(added);totalBytes+=variant.length;}
    byName.get(name).digest=hash(variant);
    if(totalBytes>CLIENT_ASSET_BYTE_LIMIT)fail('CLIENT_ASSET_BYTE_LIMIT',{scope:'compressed build assets',observed:totalBytes,limit:CLIENT_ASSET_BYTE_LIMIT});
    if(items.length>CLIENT_ASSET_ENTRY_LIMIT)fail('CLIENT_ASSET_COUNT_LIMIT',{scope:'compressed build assets',observed:items.length,limit:CLIENT_ASSET_ENTRY_LIMIT});
    compression[suffix==='br'?'brotliBytes':'gzipBytes']+=variant.length;
   }
  }
 }
 // Compression is part of the candidate set. Check its union with historical
 // files before appending even the first retained asset. This is a snapshot
 // preflight; operators must serialize builds/cleanup on a shared directory.
 await checkRetainedCapacity(destination,items);
 let added=0,retained=0;
 for(const item of items){
  const bytes=await readFile(join(source,item.name));
  if(bytes.length!==item.size||item.digest&&hash(bytes)!==item.digest)fail('CLIENT_ASSET_SOURCE_CHANGED');
  const target=join(destination,item.name);
  const verify=async()=>{
   const info=await lstat(target);
   if(!info.isFile()||info.isSymbolicLink()||info.size!==bytes.length||hash(await readFile(target))!==hash(bytes))fail('CLIENT_ASSET_IMMUTABLE_CONFLICT');
  };
  try{await lstat(target);await verify();retained++;continue;}catch(error){if(error.code!=='ENOENT')throw error;}
  const temporary=join(destination,'.stage-'+randomUUID());
  try{
   await writeFile(temporary,bytes,{flag:'wx',mode:0o644});
   // Atomic, no-clobber publication within one filesystem; readers never see
   // partially copied JavaScript. A concurrent identical writer is harmless.
   try{await link(temporary,target);added++;}catch(error){if(error.code!=='EEXIST')throw error;await verify();retained++;}
  }finally{await unlink(temporary).catch(()=>{});}
 }
 return {files:items.length,bytes:totalBytes,added,retained,...(compress?{compression}:{})};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  if(process.argv.includes('--forecast')){
   if(process.argv.length!==3)fail('CLIENT_ASSET_FORECAST_OPTIONS');
   const forecast=await forecastPublicClientAssets();
   console.log(JSON.stringify(forecast));
   if(forecast.reviewState==='HOLD')process.exitCode=1;
  }else if(process.argv.includes('--inventory')){
   if(process.argv.length!==3)fail('CLIENT_ASSET_INVENTORY_OPTIONS');
   console.log(JSON.stringify(await inventoryPublicClientAssets()));
  }else{
   const result=await stagePublicClientAssets(process.cwd(),{ifBuilt:process.argv.includes('--if-built'),compress:process.argv.includes('--compress')});
   console.info('KFM public client assets staged '+JSON.stringify(result));
  }
 }catch(error){
  if(!error.capacity)throw error;
  console.error(error.message+' '+JSON.stringify(error.capacity));
  console.error('Inspect retained assets while builds are idle: node scripts/stage-public-client-assets.mjs --inventory');
  process.exitCode=1;
 }
}
