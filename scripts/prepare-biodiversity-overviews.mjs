// Input is an aggregate-only public capture outside the repository. No source
// admission, occurrence-row acquisition or publication happens in this step.
import {readFileSync,writeFileSync} from 'node:fs';
import {expandBiodiversityOverviews} from './lib/biodiversity-overviews.mjs';
const path=process.argv[2];
if(!path)throw Error('Supply the bounded GBIF capture JSON path.');
const output=new URL('../app/labs/source-overviews.json',import.meta.url);
const result=expandBiodiversityOverviews(JSON.parse(readFileSync(output,'utf8')),JSON.parse(readFileSync(path,'utf8')));
writeFileSync(output,JSON.stringify(result,null,2)+'\n');
console.log('Retained three verified GBIF class aggregates; other source contexts are unchanged.');
