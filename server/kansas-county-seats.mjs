// The county seat of each of the 105 Kansas counties, for the public chat.
//
// The chat's model has no such list. It answered from memory and named wrong towns, so a plain county seat question
// is now answered from this list and never reaches the model (countySeatAnswer). When any other question names a
// Kansas county, the matching lines travel with it for the model to use (countySeatFacts).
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
 .replace(/\bcountyseat/g,'county seat').replace(/\bco (?=seats?\b)/g,'county ').replace(/\b(seats?) of (?:(?:the|its|county) )*government\b/g,'county $1').replace(/\b(what|where)s\b/g,'$1').replace(/\bsaint\b/g,'st').replace(/\bft\b/g,'fort').replace(/\bcentre\b/g,'center')
 .replace(/\blacrosse\b/g,'la crosse').replace(/\beldorado\b/g,'el dorado').replace(/\bmc pherson\b/g,'mcpherson').replace(/\bwa keeney\b/g,'wakeeney');
// Each name with the county it may stand for and the county whose seat it is. Ottawa is both, for two counties.
const NAMES=new Map();
const addName=(name,kind,row)=>NAMES.set(plain(name),{...NAMES.get(plain(name)),[kind]:row});
for(const row of COUNTY_SEATS){addName(row.county,'county',row);addName(row.seat,'town',row);if(row.also)addName(row.also,'town',row);}
// Common misspellings, read as the county only when "County" follows.
const MISSPELLED=new Map(Object.entries({chatauqua:'Chautauqua',dickenson:'Dickinson',kearney:'Kearny',lyons:'Lyon',mead:'Meade',pottawatamie:'Pottawatomie',pottawattamie:'Pottawatomie',salina:'Saline',sedgewick:'Sedgwick',wyandot:'Wyandotte'}).map(([typed,county])=>[typed,NAMES.get(plain(county)).county]));

// Another state is named, so Kansas towns would mislead. For "in Washington" see read().
const OTHER_STATE=/\b(?:alabama|alaska|arizona|arkansas(?! city)|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|state of washington|washington state|washington d ?c|county washington|wisconsin|wyoming)\b(?! river)/;
// Its two-letter code counts in capitals at the end of a phrase, or in any letters after a name (#), "county" or "in".
// The second list leaves out codes that are also words or begin a Kansas name: IN, OR, ME, HI, OK, ID, LA and DE.
const STATE_CODE=/(?:,|[Cc]ounty|COUNTY|\b[Ii][Nn]\b)\s*(?:A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|KY|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])(?=\s*(?:$|[?.!,;)]))/;
const TYPED_CODE=/(?:#|\bcounty|\bin) (?:a[klrz]|c[at]|co(?! op)|dc|fl|ga|i[al]|ky|m[adinost]|n[cdhjmvy]|ne(?! kansas)|oh|pa|ri|s[cd]|t[nx]|ut|v[at]|w[aivy])\b/;

/** Splits a question into the Kansas names it holds and its other words, and settles what each name stands for. */
function read(question){
 const words=plain(question).replace(/\b(tell|show|give|get|find) (?:me|us)\b/g,'$1').replace(/\b(?:i would|id) like\b/g,'i want')
  // "Which Kansas city is …" asks for any town. "Kansas City" is one.
  .replace(/\b(which|what|a|any|other) kansas (?=city\b)/g,'$1 ').split(' ').filter(Boolean);
 const items=[];
 for(let at=0;at<words.length;){
  const pair=words[at]+' '+words[at+1],text=NAMES.has(pair)?pair:words[at],next=words[at+=text===pair?2:1]??'';
  const corrected=/^count(?:ys?|ies)$/.test(next)?MISSPELLED.get(text):undefined;
  if(NAMES.has(text)||corrected)items.push({...NAMES.get(text),...(corrected?{county:corrected}:{}),name:text});
  else items.push({word:text==='countys'||text==='co'&&items.at(-1)?.name?'county':text,possessive:text==='countys'});
 }
 const word=index=>items[index]?.word??'';
 items.forEach((item,n)=>{
  if(!item.name)return;
  const before=word(n-2)+' '+word(n-1),next=word(n+1);
  item.inKansas=next==='kansas'||next==='ks';
  // "Where is Garden City, the county seat?" asks for a place on the map.
  item.whereIs=before==='where is'&&next!=='county';
  // "Ottawa County" and "Ottawa County's seat" are about the county. "Ottawa county seat" can be either.
  if(/^count(?:y|ies)$/.test(next)&&(items[n+1].possessive||!/^seats?$/.test(word(n+2))))item.as=item.county?'county':'unclear';
  else if(item.county&&before==='county of')item.as='county';
  else if(item.town&&(/^(?:city|town) of$/.test(before)||next==='city'))item.as='town';
 });
 // "Ottawa, Johnson and Wichita counties" and "the counties of Ottawa and Wichita" list counties only.
 const inList=item=>item&&(item.name||/^(?:and|or|the)$/.test(item.word));
 items.forEach((item,n)=>{
  if(item.word!=='counties')return;
  for(let k=n-1;inList(items[k]);k--)if(items[k].county)items[k].as='county';
  for(let k=word(n+1)==='of'?n+2:n+1;inList(items[k]);k++)if(items[k].county)items[k].as='county';
 });
 // "Lincoln County in Washington" is in that state. "In Washington and Finney counties" and "in Washington, Kansas" are not.
 const inWashingtonState=items.some((item,n)=>item.name==='washington'&&!item.as&&!item.inKansas&&/\bin (?:(?:north|south|east|west|central)\w* )?$/.test(word(n-2)+' '+word(n-1)+' ')
  &&!items[n+1]?.name&&!(/^(?:and|or)$/.test(word(n+1))&&items[n+2]?.name)&&items.some(other=>other.name&&other.name!==item.name));
 const names=items.filter(item=>item.name),others=items.flatMap(item=>item.name?[]:[item.word]);
 const has=(...list)=>list.some(item=>others.includes(item));
 // The question with # for each name shows what it asks.
 const shape=items.map(item=>item.word??'#').join(' ');
 return {names,words:others,has,shape,
  elsewhere:inWashingtonState||OTHER_STATE.test(words.join(' '))||STATE_CODE.test(question.normalize('NFKC'))||TYPED_CODE.test(shape),
  asksCounty:/\b(?:what|which) county\b/.test(words.join(' ')),
  aboutSeats:items.some((item,n)=>/^seats?$/.test(item.word??'')&&/^count(?:y|ies)$/.test(word(n-1)))||has('seat')&&names.some(name=>name.as==='county')};
}
/** The list's rows for the names in a question: counties named as such first, then the rest in the order asked. */
function rowsFor(names,plural){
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
const called=({seat,also})=>seat+(also?` (also called ${also})`:'');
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
 const {names,words,has,shape,elsewhere}=read(question);
 if(elsewhere||!words.every(word=>PLAIN_WORDS.has(word))||names.some(name=>name.as==='unclear'||name.whereIs&&name.town)||ASKS_MORE.some(pattern=>pattern.test(shape)))return null;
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

/**
 * Checked county seats for the model to use with a question it has to answer itself, or '' when none apply.
 * `previous` is the question before it in the same conversation, so "And Barton?" is understood.
 */
export function countySeatFacts(question,{selected=null,previous=''}={}){
 const asked=read(question),earlier=read(previous);
 if((asked.elsewhere||earlier.elsewhere)&&!asked.has('kansas','ks'))return '';
 // Rice, Brown and Independence are also ordinary words. Unless county seats are the subject, a name counts only as
 // "Rice County", as "Independence, Kansas" or in "Which county is Hays in?".
 const meant=(reading,aboutSeats)=>rowsFor(aboutSeats?reading.names:reading.names.filter(name=>name.as==='county'||name.town&&(name.inKansas||reading.asksCounty)),true);
 let rows=meant(asked,asked.aboutSeats||earlier.aboutSeats);
 if(selected&&!rows.includes(selected))rows.push(selected);
 if(!rows.length&&asked.aboutSeats)rows=meant(earlier,earlier.aboutSeats);
 if(!rows.length&&asked.aboutSeats)rows=COUNTY_SEATS;
 if(!rows.length)return '';
 return 'Checked facts from this website. Use them if the question needs them, even if your memory differs. '
  +(rows.length>12?`County seats of ${rows.length} Kansas counties: `+rows.map(row=>row.county+': '+called(row)).join('; ')+'.':rows.map(sentence).join(' '));
}

/** The county picked on the map. The browser sends only its name, which can do no more than choose a row here. */
export function selectedCounty(context){
 const selection=context?.selection;
 if(selection?.kind!=='display')return null;
 const name=/^(.+?) county$/i.exec(selection.title.trim())?.[1]??(/\bCensus county baseline\b/.test(selection.description)?selection.title:'');
 return NAMES.get(plain(name))?.county??null;
}
