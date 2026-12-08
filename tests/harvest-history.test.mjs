import assert from 'node:assert/strict';
import test from 'node:test';
import snapshot from '../app/labs/harvest-history/harvest-history.json' with { type: 'json' };
import { HARVEST_CROPS, HARVEST_YEARS, HARVEST_METRICS, harvestYearUrl, harvestFinalUrl, harvestTitle, validateHarvestShape, validateHarvest, harvestSeries, harvestComparison, harvestHistoryHref, harvestSelectionFromSearch, harvestCsv, harvestExportJSON } from '../app/labs/harvest-history/harvest-model.mjs';
import { parseHarvestExtract, prepareHarvestHistory } from '../scripts/prepare-harvest-history.mjs';
import { harvestHistoryAttachment, newResearchReport, validateReport, researchReportHTML, researchReportJSON, researchReportMarkdown, readResearchReportBackup } from '../app/labs/research-reports.mjs';
import { RECORD_COUNTS, RECORD_SUPPORTING_TOOLS, familyForStory, matchesRecordFamily, recordRoute } from '../app/labs/record-catalog.mjs';
import { atlasScienceDirectory } from '../app/science/atlas-directory.mjs';

test('the retained USDA tables bind 100 real crop-years, 400 native values, and the explicit 2013 capture gap', async () => {
  assert.equal(await validateHarvest(snapshot), snapshot);
  assert.equal(snapshot.records.length, 25);
  assert.deepEqual(snapshot.unreadYears, [2013]);
  assert.deepEqual(snapshot.records.map(r => r.year), HARVEST_YEARS.filter(y => y !== 2013));
  const first = snapshot.records[0], last = snapshot.records.at(-1), y2023 = snapshot.records.find(r => r.year === 2023);
  assert.deepEqual(first.crops.wheat, { plantedAcres: 9800000, harvestedAcres: 9400000, yieldBuPerAcre: 37, productionBu: 347800000 });
  assert.deepEqual(last.crops.corn, { plantedAcres: 6800000, harvestedAcres: 6450000, yieldBuPerAcre: 145, productionBu: 935250000 });
  assert.equal(y2023.crops.wheat.productionBu, 201250000);
  assert.equal(last.crops.soybeans.yieldBuPerAcre, 48.5);
  for (const row of snapshot.records) for (const crop of HARVEST_CROPS) {
    const v = row.crops[crop.id]; assert.equal(v.harvestedAcres * Math.round(v.yieldBuPerAcre * 10), v.productionBu * 10);
    assert.equal(row.receipt.url, harvestYearUrl(row.year)); assert.equal(row.receipt.title, harvestTitle(row.year));
  }
});

test('retained projection validation refuses changed values, mismatched years, duplicate rows and altered receipts', async () => {
  const edit = fn => { const x = structuredClone(snapshot); fn(x); return x; };
  assert.throws(() => validateHarvestShape(edit(x => { x.records[0].crops.wheat.productionBu++; })), /Invalid retained/);
  assert.throws(() => validateHarvestShape(edit(x => { x.records[1].year = 2000; })), /Invalid retained/);
  assert.throws(() => validateHarvestShape(edit(x => { x.unreadYears = []; })), /Invalid retained/);
  assert.throws(() => validateHarvestShape(edit(x => { x.records[0].receipt.url = harvestYearUrl(2001); })), /Invalid retained/);
  assert.throws(() => validateHarvestShape(edit(x => { x.records[0].crops.corn.silageTons = 1; })), /Invalid retained/);
  await assert.rejects(validateHarvest(edit(x => { x.records[0].receipt.inspectedHtmlSha256 = 'a'.repeat(64); })), /fingerprint/);
});

// A controlled table fixture from the retained values checks each fixed parser
// branch without shipping the source pages or unrelated records.
function extract(year, compact = false) {
  const row = snapshot.records.find(r => r.year === year);
  const tr = (vals, tag = 'td') => '<tr>' + vals.map(v => `<${tag}>${v}</${tag}>`).join('') + '</tr>';
  const formatted = v => v.toLocaleString('en-US', { maximumFractionDigits: 1 });
  const head = tr(['Commodity', 'Planted All Purpose Acres', 'Harvested Acres', 'Yield', 'Production', 'Price per Unit', 'Value of Production in Dollars'], 'th');
  const rows = [];
  for (const crop of HARVEST_CROPS) {
    const v = row.crops[crop.id]; if (crop.plantedRecord) rows.push(tr([crop.plantedRecord]), tr([crop.plantedRecord, formatted(v.plantedAcres), ...(compact ? [] : ['', '', '', '', ''])]));
    rows.push(tr([crop.record, ...(crop.plantedRecord ? compact ? [] : [''] : [formatted(v.plantedAcres)]), formatted(v.harvestedAcres), `${v.yieldBuPerAcre} BU / ACRE`, `${formatted(v.productionBu)} BU`, '', '']));
  }
  return { year, requestedUrl: harvestYearUrl(year), finalUrl: harvestFinalUrl(year), title: harvestTitle(year), html: '<table>' + head + rows.join('') + '</table>' };
}

test('the fixed crop parser reads both retained cell layouts, excludes silage, and rejects ambiguous or mismatched source rows', async () => {
  for (const compact of [false, true]) for (const year of [2000, 2025]) assert.deepEqual(parseHarvestExtract(extract(year, compact)).crops, snapshot.records.find(r => r.year === year).crops);
  const good = extract(2025);
  assert.throws(() => parseHarvestExtract({ ...good, title: harvestTitle(2024) }), /identity/);
  assert.throws(() => parseHarvestExtract({ ...good, html: good.html.replace('145 BU / ACRE', '145 TONS / ACRE') }), /grain row/);
  assert.throws(() => parseHarvestExtract({ ...good, html: good.html.replace('<td>CORN, GRAIN</td><td></td>', '<td>CORN, GRAIN</td><td>1,000</td>') }), /acreage fields/);
  assert.throws(() => prepareHarvestHistory([good, good], snapshot.capturedAt), /Duplicate/);
  const made = prepareHarvestHistory([good, extract(2000, true)], snapshot.capturedAt);
  assert.deepEqual(made.records.map(r => r.year), [2000, 2025]); assert.equal(made.unreadYears.length, 24); await validateHarvest(made);
});

test('production-change accounting reconciles exactly for every possible observed year pair, independently checked end-to-end', () => {
  const all = snapshot.records;
  for (const crop of HARVEST_CROPS) for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i].crops[crop.id], b = all[j].crops[crop.id], c = harvestComparison(snapshot, { crop: crop.id, yearA: all[i].year, yearB: all[j].year });
    const expected = b.productionBu - a.productionBu;
    assert.equal(c.productionChange, expected); assert.ok(Math.abs(c.areaTerm + c.yieldTerm - expected) < 1e-7);
    // Independent cross-product form of the symmetric split.
    const cross = (b.harvestedAcres * a.yieldBuPerAcre - a.harvestedAcres * b.yieldBuPerAcre) / 2;
    assert.ok(Math.abs(c.areaTerm - (expected / 2 + cross)) < 1e-7);
  }
  const wheat = harvestComparison(snapshot, { crop: 'wheat', yearA: 2000, yearB: 2025 });
  assert.deepEqual([wheat.productionChange, wheat.areaTerm, wheat.yieldTerm], [-1000000, -114400000, 113400000]);
  const corn = harvestComparison(snapshot, { crop: 'corn', yearA: 2000, yearB: 2025 });
  assert.deepEqual([corn.productionChange, corn.areaTerm, corn.yieldTerm], [523150000, 451000000, 72150000]);
});

test('annual chart positions and view replay retain the calendar gap and never backfill it', () => {
  for (const crop of HARVEST_CROPS) for (const metric of HARVEST_METRICS) {
    const series = harvestSeries(snapshot, crop.id, metric.id);
    assert.equal(series.length, 26); assert.deepEqual(series[13], { year: 2013, value: null }); assert.deepEqual(series[14], { year: 2014, value: snapshot.records.find(r => r.year === 2014).crops[crop.id][metric.key] });
  }
  const selection = { crop: 'sorghum', metric: 'yield', yearA: 2012, yearB: 2023 }, settings = { ...selection, snapshotSha256: snapshot.projectionSha256 }, href = harvestHistoryHref(settings);
  assert.deepEqual(harvestSelectionFromSearch(snapshot, href.split('?')[1]), { selection, notice: '' });
  assert.equal(harvestHistoryHref({ ...settings, yearA: 2024 }), null);
  assert.equal(harvestHistoryHref({ ...settings, crop: '__proto__' }), null);
  assert.match(harvestSelectionFromSearch(snapshot, '?crop=corn&a=2013&b=2025').notice, /not available/);
  assert.match(harvestSelectionFromSearch(snapshot, href.split('?')[1].replace(snapshot.projectionSha256, 'a'.repeat(64))).notice, /linked capture differs/);
});

test('free exact range CSV and full receipt JSON retain a blank unread year and original units', async () => {
  const selection = { crop: 'wheat', metric: 'production', yearA: 2012, yearB: 2014 }, csv = harvestCsv(snapshot, selection), lines = csv.split('\r\n');
  assert.equal(lines.length, 4); assert.match(lines[1], /^"2012","Winter wheat","9400000","9100000","42","382200000"/);
  assert.match(lines[2], /^"2013","Winter wheat","","","","","year not retrieved"/);
  assert.match(lines[2], /year=2013","","2026-/); assert.ok(lines.slice(1).every(line => line.includes(snapshot.projectionSha256)));
  const json = JSON.parse(harvestExportJSON(snapshot, selection)); assert.deepEqual(json.selection, selection); await validateHarvest(json.snapshot); assert.deepEqual(json.snapshot, snapshot); assert.equal(json.areaTerm + json.yieldTerm, json.productionChange);
});

test('year-pair reports capture exact values, distinct receipts, accounting terms, and safe replay and export', () => {
  const selection = { crop: 'wheat', metric: 'yield', yearA: 2000, yearB: 2025 }, attachment = harvestHistoryAttachment(selection), comp = harvestComparison(snapshot, selection), report = newResearchReport(attachment);
  assert.deepEqual(attachment.chart.values, [{ label: '2000', value: 37 }, { label: '2025', value: 51 }]);
  assert.deepEqual(attachment.sourceHashes, [comp.a.receipt.inspectedHtmlSha256, comp.b.receipt.inspectedHtmlSha256]);
  assert.deepEqual(attachment.sourceBindings.map(b => b.url), [harvestYearUrl(2000), harvestYearUrl(2025)]);
  assert.deepEqual(attachment.table.rows.slice(-2).map(r => r.at(-1)), [-114400000, 113400000]); assert.equal(attachment.labUrl, harvestHistoryHref(attachment.view.settings));
  assert.match(researchReportHTML(report), /Area accounting component/); assert.match(researchReportHTML(report), /2013 not retrieved/); assert.match(researchReportMarkdown(report), /harvest-history\?crop=wheat/); assert.deepEqual(readResearchReportBackup(researchReportJSON(report)).attachments, report.attachments);
  const large = researchReportHTML(newResearchReport(harvestHistoryAttachment({ ...selection, crop: 'corn', metric: 'production' })));
  assert.match(large, />935\.25M<\/text>/); assert.match(large, /M = million; B = billion/); assert.match(large, /<td>935250000<\/td>/);
  for (const changed of [{ labUrl: '/labs/source-records?study=harvest' }, { sourceUrl: harvestYearUrl(2024) }, { projectionSha256: 'a'.repeat(64) }, { sourceBindings: [attachment.sourceBindings[1], attachment.sourceBindings[0]] }]) assert.throws(() => validateReport({ ...report, attachments: [{ ...attachment, ...changed }] }), /Unknown harvest report view/);
});

test('the retained harvest tool adds one real figure and route inside Agriculture & soils, not another family or original perspective', () => {
  const family = familyForStory('harvest'), tool = RECORD_SUPPORTING_TOOLS.harvest.find(t => t.id === 'harvest-history');
  assert.equal(RECORD_COUNTS.families, 21); assert.equal(RECORD_COUNTS.instruments, 34); assert.equal(recordRoute('harvest'), '/labs/source-records?study=harvest');
  assert.equal(tool.href, '/labs/harvest-history'); assert.equal(family.tools.find(t => t.id === tool.id), tool); assert.equal(matchesRecordFamily(family, { query: 'harvest ledger' }), true);
  assert.deepEqual(tool.preview.values, harvestSeries(snapshot, 'wheat', 'production').map(r => ({ label: String(r.year), value: r.value }))); assert.equal(atlasScienceDirectory([]).filter(e => e.href === tool.href).length, 1);
});
