import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as pulse from '../app/labs/newspaper-pulse/cohort.mjs';
import { componentHarness, findNode } from './component-harness.mjs';

const { compareIssues, comparisonReceipt, MAX_INDEXED_PAGES, normalizeWord, pageWords, TOPIC_COMPARISONS } = pulse;

const cohort = JSON.parse(readFileSync(new URL('../app/labs/newspaper-pulse/reflector-cohort.json', import.meta.url), 'utf8'));

test('the OCR index uses distinct whole words and the two input words must differ', () => {
  assert.deepEqual([...pageWords('Wheat, wheat! Rail-road; ﬁeld. ⅳ. 1890')], ['wheat', 'rail', 'road', 'field', 'iv', '1890']);
  assert.equal(normalizeWord(' ＲＡＩＬ '), 'rail');
  for (const input of ['', 'rail road', 'rail*', 'rail-road', 'a'.repeat(41), null]) {
    assert.equal(normalizeWord(input), null);
  }
  assert.equal(compareIssues(cohort, 'Railroad', ' railroad '), null);
  assert.equal(compareIssues(cohort, 'railroad', ''), null);
});

test('the source snapshot binds all pages of each selected edition and no extras', () => {
  assert.equal(cohort.format, 'kfm-newspaper-pulse-cohort-v1');
  assert.equal(cohort.lccn, 'sn84029386');
  assert.equal(cohort.source.url, 'https://www.loc.gov/item/sn84029386/');
  assert.equal(cohort.source.digitizedBy, 'Kansas State Historical Society, Topeka, Kansas');
  assert.ok(Number.isFinite(Date.parse(cohort.retrievedAt)));
  assert.deepEqual(cohort.issues.map(issue => [issue.date, issue.edition, issue.pageCount]), [
    ['1890-01-02', 1, 8], ['1900-01-04', 1, 12],
  ]);
  const pages = [];
  for (const { date, issueUrl, inventoryUrl, inventorySha256, pageCount, pages: issuePages } of cohort.issues) {
    const path = `sn84029386/${date}/ed-1/`;
    assert.equal(issueUrl, `https://www.loc.gov/item/${path}`);
    assert.equal(inventoryUrl, `https://www.loc.gov/resource/${path}?fo=json&c=25`);
    assert.match(inventorySha256, /^[a-f0-9]{64}$/);
    assert.deepEqual(issuePages.map(page => page.number), Array.from({ length: pageCount }, (_, index) => index + 1));
    for (const { number, url, ocrUrl, ocrSha256 } of issuePages) {
      assert.equal(url, `https://www.loc.gov/resource/${path}?sp=${number}`);
      const ocr = new URL(ocrUrl);
      assert.equal(ocr.origin, 'https://tile.loc.gov');
      assert.equal(ocr.pathname, '/text-services/word-coordinates-service');
      assert.match(ocr.searchParams.get('segment'), /\/sn84029386\/.+\.xml$/);
      assert.equal(ocr.searchParams.get('full_text'), '1');
      assert.match(ocrSha256, /^[a-f0-9]{64}$/);
      pages.push(url);
    }
  }
  assert.equal(new Set(pages).size, pages.length);
  assert.ok(pages.length <= MAX_INDEXED_PAGES);
  const lastMask = 2 ** pages.length - 1;
  let indexed = 0;
  for (const [word, mask] of Object.entries(cohort.index)) {
    assert.equal(normalizeWord(word), word);
    assert.ok(Number.isSafeInteger(mask) && mask > 0 && mask <= lastMask);
    indexed |= mask;
  }
  assert.equal(indexed, lastMask, 'every inventoried page has searchable OCR');
});

test('two words use the same full denominators with exact source-page drilldown', () => {
  const comparison = compareIssues(cohort, 'Railroad', 'Wheat');
  assert.deepEqual(comparison.terms, ['railroad', 'wheat']);
  assert.deepEqual(comparison.issues.map(issue => [issue.pageCount, issue.totals, issue.shares]), [
    [8, [7, 4], [7 / 8, 4 / 8]], [12, [4, 5], [4 / 12, 5 / 12]],
  ]);
  for (const issue of comparison.issues) {
    assert.equal(issue.pages.length, issue.pageCount);
    assert.deepEqual(issue.totals, comparison.terms.map((_, index) => issue.pages.filter(page => page.matches[index]).length));
    assert.ok(issue.pages.some(page => page.matches.every(Boolean)), 'a page can match both words');
  }
  const zero = compareIssues(cohort, 'nevergoingtomatch', 'railroad');
  assert.ok(zero.issues.every(issue => issue.totals[0] === 0 && issue.shares[0] === 0));

  const receipt = comparisonReceipt(cohort, comparison);
  assert.equal(receipt.format, 'kfm-newspaper-pulse-comparison-v1');
  assert.deepEqual(receipt.source, cohort.source);
  assert.deepEqual(receipt.issues, comparison.issues);
  assert.ok(!Object.hasOwn(receipt, 'index'));
});

test('each guided topic has two different words attested in both issues', () => {
  assert.equal(new Set(TOPIC_COMPARISONS.map(topic => topic.label)).size, TOPIC_COMPARISONS.length);
  for (const { label, terms } of TOPIC_COMPARISONS) {
    const comparison = compareIssues(cohort, ...terms);
    assert.deepEqual(comparison?.terms, terms, label);
    for (const issue of comparison.issues) {
      assert.equal(issue.totals.length, 2);
      assert.ok(issue.totals.every(total => total > 0), `${label} in ${issue.date}`);
    }
  }
});

test('the topic picker, custom search, source pages, and export follow the applied comparison', async () => {
  const Link = () => null;
  const downloads = [];
  const h = await componentHarness('app/labs/newspaper-pulse/NewspaperPulse.jsx', {
    'next/link': { default: Link },
    './cohort.mjs': pulse,
    './reflector-cohort.json': { default: cohort },
    './pulse.module.css': { default: {} },
  }, {
    URLSearchParams, Blob,
    URL: {
      createObjectURL(blob) { downloads.push(blob); return 'blob:test'; },
      revokeObjectURL() {},
    },
    document: { getElementById: () => null, createElement: () => ({ click() {} }) },
    setTimeout(fn) { fn(); },
  });
  const render = () => h.render(h.exports.default, {});
  const topicButton = (tree, label) => findNode(tree, node =>
    node.type === 'button' && node.props.children[0]?.props?.children === label);
  const input = (tree, name) => findNode(tree, node =>
    node.type === 'label' && node.props.children[0] === name).props.children[1];
  const field = (tree, tag) => findNode(tree, node => node.type === tag);
  const downloadButton = tree => findNode(tree, node =>
    node.type === 'button' && node.props.children === 'Download comparison and sources · JSON');
  const archiveLink = (tree, word) => findNode(tree, node =>
    node.type === Link && node.props.href.includes(`q=${word}&`));
  const chartWords = tree => Array.from(
    field(tree, 'figure').props.children[1].props.children[0].props.children[1],
    series => series.props.children[0].props.children[0].props.children,
  );
  const sourcePages = tree => Array.from(field(tree, 'ul').props.children,
    page => page.props.children[0].props.href);

  try {
    let tree = render();
    assert.deepEqual(chartWords(tree), ['school', 'teacher']);
    assert.equal(topicButton(tree, 'Schools & education').props['aria-pressed'], true);
    for (const { label } of TOPIC_COMPARISONS) assert.ok(topicButton(tree, label), label);
    field(tree, 'select').props.onChange({ target: { value: '1900-01-04' } });
    topicButton(render(), 'Health & medicine').props.onClick();
    tree = render();
    assert.equal(topicButton(tree, 'Health & medicine').props['aria-pressed'], true);
    assert.equal(topicButton(tree, 'Schools & education').props['aria-pressed'], false);
    assert.equal(input(tree, 'First word').props.value, 'hospital');
    assert.deepEqual(chartWords(tree), ['hospital', 'fever']);
    assert.equal(field(tree, 'select').props.value, '1900-01-04');
    assert.deepEqual(sourcePages(tree), [1, 4, 5, 10, 11, 12].map(number => cohort.issues[1].pages[number - 1].url));
    for (const word of ['hospital', 'fever']) {
      const url = new URL(archiveLink(tree, word).props.href, 'https://kansasfrontiermatrix.com');
      assert.equal(url.pathname, '/data-library');
      assert.equal(url.hash, '#archive-text-search');
      assert.deepEqual(Object.fromEntries(url.searchParams), {
        q: word, source: 'newspapers', title: 'sn84029386', from: '1900', to: '1900',
      });
    }

    input(tree, 'First word').props.onChange({ target: { value: 'rain' } });
    input(render(), 'Second word').props.onChange({ target: { value: 'trade' } });
    tree = render();
    assert.deepEqual(chartWords(tree), ['hospital', 'fever'], 'unsubmitted edits keep the applied comparison');
    field(tree, 'form').props.onSubmit({ preventDefault() {} });
    tree = render();
    assert.deepEqual(chartWords(tree), ['rain', 'trade']);
    assert.equal(topicButton(tree, 'Health & medicine').props['aria-pressed'], false);
    downloadButton(tree).props.onClick();
    const receipt = JSON.parse(await downloads[0].text());
    assert.deepEqual(receipt, comparisonReceipt(cohort, compareIssues(cohort, 'rain', 'trade')));
  } finally {
    h.dispose();
  }
});

test('returning restores the applied comparison and page filter without saving draft text', async t => {
  const window = new EventTarget();
  const routerState = { scrollPosition: 420 };
  window.history = { state: routerState, replaceState(state, _title, url) {
    assert.equal(url, undefined, 'comparison state never changes the address');
    this.state = structuredClone(state);
  } };
  window.setTimeout = fn => { fn(); return 1; };
  window.clearTimeout = () => {};
  async function mount() {
    const h = await componentHarness('app/labs/newspaper-pulse/NewspaperPulse.jsx', {
      'next/link': { default: 'a' },
      './cohort.mjs': pulse,
      './reflector-cohort.json': { default: cohort },
      './pulse.module.css': { default: {} },
    }, { window, URLSearchParams, document: { getElementById: () => null } });
    t.after(h.dispose);
    const render = () => h.render(h.exports.default, {});
    render();
    h.commit();
    return render;
  }
  const fields = tree => ['First word', 'Second word'].map(label => findNode(tree, node =>
    node.type === 'label' && node.props.children[0] === label).props.children[1]);
  const issue = tree => findNode(tree, node => node.type === 'select');
  const filter = tree => findNode(tree, node => node.type === 'input' && node.props.type === 'checkbox');

  const first = await mount();
  const health = findNode(first(), node => node.type === 'button' && node.props.children[0]?.props?.children === 'Health & medicine');
  health.props.onClick();
  issue(first()).props.onChange({ target: { value: '1900-01-04' } });
  filter(first()).props.onChange({ target: { checked: false } });
  fields(first())[1].props.onChange({ target: { value: 'draft' } });
  assert.deepEqual(window.history.state, {
    scrollPosition: 420,
    kfmNewspaperPulse: { terms: ['hospital', 'fever'], issueDate: '1900-01-04', matchesOnly: false },
  });

  const returned = await mount();
  let tree = returned();
  assert.deepEqual(fields(tree).map(input => input.props.value), ['hospital', 'fever']);
  assert.equal(issue(tree).props.value, '1900-01-04');
  assert.equal(filter(tree).props.checked, false);
  assert.equal(findNode(tree, node => node.type === 'ul').props.children.length, 12);
  assert.equal(findNode(tree, node => node.type === 'a' && node.props.href.startsWith('/data-library?q=hospital&')).props.href.includes('from=1900'), true);

  window.history.state = { kfmNewspaperPulse: { terms: ['SCHOOL', 'school'], issueDate: 'missing', matchesOnly: false } };
  window.dispatchEvent(new Event('popstate'));
  tree = returned();
  assert.deepEqual(fields(tree).map(input => input.props.value), ['school', 'teacher']);
  assert.equal(issue(tree).props.value, '1890-01-02');
  assert.equal(filter(tree).props.checked, true);
});
