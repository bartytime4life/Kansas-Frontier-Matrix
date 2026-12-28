// The county seat of each of the 105 Kansas counties, for the public chat.
//
// The chat's model has no such list. It answered from memory and named wrong towns, so a plain county seat question
// is now answered from this list and never reaches the model (countySeatAnswer). With any other question about a
// Kansas county the model gets checked facts, the county seat among them (kansas-county-facts.mjs).
//
// Checked December 27, 2026. Two public lists and the University of Kansas map below agree on all 105, and every town
// is a current city of its county in data/kansas-places-v1. This is a reference list, not a KFM evidence release.
export const COUNTY_SEATS_SOURCE=Object.freeze({
 label:'Kansas Counties and County Seats, a University of Kansas map (PDF)',
 url:'https://ksdata.ku.edu/ksdata/ksah/rankings/cntyseat.pdf',
 checked:'2026-12-27',
});
const SEATS={
 Allen:'Iola',Anderson:'Garnett',Atchison:'Atchison',Barber:'Medicine Lodge',Barton:'Great Bend',
 Bourbon:'Fort Scott',Brown:'Hiawatha',Butler:'El Dorado',Chase:'Cottonwood Falls',Chautauqua:'Sedan',
 Cherokee:'Columbus',Cheyenne:'St. Francis',Clark:'Ashland',Clay:'Clay Center',Cloud:'Concordia',
 Coffey:'Burlington',Comanche:'Coldwater',Cowley:'Winfield',Crawford:'Girard',Decatur:'Oberlin',
 Dickinson:'Abilene',Doniphan:'Troy',Douglas:'Lawrence',Edwards:'Kinsley',Elk:'Howard',
 Ellis:'Hays',Ellsworth:'Ellsworth',Finney:'Garden City',Ford:'Dodge City',Franklin:'Ottawa',
 Geary:'Junction City',Gove:'Gove City',Graham:'Hill City',Grant:'Ulysses',Gray:'Cimarron',
 Greeley:'Tribune',Greenwood:'Eureka',Hamilton:'Syracuse',Harper:'Anthony',Harvey:'Newton',
 Haskell:'Sublette',Hodgeman:'Jetmore',Jackson:'Holton',Jefferson:'Oskaloosa',Jewell:'Mankato',
 Johnson:'Olathe',Kearny:'Lakin',Kingman:'Kingman',Kiowa:'Greensburg',Labette:'Oswego',
 Lane:'Dighton',Leavenworth:'Leavenworth',Lincoln:'Lincoln Center',Linn:'Mound City',Logan:'Oakley',
 Lyon:'Emporia',McPherson:'McPherson',Marion:'Marion',Marshall:'Marysville',Meade:'Meade',
 Miami:'Paola',Mitchell:'Beloit',Montgomery:'Independence',Morris:'Council Grove',Morton:'Elkhart',
 Nemaha:'Seneca',Neosho:'Erie',Ness:'Ness City',Norton:'Norton',Osage:'Lyndon',
 Osborne:'Osborne',Ottawa:'Minneapolis',Pawnee:'Larned',Phillips:'Phillipsburg',Pottawatomie:'Westmoreland',
 Pratt:'Pratt',Rawlins:'Atwood',Reno:'Hutchinson',Republic:'Belleville',Rice:'Lyons',
 Riley:'Manhattan',Rooks:'Stockton',Rush:'La Crosse',Russell:'Russell',Saline:'Salina',
 Scott:'Scott City',Sedgwick:'Wichita',Seward:'Liberal',Shawnee:'Topeka',Sheridan:'Hoxie',
 Sherman:'Goodland',Smith:'Smith Center',Stafford:'St. John',Stanton:'Johnson City',Stevens:'Hugoton',
 Sumner:'Wellington',Thomas:'Colby',Trego:'WaKeeney',Wabaunsee:'Alma',Wallace:'Sharon Springs',
 Washington:'Washington',Wichita:'Leoti',Wilson:'Fredonia',Woodson:'Yates Center',Wyandotte:'Kansas City',
};
// The official names of these three towns are longer than the names people use.
const ALSO_CALLED={Gove:'Gove',Lincoln:'Lincoln',Stanton:'Johnson'};
export const COUNTY_SEATS=Object.freeze(Object.entries(SEATS).map(([county,seat])=>Object.freeze({county,seat,also:ALSO_CALLED[county]??null})));

// One spelling for comparing: lower case, without punctuation or possessives, "Saint" as "st" and "Ft." as "fort".
// Only "county's" keeps its s, because it tells "Johnson County's seat" from "Johnson, county seat".
const plain=value=>value.normalize('NFKC').toLowerCase()
 .replace(/\bcounty['’ʼ]s\b/g,'countys').replace(/['’ʼ]s\b/g,'').replace(/['’ʼ]/g,'').replace(/\bu\.\s?s\b/g,'us').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
 .replace(/\bcountyseat/g,'county seat').replace(/\bco (?=seats?\b)/g,'county ').replace(/\b(seats?) of (?:(?:the|its|county) )*government\b/g,'county $1').replace(/\b(what|where)s\b/g,'$1').replace(/\bsaint\b/g,'st').replace(/\bft\b/g,'fort').replace(/\bcentre\b/g,'center').replace(/\bcn?ty\b/g,'county')
 .replace(/\blacrosse\b/g,'la crosse').replace(/\beldorado\b/g,'el dorado').replace(/\bmc pherson\b/g,'mcpherson').replace(/\bwa keeney\b/g,'wakeeney');
// Each name with the county it may stand for and the county whose seat it is. Ottawa is both, for two counties.
const NAMES=new Map();
const addName=(name,kind,row)=>NAMES.set(plain(name),{...NAMES.get(plain(name)),[kind]:row});
for(const row of COUNTY_SEATS){addName(row.county,'county',row);addName(row.seat,'town',row);if(row.also)addName(row.also,'town',row);}
// Common misspellings, read as the county only when "County" follows.
const MISSPELLED=new Map(Object.entries({chatauqua:'Chautauqua',dickenson:'Dickinson',greely:'Greeley',jewel:'Jewell',kearney:'Kearny',lyons:'Lyon',mead:'Meade',philips:'Phillips',potawatomie:'Pottawatomie',pottawatamie:'Pottawatomie',pottawattamie:'Pottawatomie',pottowatomie:'Pottawatomie',salina:'Saline',sedgewick:'Sedgwick',wabunsee:'Wabaunsee',wyandot:'Wyandotte',wyandott:'Wyandotte'}).map(([typed,county])=>[typed,NAMES.get(plain(county)).county]));

// Another state is named, so Kansas names would mislead. readQuestion() writes OTHERSTATE for a state's code and for
// Washington where the state is meant. A river, a people and a reservation can have a state's name and be in Kansas.
const STATE_NAMES='alabama|alaska|arizona|arkansas(?! city)|california|colorado|connecticut|delaware|district of columbia|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|(?:north|n) (?:carolina|dakota)|ohio|oklahoma|oregon|pennsylvania|rhode island|(?:south|s) (?:carolina|dakota)|tennessee|texas|utah|vermont|virginia|wisconsin|wyoming';
const STATES=`(?:${STATE_NAMES}|OTHERSTATE|FARSTATE)\\b(?! (?:river|tribe|tribal|nation|people|indians|reservation)\\b)`,OTHER_STATE=new RegExp(`\\b${STATES}`);
// "Kiowa County, Colorado", "Kiowa County in eastern Colorado" and "Colorado's Kiowa County" are there, whatever else is asked.
const STATE_AFTER=new RegExp(`^(?:count(?:y|ies) )?(?:in )?(?:the )?(?:state of )?(?:(?:north|south|east|west|central)\\w* )*${STATES}`),STATE_BEFORE=new RegExp(`\\b${STATES}$`);
// These leave the rest of the question in Kansas: "Does Seward County border Oklahoma?", "on the Colorado line", and, as
// FARSTATE, "How far is Linn County from Joplin, Missouri?" and "Is Johnson County larger than Jackson County, MO?".
const NEIGHBOR_STATE=new RegExp(`\\b(?:border(?:s|ed|ing)?|touch(?:es|ing)?|next to|near)(?: (?:both|on|with|by|the|state|of|and|or|${STATES}))* ${STATES}|\\b(?:the|on|at|near) ${STATES} (?:state )?(?:border|line)\\b|\\bFARSTATE\\b`,'g');
const FAR_END=new RegExp(`(\\b(?:from|to|than|versus|vs\\.?|with|unlike|after)\\s+(?:the\\s+)?(?:\\p{Lu}[\\p{L}.'’-]*,?\\s+){1,4})(?:${STATE_NAMES.replace(/\b[a-z]/g,letter=>letter.toUpperCase()).replace(' Of ',' of ')}|OTHERSTATE)\\b`,'gu');
// A state's code. The second list has the codes that are also words or begin a Kansas name (La Crosse).
const CODES='A[KLRZ]|C[AOT]|DC|FL|GA|I[AL]|KY|M[ADINOST]|N[CDEHJMVY]|OH|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]',WORDS_TOO='DE|HI|I[DN]|LA|ME|O[KR]';
// In capitals a code counts after a comma, "County" or "in". Among small letters it can stand anywhere in the question, in
// a question all in capitals only at the end of a phrase. In small letters it counts after a name, "county" or "in", and of
// the second list only "county ok" does.
const CODE=new RegExp(`(,|\\b(?:[Cc]ounty|COUNTY),?|\\b[Ii][Nn])\\s*\\b(${CODES}|${WORDS_TOO})\\b`,'g'),CODE_OR_WORD=new RegExp(`^(?:${WORDS_TOO})$`);
const COUNTY_OK=/(\bcounty)(?:\s+ok(?=\s*[?.!;)])|,?\s+ok(?=\s*$))/gi;
const TYPED_CODE=new RegExp(`^(?:${CODES.toLowerCase().replace('c[aot]','c[at]|co(?! op)').replace('n[cdehjmvy]','n[cdhjmvy]|ne(?! (?:kansas|ks|of))')}|ala|ariz|calif|colo|conn|fla|mich|minn|mont|nebr?|nev|okla|tenn|tex|wis|wyo)\\b`);

/** Whether a code in capitals is a word instead: "Ellis County OR Barton County", "WHAT PART OF KANSAS IS BARTON COUNTY IN?" */
function isWord(code,comma,before,after){
 if(code!=='CO'&&!CODE_OR_WORD.test(code))return false;
 const [first='',second='']=plain(after.slice(0,80)).split(' ');
 if(code==='CO')return first==='op';
 if(/^\s*(?:$|[?.!,;)])/.test(after))return code==='IN'&&!comma&&/\b(?:what|which|where)\b.* (?:is|are|was|were) (?:\S+ ){1,3}county$/.test(plain(before.slice(-120)));
 return [first,first+' '+second,code.toLowerCase()+' '+first].some(name=>NAMES.has(name))||/^(?:kansas|ks)$/.test(first);
}
/** Writes OTHERSTATE for each state's code in a question. */
function markCodes(typed){
 const small=/\p{Ll}/u.test(typed);
 const marked=typed.replace(CODE,(match,lead,code,at)=>{
  const after=typed.slice(at+match.length),ends=/^\s*(?:$|[?.!,;)])/.test(after);
  if(!ends&&(!small||/^in$/i.test(lead))||isWord(code,lead.endsWith(','),typed.slice(0,at)+lead,after))return match;
  return lead+' OTHERSTATE ';
 }).replace(COUNTY_OK,'$1 OTHERSTATE ');
 // "Kiowa CO" among small letters is in Colorado, "Kiowa Co." is the county.
 return small?marked.replace(/(?<=\p{Lu}\p{L}+\s)CO\b(?![.-])/gu,' OTHERSTATE '):marked;
}

/** Splits a question into the Kansas names it holds and its other words, and settles what each name stands for. */
export function readQuestion(question){
 // "N.D." is "ND", and "W. Va." is "WV".
 const typed=question.normalize('NFKC').replace(/\b([DNRSW])\.\s?(?:([CDHIJMY])\b|(V)a\b)\.?/g,'$1$2$3');
 const words=plain(markCodes(typed).replace(FAR_END,'$1 FARSTATE')).replace(/\b(tell|show|give|get|find) (?:me|us)\b/g,'$1').replace(/\b(?:i would|id) like\b/g,'i want')
  // "Which Kansas city is …" asks for any town. "Kansas City" is one.
  .replace(/\b(which|what|a|any|other) kansas (?=city\b)/g,'$1 ').split(' ').filter(Boolean);
 const items=[];
 for(let at=0;at<words.length;){
  const pair=words[at]+' '+words[at+1],text=NAMES.has(pair)?pair:words[at],next=words[at+=text===pair?2:1]??'',last=items.at(-1);
  const corrected=/^count(?:ys?|ies)$/.test(next)?MISSPELLED.get(text):undefined;
  if(NAMES.has(text)||corrected)items.push({...NAMES.get(text),...(corrected?{county:corrected}:{}),name:text});
  else if(text==='countys'||text==='co'&&last?.name)items.push({word:'county',possessive:text==='countys'});
  else items.push({word:text==='farstate'?'FARSTATE':text==='otherstate'||TYPED_CODE.test(text+' '+next)&&(last?.name||/^(?:count(?:y|ies)|in)$/.test(last?.word))?'OTHERSTATE':text});
 }
 const word=index=>items[index]?.word??'',said=(from,to)=>items.slice(from,to).map(item=>item.word??item.name).join(' ');
 items.forEach((item,n)=>{
  if(!item.name)return;
  const before=word(n-2)+' '+word(n-1),next=word(n+1);
  item.inKansas=/^(?:in )?(?:kansas|ks)\b/.test(said(n+1));
  // "Where is Garden City, the county seat?" asks for a place on the map.
  item.whereIs=before==='where is'&&next!=='county';
  // "Ottawa County" and "Ottawa County's seat" are about the county. "Ottawa county seat" can be either.
  if(/^count(?:y|ies)$/.test(next)&&(items[n+1].possessive||!/^seats?$/.test(word(n+2))))item.as=item.county?'county':'unclear';
  else if(item.county&&before==='county of')item.as='county';
  else if(item.town&&(/^(?:city|town) of$/.test(before)||next==='city'))item.as='town';
 });
 // "Ottawa, Johnson and Wichita counties" and "the counties of Ottawa and Wichita" list counties only.
 const inList=item=>item&&(item.name||/^(?:and|or|the)$/.test(item.word)),lists=[];
 items.forEach((item,n)=>{
  if(item.word!=='counties')return;
  let first=n,last=word(n+1)==='of'?n+1:n;
  while(inList(items[first-1]))first--;
  while(inList(items[last+1]))last++;
  const list=items.slice(first,last+1).filter(other=>other.county);
  for(const other of list)other.as='county';
  lists.push({list,first,last});
 });
 // "Washington State", "Lincoln County in Washington", "Troy, Washington" and "Washington's Lincoln County" are about the
 // state. "In Washington and Finney counties", "Barton, Ellis, Washington" and "in Washington, Kansas" are not.
 const isState=(item,n)=>{
  if(item.name!=='washington'||item.as||item.inKansas)return false;
  const before=said(0,n),last=items[n-1],next=items[n+1];
  if(/^(?:state|d ?c)\b/.test(said(n+1))||/\bstate of$/.test(before))return true;
  if(next?.name)return !last?.name&&word(n+2)==='county';
  if(/^(?:and|or)$/.test(next?.word)&&items[n+2]?.name)return false;
  if(last?.name)return !items[n-2]?.name;
  return /\bcounty$/.test(before)||/\bin(?: (?:north|south|east|west|central)\w*)?$/.test(before)&&items.some(other=>other.name&&other!==item);
 };
 for(const n of items.flatMap((item,n)=>isState(item,n)?[n]:[]))items[n]={word:'OTHERSTATE'};
 const away=(first,last)=>STATE_AFTER.test(said(last+1))||STATE_BEFORE.test(said(0,first));
 items.forEach((item,n)=>{if(item.name)item.away=away(n,n);});
 for(const {list,first,last} of lists)if(away(first,last))for(const item of list)item.away=true;
 const names=items.filter(item=>item.name),others=items.flatMap(item=>item.name?[]:[item.word]);
 const has=(...list)=>list.some(item=>others.includes(item));
 return {items,names,words:others,has,
  // The question with # for each name shows what it asks.
  shape:items.map(item=>item.word??'#').join(' '),
  elsewhere:names.length>0&&names.every(name=>name.away)||OTHER_STATE.test(said(0).replace(NEIGHBOR_STATE,' ')),
  asksCounty:/\b(?:what|which) county\b/.test(words.join(' ')),
  aboutSeats:items.some((item,n)=>/^seats?$/.test(item.word??'')&&/^count(?:y|ies)$/.test(word(n-1)))||has('seat')&&names.some(name=>name.as==='county')};
}
// "Barton County, Missouri", "Colorado's Kiowa County", "the largest county in Missouri" and "Missouri counties" are about
// counties in another state. "What was Ellis County like when people from Missouri came?" is not.
const COUNTY_THERE=new RegExp(`\\bcount(?:y|ies) (?:[^ ]+ ){0,8}?(?:in |of )?(?:the )?(?:state of )?(?:(?:north|south|east|west|central)\\w* )?${STATES}$|\\bcount(?:y|ies) (?:in )?(?:the )?(?:state of )?(?:(?:north|south|east|west|central)\\w* )?${STATES}|\\b${STATES} (?:state )?(?:# |[^ ]+ )?count(?:y|ies)\\b|^(?:in )?(?:what|which) county (?:is|was) .*${STATES}(?: in)?$`);
/**
 * Whether a question is about a county in another state and about none in Kansas. `namesakes` are the Kansas counties
 * with the same name, for "Kansas has a Barton County too".
 */
export function countyElsewhere(asked){
 if(!asked.elsewhere||asked.has('kansas','ks')||!COUNTY_THERE.test(asked.shape))return null;
 return {namesakes:[...new Set(asked.names.filter(name=>name.county&&name.as!=='town').map(name=>name.county))]};
}
/** The list's rows for the names in a question: counties named as such first, then the rest in the order asked. */
export function rowsFor(names,plural){
 const rows=new Set(names.filter(name=>name.as==='county').map(name=>name.county));
 for(const name of names){
  if(name.as==='county')continue;
  // "Is Wichita the county seat of Sedgwick County?" means the town, so Wichita County stays out of the reply.
  const isTown=name.as==='town'||!plural&&name.town&&names.some(other=>other!==name&&other.county===name.town);
  if(name.county&&!isTown)rows.add(name.county);
  if(name.town)rows.add(name.town);
 }
 return [...rows];
}
export const called=({seat,also})=>seat+(also?` (also called ${also})`:'');
const sentence=row=>`${called(row)} is the county seat of ${row.county} County, Kansas.`;
const line=row=>`${row.county} County: ${called(row)}`;

// Every word a plain county seat question may use besides the names. One word outside this set, such as "first",
// "why", "largest" or another place, means the question asks for more than the list holds.
const PLAIN_WORDS=new Set(('a an the this that these those here of in for to as and or is are be it its which what where do does has have serve serves '
 +'county counties seat seats capital capitals kansas ks us usa state town towns city cities place places name names named called located one '
 +'tell show give get find list know can could would will you i im am id want need looking please pls plz thanks thank thx hi hello hey kfm ai quick question '
 +'also just now current currently today official actual actually correct real right sure each every all both 105').split(' '));

// Plain words can still ask for more than a name. In these patterns # stands for a county or town.
const ASKS_MORE=[
 /\bdo(?:es)? (?:(?:the|a|its|this|that|each|every|all) )*(?:county )?seats?\b/, // What does the county seat have?
 /\bdo(?:es)?\b.*\bdo(?:es)?\b|\bdo(?:es)?$/, // What does Garden City do as the county seat?
 /\bseats? .+ for$|\bwhat (?:is|are) (?:(?:the|its|these|those) )?county seats? for$/, // What is the county seat named for?
 /\bwhat (?:is|are) in\b|\bwhat is a county seat\b/, // What is in the county seat?
 /\ba (?:city|town|place)(?: or (?:a )?(?:city|town|place))?$/, // Is the county seat a town or a city?
 /\band (?:what|where|which)\b|\bwhere is it\b|\b(?:what|where) is # county (?:kansas )?(?:and|what|which)\b/, // What is the county seat, and where is it?
 /\bstate capitals?\b|\bcapitals? of (?:the state|kansas)\b/, // What is the capital of Kansas, and the seat of Shawnee County?
];

/**
 * The reply to a plain county seat question, or null when the list cannot settle it. `selected` is the county picked
 * on the map, for "What is the county seat here?".
 */
export function countySeatAnswer(question,selected=null){
 const {names,words,has,shape,elsewhere}=readQuestion(question);
 if(elsewhere||!words.every(word=>PLAIN_WORDS.has(word))||names.some(name=>name.away||name.as==='unclear'||name.whereIs&&name.town)||ASKS_MORE.some(pattern=>pattern.test(shape)))return null;
 // "The capital of Finney County" is its seat. "The capital of Kansas" is another question.
 if(!has('seat','seats')&&!(has('capital','capitals')&&names.some(name=>name.as==='county')))return null;
 // "List the towns and the county seat of Finney County" asks for more.
 if(has('towns','cities','places')&&!has('seats'))return null;
 let rows=rowsFor(names,has('seats'));
 if(!rows.length&&has('seats','each','every')){
  const all=has('county','counties')&&has('the','all','each','every','list','kansas','ks','105');
  // "Are all county seats cities?" and "What are county seats for in Kansas?" do not ask for the list.
  if(!all||/^(?:is|are|does|has|have)\b|\bfor(?: in\b|$)/.test(words.join(' ')))return null;
  rows=COUNTY_SEATS;
 }
 if(!rows.length&&selected&&(has('the','this','that','its','here')||words.length===2))rows=[selected];
 if(!rows.length)return null;
 if(rows.length<4)return rows.map(sentence).join(' ');
 return (rows===COUNTY_SEATS?'Kansas has 105 counties. This is the county seat of each one.':`These are the ${rows.length} county seats.`)+'\n\n'+rows.map(row=>'- '+line(row)).join('\n');
}

/** The county picked on the map. The browser sends only its name, which can do no more than choose a row here. */
export function selectedCounty(context){
 const selection=context?.selection;
 if(selection?.kind!=='display')return null;
 const name=/^(.+?) county$/i.exec(selection.title.trim())?.[1]??(/\bCensus county baseline\b/.test(selection.description)?selection.title:'');
 return NAMES.get(plain(name))?.county??null;
}
