// What the public chat can compare Kansas counties by.
//
// The figures come from the tables behind the county pages (app/*.generated.json), each built from a released dataset
// whose checksums are checked first, so the chat and the pages cannot disagree. A figure that a source did not publish
// is null: it is left out and counted as missing, never read as zero. Figures are compared as they are shown, so two
// counties that show the same figure tie.
import AGE from '../app/kansas-county-age.generated.json' with {type:'json'};
import CATTLE from '../app/kansas-county-cattle.generated.json' with {type:'json'};
import CLIMATE from '../app/kansas-county-climate.generated.json' with {type:'json'};
import CROPS from '../app/kansas-county-crops.generated.json' with {type:'json'};
import FARMS from '../app/kansas-county-farms.generated.json' with {type:'json'};
import HISTORY from '../app/county-history.generated.json' with {type:'json'};
import INCOME from '../app/kansas-county-income.generated.json' with {type:'json'};
import JOBS from '../app/kansas-county-jobs.generated.json' with {type:'json'};
import PAGES from '../app/county-facts.generated.json' with {type:'json'};
import POPULATION from '../app/kansas-county-population.generated.json' with {type:'json'};
import QUAKES from '../app/kansas-county-earthquakes.generated.json' with {type:'json'};
import STORMS from '../app/kansas-county-storms.generated.json' with {type:'json'};
import FACTS from './kansas-county-facts.generated.json' with {type:'json'};

export const COUNTIES=Object.freeze(PAGES.counties.map(({fips,name,slug})=>Object.freeze({fips,slug,county:name.replace(/ County$/,'')})));
const PAGE=new Map(PAGES.counties.map(county=>[county.fips,county])),CENSUS=new Map(HISTORY.counties.map(county=>[county.fips,new Map(county.population)]));
const NAME=new Map(COUNTIES.map(row=>[row.fips,row.county]));

export const whole=value=>Math.round(value).toLocaleString('en-US');
const one=value=>value.toLocaleString('en-US',{minimumFractionDigits:1,maximumFractionDigits:1}),dollars=value=>'$'+whole(value),percent=value=>(value<1000?one(value):whole(value))+'%';
export const day=iso=>new Date(iso+'T00:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',year:'numeric',month:'long',day:'numeric'});
const DAY=86400000,sum=list=>list.reduce((total,value)=>total+value,0),mean=list=>sum(list)/list.length;
/** A table's list of yearly figures, read by year. */
const yearly=(first,read)=>(fips,year)=>read(fips)?.[year-first]??null;

// What a measure holds. The first six are needed, the rest only where they apply.
//   at(fips, year)          the figure, or null where none was published
//   digits                  the decimals shown
//   high, low               the words for each end: after one county's name, after several, and the rest
//   more, less              the words for a comparison
//   when(year)              the words for the time
//   amount(value, row)      the figure with its unit; brief(value, row) without; tells(value, row) is said of one county
//   source(year)            who published it; owner is who left a figure out
//   first, last             the years it covers, when it has a figure for each year; every, from when on there is one a year
//   since                   true for a change since an earlier year, which at(), when() and source() then get as well
//   named                   what it is called
//   by, page                its map on /counties, or another page with the order of the counties
//   section, dataset        its place on a county's own page, and its card on /datasets
//   note                    a limit worth knowing
//   tied                    what counties tie for, when high and low do not say it
//   turned                  the words when a change goes the other way from what high and low say
//   next(value)             the words for the next county's figure
//   ranks(before, sharing)  a county's place in words
//   beside(year)            the words for the time when another source stands next to this one; tag(year) are the short ones
//   covers, missing(count)  what is said of full and of missing counties, when "have a figure" is not it
//   none, absent            what is said of a county with zero, and of one without a figure
//   margin(fips), range()   its margin of error; spread(margin) words it when brief() does not suit
const PEOPLE_FIRST=POPULATION.source.years[0],PEOPLE_LAST=POPULATION.source.years[1];
/** Yearly estimates since 1980 and, before them, the census every ten years. */
const people=(fips,year)=>year<PEOPLE_FIRST?CENSUS.get(fips)?.get(year)??null:POPULATION.counties[fips].people[year-PEOPLE_FIRST]??null;
const byCensus=year=>year<=PEOPLE_FIRST,onDay=year=>byCensus(year)?`the ${year} census`:`July 1, ${year}`;
/** The censuses of 1860 to 1880 counted fewer counties, because the rest were not founded or not yet settled as counties. */
const notCounted=when=>count=>`The other ${count} have no census count for ${when}, which does not mean zero: many counties were founded or organized later.`;
/** The county pages say the same beside their census counts. */
const movingLines=year=>year<1890?'Before about 1890 county lines often moved between censuses, so early counts do not cover the same land as later ones.':'';
const bothCounts=(year,from)=>[...(byCensus(from)?['census counts']:[]),...(byCensus(year)?[]:[ESTIMATES])].join(' and ');
const squareMiles=fips=>FARMS.counties[fips].landArea/640;
const ESTIMATES='Census Bureau population estimates',NOAA='NOAA county climate estimates',NASS='USDA National Agricultural Statistics Service county estimates',FARM_CENSUS='2022 Census of Agriculture';
const has=phrase=>['has','have',phrase],had=phrase=>['had','had',phrase],in2=year=>` in ${year}`,july=year=>` on July 1, ${year}`;

const CROP_NAMES={wheat:['winter_wheat','winter wheat'],corn:['corn','corn'],sorghum:['sorghum','grain sorghum'],soybeans:['soybeans','soybeans']};
const cropMeasures=Object.entries(CROP_NAMES).flatMap(([id,[key,name]])=>{
 const kernel=name.replace('soybeans','soybean'),least=id==='soybeans'?'the fewest bushels of soybeans':`the least ${name}`,less=id==='soybeans'?'fewer bushels of soybeans':`less ${name}`;
 const first=CROPS.source.firsts[key],read=field=>yearly(first,fips=>CROPS.counties[fips]?.crops[key]?.[field]);
 const shared={first,last:CROPS.source.last,when:in2,source:()=>NASS,owner:'The USDA',section:['county-crops','crops'],dataset:'crops',
  ...(id==='corn'?{note:'This is corn for grain, not silage.'}:{})};
 return [
  [id,{...shared,at:read('production'),digits:0,high:['grew','grew',`the most ${name}`],low:['grew','grew',least],more:`more ${name}`,less,
   amount:value=>whole(value)+' bushels',brief:whole,tells:value=>`grew ${whole(value)} bushels of ${name}`,by:id,named:name}],
  [id+'Yield',{...shared,at:read('yield'),digits:1,high:had(`the highest ${kernel} yield`),low:had(`the lowest ${kernel} yield`),more:`a higher ${kernel} yield`,less:`a lower ${kernel} yield`,
   amount:value=>one(value)+' bushels an acre',brief:one,tells:value=>`averaged ${one(value)} bushels of ${name} an acre`,named:kernel+' yield'}],
  [id+'Acres',{...shared,at:read('harvested'),digits:0,high:['harvested','harvested',`the most acres of ${name}`],low:['harvested','harvested',`the fewest acres of ${name}`],more:`more acres of ${name}`,less:`fewer acres of ${name}`,
   amount:whole,brief:whole,tells:value=>`harvested ${whole(value)} acres of ${name}`,named:'acres of '+name}],
 ];
});
const cattle=(key,name,extra={})=>({first:CATTLE.source.years[0],last:(key==='feed'?CATTLE.source.feedYears:CATTLE.source.years)[1],at:yearly(CATTLE.source.years[0],fips=>CATTLE.counties[fips]?.[key]),digits:0,
 high:had(`the most ${name}`),low:had(`the fewest ${name}`),more:`more ${name}`,less:`fewer ${name}`,when:year=>` on January 1, ${year}`,amount:whole,brief:whole,
 tells:value=>`had ${whole(value)} ${key==='all'?'cattle and calves':name}`,source:()=>NASS,owner:'The USDA',section:['county-cattle','cattle'],dataset:'cattle',named:name,...extra});

/** A figure from the American Community Survey, with its 90% margin of error. */
const PERIOD=PAGES.counties[0].latest.period.replace('–',' to ');
const survey=(key,words)=>({at:fips=>PAGE.get(fips).latest[key][0],margin:fips=>PAGE.get(fips).latest[key][1],when:()=>` in the American Community Survey for ${PERIOD}`,tag:()=>`, ${PERIOD} survey`,
 source:()=>`Census Bureau American Community Survey, ${PERIOD}`,owner:'The Census Bureau',...words});
const incomeWords={digits:0,high:had('the highest median household income'),low:had('the lowest median household income'),more:'a higher median household income',less:'a lower median household income',amount:dollars,brief:dollars,tells:value=>`had a median household income of ${dollars(value)}`,
 section:['county-income','income'],named:'median household income'};
const ageWords={digits:1,high:had('the highest median age'),low:had('the lowest median age'),more:'a higher median age',less:'a lower median age',amount:value=>one(value)+' years',brief:one,tells:value=>`had a median age of ${one(value)} years`,section:['county-age','age'],named:'median age'};
const share=(key,who)=>({first:AGE.source.years[0],last:AGE.source.years[1],at:yearly(AGE.source.years[0],fips=>AGE.counties[fips]?.[key]),digits:1,high:had(`the largest share of people ${who}`),low:had(`the smallest share of people ${who}`),
 more:`a larger share of people ${who}`,less:`a smaller share of people ${who}`,when:july,amount:percent,brief:percent,tells:value=>`had ${percent(value)} of its people ${who}`,
 source:()=>ESTIMATES,section:['county-age','age'],dataset:'age',named:`share of people ${who}`,note:'This compares shares of each county’s people, not numbers of people.'});

const normals=fips=>CLIMATE.counties[fips].normals,CLIMATE_YEARS=CLIMATE.source.years,NORMAL=CLIMATE.source.normalsPeriod.join(' to ');
const climate={section:['county-climate','climate'],dataset:'climate',source:()=>`${NOAA}, average of ${NORMAL}`,when:()=>'',note:'These are modelled county averages, not readings from one weather station.'};
const degrees=value=>one(value)+' °F';
const storms=(key,name,first)=>({at:fips=>STORMS.counties[fips].groups[key],digits:0,high:has(`the most ${name} records`),low:has(`the fewest ${name} records`),more:`more ${name} records`,less:`fewer ${name} records`,when:()=>` from ${first} to ${STORMS.source.years[1]}`,
 amount:whole,brief:whole,tells:value=>`has ${whole(value)} ${name} records`,source:()=>'NOAA Storm Events',section:['county-storms','storms'],dataset:'storms',covers:'The records cover all 105 counties.',by:key==='tornado'?'tornadoes':key,named:name+' records'});
const QUAKE_YEARS=QUAKES.source.years,strongest=fips=>QUAKES.counties[fips]?.strongest[0]??null;
const span=(from,to)=>` from ${byCensus(from)?'':'July 1, '}${from}${byCensus(from)?'':','} to ${byCensus(to)?'':'July 1, '}${to}`;

const foundedOn=value=>day(new Date(-value*DAY).toISOString().slice(0,10));
/** ", as Breckinridge County", and what became of a county that was founded twice. */
const foundedAgain=row=>{const {foundedAs,again}=FACTS.counties[row.county];return (foundedAs?`, as ${foundedAs} County`:'')
 +again.map(({dissolved,founded})=>dissolved?`, dissolved in ${dissolved.slice(0,4)} and founded again on ${day(founded)}`:`, and founded again on other land on ${day(founded)}`).join('');};

export const MEASURES=Object.freeze(Object.fromEntries(Object.entries({
 land:{at:squareMiles,digits:0,high:has('the most land'),low:has('the least land'),more:'more land',less:'less land',when:()=>'',amount:value=>whole(value)+' square miles',brief:whole,tells:value=>`has ${whole(value)} square miles of land`,
  source:()=>FARM_CENSUS,dataset:'farms',by:'land',named:'land'},
 people:{first:1860,last:PEOPLE_LAST,every:PEOPLE_FIRST,at:people,digits:0,high:had('the most people'),low:had('the fewest people'),more:'more people',less:'fewer people',when:year=>byCensus(year)?` in ${onDay(year)}`:` on ${onDay(year)}`,amount:whole,brief:whole,
  tells:value=>`had ${whole(value)} people`,source:year=>byCensus(year)?'census counts':ESTIMATES,missing:notCounted('that year'),note:movingLines,section:['county-population','population'],dataset:'population',by:'population',named:'people'},
 density:{at:fips=>people(fips,PEOPLE_LAST)/squareMiles(fips),digits:1,high:had('the most people to the square mile'),low:had('the fewest people to the square mile'),more:'more people to the square mile',less:'fewer people to the square mile',when:()=>july(PEOPLE_LAST),amount:one,brief:one,
  tells:value=>`had ${one(value)} people to the square mile`,source:()=>`${ESTIMATES} divided by the land area in the ${FARM_CENSUS}`,section:['county-population','population'],dataset:'population',named:'people to the square mile'},
 // Both ends of growth are changes since an earlier year, `from`.
 growth:{first:1860,last:PEOPLE_LAST,since:true,at:(fips,year,from)=>{const now=people(fips,year),then=people(fips,from);return now===null||!then?null:(now/then-1)*100;},digits:1,high:['grew','grew','the fastest'],low:['shrank','shrank','the fastest'],tied:['the fastest growth','the fastest decline'],more:'faster growth',less:'slower growth',
  when:(year,from)=>span(from,year),tells:value=>value===0?'stayed the same size':`${value>0?'grew':'shrank'} by ${percent(Math.abs(value))}`,amount:value=>value===0?'no change':(value>0?'up ':'down ')+percent(Math.abs(value)),brief:value=>percent(Math.abs(value)),turned:{high:['shrank','shrank','the least'],low:['grew','grew','the least'],other:value=>`${value>0?'growth':'a decline'} of ${percent(Math.abs(value))}`},source:bothCounts,missing:notCounted('one of these years'),note:(year,from)=>movingLines(from),section:['county-population','population'],dataset:'population',by:'growth',named:'population growth'},
 gain:{first:1860,last:PEOPLE_LAST,since:true,at:(fips,year,from)=>{const now=people(fips,year),then=people(fips,from);return now===null||then===null?null:now-then;},digits:0,high:['gained','gained','the most people'],low:['lost','lost','the most people'],tied:['the largest gain in people','the largest loss of people'],more:'a larger gain in people',less:'a smaller gain in people',
  when:(year,from)=>span(from,year),tells:value=>value===0?'neither gained nor lost people':`${value>0?'gained':'lost'} ${whole(Math.abs(value))} people`,amount:value=>whole(Math.abs(value)),brief:value=>whole(Math.abs(value)),turned:{high:['lost','lost','the fewest people'],low:['gained','gained','the fewest people'],other:value=>`${value>0?'a gain':'a loss'} of ${whole(Math.abs(value))}`},source:bothCounts,missing:notCounted('one of these years'),note:(year,from)=>movingLines(from),section:['county-population','population'],dataset:'population',page:['/records#records-people','Kansas records: people'],named:'population growth'},
 ageSurvey:survey('medianAge',{...ageWords,by:'age'}),
 age:{...ageWords,first:AGE.source.medianYears[0],last:AGE.source.medianYears[1],at:yearly(AGE.source.years[0],fips=>AGE.counties[fips]?.median),when:july,beside:year=>` in the Census Bureau’s estimates for July 1, ${year}`,tag:year=>`, ${year} estimate`,
  source:()=>ESTIMATES,dataset:'age'},
 older:share('older','aged 65 or older'),young:share('young','under 20'),
 incomeSurvey:survey('medianIncome',{...incomeWords,by:'income'}),
 income:{...incomeWords,first:INCOME.source.years[0],last:INCOME.source.years[1],at:yearly(INCOME.source.years[0],fips=>INCOME.counties[fips]?.income),
  range:(fips,year)=>[INCOME.counties[fips].incomeLo[year-INCOME.source.years[0]],INCOME.counties[fips].incomeHi[year-INCOME.source.years[0]]],when:in2,beside:year=>` in the Small Area Income and Poverty Estimates for ${year}`,tag:year=>`, ${year} estimate`,
  source:()=>'Census Bureau Small Area Income and Poverty Estimates',owner:'The Census Bureau',dataset:'income'},
 ...Object.fromEntries(cropMeasures),
 cattle:cattle('all','cattle',{by:'cattle'}),beefCows:cattle('beef','beef cows'),milkCows:cattle('milk','milk cows'),feedlots:cattle('feed','cattle on feed'),
 rain:{...climate,at:fips=>sum(normals(fips).precip),digits:1,high:['gets','get','the most rain and snow'],low:['gets','get','the least rain and snow'],more:'more rain and snow',less:'less rain and snow',amount:value=>one(value)+' inches in an average year',brief:value=>one(value)+' inches',
  tells:value=>`gets ${one(value)} inches of rain and snow in an average year`,by:'rain',named:'rain and snow'},
 rainIn:{...climate,first:CLIMATE_YEARS[0],last:CLIMATE_YEARS[1],at:yearly(CLIMATE_YEARS[0],fips=>CLIMATE.counties[fips].precip),digits:1,high:['got','got','the most rain and snow'],low:['got','got','the least rain and snow'],more:'more rain and snow',less:'less rain and snow',when:in2,
  amount:value=>one(value)+' inches',brief:one,tells:value=>`got ${one(value)} inches of rain and snow`,source:()=>NOAA,named:'rain and snow'},
 heat:{...climate,at:fips=>mean(normals(fips).temp),digits:1,high:['is','are','the warmest over the whole year'],low:['is','are','the coolest over the whole year'],tied:['the highest average temperature over the whole year','the lowest average temperature over the whole year'],more:'warmer over the whole year',less:'cooler over the whole year',amount:value=>degrees(value)+' on average',brief:degrees,
  tells:value=>`averages ${degrees(value)} over the whole year`,by:'temperature',named:'average temperature'},
 heatIn:{...climate,first:CLIMATE_YEARS[0],last:CLIMATE_YEARS[1],at:yearly(CLIMATE_YEARS[0],fips=>CLIMATE.counties[fips].temp),digits:1,high:['was','were','the warmest'],low:['was','were','the coolest'],tied:['the highest average temperature','the lowest average temperature'],more:'warmer',less:'cooler',when:year=>` over the whole of ${year}`,
  amount:value=>degrees(value)+' on average',brief:degrees,tells:value=>`averaged ${degrees(value)}`,source:()=>NOAA,named:'average temperature'},
 july:{...climate,at:fips=>normals(fips).high[6],digits:1,high:has('the hottest July afternoons'),low:has('the mildest July afternoons'),more:'hotter July afternoons',less:'milder July afternoons',amount:value=>degrees(value)+' on average',brief:degrees,
  tells:value=>`averages ${degrees(value)} on July afternoons`,named:'July afternoons'},
 january:{...climate,at:fips=>normals(fips).temp[0],digits:1,high:has('the mildest January'),low:has('the coldest January'),more:'a milder January',less:'a colder January',amount:value=>degrees(value)+' on average',brief:degrees,
  tells:value=>`averages ${degrees(value)} in January`,named:'January temperature'},
 warming:{...climate,at:fips=>{const {temp}=CLIMATE.counties[fips],[from,to]=CLIMATE.source.baseline;return mean(temp.slice(-30))-mean(temp.slice(from-CLIMATE_YEARS[0],to-CLIMATE_YEARS[0]+1));},digits:1,high:['has warmed','have warmed','the most'],low:['has warmed','have warmed','the least'],tied:['the most warming','the least warming'],
  more:'more warming',less:'less warming',amount:degrees,brief:degrees,tells:value=>`has warmed by ${degrees(value)}`,source:()=>`${NOAA}, average of ${CLIMATE_YEARS[1]-29} to ${CLIMATE_YEARS[1]} against ${CLIMATE.source.baseline.join(' to ')}`,by:'warming',named:'warming'},
 tornadoes:{...storms('tornado','tornado',STORMS.source.years[0]),note:'Each record covers one county, so a tornado that crossed three counties counts once in each.'},
 hail:{...storms('hail','hail',1955),note:'Hail reports rise as more people report them.'},
 quakes:{at:fips=>QUAKES.counties[fips]?.earthquakes??0,digits:0,high:['has had','have had','the most earthquakes'],low:['has had','have had','the fewest earthquakes'],more:'more earthquakes',less:'fewer earthquakes',when:()=>` from ${QUAKE_YEARS.join(' to ')}`,amount:whole,brief:whole,
  none:'no earthquake on record',covers:'The catalog covers all 105 counties.',tells:value=>value?`has had ${whole(value)} earthquake${value===1?'':'s'}`:'has no earthquake on record',
  source:()=>'U.S. Geological Survey earthquake catalog',section:['county-earthquakes','earthquakes'],dataset:'earthquakes',by:'earthquakes',named:'earthquakes',note:'Counts are by where an earthquake started. Few small ones were located before 2014.'},
 quakesIn:{first:QUAKE_YEARS[0],last:QUAKE_YEARS[1],at:(fips,year)=>year<QUAKE_YEARS[0]||year>QUAKE_YEARS[1]?null:QUAKES.counties[fips]?.years.find(([at])=>at===year)?.[1]??0,digits:0,high:had('the most earthquakes'),low:had('the fewest earthquakes'),more:'more earthquakes',less:'fewer earthquakes',when:in2,
  amount:whole,brief:whole,none:'no earthquake on record',covers:'The catalog covers all 105 counties.',tells:value=>value?`had ${whole(value)} earthquake${value===1?'':'s'}`:'has no earthquake on record',source:()=>'U.S. Geological Survey earthquake catalog',section:['county-earthquakes','earthquakes'],dataset:'earthquakes',named:'earthquakes',
  note:'Counts are by where an earthquake started. Few small ones were located before 2014.'},
 strongestQuake:{at:fips=>strongest(fips)?.magnitude??null,digits:1,high:had(`the strongest earthquake since ${QUAKE_YEARS[0]}`),low:null,more:'a stronger earthquake',less:'a weaker strongest earthquake',absent:`no earthquake on record since ${QUAKE_YEARS[0]}`,when:()=>'',tag:()=>` since ${QUAKE_YEARS[0]}`,amount:(value,row)=>`magnitude ${one(value)}${row?`, on ${day(strongest(row.fips).date)}`:''}`,brief:value=>'magnitude '+one(value),
  tells:(value,row)=>`had its strongest earthquake since ${QUAKE_YEARS[0]} on ${day(strongest(row.fips).date)}, at magnitude ${one(value)}`,source:()=>'U.S. Geological Survey earthquake catalog',section:['county-earthquakes','earthquakes'],dataset:'earthquakes',named:'strongest earthquake',missing:count=>`The other ${count} counties have no earthquake on record since ${QUAKE_YEARS[0]}.`},
 // The earliest date is the "most", so the figure counts days backwards.
 founded:{at:fips=>-Date.parse(FACTS.counties[NAME.get(fips)].founded+'T00:00:00Z')/DAY,digits:0,high:has('the earliest founding date'),low:has('the latest founding date'),more:'an earlier founding date',less:'a later founding date',when:()=>'',
  amount:foundedOn,brief:foundedOn,tells:(value,row)=>`was founded on ${foundedOn(value)}${foundedAgain(row)}`,
  next:value=>`, founded on ${foundedOn(value)}`,ranks:(before,sharing)=>before?`Of the 105 counties, ${before} were founded earlier${sharing?` and ${sharing} on the same day`:''}.`:`No county was founded earlier, and ${sharing} others share that date.`,source:()=>'Newberry Library, Atlas of Historical County Boundaries',section:['county-history','history'],dataset:'history',covers:'All 105 counties have a date.',by:'created',named:'founding date',note:'A founding date is the date of the law that created the county.'},
 farms:{at:fips=>FARMS.counties[fips].farms,digits:0,high:had('the most farms'),low:had('the fewest farms'),more:'more farms',less:'fewer farms',when:()=>' in 2022',amount:whole,brief:whole,tells:value=>`had ${whole(value)} farms`,source:()=>FARM_CENSUS,section:['county-farms','farms'],dataset:'farms',named:'farms'},
 farmSize:{at:fips=>FARMS.counties[fips].landInFarms/FARMS.counties[fips].farms,digits:0,high:had('the largest farms on average'),low:had('the smallest farms on average'),more:'larger farms on average',less:'smaller farms on average',when:()=>' in 2022',amount:value=>whole(value)+' acres each',brief:value=>whole(value)+' acres',
  tells:value=>`had farms of ${whole(value)} acres on average`,source:()=>FARM_CENSUS,section:['county-farms','farms'],dataset:'farms',named:'farm size'},
 farmland:{at:fips=>FARMS.counties[fips].landInFarms,digits:0,high:had('the most farmland'),low:had('the least farmland'),more:'more farmland',less:'less farmland',when:()=>' in 2022',amount:value=>whole(value)+' acres',brief:whole,tells:value=>`had ${whole(value)} acres of farmland`,source:()=>FARM_CENSUS,section:['county-farms','farms'],dataset:'farms',named:'farmland'},
 degrees:survey('educationPct',{digits:1,spread:one,high:had('the largest share of adults with a bachelor’s degree or higher'),low:had('the smallest share of adults with a bachelor’s degree or higher'),more:'a larger share of adults with a bachelor’s degree or higher',less:'a smaller share of adults with a bachelor’s degree or higher',
  amount:percent,brief:percent,tells:value=>`had ${percent(value)} of its adults with a bachelor’s degree or higher`,section:['county-glance','at a glance'],page:['/records#records-survey','Kansas records: income, age, education and homes'],named:'adults with a bachelor’s degree or higher'}),
 homeValue:survey('medianHomeValue',{digits:0,high:had('the highest median home value'),low:had('the lowest median home value'),more:'a higher median home value',less:'a lower median home value',amount:dollars,brief:dollars,tells:value=>`had a median home value of ${dollars(value)}`,section:['county-glance','at a glance'],page:['/records#records-survey','Kansas records: income, age, education and homes'],named:'median home value'}),
 rent:survey('medianRent',{digits:0,high:had('the highest median rent'),low:had('the lowest median rent'),more:'a higher median rent',less:'a lower median rent',amount:value=>dollars(value)+' a month',brief:dollars,tells:value=>`had a median rent of ${dollars(value)} a month`,section:['county-glance','at a glance'],named:'median rent'}),
 jobs:{first:JOBS.source.years[0],last:JOBS.source.years[1],at:yearly(JOBS.source.years[0],fips=>JOBS.counties[fips]?.emp),digits:0,high:had('the most people on business payrolls'),low:had('the fewest people on business payrolls'),more:'more people on business payrolls',less:'fewer people on business payrolls',when:year=>` in March ${year}`,
  amount:whole,brief:whole,tells:value=>`had ${whole(value)} people on business payrolls`,source:()=>'Census Bureau County Business Patterns',owner:'The Census Bureau',section:['county-jobs','jobs'],dataset:'jobs',named:'people on business payrolls',
  note:'This leaves out the self-employed, most government workers and most farm workers.'},
 bridges:{at:fips=>PAGE.get(fips).bridges.records,digits:0,high:has('the most bridge records'),low:has('the fewest bridge records'),more:'more bridge records',less:'fewer bridge records',when:()=>'',amount:whole,brief:whole,tells:value=>`has ${whole(value)} bridge records`,
  source:()=>`Kansas Department of Transportation bridge inventory as of ${day(PAGES.sources.bridges.inventoryAsOf)}`,section:['county-bridges','bridges'],covers:'The inventory covers all 105 counties.',page:['/records#records-bridges','Kansas records: bridges'],named:'bridge records',note:'One bridge can have more than one record.'},
 town:{at:fips=>FACTS.counties[NAME.get(fips)].townPeople,digits:0,high:has('the largest town or city'),low:null,more:'a larger town or city',less:null,when:()=>'',amount:(value,row)=>`${row?FACTS.counties[row.county].town+', with ':''}${whole(value)} people in the ${FACTS.census} census`,brief:(value,row)=>row?`${FACTS.counties[row.county].town} (${whole(value)} people)`:whole(value),
  tells:(value,row)=>`has ${FACTS.counties[row.county].town} as its largest town, with ${whole(value)} people in the ${FACTS.census} census`,source:()=>'census counts',section:['county-towns','towns'],dataset:'towns',named:'largest town'},
}).map(([id,measure])=>[id,Object.freeze({id,...measure})])));

/** Its dataset's card on /datasets. The survey figures and the bridge inventory have none. */
export const datasetPath=measure=>measure.dataset?`/datasets#dataset-${measure.dataset}`:null;

// Sums of decimals come out a hair off (17.349999…), so the noise goes before the rounding.
const shown=(measure,value)=>value===null?null:Math.round(Number((value*10**measure.digits).toFixed(6)))/10**measure.digits;
/** One county's figure as it is shown, or null where none was published. */
export const figure=(measure,fips,year,from)=>shown(measure,measure.at(fips,year,from));
const standings=new Map();
/** The counties with a figure, highest first, in groups that show the same figure. `counted` is how many there are. */
export function standing(measure,year,from){
 const key=[measure.id,year,from].join(' ');
 if(!standings.has(key)){
  const rows=COUNTIES.map(row=>({row,value:figure(measure,row.fips,year,from)})).filter(item=>item.value!==null).sort((a,b)=>b.value-a.value);
  const groups=[];
  rows.forEach(({row,value},index)=>{if(groups.at(-1)?.value===value)groups.at(-1).rows.push(row);else groups.push({value,rank:index+1,rows:[row]});});
  standings.set(key,{groups,counted:rows.length});
 }
 return standings.get(key);
}
const years=new Map();
/** The years a measure has figures for, oldest first. Null for a measure with one figure per county. */
export function yearsOf(measure){
 if(!measure.first)return null;
 if(!years.has(measure.id))years.set(measure.id,Array.from({length:measure.last-measure.first+1},(_,n)=>measure.first+n).filter(year=>COUNTIES.some(({fips})=>(measure.since?people:measure.at)(fips,year)!==null)));
 return years.get(measure.id);
}
/** How many counties have a figure in a year. */
export const counted=(measure,year)=>standing(measure,year).counted;
/**
 * How often each county was at one end in these years, most often first. A year that counties share counts for each of them,
 * and a year with nothing at all, such as one without an earthquake, has no first county.
 */
export function timesFirst(measure,years,end='MOST'){
 const times=new Map();
 for(const year of years){
  const {value,rows}=standing(measure,year).groups.at(end==='MOST'?0:-1);
  if(value||end==='LEAST'||!measure.none)for(const row of rows)times.set(row,(times.get(row)??0)+1);
 }
 return [...times].map(([row,count])=>({row,count})).sort((a,b)=>b.count-a.count);
}
