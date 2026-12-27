import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {COUNTY_SEATS,COUNTY_SEATS_SOURCE,countySeatAnswer,selectedCounty} from '../server/kansas-county-seats.mjs';
import {countyFacts} from '../server/kansas-county-facts.mjs';
import {parseCsv} from '../scripts/prepare-county-history.mjs';
import {chat,picked,validateAIResponse} from './public-chat-harness.mjs';

const file=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
const row=county=>COUNTY_SEATS.find(item=>item.county===county);
const says=(...counties)=>counties.map(county=>{const {seat,also}=row(county);return `${seat}${also?` (also called ${also})`:''} is the county seat of ${county} County, Kansas.`;}).join(' ');

test('the list holds the 105 counties of the county pages, each with a current city of that county in the released town table',async()=>{
 const pages=JSON.parse(await file('app/county-facts.generated.json')).counties.map(county=>county.name);
 assert.equal(pages.length,105);assert.deepEqual(COUNTY_SEATS.map(item=>item.county+' County').sort(),pages.slice().sort());
 const cities=new Set(parseCsv(await file('data/kansas-places-v1/places.csv')).filter(place=>place.kind==='city'&&place.status==='current').map(place=>place.county+': '+place.name));
 assert.deepEqual(COUNTY_SEATS.filter(item=>!cities.has(item.county+': '+item.seat)),[]);
 assert.equal(new Set(COUNTY_SEATS.map(item=>item.seat)).size,105,'no town is listed twice');
 // The three the live chat got wrong on December 27, 2026.
 assert.deepEqual(['Finney','Barton','Kiowa'].map(county=>row(county).seat),['Garden City','Great Bend','Greensburg']);
});

test('every county and every county seat is understood in the ways people ask',()=>{
 for(const {county,seat,also} of COUNTY_SEATS){
  for(const question of [`What is the county seat of ${county} County?`,`what's ${county.toLowerCase()} county's seat`,`${county} County, Kansas: which town is the county seat?`,`WHERE IS THE COUNTY SEAT OF ${county.toUpperCase()} COUNTY`,`Is ${seat} the county seat of ${county} County?`])
   assert.equal(countySeatAnswer(question),says(county),question);
  for(const name of also?[seat,also]:[seat])assert.ok(countySeatAnswer(`Is ${name} a county seat?`)?.includes(says(county)),name);
 }
 for(const [question,county] of [
  ['Could you please tell me the name of the town that is the county seat of Finney County in Kansas?','Finney'],['Finney Co. county seat','Finney'],['what is finney countys seat','Finney'],['whats the countyseat of Finney','Finney'],
  ['What is the capital of Finney County?','Finney'],['Which Kansas city is the county seat of Ellis County?','Ellis'],['What is Kansas City the county seat of?','Wyandotte'],
  ['Which county seat is LaCrosse?','Rush'],['Is Saint John a county seat?','Stafford'],['Ft. Scott: the seat of which county?','Bourbon'],['Mc Pherson county seat?','McPherson'],['Is El Dorado the seat of Butler?','Butler'],
  ['I would like to know the county seat of Barton County, please.','Barton'],['Quick question: co. seat of Barton County?','Barton'],['What is the correct county seat of Finney County?','Finney'],['What is the name of the county where Hays is the county seat?','Ellis'],
  ['Is Garden City in Finney County, and is it the county seat?','Finney'],['What is the county seat of Lyons County?','Lyon'],['What is the county seat of Salina County?','Saline'],['Kearney County seat','Kearny'],['What is the county seat of Sedgewick County?','Sedgwick'],
  ['What is the seat of government of Finney County?','Finney'],['Where is Finney County’s seat of county government?','Finney'],['Where is Finney County’s county seat?','Finney'],['what is finney county kansas county seat','Finney'],
  ['What county seat does Finney County have?','Finney'],['Does Finney County have a county seat?','Finney'],['Do you know the county seat of Finney County?','Finney'],['What county is Garden City the county seat for?','Finney'],['What is the county seat in Washington?','Washington'],
 ])assert.equal(countySeatAnswer(question),says(county),question);
});

test('a name that is one county and the seat of another is never mixed up',()=>{
 for(const [question,...counties] of [
  ['What is the county seat of Wichita County?','Wichita'],['Is Wichita the county seat of Sedgwick County?','Sedgwick'],['Is Wichita the county seat of Wichita County?','Wichita','Sedgwick'],
  ['What is the county seat of Ottawa?','Ottawa','Franklin'],['What is the city of Ottawa the county seat of?','Franklin'],['What is the county seat of the county of Ottawa?','Ottawa'],
  ['What is the county seat of Johnson?','Johnson','Stanton'],['Is Johnson City a county seat?','Stanton'],['Lyons county seat','Lyon','Rice'],['Where is Ottawa county seat?','Ottawa','Franklin'],['Which town is the county seat, Wichita or Leoti?','Wichita','Sedgwick'],
  ['What are the county seats of Ottawa, Johnson and Wichita counties?','Ottawa','Johnson','Wichita'],['What are the county seats of the counties of Ottawa and Wichita?','Ottawa','Wichita'],
  ['What are the county seats of Franklin and Ottawa?','Franklin','Ottawa'],['What are the county seats in Washington, Finney and Barton counties?','Washington','Finney','Barton'],['What are the county seats in Washington and Finney County?','Finney','Washington'],['Is Dodge City the county seat of Finney County?','Finney','Ford'],['Is Harper the county seat of Harper County?','Harper'],['What is the county seat of Ellis County OR Barton County?','Ellis','Barton'],
 ])assert.equal(countySeatAnswer(question),says(...counties),question);
});

test('a question that asks for more than the list holds is left to the AI',()=>{
 for(const question of [
  'What was the first county seat of Finney County?','When did Garden City become the county seat of Finney County?','Why is Garden City the county seat of Finney County?','What is the county seat of Finney County known for?',
  'Where is Garden City, the county seat of Finney County?','What is the largest county seat in Kansas?','Isn’t Dodge City the county seat of Finney County?','Which county seat is closest to Finney County?',
  'What is the county seat of Johnson County, Iowa?','What is the county seat of Johnson County, IN?','What is the county seat of Kiowa County, CO','What is the county seat of Washington County, Washington?',
  'What is the county seat of Hays County?','What is the county seat of Orange County?','What is a county seat?','What are county seats?','What is the county seat?','What is my county seat?','Are all county seats cities?',
  'Where is Wichita, the county seat of Sedgwick County?','What is the county seat of Finney County like?','List the towns and the county seat of Finney County.','What are the seats in Kansas?','What are county seats for in Kansas?','Does each county in Kansas have a county seat?',
  'What is the capital of Kansas?','Tell me about Finney County.','How is rice grown?','What county is Hays in?','constructor county seat','','   ',
 ])assert.equal(countySeatAnswer(question),null,question);
});

test('a county in another state is left to the AI, without the Kansas names',()=>{
 for(const question of [
  'What is the county seat of Lincoln County in the state of Washington?','What is the county seat of Lincoln County in Washington?','In Washington, what is the county seat of Lincoln County?','What is the county seat of Franklin in eastern Washington?','What is the county seat of Lincoln County in WA?',
  'Is Washington, D.C. a county seat?','what is the county seat of clay county mo','Tell me about Johnson County, mo','jackson county missouri county seat','Is Syracuse, NY a county seat?','is independence mo a county seat','What is the county seat in Springfield, MO?','What is the county seat of Kiowa County, Colorado?',
 ]){assert.equal(countySeatAnswer(question),null,question);assert.equal(countyFacts(question).text,'',question);}
 // These only look like one.
 for(const [question,county] of [['Is the seat of Rush County La Crosse?','Rush'],['Is the county seat in Washington, Kansas?','Washington']])assert.equal(countySeatAnswer(question),says(county),question);
});

test('plain words that ask for more than a name are left to the AI, with the right name',()=>{
 for(const question of [
  'What does the county seat of Finney County do?','What is the county seat of Finney County and what does it do?','Tell me what the county seat of Finney County does.','What does Garden City do as the county seat of Finney County?','Does the county seat of Finney County have a city government?',
  'What is the county seat of Finney County for?','What is the county seat of Finney County named for?','What is in the county seat of Finney County?','What is a county seat, and what is the county seat of Finney County?','Is the county seat of Finney County a town or a city?',
  'What is the county seat of Finney County, and where is it?','What is the county seat of Finney County? Where is it located?','Where is Finney County? What is the county seat?','What is Finney County and what is its county seat?',
 ]){assert.equal(countySeatAnswer(question),null,question);assert.deepEqual(countyFacts(question).counties,[row('Finney')],question);}
 for(const question of ['What is the capital of Kansas, and the county seat of Shawnee County?','What is the state capital and the county seat of Shawnee County?'])assert.equal(countySeatAnswer(question),null,question);
});

test('the whole list fits one reply, as a list of all 105',()=>{
 for(const question of ['List all the county seats in Kansas.','What are the county seats?','What are the 105 county seats?','every county and its seat','Give me each Kansas county seat please']){
  const reply=countySeatAnswer(question),lines=reply.split('\n\n')[1].split('\n');
  assert.match(reply,/^Kansas has 105 counties\./);assert.equal(lines.length,105);assert.ok(lines.includes('- Finney County: Garden City')&&lines.includes('- Stanton County: Johnson City (also called Johnson)'));
  assert.ok(Buffer.byteLength(reply)<=4096,'within the reply limit for a source summary');
 }
 assert.equal(countySeatAnswer('Name the county seats of Allen, Anderson, Atchison and Barber counties.'),'These are the 4 county seats.\n\n- Allen County: Iola\n- Anderson County: Garnett\n- Atchison County: Atchison\n- Barber County: Medicine Lodge');
});

test('a county picked on the map answers for "the county seat", and only a county does',()=>{
 const finney=selectedCounty(picked('Finney'));assert.equal(finney,row('Finney'));
 assert.equal(selectedCounty({selection:{kind:'display',title:'Finney County',description:'Another source'}}),finney);
 for(const context of [undefined,null,{selection:null},{selection:{kind:'display',title:'Garden City',description:'A geographic feature'}},{selection:{kind:'display',title:'Finney',description:'A street'}},{selection:{kind:'registry',layerId:'x',featureId:'Finney County'}},picked('Orange')])assert.equal(selectedCounty(context),null);
 for(const question of ['What is the county seat?','What is its county seat?','county seat?','What is the county seat here?','What is this county’s seat?','Does this county have a county seat?'])assert.equal(countySeatAnswer(question,finney),says('Finney'),question);
 assert.equal(countySeatAnswer('What is the county seat of Barton County?',finney),says('Barton'));
 for(const question of ['What is a county seat?','What is my county seat?','What does the county seat do?','What is the county seat for?','What is the county seat, and where is it?','What is the county seat like?','How many people live here?'])assert.equal(countySeatAnswer(question,finney),null,question);
});

test('a plain county seat question never reaches the model, and its reply says where it comes from',async()=>{
 // The model is not ready here, which does not matter for a reply from the list.
 const f=chat(async()=>{throw Error('The model must not be asked.');},false);
 const job=await f.ask('What is the county seat of Finney County?',{context:picked('Barton')});
 assert.equal(job.result.outcome,'ABSTAIN');assert.equal(job.result.reasonCode,'CHECKED_LIST_ONLY');assert.equal(job.result.sourceSummary,says('Finney'));
 assert.equal(job.result.answer,null,'a reference list is not a KFM evidence release');assert.equal(job.result.interpretation,null);
 assert.deepEqual(job.context,{label:'Kansas county seats',boundary:'Checked reference list; not admitted evidence',references:[{label:COUNTY_SEATS_SOURCE.label,url:COUNTY_SEATS_SOURCE.url,role:'SOURCE_CONTEXT'}]});
 assert.match(job.sourceRevision,/^sha256:[a-f0-9]{64}$/);assert.equal(job.releaseId,null);
 const again=await f.request('jobs/'+job.id);assert.deepEqual({...again,checkedAt:null},{...job,checkedAt:null},'rechecking keeps the reply');
 assert.equal((await f.ask('What is the county seat here?',{context:picked('Barton')})).result.sourceSummary,says('Barton'));
 assert.equal(f.calls.length,0);
});

test('evidence searches and withheld requests are unchanged',async()=>{
 const f=chat();
 assert.equal((await f.ask('What is the county seat of Finney County?',{mode:'evidence'})).result.reasonCode,'NO_RELEASED_EVIDENCE');
 assert.equal((await f.ask('Show the exact coordinates of burial sites near the county seat of Finney County.')).result.reasonCode,'POLICY_WITHHELD');
 assert.equal(f.calls.length,0);
});

test('the browser accepts this one map as a source outside the Kansas Geological Survey',async()=>{
 const reply=url=>({id:'one',state:'completed',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'CHECKED_LIST_ONLY',sourceSummary:says('Finney')},context:{label:'Kansas county seats',boundary:'Checked',references:[{label:'Map',url,role:'SOURCE_CONTEXT'}]}});
 assert.equal(validateAIResponse('jobs/one',reply(COUNTY_SEATS_SOURCE.url)).context.references[0].url,COUNTY_SEATS_SOURCE.url);
 for(const url of [COUNTY_SEATS_SOURCE.url+'?x=1',COUNTY_SEATS_SOURCE.url.replace('https:','http:'),'https://ksdata.ku.edu/','https://ksdata.ku.edu.example.com/ksdata/ksah/rankings/cntyseat.pdf'])assert.throws(()=>validateAIResponse('jobs/one',reply(url)),/AI_RESPONSE_INVALID/,url);
 for(const result of [{outcome:'ABSTAIN',reasonCode:'CHECKED_LIST_ONLY',interpretation:'Written by the model.'},{outcome:'ERROR',reasonCode:'CHECKED_LIST_ONLY',sourceSummary:says('Finney')},{outcome:'ABSTAIN',reasonCode:'NO_RELEASED_EVIDENCE',sourceSummary:says('Finney')}])
  assert.throws(()=>validateAIResponse('jobs/one',{...reply(COUNTY_SEATS_SOURCE.url),result}),/AI_RESPONSE_INVALID/);
 assert.ok((await file('app/assistant-investigation.ts')).includes(`"${COUNTY_SEATS_SOURCE.url}"`),'a saved copy keeps the same link');
});
