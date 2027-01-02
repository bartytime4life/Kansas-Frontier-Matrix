import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { QUESTIONS, ASKED } from './search-questions.mjs';
import { chat, picked, validateAIResponse, origin } from './public-chat-harness.mjs';
import { droughtWeeks } from '../scripts/prepare-drought-weeks.mjs';
import { newestEarthquakes } from '../scripts/prepare-newest-earthquakes.mjs';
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
const { siteReply, tableAnswer } = await load('app/site-reply'), { siteSearch } = await load('app/site-search');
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
