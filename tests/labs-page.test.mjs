import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { LAB_MARKS_FILE, labMarks } from '../scripts/build-lab-marks.mjs';
import { LAB_PARTS, labsAddress, labsPart, partOfSection } from '../app/science/labs-address.mjs';
import { directoryLocation } from '../app/science/science-directory.mjs';

const front = await readFile('app/science/labs-front.tsx', 'utf8');

test('the small pictures are drawn from the records their labs use now', async () => {
  assert.deepEqual(JSON.parse(await readFile(LAB_MARKS_FILE, 'utf8')), JSON.parse(JSON.stringify(await labMarks())), 'run node scripts/build-lab-marks.mjs');
});

test('the front of the page shows the Field Lab and eight labs, each as a question with its source', async () => {
  const labs = [...front.matchAll(/\{ id: "([^"]+)", name: "([^"]+)", question: "([^"]+)", shows: "([^"]+)", source: "([^"]+)" \}/g)];
  assert.equal(labs.length, 8);
  const marks = await labMarks();
  assert.deepEqual(labs.map(lab => lab[1]).sort(), Object.keys(marks).sort());
  for (const [, id, , question, shows] of labs) {
    assert.match(question, /^[A-Z].*\?$/);
    assert.ok(shows.length > 15, id);
    assert.ok((await Promise.allSettled(['tsx', 'jsx'].map(kind => access(`app/labs/${id}/page.${kind}`)))).some(({ status }) => status === 'fulfilled'), `${id} has a page`);
    assert.ok(marks[id].values.filter(value => value !== null).length > 5, id);
  }
  assert.match(front, /href="\/field-lab"/);
});

test('an address opens the part it is for, with or without its name', () => {
  const part = search => labsPart(new URLSearchParams(search))?.id ?? null;
  for (const [search, id] of [['', null], ['fbclid=1', null], ['show=all', 'all'], ['show=nothing', null], ['q=rain&year=2022', 'all'], ['context=%2Flabs%2Fheat-and-rain', 'all'], ['story=river-memory&view=x', 'charts'], ['find=water', 'charts'],
    ['compare=a', 'sources'], ['show=sources&q=well', 'sources'], ['show=charts&q=well', 'charts']]) assert.equal(part(search), id, search);
  for (const [hash, id] of [['#find-a-lab', 'all'], ['#data-coverage', 'all'], ['#research-labs', 'charts'], ['#source-catalog', 'sources'], ['#comparison', 'sources'], ['#best-labs', undefined]]) assert.equal(partOfSection(hash)?.id, id, hash);
});

test('an older address keeps everything it carries, and other addresses are left alone', () => {
  assert.equal(labsAddress('/labs?story=built-kansas&view=abc'), '/science?show=charts&story=built-kansas&view=abc');
  assert.equal(labsAddress('/research?compare=a,b#comparison'), '/science?show=sources&compare=a,b#comparison');
  for (const same of ['/labs/river-flow?a=1', '/science?q=rain', '/compare?what=years', '/labs/source-records?study=species']) assert.equal(labsAddress(same), same);
  assert.deepEqual(LAB_PARTS.filter(part => part.was).map(part => part.was), ['/labs', '/research']);
});

test('searching the list keeps its part in the address, once', () => {
  assert.equal(directoryLocation('?show=all&q=x', '', { query: 'rain', topic: '', year: '', context: '', place: '' }), '/science?show=all&q=rain');
});
