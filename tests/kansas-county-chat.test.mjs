// Whole conversations through the public chat's own request handler: what the website's tables answer, what gets a fixed
// note, and what goes to the AI with checked facts. tests/kansas-county-comparisons.test.mjs checks the figures.
import test from 'node:test';
import assert from 'node:assert/strict';
import {CONTINUE_REPLY} from '../server/hosted-ai.mjs';
import {chat,picked} from './public-chat-harness.mjs';

const LOOKED_UP='CHECKED_LIST_ONLY',NOTE='SITE_NOTE',FROM_AI='UNVERIFIED_AI_DISCUSSION';
/** Asks one question after the other in one conversation, a minute apart. Each expectation is a kind of reply and words in it. */
async function talk(turns,{map,discuss}={}){
 const f=chat(discuss),results=[];
 for(const [question,reason,...words] of turns){
  const job=await f.ask(question,map?{context:picked(map)}:{});f.wait(60000);results.push(job);
  const text=job.result.sourceSummary??job.result.interpretation??'';
  assert.equal(job.result.reasonCode,reason,`${question} → ${text}`);
  for(const part of words)assert.ok(text.includes(part),`${question} → ${part} is missing in: ${text}`);
 }
 assert.equal(f.calls.length,turns.filter(([,reason])=>reason===FROM_AI).length,'only what the tables do not answer goes to the AI');
 return {results,calls:f.calls};
}
const titles=job=>(job.result.checkedFacts??[]).map(card=>card.title);

test('the question that was answered wrong: which county grows the most wheat, and what a visitor asks next',async()=>{
 const {results,calls}=await talk([
  ['Which county grows the most wheat?',LOOKED_UP,'Sumner County','12,358,000 bushels','2025','71 of the 105'],
  ['And corn?',LOOKED_UP,'Thomas County','30,391,000 bushels'],
  ['Which one grows the least?',LOOKED_UP,'Chautauqua County grew the least corn in 2025'],
  ['And in 1990?',LOOKED_UP,'the least corn in 1990'],
  ['What about Reno County?',LOOKED_UP,'Reno County','1990','corn'],
  ['How many people live there?',LOOKED_UP,'Reno County','people'],
  ['What is its county seat?',LOOKED_UP,'Hutchinson'],
  ['What do people do there?',FROM_AI],
 ]);
 const [first]=results;
 assert.equal(first.result.answer,null,'a looked-up answer is no admitted evidence');assert.equal(first.result.interpretation,null);
 assert.deepEqual(first.context.references.map(({url,role})=>[url,role]),['/counties?by=wheat#county-atlas','/counties/sumner#county-crops','/datasets#dataset-crops'].map(url=>[url,'SITE_PAGE']));
 assert.equal(first.result.checkedFacts,undefined,'the answer itself is the checked fact');
 assert.match(calls[0].facts,/Reno County/);assert.deepEqual(titles(results.at(-1)),['Reno County']);
});

test('a follow-up goes on from the question before it',async()=>{
 await talk([
  ['Which county grows the least corn?',LOOKED_UP,'Chautauqua County','corn'],
  ['Which one grows the most?',LOOKED_UP,'Thomas County grew the most corn'],
  ['Which county grew the fastest?',LOOKED_UP,'Pottawatomie County grew the fastest'],
  ['And the slowest?',LOOKED_UP,'Edwards County'],
 ]);
 await talk([
  ['Which county gets the most rain?',LOOKED_UP,'Cherokee County','45.3 inches'],
  ['Which one gets the least?',LOOKED_UP,'Morton and Stanton counties tie','17.4 inches'],
  ['Which county was founded last?',LOOKED_UP,'Haskell County','March 23, 1887'],
  ['How much land does it have?',LOOKED_UP,'Haskell County','square miles'],
 ]);
 // "And Reno County?" asks whether that one has always been first, and "In 1996?" about one year.
 await talk([
  ['Is Sumner County always the top wheat county?',LOOKED_UP,'No. Sumner County','in 64 of the 99 years'],
  ['And Reno County?',LOOKED_UP,'No. Reno County','in 16 of the 99 years'],
  ['And corn?',LOOKED_UP,'No. Reno County has not grown the most corn in any of the 68 years'],
  ['Has Johnson County always had more people than Sedgwick County?',LOOKED_UP,'No. Johnson County','26 of the 46 years'],
  ['And Shawnee County?',LOOKED_UP,'Shawnee County had 178,607 people on July 1, 2025'],
 ]);
 await talk([
  ['Has Reno County ever grown the most wheat?',LOOKED_UP,'Yes. Reno County','most recently in 1996'],
  ['In 1996?',LOOKED_UP,'Yes. Reno County grew the most winter wheat in 1996'],
  ['And in 1997?',LOOKED_UP,'No. Sumner County grew the most winter wheat in 1997'],
 ]);
});

test('a follow-up keeps the limit, the count or the decade of the question before it',async t=>{
 await talk([
  ['Which counties have more than 100,000 people?',LOOKED_UP,'5 of the 105 counties had more than 100,000 people on July 1, 2025'],
  ['And in 1950?',LOOKED_UP,'3 of the 105 counties had more than 100,000 people in the 1950 census: Sedgwick (222,290), Wyandotte (165,318) and Shawnee (105,418).'],
  ['And fewer than 2,500?',LOOKED_UP,'2 of the 105 counties had fewer than 2,500 people in the 1950 census: Greeley (2,010) and Stanton (2,263).'],
  ['And between 50,000 and 100,000?',LOOKED_UP,'2 of the 105 counties had between 50,000 and 100,000 people in the 1950 census: Johnson (62,783) and Reno (54,058).'],
  ['Which one has the most cattle?',LOOKED_UP,'Haskell County had the most cattle on January 1, 2026'],
 ]);
 await talk([
  ['How many counties are growing?',LOOKED_UP,'24 of the 105 counties gained people from July 1, 2020, to July 1, 2025, 80 lost people'],
  ['And since 1950?',LOOKED_UP,'30 of the 105 counties gained people from 1950 to July 1, 2025, 75 lost people'],
  ['And how many are shrinking?',LOOKED_UP,'80 of the 105 counties lost people from July 1, 2020, to July 1, 2025'],
  ['Which ones?',LOOKED_UP,'The 5 counties that lost the most people','1. Montgomery County: 1,224'],
  ['How many people live in Reno County?',LOOKED_UP,'Reno County had 61,539 people on July 1, 2025'],
 ]);
 // The harness starts its clock at Date.now(). Replay the same conversation on both sides of a UTC year change.
 for(const [year,answer] of [
  [2026,'Reno County grew the most winter wheat in 1976'],
  [2027,'Sumner County grew the most winter wheat in 1977'],
 ]){
  const clock=t.mock.method(Date,'now',()=>Date.UTC(year,0,1));
  await talk([
   ['Which county grew the most wheat in the 1930s?',LOOKED_UP,'Reno County was first most often, in 7 of the 10 years on file from 1930 to 1939.'],
   ['And in the 1950s?',LOOKED_UP,'Sumner County was first most often, in 7 of the 10 years on file from 1950 to 1959.'],
   ['And from 1990 to 2000?',LOOKED_UP,'Sumner County was first most often, in 10 of the 11 years on file from 1990 to 2000.'],
   ['And 50 years ago?',LOOKED_UP,answer],
  ]);
  clock.mock.restore();
 }
 // Both counties that the answer names are meant: the one with the record and the one that is usually first.
 await talk([
  ['Which county had the wettest year on record?',LOOKED_UP,'Crawford County got 66.5 inches of rain and snow in 2019.','Cherokee County gets the most rain and snow'],
  ['How many people live there?',LOOKED_UP,'Crawford County had 39,008 people','Cherokee County had 19,105 people'],
 ]);
 const {results:[two]}=await talk([['Is Reno County bigger than Ellis County?',LOOKED_UP,'Yes.','Reno County has more land','Reno County had more people']]);
 assert.deepEqual(two.context.references.map(({url})=>url),['/counties?by=land#county-atlas','/counties?by=population#county-atlas','/counties/reno','/counties/ellis'],'each county has a link');
});

test('something heard, and what a visitor asks next',async()=>{
 await talk([
  ['I heard Decatur County grows the most wheat. Is that right?',LOOKED_UP,'No. Sumner County grew the most winter wheat in 2025','Decatur County grew 3,148,000 bushels','40th of the 71 counties'],
  ['And Sumner County?',LOOKED_UP,'Sumner County grew 12,358,000 bushels'],
  ['Isn’t Sumner County the top corn county too?',LOOKED_UP,'No. Thomas County grew the most corn in 2025'],
  ['My uncle says Sumner County is a good place to farm.',FROM_AI],
 ]);
});

test('one county, then another, then the two compared',async()=>{
 await talk([
  ['How many people live in Ellis County?',LOOKED_UP,'Ellis County','people'],
  ['And Reno County?',LOOKED_UP,'Reno County','people'],
  ['Which one is growing faster?',LOOKED_UP,'Ellis County','Reno County'],
  ['Compare them by income',LOOKED_UP,'Ellis County','Reno County','$'],
  ['Which county has the most cattle?',LOOKED_UP,'Haskell County','395,000'],
 ]);
 await talk([
  ['Which county has the most people?',LOOKED_UP,'Johnson County','636,906'],
  ['Which has the fewest?',LOOKED_UP,'Greeley County','1,182'],
  ['Where is it?',FROM_AI],
 ]);
});

test('“which one” is about the two counties before it, or about all of Kansas after a question about all of Kansas',async()=>{
 await talk([
  ['How much wheat does Reno County grow?',LOOKED_UP,'Reno County grew 8,957,000 bushels'],
  ['And Sumner County?',LOOKED_UP,'Sumner County grew 12,358,000 bushels'],
  ['Which one grew the most in 1990?',LOOKED_UP,'Sumner County grew more winter wheat in 1990','in Reno County'],
  ['Which one is larger?',LOOKED_UP,'Reno County has more land','Reno County had more people'],
  ['Which county grew the most in 1990?',LOOKED_UP],
 ]);
 await talk([
  ['Which county has the most cattle?',LOOKED_UP,'Haskell County'],
  ['Which county has the most people?',LOOKED_UP,'Johnson County'],
  ['Which one has the most earthquakes?',LOOKED_UP,'Harper County','2,723'],
 ]);
 const {results:[,,both]}=await talk([['Tell me about Ellis County.',FROM_AI],['Tell me about Rush County.',FROM_AI],['Which one would you say is the better place to live in?',FROM_AI],['Which one was formed first of the two?',LOOKED_UP,'Ellis and Rush counties','February 26, 1867']]);
 assert.deepEqual(titles(both).sort(),['Ellis County','Rush County']);
});

test('a county in another state gets a note, until the conversation is about Kansas again',async()=>{
 const {results}=await talk([
  ['Tell me about Barton County, Missouri.',NOTE,'KFM covers Kansas only','Kansas has a Barton County too. Its county seat is Great Bend.','“Barton County, Kansas”'],
  ['How many people live there?',NOTE,'KFM covers Kansas only'],
  ['Tell me about Barton County, Kansas.',FROM_AI],
  ['How many people live there?',LOOKED_UP,'Barton County'],
 ]);
 for(const {result} of results.slice(0,2))assert.doesNotMatch(result.sourceSummary,/no such|not exist|there is no/i,'KFM never says that the other county does not exist');
 assert.deepEqual(titles(results[2]),['Barton County']);
});

test('the weather right now is on the Today page, and the conversation stays with the county',async()=>{
 const {results}=await talk([
  ['What is the weather in Ellis County right now?',NOTE,'The chat has no live weather','weather.gov'],
  ['How much rain does it get?',LOOKED_UP,'Ellis County','inches'],
  ['Which county is the hottest right now?',NOTE,'which county is the hottest'],
  ['Which county is the hottest?',LOOKED_UP,'Sumner County','58.2'],
 ]);
 assert.deepEqual(results[0].context.references.map(({url,label})=>[url,label]),[['/counties/ellis#county-today','Today in Ellis County']]);
 assert.deepEqual(results[2].context.references.map(({url})=>url),['/counties']);
});

test('“here” and “this county” are the county picked on the map',async()=>{
 const {results,calls}=await talk([
  ['How many people live here?',LOOKED_UP,'Cowley County'],
  ['Is it larger than Reno County?',LOOKED_UP,'Cowley County','Reno County'],
  ['Which county has the most cattle?',LOOKED_UP,'Haskell County'],
  ['What is this county known for?',FROM_AI],
 ],{map:'Cowley'});
 assert.match(calls[0].facts,/Cowley County/);assert.ok(titles(results.at(-1)).includes('Cowley County'));
});

test('KFM does not rank counties by crime, poverty, deaths or damage, and says so',async()=>{
 const {results}=await talk([
  ['Which county has the most crime?',NOTE,'KFM does not rank counties by crime, poverty, deaths or damage.'],
  ['What is the poorest county in Kansas?',NOTE,'KFM does not rank counties by crime, poverty, deaths or damage.','household income'],
  ['Which county had the most tornado deaths?',NOTE,'KFM does not rank counties by crime, poverty, deaths or damage.'],
  ['Which county has the most swimming pools?',NOTE,'will not guess'],
  ['Which county has the lowest household income?',LOOKED_UP,'Woodson County','Chautauqua County'],
 ]);
 for(const {context} of results.slice(0,4))assert.deepEqual(context.references.map(({url})=>url),['/counties#county-atlas','/records']);
});

test('the checked facts stand under a reply from the AI, with a link to the county’s page',async()=>{
 const {results:[single,compared,led,none],calls}=await talk([
  ['Tell me about Finney County.',FROM_AI],
  ['Why do Finney County and Ford County raise so many cattle?',FROM_AI],
  ['Why does Sumner County grow the most wheat?',FROM_AI],
  ['Write a short poem about the wind.',FROM_AI],
 ]);
 const [card]=single.result.checkedFacts;
 assert.deepEqual(titles(single),['Finney County']);assert.equal(card.url,'/counties/finney');assert.match(card.label,/Finney County/);
 const rows=Object.fromEntries(card.rows);assert.equal(rows['County seat'],'Garden City');assert.ok(card.rows.length>=4);
 // What the visitor sees is what the model was given.
 for(const part of card.rows.flatMap(([,value])=>value.split(/, | on /)))assert.ok(calls[0].facts.toLowerCase().includes(part.toLowerCase()),part);
 assert.deepEqual(titles(compared).filter(title=>title.endsWith('County')).sort(),['Finney County','Ford County']);
 assert.match(calls[1].facts,/cattle/);assert.match(calls[2].facts,/Sumner County.*wheat|wheat.*Sumner County/i);
 assert.ok(titles(led).includes('Sumner County'));
 assert.equal(none.result.checkedFacts,undefined,'a question about no county shows none');
});

test('the facts stay where the AI’s reply is held back or continued, and are left out for a refused question',async()=>{
 const f=chat(async question=>question===CONTINUE_REPLY?{text:' It was settled in the 1870s.'}
  :question.startsWith('Describe')?{text:'It is flat and it is dry. '.repeat(8)}:{text:'A reply.',outputLimited:true});
 const held=await f.ask('Describe Barton County.');
 assert.equal(held.result.reasonCode,'MODEL_OUTPUT_UNQUALIFIED');assert.deepEqual(titles(held),['Barton County']);
 await f.ask('Tell me about Rush County.');const more=await f.ask(CONTINUE_REPLY);
 assert.equal(more.result.reasonCode,FROM_AI);assert.deepEqual(titles(more),['Rush County']);
 const refused=await f.ask('Where are the burial sites in Barton County?');
 assert.notEqual(refused.result.reasonCode,FROM_AI);assert.equal(refused.result.checkedFacts,undefined);assert.equal(f.calls.length,3);
});

test('evidence mode never looks anything up in these tables',async()=>{
 const f=chat();const job=await f.ask('Which county grows the most wheat?',{mode:'evidence'});
 assert.notEqual(job.result.reasonCode,LOOKED_UP);assert.equal(job.result.sourceSummary??null,null);assert.equal(f.calls.length,0);
});

test('a looked-up answer can be rechecked, and does not expire with the map',async()=>{
 const f=chat(),answer=await f.ask('Which county has the most people?',{context:picked('Cowley')});
 f.wait(60000);const again=await f.request('jobs/'+answer.id);
 assert.equal(again.result.sourceSummary,answer.result.sourceSummary);assert.equal(again.context.label,'Kansas counties compared');
});
