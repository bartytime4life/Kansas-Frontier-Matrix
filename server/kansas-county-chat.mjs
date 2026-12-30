// What the public chat says about Kansas counties on its own, and what it hands to the AI.
//
// 1. A question that a table settles is answered from it: county seats, and which county has the most or the least of
//    something. The AI does not see it.
// 2. A question that no table settles, and that the AI would guess at, gets a fixed note: a county in another state, a
//    ranking that KFM does not make, a comparison by something it has no figures for, or the weather right now.
// 3. Any other question goes to the AI with checked facts, and the visitor sees the same facts under the reply.
import {COUNTY_SEATS,COUNTY_SEATS_SOURCE,countyElsewhere,countySeatAnswer,readQuestion} from './kansas-county-seats.mjs';
import {FACTS_INTRO,countyFacts} from './kansas-county-facts.mjs';
import {answerPlan,comparisonFacts,countyComparison} from './kansas-county-rankings.mjs';
import {comparisonIn,spelled} from './kansas-county-questions.mjs';

const SEAT_OF=new Map(COUNTY_SEATS.map(row=>[row.county,row]));
/** What a reply stands on, instead of the map context that it does not use. */
const SEATS=Object.freeze({key:'kansas-county-seats',label:'Kansas county seats',boundary:'Checked reference list; not admitted evidence',
 references:Object.freeze([Object.freeze({label:COUNTY_SEATS_SOURCE.label,url:COUNTY_SEATS_SOURCE.url,role:'SOURCE_CONTEXT'})])});
const COMPARED=Object.freeze({key:'kansas-county-comparison',label:'Kansas counties compared',boundary:'Figures from the tables behind the county pages; not admitted evidence'});
const page=(url,label)=>Object.freeze({label,url,role:'SITE_PAGE'});
const COVERS=Object.freeze({key:'kfm-coverage',label:'What KFM covers',boundary:'A fixed note; no figures are looked up',
 references:Object.freeze([page('/counties#county-atlas','Map and ranking of all 105 Kansas counties'),page('/records','Kansas records: the most, the least and the first')])});

const CAN_COMPARE='It can compare the 105 Kansas counties by land, people, growth, age, household income, wheat, corn, sorghum, soybeans, cattle, rain, temperature, tornado and hail records, earthquakes, farms, home values, rent, jobs, bridges and founding date.';

// ---- Notes ----
/** Rankings that KFM does not make. The words are about harm to people, or about how poor a place is. */
const NOT_RANKED=/\b(?:crimes?|criminals?|murders?|homicides?|killings?|violen(?:t|ce)|thefts?|robber(?:y|ies)|burglar(?:y|ies)|assaults?|arrests?|shootings?|gangs?|drugs?|overdoses?|meth|safest|safer|safe|unsafe|(?:most|least|more|less) dangerous|poorest|poorer|poverty|deaths?|died|die|dead|deadl(?:y|ier|iest)|fatal(?:ity|ities)?|killed|mortality|suicides?|casualt(?:y|ies)|damages?|destruction|(?:most|least|more) destructive|costliest|worst (?:storms?|floods?|flooding|tornado(?:es|s)?|disasters?|weather))\b/;
const ABOUT_POVERTY=/\b(?:poorest|poorer|poverty)\b/;
const COMPARES=/\b(?:most|least|fewest|more|less|fewer|highest|lowest|higher|lower|largest|biggest|smallest|top|worst|best|rank(?:s|ed|ing|ings)?|safest|safer|poorest|poorer|deadliest|deadlier|costliest)\b/;
const ASKS_COUNTY=/\b(?:which|what)(?: (?:kansas|one|part|other))? count(?:y|ies)\b|\bcount(?:y|ies)\b.*\b(?:most|least|fewest|highest|lowest)\b|\b(?:most|least|\S+est)(?: \S+){0,3} count(?:y|ies)\b|\brank\b.*\bcount(?:y|ies)\b/;
/** "Which county is the most beautiful?" asks for an opinion, "… and why?" for an explanation. Those go to the AI. */
const FOR_THE_AI=/\b(?:why|how come|explain|because|reasons?|history|historic(?:al|ally)?|story|stories|should|think|opinion|if|best|better|favou?rite|greatest|beautiful|prettiest|pretty|scenic|interesting|famous|fun|nicest|friendliest|coolest|weirdest|strangest|unusual|unique|haunted|scariest|important|influential|popular|underrated|boring|likely|known|visit|live in|move to|retire|raise a family|first (?:to|that)|describe|about|difference|like)\b/;
const REFERS=/\b(?:about|at|by|did|do|does|for|from|has|in|of|to) the (?:kansas )?county (?:having|that|where|which|with)\b/;
const superlative=shape=>/\b(?:most|least|fewest|more|fewer|less|worst)\b/.test(shape)||shape.split(' ').some(word=>/^\w{3,}est$/.test(word)&&!/^(?:west|northwest|southwest|midwest|forest|harvest|interest|request|honest|guest|quest|protest|contest|invest|nest|test|rest|best|priest|arrest|modest|latest)$/.test(word));

/** "The largest county in the United States" */
const NATION=new Set('united states us usa u s america american country nation national nationally nationwide world'.split(' '));
/** Words that only narrow a question to some counties: "Which county in western Kansas has the most people?" */
const PART_OF_STATE=/^(?:(?:north|south|east|west|central)(?:ern|east|west|eastern|western|central)?|part|parts|half|corner|region|regions|area|rural|urban|plains|hills|flint)$/;
/** Measures that stay close to what is asked when a word is added: "irrigated corn", "wheat per person", "rain in July". */
const STAYS_NEAR=/^(?:wheat|corn|sorghum|soybeans|cattle|beefCows|milkCows|feedlots|rain|heat|july|january|warming|growth|gain|quakes|strongestQuake|income|homeValue|rent|age|degrees)/;
/** What may come right after a measure without making it another thing. "The wheat price" and "tornado shelters" are other things. */
const GOES_ON=/^(?:above|after|before|below|but|during|except|growers|near|only|outside|over|per|per-square-mile|record-temperature|risk|risks|since|under|until|when|while|with|within|without)$/;
/**
 * Whether the nearest answer is near enough. The most people with a pilot's license is no nearer to the most people than to
 * anything else, and neither is the biggest lake to the largest county.
 */
const isNear=({measures:[id],left,parts})=>left.every(word=>PART_OF_STATE.test(word))
 ||STAYS_NEAR.test(id)&&!parts.some((part,n)=>part==='='+id&&left.includes(parts[n+1])&&!GOES_ON.test(parts[n+1]));

/** "Which counties grow wheat?" and "Which county doesn't?" No table has these lists: the USDA leaves out who grows little. */
const wantsList=({measures,comparesOnly,left},shape)=>/\b(?:which|what) (?:kansas )?count(?:y|ies)\b/.test(shape)&&measures.length===1&&STAYS_NEAR.test(measures[0])&&!comparesOnly&&left.every(word=>word==='without-any');

/** "How hot is it in Reno County right now?" The tables hold averages and past years, and the AI has no weather at all. */
const NOW=/\b(?:right now|now|today|tonight|tomorrow|yesterday|current(?:ly)?|at the moment|this (?:afternoon|evening|month|morning|week|weekend)|(?:last|next) (?:few days|month|night|week|weekend)|raining|snowing)\b/;
const WEATHER=/\b(?:weather|forecast|rain\w*|precipitation|snow\w*|hail\w*|temperatures?|(?:how|is it) (?:\w+ )?(?:hot|cold|warm|cool|windy|wet|dry)|(?:hott|cold|warm|cool|wett|dri)est|winds?|storms?|tornado(?:es|s)?|twisters?|flood(?:s|ing)?|drought|smoke)\b/;
const WARNING=/\b(?:tornado|storm|thunderstorm|weather|flood|wind|winter|blizzard|heat|fire|freeze|frost) (?:warnings?|watch(?:es)?|alerts?|advisor(?:y|ies))\b|\bforecast\b|^(?:what|how) is the weather(?: like)?(?: (?:at|around|for|here|in|near|out|outside|there)\b(?!.* (?:in|during) ).*)?$/;
const shapeOf=asked=>asked.items.map(item=>item.word??item.name).join(' ');
/** The page that has it, for the county that is named or that `about` stands for, or null when the question is another one. */
function weatherNote(question,about){
 const asked=readQuestion(question),shape=shapeOf(asked);
 if(asked.elsewhere||!(NOW.test(shape)&&WEATHER.test(shape)||WARNING.test(shape))||/\b(?:why|explain|because|history)\b/.test(shape))return null;
 const named=[...new Set(asked.names.filter(name=>!name.away).map(name=>name.as==='county'?name.county:name.town??name.county))],rows=named.length?named:about?.rows??[];
 if(!rows.length&&!asked.has('county','counties'))return null;
 const [row]=rows.length===1?rows:[];
 return {context:{...COVERS,references:Object.freeze([page(row?`/counties/${row.county.toLowerCase()}#county-today`:'/counties',row?`Today in ${row.county} County`:'Choose a county')])},
  text:'The chat has no live weather. Each county page has it under “Today”: the latest report from the nearest airport, current National Weather Service alerts and river flow. For safety decisions, use weather.gov.'
   +'\n\nThe chat can look up averages: ask how much rain a county gets, or which county is the hottest.'};
}

/** A fixed reply for a question that the AI would only guess at, or null. */
function countyNote(question,{earlier,now}){
 const asked=readQuestion(question),shape=shapeOf(asked),there=countyElsewhere(asked);
 if(there||earlier?.elsewhere&&earlier.noted&&countyFacts(question,{earlier}).pointsBack){
  const [row]=there?.namesakes.length===1?there.namesakes:[];
  return {elsewhere:true,text:'KFM covers Kansas only, so it has nothing to say about a county in another state.'
   +(row?`\n\nKansas has a ${row.county} County too. Its county seat is ${row.seat}. To ask about that one, write “${row.county} County, Kansas”.`:'\n\nAsk about any of the 105 counties in Kansas instead.')};
 }
 // A question that names a Kansas county is about that one, and goes to the AI with its facts.
 if(asked.elsewhere||!asked.has('county','counties')||asked.names.some(name=>name.as==='county'))return null;
 if(NOT_RANKED.test(shape)&&COMPARES.test(shape)&&!/\b(?:why|explain|history)\b/.test(shape))return {
  text:`KFM does not rank counties by crime, poverty, deaths or damage.${ABOUT_POVERTY.test(shape)?' To compare what households earn, ask which county has the lowest or the highest household income.':'\n\n'+CAN_COMPARE}`};
 // The question before may have settled what this one is about, and then countyComparison() has answered it.
 const plan=comparisonIn(question);
 const lists=Boolean(plan)&&!plan.counties.length&&(plan.countsCounties||Boolean(plan.bound)||wantsList(plan,shape));
 if(FOR_THE_AI.test(shape)||!lists&&!(ASKS_COUNTY.test(shape)&&superlative(shape)))return null;
 // "What is the median income in the county with the most cattle?" and "Is the county with the most people also the one with
 // the most jobs?" go to the AI with the figures. "The highest income growth" is one thing, and no table has it.
 if(!plan?.compound&&!plan?.bound&&(plan?.led.length&&(plan.led.length<plan.measures.length||REFERS.test(shape))||plan?.measures.length>1&&!plan.left.length))return null;
 // "What do people do in the largest county?"
 if(plan&&!plan.asksFigure)return null;
 const kind=plan?.kind??(lists&&!plan.countsCounties?asked.has('counties')?'list':'first':null),near=plan?.measures.length===1&&['first','list','place','over'].includes(kind)?answerPlan({...plan,kind},now):null;
 if(near&&plan.left.length&&plan.left.every(word=>NATION.has(word)))return {...near,near:true,text:'KFM covers Kansas only, so this is the answer for the 105 Kansas counties.\n\n'+near.text};
 return near&&isNear(plan)?{...near,near:true,text:'The chat cannot look up exactly that, so it will not guess. This is the nearest answer in KFM’s tables, for the whole state.\n\n'+near.text}
  :{text:'The chat cannot look that up in KFM’s tables, so it will not guess.\n\n'+CAN_COMPARE};
}

// ---- What the chat does with a question ----
const seatRows=rows=>rows.map(row=>SEAT_OF.get(row.county));
const MOST_MEANT=3;
/**
 * The counties that "it", "there", "this county" or a question without a subject stand for: those in the reply before, or
 * else the one picked on the map. After a question about a county seat it may be the town, which `orTown` says. `facts`
 * belongs to the reply before, and `before` to the one before that.
 */
function countiesMeant(question,{selected,facts,before}){
 const spokenOf=turn=>!turn||turn.towns.length?[]:turn.about??turn.counties.filter(row=>row!==selected);
 let rows=spokenOf(facts);
 // "Which one is larger?" after "How big is Ellis County?" and "And Reno County?" is about both.
 const both=new Set([...spokenOf(before),...rows]);
 if(rows.length===1&&both.size<=MOST_MEANT&&/\b(?:both|compare|the two|them|which)\b/i.test(question))rows=[...both];
 if(selected&&(/\b(?:here|this county)\b/i.test(question)||!rows.length&&!facts?.towns.length))rows=[selected];
 const {names}=readQuestion(question);rows=rows.filter(row=>!names.some(name=>name.county===row));
 if(!rows.length||rows.length>MOST_MEANT||!/\bwhich one\b/i.test(question)&&!countyFacts(question,{earlier:{counties:rows,towns:[]}}).counties.includes(rows[0]))return null;
 return {rows,orTown:Boolean(facts?.aboutSeats)};
}
/**
 * A reply that needs no AI, or null. `selected` is the county picked on the map, `earlier` the last turn of the same
 * conversation and `before` the facts of the one before it. The reply carries what the next question can go on from.
 */
export function countyReply(typed,{selected=null,earlier=null,before=null,now=Date.now()}={}){
 const question=spelled(typed);
 const about=countiesMeant(question,{selected,facts:earlier?.facts,before}),seats=countySeatAnswer(question,about?.rows.length===1?about.rows[0]:selected);
 if(seats)return {reason:'CHECKED_LIST_ONLY',text:seats,context:SEATS,facts:countyFacts(question,{selected,earlier:earlier?.facts}),comparison:null,
  followUp:'Would you like to ask about the history of this county, or about another county seat?'};
 const weather=weatherNote(question,about),found=weather?null:countyComparison(question,{about,earlier:earlier?.comparison,now});
 if(found)return compared(question,found,selected);
 const note=weather??countyNote(question,{earlier:earlier?.facts,now});
 if(!note)return null;
 if(note.near)return compared(question,note,selected);
 // After the weather in Reno County, "How many people live there?" is still about Reno County.
 const facts=weather?countyFacts(question,{selected,earlier:earlier?.facts}):{text:'',cards:[],counties:[],towns:[],aboutSeats:false,elsewhere:Boolean(note.elsewhere)};
 return {reason:'SITE_NOTE',text:note.text,context:note.context??COVERS,comparison:null,facts:{...facts,noted:true},
  followUp:'Would you like to ask which Kansas county has the most or the least of something?'};
}
/** A looked-up comparison. The county that leads is the one "How many people live there?" goes on from. */
function compared(question,{text,references,counties,plan},selected){
 const about=seatRows(counties.slice(0,MOST_MEANT)),facts=countyFacts(question,{selected,also:about});
 return {reason:'CHECKED_LIST_ONLY',text,context:{...COMPARED,references},comparison:plan,
  facts:{...facts,about,elsewhere:false},
  followUp:'Would you like to see the top ten, another year, or how one county ranks?'};
}
/** The checked facts that go to the AI with any other question, and the cards that the visitor sees under its reply. */
export function countyFactsFor(typed,{selected=null,earlier=null,before=null,now=Date.now()}={}){
 const question=spelled(typed);
 const about=countiesMeant(question,{selected,facts:earlier,before}),compared=comparisonFacts(question,{about,now});
 // "Which one is the better place to live in?" is about both counties before it, and countyFacts() knows only the last reply.
 const facts=countyFacts(question,{selected,earlier,also:[...about?.rows.length>1?about.rows:[],...seatRows(compared.leaders)]});
 if(facts.elsewhere||!compared.lines.length)return facts;
 const cards=facts.cards.map(card=>({...card,rows:[...card.rows,...(compared.rows.get(card.title.replace(/ County$/,''))??[])]}));
 return {...facts,text:[facts.text||FACTS_INTRO,...compared.lines].join('\n'),cards:[...compared.cards,...cards]};
}
