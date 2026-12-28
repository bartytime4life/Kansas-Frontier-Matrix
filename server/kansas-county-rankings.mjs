// Answers the public chat's questions that compare Kansas counties, from the tables behind the county pages. The AI does
// not write these answers. Its memory of such things is poor: asked which county grows the most wheat, it named one that
// has never been first.
//
// kansas-county-questions.mjs reads the question and kansas-county-measures.mjs holds the figures. This file words the
// answer: the county, the next two, the year, the source and how many counties have a figure. Ties, sources that disagree
// and orders that are not certain are said, not hidden.
import {COUNTIES,MEASURES,datasetPath,figure,standing,timesFirst,yearsOf} from './kansas-county-measures.mjs';
import {comparisonIn} from './kansas-county-questions.mjs';

const ALL=COUNTIES.length;
// Below FEW counties a year says little about the state, so the latest year with at least MANY counties is added. The
// county pages use the same two numbers for the harvest.
const FEW=40,MANY=70;
const LONGEST_LIST=20,USUAL_LIST=10,SHORT_LIST=5,LONGEST_TIE=40;
/** Growth is measured from the last census year unless the question names another, as on /records. */
const GROWTH_FROM=2020;

const joined=list=>list.length<3?list.join(' and '):list.slice(0,-1).join(', ')+' and '+list.at(-1);
const called=row=>row.county+' County',calledAll=rows=>rows.length===1?called(rows[0]):joined(rows.map(row=>row.county))+' counties';
const PLACES='first second third fourth fifth sixth seventh eighth ninth tenth'.split(' ');
const numbered=n=>n+(n%100>10&&n%100<14?'th':['th','st','nd','rd'][n%10]??'th'),nth=n=>PLACES[n-1]??numbered(n);
const upper=text=>text[0].toUpperCase()+text.slice(1),unique=list=>[...new Set(list.filter(Boolean))],bullets=lines=>lines.map(line=>'- '+line).join('\n'),paragraphs=(...parts)=>parts.filter(Boolean).join('\n\n');

// ---- What to look up ----
/** The measures behind a word. Two in one entry are two sources for the same thing, two entries are two things it can mean. */
function meant(id,end,dated,single){
 return {
  size:[['land'],['people']],oldest:[['founded'],['ageSurvey','age']],growth:[['growth'],['gain']],gain:[['gain'],['growth']],
  age:[dated?['age']:['ageSurvey','age']],income:[dated?['income']:['incomeSurvey','income']],
  heat:dated?[['heatIn']]:single?[['heat']]:[['heat'],[end==='LEAST'?'january':'july']],rain:[[dated?'rainIn':'rain']],quakes:[[dated?'quakesIn':'quakes']],
 }[id]??[[id]];
}
/** Averages, totals and surveys that have another measure with a figure for each year. */
const YEARLY_TWIN={rain:'rainIn',heat:'heatIn',quakes:'quakesIn'},PAIRED_SURVEY=/^(?:ageSurvey|incomeSurvey)$/;
/** The year to look up, and what to say when it is not the one asked for or, for an `open` question, only one of many. */
function yearFor(measure,time,now,open){
 const years=yearsOf(measure),asked=time.year??(time.ago===null?null:new Date(now).getUTCFullYear()-time.ago);
 if(!years)return {year:null,latest:true,remark:!asked&&!open||PAIRED_SURVEY.test(measure.id)?'':YEARLY_TWIN[measure.id]?'The chat cannot look up a stretch of years. Name a year to see that one alone.':`For ${measure.named}, KFM has one figure for each county, not one for each year.`};
 const last=years.at(-1),nearest=year=>years.findLast(item=>item<=year)??years[0];
 // The 1990s run from 1990 to 1999, and growth in them from 1990 to 2000. A decade that is not over yet ends now.
 const period=time.period&&time.span[0]<=last&&time.span[1]>=years[0],ends=period?Math.min(time.span[1]+(measure.since?1:0),last):time.span&&Math.max(...time.span);
 if(measure.since){
  const from=time.span?.[0]??time.since??(time.last?last-time.last:asked&&asked<last?asked:GROWTH_FROM),to=ends||(time.span?.[1]??last);
  let start=nearest(Math.min(from,to)),year=nearest(Math.max(from,to));
  if(start===year){if(year===last)start=years.at(-2);else year=years[years.indexOf(start)+1];}
  return {year,from:start,latest:year===last&&start===GROWTH_FROM,remark:start!==from||year!==to?`KFM has a figure for each year from ${MEASURES.people.every} on and for each census before that, so these are the nearest years it has.`
   :open?'To see another stretch of time, ask about growth since a year, such as 1950.':''};
 }
 // "From 1990 to 2000" is shown as it was in 2000, and the 1800s as they were in 1890, their last census.
 const within=period?years.filter(year=>year>=time.span[0]&&year<=ends):[],to=asked??within.at(-1)??ends;
 if(to&&to!==last){
  const year=years.includes(to)?to:nearest(to);
  return {year,latest:year===last,remark:to>last?`KFM’s latest county figures for this are from ${last}.`:to<years[0]?`KFM’s county figures for this begin in ${years[0]}.`:year!==to?`KFM has no county figures for this in ${to}, so here is ${year}, the last year before it.`:open&&within.length!==1?`KFM looks up one year at a time, and this is ${year}. Name a year to see another.`:''};
 }
 return {year:last,latest:true,remark:open?'KFM looks up one year at a time, and this is the latest. Name a year to see another.':''};
}
const isDated=time=>Boolean(time.year||time.ago!==null),hasRange=time=>Boolean(time.span||time.since||time.last);
/** The years with a figure each year and, apart from them, the censuses before. One of those stands for ten years. */
const tiersOf=({every=0},years)=>[years.filter(year=>year>=every),years.filter(year=>year<every)].filter(list=>list.length);
/**
 * For a question about many years, the years on file that it covers (`asked`) and those that can settle it (`over`), oldest
 * first. Empty when it is about one year, when it does not say which, or when this kind of answer does not count years.
 * Censuses from the time before the yearly figures are counted apart (`before`), when the question is who was first.
 */
function yearsAsked({kind,counties,time},measure,end){
 if(!measure.first||measure.since||isDated(time)||time.long||!time.ever&&!hasRange(time)||!(kind==='first'||kind==='check'||kind==='among'&&counties.length===2))return {};
 const all=yearsOf(measure),last=all.at(-1),from=time.span?Math.min(...time.span):time.since??(time.last?last-time.last+1:all[0]),to=time.span?Math.max(...time.span):last;
 // Who has the least is known only for years in which every county has a figure, and too few of those settle nothing.
 const asked=all.filter(year=>year>=from&&year<=to),over=end==='MOST'||kind==='among'?asked:asked.filter(year=>standing(measure,year).counted===ALL);
 if(over.length<2||over.length*2<asked.length)return {};
 // "First most often" would say little where some years stand for ten.
 if(kind!=='first')return {asked,over};
 const [told,before]=tiersOf(measure,over);
 return {asked:tiersOf(measure,asked)[0],over:told,before};
}
/** Whether a question is about many years while the answer has one figure. No yes or no can stand on that. */
const isOpen=({long,ever,said,single,...time},measure)=>Boolean(long||(measure.since?ever:hasRange(time)||(measure.first?ever:ever&&(said==='always'||said==='once'||single&&!YEARLY_TWIN[measure.id]))));
/** "The coldest winter ever" was in one year, and KFM has averages only for these two months. */
const ONLY_AVERAGES=/^(?:july|january)$/;
/** Each thing to answer, with the sources that answer it. "Has it always been the wettest?" needs the rain of every year. */
function topicsOf(plan,now){
 const {kind,time}=plan,yearly=isDated(time)||/^(?:first|check|among)$/.test(kind)&&hasRange(time)||(kind==='check'||kind==='among')&&(time.said==='always'||time.said==='once');
 // "More than $60,000" is looked up in one source, the one behind the map.
 return plan.topics.flatMap(({id,end})=>(plan.bound?[meant(id,end,isDated(time))[0].slice(0,1)]:meant(id,end,yearly,time.single)).map(sources=>sources.map(source=>{
  const measure=MEASURES[source],{asked,over,before}=yearsAsked(plan,measure,end),open=!over&&!isDated(time)&&(isOpen(time,measure)||Boolean(time.record)&&ONLY_AVERAGES.test(id));
  return {measure,end,asked,over,before,open,when:yearFor(measure,time,now,open),paired:sources.length>1};
 })));
}

// ---- The order of the counties ----
/** The counties that have a figure, from the end that was asked about, in groups that show the same one. */
const orderOf=({measure,end,when})=>{const {groups}=standing(measure,when.year,when.from);return end==='MOST'?groups:[...groups].reverse();};
const countedIn=({measure,when})=>standing(measure,when.year,when.from).counted;
const figureOf=({measure,when},row)=>figure(measure,row.fips,when.year,when.from);
/** A county's place, counted from the asked end, and the others that share it. */
function placeOf(part,row){
 let before=0;
 for(const {value,rows} of orderOf(part)){if(rows.includes(row))return {value,place:before+1,sharing:rows.filter(other=>other!==row)};before+=rows.length;}
 return null;
}
/** Two survey figures differ for sure only by more than both margins of error together. */
function certain(part,a,b){
 const {measure,when}=part,half=row=>measure.margin?measure.margin(row.fips):measure.range?(measure.range(row.fips,when.year)[1]-measure.range(row.fips,when.year)[0])/2:0;
 return Math.abs(figureOf(part,a)-figureOf(part,b))>Math.hypot(half(a),half(b));
}
const isEstimate=({measure})=>Boolean(measure.margin||measure.range);
/** The margin of error of a survey figure, as " (±$1,170)". */
const marginOf=({measure},row)=>measure.margin?` (±${(measure.spread??measure.brief)(measure.margin(row.fips))})`:'';

// ---- Sentences ----
/** The words for an end. "Shrank the fastest" does not fit a county that grew. */
const wordsFor=({measure,end},value)=>measure.turned&&(end==='MOST'?value<0:value>0)?measure.turned[end==='MOST'?'high':'low']:end==='MOST'?measure.high:measure.low;
const tiedFor=({measure,end})=>measure.tied?.[end==='MOST'?0:1]??(end==='MOST'?measure.high:measure.low)[2];
const whenOf=({measure,when,paired})=>paired&&measure.beside?measure.beside(when.year):measure.when(when.year,when.from);
/** "12,358,000 bushels", "$50,326 (±$7,733)" and, for several counties, "17.4 inches each in an average year". */
function amountOf({measure},value,rows){
 if(measure.next)return measure.amount(value);
 if(rows.length>1)return measure.amount(value).replace(/( in an average year| on average| each)?$/,(all,tail='')=>' each'+(tail===' each'?'':tail));
 return measure.amount(value,rows[0])+marginOf({measure},rows[0]);
}
/** The words for a figure beside the leading one. */
const beside=({measure},{value,rows},lead)=>measure.next?.(value)??' with '+(measure.turned&&Math.sign(value)!==Math.sign(lead.value)?measure.turned.other(value):measure.brief(value,rows.length===1?rows[0]:undefined));

/** "Sumner County grew the most winter wheat in 2025: 12,358,000 bushels." */
function leader(part){
 const [{value,rows}]=orderOf(part),[one,,phrase]=wordsFor(part,value),at=whenOf(part);
 if(value===0&&part.measure.none)return `${rows.length>LONGEST_TIE?rows.length+' counties':calledAll(rows)} ${rows.length>1?'have':'has'} ${part.measure.none}${at}.`;
 if(rows.length===1)return `${called(rows[0])} ${one} ${phrase}${at}: ${amountOf(part,value,rows)}.`;
 if(rows.length>LONGEST_TIE)return `${rows.length} counties tie for ${tiedFor(part)}${at}, with ${amountOf(part,value,rows)}.`;
 return rows.length>6?`${rows.length} counties tie for ${tiedFor(part)}${at}, ${part.measure.amount(value)}: ${joined(rows.map(row=>row.county))}.`:`${calledAll(rows)} tie for ${tiedFor(part)}${at}, with ${amountOf(part,value,rows)}.`;
}
/** "Reno County comes next with 8,957,000, then McPherson County with 8,866,000." */
function runnersUp(part){
 const [lead,second,third]=orderOf(part);
 if(!second||lead.rows.length>LONGEST_TIE)return '';
 const who=({rows})=>rows.length>6?rows.length+' counties':calledAll(rows);
 return `${who(second)} ${second.rows.length>1?'come':'comes'} next${beside(part,second,lead)}${third&&lead.rows.length+second.rows.length<3?`, then ${who(third)}${beside(part,third,lead)}`:''}.`;
}

// ---- Many years together ----
const NOTHING=Object.freeze({text:'',rows:[]});
/** The counties to link and to go on from, unless there are too many to mean one of them. */
const pagesOf=(rows,measure)=>rows.length<4?rows.map(row=>({row,measure})):[];
/** "64 of the 99 years on file since 1926", "every one of the 6 censuses from 1890 to 1940" */
function ofYears(count,years,{measure,asked=years},whose='every county'){
 const [from,to]=[years[0],years.at(-1)],censuses=measure.every&&to<measure.every,onFile=asked.filter(year=>year>=from&&(!censuses||year<measure.every)).length;
 const what=censuses?'censuses':onFile===years.length?'years on file':'years with a figure for '+whose;
 if(count===2&&years.length===2)return `both ${what}, ${from} and ${to}`;
 return `${count===years.length?'every one':count||'none'} of the ${years.length} ${what} ${to===yearsOf(measure).at(-1)?'since '+from:`from ${from} to ${to}`}`;
}
const DONE={grew:'grown',was:'been',got:'had'};
/** "Sumner County has grown the most winter wheat", or "grew" when the years ended before the latest one. */
function hasDone(rows,[one,many,rest],years,measure,not='',past=years.at(-1)!==yearsOf(measure).at(-1)&&!measure.every&&!not){
 const several=rows.length>1;
 return `${rows.length>5?rows.length+' counties':calledAll(rows)} ${past?several?many:one:`${several?'have':'has'} ${not}${DONE[one]??one}`} ${rest}`;
}
/** "Before that, Wyandotte County was first most often, in 5 of the 8 censuses from 1900 to 1970." */
function firstBefore({measure,end,before},leaders){
 const times=before?timesFirst(measure,before,end):[],count=times[0]?.count,top=times.filter(item=>item.count===count).map(({row})=>row);
 if(!top.length)return '';
 const [one,many,rest]=end==='MOST'?['was','were','first']:measure.low,same=top.length===1&&leaders.length===1&&top[0]===leaders[0];
 return ` Before that, ${same?'it':top.length>5?top.length+' counties':calledAll(top)} ${top.length>1?many:one} ${rest} ${before.length===1?`in the ${before[0]} census`
  :`${count===before.length?'':'most often, '}in ${ofYears(count,before,{measure})}${top.length>1?' each':''}`}.`;
}
/** Which county has been first most often, as `text` and `rows`. "Which county usually grows the most wheat?" asks for this. */
function mostOften(part){
 const {measure,end,over}=part,years=over??tiersOf(measure,yearsOf(measure))[0],times=timesFirst(measure,years,end),[lead]=times;
 if(!lead)return NOTHING;
 const with_=count=>times.filter(item=>item.count===count).map(({row})=>row),top=with_(lead.count),fewer=times[top.length]?.count,second=fewer?with_(fewer):[];
 return {rows:pagesOf(top,measure),text:`${hasDone(top,end==='MOST'?['was','were','first']:measure.low,years,measure,'',years.at(-1)!==yearsOf(measure).at(-1))} ${lead.count===years.length?'':'most often, '}in ${ofYears(lead.count,years,part)}${top.length>1?' each':''}.`
  +(over&&end==='MOST'&&top.length===1&&second.length&&second.length<4?` ${calledAll(second)} ${second.length>1?'were':'was'} first in ${fewer}${second.length>1?' each':''}.`:'')+firstBefore(part,top)};
}
/**
 * Yes or no for what a question says of many years, or null when the years on file leave it open. A thing `held` in some
 * `of` the years. `leads` is whether it held more often than for any other county.
 */
const settled=(said,held,of,leads)=>held===of||said==='once'&&held>0||said==='usually'&&held*2>of?true:!held||said==='always'||said==='usually'&&!leads?false:null;
/** The years to tell of: those with yearly figures, or the censuses when it held only then, or all when that says it best. */
const toldOf=(measure,years,held)=>held.length===years.length?years:tiersOf(measure,years).find(list=>list.some(year=>held.includes(year)))??years;
/** ", but in none of the 9 censuses from 1890 to 1970", for a thing that held in every year since. */
function butBefore(part,years,told,held){
 const before=years.filter(year=>!told.includes(year)),also=held.filter(year=>before.includes(year)).length;
 return told.every(year=>held.includes(year))&&also<before.length?`, but in ${also?'only ':''}${ofYears(also,before,part)}`:'';
}
/** "Has Reno County ever grown the most wheat?" */
function oneOverYears(part,row,{nth:place,time:{said}}){
 const {measure,end,over,when}=part,at=place??1;
 const held=over.filter(year=>{const found=placeOf({...part,when:{year}},row);return found?.place===at&&(found.value||end==='LEAST'||!measure.none);});
 const years=toldOf(measure,over,held),count=years.filter(year=>held.includes(year)).length,[verb,verbs,rest]=end==='MOST'?measure.high:measure.low;
 // Who was first most often says nothing where censuses and yearly figures are counted together.
 const times=at>1||tiersOf(measure,years).length>1?[]:timesFirst(measure,years,end),most=times[0]?.count??0,top=times.filter(item=>item.count===most).map(item=>item.row),leads=count>0&&count===most;
 const more=count===years.length?[]:[leads&&top.length===1&&'more often than any other county',count>0&&held.at(-1)!==when.year&&'most recently in '+held.at(-1)].filter(Boolean);
 const others=leads||!most||top.length>3?'':most===years.length?` It was ${calledAll(top)} every time.`:` Most often it was ${calledAll(top)}, in ${most}${top.length>1?' each':''}.`;
 return {verdict:said==='usually'?settled(said,count,years.length,leads):settled(said,held.length,over.length,leads),
  text:`${hasDone([row],[verb,verbs,at>1?rest.replace('the ',`the ${nth(at)} `):rest],years,measure,count?'':'not ')} in ${ofYears(count,years,part).replace(/^none/,'any')}${more.length?', '+more.join(' and '):butBefore(part,over,years,held)}.${others}`};
}
/** "Has Johnson County always had more people than Sedgwick County?" Null when no year has a figure for both. */
function twoOverYears(part,{counties:[one,two],yesOrNo,time:{said}},words){
 const {measure,end,over}=part,at=(row,year)=>figure(measure,row.fips,year),both=over.filter(year=>at(one,year)!==null&&at(two,year)!==null);
 if(!both.length)return null;
 const ahead=(a,b)=>both.filter(year=>end==='MOST'?at(a,year)>at(b,year):at(a,year)<at(b,year)),held=ahead(one,two),others=ahead(two,one),years=toldOf(measure,both,held.length?held:others);
 // The county that is asked about comes first in a yes or no, if it was ever ahead, and otherwise the one that was so more often.
 const within=list=>years.filter(year=>list.includes(year)).length,[[first,count],[second,fewer]]=[[one,within(held)],[two,within(others)]].sort((a,b)=>yesOrNo&&held.length?0:b[1]-a[1]),same=years.length-count-fewer;
 return {verdict:said==='usually'?settled(said,within(held),years.length,within(held)>=within(others)):settled(said,held.length,both.length),
  text:count?`${hasDone([first],[measure.high[0],'',words],years,measure)} in ${ofYears(count,years,part,'both')}${fewer?`, and ${called(second)} in ${fewer}`:butBefore(part,both,years,first===one?held:others)}.${same?` They show the same figure in ${same}.`:''}`
   :`${calledAll([one,two])} show the same figure for ${measure.named} in ${ofYears(same,years,part,'both')}.`};
}
const yesNo=verdict=>verdict===null?'':verdict?'Yes. ':'No. ';
/**
 * "The highest figure for any one year since 1895: Crawford County got 66.5 inches of rain and snow in 2019." Nothing for a
 * measure without yearly figures, and no lowest one where some are missing. Earthquakes "ever" are all of them together,
 * unless the question says "in a single year".
 */
function recordOf({measure,end},single){
 const yearly=measure.id==='quakes'&&!single?measure:MEASURES[YEARLY_TWIN[measure.id]]??measure,years=yearly.since?null:yearsOf(yearly);
 if(!years||end==='LEAST'&&years.some(year=>standing(yearly,year).counted<ALL))return NOTHING;
 const firsts=years.map(year=>({year,...standing(yearly,year).groups.at(end==='MOST'?0:-1)})),best=firsts.reduce((one,two)=>(end==='MOST'?two.value>one.value:two.value<one.value)?two:one);
 const all=firsts.filter(({value})=>value===best.value).flatMap(({year,rows})=>rows.map(row=>({year,row})));
 if(all.length>3)return NOTHING;
 return {rows:pagesOf(all.map(({row})=>row),yearly),text:`The ${end==='MOST'?'highest':'lowest'} figure for any one year since ${years[0]}: ${joined(all.map(({year,row})=>`${called(row)} ${yearly.tells(best.value,row)}${yearly.when(year)}`))}.`};
}

// ---- How good an answer is ----
/** How many counties have a figure, for each thing that was looked up. */
function coverages(parts){
 const lines=unique(parts.map(coverage));
 if(lines.length<2)return lines;
 return parts.every(part=>countedIn(part)===ALL)?[`Each source covers all ${ALL} counties.`]:unique(parts.map(part=>`For ${part.measure.named}, ${coverage(part).replace(/^All /,'all ')}`));
}
/** How many counties have a figure, and what a gap means. */
function coverage(part){
 const {measure,when,end}=part,counted=countedIn(part),gone=ALL-counted;
 if(!gone)return measure.covers??`All ${ALL} counties have a figure.`;
 return `${counted} of the ${ALL} counties have a figure${when.year&&!measure.since?' for '+when.year:''}. `+(measure.missing?.(gone)
  ??`${measure.owner??'The source'} published none for the other ${gone}, ${end==='LEAST'?'so one of them could be lower':'which does not mean zero'}.`);
}
/** For a year with few counties: who was first in the latest year with many. */
function fullerYear(part){
 const {measure,when}=part;
 if(!when.year||measure.since||countedIn(part)>=FEW)return '';
 const year=yearsOf(measure).findLast(item=>item<when.year&&standing(measure,item).counted>=MANY),unsure=part.end==='LEAST'?'':'With so few counties, another one could be first. ';
 if(!year)return unsure.trim();
 const [{value,rows}]=orderOf({...part,when:{year}});
 return `${unsure}In ${year}, the latest year with figures for at least ${MANY} counties, it was ${calledAll(rows)}, with ${amountOf(part,value,rows)}.`;
}
/** Whether other counties could change places with the first one. */
function uncertain(part){
 if(!isEstimate(part))return '';
 const [{rows:[first]}]=orderOf(part);
 return COUNTIES.some(row=>row!==first&&!certain(part,first,row))?`The figures for ${part.measure.named} are estimates with a margin of error, and other counties are close enough that the order is not certain.`:'';
}
/** The lines under an answer: how many counties, the sources and the limits. */
const support=(parts,...more)=>{
 const sources=unique(parts.flatMap(({measure,when,over})=>[measure.source(when.year,when.from),over&&measure.source(over[0])]));
 return [...coverages(parts),...unique(more),`${sources.length>1?'Sources':'Source'}: ${sources.join('; ')}.`,...unique(parts.map(({measure,when})=>typeof measure.note==='function'?measure.note(when.year,when.from):measure.note))].join(' ');
};

// ---- Links ----
const WHOLE_MAP=Object.freeze({label:'Map and ranking of all 105 Kansas counties',url:'/counties#county-atlas'});
/** Where to see the figures: the map with the ranking of all counties, each county's own page and the dataset. */
const onTheMap=({measure,when})=>Boolean(measure.by)&&when.latest;
/** Where the rest of a long list is. The map has some of the measures, each for its latest year. */
const restOfThem=parts=>parts.every(onTheMap)?'The map linked below ranks them all.':'';
function linksFor(parts,rows){
 const links=new Map(),add=(url,label)=>{if(url&&!links.has(url))links.set(url,Object.freeze({label,url,role:'SITE_PAGE'}));};
 for(const {measure} of parts.filter(onTheMap))add(`/counties?by=${measure.by}#county-atlas`,`Map and ranking of the counties: ${measure.named}`);
 for(const {measure} of parts)if(measure.page)add(...measure.page);
 for(const {row,measure} of rows)add(`/counties/${row.slug}${measure.section?'#'+measure.section[0]:''}`,`${called(row)}${measure.section?': '+measure.section[1]:''}`);
 for(const {measure} of parts)add(datasetPath(measure),`Download the figures: ${measure.dataset}`);
 return [...links.values()].slice(0,4);
}
/** An answer from its lines. One line stands alone, several become a list. */
const answer=({parts,lead='',lines,more=[],rows})=>({
 text:paragraphs(unique(parts.map(({when})=>when.remark)).join(' '),lead,unique(lines).length>1?bullets(unique(lines)):lines[0],support(parts,...more)),
 references:linksFor(parts,rows),counties:unique(rows.map(({row})=>row)),
});
/** The counties to link and to go on from. A long tie has none. */
const leadersOf=parts=>parts.flatMap(part=>pagesOf(orderOf(part)[0].rows,part.measure));

// ---- One answer for each kind of question ----
/** "Two Census Bureau sources name different counties." */
function agreement(topics){
 const [parts]=topics;
 if(topics.length>1||parts.length<2)return '';
 const [one,two]=parts.map(part=>orderOf(part)[0].rows);
 return one.length===1&&two.length===1&&one[0]===two[0]?`Two Census Bureau sources both name ${called(one[0])}.`:'Two Census Bureau sources name different counties.';
}
/** "Which county has never had a tornado?" */
const hasNone=({none},[part])=>none&&countedIn(part)===ALL&&orderOf({...part,end:'LEAST'})[0].value>0?`All ${ALL} counties have ${part.measure.named}.`:'';
/** "Which county grows the most wheat?" */
function whichIsFirst(plan,topics){
 // "Which county usually grows the most wheat?" asks who has been first most often, and any other question ends with it.
 const parts=topics.flat(),alone=parts.length===1,often=parts.map(part=>part.over||alone&&part.measure.first&&!part.measure.since&&part.end==='MOST'&&part.when.latest?mostOften(part):NOTHING),leads=alone&&parts[0].over?often[0]:NOTHING;
 // "Which county had the most rain in a single year?" asks for the record, and what is usual comes after it.
 const records=plan.time.record?parts.map(part=>recordOf(part,plan.time.single)):[],record=unique(records.map(({text})=>text)).join(' ');
 const lines=parts.map((part,n)=>[leader(part),runnersUp(part),leads.text&&!record?'':often[n].text].filter(Boolean).join(' '));
 // The county that is named first is the one that "How many people live there?" goes on from.
 return answer({parts,lead:hasNone(plan,parts)||record||leads.text||agreement(topics),lines,more:[...parts.map(uncertain),...parts.map(fullerYear)],rows:[...records.flatMap(({rows})=>rows),...leads.rows,...leadersOf(parts)]});
}
/** "80 of the 105 counties lost people from July 1, 2020, to July 1, 2025, 24 gained people and 1 stayed the same." */
function howManyGrew({end,when:{year,from}}){
 const {groups,counted}=standing(MEASURES.gain,year,from),count=test=>groups.filter(({value})=>test(value)).reduce((sum,{rows})=>sum+rows.length,0);
 const lost=count(value=>value<0),same=count(value=>value===0),said=[[counted-lost-same,'gained people'],[lost,'lost people']],[[some,did],[others,didNot]]=end==='MOST'?said:said.reverse();
 return `${some||'None'} of the ${counted} counties ${did}${MEASURES.gain.when(year,from)}, ${others} ${didNot}${same?` and ${same} stayed the same`:''}.`;
}
/** "How many counties are growing?" */
function countOf(plan,topics){
 const parts=topics.flat();
 return answer({parts,lead:howManyGrew(parts[0]),lines:parts.map(part=>[leader(part),runnersUp(part)].filter(Boolean).join(' ')),rows:leadersOf(parts)});
}
const LIMIT_WORDS={over:['more than','at least'],under:['less than','at most']},plain=value=>value.toLocaleString('en-US'),justOne=text=>text.replace(/\b(1 (?:\w+ )??(?:acre|bushel|cow|inch|mile|record))e?s\b/,'$1'),MANY_DO={gets:'get',has:'have',averages:'average'};
const passes=({over,equal,value:limit,to=null},value)=>equal&&(value===limit||value===to)||(over?value>limit&&(to===null||value<to):value<limit);
/** "Which counties have more than 100,000 people?" */
function overOf(plan,topics){
 const [[given]]=topics,{bound}=plan,part={...given,end:bound.over?'MOST':'LEAST'},{measure}=part,counted=countedIn(part),at=whenOf(part);
 const rows=orderOf(part).flatMap(({value,rows:found})=>passes(bound,value)?found.map(row=>({row,value})):[]),shown=rows.slice(0,rows.length>LONGEST_LIST?USUAL_LIST:LONGEST_LIST);
 const less=/^fewer/.test(measure.less)?'fewer':'less',limit=LIMIT_WORDS[bound.over?'over':'under'][bound.equal?1:0].replace('less',less),told=measure.tells(bound.value||2).replace(/(\$?)\d[\d,.]*/,(_,dollar)=>`${bound.to&&bound.equal?'between':limit} ${dollar}${plain(bound.value)}${bound.to?` and ${bound.equal?'':less+' than '}${dollar}${plain(bound.to)}`:''}`),[verb,...rest]=(bound.value===1&&!bound.to?justOne(told):told).split(' ');
 const does=[rows.length===1?verb:MANY_DO[verb]??verb,...rest].join(' ').replace(/\bits (people|adults)\b/,rows.length===1?'its $1':'their $1'),all=counted===ALL?`${ALL} counties`:`${counted} counties with a figure`,some=rows.length===counted?'All '+all:`${rows.length||'None'} of the ${all}`;
 const list=joined(shown.map(({row,value})=>`${row.county} (${measure.brief(value,row)})`));
 const lines=[`${some} ${does}${at}${rows.length>shown.length?`. The first ${shown.length} are ${list}`:rows.length?': '+list:''}.${rows.length?'':' '+leader(part)}`];
 return answer({parts:[part],lines,more:[isEstimate(part)?'These are estimates with a margin of error, so a county close to the limit could be on the other side of it.':'',rows.length>shown.length?restOfThem([part]):''],rows:rows.length?shown.slice(0,3).map(({row})=>({row,measure})):leadersOf([part])});
}
/** "Which county grows the second most wheat?" */
function whichIsNth(plan,topics){
 const parts=topics.flat(),rows=[];
 const lines=parts.map(part=>{
  const groups=orderOf(part);let before=0,at=0;
  while(at<groups.length&&before+groups[at].rows.length<plan.nth)before+=groups[at++].rows.length;
  if(at===groups.length)return `Only ${before} counties have a figure${whenOf(part)}.`;
  const {value,rows:found}=groups[at],[one,many,phrase]=wordsFor(part,value),ahead=groups.slice(0,at).flatMap(group=>group.rows);
  if(found.length<4)rows.push(...found.map(row=>({row,measure:part.measure})));
  if(!before)return `No county is ${nth(plan.nth)}, because of a tie. ${leader(part)} ${runnersUp(part)}`;
  const what=part.measure.tied?`${found.length>1?'rank':'ranks'} ${nth(before+1)} for ${tiedFor(part)}`:`${found.length>1?many:one} ${phrase.replace('the ',`the ${nth(before+1)} `)}`;
  const first=ahead.length>5?`${called(ahead[0])} is first${beside(part,groups[0],groups[0])}.`:`${calledAll(ahead)} ${ahead.length>1?'are':'is'} ahead${groups[0].rows.length===ahead.length?beside(part,groups[0],groups[0]):''}.`;
  return `${before+1<plan.nth?`No county is ${nth(plan.nth)}, because of a tie. `:''}${found.length>6?found.length+' counties':calledAll(found)} ${what}${whenOf(part)}: ${amountOf(part,value,found)}. ${first}`;
 });
 return answer({parts,lines,more:parts.map(uncertain),rows});
}
/** "What are the top five wheat counties?" */
function topOf(plan,topics){
 const length=Math.min(plan.top??(plan.ranked?USUAL_LIST:SHORT_LIST),LONGEST_LIST),parts=topics.flat(),rows=[];
 const lists=parts.map(part=>{
  const groups=orderOf(part),lines=[];let shown=0;
  for(const {value,rows:found} of groups){
   if(shown>=length)break;
   const place=shown+1,names=found.length>LONGEST_TIE?found.length+' counties':calledAll(found);
   lines.push({place,tie:found.length>1,said:`${names}: ${value===0&&part.measure.none?part.measure.none:amountOf(part,value,found)}`});
   if(shown===0&&found.length<4)rows.push({row:found[0],measure:part.measure});
   shown+=found.length;
  }
  // 32 counties share the earliest founding date, which makes a sentence and not a list.
  if(lines.length===1)return [leader(part),runnersUp(part)].filter(Boolean).join(' ');
  const [,many,phrase]=wordsFor(part,groups[0].value),ties=lines.some(line=>line.tie);
  const title=`The ${shown} counties that ${many} ${phrase}${whenOf(part)}:`;
  return title+'\n\n'+lines.map(({place,tie,said},index)=>ties?`- ${said} (${tie?'tied for ':''}${numbered(place)})`:`${index+1}. ${said}`).join('\n');
 });
 const longer=(plan.top??0)>LONGEST_LIST?[`The chat lists up to ${LONGEST_LIST} counties. ${restOfThem(parts)}`.trim()]:[];
 return answer({parts,lead:hasNone(plan,parts)||(!plan.top&&parts.every(({measure})=>measure.since)?howManyGrew(parts[0]):''),lines:[lists.join('\n\n')],more:[...parts.map(uncertain),...parts.map(fullerYear),...longer],rows});
}
/** What one county's figure is and where that puts it. */
function standingOf(part,row){
 const {measure,when}=part,found=placeOf(part,row);
 if(!found){
  // Its own latest year, when the newest one leaves it out.
  const year=measure.first&&!measure.since&&when.latest?yearsOf(measure).findLast(item=>figure(measure,row.fips,item)!==null):null;
  if(measure.absent)return `${called(row)} has ${measure.absent}${whenOf(part)}.`;
  const none=`KFM has no figure on ${measure.named} for ${called(row)}${whenOf(part)}.`;
  if(!year)return none+(measure.owner?` ${measure.owner} published none, which does not mean zero.`:'');
  const then=placeOf({...part,when:{year}},row);
  return `${none} This is the newest one it has: ${called(row)} ${measure.tells(then.value,row)}${whenOf({...part,when:{year}})}, ${rankWords({...part,when:{year}},then)}.`;
 }
 const told=`${called(row)} ${measure.tells(found.value,row)}${marginOf(part,row)}${whenOf(part)}`;
 // "Of the 105 counties, 43 were founded earlier" counts from the earliest one, also when the newest county is asked for.
 return measure.ranks?`${told}. ${measure.ranks(placeOf({...part,end:'MOST'},row).place-1,found.sharing.length)}`:`${told}, ${rankWords(part,found)}.`;
}
/** "which ranks 2nd of the 71 counties with a figure" */
function rankWords(part,{value,place,sharing}){
 const counted=countedIn(part),of=counted===ALL?`of ${ALL}`:`of the ${counted} counties with a figure`;
 if(value===0&&part.measure.none)return `like ${sharing.length} other counties`;
 const from=part.end==='LEAST'?' from the bottom':'';
 return `which ranks ${numbered(place)}${from} ${of}${sharing.length?sharing.length>3?`, tied with ${sharing.length} others`:`, tied with ${calledAll(sharing)}`:''}`;
}
/** "How much wheat does Reno County grow?" */
function eachOf(plan,topics){
 // "Does Reno County have more than 50,000 people?"
 const parts=topics.flat(),limited=(part,row)=>plan.bound&&plan.yesOrNo&&placeOf(part,row)?yesNo(passes(plan.bound,figureOf(part,row))):'';
 const lines=plan.counties.flatMap(row=>parts.map(part=>limited(part,row)+standingOf(part,row)));
 return answer({parts,lines,rows:parts.flatMap(({measure})=>plan.counties.map(row=>({row,measure})))});
}
/** Yes or no for several things together. "Is Butler County the largest county?" can be true of its land and not of its people. */
const yesNoOfAll=(verdicts,topics)=>verdicts.includes(null)?'':verdicts.every(Boolean)?'Yes.':!verdicts.some(Boolean)?'No.':topics.length>1?'It depends on what you compare.':'The two sources disagree.';
/** "Is Sumner County the top wheat county?" */
function isItFirst(plan,topics){
 const parts=topics.flat(),[row]=plan.counties,alone=parts.length===1,yes=parts.map(part=>placeOf(part,row)?.place===(plan.nth??1));
 // Being first in the latest year does not make it "always", and not being first does not make it "never".
 const years=parts.map(part=>part.over?oneOverYears(part,row,plan):null),verdicts=parts.map((part,n)=>years[n]?years[n].verdict:part.open?null:yes[n]);
 const lines=parts.map((part,n)=>{
  const found=placeOf(part,row),start=alone&&(found||years[n])?yesNo(verdicts[n]):'';
  const first=plan.nth&&yes[n]?`${called(row)} ${part.measure.tied?`ranks ${nth(plan.nth)} for ${tiedFor(part)}`:`${wordsFor(part,found.value)[0]} ${wordsFor(part,found.value)[2].replace('the ',`the ${nth(plan.nth)} `)}`}${whenOf(part)}: ${amountOf(part,found.value,[row])}.`:leader(part);
  const now=[first,yes[n]?plan.nth?'':runnersUp(part):standingOf(part,row)];
  return start+(alone?[years[n]?.text,...now]:[...now,years[n]?.text]).filter(Boolean).join(' ');
 });
 return answer({parts,lead:alone?'':yesNoOfAll(verdicts,topics),lines,more:parts.map(uncertain),rows:[...parts.map(({measure})=>({row,measure})),...leadersOf(parts)]});
}
/** "Which has more cattle, Haskell or Scott County?" */
function amongThem(plan,topics){
 const parts=topics.flat().map(part=>{
  // The latest year in which every county that was named has a figure.
  const {measure,when}=part,all=year=>plan.counties.every(row=>figure(measure,row.fips,year,when.from)!==null);
  if(all(when.year)||!measure.first||measure.since||isDated(plan.time))return part;
  const year=yearsOf(measure).findLast(all);
  return year?{...part,when:{year,latest:false,remark:`The latest year with a figure for ${plan.counties.length>2?'each of them':'both'} is ${year}.`}}:part;
 });
 const verdicts=[],lines=parts.map(given=>{
  // "The most wheat and the least rain" has an end for each, and "less" is the low end of what can be less.
  const end=plan.less&&given.measure.less?'LEAST':given.end,part={...given,end},{measure}=part,have=plan.counties.filter(row=>figureOf(part,row)!==null),gone=plan.counties.filter(row=>!have.includes(row));
  const missing=gone.length?`KFM has no figure on ${measure.named} for ${calledAll(gone)}${whenOf(part)}.`:'';
  if(have.length<2)return [missing,...have.map(row=>standingOf(part,row))].join(' ');
  const sorted=[...have].sort((a,b)=>(figureOf(part,b)-figureOf(part,a))*(end==='MOST'?1:-1)),[a,b]=sorted,top={...part,end:'MOST'},places=sorted.map(row=>placeOf(top,row));
  const word=end==='LEAST'&&measure.less?measure.less:measure.more,shown=row=>amountOf(part,figureOf(part,row),[row]);
  const ranks=places.map(({place})=>numbered(place));
  if(have.length===2){
   const same=figureOf(part,a)===figureOf(part,b),years=part.over&&twoOverYears(part,plan,word);
   if(plan.yesOrNo)verdicts.push(part.over?years?.verdict??null:part.open?null:!same&&a===plan.counties[0]);
   const yes=(verdicts.length&&parts.length===1?yesNo(verdicts[0]):'')+(years?years.text+' ':'');
   if(same)return `${yes}${calledAll(have)} ${measure.next?'have the same':'show the same figure for'} ${measure.named}${whenOf(part)}: ${shown(a)}. ${missing}`.trim();
   const verb=measure.high[0].replace(/ (?:had|warmed)$/,''),told=row=>measure.tells(figureOf(part,row),row);
   const close=isEstimate(part)&&!certain(part,a,b)?' The difference is within the margin of error, so the order is not certain.':'';
   const compared=measure.turned?`${called(a)} ${told(a)}${whenOf(part)}, and ${called(b)} ${told(b)}`:`${called(a)} ${verb} ${word}${whenOf(part)}: ${shown(a)}, against ${measure.brief(figureOf(part,b),b)} in ${called(b)}`;
   // "How many more people live in Johnson County than in Sedgwick County?"
   const apart=plan.gap&&!measure.turned&&!measure.next&&!measure.absent&&measure.id!=='town'?` The difference is ${measure.amount(Math.abs(figureOf(part,a)-figureOf(part,b))).replace(/%$/,' percentage points')}.`:'';
   return `${yes}${compared}.${apart} They rank ${joined(ranks)} of ${countedIn(part)}.${close} ${missing}`.trim();
  }
  return `${upper(measure.named)}${whenOf(part)}, ${measure.next?end==='MOST'?'the earliest first':'the latest first':end==='MOST'?'from high to low':'from low to high'}: ${sorted.map((row,n)=>`${called(row)} ${shown(row)} (${ranks[n]} of ${countedIn(part)})`).join('; ')}. ${missing}`.trim();
 });
 return answer({parts,lead:parts.length>1&&verdicts.length===parts.length?yesNoOfAll(verdicts,topics):'',lines,rows:parts.flatMap(({measure})=>plan.counties.map(row=>({row,measure})))});
}

const KINDS={first:whichIsFirst,count:countOf,over:overOf,place:whichIsNth,list:topOf,check:isItFirst,each:eachOf,among:amongThem};
/** Whether each measure has the end that is asked about. No county has "the smallest largest town". */
const canBeSaid=parts=>parts.length>0&&parts.every(({measure,end})=>end==='MOST'?measure.high:measure.low);
// A reply holds 4,096 bytes. Twenty counties for each of five things take more.
const LONGEST_ANSWER=3900,MOST_NAMED=20;
/** The answer to a plan from kansas-county-questions.mjs, or null when no figure fits it. One that is too long is cut down. */
export function answerPlan(plan,now,whole=true){
 const topics=topicsOf(plan,now),parts=topics.flat();
 if(!canBeSaid(parts))return null;
 // "How many people have ever lived in Reno County?" asks about all the years together.
 if(plan.time.ever&&plan.kind==='each'&&parts.some(({measure})=>measure.first))return null;
 const found=KINDS[plan.kind](plan,topics),fewer=plan.topics.length>1?{topics:plan.topics.slice(0,-1)}:plan.counties.length>1?{counties:plan.counties.slice(0,Math.min(MOST_NAMED,plan.counties.length-1))}:null;
 if(fewer&&Buffer.byteLength(found.text)>LONGEST_ANSWER)return answerPlan({...plan,...fewer},now,false);
 return {...found,text:whole?found.text:'This is only part of the answer, because a reply has room for a few things at a time.\n\n'+found.text,plan};
}
/**
 * The answer to a question that compares Kansas counties, or null when the tables cannot settle it. `about` holds the
 * counties that "it" and "there" stand for, and `earlier` the plan of the answer before it in the same conversation.
 */
export function countyComparison(question,{about=null,earlier=null,now=Date.now()}={}){
 const plan=comparisonIn(question,{about,earlier});
 return plan?.exact?answerPlan(plan,now):null;
}

// ---- Figures beside an AI reply ----
const MOST_FACTS=4,PLACES_SHOWN=3;
/** A county's own highest or lowest year. "What is the most wheat Reno County has grown?" */
function ownRecord({measure:asked,end},row){
 const measure=MEASURES[YEARLY_TWIN[asked.id]]??asked,years=yearsOf(measure);
 if(!years||measure.since)return '';
 const all=years.map(year=>({year,value:figure(measure,row.fips,year)})).filter(({value})=>value!==null);
 if(all.length<2)return '';
 const best=all.reduce((one,two)=>(end==='MOST'?two.value>one.value:two.value<one.value)?two:one);
 return `Its ${end==='MOST'?'highest':'lowest'} figure on file, from ${all[0].year} to ${all.at(-1).year}, was ${measure.amount(best.value)}${measure.when(best.year)}.`;
}
/** The first counties for a measure, as a card. */
function board(part){
 const groups=orderOf(part),{measure,when}=part,[link=WHOLE_MAP]=linksFor([part],leadersOf([part]));
 return {title:upper(tiedFor(part).replace(/^the /,''))+whenOf(part),url:link.url,label:link.label,rows:[
  ...groups.slice(0,PLACES_SHOWN).map((group,n)=>[upper(nth(1+groups.slice(0,n).reduce((sum,{rows})=>sum+rows.length,0))),`${group.rows.length>6?group.rows.length+' counties':calledAll(group.rows)}: ${group.value===0&&measure.none?measure.none:amountOf(part,group.value,group.rows)}`]),
  ['Counties with a figure',`${countedIn(part)} of ${ALL}`],['Source',measure.source(when.year,when.from)],
 ]};
}
/**
 * The figures for a question that asks for more than the tables hold, such as "Why does Sumner County grow so much wheat?":
 * lines for the AI, cards for the visitor, rows to add to the cards of the counties it names, and the counties that lead.
 */
export function comparisonFacts(question,{about=null,now=Date.now()}={}){
 const none={lines:[],cards:[],rows:new Map(),leaders:[]},plan=comparisonIn(question,{about});
 // "How many people live in Topeka?" is not about which county has the most, and neither is "Which one is larger?".
 if(!plan||!plan.counties.length&&(plan.comparesOnly||!plan.asked&&!plan.asksCounty))return none;
 // In "people in the county with the most wheat" only the wheat has a first county, and the people are that county's.
 const partsFor=has=>topicsOf({...plan,topics:plan.topics.filter(({id})=>has(id))},now).flat().slice(0,MOST_FACTS);
 const isLed=id=>!plan.led.length||plan.led.includes(id),parts=partsFor(plan.counties.length?()=>true:isLed),others=plan.counties.length?[]:partsFor(id=>!isLed(id));
 if(!canBeSaid(parts))return none;
 const told=(all,row)=>[...new Map(all.flatMap(part=>{
  const found=placeOf(part,row),{measure,when}=part;
  return found?[[upper(measure.named)+(measure.tag?.(when.year)??whenOf(part)),`${amountOf(part,found.value,[row])}, ${numbered(found.place)} of ${countedIn(part)} counties`]]:[];
 }))];
 if(plan.counties.length){
  const rows=new Map(),lines=[];
  for(const row of plan.counties.slice(0,MOST_FACTS)){
   lines.push(...parts.map(part=>[standingOf(part,row),plan.asked?ownRecord(part,row):''].filter(Boolean).join(' ')));
   rows.set(row.county,told(parts.map(part=>({...part,end:'MOST'})),row));
  }
  return {...none,lines,rows};
 }
 // "Which counties grow wheat?" names no end, so the highest figures stand for it.
 const leaders=unique(leadersOf(parts).map(({row})=>row)).slice(0,PLACES_SHOWN);
 return {lines:[...parts.map(part=>[leader(part),runnersUp(part),coverage(part)].filter(Boolean).join(' ')),...leaders.flatMap(row=>others.map(part=>standingOf(part,row)))],
  cards:parts.map(board),leaders,rows:new Map(leaders.map(row=>[row.county,told(others,row)]))};
}
