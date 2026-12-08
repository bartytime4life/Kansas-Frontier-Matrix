// An additive tool lens derived only from the two retained, verified snapshots.
// This is not a live refresh or admission of a new dataset.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import manifest from '../app/labs/soil-profile/snapshot-manifest.json' with {type:'json'};
import {validateSoilSnapshot,soilPairReceipt} from '../app/labs/soil-profile/soil-model.mjs';
import {soilPairGuideReport} from '../app/labs/guided-report-model.mjs';

export function buildSoilPairPreview(){
 const descriptors=['53974','03067'].map(id=>manifest.stations.find(d=>d.id===id));
 const snapshots=descriptors.map(d=>{
  const bytes=readFileSync(new URL('../public'+d.url,import.meta.url));
  if(bytes.length!==d.bytes||createHash('sha256').update(bytes).digest('hex')!==d.sha256)throw Error('Soil tool source fingerprint mismatch.');
  return validateSoilSnapshot(JSON.parse(bytes),d);
 });
 const selection={station:descriptors[0].id,year:2025,month:0,depth:20,variable:'moisture',date:'2025-07-15',compare:true};
 const r=soilPairReceipt(snapshots[0],descriptors[0],snapshots[1],descriptors[1],selection,manifest.citation);
 const a=soilPairGuideReport(snapshots[0],descriptors[0],snapshots[1],descriptors[1],manifest.citation,selection);
 const retainedAt=[r.primary.original.capturedAt,r.other.original.capturedAt].sort().at(-1);
 return [{id:'soil-station-pairs',label:'How do two soil stations differ?',detail:`Manhattan minus Oakley · 20 cm moisture · 2025 · ${r.pairedDays}/${r.expectedDays} paired dates · retained ${retainedAt.slice(0,10)}`,
  search:'soil moisture temperature Manhattan Oakley NOAA USCRN paired depth comparison',href:a.labUrl,preview:a.chart,scope:a.scope,retainedAt,sourceHashes:a.sourceHashes}];
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const target=new URL('../app/labs/soil-profile/paired-study-preview.json',import.meta.url),output=JSON.stringify(buildSoilPairPreview(),null,2)+'\n';
 if(process.argv.includes('--check')){if(readFileSync(target,'utf8')!==output)throw Error('Soil tool figure is out of date.');}else writeFileSync(target,output);
 console.log('Verified paired soil preview from two retained station snapshots.');
}
