import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { QUESTIONS, ASKED } from './search-questions.mjs';
import { chat, picked, validateAIResponse, origin } from './public-chat-harness.mjs';
import { droughtWeeks } from '../scripts/prepare-drought-weeks.mjs';
import { newestEarthquakes } from '../scripts/prepare-newest-earthquakes.mjs';
import { parseCsv } from '../scripts/prepare-county-history.mjs';
import { PUBLIC_AI_GUEST_LIMIT, saysNoData } from '../server/public-ai-handler.mjs';

const require = createRequire(import.meta.url), cache = new Map();
async function load(path) {
  if (cache.has(path)) return cache.get(path);
  if (path.endsWith('.json')) { const table = { __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) }; cache.set(path, table); return table; }
  if (path.endsWith('.mjs')) { const loaded = await import(new URL(`../${path}`, import.meta.url)); cache.set(path, loaded); return loaded; }
  const source = await readFile(`${path}.ts`, 'utf8'), modules = {}, exports = {};
  cache.set(path, exports);
  for (const [, type, name] of source.matchAll(/^import (type )?[^;]*?from "((?:\.\/|(?:\.\.\/)+)[^"]+)"/gm)) if (!type) modules[name] = await load(new URL(name, `file:///${path}`).pathname.slice(1));
  new Function('exports', 'require', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => modules[name] ?? require(name));
  return exports;
}
const { siteReply, tableAnswer } = await load('app/site-reply'), { siteSearch, readSearch } = await load('app/site-search'), { PARTS, PAGE_PARTS } = await load('app/site-question');
const { bigDroughts, questionAnswer, TREATY_NATIONS } = await load('app/site-answers'), { TREATY_LANDS } = await load('app/labs/treaty-lands/treaty-model');
const { SEARCH_TOPICS } = await load('app/search-topics'), { SITE_PAGES } = await load('app/site-pages');
const weeks = JSON.parse(await readFile('app/drought-weeks.generated.json', 'utf8'));
const ask = (question, options) => siteReply(question, options).answer?.text ?? null;
const settled = question => tableAnswer(question) ?? (siteReply(question).answer ? siteSearch(question).answer : null);

test('a hundred and more plain questions: each gets its answer, the same in Search and in the chat, or the pages that come closest', () => {
  assert.ok(ASKED.length + QUESTIONS.length >= 100);
  assert.equal(new Set([...ASKED.map(([, typed]) => typed), ...QUESTIONS.map(([, typed]) => typed)]).size, ASKED.length + QUESTIONS.length);
  for (const [, typed, says, href] of ASKED) {
    if (says === null) { assert.equal(siteReply(typed).answer, null, typed); assert.equal(siteReply(typed).pages[0]?.url, href, typed); continue; }
    const answer = settled(typed); assert.ok(answer, typed);
    assert.ok([answer.title, answer.lead, answer.unit, answer.text].join(' | ').includes(says), `${typed}: ${JSON.stringify(answer)}`);
    assert.equal(answer.links[0].href, href, typed);
    // Every figure has its source.
    if (answer.lead) assert.ok(answer.source, typed);
  }
  const without = [...ASKED, ...QUESTIONS].filter(([, typed]) => settled(typed)).length;
  assert.ok(without >= 0.9 * (ASKED.length + QUESTIONS.length), `${without} answered without the AI`);
});

test('a big drought is half of Kansas in severe drought, and two weeks of rain do not end one', () => {
  const week = (day, severe) => [Number(new Date(Date.UTC(2001, 0, 2 + 7 * day)).toISOString().slice(0, 10).replaceAll('-', '')), severe, 0];
  const one = bigDroughts([week(0, 10), week(1, 50), week(2, 49.9), week(3, 60), week(4, 0)]); assert.equal(one.length, 1); assert.deepEqual([one[0].weeks, one[0].most], [2, 60]);
  assert.equal(bigDroughts([week(0, 50), ...Array.from({ length: 20 }, (_, i) => week(i + 1, 0)), week(21, 50)]).length, 2);
  assert.equal(bigDroughts([week(0, 49.9)]).length, 0);
  const last = bigDroughts().at(-1); assert.deepEqual(last, { from: 20220809, to: 20231024, weeks: 52, most: 79.31, at: 20221025 });
  assert.match(ask('When was the last big drought in Kansas?'), /August 2022 to October 2023\./);
  assert.match(ask('When was the last big drought in Kansas?'), /“Big” here means at least half of Kansas was in severe drought or worse/);
  // Weeks later, the saved figure is not this week's any more.
  const later = questionAnswer('is Kansas in a drought right now', { place: null, places: 0, subject: 'drought', year: null, left: ['right'] }, Date.parse('2030-01-01')); assert.equal(later?.lead ?? null, null);
});

test('the saved weeks and the newest earthquakes are what their sources say', async () => {
  assert.equal(weeks.weeks[0][0], 20000104); assert.ok(weeks.weeks.length >= 1409);
  for (const [i, [day, severe, worst]] of weeks.weeks.entries()) { assert.ok(severe >= worst && worst >= 0 && severe <= 100, String(day)); if (i) assert.ok(day > weeks.weeks[i - 1][0]); }
  assert.throws(() => droughtWeeks({ retrievedAt: '2026-01-01', weeks: [{ date: '20000104', shares: [1, 2, 3, 4, 5] }] }));
  assert.deepEqual(JSON.parse(await readFile('app/newest-earthquakes.generated.json', 'utf8')), newestEarthquakes(await readFile('public/data/kansas-county-earthquakes/v1/county_earthquakes.csv', 'utf8')));
});

test('every nation in the treaty records is named, and nobody else', () => {
  const plain = name => name.toLowerCase().replace('seneka', 'seneca').replace('piankishaw', 'piankashaw'), recorded = TREATY_LANDS.areas.flatMap(area => area.nations).map(plain);
  const roots = TREATY_NATIONS.map(name => plain(name).replace(/ \(kaw\)| nations|^the /g, '').replace('missouria', 'missouri'));
  for (const name of recorded) assert.ok(roots.some(root => name.includes(root)), name);
  for (const root of roots) assert.ok(recorded.some(name => name.includes(root)), root);
});

test('a question it does not fully understand gets no figure', () => {
  for (const question of ['why are the wells dropping?', 'how many people died in tornadoes in 2007?', 'how many hogs are in Kansas?', 'what is the tallest building in Wichita?', 'how many jobs were lost in Saline County in 2020?', 'is Reno County better than Ford County?', 'how many wells are dry in Haskell County?', 'will it rain tomorrow?', 'should I sell my wheat?', 'write a poem about Kansas', 'what is photosynthesis?', 'how many Native Americans live in Kansas?', 'and in 2012?', 'what about that one?', 'x'.repeat(200)]) assert.equal(ask(question), null, question);
  assert.match(ask('how much corn did Kansas grow in 1935?'), /22\.9 million bushels/, 'the statewide record is older than the county one');
  assert.match(ask('do you have 2026 wheat numbers?'), /No figure for 2026/);
  for (const { url } of siteReply('why are the wells dropping?').pages) assert.match(url, /show=levels/);
});

test('a year, a strength, an age or “right now” in the question is never passed over', () => {
  // The record has no such answer for a year of the visitor's choice, so no other year is offered as one.
  for (const question of ['What was the worst drought in Kansas in 2012?', 'What was the smallest city in Kansas in 1900?', 'What was the strongest tornado in Kansas in 1991?', 'What was the biggest earthquake in Kansas in 2015?', 'When did the Kansas River flood in 1993?', 'What was the oldest bridge in Kansas in 1900?', 'What was the longest drought in Kansas?', 'What was the longest tornado in Kansas?', 'What percentage of people under 65 live in Sedgwick County?', 'How many people younger than 65 live in Sedgwick County?']) assert.equal(settled(question), null, question);
  assert.match(ask('What was the largest city in Kansas in 2020?'), /Wichita/);
  assert.equal(siteReply('Where were the tornado paths in 2007?').answer.references[0].url, '/kansas?topic=weather&show=tornadoes&year=2007');
  assert.match(ask('What percentage of people over 65 live in Sedgwick County?'), /65 or older/);
  assert.match(ask('What was the strongest tornado in Butler County?'), /F5\. April 26, 1991\./); assert.match(ask('What was the deadliest tornado in Butler County?'), /June 10, 1958\. Butler County, rated F4/);
  assert.match(ask('What was the strongest tornado in Kansas?'), /F5 or EF5[^]*May 25, 1955 \(Cowley, Sumner\)[^]*May 4, 2007 \(Kiowa\)/);
  for (const question of ['How much water flows in the Kansas River right now?', 'What is the current flow of the Kansas River?']) { assert.doesNotMatch(ask(question), /cubic feet/, question); assert.equal(siteReply(question).answer.references[0].url, '/kansas?topic=water&show=now', question); }
});

/** For each rule in app/site-question.ts, questions that it must pass on to the AI: the subject is known, and something else is asked. */
const PASSED_ON = {
  'a county that is described': ['How many people live in the county with the most wheat?', 'How much corn is in the county with the most people?'],
  'a town that is described': ['How many tornadoes have hit the largest city?', 'How much oil does the largest city produce?'],
  'all the years since one': ['How much wheat has Kansas grown since 2000?', 'How many tornadoes have hit Kansas since 2000?'],
  'a figure for each': ['How much wheat per farm does Kansas grow?', 'How many cattle per person are in Reno County?'],
  'an average': ['What is the average wheat harvest in Kansas?', 'How many cattle does Kansas usually have?'],
  'a share': ['What percentage of Kansas wheat does Reno County grow?'],
  'how many, or how much': ['How much water is in Reno County?'],
  'how many wells, or how much water is in them': ['How many wells are in Haskell County?', 'How much groundwater is in Finney County?'],
  'a number of people': ['How many people have cattle in Reno County?'],
  'whether someone can': ['Can I grow wheat in Reno County?'],
  'the harvest from an acre': ['What is the wheat yield in Kansas?'],
  'feedlots': ['How many feedlots are in Kansas?'],
  'all homes, or what one costs': ['How many homes are in Reno County?'],
  'only the new ones': ['How many new jobs are in Reno County?'],
  'a day': ['How much rain fell in Hays today?'],
  'the county that leads': ['Which county has the most smoke?', 'Who has the most wells?'],
  'a change': ['How has the rain changed in Reno County?', 'Where has corn grown the most?'],
  'when people settled': ['When was Reno County settled?'],
  'who': ['Who has cattle in Reno County?', 'Who founded Reno County?'],
  'where': ['Where are the cattle in Reno County?'],
  'when': ['When does it rain in Reno County?'],
  'how long': ['How long does it rain in Reno County?', 'How long was the worst tornado?'],
  'what kind, or what people do': ['What people live in Finney County?', 'What do people do in Reno County?'],
  'the most of all years': ['What was the most oil in Reno County?'],
  'which town, or how many': ['Which town in Reno County has jobs?'],
  'the nearest one': ['What is the nearest earthquake to Hays?'],
};
/** The same for a page that is only near the question. */
const NO_PAGE_FOR = {
  'a county or a town that is described': ['Are there bridges in the largest county?', 'crime in the largest city'],
  'how many': ['How many trails are in Kansas?', 'How many people are in prison?'],
  'how much, how long or how big': ['How long is the Santa Fe Trail?', 'How long does a tornado last?', 'How much snow fell in Reno County?'],
  'an average': ['What is the average snow in Kansas?'],
  'a share': ['What percentage of crimes are murders?'],
  'when': ['When was the most snow in Kansas?', 'When was the most hail in Kansas?'],
  'the most, the first or the last': ['What is the biggest lake in Kansas?', 'What was the worst blizzard in Kansas?'],
  'which one': ['Which town has wind turbines?', 'Who was John Brown?'],
  'what kind': ['What kinds of fish are in Kansas?'],
};

test('a figure or a page is no answer where a question asks for something else, and every rule for that has its question here', () => {
  for (const [rules, questions] of [[PARTS, PASSED_ON], [PAGE_PARTS, NO_PAGE_FOR]]) {
    assert.deepEqual(rules.map(rule => rule.asks), Object.keys(questions));
    for (const { asks, test: finds } of rules) for (const question of questions[asks]) {
      const { said, subject, places } = readSearch(question);
      assert.ok(finds(said, { subject: subject?.name ?? null, place: places.length > 0, whole: false }), `“${question}” is not caught by “${asks}”`);
      assert.equal(ask(question), null, question);
    }
  }
  // The same subjects, asked plainly.
  for (const [question, says] of [['How much wheat does Reno County grow?', /bushels/], ['How many cattle are in Kansas?', /\d,\d{3} cattle\. All cattle and calves/], ['How many jobs are in Reno County?', /jobs|payrolls/], ['How many new homes were built in Reno County?', /homes/], ['Is there lead in Kansas?', /Lead and zinc near Treece/], ['How long did the last drought last?', /August 2022 to October 2023/], ['How many counties are in Kansas?', /105 counties/], ['How much water is in Milford Lake?', /no lake levels/], ['When was the Lawrence raid?', /August 21, 1863/], ['Which counties are losing people?', /lost the most people/]]) assert.match(ask(question) ?? '', says, question);
});

const table = async path => parseCsv(await readFile(path, 'utf8')), number = value => Number(value).toLocaleString('en-US'), sum = values => values.reduce((total, value) => total + value, 0);

test('a river, a town and a thing that share a word are told apart', async () => {
  // The Neosho River is not Neosho County, and the Fall River is not the town.
  for (const river of ['Neosho', 'Saline', 'Republican', 'Pawnee', 'Cimarron', 'Fall', 'Smoky Hill', 'Big Blue']) assert.match(ask(`How much water flows in the ${river} River?`), new RegExp(`^### ${river} River (?:at|near) [^]*cubic feet per second`), river);
  assert.equal(ask('Where is the Neosho River?'), null); assert.match(ask('How many people live in Neosho County?'), /^### People in Neosho County/); assert.match(ask('How many people live in Fall River?'), /^### Fall River\n/);
  for (const [town, county] of [['Gas', 'Allen'], ['Speed', 'Phillips'], ['Liberal', 'Seward'], ['Independence', 'Montgomery']]) assert.match(ask(`How many people live in ${town}?`), new RegExp(`^### ${town}\n[^]*${county} County`), town);
  for (const question of ['Is gas produced in Kansas?', 'What is the speed of a tornado?', 'Is Kansas liberal?', 'How much natural gas is in Kansas?', 'How many bison are in Kansas?', 'history of bison', 'bison population', 'What kinds of rock are in Kansas?', 'flood protection', 'Is there hope for the Ogallala Aquifer?']) assert.doesNotMatch([ask(question), ...siteReply(question).pages.map(page => page.url)].join(' '), /census count|counties\/(?:allen|phillips|seward|rush|cowley|comanche|dickinson)/i, question);
  // The same town, whichever way its name is put to what is asked.
  for (const question of ['What is the population for Liberal?', 'population Liberal', 'Liberal population', 'How many people for Liberal?', 'What county is Liberal in?', 'Where is Liberal?']) assert.match(ask(question), /^### Liberal\n[^]*Seward County/, question);
  for (const question of ['weather for Plains', 'Plains weather', 'weather in Plains']) assert.match(ask(question), /^### Weather in Meade County/, question);
  for (const question of ['rainfall for Independence', 'rainfall Independence', 'jobs for Liberal', 'wheat Liberal']) assert.match(ask(question), /Montgomery County|Seward County/, question);
  // A river is asked for the water it carries and for how it is right now. Its width, its fish and its way are other questions.
  for (const question of ['How much water flows in the Kansas River?', 'What is the usual flow of the Kansas River?']) assert.match(ask(question), /cubic feet per second/, question);
  for (const question of ['Is the Kansas River flooding right now?', 'How high is the Kansas River today?', 'Is the Kansas River dry now?']) assert.match(ask(question), /^### The rivers right now/, question);
  for (const question of ['How wide is the Neosho River now?', 'Is the Kansas River safe to swim in right now?', 'How many people live on the Kansas River now?', 'How much sand is in the Arkansas River?', 'How much does the Kansas River flood?', 'Where does the Kansas River flow?', 'How fast does the Kansas River flow?', 'How much water flows into the Kansas River?']) assert.equal(ask(question), null, question);
  // "Least" is not "last", and a county that leads has no lead mine.
  const cattle = (await table('data/kansas-county-cattle-v1/county_cattle_years.csv')).filter(row => row.all_cattle_head), newest = Math.max(...cattle.map(row => Number(row.year))), [top] = cattle.filter(row => Number(row.year) === newest).sort((a, b) => b.all_cattle_head - a.all_cattle_head);
  for (const question of ['Who leads in cattle?', 'Who has the most cattle?', 'Who raises the most cattle?']) assert.match(ask(question), new RegExp(`^${top.county} County had the most cattle on January 1, ${newest}: ${number(top.all_cattle_head)}`), question);
  for (const question of ['Who has the least rain?', 'Who gets the least rain?']) assert.match(ask(question), /the least rain and snow/, question);
  // A county and a city of one name: whoever asks for its people gets both.
  const cities = (await table('public/data/kansas-places/v1/places.csv')).filter(row => row.kind === 'city' && row.last_counted === '2020'), counts = await table('public/data/kansas-places/v1/place_population.csv'), counties = new Set((await table('data/kansas-county-cattle-v1/county_cattle_years.csv')).map(row => row.county));
  const shared = cities.filter(city => counties.has(city.name)); assert.ok(shared.length > 30);
  for (const { place_id, name } of shared) assert.ok(ask(`How many people live in ${name}?`)?.includes(number(counts.find(row => row.place_id === place_id && row.year === '2020').population)), name);
});

test('all of Kansas is added up only where every county has a figure', async () => {
  const cattle = Map.groupBy(await table('data/kansas-county-cattle-v1/county_cattle_years.csv'), row => row.year), jobs = Map.groupBy((await table('data/kansas-county-jobs-v1/county_sector_years.csv')).filter(row => row.naics === 'total'), row => row.year);
  for (const [years, column, question, unit] of [[cattle, 'all_cattle_head', 'How many cattle were in Kansas in', 'cattle'], [jobs, 'employees', 'How many jobs were in Kansas in', 'jobs']]) {
    let whole = 0;
    for (const [year, rows] of years) {
      const known = rows.filter(row => row[column] !== ''), said = ask(`${question} ${year}?`);
      if (known.length === 105) { assert.ok(said.includes(`${number(sum(known.map(row => Number(row[column]))))} ${unit}`), `${unit} ${year}: ${said}`); assert.match(said, /This adds up the 105 counties\./); whole++; }
      else { assert.match(said, /Not every county has a figure for that year, so they are not added up\./, `${unit} ${year}`); assert.doesNotMatch(said.split('\n\n')[1], /\d,\d{3}/); }
    }
    assert.ok(whole > 10 && whole < years.size, `${unit}: ${whole} of ${years.size} years`);
  }
  const rain = Map.groupBy(await table('data/kansas-county-climate-v1/county_climate_annual.csv'), row => row.year);
  for (const year of ['1895', '1934', '1951', '2012', [...rain.keys()].at(-1)]) assert.match(ask(`How much rain did Kansas get in ${year}?`), new RegExp(`${(sum(rain.get(year).map(row => Number(row.precip_in))) / 105).toFixed(1).replace('.', '\\.')} inches[^]*plain average of the 105 counties`), year);
});

test('a record is the top of every year on file, and a year is the one that was meant', async () => {
  const crops = Map.groupBy((await table('data/kansas-county-crops-v1/county_crop_years.csv')).filter(row => row.crop === 'winter_wheat' && row.production_bu), row => row.county), cattle = Map.groupBy((await table('data/kansas-county-cattle-v1/county_cattle_years.csv')).filter(row => row.all_cattle_head), row => row.county);
  for (const [counties, column, question] of [[crops, 'production_bu', county => `What was the most wheat ${county} County has ever grown?`], [cattle, 'all_cattle_head', county => `When did ${county} County have the most cattle?`]]) for (const [county, rows] of counties) {
    const most = Math.max(...rows.map(row => Number(row[column]))), years = rows.filter(row => Number(row[column]) === most).map(row => row.year), { lead } = siteSearch(question(county)).answer;
    if (years.length <= 3) assert.deepEqual(lead.match(/\d{4}/g), years, county); else assert.equal(lead, `${years.length} different years`, county);
  }
  // A record has two ends. Rain has both, and where only the top is on file, the other end is not answered with it.
  const rain = (await table('data/kansas-county-climate-v1/county_climate_annual.csv')).filter(row => row.county === 'Reno').sort((a, b) => a.precip_in - b.precip_in), ends = [rain[0].year, rain.at(-1).year];
  for (const question of ['What is the record low rainfall in Reno County?', 'What was the record driest year of rain in Reno County?', 'What is the lowest rain in Reno County?', 'When did Reno County have the least rain?']) assert.match(ask(question), new RegExp(`^### The driest year in Reno County\n\n${ends[0]}\\.`), question);
  for (const question of ['What is the record rainfall in Reno County?', 'What is the record high rainfall in Reno County?', 'When did Reno County have the most rain?']) assert.match(ask(question), new RegExp(`^### The wettest year in Reno County\n\n${ends[1]}\\.`), question);
  for (const question of ['What is the record low for wheat in Reno County?', 'When was the record low for corn in Kansas?', 'What is the record low number of tornadoes in a year?', 'What is the record low population of Smith County?', 'Record high and low rainfall in Ford County', 'What was the worst rain on record in Reno County?', 'What are the wettest and driest years in Reno County?']) assert.equal(ask(question), null, question);
  // Every tornado and every earthquake on file, and not only the newest year's.
  const quakes = await table('public/data/kansas-county-earthquakes/v1/county_earthquakes.csv'); assert.match(ask('How many earthquakes has Kansas had?'), new RegExp(`${number(quakes.length)} earthquakes\\. From 1973 to`));
  assert.match(ask('How many tornadoes has Kansas had?'), /^### All tornadoes recorded in Kansas\n\n\d,\d{3} tornadoes\. From 1950 to/);
  // "Last year" is a year, whether or not its figures are out.
  assert.equal(siteSearch('How much wheat did Kansas grow last year?', null, Date.parse('2013-06-01')).answer.unit, 'Bushels harvested, 2012'); assert.equal(siteSearch('How much wheat did Kansas grow last year?', null, Date.parse('2099-06-01')).answer.lead, 'No figure');
  // Oil before the counties’ own figures begin, its change, and a question that is about the top of them.
  assert.match(ask('How much oil did Kansas produce in 1980?'), /59,871,228 barrels/); assert.match(ask('Has Kansas oil production gone down?'), /(?:Up|Down) \d+%\. From \d{4} to \d{4}\./); assert.match(ask('Which county has the most oil?'), /^### The county with the most oil in \d{4}/);
  for (const question of ['What was the highest oil in Reno County?', 'What was the lowest oil in Ellis County?', 'When did Kansas produce the most oil?']) assert.equal(ask(question), null, question);
  assert.match(ask('Is Kansas growing?'), /^### People in Kansas over the years/); assert.equal(ask('What is grown in Kansas?'), null);
});

test('every link that Search or the chat can show passes the browser’s own check', () => {
  const reply = (url, role) => validateAIResponse('jobs/a', { id: 'a', state: 'completed', deadline: 1, result: { outcome: 'ABSTAIN', reasonCode: 'SITE_ANSWER', answer: null, sourceSummary: 'Looked up.' }, context: { label: 'x', boundary: 'x', references: [{ label: 'A page', url, role }] } }, origin);
  const spot = { name: 'Hays', county: 'Ellis County', slug: 'ellis', at: [-99.3, 38.9] };
  const links = [...SITE_PAGES.map(page => page.href).filter(href => href !== '/knowledge'), ...SEARCH_TOPICS.flatMap(topic => [...topic.links, ...(topic.near ? [topic.near(spot)] : [])].map(link => link.href)), ...[...ASKED, ...QUESTIONS].flatMap(([, typed]) => [...siteReply(typed).answer?.references ?? [], ...siteReply(typed).pages].map(link => link.url))];
  for (const url of new Set(links)) assert.doesNotThrow(() => reply(url, url.startsWith('https://') ? 'OFFICE_PAGE' : 'SITE_PAGE'), url);
  for (const url of ['https://evil.example/', 'https://www.bls.gov.evil.example/', 'https://user@www.bls.gov/', 'http://www.bls.gov/', 'https://www.bls.gov:8443/']) assert.throws(() => reply(url, 'OFFICE_PAGE'), undefined, url);
  for (const url of ['/api/ai/jobs', '//evil.example', '/labs/../private', '/kansas?next=//evil.example', '/pipelines-private', 'https://www.bls.gov/']) assert.throws(() => reply(url, 'SITE_PAGE'), undefined, url);
});

test('the chat answers from the records at once, with the date, the source and the picture, and the AI never sees the question', async () => {
  const visitor = chat(undefined, true, siteReply), job = await visitor.ask('When was the last big drought in Kansas?');
  assert.equal(job.result.reasonCode, 'SITE_ANSWER'); assert.match(job.result.sourceSummary, /^### The last big drought in Kansas\n\n/); assert.match(job.result.sourceSummary, /Source: U\.S\. Drought Monitor\.$/);
  assert.equal(job.context.references[0].url, '/kansas-through-time?year=2022&show=drought'); assert.equal(job.pages, undefined); assert.equal(visitor.calls.length, 0);
  // A county picked on the map is "this county".
  const there = await visitor.ask('How has the water level in wells changed in this county?', { context: picked('Thomas County') }); assert.equal(there.result.reasonCode, 'SITE_ANSWER'); assert.match(there.result.sourceSummary, /Thomas County/);
  // What the site does not have is said, with who does.
  const tax = await visitor.ask('property tax'); assert.match(tax.result.sourceSummary, /We don’t have property tax records/); assert.equal(tax.context.references[0].role, 'OFFICE_PAGE'); assert.equal(visitor.calls.length, 0);
});

test('a question for the AI carries the closest pages from the start, and they stay under its reply', async () => {
  let finish; const visitor = chat(() => new Promise(resolve => { finish = resolve; }), true, siteReply);
  const { id } = await visitor.request('jobs', { question: 'Why did the dust bowl happen?', term: 'dust bowl', mode: 'explore' });
  let job; for (let n = 0; n < 50 && !finish; n++) { job = await visitor.request(`jobs/${id}`); await new Promise(resolve => setImmediate(resolve)); }
  job = await visitor.request(`jobs/${id}`); assert.equal(job.result, null); assert.equal(job.pages[0].url, '/kansas-through-time?year=1935&show=drought#story-dust-bowl'); assert.ok(job.pages.length <= 4);
  finish({ text: 'Dry years and bare fields let the wind lift the soil.' });
  for (let n = 0; n < 50 && !job.result; n++) { await new Promise(resolve => setImmediate(resolve)); job = await visitor.request(`jobs/${id}`); }
  assert.equal(job.result.reasonCode, 'UNVERIFIED_AI_DISCUSSION'); assert.equal(job.pages.length > 0, true); assert.equal(visitor.calls[0].question, 'Why did the dust bowl happen?'); assert.doesNotMatch(JSON.stringify(visitor.calls[0]), /kansas-through-time/, 'what the AI is given does not change');
});

test('the AI never has the last word with “no data” where the site has a page', async () => {
  for (const reply of ['There is no available data on wells.', 'I do not have specific data about that.', 'The data is not available for this county.', 'No information is provided on well levels in the context.']) {
    assert.ok(saysNoData(reply), reply);
    const job = await chat(async () => ({ text: reply }), true, siteReply).ask('why are the wells dropping?'); assert.equal(job.result.reasonCode, 'SITE_PAGES_ONLY', reply); assert.equal(job.result.interpretation, null); assert.match(job.pages[0].url, /show=levels/);
    assert.equal((await chat(async () => ({ text: reply }), true, siteReply).ask('what is a quasar?')).result.reasonCode, 'UNVERIFIED_AI_DISCUSSION', 'with no page to show, the reply stands');
  }
  for (const reply of ['No single measurement explains groundwater decline; data from many wells help reveal the pattern.', 'There is no single cause; data from many wells point to pumping.', 'No, the data show a slow fall.', 'Wells do not have one shared level. Records show the west falls fastest.', 'There is no clear trend in the data before 1950, but it falls after that.', 'Farmers pump more water than the rain puts back.', 'Nobody had a better year. Data from the wells show a steady fall.']) assert.equal(saysNoData(reply), false, reply);
});

test('blocked topics and the hourly limit are as they were', async () => {
  for (const question of ['Where are the archaeological sites near Salina?', 'Show me the burial sites in Rice County', 'Is it safe to drink the water?']) { const visitor = chat(undefined, true, siteReply), job = await visitor.ask(question); assert.equal(job.result.outcome, 'DENY', question); assert.equal(job.pages, undefined); assert.equal(visitor.calls.length, 0); }
  const visitor = chat(undefined, true, siteReply); for (let n = 0; n < PUBLIC_AI_GUEST_LIMIT; n++) await visitor.ask('Is the Ogallala aquifer going down?');
  assert.equal((await visitor.request('jobs', { question: 'Is the Ogallala aquifer going down?', term: 'aquifer', mode: 'explore' }).catch(error => error)).id, undefined);
});

test('a fault in the site’s answer only means that the AI is asked as before', async () => {
  const visitor = chat(undefined, true, () => { throw new Error('broken'); }), job = await visitor.ask('When was the last big drought in Kansas?');
  assert.equal(job.result.reasonCode, 'UNVERIFIED_AI_DISCUSSION'); assert.equal(job.pages, undefined);
});
