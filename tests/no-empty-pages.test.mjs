import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { componentHarness, findNode } from './component-harness.mjs';
import * as model from '../app/history-reader-model.ts';
import * as chapters from '../app/history-chapters.ts';

const bytes = await readFile('public/history/prentis-1909.txt'), rows = model.historyParagraphs(bytes.toString('utf8'));
const { BOOK_PARTS, CHAPTERS, FRONT_ENDS } = chapters;
const text = node => typeof node === 'string' || typeof node === 'number' ? String(node) : !node || typeof node !== 'object' ? '' : [node.props?.children].flat(Infinity).map(text).join('');

test('the chapter list is the book\'s own 36 chapters, in order, and covers every passage', () => {
  const scanned = rows.filter(row => row.number > FRONT_ENDS && /(^|\n)CHAPTER\s+[XVIL]+\.?$/.test(row.text)).map(row => row.number);
  assert.equal(scanned.length, CHAPTERS);
  scanned.forEach((number, index) => { const part = BOOK_PARTS[index]; assert.ok(part.heading <= number && number < part.text, part.title); });
  assert.equal(BOOK_PARTS[0].from, FRONT_ENDS + 1);
  BOOK_PARTS.forEach((part, index) => { assert.ok(part.from <= part.heading && part.heading < part.text && part.text < (BOOK_PARTS[index + 1]?.from ?? rows.length), part.title); });
});

test('a chapter leaves out only its heading, page numbers and running titles, never a line of the story', () => {
  let left = 0;
  for (const part of BOOK_PARTS.slice(0, CHAPTERS)) {
    const shown = chapters.partPassages(rows, part), kept = new Set(shown.map(row => row.number));
    assert.ok(shown.length > 5, part.title);
    for (const row of rows.slice(part.from - 1, BOOK_PARTS[part.id].from - 1)) {
      if (kept.has(row.number) || (row.number >= part.heading && row.number < part.text)) continue;
      left++; assert.ok(row.text.replace(/\s+/g, ' ').length <= 45, row.text); assert.doesNotMatch(row.text, /[a-z]/);
    }
  }
  assert.ok(left > 300 && left < 480, `${left}`);
  for (const title of ['THE SANTA FE TRAIL.', 'THE FIRST LEGISLATURE OF THE STATE.', 'WYANDOTTE CONSTITUTION.', '346,985,012']) assert.equal(chapters.pageFurniture(title, 'The story.', 'The story.'), false);
  for (const title of ['HISTOEY  OF  KANSAS.', 'THE  EEIGN  OF  VIOLENCE.  91', '12', '^^^^']) assert.equal(chapters.pageFurniture(title), true);
});

async function reader(address) {
  const css = { default: {} }, h = await componentHarness('app/history/prentis-1909/page.tsx', {
    '../../history-reader-model': model, '../../history-chapters': chapters, '../../downloads/workspace.module.css': css, '../../history.module.css': css,
  }, { location: { search: address }, fetch: async () => new Response(bytes) });
  const render = () => { const tree = h.render(h.exports.default, {}); h.commit(); return tree; };
  render(); for (let i = 0; i < 100 && !passages(render()); i++) await new Promise(done => setTimeout(done, 20));
  return { h, render };
}
const passages = tree => findNode(tree, n => n.type === 'article' && n.props['aria-label'] === 'Passages from the book');

test('the reader opens on chapter 1, and older links to a page or a search still open there', async t => {
  let r = await reader(''); t.after(() => r.h.dispose()); let tree = r.render();
  assert.match(text(passages(tree)), /^Passage 1571\.\s+Description/); assert.doesNotMatch(text(passages(tree)), /immm|NATUEAL/);
  findNode(tree, n => n.type === 'button' && text(n) === 'Next chapter').props.onClick(); tree = r.render();
  assert.match(text(passages(tree)), /Quivira/);
  assert.match(text(findNode(tree, n => n.type === 'details' && /front pages/.test(text(n)))), /immm/, 'the scanned front pages stay, lower down');
  r = await reader('?page=3'); assert.match(text(passages(r.render())), /^Passage 33/);
  r = await reader('?find=quantrill'); tree = r.render(); assert.match(text(passages(tree)), /Quantrill/);
  const home = findNode(passages(tree), n => n.type === 'button'); assert.match(text(home), /^Chapter \d+\./); home.props.onClick();
  assert.match(text(findNode(r.render(), n => n.type === 'h2' && n.props.tabIndex === -1)), /^Chapter \d+\./);
});
