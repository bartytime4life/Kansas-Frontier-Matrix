// The chat's answers to "Which county has the most …?" against the released datasets, read here without the site's code.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {parseCsv} from '../scripts/prepare-county-history.mjs';
import {COUNTIES,MEASURES,figure,standing,yearsOf} from '../server/kansas-county-measures.mjs';
import {answerPlan} from '../server/kansas-county-rankings.mjs';
import {countyFactsFor,countyReply} from '../server/kansas-county-chat.mjs';
import {FACTS_INTRO} from '../server/kansas-county-facts.mjs';
import {origin,validateAIResponse} from './public-chat-harness.mjs';

const file=path=>readFile(new URL('../'+path,import.meta.url),'utf8'),table=async path=>parseCsv(await file('data/'+path));
const now=Date.parse('2026-12-28T12:00:00Z');
const reply=(question,options)=>countyReply(question,{now,...options});
const first=text=>text.split('\n')[0];

// ---- The figures ----
const number=value=>value===undefined||value===''?null:Number(value);
/** Rounded as a reader would, on the decimals that are printed and not on their binary neighbours. */
const rounded=(value,digits)=>value===null?null:Number(Math.round(Number(value.toFixed(9)+'e'+digits))+'e-'+digits);
const total=list=>list.reduce((sum,value)=>sum+value,0),mean=list=>total(list)/list.length;
/** Rows by county, or by county and year. */
const byCounty=(rows,key='fips')=>new Map(rows.map(row=>[row[key],row])),byYear=(rows,key='fips')=>new Map(rows.map(row=>[row[key]+' '+row.year,row]));
const grouped=(rows,key='fips')=>Map.groupBy(rows,row=>row[key]);

const [crops,cattle,farms,normals,climate,estimates,censuses,versions,ages,income,jobs,storms,quakes,quakeYears]=await Promise.all(['kansas-county-crops-v1/county_crop_years.csv','kansas-county-cattle-v1/county_cattle_years.csv','kansas-county-farms-v1/county_farms.csv',
 'kansas-county-climate-v1/county_climate_normals.csv','kansas-county-climate-v1/county_climate_annual.csv','kansas-county-population-estimates-v1/county_population_years.csv','county-history-v2/county_population.csv','county-history-v2/county_versions.csv',
 'kansas-county-age-v1/county_age_summary_years.csv','kansas-county-income-v2/county_income_years.csv','kansas-county-jobs-v1/county_sector_years.csv','kansas-county-storms-v1/county_storm_summary.csv','kansas-county-earthquakes-v1/county_earthquake_summary.csv','kansas-county-earthquakes-v1/county_earthquakes_by_year.csv'].map(table));

/** For each measure, the figure of a county in a year, straight from the released tables. */
const FROM_TABLES=(()=>{
 const farm=byCounty(farms),months=grouped(normals),weather=byYear(climate),counted=byYear(censuses),people=byYear(estimates,'county_fips'),age=byYear(ages,'county_fips'),earned=byYear(income,'county_fips'),herd=byYear(cattle,'county_fips');
 const paid=byYear(jobs.filter(row=>row.naics==='total'),'county_fips'),storm=byCounty(storms),quake=byCounty(quakes),shaken=byYear(quakeYears),founded=new Map([...grouped(versions)].map(([fips,rows])=>[fips,rows.map(row=>row.start_date).sort()[0]]));
 const yearly=(rows,column)=>(fips,year)=>number(rows.get(fips+' '+year)?.[column]),share=column=>(fips,year)=>{const row=age.get(fips+' '+year);return row?Number(row[column])/Number(row.population)*100:null;};
 const harvest=name=>{const rows=byYear(crops.filter(row=>row.crop===name),'county_fips');return column=>yearly(rows,column);};
 const month=(column,at)=>fips=>Number(months.get(fips).find(row=>row.month===String(at))[column]),average=(fips,from,to)=>mean(Array.from({length:to-from+1},(_,n)=>Number(weather.get(fips+' '+(from+n)).temp_mean_f)));
 const head=(fips,year)=>year<1980?yearly(counted,'population')(fips,year):yearly(people,'population')(fips,year);
 return {
  land:fips=>Number(farm.get(fips).land_area_acres)/640,people:head,density:fips=>head(fips,2025)/(Number(farm.get(fips).land_area_acres)/640),
  ...Object.fromEntries(Object.entries({wheat:'winter_wheat',corn:'corn',sorghum:'sorghum',soybeans:'soybeans'}).flatMap(([id,name])=>[[id,harvest(name)('production_bu')],[id+'Yield',harvest(name)('yield_bu_per_acre')],[id+'Acres',harvest(name)('harvested_acres')]])),
  cattle:yearly(herd,'all_cattle_head'),beefCows:yearly(herd,'beef_cows_head'),milkCows:yearly(herd,'milk_cows_head'),feedlots:yearly(herd,'on_feed_head'),
  age:yearly(age,'median_age'),older:share('age_65_plus'),young:share('under_20'),income:yearly(earned,'median_household_income'),jobs:yearly(paid,'employees'),
  rain:fips=>total(months.get(fips).map(row=>Number(row.precip_in))),rainIn:yearly(weather,'precip_in'),heat:fips=>mean(months.get(fips).map(row=>Number(row.temp_mean_f))),heatIn:yearly(weather,'temp_mean_f'),july:month('temp_max_mean_f',7),january:month('temp_mean_f',1),
  warming:fips=>average(fips,1996,2025)-average(fips,1901,2000),tornadoes:fips=>Number(storm.get(fips).tornado_events),hail:fips=>Number(storm.get(fips).hail_events),
  quakes:fips=>Number(quake.get(fips).earthquakes),quakesIn:(fips,year)=>year<1973?null:Number(shaken.get(fips+' '+year)?.earthquakes??0),strongestQuake:fips=>number(quake.get(fips).largest_magnitude),
  founded:fips=>-Date.parse(founded.get(fips)+'T00:00:00Z')/864e5,farms:fips=>Number(farm.get(fips).farms_2022),farmSize:fips=>Number(farm.get(fips).land_in_farms_acres_2022)/Number(farm.get(fips).farms_2022),farmland:fips=>Number(farm.get(fips).land_in_farms_acres_2022),
 };
})();

test('every figure the chat can compare is the one in the released tables, for every county and year',()=>{
 let checked=0;
 for(const [id,read] of Object.entries(FROM_TABLES)){
  const measure=MEASURES[id];
  for(const year of yearsOf(measure)??[null])for(const {fips,county} of COUNTIES){
   assert.equal(figure(measure,fips,year),rounded(read(fips,year),measure.digits),`${id} ${county} ${year}`);checked++;
  }
 }
 assert.ok(checked>150000,checked+' figures');
 // Growth is counted from the same people, and the rest come from the tables behind the county pages.
 assert.deepEqual(Object.keys(MEASURES).filter(id=>!(id in FROM_TABLES)).sort(),['ageSurvey','bridges','degrees','gain','growth','homeValue','incomeSurvey','rent','town']);
});

test('no year of the released tables is left out, and a gap is never read as zero',()=>{
 const years=(rows,column)=>[...new Set(rows.filter(row=>row[column]!=='').map(row=>Number(row.year)))].sort((a,b)=>a-b);
 for(const [id,name] of [['wheat','winter_wheat'],['corn','corn'],['sorghum','sorghum'],['soybeans','soybeans']])assert.deepEqual(yearsOf(MEASURES[id]),years(crops.filter(row=>row.crop===name),'production_bu'),id);
 assert.deepEqual(yearsOf(MEASURES.cattle),years(cattle,'all_cattle_head'));assert.deepEqual(yearsOf(MEASURES.feedlots),years(cattle,'on_feed_head'));
 assert.deepEqual(yearsOf(MEASURES.income),years(income,'median_household_income'));assert.deepEqual(yearsOf(MEASURES.age),years(ages,'median_age'));
 assert.deepEqual([yearsOf(MEASURES.people)[0],...yearsOf(MEASURES.people).filter(year=>year>1960)].slice(0,4),[1860,1970,1980,1981],'a census every ten years, then every year');
 // Published harvests of zero stay zero and are counted, and the others are missing.
 const shown=crops.filter(row=>row.crop==='winter_wheat'&&row.year==='2025'&&row.production_bu!=='').length;
 assert.deepEqual([shown,standing(MEASURES.wheat,2025).counted],[71,71]);
 assert.equal(figure(MEASURES.wheat,COUNTIES.find(row=>row.county==='Johnson').fips,2025),null);
});

// ---- Which county leads ----
const LAST={people:2025,wheat:2025,corn:2025,sorghum:2025,soybeans:2025,cattle:2026,age:2025,income:2025,jobs:2023};
/** The counties at both ends of a measure, from the released tables. */
const ends=id=>{
 const rows=COUNTIES.map(({fips,county})=>({county,value:rounded(FROM_TABLES[id](fips,LAST[id]??null),MEASURES[id].digits)})).filter(row=>row.value!==null);
 return [Math.max,Math.min].map(pick=>{const value=pick(...rows.map(row=>row.value));return {value,counties:rows.filter(row=>row.value===value).map(row=>row.county)};});
};
const GROWN={growth:(then,since)=>rounded((then/since-1)*100,1),gain:(then,since)=>then-since};
const named=list=>list.length===1?list[0]+' County':list.slice(0,-1).join(', ')+' and '+list.at(-1)+' counties';
const QUESTIONS={
 land:['Which county has the most land?','Which county has the least land?'],people:['Which county has the most people?','Which county has the fewest people?'],
 wheat:['Which county grows the most wheat?','Which county grows the least wheat?'],corn:['Which county grows the most corn?','Which county grows the least corn?'],sorghum:['Which county grows the most sorghum?','Which county grows the least milo?'],soybeans:['Which county grows the most soybeans?','Which county grows the fewest soybeans?'],
 cattle:['Which county has the most cattle?','Which county has the fewest cattle?'],rain:['Which county gets the most rain?','Which county gets the least rain?'],heat:['Which county is the hottest?','Which county is the coldest?'],
 tornadoes:['Which county has the most tornadoes?','Which county has the fewest tornadoes?'],age:['Which county has the oldest people?','Which county has the youngest people?'],income:['Which county has the highest household income?','Which county has the lowest household income?'],
 july:['Which county has the hottest summers?','Which county has the mildest summers?'],january:['Which county has the mildest winters?','Which county has the coldest winters?'],hail:['Which county has the most hail?','Which county has the least hail?'],
 farms:['Which county has the most farms?','Which county has the fewest farms?'],farmSize:['Which county has the largest farms?','Which county has the smallest farms?'],jobs:['Which county has the most jobs?','Which county has the fewest jobs?'],warming:['Which county has warmed the most?','Which county has warmed the least?'],
};
test('asked for the most or the least, the chat names the counties that lead the released tables, with the figure',()=>{
 for(const [id,questions] of Object.entries(QUESTIONS))for(const [n,question] of questions.entries()){
  const {value,counties}=ends(id)[n],found=reply(question);
  assert.equal(found?.reason,'CHECKED_LIST_ONLY',question);
  const line=found.text.split('\n').find(text=>text.includes(named(counties)+' ')&&text.includes(id==='land'||value>999?value.toLocaleString('en-US'):value.toFixed(MEASURES[id].digits)));
  assert.ok(line,`${question} should name ${named(counties)} with ${value}: ${found.text}`);
  assert.ok(line.indexOf(named(counties))<6,question+' names the leader first');
 }
 // Growth since the last census year, in percent and in people.
 const people=(fips,year)=>FROM_TABLES.people(fips,year);
 for(const [id,questions] of Object.entries({growth:['Which county is growing the fastest?','Which county is shrinking the fastest?'],gain:['Which county gained the most people?','Which county lost the most people?']}))for(const [n,question] of questions.entries()){
  const rows=COUNTIES.map(({fips,county})=>({county,value:GROWN[id](people(fips,2025),people(fips,2020))})).sort((a,b)=>n?a.value-b.value:b.value-a.value);
  const line=reply(question).text.split('\n').find(text=>text.includes(id==='growth'?'fastest':'most people'));
  assert.ok(line.includes(rows[0].county+' County')&&line.includes(Math.abs(rows[0].value).toLocaleString('en-US')),question+' '+line);
 }
});

test('the answers agree with the Kansas records page',async()=>{
 const items=JSON.parse(await file('app/kansas-records.generated.json')).sections.flatMap(section=>section.items);
 for(const [question,label] of [
  ['Which county has the most people?','Most people'],['Which county has the fewest people?','Fewest people'],['Which county gained the most people?','Largest gain since 2020'],['Which county lost the most people?','Largest loss since 2020'],
  ['Which county is growing the fastest?','Fastest growth since 2020'],['Which county is shrinking the fastest?','Steepest decline since 2020'],['Which county has the highest household income?','Highest median household income'],
  ['Which county has the lowest household income?','Lowest median household income'],['Which county has the oldest people?','Oldest median age'],['Which county has the youngest people?','Youngest median age'],
  ['Which county is the most educated?','Largest share of adults with a bachelor’s degree or higher'],['Which county has the most expensive homes?','Highest median home value'],
  ['Which county has the most bridges?','Most bridge records in a county'],['Which county has the fewest bridges?','Fewest bridge records in a county'],
 ]){
  const item=items.find(found=>found.label===label);assert.ok(item,label);
  const {text}=reply(question),value=item.value.match(/[\d.,]*\d/)[0];
  assert.ok(text.includes(value)&&text.includes(item.where.match(/^[\w ]+? County/)[0]),`${question} The records page says ${item.value}, ${item.where}: ${text}`);
 }
});

// ---- The words ----
const LINKS=found=>found.context.references.map(({url})=>url);
test('the wheat question that the AI got wrong is answered from the table',()=>{
 const found=reply('Which county grows the most wheat?');
 assert.equal(found.text,'Sumner County grew the most winter wheat in 2025: 12,358,000 bushels. Reno County comes next with 8,957,000, then McPherson County with 8,866,000. Sumner County has been first most often, in 64 of the 99 years on file since 1926.\n\n'
  +'71 of the 105 counties have a figure for 2025. The USDA published none for the other 34, which does not mean zero. Source: USDA National Agricultural Statistics Service county estimates.');
 assert.deepEqual(LINKS(found),['/counties?by=wheat#county-atlas','/counties/sumner#county-crops','/datasets#dataset-crops']);
 assert.equal(first(reply('Is Decatur County the top wheat county?').text),'No. Sumner County grew the most winter wheat in 2025: 12,358,000 bushels. Decatur County grew 3,148,000 bushels of winter wheat in 2025, which ranks 40th of the 71 counties with a figure.');
 // Checked against the released table: Decatur has never been first.
 const wheat=Map.groupBy(crops.filter(row=>row.crop==='winter_wheat'&&row.production_bu!==''),row=>row.year),leaders=[...wheat.values()].map(rows=>rows.sort((a,b)=>b.production_bu-a.production_bu)[0].county);
 assert.equal(leaders.length,99);assert.equal(leaders.filter(name=>/^Sumner/.test(name)).length,64);assert.ok(!leaders.some(name=>/^Decatur/.test(name)));
});

test('ties, sources that disagree and years with few counties are said, not hidden',()=>{
 const text=question=>reply(question).text;
 // 32 counties share the earliest founding date.
 const founded=COUNTIES.map(({fips})=>grouped(versions).get(fips).map(row=>row.start_date).sort()[0]),earliest=founded.toSorted()[0];
 assert.equal(earliest,'1855-08-25');assert.equal(founded.filter(date=>date===earliest).length,32);
 assert.match(text('Which county was founded first?'),/^32 counties tie for the earliest founding date, August 25, 1855: Allen, Anderson, .*, Wilson and Woodson\. Clay, Dickinson and Pottawatomie counties come next/);
 assert.match(text('Which county has the most beef cows?'),/^Cowley, Greenwood and Labette counties tie for the most beef cows on January 1, 2026, with 24,000 each\./);
 assert.match(text('Which county gets the least rain?'),/^Morton and Stanton counties tie for the least rain and snow, with 17\.4 inches each in an average year\./);
 assert.match(text('Which county has the fewest earthquakes?'),/^63 counties have no earthquake on record from 1973 to 2025\./);
 // Two Census Bureau sources.
 const lowest=text('Which county has the lowest household income?');
 assert.match(lowest,/^Two Census Bureau sources name different counties\.\n\n- Woodson County had the lowest median household income in the American Community Survey for 2020 to 2024: \$50,326 \(±\$7,733\)\./);
 assert.match(lowest,/\n- Allen County had the lowest median household income in the Small Area Income and Poverty Estimates for 2025: \$54,372\./);
 assert.match(lowest,/other counties are close enough that the order is not certain/);
 assert.match(text('Which county has the highest household income?'),/^Two Census Bureau sources both name Johnson County\./);
 assert.match(text('Which county has the oldest people?'),/- Jewell County had the highest median age .*\n- Elk County had the highest median age/);
 // Only 24 counties have a sorghum figure for 2025.
 assert.match(text('Which county grows the most sorghum?'),/24 of the 105 counties have a figure for 2025\. .* With so few counties, another one could be first\. In 2020, the latest year with figures for at least 70 counties, it was Ford County, with 12,409,000 bushels\./);
 assert.match(text('Which county grows the least corn?'),/none for the other 53, so one of them could be lower\./);
 // A word with two meanings gets both.
 assert.match(text('What is the largest county in Kansas?'),/^- Butler County has the most land: 1,430 square miles\..*\n- Johnson County had the most people on July 1, 2025: 636,906\./);
 assert.match(text('What is the oldest county in Kansas?'),/^- 32 counties tie for the earliest founding date.*\n- Jewell County had the highest median age/);
 assert.match(text('Is Butler County the largest county?'),/^It depends on what you compare\./);
});

// ---- Many years together ----
/** The measures with a figure for each year, and the years that every county has one. */
const YEARLY=Object.keys(FROM_TABLES).filter(id=>yearsOf(MEASURES[id]));
/** A plan for "Has … always been first?" and its like, as the question is read. */
const overYears=(kind,id,end,counties,said,more={})=>({kind,measures:[id],ends:[end],topics:[{id,end}],led:[id],asked:true,counties,top:null,nth:null,ranked:false,exact:true,asksFigure:true,left:[],yesOrNo:true,less:false,...more,
 time:{year:null,ago:null,span:null,period:false,since:null,last:null,long:false,ever:said!==null,said,...more.time}});
const verdictOf=text=>text.match(/^(Yes|No)\. /)?.[1]??null;

test('"always", "ever" and "usually" are settled by every year on file, and never by the latest one alone',()=>{
 let checked=0;const wrongBefore=[];
 for(const id of YEARLY){
  const {digits}=MEASURES[id],every=yearsOf(MEASURES[id]),rows=every.map(year=>new Map(COUNTIES.map(({fips,county})=>[county,rounded(FROM_TABLES[id](fips,year),digits)])));
  // Who was first in each year, straight from the released tables. In a year without an earthquake no county was.
  const at=pick=>rows.map(figures=>{const known=[...figures].filter(([,value])=>value!==null),end=pick(...known.map(([,value])=>value));return new Set(known.filter(([,value])=>value===end&&(end||id!=='quakesIn')).map(([county])=>county));}),first=at(Math.max);
  // The least is known where every county has a figure for every year.
  if(id!=='quakesIn'&&rows.every(figures=>![...figures.values()].includes(null))){
   const last=at(Math.min);
   for(const row of COUNTIES)for(const said of ['always','once']){
    const count=last.filter(set=>set.has(row.county)).length,{text}=answerPlan(overYears('check',id,'LEAST',[row],said),now);
    assert.equal(verdictOf(text),(said==='always'?count===every.length:count)?'Yes':'No',`the least ${id} ${row.county} ${said}: ${count} of ${every.length}\n${text}`);checked++;
   }
  }
  for(const row of COUNTIES){
   const count=first.filter(set=>set.has(row.county)).length,latest=first.at(-1).has(row.county);
   for(const [said,right] of [['always',count===every.length?'Yes':'No'],['once',count?'Yes':'No']]){
    const {text}=answerPlan(overYears('check',id,'MOST',[row],said),now);
    assert.equal(verdictOf(text),right,`${id} ${row.county} ${said}: first in ${count} of ${every.length}\n${text}`);checked++;
    if((latest?'Yes':'No')!==right)wrongBefore.push(`${id} ${row.county} ${said}`);
   }
   // Censuses stand for ten years, and age and income have a second source that answers "usually" as well.
   if(/^(?:people|age|income)$/.test(id))continue;
   const {text}=answerPlan(overYears('check',id,'MOST',[row],'usually'),now),most=Math.max(...COUNTIES.map(({county})=>first.filter(set=>set.has(county)).length));
   assert.equal(verdictOf(text),count*2>every.length?'Yes':count&&count===most?null:'No',`${id} ${row.county} usually: ${text}`);
   if(count&&count<every.length)assert.ok(text.includes(` in ${count} of the ${every.length} years on file since ${every[0]}`),`${id} ${row.county}: ${count} of ${every.length}\n${text}`);
  }
 }
 assert.ok(checked>6000,checked+' answers');
 // The latest year alone would have got these wrong.
 for(const known of ['wheat Sumner always','people Johnson always','wheat Reno once','people Wyandotte once'])assert.ok(wrongBefore.includes(known),known);
});

test('two counties are compared over every year on file as well',()=>{
 const pairs=[['Johnson','Sedgwick'],['Reno','Ellis'],['Haskell','Scott'],['Wyandotte','Johnson'],['Harper','Sumner'],['Cherokee','Morton']].map(names=>names.map(name=>COUNTIES.find(({county})=>county===name)));
 for(const id of YEARLY)for(const pair of pairs)for(const [one,two] of [pair,pair.toReversed()]){
  const both=yearsOf(MEASURES[id]).map(year=>[one,two].map(({fips})=>rounded(FROM_TABLES[id](fips,year),MEASURES[id].digits))).filter(figures=>!figures.includes(null)),more=both.filter(([a,b])=>a>b).length;
  if(!both.length)continue;
  for(const [said,right] of [['always',more===both.length?'Yes':'No'],['once',more?'Yes':'No']]){
   const {text}=answerPlan(overYears('among',id,'MOST',[one,two],said),now);
   assert.equal(text.match(/^(?:The latest year with a figure for both is \d+\.\n\n)?(Yes|No)\. /)?.[1],right,`${id} ${one.county} ${two.county} ${said}: ${more} of ${both.length}\n${text}`);
  }
 }
});

test('questions about many years are read and worded',()=>{
 const text=question=>reply(question).text,today=' Sumner County grew the most winter wheat in 2025: 12,358,000 bushels.';
 for(const [start,...questions] of [
  ['No. Sumner County has grown the most winter wheat in 64 of the 99 years on file since 1926, more often than any other county.'+today,'Is Sumner County always the top wheat county?','Is Sumner County the top wheat county every year?','Has Sumner County consistently grown the most wheat?'],
  ['Yes. Sumner County has grown the most winter wheat in 64 of the 99 years on file since 1926, more often than any other county.'+today,'Is Sumner County usually the top wheat county?','Has Sumner County ever been the top wheat county?'],
  // "Each year" and "of all time" can mean more than one thing, so they get the count and no yes or no.
  ['Sumner County has grown the most winter wheat in 64 of the 99 years on file since 1926, more often than any other county.'+today,'Does Sumner County grow the most wheat each year?','Is Sumner County the top wheat county of all time?'],
  ['No. Decatur County has not grown the most winter wheat in any of the 99 years on file since 1926. Most often it was Sumner County, in 64.'+today,'Has Decatur County ever been the top wheat county?'],
  ['Yes. Reno County has grown the most winter wheat in 16 of the 99 years on file since 1926, most recently in 1996. Most often it was Sumner County, in 64.'+today,'Did Reno County ever grow the most wheat?'],
  ['No. Reno County has grown the second most winter wheat in 43 of the 99 years on file since 1926. Reno County grew the second most winter wheat in 2025','Is Reno County always the second largest wheat county?'],
  ['Haskell County has grown the most corn in 27 of the 68 years on file since 1958, more often than any other county and most recently in 2003. Thomas County','Is Haskell County usually the top corn county?'],
  ['Yes. Johnson County has had the highest median household income in every one of the 31 years on file since 1993.','Has Johnson County always had the highest income?'],
  ['No. Wyandotte County has not had the highest median household income in any of the 31 years on file since 1993. It was Johnson County every time.','Has Wyandotte County ever had the highest income?'],
  // The population has a figure for each year since 1980 and one for each census before.
  ['No. Johnson County has had the most people in 26 of the 46 years on file since 1980, more often than any other county.','Has Johnson County always had the most people?'],
  ['Yes. Wyandotte County has had the most people in 6 of the 12 censuses from 1860 to 1970, more often than any other county and most recently in 1940.','Has Wyandotte County ever had the most people?'],
  ['No. Greeley County has had the fewest people in every one of the 46 years on file since 1980, but in only 3 of the 9 censuses from 1890 to 1970.','Has Greeley County always had the fewest people?'],
  // A stretch of years counts those years.
  ['Sumner County grew the most winter wheat in 10 of the 11 years on file from 1990 to 2000, more often than any other county. Sumner County grew the most winter wheat in 2000: 13,439,000 bushels.','Was Sumner County the top wheat county from 1990 to 2000?'],
  ['Yes. Johnson County has had the highest median household income in every one of the 26 years on file since 2000.','Has Johnson County had the highest income since 2000?'],
  ['Sumner County has been first most often, in 8 of the 9 years on file since 2016. Greeley County was first in 1.\n\nSumner County grew the most winter wheat in 2025','Which county grew the most wheat in the last 10 years?'],
  // Two counties.
  ['No. Johnson County has had more people in 26 of the 46 years on file since 1980, and Sedgwick County in 20. Johnson County had more people on July 1, 2025','Has Johnson County always had more people than Sedgwick County?'],
  ['Yes. Reno County has had more people in every one of the 56 years on file since 1880.','Has Reno County always had more people than Ellis County?'],
  ['No. Haskell County has had more cattle in 38 of the 52 years on file since 1975, and Scott County in 14.','Does Haskell County have more cattle than Scott County every year?'],
  ['No. Ellis County has had less rain and snow in 109 of the 131 years on file since 1895, and Reno County in 22.','Has Ellis County always had less rain than Reno County?'],
  // An average year is what "usually" means for rain.
  ['Yes. Cherokee County gets the most rain and snow: 45.3 inches in an average year.','Is Cherokee County usually the wettest county?','Does Cherokee County get the most rain each year?'],
  ['No. Cherokee County has had the most rain and snow in 38 of the 131 years on file since 1895, more often than any other county and most recently in 2023. Cowley County','Has Cherokee County always been the wettest county?'],
  // One figure for all the years cannot say "always", so there is no yes or no.
  ['For tornado records, KFM has one figure for each county, not one for each year.\n\nFord County has the most tornado records from 1950 to 2025: 115.','Has Ford County always had the most tornadoes?'],
  ['For land, KFM has one figure for each county, not one for each year.\n\nButler County has the most land','Has Butler County always been the largest county by area?'],
  ['Yes. Ford County has the most tornado records from 1950 to 2025: 115.','Is Ford County the county with the most tornadoes on record?'],
  ['To see another stretch of time, ask about growth since a year, such as 1950.\n\n- Pottawatomie County grew the fastest','Has Pottawatomie County always been the fastest growing county?'],
  ['KFM looks up one year at a time, and this is the latest. Name a year to see another.\n\nThe 5 counties that grew the most winter wheat in 2025','What are the top five wheat counties of all time?','What are the top five wheat counties since 2000?'],
  ['Harper County has been first most often, in 4 of the 10 years on file since 2016. Saline County was first in 3.\n\nGraham County had the most earthquakes in 2025: 16.','Which county had the most earthquakes in the last 10 years?'],
 ])for(const question of questions)assert.ok(text(question).startsWith(start),`${question}\n${text(question)}`);
 // The censuses that were looked at are a source too.
 assert.match(text('Has Wyandotte County ever had the most people?'),/ Sources: Census Bureau population estimates; census counts\.$/);
 // 24 of the 53 years had no earthquake in Kansas, so nobody was first in them.
 assert.equal(new Set(quakeYears.filter(row=>Number(row.earthquakes)>0).map(row=>row.year)).size,29);
 assert.match(text('Which county had the most earthquakes last year?'),/ Harper County has been first most often, in 7 of the 53 years on file since 1973\./);
});

// ---- Limits, counts, decades and records ----
const PLAIN={year:null,ago:null,span:null,period:false,since:null,last:null,long:false,ever:false,said:null,record:false,single:false};
/** A plan for one measure and one end, as a question about all 105 counties is read. */
const asked=(kind,id,end,more={},time={})=>({kind,measures:[id],ends:[end],topics:[{id,end}],led:[id],asked:true,counties:[],top:null,nth:null,ranked:false,exact:true,asksFigure:true,left:[],yesOrNo:false,less:false,...more,time:{...PLAIN,...time}});
/** The figures of a year, straight from the released tables, without the counties that have none. */
const figuresOf=(id,year)=>COUNTIES.map(({fips,county})=>({county,year,value:rounded(FROM_TABLES[id](fips,year),MEASURES[id].digits)})).filter(({value})=>value!==null);
/** Dates, magnitudes and changes have no "more than 100". */
const NO_LIMIT=new Set(['founded','strongestQuake','warming']);

test('"more than", "at least", "fewer than" and "at most" name the counties that the released tables put there, for every measure',()=>{
 let checked=0;
 for(const id of Object.keys(FROM_TABLES).filter(name=>!NO_LIMIT.has(name)))for(const year of yearsOf(MEASURES[id])?[yearsOf(MEASURES[id]).at(-1),yearsOf(MEASURES[id]).at(-12)]:[null]){
  const figures=figuresOf(id,year),values=[...new Set(figures.map(({value})=>value))].sort((a,b)=>a-b),at=share=>values[Math.round(share*(values.length-1))];
  // The limits are figures that a county has, so that "more than" and "at least" differ.
  for(const value of new Set([at(0),at(.1),at(.5),at(.9),at(1)]))for(const over of [true,false])for(const equal of [true,false]){
   const right=figures.filter(item=>equal&&item.value===value||(over?item.value>value:item.value<value)).sort((a,b)=>over?b.value-a.value:a.value-b.value);
   const text=first(answerPlan(asked('over',id,'MOST',{bound:{over,equal,value,to:null}},{year}),now).text),what=`${id} ${year} ${over?'over':'under'} ${equal?'or equal to ':''}${value}\n${text}`;
   assert.ok(text.startsWith(`${right.length===figures.length?'All':`${right.length||'None'} of the`} ${figures.length===105?'105 counties':figures.length+' counties with a figure'} `),`${right.length} of ${figures.length}: ${what}`);checked++;
   if(!right.length)continue;
   const names=[...text.matchAll(/ ([A-Z][A-Za-z]+) \(/g)].map(([,name])=>name);
   assert.equal(names.length,right.length>20?10:right.length,what);
   // Counties with the same figure can stand in either order.
   assert.deepEqual(names.map(name=>right.find(item=>item.county===name)?.value),right.slice(0,names.length).map(item=>item.value),what);
  }
  for(const [value,to] of [[at(0),at(.1)],[at(.1),at(.5)],[at(.5),at(.9)],[at(0),at(1)]].filter(([low,high])=>low<high))for(const equal of [true,false]){
   const right=figures.filter(item=>equal?item.value>=value&&item.value<=to:item.value>value&&item.value<to).length,text=first(answerPlan(asked('over',id,'MOST',{bound:{over:true,equal,value,to}},{year}),now).text),what=`${id} ${year} ${value} to ${to}\n${text}`;
   assert.ok(text.startsWith(`${right===figures.length?'All':`${right||'None'} of the`} ${figures.length===105?'105 counties':figures.length+' counties with a figure'} `)&&(equal?/ between \S+ and \S+ /:/ more than \S+ and (?:less|fewer) than \S+ /).test(text),what);checked++;
  }
 }
 assert.ok(checked>1000,checked+' answers');
});

test('how many counties gained and lost people is counted from the released figures',()=>{
 for(const since of [1890,1930,1950,1980,1990,2000,2010,2020]){
  const change=COUNTIES.map(({fips})=>FROM_TABLES.people(fips,2025)-FROM_TABLES.people(fips,since)),[up,down,same]=[change.filter(n=>n>0).length,change.filter(n=>n<0).length,change.filter(n=>n===0).length],still=same?` and ${same} stayed the same`:'';
  for(const [question,start,rest] of [[`How many counties have lost people since ${since}?`,`${down} of the 105 counties lost people from `,`, ${up} gained people${still}.`],[`How many counties have grown since ${since}?`,`${up} of the 105 counties gained people from `,`, ${down} lost people${still}.`]]){
   const line=first(reply(question).text);assert.ok(line.startsWith(start)&&line.endsWith(rest),`${question} ${up} up, ${down} down, ${same} the same\n${line}`);
  }
 }
});

test('the record for one year and the county that led a decade come from every year on file',()=>{
 let records=0,decades=0;
 for(const id of YEARLY){
  const years=yearsOf(MEASURES[id]),byYears=years.map(year=>figuresOf(id,year)),all=byYears.flat();
  for(const end of ['MOST','LEAST'].filter(name=>MEASURES[id][name==='MOST'?'high':'low'])){
   const best=all.reduce((value,item)=>end==='MOST'?Math.max(value,item.value):Math.min(value,item.value),all[0].value),holders=all.filter(({value})=>value===best);
   const text=first(answerPlan(asked('first',id,end,{},{ever:true,record:true,single:true}),now).text),what=`${id} ${end} ${best}\n${text}`;
   // A lowest figure is no record where some are missing, and a long list of ties says nothing.
   if(holders.length>3||end==='LEAST'&&all.length<years.length*105){assert.doesNotMatch(text,/^The (?:highest|lowest) figure/,what);continue;}
   assert.ok(text.startsWith(`The ${end==='MOST'?'highest':'lowest'} figure for any one year since ${years[0]}: `),what);records++;
   for(const {county,year} of holders)assert.ok(text.includes(county+' County ')&&text.includes(String(year)),`${county} ${year}: ${what}`);
  }
  if(id==='people')continue;
  for(const decade of [1930,1950,1980,1990,2010,2020]){
   const within=byYears.filter((_,n)=>years[n]>=decade&&years[n]<=decade+9);
   if(within.length<2)continue;
   // Who was first in each year. In a year without an earthquake no county was.
   const leaders=within.map(rows=>{const most=Math.max(...rows.map(({value})=>value));return rows.filter(({value})=>value===most&&(most||id!=='quakesIn')).map(({county})=>county);}),times=Map.groupBy(leaders.flat(),name=>name),most=Math.max(0,...[...times.values()].map(list=>list.length));
   if(!most)continue;
   const top=[...times].filter(([,list])=>list.length===most).map(([name])=>name),text=first(answerPlan(asked('first',id,'MOST',{},{span:[decade,decade+9],period:true}),now).text);
   assert.ok(text.includes(most===2&&within.length===2?' in both years on file, ':` in ${most===within.length?'every one':most} of the ${within.length} years on file `),`${id} ${decade}s: ${top} in ${most} of ${within.length}\n${text}`);decades++;
   for(const name of top.length>5?[]:top)assert.ok(text.includes(name),`${id} ${decade}s: ${top}\n${text}`);
  }
 }
 assert.ok(records>25&&decades>70,`${records} records, ${decades} decades`);
});

test('who had the most people before 1980 is counted from the censuses, apart from the yearly figures',()=>{
 const pick={MOST:Math.max,LEAST:Math.min},years=yearsOf(MEASURES.people),[yearly,censuses]=[years.filter(year=>year>=1980),years.filter(year=>year<1980)];
 assert.deepEqual([yearly.length,censuses.length,censuses[0]],[46,12,1860]);
 for(const [from,to,period] of [[1800,1899,true],[1900,1999,true],[1950,2020,false],[1970,1990,false],[1960,1979,true],[1860,2025,false],[1990,1999,true]])for(const end of ['MOST','LEAST']){
  const text=first(answerPlan(asked('first','people',end,{},{span:[from,to],period}),now).text);
  // Who has the least is known only for a census in which every county has a figure.
  const [some,before]=[yearly,censuses].map(list=>list.filter(year=>year>=from&&year<=to).map(year=>figuresOf('people',year)).filter(figures=>end==='MOST'||figures.length===105));
  for(const tier of [some,before].filter(list=>list.length>(some.length?0:1))){
   const leaders=tier.map(figures=>{const value=pick[end](...figures.map(item=>item.value));return figures.filter(item=>item.value===value).map(({county})=>county);}),count=Math.max(...[...Map.groupBy(leaders.flat(),name=>name).values()].map(list=>list.length)),what=`${end} ${from} to ${to}: ${count} of ${tier.length}\n${text}`;
   assert.ok(text.includes(tier.length===1?` in the ${tier[0][0].year} census.`:count===2&&tier.length===2?` in both censuses, ${tier[0][0].year} and ${tier[1][0].year}.`:` in ${count===tier.length?'every one':count} of the ${tier.length} ${tier===some?'years on file':'censuses'} `),what);
   for(const name of [...Map.groupBy(leaders.flat(),item=>item)].filter(([,list])=>list.length===count).map(([item])=>item))assert.ok(text.includes(name),`${name}: ${what}`);
  }
 }
});

test('questions with a limit, a count, a record or a decade are read and worded',()=>{
 for(const [start,...questions] of [
  ['5 of the 105 counties had more than 100,000 people on July 1, 2025: Johnson (636,906), Sedgwick (538,433), Shawnee (178,607), Wyandotte (170,597) and Douglas (120,920).','Which counties have more than 100,000 people?','How many counties have a population over 100,000?','Which counties are larger than 100,000?','What counties have more than 100k people?'],
  ['7 of the 105 counties had fewer than 2,000 people on July 1, 2025: Greeley (1,182),','Which counties have fewer than 2,000 people?','Which counties have a population under 2,000?'],
  ['5 of the 105 counties had more than 50,000 people in the 1950 census: Sedgwick (222,290),','Which counties had more than 50,000 people in 1950?'],
  ['19 of the 71 counties with a figure grew more than 5,000,000 bushels of winter wheat in 2025: Sumner (12,358,000),','Which counties grow more than 5 million bushels of wheat?'],
  ['12 of the 105 counties get more than 40 inches of rain and snow in an average year: Cherokee (45.3 inches),','Which counties get more than 40 inches of rain?','Which counties get over 40 inches of rain a year?'],
  ['15 of the 105 counties have more than 1,000 square miles of land: Butler (1,430),','Which counties are larger than 1,000 square miles?','Which counties have over 1,000 square miles of land?'],
  ['3 of the 105 counties had a median age of more than 50 years in the American Community Survey for 2020 to 2024: Jewell (51.2),','Which counties have a median age over 50?'],
  ['9 of the 105 counties had a median household income of more than $80,000 in the American Community Survey for 2020 to 2024: Johnson ($109,208),','Which counties have a median household income over $80,000?'],
  ['None of the 105 counties had more than 2,000,000 people on July 1, 2025. Johnson County had the most people on July 1, 2025: 636,906.','Which counties have more than 2 million people?'],
  ['42 of the 105 counties have had more than 0 earthquakes from 1973 to 2025. The first 10 are Harper (2,723),','Which counties have more than 0 earthquakes?'],
  ['All 105 counties had more than 1,000 people on July 1, 2025. The first 10 are Johnson (636,906),','Which counties have more than 1,000 people?'],
  ['Yes. Reno County had 61,539 people on July 1, 2025','Does Reno County have more than 50,000 people?','Is it true that Reno County has over 60,000 people?'],
  ['No. Ellis County had 29,075 people on July 1, 2025','Does Ellis County have at least 30,000 people?'],
  ['24 of the 105 counties gained people from July 1, 2020, to July 1, 2025, 80 lost people and 1 stayed the same.\n\n- Johnson County gained the most people','How many counties are growing?'],
  ['80 of the 105 counties lost people from July 1, 2020, to July 1, 2025, 24 gained people and 1 stayed the same.\n\nThe 5 counties that lost the most people','Which counties are losing people?','Which counties are shrinking?'],
  ['63 counties have no earthquake on record from 1973 to 2025.','Which counties have never had an earthquake?','How many counties have never had an earthquake?','Which counties never had an earthquake?','Which counties have no earthquakes?'],
  ['All 105 counties have tornado records.\n\nWyandotte County has the fewest tornado records from 1950 to 2025: 11.','Which county has never had a tornado?'],
  ['The highest figure for any one year since 1895: Crawford County got 66.5 inches of rain and snow in 2019.\n\nCherokee County gets the most rain and snow','Which county had the wettest year on record?','Which county had the most rain in a single year?'],
  ['The lowest figure for any one year since 1895: Grant County got 6.3 inches of rain and snow in 1956.','Which county had the driest year on record?'],
  ['The highest figure for any one year since 1895: Sumner County averaged 61.8 °F over the whole of 2012.','Which county had the hottest year on record?'],
  ['The highest figure for any one year since 1926: Sumner County grew 22,077,000 bushels of winter wheat in 1997.','What is the most wheat a county has ever grown?'],
  ['The highest figure for any one year since 1973: Harper County had 1,303 earthquakes in 2015.','Which county had the most earthquakes in a single year?'],
  ['Reno County was first most often, in 7 of the 10 years on file from 1930 to 1939. Ford, Dickinson and Sumner counties were first in 1 each.\n\nSumner County grew the most winter wheat in 1939','Which county grew the most wheat in the 1930s?'],
  ['Chautauqua, Linn, Miami and Cherokee counties were first most often, in 2 of the 10 years on file from 1950 to 1959 each.','Which county had the most rain in the 1950s?'],
  ['- Johnson County gained the most people from July 1, 1990, to July 1, 2000: 97,230.','Which county gained the most people in the 1990s?'],
  ['Wyandotte County had the most people in the 1930 census: 141,211.','Which county had the most people in the 1930s?'],
  // "The 1800s" are a hundred years, and censuses are counted apart from yearly figures.
  ['Leavenworth County was first most often, in 3 of the 4 censuses from 1860 to 1890. Wyandotte County was first in 1.\n\nWyandotte County had the most people in the 1890 census: 54,407.','Which county had the most people in the 1800s?','Which county had the most people in the 19th century?'],
  ['Sedgwick County was first in every one of the 20 years on file from 1980 to 1999. Before that, Wyandotte County was first most often, in 5 of the 8 censuses from 1900 to 1970.','Which county had the most people in the 1900s?','Which county had the most people in the twentieth century?','Which county had the most people from 1900 to 1999?'],
  ['Wyandotte County was first in every one of the 4 censuses from 1900 to 1930.','Which county had the most people in the early 1900s?'],
  ['Reno County was first most often, in 3 of the 5 years on file from 1930 to 1934.','Which county grew the most wheat in the early 1930s?'],
  ['Sedgwick County was first in both censuses, 1960 and 1970.','Which county had the most people in the 1960s and 1970s?'],
  ['Johnson County has been first most often, in 26 of the 46 years on file since 1980. Sedgwick County was first in 20. Before that, Wyandotte County was first most often, in 6 of the 12 censuses from 1860 to 1970.\n\nJohnson County had the most people on July 1, 2025','Which county has always had the most people?','Which county has historically had the most people?'],
  ['Greeley County has had the fewest people in every one of the 46 years on file since 1980. Before that, it had the fewest people most often, in 3 of the 9 censuses from 1890 to 1970.','Which county usually has the fewest people?'],
  ['Johnson County has been first in every one of the 26 years on file since 2000.','Which county had the most people this century?'],
  ['KFM has no county figures for this in 1926, so here is 1920, the last year before it.\n\nWyandotte County had the most people in the 1920 census: 122,218.','Which county had the most people 100 years ago?','Which county had the most people over a hundred years ago?'],
  ['Reno County grew the most winter wheat in 1976: 10,318,300 bushels.','Which county grew the most wheat fifty years ago?'],
  ['12 of the 105 counties had between 10,000 and 20,000 people on July 1, 2025: Labette (19,685),','Which counties have between 10,000 and 20,000 people?','How many counties have a population from 10,000 to 20,000?','Which counties have between 10 and 20 thousand people?'],
  ['12 of the 105 counties had more than 10,000 and fewer than 20,000 people on July 1, 2025: Labette (19,685),','Which counties have more than 10,000 people and fewer than 20,000?','Which counties have fewer than 20,000 but more than 10,000 people?','Which counties have over 10,000 people but under 20,000 people?'],
  ['19 of the 105 counties get between 20 and 25 inches of rain and snow in an average year: Ellis (25.0 inches),','Which counties get between 20 and 25 inches of rain?'],
  ['5 of the 105 counties had at least 100,000 people on July 1, 2025: Johnson (636,906),','Which counties have 100,000 or more people?','Which counties have 100,000 people or more?','Which counties have 100,000+ people?','Which counties have no fewer than a hundred thousand people?'],
  ['7 of the 105 counties had at most 2,000 people on July 1, 2025: Greeley (1,182),','Which counties have 2,000 or fewer people?','Which counties have no more than 2,000 people?','Which counties have up to two thousand people?'],
  ['20 of the 105 counties have had more than 5 earthquakes from 1973 to 2025: Harper (2,723),','Which counties have more than five earthquakes?'],
  ['42 of the 105 counties have had at least 1 earthquake from 1973 to 2025. The first 10 are Harper (2,723),','Which counties have earthquakes?','Which counties have had an earthquake?','How many counties have ever had an earthquake?'],
  ['All 105 counties have at least 1 tornado record from 1950 to 2025. The first 10 are Ford (115),','Which counties have had a tornado?'],
  ['Jewell County had the largest share of people aged 65 or older on July 1, 2025: 32.2%.','Which county has the most people over 65?','Which county has the most people 65+?'],
  ['- Sumner County shrank by 10.5% from 1980 to July 1, 2025','Has Sumner County lost people since 1980?','How many people has Sumner County lost since 1980?','Did Sumner County shrink since 1980?'],
  // The averages for January and July say nothing of one winter or one summer.
  ['For January temperature, KFM has one figure for each county, not one for each year.\n\nNemaha County has the coldest January','What county had the coldest winter ever?'],
  ['For July afternoons, KFM has one figure for each county, not one for each year.\n\nClark County has the hottest July afternoons','What county had the hottest summer on record?'],
 ])for(const question of questions){
  const found=reply(question);assert.equal(found?.reason,'CHECKED_LIST_ONLY',question);assert.ok(found.text.startsWith(start),`${question}\n${found.text}`);
 }
 // The margin of error can carry a county over the limit.
 assert.match(reply('Which counties have a median household income over $80,000?').text,/a county close to the limit could be on the other side of it\./);
});

test('two counties: the difference, a yes or no, and a choice that has none',()=>{
 const row=name=>COUNTIES.find(({county})=>county===name),head=name=>FROM_TABLES.people(row(name).fips,2025),land=name=>FROM_TABLES.land(row(name).fips);
 for(const [one,two] of [['Johnson','Sedgwick'],['Reno','Ellis'],['Wyandotte','Greeley']])for(const question of [`How many more people live in ${one} County than in ${two} County?`,`What is the difference in population between ${two} County and ${one} County?`])
  assert.match(reply(question).text,new RegExp(`^${one} County had more people .* The difference is ${(head(one)-head(two)).toLocaleString('en-US')}\\. They rank `),question);
 assert.match(reply('How much hotter is Sumner County than Sherman County?').text,/^- Sumner County is warmer .* The difference is 6\.2 °F on average\. /);
 for(const one of ['Reno','Johnson','Ellis','Butler'])for(const two of ['Ford','Sedgwick','Greeley']){
  const verdicts=[land(one)>land(two),head(one)>head(two)],right=verdicts.every(Boolean)?'Yes.':verdicts.some(Boolean)?'It depends on what you compare.':'No.';
  for(const question of [`Is ${one} County bigger than ${two} County?`,`Isn’t ${one} County larger than ${two} County?`,`My neighbor says ${one} County is bigger than ${two} County.`])assert.equal(first(reply(question).text),right,question);
 }
 // "Reno or Ellis?" and "more or fewer?" ask which.
 for(const question of ['Does Reno County or Ellis County have more people?','Did Reno or Ellis County have more people?','Does Reno County have more or fewer people than Ellis County?'])assert.match(reply(question).text,/^Reno County had more people on July 1, 2025: 61,539, against 29,075 in Ellis County\. /,question);
});

test('“grow” is about a crop beside the name of one, and about people when a county grows',()=>{
 for(const [id,crop] of [['wheat','wheat'],['corn','corn'],['sorghum','sorghum'],['soybeans','soybeans']])for(const [county,year] of [['Reno',2025],['Thomas',1990],['Brown',1950]]){
  const amount=figuresOf(id,year).find(item=>item.county===county)?.value,when=year===2025?'':` in ${year}`;
  if(amount===undefined)continue;
  for(const question of [`How much ${crop} did ${county} County grow${when}?`,`How much ${crop} was ${county} County growing${when}?`,`How much ${crop} was grown in ${county} County${when}?`,`How many bushels of ${crop} did ${county} County grow${when}?`,...when?[]:[`How much ${crop} does ${county} County grow?`,`How much ${crop} has ${county} County grown?`]])
   assert.ok(reply(question)?.text.startsWith(`${county} County grew ${amount.toLocaleString('en-US')} bushels of `),`${question} ${amount}\n${reply(question)?.text}`);
 }
 const people=name=>{const {fips}=COUNTIES.find(({county})=>county===name);return FROM_TABLES.people(fips,2025)-FROM_TABLES.people(fips,2020);};
 for(const county of ['Reno','Johnson','Sumner'])for(const question of [`Is ${county} County growing?`,`Is ${county} County losing people?`,`Is ${county} County growing or shrinking?`,`Did ${county} County gain people?`,`Has ${county} County grown?`,`Is the population of ${county} County growing?`,`Is the population of ${county} County going up or down?`,`I heard ${county} County is losing people. Is that right?`]){
  const change=people(county);assert.ok(reply(question)?.text.includes(`- ${county} County ${change<0?'lost':'gained'} ${Math.abs(change).toLocaleString('en-US')} people from July 1, 2020, to July 1, 2025`),`${question} ${change}\n${reply(question)?.text}`);
 }
 // No table lists what a county grows, or says why and when it grew.
 for(const question of ['What did Reno County grow in 1950?','What has Reno County grown?','What do farmers in Reno County grow?','Why did Reno County lose people?','When did Reno County grow the most?'])assert.equal(reply(question),null,question);
});

test('what somebody heard, a “not” and a misspelled word are read as the question they stand for',()=>{
 const wheat='Sumner County grew the most winter wheat in 2025: 12,358,000 bushels.';
 for(const [start,...questions] of [
  ['No. '+wheat+' Decatur County grew 3,148,000 bushels','I heard that Decatur County grows the most wheat. Is that right?','My uncle says Decatur County grows the most wheat','Decatur County grows the most wheat, correct?','Decatur County is the top wheat county.'],
  ['Yes. '+wheat,'Isn\'t Sumner County the top wheat county?','Isn’t Sumner County the top wheat county?','I read that Sumner County grows the most wheat, is that true?','Sumner County grows the most wheat.'],
  ['Haskell County had the most cattle on January 1, 2026: 395,000.','Wich county has the most catle?','What couny has the most cattel?'],
  ['Johnson County had the most people on July 1, 2025: 636,906.','Which county has the bigest populaton?','whitch county has the most poeple'],
  ['Ford County has the most tornado records from 1950 to 2025: 115.','Which county has the most tornados?','Wich county gets the most tornadoe hits?'],
 ])for(const question of questions)assert.ok(reply(question)?.text.startsWith(start),`${question}\n${reply(question)?.text}`);
 // Something heard that no table settles stays with the AI, and with its figures.
 assert.equal(reply('I heard Reno County is a good place to live. Is that right?'),null);
 assert.match(countyFactsFor('I heard Reno County is a good place to live. Is that right?',{now}).text,/Reno County, Kansas: in south-central Kansas\./);
});

test('a word that changes what is asked for is not passed over',()=>{
 const nearest='The chat cannot look up exactly that, so it will not guess. This is the nearest answer in KFM’s tables, for the whole state.\n\n',note='The chat cannot look that up in KFM’s tables, so it will not guess.\n\n';
 for(const [start,...questions] of [
  // "Makes the most corn" is no question about income, and "earns the most" is.
  ['Thomas County grew the most corn in 2025: 30,391,000 bushels.','Which county makes the most corn?'],
  ['Two Census Bureau sources both name Johnson County.\n\n- Johnson County had the highest median household income','Which county makes the most money?','In which county do people earn the most?'],
  ['Haskell County had the most cattle on January 1, 2026: 395,000.','Which county has the largest cattle population?'],
  ['Johnson County had the most people to the square mile on July 1, 2025','Which county has the most people per square mile?'],
  ['Clark County has the hottest July afternoons','Which county is the hottest in July?'],['Nemaha County has the coldest January','Which county is the coldest in winter?'],
  ['- Edwards County shrank the fastest','Which county lost the largest share of its people?'],
  ['Yes. Butler County has the most land','Is Butler County first for land?'],
  [nearest+'Sumner County grew the most winter wheat','Which county has the most wheat farms?','How many counties grow wheat?'],
  [nearest+'Haskell County had the most cattle','Which county has the most cattle per square mile?'],
  // No table lists the counties that grow a crop: the USDA leaves out small ones.
  [nearest+'The 5 counties that grew the most winter wheat in 2025','Which counties grow wheat?','Can you tell me which counties grow wheat?'],
  [nearest+'The 5 counties that grew the least corn in 2025','Which counties don’t grow corn?','Which counties have no corn?'],
  [nearest+'38 of the 105 counties had more than 10,000 people','Which counties in western Kansas have more than 10,000 people?'],
  [nearest+'Hamilton County had the most milk cows','Which county makes the most milk?'],
  [nearest+'The highest figure for any one year since 1895: Sumner County averaged 61.8 °F','Which county has the highest temperature on record?'],
  [note,'Which county has the highest income growth?','Which county has the newest bridges?','Which county has the biggest lake?','Which county has the most wind farms?','Which county has the highest wheat price?','Which counties have under 30 inches of rain and over 100,000 cattle?','Which counties have over 100,000 people and under 100,000 cattle?','Which counties have over 100,000 people or under 2,000 people?','Which county has the most people over 85?'],
 ])for(const question of questions)assert.ok(reply(question)?.text.startsWith(start),`${question}\n${reply(question)?.text}`);
 // The first bridge is not the most bridges.
 for(const question of ['Which county had the first bridge?','Which county grew the first wheat?','Which county had the first tornado?'])assert.equal(reply(question),null,question);
});

test('each thing keeps its own end, and an older county is older whichever end is asked for',()=>{
 const text=question=>reply(question).text;
 assert.match(text('Which has the most wheat and the least rain, Reno County or Ellis County?'),/^- Reno County grew more winter wheat in 2025: 8,957,000 bushels, against 3,283,000 in Ellis County\..*\n- Ellis County gets less rain and snow: 25\.0 inches in an average year, against 30\.5 inches in Reno County\./);
 assert.match(text('Which has the most people and the least land, Reno, Ellis or Ford County?'),/^- People on July 1, 2025, from high to low: Reno County .*\n- Land, from low to high: Ellis County /);
 assert.match(text('Which has a smaller largest town, Reno or Ellis County?'),/^Reno County has a larger town or city: Hutchinson, with 40,006 people in the 2020 census, against Hays \(21,116 people\) in Ellis County\./);
 // The dates come from the released table of county versions.
 const founded=new Map(COUNTIES.map(({fips,county})=>[county,grouped(versions).get(fips).map(row=>row.start_date).sort()[0]]));
 for(const {county} of COUNTIES){
  const mine=founded.get(county),earlier=[...founded.values()].filter(date=>date<mine).length;
  for(const question of [`Is ${county} County the newest county?`,`When was ${county} County founded?`])assert.ok(text(question).includes(earlier?`Of the 105 counties, ${earlier} were founded earlier`:'No county was founded earlier')||county==='Haskell',`${question} ${earlier}\n${text(question)}`);
 }
});

test('everyday wordings are understood',()=>{
 const wheat='Sumner County grew the most winter wheat in 2025',cows='Haskell County had the most cattle on January 1, 2026: 395,000.';
 for(const [start,...questions] of [
  [wheat,'top wheat county','What county is #1 in wheat?','Which county grows more wheat than any other?','Which county leads Kansas in wheat?','Can you tell me which county grows the most wheat?'],
  ['Sumner County has been first most often, in 64 of the 99 years on file since 1926. Reno County was first in','Which county usually grows the most wheat?'],
  ['Sumner County grew the most winter wheat in 1990: 15,336,400 bushels.','Which county grew the most wheat in 1990?'],
  ['KFM’s county figures for this begin in 1926.','Which county grew the most wheat in 1850?'],
  ['KFM’s latest county figures for this are from 2025.','Which county grew the most wheat this year?'],
  ['Miami County had the highest winter wheat yield in 2025: 78.9 bushels an acre.','Which county has the highest wheat yield per acre?'],
  ['Thomas County grew the most corn in 2025: 30,391,000 bushels.','What county in Kansas produces the most corn?','Which county is number one for corn?'],
  ['Brown County grew the second most corn in 2025: 25,942,000 bushels. Thomas County is ahead with 30,391,000.','Which county ranks second in corn?'],
  ['The 5 counties that grew the most winter wheat in 2025:','What are the top five wheat counties?','Which counties produce the most wheat in Kansas?'],
  ['The 10 counties that had the most people on July 1, 2025:','top ten counties by population','Rank the counties by population','How are the counties ranked by population?'],
  ['The 5 counties that had the fewest people on July 1, 2025:','What are the five smallest counties by population?'],
  [cows,'Which county has the most cows?','Which county raises the most beef?','Can you tell me which county has the most cattle?'],
  ['Hamilton County had the most milk cows on January 1, 2026: 49,000.','Which county has the most dairy cows?'],
  ['Johnson County had the most people on July 1, 2025: 636,906.','which county in kansas has the most people','Which county is the biggest by population?','Which county has the most people right now?'],
  ['Wyandotte County had the most people in the 1900 census: 73,227.','What was the most populated county in 1900?'],
  ['Greeley County had the fewest people on July 1, 2025: 1,182.','Which county is the least populated?','Which county ranks last in population?'],
  ['Butler County has the most land: 1,430 square miles.','Name the largest county by area.','which kansas county is the largest in size'],
  ['- Butler County has the most land','Biggest county?','What\'s the biggest county in Kansas'],
  ['- Pottawatomie County grew the fastest from July 1, 2020, to July 1, 2025: up 6.9%.','What is the fastest growing county in Kansas?'],
  ['- Pottawatomie County grew the fastest from July 1, 2000, to July 1, 2025: up','Which county has grown the fastest since 2000?'],
  ['- Edwards County shrank the fastest from July 1, 2020, to July 1, 2025: down 8.6%.','Which county grew the least?','What county is shrinking the fastest?'],
  ['- Montgomery County lost the most people from July 1, 2020, to July 1, 2025: 1,224.','Which county lost the most people?'],
  ['Haskell County has the latest founding date: March 23, 1887.','What was the last county created?','What is the newest county in Kansas?'],
  ['Cherokee County gets the most rain and snow: 45.3 inches in an average year.','Where does it rain the most?','Which county is the wettest?'],
  ['Cowley County got the most rain and snow in 2025: 46.8 inches.','Which county had the most rain last year?'],
  ['- Sumner County is the warmest over the whole year: 58.2 °F on average.','What is the hottest county in Kansas?'],
  ['Clark County has the hottest July afternoons: 94.3 °F on average.','Which county has the hottest summers?'],
  ['Ford County has the most tornado records from 1950 to 2025: 115.','Where do most tornadoes hit in Kansas?','Which county gets hit by the most tornadoes?'],
  ['Harper County has had the most earthquakes from 1973 to 2025: 2,723.','where are the most earthquakes in kansas?'],
  ['Harper County had the most earthquakes in 2015: 1,303.','Which county had the most earthquakes in 2015?'],
  ['Sumner County had the strongest earthquake since 1973: magnitude 4.9, on November 12, 2014.','Which county had the largest earthquake?'],
  ['Jewell County had the largest share of people aged 65 or older on July 1, 2025: 32.2%.','Which county has the most people 65 and older?'],
  ['Yes. '+cows,'Is Haskell the top cattle county?'],
  ['Haskell County had more cattle on January 1, 2026: 395,000, against 295,000 in Scott County. They rank 1st and 2nd of 105.','Which has more cattle, Haskell or Scott County?'],
  ['No. Sumner County grew more winter wheat in 2025: 12,358,000 bushels, against 8,957,000 in Reno County.','Did Reno County grow more wheat than Sumner County in 2025?'],
  ['Sumner County grew more winter wheat in 2025: 12,358,000 bushels, against 8,957,000 in Reno County.','compare wheat in reno and sumner counties','Reno County vs Sumner County wheat'],
  ['Reno County grew 8,957,000 bushels of winter wheat in 2025, which ranks 2nd of the 71 counties with a figure.','How much wheat does Reno County grow?','How does Reno County rank in wheat?'],
  ['KFM has no figure on winter wheat for Johnson County in 2025. This is the newest one it has: Johnson County grew 73,400 bushels of winter wheat in 2020','How much wheat does Johnson County grow?'],
  ['Finney County had 15,092 people in the 1950 census, which ranks 35th of 105.','What was the population of Finney County in 1950?'],
  ['Reno County has Hutchinson as its largest town, with 40,006 people in the 2020 census','What is the largest town in Reno County?'],
  ['Harper County had its strongest earthquake since 1973 on October 2, 2014, at magnitude 4.3','What was the strongest earthquake in Harper County?'],
  ['Greeley County has no earthquake on record since 1973.','What was the strongest earthquake in Greeley County?'],
  ['- Reno County shrank by 0.6% from July 1, 2020, to July 1, 2025','Has Reno County grown?','How has the population of Reno County changed?'],
 ])for(const question of questions){
  const found=reply(question);assert.equal(found?.reason,'CHECKED_LIST_ONLY',question);
  assert.ok(found.text.startsWith(start),`${question}\n${found.text}`);
 }
});

test('a question that asks for more than a figure goes to the AI, with the figures',()=>{
 for(const [question,...figures] of [
  ['Which county grows the most wheat and why?','Sumner County grew the most winter wheat in 2025: 12,358,000 bushels.'],
  ['Why does Sumner County grow so much wheat?','Sumner County grew 12,358,000 bushels of winter wheat in 2025, which ranks 1st of the 71 counties with a figure.'],
  ['Tell me about the largest county','Butler County has the most land: 1,430 square miles.','Butler County, Kansas: in southeast Kansas.'],
  ['How many people live in the county with the most wheat?','Sumner County grew the most winter wheat in 2025','Sumner County had 22,312 people on July 1, 2025'],
  ['What is the most wheat Reno County has grown?','Its highest figure on file, from 1926 to 2025, was'],
  ['Which county is best for wheat?','Sumner County grew the most winter wheat in 2025'],
  ['Can I grow corn in Reno County?','Reno County grew 10,886,000 bushels of corn in 2025'],
  ['What do people do in Reno County?','Reno County, Kansas: in south-central Kansas.'],
  ['Which counties have more cattle than people?','Haskell County had the most cattle on January 1, 2026: 395,000.'],
 ]){
  assert.equal(reply(question),null,question);
  const {text}=countyFactsFor(question,{now});assert.ok(text.startsWith(FACTS_INTRO+'\n'),question);
  for(const figureLine of figures)assert.ok(text.includes(figureLine),`${question} ${figureLine}\n${text}`);
 }
 // No county is asked about, or only a town is.
 for(const question of ['What is the highest point in Kansas?','How many people live in Topeka?','How many people live in Kansas?','Write a poem about wheat.','What is the best county to live in?','Which county is the most beautiful?','Who is the richest person in Kansas?','What is the most rice?'])assert.equal(reply(question),null,question);
 for(const question of ['How many people live in Kansas?','Write a poem about wheat.'])assert.equal(countyFactsFor(question,{now}).text,'',question);
});

test('the price of a house, an average harvest and a name that a town shares are not answered with the nearest figure',async()=>{
 for(const question of ['How much is a house in Reno County?','How much does a home cost in Reno County?'])assert.match(first(reply(question).text),/^Reno County had a median home value of \$/,question);
 // The newest harvest is not the average one. What the tables hold as an average does answer.
 for(const question of ['What is the average wheat harvest in Reno County?','How much wheat does Reno County grow on average?','How many cattle does Reno County have on average?']){
  assert.equal(reply(question),null,question);assert.ok(countyFactsFor(question,{now}).text.includes('Reno County'),question);
 }
 for(const [question,says] of [['What is the average rainfall in Reno County?',/inches of rain and snow in an average year/],['What is the average farm size in Reno County?',/acres on average/],['What is the average wheat yield in Reno County?',/^Reno County averaged [\d.]+ bushels of winter wheat an acre/],['What is the annual wheat harvest in Reno County?',/^Reno County grew /]])assert.match(first(reply(question).text),says,question);
 // "Shawnee" is also a city in Johnson County, and "Leavenworth" the city in its own county. Search says both.
 const towns=new Set((await table('kansas-places-v1/places.csv')).filter(row=>row.last_counted).map(row=>row.name));
 // Gove City and Lincoln Center go by the county's name too.
 for(const seat of ['Gove','Lincoln'])towns.add(seat);
 for(const {county} of COUNTIES){
  assert.equal(reply(`How many people live in ${county}?`)===null,towns.has(county),county);
  assert.match(first(reply(`How many people live in ${county} County?`).text),new RegExp(`^${county} County had [\\d,]+ people`),county);
 }
});

test('what KFM does not rank, or has no figures for, gets a fixed note and not a guess',()=>{
 for(const question of ['Which county has the most crime?','Which is the safest county in Kansas?','What is the most dangerous county in Kansas?','Which county has the highest murder rate?','Which county had the most tornado deaths?','Which county had the most tornado damage?','Which county had the deadliest tornado?','Which county had the worst flood?']){
  const found=reply(question);assert.equal(found.reason,'SITE_NOTE',question);assert.ok(found.text.startsWith('KFM does not rank counties by crime, poverty, deaths or damage.\n\n'),question);
  assert.doesNotMatch(found.text.replace('105 Kansas counties',''),/\w+ County\b|\d/,question+' names no county and gives no figure');
 }
 for(const question of ['Which county is the poorest?','Which county has the most poverty?'])assert.match(reply(question).text,/^KFM does not rank .* ask which county has the lowest or the highest household income\.$/);
 for(const question of ['Which county has the most dentists?','Which county grew the most alfalfa?','Which county has the most oil?','Which county has the highest elevation?','Which county had the biggest tornado?','Which counties have more than 100,000 people and 50,000 cattle?','Which county has the lowest taxes?'])
  assert.match(reply(question)?.text??'',/^The chat cannot look that up in KFM’s tables, so it will not guess\.\n\nIt can compare the 105 Kansas counties by land, people, growth/,question);
 assert.match(reply('Which county in western Kansas has the most cattle?').text,/^The chat cannot look up exactly that, so it will not guess\. This is the nearest answer in KFM’s tables, for the whole state\.\n\nHaskell County/);
 assert.match(reply('What is the biggest county in the United States?').text,/^KFM covers Kansas only, so this is the answer for the 105 Kansas counties\.\n\n- Butler County/);
});

test('Kansas only: a county in another state is not looked up and not denied',()=>{
 const missouri=reply('Tell me about Barton County, Missouri.');
 assert.equal(missouri.reason,'SITE_NOTE');
 assert.equal(missouri.text,'KFM covers Kansas only, so it has nothing to say about a county in another state.\n\nKansas has a Barton County too. Its county seat is Great Bend. To ask about that one, write “Barton County, Kansas”.');
 for(const question of ['Which county in Missouri has the most people?','What is the largest county in Colorado?','What is the county seat of Jackson County, Missouri?','Is there a Barton County in Missouri?','What about Cass County, Missouri?'])assert.ok(reply(question)?.text.startsWith('KFM covers Kansas only, so it has nothing to say'),question);
 // Kansas is part of these questions, so they are not refused.
 for(const question of ['Compare Johnson County, Kansas and Johnson County, Missouri','Which Kansas counties border Missouri?','Did people from Barton County, Missouri settle Kansas?'])assert.equal(reply(question),null,question);
});

test('for the weather now, the chat points to the page that has it',()=>{
 for(const [question,url] of [['How hot is it in Reno County right now?','/counties/reno#county-today'],['Is it raining in Ellis County?','/counties/ellis#county-today'],['Is there a tornado warning in Butler County?','/counties/butler#county-today'],['What is the temperature in Hays today?','/counties/ellis#county-today'],['Which county is the hottest right now?','/counties'],['Which county got the most rain this week?','/counties']]){
  const found=reply(question);assert.equal(found?.reason,'SITE_NOTE',question);assert.ok(found.text.startsWith('The chat has no live weather. Each county page has it under “Today”: the latest report'),question);assert.deepEqual(LINKS(found),[url],question);
 }
 assert.match(reply('How much rain does Reno County get?').text,/^Reno County gets 30\.5 inches of rain and snow in an average year/);
 for(const question of ['Why is it so hot in Reno County today?','What was the weather in Reno County in 1936?','Is Haskell County a dry county today?'])assert.equal(reply(question),null,question);
});

// ---- Every answer ----
const HAVE_NO_LIMIT=new Set([...NO_LIMIT,'growth','gain','town']);
/** One question for each measure, both ends, a list, a place, one county, two counties, limits and a check, and the last over many years. */
const EVERY=Object.keys(MEASURES).flatMap(id=>['MOST','LEAST'].flatMap(end=>{
 if(!MEASURES[id][end==='MOST'?'high':'low'])return [];
 const row=name=>COUNTIES.find(item=>item.county===name),base={measures:[id],ends:[end],topics:[{id,end}],led:[id],asked:true,counties:[],top:null,nth:null,ranked:false,exact:true,asksFigure:true,left:[],yesOrNo:false,less:false,time:{year:null,ago:null,span:null,period:false,since:null,last:null,long:false,ever:false}};
 return [{...base,kind:'first'},{...base,kind:'list',top:20},{...base,kind:'place',nth:2},{...base,kind:'each',counties:[row('Chautauqua'),row('Pottawatomie'),row('Leavenworth')]},{...base,kind:'among',counties:[row('Chautauqua'),row('Pottawatomie')]},{...base,kind:'check',counties:[row('Leavenworth')],yesOrNo:true},
  {...base,kind:'among',gap:true,counties:[row('Reno'),row('Sedgwick')]},{...base,kind:'first',none:true},{...base,kind:'list',none:true},...id==='gain'||id==='growth'?[{...base,kind:'count'}]:[],
  // Limits that all counties, a few and none are past.
  ...HAVE_NO_LIMIT.has(id)?[]:[0,40,1000,1e9].flatMap(value=>[true,false].flatMap(over=>[true,false].flatMap(equal=>[{...base,kind:'over',bound:{over,equal,value,to:null}},{...base,kind:'each',bound:{over,equal,value,to:null},counties:[row('Reno')],yesOrNo:true}]))),
  ...HAVE_NO_LIMIT.has(id)?[]:[[0,1e9],[20,60],[1000,60000]].map(([value,to])=>({...base,kind:'over',bound:{over:true,equal:true,value,to}})),
  ...[{ever:true,said:'always'},{ever:true,said:'once'},{ever:true,said:'usually'},{ever:true,said:null},{ever:true,said:null,record:true},{ever:true,said:null,record:true,single:true},{since:2000},{last:10},{span:[1990,2000]},{span:[1890,1940]},{span:[1930,1939],period:true},{span:[2020,2029],period:true},{span:[1800,1899],period:true},{span:[1900,1999],period:true},{ago:0},{ago:1},{ago:100},{long:true}].flatMap(when=>{
   const time={...base.time,said:null,...when};
   return [{...base,time,kind:'first'},{...base,time,kind:'place',nth:2},{...base,time,kind:'check',counties:[row('Johnson')],yesOrNo:true},{...base,time,kind:'check',nth:2,counties:[row('Reno')],yesOrNo:true},{...base,time,kind:'among',counties:[row('Reno'),row('Sedgwick')],yesOrNo:true}];
  })];
}));
test('every answer gives the source and how many counties have a figure, fits the reply and passes the browser’s check',()=>{
 let longest=0;
 for(const plan of EVERY){
  const found=answerPlan(plan,now),what=`${plan.kind} ${plan.topics[0].id} ${plan.topics[0].end}`;
  assert.ok(found,what);
  assert.match(found.text,/\bSources?: [A-Z\d].*\./i,what);assert.match(found.text,/\b(?:all 105 counties|\d+ of the 105 counties have a figure)/i,what);
  assert.doesNotMatch(found.text,/undefined|null|NaN|\[object|\.\.|  | ,|\$-|Infinity/,what+': '+found.text);
  assert.ok(found.references.length>0&&found.references.length<=4,what);
  if(found.text.includes('The map linked below'))assert.match(found.references[0].url,/^\/counties\?by=\w+#county-atlas$/,what+' the map has this measure');
  const bytes=Buffer.byteLength(found.text);longest=Math.max(longest,bytes);assert.ok(bytes<=4096,`${what} ${bytes} bytes`);
  validateAIResponse('jobs/x',{id:'x',state:'completed',mode:'explore',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'CHECKED_LIST_ONLY',contextLimited:false,outputLimited:false,truncated:false,sourceSummary:found.text},context:{label:'Kansas counties compared',boundary:'Figures',references:found.references}},origin);
 }
 assert.ok(EVERY.length>400&&longest>1000,`${EVERY.length} answers, the longest has ${longest} bytes`);
 // Too much for one reply is cut down, and says so.
 const everyone=COUNTIES.map(({county})=>county).join(', ')+' counties';
 for(const question of ['What are the top 20 counties by population, wheat, corn, cattle and rain?',`What is the population of ${everyone}?`,`Compare ${everyone} by income`,`How old are ${everyone}?`]){
  const {text}=reply(question);assert.match(text,/^This is only part of the answer, because a reply has room for a few things at a time\.\n\n/,question.slice(0,60));assert.ok(Buffer.byteLength(text)<=4096,question.slice(0,60));
 }
});

test('the cards under a reply from the AI pass the browser’s check, for every measure and every county',()=>{
 const shown=question=>{
  const {cards,text}=countyFactsFor(question,{now});assert.ok(cards.length>0&&cards.length<=16,question);
  assert.doesNotMatch(text+JSON.stringify(cards),/undefined|null|NaN|\[object|\.\.|  | ,|\$-|Infinity/,question);
  validateAIResponse('jobs/x',{id:'x',state:'completed',mode:'explore',deadline:0,result:{outcome:'ABSTAIN',reasonCode:'UNVERIFIED_AI_DISCUSSION',contextLimited:false,outputLimited:false,truncated:false,interpretation:'A reply.',checkedFacts:cards},context:null},origin);
  return cards;
 };
 const others=['Which county has the highest home values?','Which county has the lowest rent?','Which county has the most bridges?','Which county had the strongest earthquake?','Which county has the fewest earthquakes?','Which county has the largest town?','Which county is the oldest?','Which county is the newest?','Which county is the most educated?','Which county has the most crowded towns, by people per square mile?','Which county has the most dairy cows?','Which county has the highest wheat yield?'];
 for(const question of [...Object.values(QUESTIONS).flat(),...others]){
  const [first]=shown('Explain why. '+question);assert.ok(first.rows.some(([label,value])=>label==='Counties with a figure'&&/^\d+ of 105$/.test(value)),question);assert.ok(first.rows.some(([label,value])=>label==='Source'&&value),question);
 }
 for(const {county,slug} of COUNTIES){
  const cards=shown(`Why does ${county} County have so much wheat, corn, cattle and rain?`);
  assert.deepEqual(cards.map(({title,url})=>[title,url]),[[county+' County','/counties/'+slug]],county);assert.ok(cards[0].rows.length>=7,county);
 }
});

test('every link leads to a map, a county, a section and a download that exist',async()=>{
 const pages=(await Promise.all((await readdir(new URL('../app/counties/',import.meta.url))).filter(name=>name.endsWith('.tsx')).map(name=>file('app/counties/'+name)))).join('\n');
 const [downloads,records]=await Promise.all(['app/dataset-downloads.ts','app/kansas-records.generated.json'].map(file)),recordSections=JSON.parse(records).sections.map(({id})=>id);
 const slugs=new Set(COUNTIES.map(({slug})=>slug)),links=new Set(EVERY.flatMap(plan=>answerPlan(plan,now).references.map(({url})=>url)));
 for(const url of links){
  const [,path,by,anchor]=url.match(/^(\/[a-z/]+)(?:\?by=(\w+))?(?:#([a-z\d-]+))?$/);
  // tests/county-atlas.test.mjs compares every map with these figures.
  if(by)assert.equal(url,`/counties?by=${by}#county-atlas`);
  if(path.startsWith('/counties')){assert.ok(path==='/counties'||slugs.has(path.slice(10)),url);if(anchor)assert.ok(pages.includes(`id="${anchor}"`),url);}
  else if(path==='/datasets')assert.ok(downloads.includes(`"${anchor.replace(/^dataset-/,'county-')}": {`),url);
  else{assert.equal(path,'/records');assert.ok(recordSections.includes(anchor.replace(/^records-/,'')),url);}
 }
 assert.ok(links.size>100,links.size+' links');
});
