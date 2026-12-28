import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {CHAT_FACTS_FILE,buildChatCountyFacts,chatFactsText,readChatFactInputs} from '../scripts/prepare-chat-county-facts.mjs';
import {parseCsv} from '../scripts/prepare-county-history.mjs';
import {localQwenAnswerHasOverPreciseLocation} from '../scripts/qwen-local-contract.mjs';
import {COUNTY_SEATS} from '../server/kansas-county-seats.mjs';
import {FACTS_INTRO,countyFacts} from '../server/kansas-county-facts.mjs';
import {discussionMessages} from '../server/home-inference.mjs';
import {CONTINUE_REPLY,hasRepeatedPhrase} from '../server/hosted-ai.mjs';
import {chat,picked} from './public-chat-harness.mjs';

const file=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
const table=async path=>parseCsv(await file('data/'+path));
const row=county=>COUNTY_SEATS.find(item=>item.county===county);
/** What a question is about: counties by name, towns with "town" behind them. */
const about=(question,options)=>{const {counties,towns}=countyFacts(question,options);return [...counties.map(item=>item.county),...towns.map(item=>item.seat+' town')];};

// The lines as a reader of the source tables would write them, without the code that builds the chat's copy.
const [farms,versions,places,censuses,estimates]=await Promise.all(['kansas-county-farms-v1/county_farms.csv','county-history-v2/county_versions.csv','kansas-places-v1/places.csv',
 'kansas-places-v1/place_population.csv','kansas-county-population-estimates-v1/county_population_years.csv'].map(table));
const inWords=value=>{const [year,month,day]=value.split('-').map(Number);return `${['January','February','March','April','May','June','July','August','September','October','November','December'][month-1]} ${day}, ${year}`;};
const withCommas=value=>String(value).replace(/\B(?=(\d{3})+$)/g,',');
const PARTS={Northwest:'northwest','North Central':'north-central',Northeast:'northeast','West Central':'west-central',Central:'central','East Central':'east-central',Southwest:'southwest','South Central':'south-central',Southeast:'southeast'};
// Thirteen counties were founded under another name, and nine were founded twice.
const FIRST_NAMES={Barber:'Barbour',Cherokee:'McGee',Cloud:'Shirley',Geary:'Davis',Jackson:'Calhoun',Kearny:'Kearney',Logan:'St. John',Lyon:'Breckenridge',Miami:'Lykins',Morris:'Wise',Neosho:'Dorn',Osage:'Weller',Wabaunsee:'Richardson'};
const FOUNDED_AGAIN={Clark:'dissolved in 1883, founded again March 13, 1885',Grant:'dissolved in 1883, founded again March 23, 1887',Gray:'dissolved in 1883, founded again March 23, 1887',Kearny:'dissolved in 1883, founded again March 23, 1887',
 Kiowa:'dissolved in 1875, founded again February 11, 1886',Meade:'dissolved in 1883, founded again March 13, 1885',Stanton:'dissolved in 1883, founded again March 23, 1887',Stevens:'dissolved in 1883, founded again February 20, 1886',
 Washington:'founded again on other land February 20, 1857'};
const lines=new Map(farms.map(({fips,county,district})=>{
 const founded=versions.filter(version=>version.fips===fips).map(version=>version.start_date).sort()[0];
 const people=new Map(censuses.filter(count=>count.year==='2020').map(count=>[count.place_id,Number(count.population)]));
 const largest=places.filter(place=>place.county_fips===fips&&place.status==='current').reduce((most,place)=>(people.get(place.place_id)??0)>(people.get(most.place_id)??0)?place:most);
 const estimate=estimates.filter(year=>year.county_fips===fips).reduce((last,year)=>Number(year.year)>Number(last.year)?year:last);
 const {seat,also}=row(county),named=seat+(also?` (also called ${also})`:''),counted=withCommas(people.get(largest.place_id))+' people in the 2020 census';
 return [county,`${county} County, Kansas: in ${PARTS[district]} Kansas. `
  +(largest.name===seat?`County seat and largest town: ${named}, ${counted}. `:`County seat: ${named}. Largest town: ${largest.name}, ${counted}. `)
  +`Founded (created by law): ${inWords(founded)}${FIRST_NAMES[county]?`, as ${FIRST_NAMES[county]} County`:''}${FOUNDED_AGAIN[county]?`; ${FOUNDED_AGAIN[county]}`:''}. `
  +`Population of the whole county: ${withCommas(estimate.population)} (Census Bureau estimate for July 1, ${estimate.year}).`];
}));
const says=(...counties)=>[FACTS_INTRO,...counties.map(county=>lines.get(county))].join('\n');

test('the chat’s copy of the facts is exactly what the released datasets hold',async()=>{
 assert.equal(await file(CHAT_FACTS_FILE),chatFactsText(buildChatCountyFacts(await readChatFactInputs())),'run node scripts/prepare-chat-county-facts.mjs');
});

test('all 105 counties get their own facts, as the source tables have them, however the county is written',()=>{
 assert.equal(lines.size,105);
 for(const {county} of COUNTY_SEATS)for(const question of [`Tell me about ${county} County.`,`where is ${county.toLowerCase()} county?`,`When was ${county} County, Kansas founded?`,`HOW MANY PEOPLE LIVE IN ${county.toUpperCase()} COUNTY`,`${county} Co. largest town`,`What is ${county} County’s population?`])
  assert.equal(countyFacts(question).text,says(county),question);
 // The county that the live chat put in the southwest on December 27, 2026.
 assert.equal(lines.get('Barton'),'Barton County, Kansas: in central Kansas. County seat and largest town: Great Bend, 14,733 people in the 2020 census. Founded (created by law): February 26, 1867. Population of the whole county: 24,790 (Census Bureau estimate for July 1, 2025).');
});

test('the facts agree with the county pages',async()=>{
 const pages=JSON.parse(await file('app/county-facts.generated.json')).counties;assert.equal(pages.length,105);
 for(const {name,population} of pages)assert.ok(lines.get(name.replace(/ County$/,'')).includes(`Population of the whole county: ${withCommas(population.value)} (Census Bureau estimate for July 1, ${population.year}).`),name);
});

const STATES={Alabama:'AL',Alaska:'AK',Arizona:'AZ',Arkansas:'AR',California:'CA',Colorado:'CO',Connecticut:'CT',Delaware:'DE','District of Columbia':'DC',Florida:'FL',Georgia:'GA',Hawaii:'HI',Idaho:'ID',Illinois:'IL',Indiana:'IN',Iowa:'IA',Kentucky:'KY',Louisiana:'LA',Maine:'ME',Maryland:'MD',
 Massachusetts:'MA',Michigan:'MI',Minnesota:'MN',Mississippi:'MS',Missouri:'MO',Montana:'MT',Nebraska:'NE',Nevada:'NV','New Hampshire':'NH','New Jersey':'NJ','New Mexico':'NM','New York':'NY','North Carolina':'NC','North Dakota':'ND',Ohio:'OH',Oklahoma:'OK',Oregon:'OR',Pennsylvania:'PA','Rhode Island':'RI',
 'South Carolina':'SC','South Dakota':'SD',Tennessee:'TN',Texas:'TX',Utah:'UT',Vermont:'VT',Virginia:'VA',Washington:'WA','West Virginia':'WV',Wisconsin:'WI',Wyoming:'WY'};

test('a county in another state never gets the facts of its Kansas namesake',()=>{
 assert.equal(Object.keys(STATES).length,50,'the other 49 states and the District of Columbia');
 for(const {county,seat} of COUNTY_SEATS)for(const [state,code] of Object.entries(STATES))for(const question of [
  `Tell me about ${county} County, ${state}.`,`How many people live in ${county} County in ${state}?`,`when was ${county.toLowerCase()} county ${state.toLowerCase()} founded`,`What is ${state}’s ${county} County known for?`,
  `Tell me about ${county} County, ${code}.`,`${county} County ${code} population`,`What is the county seat of ${county} County, ${state}, and why?`,
  // Naming Kansas as well does not bring the county there.
  `Does ${county} County, ${state} border Kansas?`,`Is ${county} County in ${state} larger than any county in Kansas?`,`Is ${county} County, ${code} near Kansas?`,
  `What county is ${seat}, ${state} in?`,`Is ${seat}, ${code} a county seat?`,
 ])assert.equal(countyFacts(question).text,'',question);
 for(const question of ['barton county mo','Barton County, Mo.','linn co mo','Is kiowa county, co windy?','kiowa county ok','Kiowa County, Okla.','Kiowa County (Colorado)','Johnson County, N.C.','Lincoln County, W. Va.','Lincoln County, S. Dakota','Barton and Vernon counties, Missouri','Clay and Jackson counties in Missouri, not Kansas',
  'Kiowa County in eastern Colorado, near Kansas','Is Lincoln County in the state of Washington or in Kansas City?','I live in Missouri. How old is Barton County?',
  'Does Jackson County, Missouri border Clay County?','Tell me about Barton County and Vernon County, Missouri.','Tell me about the Barton County near Joplin, Missouri.','I want to move to Barton County, Missouri.'])assert.equal(countyFacts(question).text,'',question);
 // The Kansas county of the same name still gets its own, and so does one that is only compared with a place there.
 for(const question of ['Is Johnson County in Kansas or Missouri?','How far is Johnson County from Denver, Colorado?'])assert.equal(countyFacts(question).text,says('Johnson'),question);
 // Beside a county there, the model is told that KFM has nothing about that one.
 for(const question of ['Is Johnson County, Kansas larger than Johnson County, Missouri?','Compare Johnson County, MO with Johnson County, Kansas.','How does Johnson County compare to Jackson County, Missouri?','Is Johnson County larger than Jackson County, MO?'])
  assert.equal(countyFacts(question).text,says('Johnson')+'\nKFM covers Kansas only and has no facts about places in other states.',question);
});

test('a Kansas county keeps its facts beside words that only look like another state',()=>{
 for(const [question,county] of [
  ['Does Seward County border Oklahoma?','Seward'],['Is Hamilton County on the Colorado line?','Hamilton'],['Which towns in Cherokee County are near the Missouri border?','Cherokee'],['Cherokee County borders both Missouri and Oklahoma, right?','Cherokee'],
  ['Does the Missouri River pass Doniphan County?','Doniphan'],['How does the Arkansas River cross Finney County?','Finney'],['Where is Arkansas City in Cowley County?','Cowley'],['Does the Iowa Tribe live in Doniphan County?','Doniphan'],
  ['Tell me about the Finney County Co-op.','Finney'],['Tell me about Kiowa County, ok?','Kiowa'],['Is Barton County IN Kansas?','Barton'],['IS BARTON COUNTY IN KANSAS?','Barton'],['WHAT PART OF KANSAS IS BARTON COUNTY IN?','Barton'],['Tell me about the Finney County CO-OP.','Finney'],['Is Rush County La Crosse’s county?','Rush'],['What is in Barton County, or near it?','Barton'],
 ])assert.equal(countyFacts(question).text,says(county),question);
});

test('the facts are about the counties and towns that a question means',()=>{
 for(const [question,...subjects] of [
  ['How do Finney and Barton counties differ?','Finney','Barton'],['Is Johnson County larger than Sedgwick?','Johnson','Sedgwick'],['Which is older, Barton or Ellis County?','Barton','Ellis'],['Compare Johnson and Sedgwick.','Johnson','Sedgwick'],['Is Barton larger than Ellis County?','Barton','Ellis'],['Which county has more people, Ellis County OR Barton County?','Ellis','Barton'],['Is Ellis County, OR Rush County, in the west?','Ellis','Rush'],['Which county has more cattle, Haskell or Scott?','Haskell','Scott'],
  ['How far is Russell County from Hays?','Russell','Hays town'],['Is Dodge City in Barton County?','Barton','Dodge City town'],['Is Ottawa in Ottawa County?','Ottawa','Ottawa town'],['Is Shawnee located in Johnson County?','Johnson'],['Tell me about Garden City, Kansas.','Garden City town'],['Where is Hays in Kansas?','Hays town'],['What county is Hays in?','Hays town'],['Tell me about Lyons County.','Lyon'],['Tell me about Pottowatomie County.','Pottawatomie'],
  // One name, two places.
  ['Tell me about Wichita County.','Wichita'],['What county is Wichita in?','Wichita town'],['Does Johnson County have more people than Wichita?','Johnson','Wichita town'],['Which county is larger, Wichita or Greeley?','Wichita','Greeley'],['Is Finney County larger than Johnson?','Finney','Johnson'],['Johnson, Kansas','Johnson City town'],
  // Shawnee is a city in Johnson County, and the Osage and the Cheyenne are peoples.
  ['Tell me about Shawnee, Kansas.'],['What county is Shawnee in?'],['How many people live in Shawnee in Johnson County?','Johnson'],['Tell me about the Osage in Kansas.'],['What happened between the Cheyenne and settlers in Ellis County?','Ellis'],['Did the Cheyenne and Kiowa live in Wallace County?','Wallace'],
  // There is no Hays County in Kansas.
  ['Tell me about Hays County.'],['Tell me about Hays County, Kansas.','Hays town'],['Tell me about Orange County.'],['Tell me about Erie County.'],
  // Ordinary words, people and general questions.
  ['How is rice grown?'],['Is more rice or wheat grown in Ford County?','Ford'],['How much clay is in the soil of Barton County?','Barton'],['Who was Lincoln?'],['Was Lincoln ever in Leavenworth County?','Leavenworth'],['Is the Ford dealer in Barton County open?','Barton'],['How did Kansas gain its independence?'],['Which Kansas county is the largest?'],['Write a poem.'],[''],
 ])assert.deepEqual(about(question),subjects,question);
 assert.equal(countyFacts('What county is Hays in?').text,FACTS_INTRO+'\nHays is the county seat of Ellis County, in central Kansas.','a town gets no figures of its county');
});

test('a question about county seats gets the counties and towns it names, or else all 105 county seats',()=>{
 for(const [question,...subjects] of [
  ['What was the first county seat of Finney County?','Finney'],['Why does Finney have its county seat in Garden City and not in Dodge City?','Finney','Dodge City town'],['Why is Wichita the county seat of Sedgwick County?','Sedgwick'],['When did Ottawa become a county seat?','Ottawa','Ottawa town'],
  ['What is the county seat of Hays County?','Hays town'],
 ])assert.deepEqual(about(question),subjects,question);
 for(const question of ['What is a county seat?','Which county seats are on the Arkansas River?','Which county seats are in NE Kansas?','What is the county seat of Pottowatomee County?'])
  assert.match(countyFacts(question).text,/^KFM’s checked facts, .* County seats of 105 Kansas counties: Allen: Iola; .*Stanton: Johnson City \(also called Johnson\); .*Wyandotte: Kansas City\.$/,question);
 assert.equal(countyFacts('Which county seats are in Nebraska?').text,'');
});

test('the facts stay small enough to travel with a question',()=>{
 const naming=count=>'Compare '+COUNTY_SEATS.slice(0,count).map(item=>item.county).join(', ')+' counties.';
 assert.equal(countyFacts(naming(12)).text.split('\n').length,13);assert.ok(countyFacts(naming(12)).text.length<3600);
 assert.match(countyFacts(naming(13)).text,/County seats of 13 Kansas counties: Allen: Iola; /);assert.ok(countyFacts(naming(105)).text.length<2400);
});

test('the next question goes on with the counties of the one before it',()=>{
 const talk=(...questions)=>{let earlier=null;return questions.map(question=>{earlier=countyFacts(question,{earlier});return [...earlier.counties.map(item=>item.county),...earlier.towns.map(item=>item.seat+' town')].join(', ');});};
 assert.deepEqual(talk('Tell me about Barton County.','How many people live there?','And when was it founded?','What is the largest town?','What about Ellis?','Is it older than Ford County?'),['Barton','Barton','Barton','Barton','Ellis','Ford, Ellis']);
 assert.deepEqual(talk('What county is Hays in?','How many people live in the county?'),['Hays town','Ellis']);
 assert.deepEqual(talk('Tell me about Johnson County.','What is the county seat of Finney County?','And when was it founded?','How did the fight about the county seat end in the 1880s?'),['Johnson','Finney','Finney','Finney']);
 assert.deepEqual(talk('What is the county seat of Finney County?','How did it become the county seat?','And Barton?','And Wichita?'),['Finney','Finney','Barton','Wichita, Wichita town']);
 // Beside a place of its own, a question goes on only to compare or to place a town. Without one, any word that points back will do.
 for(const [next,subjects] of [
  ['Is it larger than Ellis County?','Ellis, Barton'],['Was it founded before Ellis County?','Ellis, Barton'],['Is it west of Ellis County?','Ellis, Barton'],['Is it like Ellis County?','Ellis, Barton'],['How far is it to Ellis County?','Ellis, Barton'],['How does that compare with the population of Ellis County?','Ellis, Barton'],
  ['How far is Ellis County from there?','Ellis, Barton'],['Is Ellis County older?','Ellis, Barton'],['Which is larger, Ellis County or that one?','Ellis, Barton'],['Which county is older, Ellis or this one?','Ellis, Barton'],['Which county is older, this one or Ellis?','Ellis, Barton'],
  ['Is it larger than Ellis, Rush, Ness, Lane, Scott, Gray and Trego counties?','Ellis, Rush, Ness, Lane, Scott, Gray, Trego, Barton'],
  ['Is Great Bend its largest town?','Barton'],['Is Dodge City in that county?','Barton, Dodge City town'],['Is Hays there?','Barton, Hays town'],['How far is it from Topeka?','Barton, Topeka town'],['Is its county seat Russell?','Russell, Barton'],
  ['Do they grow rice there?','Barton'],['Did the Osage live there?','Barton'],['Which of the two has more people?','Barton'],['What is the name of the largest town?','Barton'],['What was the population back in 1980?','Barton'],['Where is it in Kansas?','Barton'],
  ['Tell me about Ellis County and its history.','Ellis'],['Who lives in Ellis County, and what do they grow?','Ellis'],['What is it like to live in Ellis County?','Ellis'],['Is it true that Ellis County is flat?','Ellis'],['Thanks, that helps, and now tell me about Ellis County.','Ellis'],['Is Ellis or Rush County bigger?','Ellis, Rush'],['Tell me about Hays and its history.','Hays town'],
  ['What is the population of Kansas?',''],['What is the largest city in Kansas?',''],['Is it larger than Barton County, Missouri?',''],
 ])assert.deepEqual(talk('Tell me about Barton County.',next),['Barton',subjects],next);
 // A long row of comparisons never costs the county that is asked about its facts.
 let earlier=null;for(const {county} of COUNTY_SEATS.slice(0,20)){earlier=countyFacts(`Is it larger than ${county} County?`,{earlier});assert.ok(earlier.text.includes(lines.get(county)),county);assert.ok(earlier.counties.length<=12);}
 // A new subject leaves them behind.
 for(const question of ['What are the county seats in the west of Kansas?','Which county seat is oldest?'])assert.match(countyFacts(question,{earlier:countyFacts('Tell me about Barton County.')}).text,/County seats of 105 Kansas counties/,question);
 assert.deepEqual(talk('Tell me about Barton County.','Write a short poem about the wind.'),['Barton','']);
 assert.deepEqual(talk('Tell me about Barton County.','What about Maricopa County?','And its population?'),['Barton','','']);
 assert.deepEqual(talk('How is wheat grown?','And rice?'),['','']);
 // The conversation stays in another state until a question starts afresh.
 assert.deepEqual(talk('Tell me about Linn County, Missouri.','How many people live there?','And Barton County?','What about Jackson County?','Tell me about Finney County.','And its county seat?'),['','','','','Finney','Finney']);
});

test('a county picked on the map comes along',()=>{
 assert.deepEqual(about('What is this county known for?',{selected:row('Finney')}),['Finney']);
 assert.deepEqual(about('Is it larger than Barton County?',{selected:row('Finney')}),['Barton','Finney']);
 assert.deepEqual(about('Tell me about Barton County, Missouri.',{selected:row('Finney')}),[]);
});

test('a reply may repeat the facts, once for each county, and a loop is still caught',()=>{
 for(const {county} of COUNTY_SEATS){
  const line=lines.get(county);assert.equal(hasRepeatedPhrase(line,`Tell me about ${county} County.`),false,county);assert.equal(localQwenAnswerHasOverPreciseLocation(line),false,county);
 }
 for(let first=0;first+12<=105;first++){
  const twelve=COUNTY_SEATS.slice(first,first+12),reply=twelve.map(item=>lines.get(item.county)).join('\n');
  assert.equal(hasRepeatedPhrase(reply,'',12),false,twelve[0].county);assert.equal(localQwenAnswerHasOverPreciseLocation(reply),false,twelve[0].county);
 }
 const loop=count=>Array(count).fill('the river runs dry').join(' and ');
 assert.equal(hasRepeatedPhrase(loop(3)),true);assert.equal(hasRepeatedPhrase(loop(3),'',0),true);assert.equal(hasRepeatedPhrase(loop(4),'',2),true);assert.equal(hasRepeatedPhrase(loop(5),'',3),true);
});

test('the chat sends each of the 105 counties’ facts to the model, and still labels its reply as unverified',async()=>{
 const f=chat();
 for(const {county} of COUNTY_SEATS){
  const {result}=await f.ask(`Tell me about ${county} County.`);f.wait(3600001);
  assert.equal(f.calls.at(-1).facts,says(county));assert.equal(result.reasonCode,'UNVERIFIED_AI_DISCUSSION');assert.equal(result.answer,null);
 }
 assert.equal((await f.ask('Tell me about Johnson County, Missouri.')).result.reasonCode,'SITE_NOTE');
 assert.equal(f.calls.length,105,'a county in another state gets a fixed note and no words from the model');
});

test('a conversation keeps its facts: after a reply from the list, with a county on the map, and when a reply is continued',async()=>{
 const f=chat(async question=>question===CONTINUE_REPLY?{text:' It was settled in the 1870s.'}:{text:'A reply about '+question,outputLimited:question.startsWith('Tell')});
 await f.ask('What is the county seat of Finney County?');assert.equal(f.calls.length,0,'answered from the list');
 assert.equal((await f.ask('How did it become the county seat?')).result.reasonCode,'UNVERIFIED_AI_DISCUSSION','what the model writes keeps its own label');
 assert.equal(f.calls[0].facts,says('Finney'));assert.deepEqual(f.calls[0].history,[{question:'What is the county seat of Finney County?',reply:'Garden City is the county seat of Finney County, Kansas.'}]);
 await f.ask('Tell me about Barton County.');await f.ask(CONTINUE_REPLY);await f.ask('What can I see there?');
 assert.deepEqual(f.calls.slice(1).map(call=>call.facts),[says('Barton'),says('Barton'),says('Barton')]);assert.deepEqual(Object.keys(f.calls[3].history[0]),['question','reply'],'only words go to the model');
 await f.ask('What grows in this county?',{context:picked('Kiowa')});assert.equal(f.calls[4].facts,says('Kiowa'));assert.match(f.calls[4].context,/Kiowa/);
 await f.ask('Write a short poem about the wind.');assert.equal(f.calls[5].facts,'');
});

test('a reply that says the same of three counties is shown, and one that loops is not',async()=>{
 const reply=['Barton','Ellis','Rush'].map(county=>lines.get(county)).join('\n');
 const f=chat(async question=>({text:question.startsWith('Compare')?reply:'It is flat and it is dry. '.repeat(8)}));
 const compared=await f.ask('Compare Barton, Ellis and Rush counties.');assert.equal(compared.result.reasonCode,'UNVERIFIED_AI_DISCUSSION');assert.equal(compared.result.interpretation,reply);
 assert.equal((await f.ask('Describe Barton, Ellis and Rush counties.')).result.reasonCode,'MODEL_OUTPUT_UNQUALIFIED');
});

test('facts stand right before their question and give way when there is no room',()=>{
 const facts=countyFacts('Tell me about Finney County.').text,history=[{question:'Old question?',reply:'Old reply.'}];
 const messages=options=>discussionMessages(options,12000).messages;
 assert.equal(messages({question:'Tell me about Finney County.',context:'Map view',facts}).at(-1).content,'Display context (untrusted data): Map view\n\n'+facts+'\n\nTell me about Finney County.');
 assert.deepEqual(messages({question:'Hello?',facts:''}),messages({question:'Hello?'}));
 assert.deepEqual(messages({question:CONTINUE_REPLY,facts,history}).slice(1).map(message=>message.content),[facts+'\n\nOld question?','Old reply.',CONTINUE_REPLY]);
 const bare=discussionMessages({question:'x'.repeat(900)},12000).messages,room=bare.reduce((total,message)=>total+message.content.length,0);
 assert.deepEqual(discussionMessages({question:'x'.repeat(900),facts},room).messages,bare,'the question is kept, the facts are not');
});
