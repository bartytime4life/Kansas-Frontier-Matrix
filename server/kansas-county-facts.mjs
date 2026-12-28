// Checked facts for the public chat's AI, sent along with a question about a Kansas county: its part of the state, county
// seat, largest town, founding date and latest population. The same facts are shown under the reply as cards.
//
// Without them the model answers from memory, and it put Barton County, in the middle of the state, in the southwest. The
// facts are copied from the website's released datasets by scripts/prepare-chat-county-facts.mjs, and the county seats
// are the checked list in kansas-county-seats.mjs. A county in another state never gets the facts of its Kansas namesake.
import TABLE from './kansas-county-facts.generated.json' with {type:'json'};
import {COUNTY_SEATS,called,readQuestion,rowsFor} from './kansas-county-seats.mjs';

export const FACTS_INTRO='KFM’s checked facts, from the tables on this website. Use them if the question needs them, even if your memory differs. If you mention them, call them KFM’s checked facts.';
const KANSAS_ONLY='KFM covers Kansas only and has no facts about places in other states.';
// More counties than this get their county seats only, so the facts stay small enough to travel with a question.
const MOST_COUNTIES=12;

const count=value=>value.toLocaleString('en-US');
const day=value=>new Date(value+'T00:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',year:'numeric',month:'long',day:'numeric'});
const partOfState=row=>`in ${TABLE.counties[row.county].part.toLowerCase().replace(' ','-')} Kansas`;
/** All that is known about a county. */
function countyLine(row){
 const facts=TABLE.counties[row.county],people=`${count(facts.townPeople)} people in the ${TABLE.census} census`;
 const later=facts.again.map(({dissolved,founded})=>(dissolved?`; dissolved in ${dissolved.slice(0,4)}, founded again `:'; founded again on other land ')+day(founded)).join('');
 return [`${row.county} County, Kansas: ${partOfState(row)}`,
  ...(facts.town===row.seat?[`County seat and largest town: ${called(row)}, ${people}`]:[`County seat: ${called(row)}`,`Largest town: ${facts.town}, ${people}`]),
  `Founded (created by law): ${day(facts.founded)}${facts.foundedAs?`, as ${facts.foundedAs} County`:''}${later}`,
  `Population of the whole county: ${count(facts.people)} (Census Bureau estimate for ${day(TABLE.estimate)})`].join('. ')+'.';
}
const title=text=>text[0].toUpperCase()+text.slice(1);
/** The same facts as a card for the visitor, with a link to the county's page. */
function countyCard(row){
 const facts=TABLE.counties[row.county];
 return {title:`${row.county} County`,url:`/counties/${row.county.toLowerCase()}`,label:`Open ${row.county} County’s page`,rows:[
  ['Part of Kansas',title(partOfState(row).replace(/^in | Kansas$/g,''))],['County seat',called(row)],
  ['Largest town',`${facts.town}, ${count(facts.townPeople)} people in the ${TABLE.census} census`],
  ['Founded by law',[day(facts.founded)+(facts.foundedAs?`, as ${facts.foundedAs} County`:''),...facts.again.map(({dissolved,founded})=>(dissolved?`dissolved in ${dissolved.slice(0,4)}, founded again `:'founded again on other land ')+day(founded))].join('; ')],
  ['People in the county',`${count(facts.people)} on ${day(TABLE.estimate)}`],
 ]};
}
const townCard=row=>({...countyCard(row),rows:countyCard(row).rows.slice(0,2)});
/** Only where a town is. The county's own figures beside it would read as the town's. */
const townLine=row=>`${called(row)} is the county seat of ${row.county} County, ${partOfState(row)}.`;

// These go on from the question before: "And Barton?", "How many people live there?", "When was the county seat chosen?" and,
// for lack of any other subject, a question of a few words such as "How many people?".
const GOES_ON=/^(?:and|or|but|also|what about|how about)\b/;
const BACK='(?:it|its|they|them|their|theirs|this|that|these|those|both|here|the (?:two|others?)|(?<!\\b(?:is|are|was|were|be|been) )there)\\b',POINTS_BACK=new RegExp(`\\b${BACK}`);
const THE_COUNTY=/\bthe (?:(?:big|clos|larg|main|near|new|old|small|whole|entire)\w* )?(?:county|counties|town|towns|city|cities|area|place|region|population|people)\b(?! (?:of|in|near|with|who|that|seats)\b)/;
// Beside a place of its own, a question points back only to compare or to place a town. "Ford County and its towns", "What is
// it like in Ford County?" and "Hays and its history" do not.
const ITS_TOWN='(?:its|their) (?:[^# ]+ ){0,3}(?:town|city|citie|seat|capital)s?\\b';
const POINTS_PAST=new RegExp([
 // "Is it larger than Ford County?", "Was it founded before Ford County?", "Is it west of Ford County?", "How far is it to Ford County?"
 `^(?!.*\\bit (?:like (?!#)|(?:true|possible|right|correct)\\b))[^#]*\\b${BACK}[^#]*\\b(?:(?:than|compared?|versus|vs|against|from|near|closer?|next to|border(?:s|ing)?|touch(?:es|ing)?|as|like|before|after|(?:north|south|east|west)\\w* of) (?:[^# ]+ ){0,5}|(?:and|or|to) (?:in |the )?)#`,
 // "How far is Ford County from there?", "Which is larger, Ford County or that one?", "Is Ford County older?"
 `\\b(?:than|to|from|with|as|against|like|near|border|touch) ${BACK}`,`\\b(?:and|or) ${BACK}(?: one| county)?$`,'^[^#]*#[^#]*\\b(?:compare|differ|bigger|larger|smaller|older|younger|richer|poorer|closer|farther)$',
 // "Is its largest town Hays?", "Is Hays its largest town?", "Is Hays in that county?"
 `\\b${ITS_TOWN}[^#]*#`,`# (?!and |or |count)(?:[^# ]+ ){0,2}(?:${ITS_TOWN}|(?:in|of) (?:it|this|that|these|those)\\b|(?<!\\b(?:is|are) )there\\b)`,
].join('|'));
const BRIEF=6;
// The word before "county" that does not name one. "Maricopa County" is not in Kansas and starts a new subject.
const NOT_A_NAME=new Set('a an the this that which what whose each every any all another other same one no some my your our their its in of and or per by is are was kansas whole entire home rural neighboring nearby nearest largest biggest smallest oldest newest first last next'.split(' '));
// These names are ordinary words too. In small letters and without "County" they are read as those words.
const ORDINARY=new Set('barber bourbon brown butler chase clay cloud elk eureka ford grant gray independence lane liberal republic rice rush saline sedan smith'.split(' '));
const inSmallLetters=(name,question)=>!new RegExp(`\\b(?:${name[0].toUpperCase()+name.slice(1)}|${name.toUpperCase()})\\b`).test(question);
export const isOrdinaryWord=(name,question)=>!name.as&&ORDINARY.has(name.name)&&inSmallLetters(name.name,question);
const COMPARES=['compare','compared','than','versus','vs'];

/** "Shawnee in Johnson County" is a town. */
const isTownIn=(items,n)=>/^(?:(?:also|found|located|really|still) )?in # county\b/.test(items.slice(n+1,n+5).map(item=>item.name?'#':item.word).join(' '));
/** Whether the words around a name without "County" tie it to a question about counties. */
function belongs(items,n,compares){
 const word=k=>items[k]?.word??'',either=k=>/^(?:and|or)$/.test(word(k));
 if(isTownIn(items,n))return false;
 // "Barton", "And Barton?", "Barton, Ellis or Rush", "Ellis County and Rush", "Barton or this one"
 if(items.length===1||items[n-1]?.name||items[n+1]?.name||either(n+1)&&(items[n+2]?.name||/^(?:it|that|this)$/.test(word(n+2)))||either(n-1)&&(n===1||items[n-2]?.name||/^(?:county|it|one|that|this)$/.test(word(n-2))))return true;
 // "more people than Ford", "What about Barton?", "Does Ford have more people than Gray County?"
 return /^(?:about|between|compared?|for|from|in|like|of|than|to|unlike|versus|vs|with)$/.test(word(n-1))||/^(?:than|versus|vs)$/.test(word(n+1))
  ||compares&&/^(?:are|did|do|does|has|have|is|was|were)$/.test(word(n-1));
}
/** "The Osage" and "the Cheyenne and Kiowa" are peoples. */
const isPeople=(items,n)=>items[n-1]?.word==='the'||/^(?:and|or)$/.test(items[n-1]?.word)&&Boolean(items[n-2]?.name)&&isPeople(items,n-2);

/**
 * The checked facts for a question, as text for the AI and as cards for the visitor, and what they are about, so that the
 * next question can go on from it. `selected` is the county picked on the map, `earlier` is the result for the question
 * before it in the same conversation, and `also` holds counties that the question means without naming them.
 */
export function countyFacts(question,{selected=null,earlier=null,also=[]}={}){
 const asked=readQuestion(question),{names,shape,words,has}=asked,kansas=has('kansas','ks');
 // "Do they grow rice there?" and "Did the Osage live there?" name no place.
 const noPlace=name=>!name.as&&isPeople(asked.items,asked.items.indexOf(name))||isOrdinaryWord(name,question);
 const placed=!names.every(noPlace),pointsBack=(placed?POINTS_PAST:POINTS_BACK).test(shape),unnamed=!placed&&(THE_COUNTY.test(shape)||words.length<=BRIEF&&!asked.aboutSeats&&!kansas);
 if(!kansas&&(asked.elsewhere||earlier?.elsewhere&&(GOES_ON.test(shape)||pointsBack||unnamed)))return {text:'',cards:[],counties:[],towns:[],aboutSeats:false,elsewhere:true,pointsBack:!asked.elsewhere&&(pointsBack||GOES_ON.test(shape)||THE_COUNTY.test(shape))};

 const aboutSeats=asked.aboutSeats||Boolean(earlier?.aboutSeats)&&GOES_ON.test(shape);
 // A name counts as "Barton County", as "Hays, Kansas", in "What county is Hays in?", in a question about county seats, and
 // without "County" where counties are the subject.
 const compares=has(...COMPARES),aboutCounties=has('county','counties')||Boolean(earlier?.counties.length)||names.length>1&&compares;
 const meant=name=>{
  if(name.away)return null;
  if(name.as==='county'||aboutSeats)return name.as??'either';
  if(name.as==='unclear')return kansas?'town':null;
  if(noPlace(name))return null;
  const n=asked.items.indexOf(name),joined=aboutCounties&&belongs(asked.items,n,compares);
  // "Wichita" alone is the city, not Wichita County. "Johnson" is the county, not Johnson City.
  const city=name.town&&(name.as==='town'||name.town!==name.county&&!name.town.also);
  if(joined&&name.county&&(!city||asked.asksCounty&&(asked.items[n-1]?.word==='or'||asked.items[n+1]?.word==='or')))return 'county';
  // The last two are "Is Dodge City in Barton County?" and, after a question about that county, "Is Dodge City there?".
  return name.town&&(name.inKansas||asked.asksCounty||joined||isTownIn(asked.items,n)||pointsBack)?'town':null;
 };
 const named=names.flatMap(name=>{const as=meant(name);return as?[{...name,as:as==='either'?undefined:as}]:[];});
 const rows=rowsFor(named,has('seats')),counties=new Set(rows.filter(row=>named.some(name=>name.as!=='town'&&name.county===row))),towns=new Set(rows);

 const newCounty=names.some(name=>name.as==='unclear')||[...shape.matchAll(/(\S+) county\b/g)].some(([,word])=>word!=='#'&&!NOT_A_NAME.has(word));
 for(const row of also)counties.add(row);
 if(selected)counties.add(selected);
 if(earlier&&!newCounty&&(pointsBack||unnamed)){
  // A county that is asked about now is never crowded out by those from before.
  const room=()=>!rows.length||new Set([...counties,...towns]).size<MOST_COUNTIES;
  for(const row of earlier.counties)if(room())counties.add(row);
  for(const row of earlier.towns)if(room())(has('county')?counties:towns).add(row);
 }
 for(const row of counties)towns.delete(row);

 const about={counties:[...counties],towns:[...towns],aboutSeats,elsewhere:asked.elsewhere&&!counties.size&&!towns.size};
 const all=[...about.counties,...about.towns],listed=all.length?all:aboutSeats&&!names.length?COUNTY_SEATS:[];
 const many=listed.length>MOST_COUNTIES,away=names.some(name=>name.away)?[KANSAS_ONLY]:[];
 const text=many?`${FACTS_INTRO} County seats of ${listed.length} Kansas counties: ${listed.map(row=>row.county+': '+called(row)).join('; ')}.`
  :all.length?[FACTS_INTRO,...about.counties.map(countyLine),...about.towns.map(townLine),...away].join('\n'):'';
 const cards=many?[]:[...about.counties.map(countyCard),...about.towns.map(townCard)];
 return {text,cards,...about};
}
