import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import snapshot from '../app/labs/harvest-history/harvest-history.json' with { type: 'json' };
import { HARVEST_CROPS, harvestComparison, harvestHistoryHref, validateHarvest } from '../app/labs/harvest-history/harvest-model.mjs';
import { createCompletedDownloadReader } from './browser-download.mjs';

// Actual retained USDA tables, actual chart marks, native downloads, and the
// report route. No provider or chart data is replaced with a browser fixture.
export async function harvestHistoryBrowser(t, { browser, pageSession, origin, width, height }) {
  const b = await browser(t, 'default'), p = await pageSession(b, width, height, { waitTimeoutMs: 25000 });
  const downloads = await mkdtemp(join(tmpdir(), 'kfm-harvest-exports-'));
  t.after(() => rm(downloads, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
  const native = await createCompletedDownloadReader(b, downloads, { timeoutMs: 20000 }); t.after(() => native.dispose());
  const evaluate = p.evaluate, ready = `document.querySelector('[data-harvest-history="ready"]')`;
  const readySelection = s => `${ready}&&document.querySelector('[data-harvest-comparison="${s.crop}"]')&&document.querySelector('select[aria-label="Chart measure"]')?.value===${JSON.stringify(s.metric)}&&document.querySelector('select[aria-label="Harvest year A"]')?.value===${JSON.stringify(String(s.yearA))}&&document.querySelector('select[aria-label="Harvest year B"]')?.value===${JSON.stringify(String(s.yearB))}`;
  const activate = async expression => { await p.wait(`(${expression})`, 'reachable native control'); await evaluate(`(()=>{const e=${expression};e.scrollIntoView({block:'center',behavior:'instant'});e.focus();})()`); await p.key('Enter', 'Enter', 13); };
  const button = label => `[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(label)}&&!e.disabled)`;
  const field = async (label, value) => evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(`select[aria-label="${label}"]`)});Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,${JSON.stringify(String(value))});e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  const shot = async (name, selector) => { if (!process.env.KFM_WORKSPACE_SCREENSHOTS) return; await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'start',behavior:'instant'})`); await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, { recursive: true }); const image = await p.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS, `harvest-${name}-${width}.png`), Buffer.from(image.data, 'base64')); };
  const card = `.kfm-record-card[data-story="harvest"]`, tool = `${card} a[data-research-tool="harvest-history"]`;
  await p.call('Page.navigate', { url: new URL('/labs', origin).href });
  await p.wait(`document.readyState==='complete'&&document.querySelectorAll('.kfm-record-card').length===21&&document.querySelector(${JSON.stringify(tool)})?.querySelector('svg')`, 'complete existing catalog with real harvest lens figure');
  assert.equal(await evaluate(`document.querySelectorAll(${JSON.stringify(tool)}).length`), 1);
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(card + ' a.kfm-record-open')}).getAttribute('href')`), '/labs/source-records?study=harvest');
  await shot('card', card);
  await p.documentAfter(new URL('/labs/harvest-history', origin).href, () => activate(`document.querySelector(${JSON.stringify(tool)})`));
  await p.wait(`${ready}&&document.querySelectorAll('[data-harvest-chart]').length===4&&document.querySelector('[data-harvest-exact] tbody').rows.length===26`, 'verified full four-crop charts and exact calendar positions');
  const chartInfo = await evaluate(`[...document.querySelectorAll('[data-harvest-chart]')].map(svg=>({id:svg.dataset.harvestChart,marks:svg.querySelectorAll('[data-harvest-year]').length,gaps:[...svg.querySelectorAll('[data-harvest-gap]')].map(g=>g.dataset.harvestGap),scale:Number(svg.dataset.scaleMax)}))`);
  assert.deepEqual(chartInfo.map(c => c.id), HARVEST_CROPS.map(c => c.id)); assert.ok(chartInfo.every(c => c.marks === 26 && c.gaps.length === 0 && c.scale === chartInfo[0].scale));
  const plot = await evaluate(`(()=>{const svg=document.querySelector('[data-harvest-chart="corn"]'),bar=svg.querySelector('[data-harvest-year="2025"] rect');return Number(bar.getAttribute('height'))/Number(svg.dataset.plotHeight)*Number(svg.dataset.scaleMax);})()`);
  assert.ok(Math.abs(plot - snapshot.records.at(-1).crops.corn.productionBu) < 1e-5, 'actual SVG bar length faithfully encodes the reported production');
  assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth+1`), true);
  await shot('overview', '[data-harvest-history="ready"]'); await shot('record', '#harvest-record'); await shot('wheat', '[data-harvest-panel="wheat"]'); await shot('comparison', '#harvest-comparison');
  await activate(`document.querySelector('[data-harvest-panel="sorghum"] button')`);
  await p.wait(`document.querySelector('[data-harvest-comparison="sorghum"]')`, 'crop heading selects the detailed comparison');
  await field('Chart measure', 'yield'); await field('Harvest year A', 2012); await field('Harvest year B', 2023);
  const selection = { crop: 'sorghum', metric: 'yield', yearA: 2012, yearB: 2023 }, comp = harvestComparison(snapshot, selection);
  await p.wait(`${readySelection(selection)}&&location.search.includes('a=2012')&&document.querySelector('[data-production-change="${comp.productionChange}"]')`, 'applied two-year comparison and exact arithmetic');
  assert.equal(await evaluate(`Number(document.querySelector('[data-accounting-term="area"]').dataset.value)`), comp.areaTerm);
  assert.equal(await evaluate(`Number(document.querySelector('[data-accounting-term="yield"]').dataset.value)`), comp.yieldTerm);
  assert.equal(await evaluate(`document.querySelector('[data-harvest-exact] tbody').rows.length`), 12);
  assert.ok(await evaluate(`[...document.querySelectorAll('[data-harvest-exact] tbody tr')].some(r=>r.querySelector('th').textContent==='2013'&&r.textContent.includes('168,150,000')&&r.textContent.includes('USDA historical publication'))`));
  assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth+1`), true);
  await shot('selected', '#harvest-comparison'); await shot('accounting', '[aria-label="Production difference accounting"]');
  await activate(button('Download selected range CSV')); const csv = await native.read('kfm-kansas-harvest-sorghum-2012-2023.csv');
  assert.equal(csv.split('\r\n').length, 13); assert.match(csv.split('\r\n')[2], /^"2013","Sorghum grain","3150000","2850000","59","168150000","retained historical publication estimate"/); assert.ok(csv.includes(snapshot.projectionSha256));
  await activate(button('JSON + complete source receipt')); const json = JSON.parse(await native.read('kfm-kansas-harvest-sorghum-2012-2023.json'));
  assert.deepEqual(json.selection, selection); assert.deepEqual(json.snapshot, snapshot); await validateHarvest(json.snapshot); assert.equal(json.productionChange, comp.productionChange);
  const href = harvestHistoryHref({ ...selection, snapshotSha256: snapshot.projectionSha256 });
  await p.documentAfter(new URL('/labs/reports?attach=1', origin).href, () => activate(button('Add selection to report')));
  await p.wait(`document.body?.textContent.includes('Source section ready to attach')`, 'real year-pair report handoff');
  const attach = await evaluate(`JSON.parse(sessionStorage.getItem('kfm-research-report-attachment-v1'))`);
  assert.equal(attach.labUrl, href); assert.deepEqual(attach.chart.values, [{ label: '2012', value: 39 }, { label: '2023', value: 52 }]); assert.equal(attach.sourceBindings.length, 2); assert.deepEqual(attach.table.rows.slice(-2).map(row => row.at(-1)), [comp.areaTerm, comp.yieldTerm]);
  await activate(button('New report with this source')); await p.wait(`document.querySelector('.kfm-report-attachment a[href^="/labs/harvest-history?"]')`, 'source in report studio');
  await activate(`document.querySelector('.kfm-report-attachment a[href^="/labs/harvest-history?"]')`); await p.wait(`location.pathname==='/labs/harvest-history'&&${readySelection(selection)}`, 'report reopens exact fingerprint-bound selection');
  await p.call('Page.navigate', { url: new URL(href.replace(snapshot.projectionSha256, 'a'.repeat(64)), origin).href });
  await p.wait(`${readySelection(selection)}&&document.body?.textContent.includes('linked capture differs')`, 'different capture is not silent exact replay');
  await field('Harvest year A', 2013);
  await p.wait(readySelection({...selection,yearA:2013}),'recovered year selectable');
  await p.documentAfter(new URL('/labs/reports?attach=1', origin).href, () => activate(button('Add selection to report')));
  await p.wait(`document.body?.textContent.includes('Source section ready to attach')`,'recovered report handoff');
  const recoveredAttach = await evaluate(`JSON.parse(sessionStorage.getItem('kfm-research-report-attachment-v1'))`);
  assert.equal(recoveredAttach.sourceBindings.length,3);
  assert.deepEqual(recoveredAttach.chart.values,[{label:'2013',value:59},{label:'2023',value:52}]);
  t.diagnostic('Real USDA projection: 26 annual estimates, 104 crop-years, historical publication receipt, shared zero-based axes, native downloads, reconciled report and replay.');
}

