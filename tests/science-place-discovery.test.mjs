import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { nativeScienceDirectory, filterScienceDirectory, searchScienceDirectory, directoryPlacePath } from '../app/science/science-directory.mjs';
const manifests=Object.fromEntries(await Promise.all(Object.entries({climate:'heat-and-rain',drought:'county-drought',soil:'soil-profile',air:'daily-air-quality',sunlight:'sunlight-and-sky'}).map(async([key,folder])=>[key,JSON.parse(await readFile(`app/labs/${folder}/snapshot-manifest.json`,'utf8'))])));
const entries=nativeScienceDirectory(manifests);
const entry=id=>entries.find(item=>item.id===id);
const params=path=>new URL(path,'https://example.test').searchParams;
for(const [query,id] of [['Wichita rain','weather'],['Finney drought','drought'],['Oakley moisture','soil'],['Shawnee AQI','air'],['Topeka solar','sunlight'],['Sedgwick comparison','comparison']]){
 test(`covered-place discovery finds ${id} from ${query}`,()=>{
  assert.ok(filterScienceDirectory(entries,query,'').some(entry=>entry.id===id));
 });
}

test('search keeps actual supports distinct and does not infer nearby or similarly named coverage',()=>{
 assert.equal(filterScienceDirectory(entries,'Finney AQI','').some(e=>e.id==='air'),false);
 assert.equal(filterScienceDirectory(entries,'Topeka soil','').some(e=>e.id==='soil'),false);
 assert.equal(filterScienceDirectory(entries,'Sedgwick station','').some(e=>e.id==='weather'),false);
 const local=searchScienceDirectory(entries,'Wichita','');
 assert.deepEqual(local.find(r=>r.entry.id==='drought').matchedPlaces.map(p=>[p.id,p.name]),[['20203','Wichita County']]);
 assert.deepEqual(local.find(r=>r.entry.id==='comparison').matchedPlaces.map(p=>p.id),['wichita']);
 assert.equal(searchScienceDirectory(entries,'county','').find(r=>r.entry.id==='drought').matchedPlaces.length,0);
 assert.equal(searchScienceDirectory(entries,'Wichita Dodge','').find(r=>r.entry.id==='weather').matchedPlaces.length,0,'two different sites cannot silently choose a single place');
});

test('all offered places come from the actual manifests or complete existing comparison associations',()=>{
 for(const [id,records] of [['weather',manifests.climate.stations],['drought',manifests.drought.counties],['soil',manifests.soil.stations],['air',manifests.air.counties],['sunlight',manifests.sunlight.points]]){
  assert.deepEqual(entry(id).places.map(({id,name})=>({id,name})),records.map(({id,name})=>({id,name})));
  for(const place of entry(id).places)assert.deepEqual(Object.keys(place).sort(),['id','kind','name']);
 }
 const incomplete=structuredClone(manifests);incomplete.air.counties=incomplete.air.counties.filter(c=>c.id!=='20173');
 assert.equal(nativeScienceDirectory(incomplete).find(e=>e.id==='comparison').places.some(p=>p.id==='wichita'),false);
 assert.equal(entry('soil').places.find(p=>p.id==='03067').name,'Oakley 19 SSW');
});

test('explicit place links retain supported time and measurement controls and do not propagate query text',()=>{
 const context='/labs/heat-and-rain?station=USW00013996&year=2024&month=2&date=2024-02-29&units=imperial&heat=35&wet=1&view=rain&event=wet&eventDays=3';
 const same=params(directoryPlacePath(entry('weather'),'USW00003928',null,context));
 assert.equal(same.get('station'),'USW00003928');assert.equal(same.get('date'),'2024-02-29');assert.equal(same.get('units'),'imperial');assert.equal(same.get('eventDays'),'3');
 const air=params(directoryPlacePath(entry('air'),'20091',2024,context));assert.equal(air.get('county'),'20091');assert.equal(air.get('date'),'2024-02-29');assert.equal(air.has('units'),false);
 const other=params(directoryPlacePath(entry('weather'),'USW00003928',2025,context));assert.equal(other.get('year'),'2025');assert.equal(other.has('date'),false);
 const drought=params(directoryPlacePath(entry('drought'),'20177',null,'/labs/county-drought?county=20173&compare=20177&from=2021&to=2024&date=2024-02-27&threshold=42.25&level=3'));
 assert.equal(drought.get('county'),'20177');assert.equal(drought.has('compare'),false);assert.equal(drought.get('threshold'),'42.25');assert.equal(drought.get('from'),'2021');assert.equal(drought.get('to'),'2024');
 assert.equal(params(directoryPlacePath(entry('air'),'20173',null)).has('year'),false,'the AQI native default is not replaced by a guessed year');
 for(const [e,id,year,context] of [[entry('soil'),'topeka',2024,''],[entry('weather'),'USW00003928','2024',''],[{...entry('weather'),href:'/labs/soil-profile'},'USW00003928',null,''],[{...entry('air'),places:[{id:'20055',name:'Not covered'}]},'20055',2024,''],[{id:'notebook',native:false,places:[]},'anything',2024,'']])assert.throws(()=>directoryPlacePath(e,id,year,context));
 const safe=directoryPlacePath(entry('air'),'20173',2024,'/labs/heat-and-rain?notes=PRIVATE');assert.doesNotMatch(safe,/PRIVATE|notes|context|query/);
});

test('all 128 listed targets for all six years consume exact place IDs in the real native readers',async t=>{
 const {componentHarness}=await import('./component-harness.mjs'),{dirname,resolve}=await import('node:path'),{pathToFileURL}=await import('node:url');
 const definitions=[['weather','heat-and-rain','climateSelection','station'],['drought','county-drought','droughtSelection','countyId'],['soil','soil-profile','soilSelection','station'],['air','daily-air-quality','airSelection','county'],['sunlight','sunlight-and-sky','sunlightSelection','primary']];
 let checked=0;
 for(const [id,folder,reader,key] of definitions){
  const file=`app/labs/${folder}/${folder}.jsx`,imports={};
  for(const [,name] of (await readFile(file,'utf8')).matchAll(/^import\s+[^;]+?\s+from\s+['"]([^'"]+)['"];?/gm)){
   if(name==='react')continue;imports[name]=name.endsWith('.mjs')?await import(pathToFileURL(resolve(dirname(file),name)).href):{default:{}};
  }
  const h=await componentHarness(file,imports,{URLSearchParams});t.after(()=>h.dispose());const manifest=JSON.parse(await readFile(`app/labs/${folder}/snapshot-manifest.json`,'utf8'));
  for(const place of entry(id).places)for(const year of [2020,2021,2022,2023,2024,2025]){
   const path=directoryPlacePath(entry(id),place.id,year),actual=h.exports[reader](manifest,new URL(path,'https://example.test').search);
   assert.equal(actual[key],place.id);if(id==='drought')assert.notEqual(actual.countyId,actual.compareId);assert.equal(actual.year??actual.toYear,year);assert.doesNotMatch(path,/notes|context|lat|lon/);checked++;
  }
 }
 const {comparisonSelection}=await import('../app/science/compare/comparison-selection.mjs');
 for(const place of entry('comparison').places)for(const year of [2020,2021,2022,2023,2024,2025]){
  const actual=comparisonSelection(new URL(directoryPlacePath(entry('comparison'),place.id,year),'https://example.test').search);assert.equal(actual.place,place.id);assert.equal(actual.year,year);assert.notEqual(actual.year,actual.compareYear);checked++;
 }
 assert.equal(checked,768);
});

test('directory return URLs retain only one validated public place and clear it with the filters',async()=>{
 const {readDirectoryPlace,readDirectorySelection,directoryLocation}=await import('../app/science/science-directory.mjs');
 const location=directoryLocation('?retained=1','#find-a-lab',{query:'NOAA',topic:'',year:'2024',context:'',place:'soil:03067'});
 assert.deepEqual(readDirectorySelection(new URL(location,'https://example.test').search,[]),{query:'NOAA',topic:'',year:'2024',place:'soil:03067'});
 assert.deepEqual(readDirectoryPlace('soil:03067'),{toolId:'soil',id:'03067'});
 for(const value of ['air:20055','soil:topeka','comparison:lawrence','weather:PRIVATE','unknown:20001','soil:03067&notes=PRIVATE','https://evil.test'])assert.equal(readDirectoryPlace(value),null,value);
 assert.equal(readDirectorySelection('?place=soil:03067&place=soil:53974',[]).place,undefined);
 assert.equal(new URL(directoryLocation('?place=soil:03067&retained=1','',{query:'',topic:'',year:'',context:'',place:''}),'https://example.test').searchParams.has('place'),false);
 assert.equal(new URL(location,'https://example.test').searchParams.get('retained'),'1');
});

test('covered-place indexing retains case, accent, prefix and topic behavior without substring matches',()=>{
 assert.ok(filterScienceDirectory(entries,'FÍÑÑEY dro','Water & land').some(e=>e.id==='drought'));
 assert.equal(filterScienceDirectory(entries,'Finney drought','Air & sunlight').length,0);
 assert.deepEqual(filterScienceDirectory([{id:'rain',label:'Rainfall'},{id:'grain',label:'Grain'},{id:'terrain',label:'Terrain'}],'rain','').map(e=>e.id),['rain']);
 assert.ok(filterScienceDirectory(entries,'03067','').some(e=>e.id==='soil'));
});
