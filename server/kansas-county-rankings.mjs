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
function meant(id,end,dated){
 return {
  size:[['land'],['people']],oldest:[['founded'],['ageSurvey','age']],growth:[['growth'],['gain']],gain:[['gain'],['growth']],
  age:[dated?['age']:['ageSurvey','age']],income:[dated?['income']:['incomeSurvey','income']],
  heat:dated?[['heatIn']]:[['heat'],[end==='LEAST'?'january':'july']],rain:[[dated?'rainIn':'rain']],quakes:[[dated?'quakesIn':'quakes']],
 }[id]??[[id]];
}
/** The year to look up, and what to say when it is not the one asked for. */
function yearFor(measure,time,now){
 const years=yearsOf(measure),asked=time.year??(time.lastYear?new Date(now).getUTCFullYear()-1:time.thisYear?new Date(now).getUTCFullYear():null),manyYears=Boolean(time.span||time.since||time.last||time.long);
 if(!years)return {year:null,latest:true,remark:asked||manyYears?`For ${measure.named}, KFM has one figure for each county, not one for each year.`:''};
 const last=years.at(-1),nearest=year=>years.findLast(item=>item<=year)??years[0];
 if(measure.since){
  const from=time.span?.[0]??time.since??(time.last?last-time.last:asked&&asked<last?asked:GROWTH_FROM),to=time.span?.[1]??last;
  let start=nearest(Math.min(from,to)),year=nearest(Math.max(from,to));
  if(start===year){if(year===last)start=years.at(-2);else year=years[years.indexOf(start)+1];}
  return {year,from:start,latest:year===last&&start===GROWTH_FROM,remark:start!==from||year!==to?`KFM has a figure for each year from ${MEASURES.people.every} on and for each census before that, so these are the nearest years it has.`
   :time.long?'To see another stretch of time, ask about growth since a year, such as 1950.':''};
 }
 if(asked&&asked!==last){
  const year=years.includes(asked)?asked:nearest(asked);
  return {year,latest:year===last,remark:year===asked?'':asked>last?`KFM’s latest county figures for this are from ${last}.`:asked<years[0]?`KFM’s county figures for this begin in ${years[0]}.`:`KFM has no county figures for this in ${asked}, so here is ${year}, the last year before it.`};
 }
 return {year:last,latest:true,remark:manyYears?'KFM looks up one year at a time, and this is the latest. Name a year to see another.':''};
}
const isDated=time=>Boolean(time.year||time.lastYear||time.thisYear);
/** Each thing to answer, with the sources that answer it. */
const topicsOf=(plan,now)=>plan.topics.flatMap(({id,end})=>meant(id,end,isDated(plan.time))
 .map(sources=>sources.map(source=>({measure:MEASURES[source],end,when:yearFor(MEASURES[source],plan.time,now),paired:sources.length>1}))));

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
/** Which county has been first most often. "Which county usually grows the most wheat?" asks for this. */
function mostOften({measure},usually){
 if(!measure.first||measure.since)return '';
 const {years,counties}=timesFirst(measure),[{count}]=counties,top=counties.filter(item=>item.count===count),since=`the ${years.length} years on file since ${years[0]}`;
 if(years.length<10)return '';
 const share=count===years.length?'every one of '+since:`${count} of ${since}`;
 if(top.length>1)return `${calledAll(top.map(({row})=>row))} have been first most often, in ${share} each.`;
 return `${called(top[0].row)} has been first ${count===years.length?'':'most often, '}in ${share}.${usually&&counties[1]?` ${called(counties[1].row)} was first in ${counties[1].count}.`:''}`;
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
 const sources=unique(parts.map(({measure,when})=>measure.source(when.year,when.from)));
 return [...coverages(parts),...unique(more),`${sources.length>1?'Sources':'Source'}: ${sources.join('; ')}.`,...unique(parts.map(({measure,when})=>typeof measure.note==='function'?measure.note(when.year,when.from):measure.note))].join(' ');
};

// ---- Links ----
const WHOLE_MAP=Object.freeze({label:'Map and ranking of all 105 Kansas counties',url:'/counties#county-atlas'});
/** Where to see the figures: the map with the ranking of all counties, each county's own page and the dataset. */
function linksFor(parts,rows){
 const links=new Map(),add=(url,label)=>{if(url&&!links.has(url))links.set(url,Object.freeze({label,url,role:'SITE_PAGE'}));};
 for(const {measure,when} of parts)if(measure.by&&when.latest)add(`/counties?by=${measure.by}#county-atlas`,`Map and ranking of the counties: ${measure.named}`);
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
const leadersOf=parts=>parts.flatMap(part=>{const [{rows}]=orderOf(part);return rows.length<4?rows.map(row=>({row,measure:part.measure})):[];});

// ---- One answer for each kind of question ----
/** "Two Census Bureau sources name different counties." */
function agreement(topics){
 const [parts]=topics;
 if(topics.length>1||parts.length<2)return '';
 const [one,two]=parts.map(part=>orderOf(part)[0].rows);
 return one.length===1&&two.length===1&&one[0]===two[0]?`Two Census Bureau sources both name ${called(one[0])}.`:'Two Census Bureau sources name different counties.';
}
/** "Which county grows the most wheat?" */
function whichIsFirst(plan,topics){
 const parts=topics.flat(),lines=parts.map(part=>[leader(part),runnersUp(part)].filter(Boolean).join(' '));
 const often=parts.length===1&&plan.ends[0]==='MOST'&&parts[0].when.latest?mostOften(parts[0],plan.time.ever):'';
 return answer({parts,lead:plan.time.ever&&often?often:agreement(topics),lines:often&&!plan.time.ever?[lines[0]+' '+often]:lines,more:[...parts.map(uncertain),...parts.map(fullerYear)],rows:leadersOf(parts)});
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
 const longer=(plan.top??0)>LONGEST_LIST?[`The chat lists up to ${LONGEST_LIST} counties. The map linked below ranks them all.`]:[];
 return answer({parts,lines:[lists.join('\n\n')],more:[...parts.map(uncertain),...parts.map(fullerYear),...longer],rows});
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
 return measure.ranks?`${told}. ${measure.ranks(found.place-1,found.sharing.length)}`:`${told}, ${rankWords(part,found)}.`;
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
 const parts=topics.flat(),lines=plan.counties.flatMap(row=>parts.map(part=>standingOf(part,row)));
 return answer({parts,lines,rows:plan.counties.flatMap(row=>parts.map(({measure})=>({row,measure})))});
}
/** "Is Sumner County the top wheat county?" */
function isItFirst(plan,topics){
 const parts=topics.flat(),[row]=plan.counties,yes=parts.map(part=>{const found=placeOf(part,row);return found?plan.nth?found.place===plan.nth:found.place===1:false;});
 const lines=parts.map((part,n)=>{
  const found=placeOf(part,row),start=parts.length>1||!found?'':yes[n]?'Yes. ':'No. ';
  const first=plan.nth&&yes[n]?`${called(row)} ${part.measure.tied?`ranks ${nth(plan.nth)} for ${tiedFor(part)}`:`${wordsFor(part,found.value)[0]} ${wordsFor(part,found.value)[2].replace('the ',`the ${nth(plan.nth)} `)}`}${whenOf(part)}: ${amountOf(part,found.value,[row])}.`:leader(part);
  const often=plan.time.ever&&part.end==='MOST'&&part.when.latest?' '+mostOften(part,false):'';
  return start+first+(yes[n]?plan.nth?'':' '+runnersUp(part):' '+standingOf(part,row))+often;
 });
 const lead=parts.length<2?'':yes.every(Boolean)?'Yes.':!yes.some(Boolean)?'No.':topics.length>1?'It depends on what you compare.':'The two sources disagree.';
 return answer({parts,lead,lines,more:parts.map(uncertain),rows:[...parts.map(({measure})=>({row,measure})),...leadersOf(parts)]});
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
 const end=plan.less?'LEAST':plan.ends[0],lines=parts.map(given=>{
  const part={...given,end},{measure}=part,have=plan.counties.filter(row=>figureOf(part,row)!==null),gone=plan.counties.filter(row=>!have.includes(row));
  const missing=gone.length?`KFM has no figure on ${measure.named} for ${calledAll(gone)}${whenOf(part)}.`:'';
  if(have.length<2)return [missing,...have.map(row=>standingOf(part,row))].join(' ');
  const sorted=[...have].sort((a,b)=>(figureOf(part,b)-figureOf(part,a))*(end==='MOST'?1:-1)),[a,b]=sorted,top={...part,end:'MOST'},places=sorted.map(row=>placeOf(top,row));
  const word=end==='LEAST'&&measure.less?measure.less:measure.more,shown=row=>amountOf(part,figureOf(part,row),[row]);
  const ranks=places.map(({place})=>numbered(place));
  if(have.length===2){
   const same=figureOf(part,a)===figureOf(part,b),yes=plan.yesOrNo&&parts.length===1&&!same?(a===plan.counties[0]?'Yes. ':'No. '):'';
   if(same)return `${plan.yesOrNo&&parts.length===1?'No. ':''}${calledAll(have)} ${measure.next?'have the same':'show the same figure for'} ${measure.named}${whenOf(part)}: ${shown(a)}. ${missing}`.trim();
   const verb=measure.high[0].replace(/ (?:had|warmed)$/,''),told=row=>measure.tells(figureOf(part,row),row);
   const close=isEstimate(part)&&!certain(part,a,b)?' The difference is within the margin of error, so the order is not certain.':'';
   const compared=measure.turned?`${called(a)} ${told(a)}${whenOf(part)}, and ${called(b)} ${told(b)}`:`${called(a)} ${verb} ${word}${whenOf(part)}: ${shown(a)}, against ${measure.brief(figureOf(part,b),b)} in ${called(b)}`;
   return `${yes}${compared}. They rank ${joined(ranks)} of ${countedIn(part)}.${close} ${missing}`.trim();
  }
  return `${upper(measure.named)}${whenOf(part)}, ${measure.next?end==='MOST'?'the earliest first':'the latest first':end==='MOST'?'from high to low':'from low to high'}: ${sorted.map((row,n)=>`${called(row)} ${shown(row)} (${ranks[n]} of ${countedIn(part)})`).join('; ')}. ${missing}`.trim();
 });
 return answer({parts,lines,rows:plan.counties.flatMap(row=>parts.map(({measure})=>({row,measure})))});
}

const KINDS={first:whichIsFirst,place:whichIsNth,list:topOf,check:isItFirst,each:eachOf,among:amongThem};
/** Whether each measure has the end that is asked about. No county has "the smallest largest town". */
const canBeSaid=parts=>parts.length>0&&parts.every(({measure,end})=>end==='MOST'?measure.high:measure.low);
// A reply holds 4,096 bytes. Twenty counties for each of five things take more.
const LONGEST_ANSWER=3900,MOST_NAMED=20;
/** The answer to a plan from kansas-county-questions.mjs, or null when no figure fits it. One that is too long is cut down. */
export function answerPlan(plan,now,whole=true){
 const topics=topicsOf(plan,now),parts=topics.flat();
 if(!canBeSaid(parts))return null;
 // "How many people have ever lived in Reno County?" asks about all the years together.
 if(plan.time.ever&&(plan.kind==='each'||plan.kind==='among')&&parts.some(({measure})=>measure.first))return null;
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
function ownRecord({measure,end},row){
 const years=yearsOf(measure);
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
