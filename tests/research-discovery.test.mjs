import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

// Use the real registry and its dependencies, without a browser or upstream requests.
const modules = new Map();
async function moduleUrl(file) {
  const resolved = path.resolve(file);
  if (modules.has(resolved)) return modules.get(resolved);
  let javascript = ts.transpileModule(await readFile(resolved, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  for (const match of [...javascript.matchAll(/from ["'](\.[^"']+)["']/g)]) {
    javascript = javascript.replace(match[0], `from ${JSON.stringify(await moduleUrl(path.resolve(path.dirname(resolved), match[1]) + ".ts"))}`);
  }
  const url = `data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`;
  modules.set(resolved, url);
  return url;
}

const discovery = await import(await moduleUrl("app/research/discovery.ts"));
const { OFFICIAL_CONTEXT_SOURCES } = await import(await moduleUrl("app/live-context.ts"));
const { SOURCE_DOWNLOADS } = await import(await moduleUrl("app/source-downloads.ts"));
const sources = discovery.discoverySources(OFFICIAL_CONTEXT_SOURCES, SOURCE_DOWNLOADS);
const empty = { query: "", domain: "", kind: "", compare: [] };

test("every registered source has a unique identity, an inspectable source and a matching download entry", () => {
  assert.equal(sources.length, OFFICIAL_CONTEXT_SOURCES.length);
  assert.equal(new Set(sources.map(source => source.id)).size, sources.length);
  for (const source of sources) {
    assert.ok(source.sourceHref.startsWith("https://"), source.id);
    assert.ok(source.downloadHref, `${source.id} must join to an existing download`);
    assert.ok(source.downloadLabel);
    for (const field of ["freshness", "cadence", "boundary", "fallback", "attribution"]) assert.ok(source[field]?.trim(), `${source.id}: ${field}`);
    assert.equal(source.evidenceRole, "EXTERNAL_CONTEXT_ONLY");
    const original = OFFICIAL_CONTEXT_SOURCES.find(item => item.id === source.id);
    assert.equal(source.freshness, original.freshness);
    assert.equal(source.boundary, original.boundary);
  }
});

test("search combines provider, subject, time and limitation terms without mutating the source registry", () => {
  const before = JSON.stringify(OFFICIAL_CONTEXT_SOURCES);
  assert.ok(discovery.discoverySearch(sources, { ...empty, query: "USGS streamflow" }).some(source => source.id === "usgs-streamflow"));
  assert.ok(discovery.discoverySearch(sources, { ...empty, query: "2022–2024 thickness" }).some(source => source.id === "kgs-saturated-thickness"));
  const groundwater = discovery.discoverySearch(sources, { ...empty, domain: "Aquifers & groundwater", query: "KGS" });
  assert.ok(groundwater.length > 0);
  assert.ok(groundwater.every(source => source.domain === "Aquifers & groundwater"));
  assert.deepEqual(discovery.discoverySearch(sources, { ...empty, query: "no-such-source-918773" }), []);
  assert.ok(discovery.discoverySearch(sources, { ...empty, kind: "MODEL_CANVAS" }).every(source => source.kind === "MODEL_CANVAS"));
  assert.equal(JSON.stringify(OFFICIAL_CONTEXT_SOURCES), before);
});

test("shared URLs reject unknown IDs and filters, bound query size and deduplicate comparison inputs", () => {
  const ids = sources.slice(0, 4).map(source => source.id);
  const state = discovery.readDiscoveryState(new URLSearchParams({ q: "a".repeat(1000), domain: "unknown", kind: "toString", compare: [ids[0], "not-a-source", ...ids].join(",") }), sources);
  assert.equal(state.query.length, 160);
  assert.equal(state.domain, "");
  assert.equal(state.kind, "");
  assert.deepEqual(state.compare, ids.slice(0, 3));
  assert.equal(discovery.readDiscoveryState(new URLSearchParams({ q: "water\u0000\n" }), sources).query, "water");
});

test("search and comparison state survives URL serialization, including punctuation and non-ASCII source domains", () => {
  const state = { ...empty, query: "water & flood / 2024", domain: sources[0].domain, kind: sources[0].kind, compare: sources.slice(0, 3).map(source => source.id) };
  assert.deepEqual(discovery.readDiscoveryState(discovery.discoveryParams(state), sources), state);
});

test("navigation blocks executable, credential-bearing and cross-origin relative URLs", () => {
  for (const url of ["javascript:alert(1)", "data:text/html,test", "//evil.example/", "/\\evil.example/", "https://user:password@example.org/", "http://example.org/", "file:///etc/passwd"]) assert.equal(discovery.discoveryLink(url), null, url);
  assert.equal(discovery.discoveryLink("/api/source-download?source=usgs-streamflow"), "/api/source-download?source=usgs-streamflow");
  assert.equal(discovery.discoveryLink("https://api.waterdata.usgs.gov/"), "https://api.waterdata.usgs.gov/");
});

test("each guided investigation joins real source IDs and map links retain exactly the selected context", () => {
  for (const investigation of discovery.INVESTIGATIONS) {
    assert.equal(investigation.ids.length, 3);
    for (const id of investigation.ids) assert.ok(sources.some(source => source.id === id), id);
    const url = new URL(discovery.sourceMapHref(investigation.ids), "https://kfm.example");
    assert.deepEqual(url.searchParams.get("ctx").split(","), [...investigation.ids]);
    assert.equal(url.searchParams.get("l"), "");
    assert.equal(url.searchParams.get("layerView"), "selected");
    assert.equal(url.searchParams.get("mapui"), "open");
    assert.equal(url.searchParams.get("maptab"), "display");
  }
});

test("research references remain separate from registered map data and retain review requirements", () => {
  for (const item of discovery.RESEARCH_FRONTIER) {
    assert.ok(!sources.some(source => source.id === item.id));
    assert.equal(discovery.discoveryLink(item.href), item.href);
    assert.ok(item.gate.length > 40);
    assert.match(item.checked, /^\d{4}-\d{2}-\d{2}$/);
  }
});


test("catalogue credits preserve provider and license names as readable text with inspectable links", () => {
  const civic = sources.find(source => source.id === "census-congress-119");
  const credits = discovery.discoveryAttribution(civic.attribution);
  assert.equal(credits.map(part => part.text).join(""), "U.S. Census Bureau · ACS 2025 generalized districts · Lewis et al. historical districts · MIT license");
  assert.deepEqual(credits.filter(part => part.href).map(part => part.href), ["https://www.census.gov/", "https://cdmaps.polisci.ucla.edu/", "/civic-history-license.txt"]);
  const deflock = discovery.discoveryAttribution(sources.find(source => source.id === "deflock-alpr").attribution);
  assert.equal(deflock.map(part => part.text).join(""), "DeFlock tagging · © OpenStreetMap contributors · ODbL");
  assert.deepEqual(deflock.filter(part => part.href).map(part => part.href), ["https://www.openstreetmap.org/copyright", "https://opendatacommons.org/licenses/odbl/1-0/"]);
  assert.deepEqual(discovery.discoveryAttribution("USGS · original attribution"), [{ text: "USGS · original attribution", href: null }]);
  assert.deepEqual(discovery.discoveryAttribution(""), []);
});

test("credit parsing rejects unsafe destinations and leaves unsupported markup inert", () => {
  for (const href of ["javascript:alert(1)", "data:text/html,test", "http://example.org/", "//example.org/", "/\\example.org/", "https://user:secret@example.org/"]) {
    assert.deepEqual(discovery.discoveryAttribution(`Before <a href="${href}">Provider terms</a> after`), [
      { text: "Before ", href: null }, { text: "Provider terms", href: null }, { text: " after", href: null },
    ]);
  }
  assert.deepEqual(discovery.discoveryAttribution("<a href='/license.txt'>Local license</a>"), [{ text: "Local license", href: "/license.txt" }]);
  for (const text of ['<img src=x onerror=alert(1)>', '<a href="https://example.org/" onclick="alert(1)">Credit</a>', '<a href="https://example.org/"><b>Credit</b></a>', '<a href="https://example.org/">unfinished']) {
    assert.deepEqual(discovery.discoveryAttribution(text), [{ text, href: null }]);
  }
});

// Exercise the real component handlers, including URL and keyboard ownership.
const { componentHarness, findNode } = await import('./component-harness.mjs');
const styles = new Proxy({}, { get: (_target, key) => String(key) });
const text = node => typeof node === 'string' || typeof node === 'number' ? String(node) : [node?.props?.children].flat(Infinity).map(child => child ? text(child) : '').join('');
const button = (tree, label) => findNode(tree, node => node.type === 'button' && (node.props['aria-label'] === label || text(node) === label));
async function researchHarness(t, search = '', catalogue = sources) {
  const window = new EventTarget(), writes = [];
  window.location = { pathname: '/research', search, hash: '#source-catalog' };
  window.history = { state: { router: 'retain' }, replaceState(state, _title, href) {
    writes.push({ state, href });
    const url = new URL(href, 'https://example.test');
    Object.assign(window.location, { pathname: url.pathname, search: url.search, hash: url.hash });
  } };
  const h = await componentHarness('app/research/workspace.tsx', {
    'next/link': { default: 'a' }, '../science-events': { SCIENCE_SUPPORT_LABELS: {} },
    './discovery': discovery, './pathway-browser': { ResearchPathways: 'pathways' }, './research.module.css': { default: styles },
  }, { window, URLSearchParams });
  t.after(() => h.dispose());
  const props = { sources: catalogue, instruments: [], initialState: discovery.readDiscoveryState(new URLSearchParams(search), catalogue) };
  return { window, writes, render() { const tree = h.render(h.exports.default, props); h.commit(); return tree; } };
}

test('selecting a later result retains expanded catalogue and keyboard ownership', async t => {
  const view = await researchHarness(t);
  let tree = view.render();
  button(tree, 'Show more sources (50 remaining)').props.onClick(); tree = view.render();
  const label = `Compare ${sources[12].shortTitle}`;
  const control = button(tree, label);
  assert.ok(control, 'a later result is rendered after expansion');
  control.props.onClick(); tree = view.render();
  assert.ok(button(tree, `Remove ${sources[12].shortTitle}`), 'selection must not collapse the page containing its control');
  assert.ok(findNode(tree, n => n.type === 'a' && text(n).includes('Review comparison')), 'comparison is reachable beside the catalogue');
});

test('research edits retain unrelated URL state, tolerate history failure and restore Back state', async t => {
  const view = await researchHarness(t, '?retained=1&retained=2&q=radar');
  let tree = view.render();
  const query = () => findNode(tree, n => n.type === 'input' && n.props.type === 'search');
  query().props.onChange({ target: { value: 'groundwater' } }); tree = view.render();
  assert.deepEqual(new URLSearchParams(view.window.location.search).getAll('retained'), ['1', '2']);
  assert.equal(view.window.location.hash, '#source-catalog');
  assert.equal(view.writes.at(-1).state, view.window.history.state);
  view.window.location.search = '?q=USGS&compare=usgs-streamflow';
  view.window.dispatchEvent(new Event('popstate')); tree = view.render();
  assert.equal(query().props.value, 'USGS');
  assert.ok(button(tree, 'Remove River Pulse'));
  view.window.history.replaceState = () => { throw new Error('History unavailable'); };
  query().props.onChange({ target: { value: 'no-match-1723' } }); tree = view.render();
  assert.equal(query().props.value, 'no-match-1723');
  assert.match(text(tree), /No sources match/);
});

test('empty recovery returns focus to search without clearing the selected comparison', async t => {
  const view = await researchHarness(t, '?q=no-match-1723&compare=usgs-streamflow');
  let tree = view.render(), focused = 0;
  findNode(tree, n => n.type === 'input').props.ref.current = { focus() { focused++; } };
  button(tree, 'Show all sources').props.onClick(); tree = view.render();
  assert.equal(focused, 1);
  assert.equal(findNode(tree, n => n.type === 'input').props.value, '');
  assert.ok(button(tree, 'Remove River Pulse from comparison'));
});

test('guided comparisons have real deep links and keep modified clicks native', async t => {
  const view = await researchHarness(t);
  let tree = view.render();
  const guided = findNode(tree, n => n.type === 'a' && text(n).startsWith('Compare these sources'));
  const href = new URL(guided.props.href, 'https://example.test/research');
  assert.deepEqual(href.searchParams.get('compare')?.split(','), [...discovery.INVESTIGATIONS[0].ids]);
  assert.equal(href.hash, '#comparison');
  const modified = { button: 0, ctrlKey: true, preventDefault() { throw new Error('modified navigation must be native'); } };
  guided.props.onClick(modified); tree = view.render();
  assert.equal(button(tree, 'Clear comparison'), undefined);
});


test('catalogue search prepares source text once across filters and comparison edits', async t => {
  let titleReads = 0;
  const catalogue = sources.map(source => ({ ...source, get title() { titleReads++; return source.title; } }));
  const view = await researchHarness(t, '', catalogue);
  let tree = view.render();
  const firstReads = titleReads;
  assert.equal(firstReads, sources.length);
  for (const value of ['USGS', 'water', 'radar', '']) {
    findNode(tree, n => n.type === 'input').props.onChange({ target: { value } }); tree = view.render();
  }
  button(tree, `Compare ${sources[0].shortTitle}`).props.onClick(); view.render();
  assert.equal(titleReads, firstReads, 'filter and selection updates reuse the prepared registry text');
  assert.ok(discovery.searchDiscoveryIndex(discovery.discoveryIndex(sources), { ...empty, query: 'FÉMA' }).some(source => source.shortTitle === 'FEMA flood zones'));
});

test('guided comparisons scroll and focus only after the restored catalogue commits', async t => {
  const view = await researchHarness(t, '?q=no-match-1723');
  let tree = view.render(), committed = false, jumps = 0, focuses = 0;
  findNode(tree, n => n.props?.id === 'comparison-title').props.ref.current = {
    scrollIntoView() { assert.equal(committed, true, 'layout must contain restored source cards before calculating the destination'); jumps++; },
    focus() { focuses++; },
  };
  findNode(tree, n => n.type === 'a' && text(n).startsWith('Compare these sources')).props.onClick({ button: 0, preventDefault() {} });
  assert.equal(jumps, 0, 'no scroll against the old empty layout');
  committed = true; tree = view.render();
  assert.equal(jumps, 1); assert.equal(focuses, 1);
  assert.ok(findNode(tree, n => n.props?.['aria-label'] === 'Selected source comparison'));
});
