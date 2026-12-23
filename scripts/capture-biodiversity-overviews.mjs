// Read-only, fixed public endpoints. Run explicitly with an output path outside
// the checkout, then prepare-biodiversity-overviews.mjs on that capture.
import {writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {BIODIVERSITY_LENSES} from '../app/labs/source-studies.mjs';
import {gbifQuery} from '../server/record-research.mjs';
import {taxonomyURL} from './lib/biodiversity-overviews.mjs';
const path=process.argv[2];
if(!path)throw Error('Supply an external capture output path.');
const reads={};
for(const selection of BIODIVERSITY_LENSES){
 reads[selection]={};
 for(const [kind,url] of [['taxonomy',taxonomyURL(selection)],['aggregate',gbifQuery(selection)]]){
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error(`GBIF ${selection} ${kind}: HTTP ${response.status}`);
  const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length>100000)throw Error('Unexpected response size.');
  const raw=bytes.toString('utf8'),value=JSON.parse(raw);
  if(kind==='aggregate'&&(value.limit!==0||!Array.isArray(value.results)||value.results.length))throw Error('Expected aggregate-only response.');
  reads[selection][kind]={url,retrievedAt:new Date().toISOString(),raw,sha256:createHash('sha256').update(bytes).digest('hex')};
 }
}
await writeFile(path,JSON.stringify({format:'kfm-biodiversity-capture-v1',capturedAt:new Date().toISOString(),reads},null,2)+'\n',{flag:'wx'});
console.log('Captured fixed aggregate queries and taxonomy identities at',path);
