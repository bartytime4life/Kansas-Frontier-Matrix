// Reads the public chat's questions that compare Kansas counties, such as "Which county grows the most wheat?", into what
// kansas-county-rankings.mjs can look up: the most or the least, of what, in which year, and which counties are named.
//
// A question is rewritten step by step into tokens. "Which county had the fewest people in 1990?" becomes "which county had
// the LEAST =people YEAR:1990". What no rule and no plain word explains is kept in `left`. A question with words left over
// asks for more than the tables hold, so it is not answered from them alone.
import {COUNTIES} from './kansas-county-measures.mjs';
import {readQuestion} from './kansas-county-seats.mjs';
import {isOrdinaryWord} from './kansas-county-facts.mjs';

const BY_COUNTY=new Map(COUNTIES.map(row=>[row.county,row]));

// ---- Pieces that the rules share ----
/** "The early 1900s" are 1900 to 1939, and "the early 1930s" 1930 to 1934. An answer names the years that it counts, so a visitor sees how this was read. */
const PARTS={early:['00','39',0,4],mid:['40','69',3,6],middle:['40','69',3,6],late:['70','99',5,9]};
const centuryOf=(hundred,part)=>{const [from,to]=PARTS[part]??['00','99'];return `PERIOD:${hundred}${from}:${hundred}${to}`;};
const decadeOf=(ten,part)=>{const [,,from,to]=PARTS[part]??[0,0,0,9];return `PERIOD:${ten}${from}:${ten}${to}`;};
const YEAR='(?:1[89]\\d\\d|20[0-4]\\d)';
const COUNT_WORDS='two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
const TENS='twenty thirty forty fifty sixty seventy eighty ninety'.split(' '),ORDER_WORDS='second third fourth fifth sixth seventh eighth ninth tenth'.split(' ');
const COUNT=`(?:${[...COUNT_WORDS,...TENS].join('|')}|[2-9]|[1-9]\\d)`,IS_COUNT=new RegExp(`^${COUNT}$`);
const numberOf=word=>/^\d+$/.test(word)?Number(word):TENS.includes(word)?TENS.indexOf(word)*10+20:COUNT_WORDS.indexOf(word)+2;
const placeOf=word=>ORDER_WORDS.includes(word)?ORDER_WORDS.indexOf(word)+2:parseInt(word,10);
const CROP='((?:winter )?wheat|corn|maize|(?:grain )?sorghum|milo|soybeans?|soy beans?|soy)';
const cropOf=name=>/wheat/.test(name)?'wheat':/corn|maize/.test(name)?'corn':/sorghum|milo/.test(name)?'sorghum':'soybeans';
const HIGH='(?:most|highest|largest|biggest|greatest|top)',LOW='(?:least|fewest|lowest|smallest)';
const FOLKS='(?:people|residents|inhabitants|population|populations)',MADE='(?:founded|created|established|formed|organized)';
const GREW='(?:grow|grows|grew|grown|growing)',SHRANK='(?:shrink|shrinks|shrank|shrunk|shrinking|decline|declines|declined|declining)';
const CHANGED=`(?:${GREW}|${SHRANK}|(?:gain|gained|gaining|lose|losing|lost) ${FOLKS})`,UP_OR_DOWN='(?:(?:go|going|gone|went) (?:up|down)|up|down|(?:de|in)creas(?:e|ed|ing)|falling|fallen|rising|risen)',DOES='(?:are|did|do|does|has|have|is|was|were) ';
const COUNTY='(?:kansas )?(?:county|counties|one)',FOLLOWS_COUNTY='(?= (?:kansas |county|counties|one\\b|in |of |and |or |by |$))';
const NAMES='((?:# (?:and |counties |county |or )*)+)';
// What can follow "grew the most" or "grew the least" when it is about people: the end, a place or a time, but no crop.
const NOTHING_GROWN='(?= (?:$|in |since |by |from |over |between |during |of |and |or |SPAN|PERIOD|SINCE|LAST|YEAR|AGO|LONG|EVER|RECORD))';
// "The biggest increase" is about people too, and "the biggest increase in household income" is not.
const OF_PEOPLE='(?! (?:in|of) (?:the |their )?(?:=|median|average|household|incomes?|rents?|homes?|housing|jobs|farms?|farmland|land|bridges|rain|rainfall|temperatures?|ages?)(?: |\\b))';
// "Makes the most" is about money, and "makes the most corn" is not.
const AT_END='(?= (?:$|in |per |YEAR|AGO))';

// In order: a phrase is read before the shorter ones inside it. What a rule writes in capitals or after "=" is a token.
const RULES=[
 // When. "Average" and "each year" change nothing: every figure here is one or the other already, and the answer says which.
 // "The most rain in a single year" and "the wettest year" ask for the record.
 [`(?:(?:in|during|for|of) )?(?:(?:a|any|one|the) single|any one|any|one) year`,'RECORD'],[`(wettest|rainiest|driest|dryest|hottest|warmest|coldest|coolest) year`,'$1 RECORD'],
 [`(?<= (?:tell|show|give) )us`,''],[`most of (?:its|the|their|all)`,'most-of'],[`(?:in )?(?:what|which) (?:year|date|day)(?= (?:was|were|is|did))`,'when'],
 [`(?:(?:on|the) )?(?:average|averages|averaged|mean|median|annual|annually|yearly)(?: year)?|(?:in )?(?:each|every|a|an|per|the) (?:typical |normal |given |average |single )?year`,''],
 [`(?:in |so far )?this year(?: so far)?`,'AGO:0'],[`(?:in )?last year`,'AGO:1'],
 [`(?:(?:about|around|exactly|roughly|over|more than) )?(?:(${COUNT})|(?:(?:a|one) )?hundred|100) years ago`,(all,n)=>`AGO:${n?numberOf(n):100}`],
 // "A median age over 50 years"
 [`(?<=bound[\\dpto]+ )years?(?: old)?`,''],
 [`right now|just now|current|currently|now|nowadays|today|these days|at the moment|(?:at )?present|presently|so far|overall|in total|altogether`,''],
 [`(?:between|from) (?:the )?(?:year )?(${YEAR}) (?:and|to|through|until|till) (?:the )?(${YEAR})|(${YEAR}) (?:to|through) (${YEAR})`,(all,a,b,c,d)=>`SPAN:${a??c}:${b??d}`],
 [`(?:ever )?since (?:the )?(?:year )?(${YEAR})`,'SINCE:$1'],
 [`(?:ever )?since the ((?:1[89]|20)\\d0)s`,'SINCE:$1'],
 // "The 1800s" are a hundred years, and "the 2000s" are ten: the rest of that century is still to come.
 [`(?:(?:in|during|of|over|for|throughout) )?(?:the )?(?:(early|mid|middle|late) )?(?:(1[89])00s|(19|20)th century|(nineteenth|twentieth) century)(?! (?:and|or|to|through|until) )`,(all,part,hundred,nth,word)=>centuryOf(hundred??(nth??(word==='nineteenth'?19:20))-1,part)],
 [`(?:in |so far )?(?:this|the 21st) century(?: so far)?`,'SINCE:2000'],
 [`(?:(?:between|from|in|during|over) )?(?:the )?((?:1[89]|20)\\d)0s (?:and|or|to|through|until) (?:the )?((?:1[89]|20)\\d)0s`,(all,from,to)=>`PERIOD:${from}0:${to}9`],
 [`(?:(?:in|during|of|over|for|throughout) )?(?:the )?(?:(early|mid|middle|late) )?((?:1[89]|20)\\d)0s(?! (?:and|or|to|through|until) )`,(all,part,ten)=>decadeOf(ten,part)],
 [`(?:(?:in|during|of|over|for|throughout|from|since) )?(?:the )?(?:(?:early|late|mid) )?${YEAR}s`,'LONG'],
 [`(?:(?:over|in|during|for|within|through) )?(?:the )?(?:last|past|previous) decade`,'LAST:10'],
 [`(?:(?:over|in|during|for|within|through) )?(?:the )?(?:last|past|previous) (?:(${COUNT})|(?:one )?hundred|100) years`,(all,n)=>`LAST:${n?numberOf(n):100}`],
 [`(?:(?:over|in|during|for|within|through) )?(?:the )?(?:last|past|previous|recent) (?:few |several |couple of )?(?:years|decades|century)`,'LONG'],
 [`(?:(?:in|for|during|by|of|as of|on|from) )?(?:the )?(?:year )?(${YEAR})(?: (?:census|season|crop|harvest))?`,'YEAR:$1'],
 [`ever|of all time|all time|in (?:kansas |state |recorded |its |the )?history|on record|historically|always|(?:over|through|throughout) (?:the years|time)|most often|most years|usually|typically|normally|generally|traditionally|consistently|year after year|years?`,'EVER'],
 // Crops.
 [`${CROP} (?:yields?(?: (?:per|an|to the) acre)?|(?:bushels |production )?(?:per|an|to the) acre)`,(all,crop)=>`=${cropOf(crop)}Yield`],
 [`(?:yields?|bushels) (?:of|for|in) ${CROP} (?:per|an|to the) acre|yields? (?:of|for|in) ${CROP}`,(all,a,b)=>`=${cropOf(a??b)}Yield`],
 [`(?:acres|acreage|land) (?:of|in|under|planted to) ${CROP}|${CROP} (?:acres|acreage)`,(all,a,b)=>`=${cropOf(a??b)}Acres`],
 [CROP,(all,crop)=>`=${cropOf(crop)}`],
 [`best(?= =(?:wheat|corn|sorghum|soybeans)(?:Yield)? )`,'MOST'],[`(?:worst|poorest)(?= =(?:wheat|corn|sorghum|soybeans)Yield )`,'LEAST'],
 // Cattle.
 [`cattle (?:on feed|in feed ?lots|in feed ?yards)|feed ?lot cattle`,'=feedlots'],
 [`(?:milk|dairy) (?:cows?|cattle)`,'=milkCows'],[`(?:milk|dairy|dairies)(?: farms?| farming| products?)?`,'dairy =milkCows'],[`beef cows?`,'=beefCows'],[`(?:heads? of |beef )?cattle(?: and calves)?|cows?|beef`,'=cattle'],
 [`populations? of(?= =(?:cattle|beefCows|milkCows) )|(?<==(?:cattle|beefCows|milkCows) )populations?`,''],
 // "Which counties don't grow corn?" A county without a figure may still grow some, and the least is the nearest there is.
 [`(?:(?:(?:do|does|did) not|dont|doesnt|didnt) (?:grow|have|produce|raise)(?: any)?|(?:grew|grow|grows|had|has|have|produce|produces|raise|raises|with) no|without(?: any)?)(?= =(?:wheat|corn|sorghum|soybeans|cattle|beefCows|milkCows) )`,'without-any LEAST'],
 // KFM knows how much wheat a county grows, and not how many wheat farms it has.
 [`(?<==(?:wheat|corn|sorghum|soybeans|cattle|beefCows|milkCows) )(?:farms?|farmers?|fields?|growers?|ranch(?:es)?|ranchers?)`,'growers'],
 // People to the square mile, before people.
 [`${HIGH} (?:population )?density|(?:most densely (?:populated|settled)|densest|most (?:dense|crowded))(?: population)?|most ${FOLKS} (?:per|a|to the) square mile`,'MOST =density'],
 [`${LOW} (?:population )?density|(?:(?:least densely|most sparsely|most thinly) (?:populated|settled)|sparsest|least (?:dense|crowded)|emptiest)(?: population)?|${LOW} ${FOLKS} (?:per|a|to the) square mile`,'LEAST =density'],
 [`more (?:densely populated|crowded)|denser`,'MORE =density'],[`less (?:densely populated|crowded)|more sparsely populated`,'LESS =density'],
 [`(?:population )?density|${FOLKS} (?:per|a|to the) square mile`,'=density'],[`(?:per|a|to the) square mile`,'PERMILE'],
 // Growth. "Grew the most" with nothing grown is about people.
 [`(?:fastest|quickest) (?:population )?(?:growing|growth)|${GREW} (?:the )?(?:fastest|quickest)|(?:highest|fastest) (?:population )?(?:growth rate|rate of growth)`,'MOST =growth'],
 [`(?:fastest|quickest) (?:shrinking|declining)|${SHRANK} (?:the )?(?:fastest|quickest)|(?:losing|lost) ${FOLKS} (?:the )?fastest|(?:steepest|sharpest) (?:population )?(?:decline|drop|loss)|(?:slowest|lowest) (?:population )?(?:growing|growth)(?: rate)?|${GREW} (?:the )?(?:slowest|least${NOTHING_GROWN})`,'LEAST =growth'],
 [`(?:lose|loses|lost|losing) (?:the )?${HIGH} (?:share|percentage|percent|proportion|part) of (?:its |their )?${FOLKS}`,'LEAST =growth'],[`(?:gain|gained|gaining|${GREW}) (?:by )?(?:the )?${HIGH} (?:share|percentage|percent|proportion)`,'MOST =growth'],
 [`(?:gain|gains|gained|gaining|add|adds|added|adding) (?:the )?most (?:new )?${FOLKS}|${HIGH} (?:population )?(?:gain|gains|growth|increase|rise|jump)(?: in ${FOLKS})?${OF_PEOPLE}|(?:${GREW}|increased) (?:the )?most in ${FOLKS}|(?:${GREW}|increased) (?:the )?most${NOTHING_GROWN}`,'MOST =gain'],
 [`(?:lose|loses|lost|losing) (?:the )?most (?:of its )?${FOLKS}|${HIGH} (?:population )?(?:loss|losses|decline|decrease|drop|fall)(?: (?:in|of) ${FOLKS})?${OF_PEOPLE}|${SHRANK} (?:the )?most`,'LEAST =gain'],
 [`${GREW} (?:faster|more)${NOTHING_GROWN.replace('or ','or |than ')}|(?:gained|added) more ${FOLKS}|faster growing`,'MORE =growth'],
 [`${GREW} slower|(?:shrank|shrunk|shrinking) faster|lost more ${FOLKS}`,'LESS =growth'],
 // "How much has Reno County grown?", "Is it growing or shrinking?" and "Did it lose people?", but not "How much wheat has it
 // grown?" or "What did it grow?": with a crop or a "what" before it or a crop after it, this is no question about people.
 [`how (?:much|fast|quickly) ${DOES}${NAMES}(?:been )?(?:${GREW}|${SHRANK})${NOTHING_GROWN}|how many ${FOLKS} ${DOES}${NAMES}(?:gain|gained|lose|lost)${NOTHING_GROWN}`,(all,...names)=>'how =growth '+names.slice(0,2).find(Boolean).trim()],
 [`(?<=^ (?:(?:and|but|so|then|well|[A-Z]+:\\S+) )*)(?:is it true that )?(?:${DOES})?(?:(?:(?:the )?population (?:in|of) )?${NAMES}(?:${DOES})?(?:been |still )*${CHANGED}(?: or (?:not|${CHANGED}))?|(?:the )?population (?:in|of) ${NAMES}(?:${DOES})?(?:been |still )*${UP_OR_DOWN}(?: or (?:not|${UP_OR_DOWN}))?)${NOTHING_GROWN}`,(all,...names)=>'how =growth '+names.slice(0,2).find(Boolean).trim()],
 [`how (?:did|has|have) (?:the )?population (?:in|of) ${NAMES}(?:change|changed|developed)|how (?:did|has|have) ${NAMES}population (?:change|changed|developed)`,(all,a,b)=>'how =growth '+(a??b).trim()],
 // "Which counties are growing?" and "How many counties have lost people since 1950?"
 [`counties (?:(?:are|is|have|has|were|had|been|still|actually) )*(?:${GREW}|(?:gaining|gained|gain|adding|added) ${FOLKS})${NOTHING_GROWN}`,'counties MOST =gain'],
 [`counties (?:(?:are|is|have|has|were|had|been|still|actually) )*(?:${SHRANK}|(?:losing|lost|lose) ${FOLKS})${NOTHING_GROWN}`,'counties LEAST =gain'],
 [`population (?:growth|change)|growth rate|growth`,'=growth'],
 // The age of a county's people, before people and before the age of the county.
 [`(?:highest|oldest|greatest) ages?|oldest ${FOLKS}`,'MOST =age'],[`(?:lowest|youngest) ages?|youngest ${FOLKS}`,'LEAST =age'],
 [`(?:(?:share|percentage|percent|proportion|number|population) of )?(?:people |residents |adults )?(?:(?:(?:who |that )?are |aged? )?(?:over|above|aged) 65(?: (?:and|or) (?:older|over|up))?|65 (?:and|or) (?:older|over|up)|65 plus|seniors|senior citizens|elderly(?: ${FOLKS})?|retirees|retired ${FOLKS}|old people|older people)`,'=older'],
 [`(?:(?:share|percentage|percent|proportion|number|population) of )?(?:children|kids|young people|people under 20)`,'=young'],
 [`older ${FOLKS}|higher age`,'MORE =age'],[`younger ${FOLKS}|lower age`,'LESS =age'],[`ages?`,'=age'],
 // Founding. "Oldest county" can mean the county or its people, so the answer gives both.
 [`(?:first|earliest|oldest) ${COUNTY}(?: (?:to be|that was|which was|ever|in kansas|kansas|was))* ${MADE}|(?:first|earliest) ${MADE} ${COUNTY}|${MADE} (?:the )?(?:first|earliest)|(?:first|earliest) (?:to be )?${MADE}|(?:earliest|oldest|first) founding(?: dates?)?|(?:very )?(?:first|earliest) ${COUNTY}(?= (?:(?:ever )?(?:in|of) (?:kansas|ks|the state) )?$)`,'county MOST =founded'],
 [`(?:last|latest|newest|youngest|most recent) ${COUNTY}(?: (?:to be|that was|which was|ever|in kansas|kansas|was))* ${MADE}|(?:last|latest|newest|most recently) ${MADE} ${COUNTY}|${MADE} (?:the )?(?:last|latest|most recently)|(?:last|most recently) (?:to be )?${MADE}|(?:latest|last) founding(?: dates?)?|newest`,'county LEAST =founded'],
 [`oldest${FOLLOWS_COUNTY}`,'MOST =oldest'],[`youngest${FOLLOWS_COUNTY}`,'LEAST =oldest'],
 [`older(?= (?:than|or|is|$|#))`,'MORE =oldest'],[`(?:newer|younger)(?= (?:than|or|$|#))`,'LESS =oldest'],[`when (?:was|were) ${NAMES}(?:(?:first|officially|originally) )?${MADE}`,(all,names)=>'=founded '+names.trim()],[`how old|founding dates?`,'=founded'],
 // Income.
 [`richest|wealthiest|most (?:wealthy|affluent|prosperous)|${HIGH} (?:household )?incomes?|(?:${FOLKS} )?(?:earns? (?:the )?most(?: money)?|makes? (?:the )?most(?: money|${AT_END}))`,'MOST =income'],
 [`${LOW} (?:household )?incomes?|least (?:wealthy|affluent)|(?:${FOLKS} )?(?:earns? (?:the )?least(?: money)?|makes? (?:the )?least(?: money|${AT_END}))`,'LEAST =income'],
 [`richer|wealthier|more (?:wealthy|affluent)|(?:higher|larger|bigger) (?:household )?incomes?`,'MORE =income'],[`(?:lower|smaller) (?:household )?incomes?`,'LESS =income'],[`(?:household )?incomes?|how (?:rich|wealthy)`,'=income'],
 // Rain and heat.
 [`wettest|rainiest|${HIGH.replace('top','heaviest')} (?:rain|rainfall|precipitation|moisture)|(?:rain|rains|rained) (?:the )?most`,'MOST =rain'],
 [`driest|dryest|${LOW} (?:rain|rainfall|precipitation|moisture)|(?:rain|rains|rained) (?:the )?least`,'LEAST =rain'],
 [`wetter|rainier|more (?:rain|rainfall|precipitation)`,'MORE =rain'],[`drier|dryer|less (?:rain|rainfall|precipitation)`,'LESS =rain'],[`rain and snow|rains?|rainfall|precipitation|how (?:wet|dry|rainy)`,'=rain'],
 // A thermometer's record is not in the tables, which hold averages.
 [`(?:highest|hottest|warmest|greatest) (?:EVER )?temperatures? (?:ever |recorded )*(?:EVER|RECORD)`,'MOST =heat record-temperature'],[`(?:lowest|coldest|coolest) (?:EVER )?temperatures? (?:ever |recorded )*(?:EVER|RECORD)`,'LEAST =heat record-temperature'],
 [`(?:hottest|warmest) (?:summers?|julys?|(?:summer |july )?afternoons)`,'MOST =july'],[`(?:mildest|coolest) (?:summers?|julys?)`,'LEAST =july'],
 [`(?:mildest|warmest) (?:winters?|januarys?)`,'MOST =january'],[`(?:coldest|harshest|coolest) (?:winters?|januarys?)`,'LEAST =january'],
 [`(?:warmed|warming|heated up|heating up) (?:up )?(?:the )?(?:most|fastest)|(?:most|fastest) warming`,'MOST =warming'],[`(?:warmed|warming) (?:up )?(?:the )?least|least warming`,'LEAST =warming'],[`warmed more|more warming`,'MORE =warming'],
 [`(?:hottest|warmest)(?: temperatures?)?|(?:highest|greatest) temperatures?`,'MOST =heat'],[`(?:coldest|coolest|chilliest)(?: temperatures?)?|lowest temperatures?`,'LEAST =heat'],
 [`hotter|warmer`,'MORE =heat'],[`colder|cooler`,'LESS =heat'],[`(?:summer|july) temperatures?`,'=july'],[`(?:winter|january) temperatures?`,'=january'],[`temperatures?|how (?:hot|cold|warm|cool)`,'=heat'],
 [`(MOST|LEAST|MORE|LESS) =heat (?:in|during) (?:the )?(?:summers?|summertime|july)`,'$1 =july'],[`(MOST|LEAST|MORE|LESS) =heat (?:in|during) (?:the )?(?:winters?|wintertime|january)`,'$1 =january'],
 // The biggest tornado and the longest bridge are other questions. The biggest earthquake is another measure.
 [`(?:largest|biggest|strongest|worst|longest|widest|highest|greatest|major|top) (?:tornado(?:es|s)?|twisters?|hail|hailstones?|hailstorms?)|(?:longest|oldest|biggest|largest|highest|tallest) bridges?`,'one-record'],
 [`(?:(?:(?:has|have|had) )?(?:never|not) (?:had|seen|felt|recorded)|(?:has|have|had|with) no|without)(?: an?| any)?(?= (?:earthquakes?|quakes?|tornado(?:es|s)?|twisters?|hail) )`,'NONE'],
 // "Which counties have ever had an earthquake?" These are counted over all the years on record.
 [`(?<=counties )((?:(?:that|which|have|had|get|got|see|seen|saw|felt|EVER) )+)(?:an? |any )?(earthquakes?|quakes?|tornado(?:es|s)?|twisters?|hail)`,(all,before,what)=>before.replace('EVER ','')+'overequalbound1 '+what],
 [`tornado(?:es|s)?(?: records?| reports?)?|twisters?`,'=tornadoes'],[`hail(?:storms?| storms?)?(?: records?| reports?)?`,'=hail'],
 [`(?:largest|biggest|strongest|most powerful|highest magnitude|worst) (?:earthquakes?|quakes?)`,'MOST =strongestQuake'],[`most seismically active|most seismic activity`,'MOST =quakes'],[`(?:earthquakes?|quakes?)(?: records)?`,'=quakes'],
 // Farms.
 [`(?:largest|biggest) farms?(?: size)?`,'MOST =farmSize'],[`smallest farms?(?: size)?`,'LEAST =farmSize'],[`farm size`,'=farmSize'],[`farm ?land|land in farms|agricultural land`,'=farmland'],[`farms`,'=farms'],
 // Homes, rent, schooling, work, bridges and towns.
 [`(?:most expensive|highest|priciest|costliest) (?:homes?|houses?|housing|real estate)(?: (?:values?|prices?|costs?))?`,'MOST =homeValue'],
 [`(?:cheapest|least expensive|lowest|most affordable) (?:homes?|houses?|housing|real estate)(?: (?:values?|prices?|costs?))?`,'LEAST =homeValue'],[`(?:homes?|houses?|housing) (?:values?|prices?|costs?)`,'=homeValue'],
 [`how much (?:is|are|does|do) (?:an? |the )?(?:homes?|houses?)(?: (?:costs?|worth|sell for|go for))?`,'=homeValue'],
 [`(?:homes?|houses?|housing|real estate) (?:is |are )?(?:the )?(?:most expensive|priciest|costliest)|(?:homes?|houses?|housing) costs? (?:the )?most`,'MOST =homeValue'],
 [`(?:homes?|houses?|housing|real estate) (?:is |are )?(?:the )?(?:cheapest|least expensive|most affordable)|(?:homes?|houses?|housing) costs? (?:the )?least`,'LEAST =homeValue'],
 [`(?:most expensive|highest) rents?|rents? (?:is |are )?(?:the )?(?:most expensive|highest)`,'MOST =rent'],[`(?:cheapest|lowest) rents?|rents? (?:is |are )?(?:the )?(?:cheapest|lowest)`,'LEAST =rent'],[`rents?`,'=rent'],
 [`(?:most|best) educated|most (?:college (?:degrees|graduates|grads)|bachelors? degrees)|${HIGH} (?:share|percentage) of (?:adults|people) with (?:a )?(?:college|bachelors?) degrees?`,'MOST =degrees'],[`least educated`,'LEAST =degrees'],
 [`(?:${FOLKS} (?:with|in) )?(?:private (?:sector )?)?jobs|people on (?:business )?payrolls?`,'=jobs'],[`bridges?(?: records)?`,'=bridges'],[`(?:largest|biggest) (?:city|town|city or town|town or city)`,'MOST =town'],
 // People, land and plain size.
 [`${HIGH} (?:numbers? of )?${FOLKS}|most (?:populous|populated)`,'MOST =people'],[`${LOW} (?:numbers? of )?${FOLKS}|least (?:populous|populated)`,'LEAST =people'],
 [`(?:more|larger|bigger|higher|greater) ${FOLKS}|more (?:populous|populated)`,'MORE =people'],[`(?:fewer|less|smaller|lower) ${FOLKS}|less (?:populous|populated)`,'LESS =people'],[`${FOLKS}|populous`,'=people'],
 [`(?:(?:by|in|of|for) )?(?:total |land )?(?:land area|land|area|landmass|acreage|square (?:miles?|mileage)(?: of land)?)|(?:by|in) (?:physical |geographic |geographical )?size|geographically|physically`,'=land'],
 [`how (?:big|large|small)|(?:what )?size`,'=size'],
 // The most, the least, more and less, and a place in the order.
 [`(?:the )?(?:(?:number|no) (?:one|1)(?= (?:in |for |at |on |when |=|MOST|kansas |county |$))|(?:1st|first)(?: place)?(?= (?:in |for |at |on |when |=land |$)))|(?:ranks?|ranked|comes?|came) (?:in )?first(?: place)?`,'MOST'],
 [`(?:ranks?|ranked|comes?|came) (?:in |dead )?last(?: place)?|(?:the )?last(?: place)?(?= (?:in|for) )`,'LEAST'],
 [`(?:number|no) (${COUNT})(?= (?:in |for |at |on |=|kansas |county |$))`,(all,n)=>`NTH:${numberOf(n)}`],
 [`(${ORDER_WORDS.join('|')}|2nd|3rd|[4-9]th|10th)(?: place)?(?! to )`,(all,word)=>`NTH:${placeOf(word)}`],
 [`${HIGH} (?:numbers?|amounts?|count|quantity|total|share(?! of =farmland)|levels?) of|most|highest|largest|biggest|greatest|maximum|leads|leading|leader|led|lead|top`,'MOST'],
 [`${LOW} (?:numbers?|amounts?|count|quantity|total|share|levels?) of|least|fewest|lowest|smallest|tiniest|minimum|bottom`,'LEAST'],
 // "And the slowest?" after a question about growth.
 [`(?:fastest|quickest)(?= $)`,'MOST'],[`slowest(?= $)`,'LEAST'],
 [`than (?:any|all|every)(?: of the)?(?: others?)?(?: ${COUNTY}s?)?`,'ANY'],[`more|larger|bigger|higher|greater|ahead`,'MORE'],[`less|fewer|smaller|lower|behind`,'LESS'],
].map(([pattern,token])=>[new RegExp(`(?<= )(?:${pattern})(?= )`,'g'),token]);

const PLAIN_WORDS=new Set(('a an the this that these those here there of in for to at by on with from as and or is are was were be been being it its they their them which what where who whose how much many '
 +'do does did has have had having get gets got can could would will should you i im me am want need know tell show give find list name names named call called see let lets look please pls plz thanks thank hi hello hey ok okay so well kfm ai quick question '
 +'than vs versus compare compared comparison comparing against rank ranks ranked ranking rankings order sort sorted position standing among between all any each every both either county counties kansas ks state statewide one ones same also too just only actually really exactly about '
 +'official correct right true actual data figure figures number numbers amount amounts total count statistics stats according 105 out').split(' '));
// Words that say no more than the measure they stand beside.
const BESIDE=new Map(Object.entries({
 'wheat corn sorghum soybeans':'grow grows grew grown growing produce produces produced producing production producer producers harvest harvests harvested harvesting raise raises raised raising crop crops bushel bushels output make makes made come comes grain farming',
 'cattle beefCows milkCows feedlots':'raise raises raised raising produce produces producing producer producers production herd herds head ranching',people:'live lives lived living',tornadoes:'hit hits struck see sees seen saw recorded reported prone',hail:'see sees seen saw recorded reported',
 'quakes strongestQuake':'recorded prone felt see sees seen saw',rain:'fall falls fell receive receives received see sees inch inches',land:'cover covers physical',jobs:'people working',founded:'founded created established formed organized old',town:'city town',
 'heat july january':'degree degrees fahrenheit','income homeValue rent':'dollar dollars month','older young degrees growth':'percent',
}).flatMap(([ids,words])=>ids.split(' ').map(id=>[id,new Set(words.split(' '))])));
const IS_CROP=/^(?:wheat|corn|sorghum|soybeans)/;
const isBeside=(id,word)=>Boolean(BESIDE.get(id.replace(/(?:Yield|Acres)$/,''))?.has(word));

// How a question that goes on from the one before begins.
const FOLLOWS=/^(?:(?:and|or|but|so|ok|okay|then|now|well) )*(?:what about|how about|what of|and|or|but|also|in|for|by)\b/;
// All that such a question says when only a county or a year is new: "And Reno County?", "In 1990?", "What was it in 1990?",
// "How many does it have?". "What can I see there?" asks for something else.
const NEW='(?:#|(?:YEAR|SINCE|LAST|AGO):\\d+|(?:SPAN|PERIOD):\\d+:\\d+)',ONLY_WHO_OR_WHEN=new RegExp('^(?:(?:also|and|but|now|ok|okay|or|so|then|well) )*(?:(?:(?:what|how) about|what of) )?'
 +`(?:(?:by|for|in|of|that one|the|this one|what (?:is|was)|how (?:many|much) (?:did|do|does|has|have|is|was|were)|where (?:did|do|does)) )*${NEW}(?: (?:${NEW}|and|counties|county|for|had|have|in|or|rank|versus|vs))*$`);
// These beginnings ask for more than figures: "What do people do in Reno County?", "How is the wheat there?", "Can I grow
// corn there?". "Can you tell me how many people live there?" is only polite.
const POLITE=/^(?:(?:also|and|but|hello|hey|hi|now|ok|okay|or|please|so|then|well) )*(?:(?:can|could|will|would) you (?:please )?|do you (?=know )|i (?:need|want|would like)(?: to)? (?=know ))?(?:(?:find|get|give|know|show|tell)(?: out)? )?(?:me )?/;
const NO_FIGURE=/^(?:what (?:can|could|did|do|does|has|have|should|will|would(?! be))|how (?:are|can|could|did|do|does|has|have|is|should|was|were|will|would)(?!.* (?:compare|rank|ranked) )|can|could|should|will|would|what (?:are|were) (?:the )?=people(?! of)) /;

/** The tokens of a question, the counties it names and the words that none of this explains. */
function read(question,asked){
 // "The most rice" and "more clay" are not about Rice and Clay counties. "Ford or gray" is a pair of counties.
 const {items}=asked,joins=item=>/^(?:and|or|vs|versus|than)$/.test(item?.word??''),paired=n=>joins(items[n-1])&&items[n-2]?.name||joins(items[n+1])&&items[n+2]?.name;
 const isName=(item,n)=>Boolean(item.name)&&!(isOrdinaryWord(item,question)&&!paired(n));
 const words=items.map((item,n)=>isName(item,n)?'#':item.name??item.word);
 let said=` ${words.join(' ')} `;
 for(const [pattern,token] of RULES)said=said.replace(pattern,token).replace(/ {2,}/g,' ');
 const parts=said.trim().split(' ').filter(Boolean),found={words,parts,ranked:/\b(?:rank|ranks|ranked|ranking|rankings|list|order|sort|sorted)\b/.test(words.join(' ')),names:items.filter(isName),measures:[],ends:[],years:[],span:null,period:false,since:null,last:null,ago:null,long:false,ever:false,record:false,any:false,nth:null,top:null,left:[]};
 const add=(list,value)=>{if(!list.includes(value))list.push(value);};
 for(const part of parts){
  const [token,...values]=part.split(':');
  if(/^(?:MOST|LEAST|MORE|LESS)$/.test(part))add(found.ends,part);
  else if(part.startsWith('='))add(found.measures,part.slice(1));
  else if(part==='ANY')found.any=true;
  else if(part==='EVER')found.ever=true;
  else if(part==='NONE'){found.none=true;add(found.ends,'LEAST');}
  else if(IS_BOUND.test(part)){const [,side,equal,...limits]=IS_BOUND.exec(part),[value,to=null]=limits.filter(Boolean).map(limit=>Number(limit.replace('p','.')));if(found.bound)found.left.push('another-limit');found.bound={over:side==='over',equal:Boolean(equal),value,to};}
  else if(part==='RECORD')found.ever=found.record=true;
  else if(part==='PERMILE')found.perMile=true;
  else if(part==='LONG')found.long=true;
  else if(token==='YEAR')add(found.years,Number(values[0]));
  else if(token==='SPAN'||token==='PERIOD'){found.span=values.map(Number);found.period=token==='PERIOD';}
  else if(token==='AGO')found.ago=Number(values[0]);
  else if(token==='SINCE')found.since=Number(values[0]);
  else if(token==='LAST')found.last=Number(values[0]);
  else if(token==='NTH')found.nth=Number(values[0]);
  else if(IS_COUNT.test(part))found.top=found.top===null?numberOf(part):NaN;
  else if(part!=='#'&&!PLAIN_WORDS.has(part))found.left.push(part);
 }
 // "How many people live there per square mile?" and not "the most cattle per square mile", which no table has.
 if(found.perMile){
  const at=found.measures.indexOf('people');
  if(at>=0)found.measures[at]='density';else if(!found.measures.length)add(found.measures,'density');else found.left.push('per-square-mile');
 }
 // "What about Reno County?" goes on from a question. "Tell me about the largest county" asks for more than its name.
 if(words.includes('about')&&!FOLLOWS.test(words.join(' ')))found.left.push('about');
 return found;
}

/** The end that each measure stands with: "the most wheat and the least rain", "wheat is highest and corn is lowest". */
function endsBeside(parts){
 const found=[];let waiting=[],apart=true;
 for(const [n,part] of parts.entries()){
  const before=found.at(-1);
  if(part==='and'||part==='or')apart=true;
  else if(part==='MOST'||part==='LEAST'){
   // It belongs to the measure behind it, if there is one, and otherwise to the one before it.
   const leads=/^(?:(?:and|or) (?:the )?(?:MOST|LEAST) )*(?:(?!and |or )[a-z]+ ){0,2}=/.test(parts.slice(n+1).join(' '));
   if(before&&!apart&&!before.own&&!leads){before.ends=[part];before.own=true;}else waiting.push(part);
  }else if(part.startsWith('=')){
   found.push({id:part.slice(1),ends:waiting.length?waiting:before?.ends??[],own:waiting.length>0});waiting=[];apart=false;
  }
 }
 // "Which county has the most people, and which has the fewest?"
 if(waiting.length&&found.length)found.at(-1).ends=[...found.at(-1).ends,...waiting];
 return new Map(found.map(({id,ends})=>[id,[...new Set(ends)]]));
}

// ---- What people type ----
const DIGITS='(\\$?\\d[\\d,]*(?:\\.\\d+)?(?![\\d,]))(?:\\s?(k|thousand|million)\\b)?',IN_WORDS=`(half an?|an?|one|${[...COUNT_WORDS,...TENS].join('|')})(\\s+hundred)?(?:\\s+(thousand|million))?\\b`;
/** What can only be counted or measured. "Over 65" with none of these after it is an age. */
const UNIT='(?=(\\s?%|\\s+(?:percent|inch|degree|square|bushel|acre|farm|bridge|tornado|hail|earthquake|job))?)';
/** "Between 10,000 and 20,000". "From 1990 to 2000" is a stretch of years, and "between 20 and 30" may be an age. */
const BETWEEN=new RegExp(`\\b(?:between|from)\\s+${DIGITS}\\s+(?:and|to)\\s+${DIGITS}${UNIT}`,'gi');
/** "More than 100,000", "at least $60,000" and "over 50 thousand". "People over 65" are a share of the people, and no limit. */
const BOUND=new RegExp(`\\b((?:no )?(?:more|fewer|less) than|not more than|(?:greater|higher|larger|bigger|lower|smaller) than|at least|at most|over|above|under|below|up to|exceed(?:s|ing)?)\\s+(?:${DIGITS}|${IN_WORDS})(?!\\s+(?:counties|times)\\b)${UNIT}`,'gi');
/** "100,000 or more people", "100,000 people or more" and "100,000+ people" */
const OR_MORE=new RegExp(`${DIGITS}(?:\\+|(${UNIT}(?:\\s+(?!or\\b)[a-z]+){0,3})\\s+or\\s+(more|greater|higher|fewer|less|lower)\\b)${UNIT}`,'gi');
const IS_OVER=/^(?:more|greater|higher|larger|bigger|over|above|at least|no (?:fewer|less)|exceed)/i,WITH_IT=/^(?:at |no |not |up to)/i,ONLY_LIMITS=/than$|^(?:at |exceed)/i;
const TIMES={k:1e3,thousand:1e3,million:1e6},IS_BOUND=/^(over|under)(equal)?bound(\d+(?:p\d+)?)(?:to(\d+(?:p\d+)?))?$/;
const BOTH_LIMITS=/\b(over|under)(equal)?bound(\d+(?:p\d+)?)((?: [a-z]+){0,4}?),? (?:and|but)(?: (?:also|had|has|have|not|with))* (over|under)(equal)?bound(\d+(?:p\d+)?)\b/gi;
const worth=(digits,times='')=>Number(digits.replace(/[$,]/g,''))*(TIMES[times.toLowerCase()]??1);
const worthInWords=(word,hundred,times='')=>(/^half/i.test(word)?.5:/^(?:an?|one)$/i.test(word)?1:numberOf(word.toLowerCase()))*(hundred?100:1)*(TIMES[times.toLowerCase()]??1);
const boundOf=(over,equal,...values)=>`${over?'over':'under'}${equal?'equal':''}bound${values.map(value=>String(value).replace('.','p')).join('to')}`;
const aboutAge=(question,at)=>/\bmedian age (?:\w+ )?$/i.test(question.slice(0,at)),isYear=digits=>/^(?:1[89]|20)\d\d$/.test(digits);
const withBounds=question=>question.replace(BETWEEN,(all,from,fromTimes,to,toTimes,unit,at,whole)=>{
 // "Between 10 and 20 thousand" are both thousands.
 const [low,high]=[worth(from,fromTimes??toTimes),worth(to,toTimes)].sort((a,b)=>a-b);
 return unit||aboutAge(whole,at)||high>110&&!(isYear(from)&&isYear(to))?boundOf(true,true,low,high):all;
}).replace(OR_MORE,(all,digits,times,rest='',unit,way,unitAfter,at,whole)=>{
 const value=worth(digits,times);
 // "People 65+" are those aged 65 or older.
 return unit||unitAfter||value>110||aboutAge(whole,at)?boundOf(!way||/^(?:more|greater|higher)/i.test(way),true,value)+rest:way?all:digits+' or older';
}).replace(BOUND,(all,words,digits,times,word,hundred,wordTimes,unit,at,whole)=>{
 // "In more than 20 years" is a stretch of time, and "a median age over 50 years" is not.
 const age=aboutAge(whole,at);
 if(!age&&(!digits&&!hundred&&!wordTimes&&!unit||/^\s+years?\b/i.test(whole.slice(at+all.length))))return all;
 const value=digits?worth(digits,times):worthInWords(word,hundred,wordTimes);
 // "Larger than 50,000" counts people, and "larger than 1,000" square miles, unless the question says what it counts.
 const plain=/^(?:larger|bigger|smaller)/i.test(words)&&/^\W*$/.test(whole.slice(at+all.length))?value>1500?' people':' square miles':'';
 return unit||value>110||ONLY_LIMITS.test(words)||age?boundOf(IS_OVER.test(words),WITH_IT.test(words),value)+plain:all;
}).replace(BOTH_LIMITS,(all,side,equal='',one,rest,otherSide,otherEqual='',two,at,whole)=>{
 // "More than 10,000 people and fewer than 20,000" is one stretch, unless the second limit counts another thing.
 const after=whole.slice(at+all.length).replace(/\W+$/,''),[low,high]=[one,two].map(value=>Number(value.replace('p','.')));
 return side!==otherSide&&equal===otherEqual&&(side==='over'?low<high:high<low)&&(!rest||!after||after.startsWith(rest))?boundOf(true,Boolean(equal),Math.min(low,high),Math.max(low,high))+rest:all;
});
/** Misspellings that can be nothing else. */
const MISTYPED=new Map(Object.entries({which:'wich whitch whcih',largest:'largets lagest',biggest:'bigest',smallest:'smalest',highest:'higest',people:'poeple peolpe peopel ppl',population:'populaton poplation popluation',wheat:'weat',cattle:'catle cattel',
 tornadoes:'tornadoe tornados tornatoes',earthquakes:'earthquaks earthqukes',county:'couny conty coutny'}).flatMap(([word,typed])=>typed.split(' ').map(typo=>[typo,word])));
export const spelled=question=>question.replace(/\p{L}+/gu,word=>MISTYPED.get(word.toLowerCase())??word);
const ASIDE='(?:(?:and|but|hello|hey|hi|oh|ok|okay|so|well|wait)\\W+)*';
/** "I heard that …" and "My neighbor says …" */
const HEARD=new RegExp(`^\\W*${ASIDE}(?:(?:i|we)(?: have|['’]ve)? (?:always |just |once )*(?:am told|believe|have heard|hear|heard|read|saw|think|thought|was told|were told)|(?:someone|somebody|people|they|(?:a|my|our) \\w+) (?:always |just |once )*(?:claims?|claimed|said|says?|thinks?|tells? (?:me|us)|told (?:me|us)))(?: that)?,? `,'i');
/** "…, is that right?" */
const SURE=/[\s,.;:!?]+(?:(?:is|was) (?:it|that|this) (?:really |actually |still )?(?:correct|right|so|true)|correct|no|right|true|is(?:n['’]?t| not) (?:it|that (?:right|so)))\W*$/i;
/** "Sumner County grows the most wheat." */
const SAYS_SO=new RegExp(`^\\W*${ASIDE}(?:the )?[\\p{L}'’]+(?: [\\p{L}'’]+)? county (?:came|comes|gets|got|grew|grows|had|has|is|leads|led|produced|produces|raised|raises|ranks|was) `,'iu');
const ASKS=new RegExp(`^\\W*${ASIDE}(?:are|can|compare|could|did|do|does|find|give|had|has|have|how|in what|in which|is|list|name|rank|should|show|tell|was|were|what|when|where|which|who|whose|why|will|would)\\b`,'i');
/**
 * The question in the form that read() knows. "Isn't Sumner County first?" asks the same as "Is Sumner County first?", and
 * "I heard Decatur County grows the most wheat. Is that right?" the same as "Is it true that it does?".
 */
function asQuestion(typed){
 const question=withBounds(spelled(typed)).replace(/#\s?(?=\d)/g,'number ').replace(new RegExp(`^(\\W*${ASIDE})(are|did|do|does|had|has|have|is|was|were)n['’]?t\\b`,'i'),'$1$2'),said=question.replace(HEARD,'').replace(SURE,'');
 return !ASKS.test(said)&&(said!==question||SAYS_SO.test(said))?'Is it true that '+said:question;
}

// ---- What a question asks ----
const has=(words,...list)=>list.some(word=>words.includes(word));
/** "Largest county" and "oldest county" can each mean two things. */
const SIZE=/^(?:largest|biggest|smallest|tiniest|larger|bigger|smaller)$/;
/** Dates, magnitudes and changes, which have no "more than 100,000" here, and "larger", which can mean two things. */
const HAS_NO_BOUND=/^(?:size|oldest|founded|town|strongestQuake|growth|gain|warming)$/;
/** A bare "McPherson" or "Leavenworth" could be the city where these are asked. */
const TOWNS_HAVE_TOO=new Set('people density growth gain age older young income homeValue rent degrees jobs founded oldest size town bridges tornadoes hail quakes strongestQuake'.split(' '));
/**
 * Counties whose name is also that of a town that is not their seat: Shawnee is a city of 67,000 in Johnson County. "How
 * many people live in Shawnee?" is left to Search, which gives both (app/site-search.ts).
 */
const TOWN_TOO=new Set('Allen Chase Chautauqua Cherokee Doniphan Ellis Ford Franklin Greeley Hamilton Harper Jewell Kiowa Labette Lane Linn Logan Republic Riley Sedgwick Seward Shawnee Stafford Wabaunsee Wallace Wilson'.split(' '));
/** Counts of one year or of all years together. "How much wheat does it grow on average?" asks for none of them. */
const COUNTED=/^(?:wheat|corn|soybeans|sorghum|cattle|beefCows|milkCows|feedlots|people|jobs|farms|tornadoes|hail|quakes|quakesIn)$/;
const YES_OR_NO=/^(?:(?:and|so|but|hi|hello|hey|ok|okay|well|please) )*(?:is|are|was|were|do|does|did|has|have|had|can|could|will|would)\b/;
/**
 * What a question says of many years: that a thing was so in all of them ("always"), in most of them ("usually") or at least
 * "once", as in "Has it ever been first?". Null when it does not say, as in "of all time" and "on record".
 */
function saidOf(shape,parts,yesOrNo){
 if(/\b(?:always|consistently|year after year)\b/.test(shape)||yesOrNo&&/\bevery (?:single )?year\b/.test(shape))return 'always';
 if(/\bever\b/.test(shape)&&/\bEVER (?:.* )?(?:MOST|LEAST|MORE|LESS|NTH)\b/.test(parts.join(' ')))return 'once';
 return /\b(?:usually|typically|normally|generally|traditionally|historically|most years|(?:over|through|throughout) (?:the years|time))\b/.test(shape)?'usually':null;
}

/** The counties a question names, or `unsure` when a name may stand for a town or a place in another state. */
function countiesNamed(names,aboutCounties,measures){
 const rows=[];let unsure=false;
 for(const {as,away,county,town} of names){
  const same=town&&town===county,elsewhere=town&&!same&&!town.also,either=!aboutCounties&&(same?measures.some(id=>TOWNS_HAVE_TOO.has(id)):names.length===1&&TOWN_TOO.has(county?.county)&&measures.every(id=>id==='people'));
  if(away||!county||as==='town'||as==='unclear'||as!=='county'&&(elsewhere||either)){unsure=true;continue;}
  const row=BY_COUNTY.get(county.county);
  if(!rows.includes(row))rows.push(row);
 }
 return {rows,unsure};
}
/**
 * The question with the counties of the reply before in place of "it", "there", "they", "this county" and "the county", and
 * after "which" where the question chooses among two or three, as in "Which one is larger?". "Which one grows the least?"
 * chooses among them only after a question about these counties, and not after one about all of Kansas. `explicit` is
 * whether one of these was there. "Are there many farms?", "this year" and "the county with the most people" point to no county.
 */
function withCounties(asked,rows,choosing){
 const word=n=>asked.items[n]?.word??'',several=rows.length>1,chooses=several&&choosing,items=[];let explicit=false;
 // How many words from n on stand for the counties. "Which" stays, and they follow it.
 const spans=n=>{
  if(/^(?:the|this|that|these|those)$/.test(word(n))){
   const two=several&&/^(?:two|three)$/.test(word(n+1))?1:0,noun=word(n+1+two);
   if((noun==='county'||noun==='counties'&&several&&(two||word(n)!=='the'))&&!/^(?:having|in|of|seat|seats|that|where|which|with)$/.test(word(n+2+two)))return 2+two;
   if(two)return 2;
   if(/^th(?:is|at)$/.test(word(n))&&noun==='one')return 2;
   return (word(n)==='this'||word(n)==='that'&&/^(?:does|did|has|is|was)$/.test(word(n-1)))&&!/^(?:century|county|day|decade|map|month|page|question|season|site|state|time|website|week|year)$/.test(noun)?1:0;
  }
  if(chooses&&/^(?:which|what)$/.test(word(n-1))&&/^(?:one|county)$/.test(word(n)))return 1;
  return /^(?:it|its|here|they|them|their)$/.test(word(n))||word(n)==='there'&&!/^(?:are|be|been|is|was|were)$/.test(word(n-1))?1:0;
 };
 for(let n=0;n<asked.items.length;){
  const length=spans(n),which=chooses&&word(n)==='which'&&!/^(?:county|of|one)$/.test(word(n+1));
  if(which)items.push(asked.items[n]);
  if(!which&&!length){items.push(asked.items[n++]);continue;}
  // Said twice, as in "Does it have more people than its neighbors?", it is still one county.
  if(!explicit)items.push(...rows.map(row=>({name:row.county.toLowerCase(),county:row,as:'county'})));
  explicit=true;n+=which?1:length;
 }
 return {...asked,items,explicit};
}
/**
 * Whether two measures make one thing that no table has, as in "income growth" and "the newest bridges". "Wheat, corn and
 * cattle" has a comma where nothing else stands between two of them, and two crops need none.
 */
function isCompound(question,parts,measures){
 const said=parts.filter(part=>!measures.some(id=>isBeside(id,part))),apart=question.match(/,(?!\d)|[;/&+|\n]/g)?.length??0;
 return said.filter((part,n)=>part.startsWith('=')&&said[n+1]?.startsWith('=')&&!(IS_CROP.test(part.slice(1))&&IS_CROP.test(said[n+1].slice(1)))).length>apart;
}
/** Whether two measures are only listed, as in "wheat and the most corn", and not related, as in "more cattle than people". */
const areListed=(parts,measures)=>{
 const said=parts.filter(part=>!measures.some(id=>isBeside(id,part)));
 return /^=\w+(?:(?:(?: MOST| LEAST)? (?:and|or)(?: (?:the|in|by|for|of|has|have|is|are|was|which|what|county|kansas|MOST|LEAST))*)? =\w+)*$/.test(said.slice(said.findIndex(part=>part.startsWith('=')),1+said.findLastIndex(part=>part.startsWith('='))).join(' '));
};

/**
 * What a question compares, or null when it compares nothing here. `earlier` is the plan of the question before it, so that
 * "And corn?" can go on from there. `about` holds the counties that "it" and "there" stand for, as `rows`, and `orTown`
 * when they may stand for a county seat.
 *
 * kind: 'first' (which county has the most), 'place' (the second most), 'list' (the top five), 'check' (is this county
 * the first?), 'among' (which of these counties), 'each' (these counties' figures), 'count' (how many counties grew) and
 * 'over' (which counties have more than 100,000 people). `topics` pairs each measure with the end asked about, `led`
 * holds the measures that have one, and `asked` is whether there is one at all. `exact` is false when the question asks
 * for more than the figures: `left` holds the words that say so, and `asksFigure` is false when its form does.
 * `comparesOnly` is whether it asks for more or less of one thing, and not for the most or the least. `time.ever` is
 * whether it is about all the years together, `time.said` what it says of them, and `time.record` whether it asks for the
 * most of any year. `bound` is the limit in "more than 100,000", `none` whether it asks for the counties without any,
 * `gap` for the difference between two, `compound` for something that two measures only make together, such as "income
 * growth", and `countsCounties` for how many counties there are.
 */
export function comparisonIn(question,{about=null,earlier=null}={}){
 question=asQuestion(question);
 // "Which ones?" and "And how many are shrinking?" after "How many counties are growing?"
 const which=Boolean(earlier?.countsCounties)&&/^\W*(?:and )?which (?:ones|counties)(?: are (?:they|those|these))?\W*$/i.test(question);
 if(earlier?.countsCounties)question=question.replace(/\bhow many\b(?= (?:are|gained|grew|had|has|have|lost|shrank)\b)/i,'how many counties');
 let asked=readQuestion(question),found=read(question,asked);
 if(asked.elsewhere)return null;
 // "Where does it rain the most?" asks about the whole state, and so does "Which has the most cattle?", but not after a
 // question about two counties.
 const superlative=found.ends.includes('MOST')||found.ends.includes('LEAST'),ofThese=earlier?.kind==='each'||earlier?.kind==='among';
 if(about&&!(superlative&&/\bwhere\b|\b(?:what|which) (?:\S+ ){0,3}count(?:y|ies)\b/.test(asked.shape))){
  asked=withCounties(asked,about.rows,!found.names.length&&(superlative?ofThese:found.ends.includes('MORE')||found.ends.includes('LESS')));found=read(question,asked);
 }
 // After a question about wheat, "Which one grows the most?" is about wheat, and not about people.
 if(earlier?.measures.every(id=>IS_CROP.test(id))&&/\b(?:grow|grows|grew|grown|growing) (?:the )?(?:most|least)\b/.test(asked.shape))found.measures=found.measures.filter(id=>id!=='gain'&&id!=='growth');
 const {words,parts,years}=found,shape=words.join(' ');
 const countyWord=has(words,'county','counties');
 // "The largest county" and "Which one is larger?" say what they ask. "And the largest?" goes on from the question before.
 let measures=found.measures.length?[...found.measures]:(countyWord||asked.explicit||!earlier)&&words.some(word=>SIZE.test(word))?['size']:[];
 // After a question about wheat, "Which one grows the least?" has no word of its own that needs explaining.
 const alone=found.left.every(word=>!measures.length&&earlier?.measures.some(id=>isBeside(id,word)));
 // "And corn?", "And the least?", "In 1990?" and "What about Reno County?" say one thing and leave the rest to the question before.
 const says={end:found.ends.length>0||found.nth!==null||found.top!==null||Boolean(found.bound),names:found.names.length>0,year:years.length>0||found.ago!==null};
 const complete=measures.length>0&&(says.end||says.names||found.ranked);
 // "What is the population?" and "How many cattle?" ask about the county of the reply before, and "And corn?" does not.
 const implied=Boolean(about)&&!asked.explicit&&!superlative&&!found.ranked&&measures.length>0&&!has(words,'counties','kansas','ks','state','statewide','where','which')
  &&(!earlier||found.names.length>0||/^(?:(?:and|but|so|then) )*(?:what (?:is|are|was|were)|how (?:big|large|many|much|old))\b/.test(shape));
 const brief=words.filter((word,n)=>!/^(?:county|in|\d{4})$/.test(word)&&!(word==='#'&&words.indexOf('#')<n)).length<=5;
 const goesOn=which||!implied&&Boolean(earlier)&&alone&&!complete&&(FOLLOWS.test(shape)||brief)&&(measures.length>0||says.end||ONLY_WHO_OR_WHEN.test(parts.join(' ')));
 if(goesOn&&!measures.length)measures=[...earlier.measures];
 if(!measures.length)return null;

 const aboutCounties=countyWord||goesOn||implied||Boolean(asked.explicit)||Boolean(earlier)&&superlative;
 const {rows,unsure:unclear}=countiesNamed(found.names,aboutCounties,measures);
 let counties=rows;
 // "And the most wheat?" after "Which has more cattle, Reno or Ellis County?"
 if(superlative&&ofThese&&!counties.length&&!countyWord&&FOLLOWS.test(shape)&&earlier.counties.length>1)counties=[...earlier.counties];
 if(implied)counties=[...new Set([...counties,...about.rows.map(row=>BY_COUNTY.get(row.county))])];
 // After "What is the county seat of Finney County?", "How many people live there?" may ask about the town.
 const unsure=unclear||(implied||asked.explicit)&&about.orTown&&measures.some(id=>TOWNS_HAVE_TOO.has(id));
 const gap=counties.length===2&&measures.length===1&&/\b(?:how (?:many|much) (?:more|fewer|less|\w+er)|differences?)\b/.test(shape),compound=measures.length>1&&isCompound(question,parts,measures);
 const left=found.left.filter(word=>!measures.some(id=>isBeside(id,word))&&!(gap&&/^differences?$/.test(word)));
 let ends=found.ends.filter(end=>end==='MOST'||end==='LEAST');
 const more=found.ends.includes('MORE'),less=found.ends.includes('LESS');
 if(found.any&&!ends.length)ends=more?['MOST']:less?['LEAST']:[];
 const howManyCounties=/\bhow many (?:kansas )?counties\b/.test(shape);
 let kind=null,{top,nth}=found;

 if(counties.length>1)kind=gap||ends.length||more||less||has(words,'compare','compared','comparison','comparing','versus','vs','than','between')?'among':'each';
 // Every county has a largest town and a strongest earthquake of its own.
 else if(counties.length===1&&measures.length===1&&/^(?:strongestQuake|town)$/.test(measures[0])&&!YES_OR_NO.test(shape))kind='each';
 else if(counties.length===1&&(ends.length||nth))kind=YES_OR_NO.test(shape)?'check':null;
 else if(counties.length===1)kind=more||less?null:'each';
 else if(found.bound)kind='over';
 else if(howManyCounties&&measures.every(id=>id==='gain'||id==='growth'))kind='count';
 else if(nth)kind='place';
 else if(top)kind='list';
 // "How many counties grow wheat?" is a count that no table has, and the one that grows the most is near it.
 else if(howManyCounties&&!more&&!less)kind='first';
 else if(ends.length)kind=has(words,'counties')?'list':'first';
 else if(found.ranked&&!more&&!less)kind='list';
 if(goesOn&&!kind&&!more&&!less){
  // Only the measure or the year is new.
  counties=earlier.counties;ends=earlier.ends;kind=which&&earlier.kind==='count'?'list':earlier.kind;top=earlier.top;nth=earlier.nth;
 }
 // "And Reno County?" asks for its figure, but after "Has Sumner County always been first?" it asks the same of Reno County.
 if(goesOn&&says.names&&!says.end&&counties.length){
  kind=counties.length>1&&earlier.kind==='among'?'among':counties.length===1&&earlier.kind==='check'&&earlier.time.ever?'check':'each';
  if(kind==='check'){ends=earlier.ends;nth=earlier.nth;}
 }
 if(!ends.length)ends=['MOST'];
 // "And in 1950?" after "Which counties have more than 100,000 people?"
 const bound=found.bound??(kind==='over'?earlier?.bound:null)??null;
 // "The most wheat and the least rain" asks for one end of each, and in "people in the county with the most wheat" only the
 // wheat has an end.
 const beside=measures.length>1?endsBeside(parts):null,endsOf=id=>beside?.get(id)?.length?beside.get(id):ends;
 let led=beside?measures.filter(id=>beside.get(id)?.length):measures;
 // "How much rain does the largest county get?" asks about one county, and not for the most rain. "Is the largest county
 // also the richest?" compares by two things.
 const largest=measures.length===1&&!/^(?:size|land|people|density)$/.test(measures[0])&&/\b(?:largest|biggest|smallest|tiniest) (?:kansas )?county\b/.test(shape),said=parts.join(' ');
 const inLargest=largest&&/=\w+ (?:[^= ]+ ){0,6}?(?:in|of|at|for|does|did|do|has|have) the (?:MOST|LEAST) (?:kansas )?county\b/.test(said),andLargest=largest&&/\b(?:MOST|LEAST) (?:kansas )?county\b.*\b(?:MOST|LEAST) =/.test(said);
 if(inLargest||andLargest){measures=['size',...measures];led=inLargest?['size']:measures;}

 // Only a question about counties is about counties: "Who grows the most wheat?" may mean a farm.
 const place=aboutCounties||counties.length>0||has(words,'where');
 // "What people live in Reno County?" does not ask how many, "What is the most people it has had?" not for one of these years.
 const howMany=kind!=='each'||!/\b(?:what|which|who|whose|why|when) (?:=people|=farms|=jobs|=bridges)\b/.test(parts.join(' '))&&!(measures[0]==='founded'?/^(?:who|why|where)\b/:/^(?:who|why|when|where(?! (?:does|do|did|is|are) (?:# )+(?:county )?rank))\b/).test(shape);
 const asksFigure=!NO_FIGURE.test(parts.join(' ').replace(POLITE,'')+' ');
 const exact=Boolean(kind)&&!left.length&&!unsure&&place&&howMany&&asksFigure&&!inLargest&&!andLargest&&!compound&&(measures.length===1||areListed(parts,measures))&&!(measures.length>1&&(more||less)&&!found.any)
  &&!Number.isNaN(top)&&years.length<2&&!(top&&(nth||more||less))&&(kind==='count'||kind==='over'||found.none||!howManyCounties)&&!(bound&&(counties.length>1||measures.length>1||found.ever||found.span||HAS_NO_BOUND.test(measures[0])||superlative||more||less));
 // "Which gets more rain each year?" means the rain of a year. "Does it grow the most each year?" can mean every one of them.
 const yesOrNo=YES_OR_NO.test(shape)&&!(counties.length>1&&/# (?:county )?or (?:the )?#/.test(shape))&&!(more&&less),everyYear=yesOrNo&&/\b(?:each|every) (?:single )?year\b/.test(shape);
 const time={year:years[0]??null,ago:found.ago,span:found.span,period:found.period,since:found.since,last:found.last,long:found.long,ever:found.ever||everyYear||kind==='each'&&/\b(?:average|averages|averaged|mean)\b/.test(shape)&&measures.some(id=>COUNTED.test(id)),said:saidOf(shape,parts,yesOrNo),
  // The most of all years, and not only of this one.
  record:kind==='first'&&(found.record||/\b(?:ever|all time|on record|in (?:\S+ )?history|(?:a|any) (?:kansas )?county has (?:ever )?(?:got|gotten|grown|had|harvested|produced|raised|seen))\b/.test(shape)),single:found.record};
 if(goesOn&&!says.year&&!time.span&&!time.since&&!time.last&&!time.long&&earlier.time)Object.assign(time,{...earlier.time,ever:time.ever||kind!=='each'&&earlier.time.ever,said:time.said??earlier.time.said});
 return {kind,measures,ends,topics:measures.flatMap(id=>endsOf(id).map(end=>({id,end}))),led,asked:says.end||found.any||found.ranked,counties,top,nth,ranked:found.ranked,time,exact,asksFigure,left,parts,compound,gap,bound,none:Boolean(found.none),countsCounties:howManyCounties||goesOn&&Boolean(earlier.countsCounties)&&/^(?:count|over|list)$/.test(kind),comparesOnly:(more||less)&&!superlative&&!found.any&&measures.length===1,yesOrNo,less:less&&!more,asksCounty:place,elsewhere:false};
}
