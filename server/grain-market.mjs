// Public projection contains only USDA's final regional country-elevator cash bids.
import { fail } from './pipeline-contract.mjs';

export const GRAIN_SOURCE = 'usda-kansas-grain-bids';
export const GRAIN_URL = 'https://www.ams.usda.gov/mnreports/ams_2886.pdf';
const crops = new Map([
  ['US #2 Yellow Corn (Bulk)', 'Corn'], ['US #2 Sorghum (Bulk)', 'Sorghum'],
  ['US #1 Soybeans (Bulk)', 'Soybeans'], ['US #1 Hard Red Winter Wheat (Bulk)', 'Hard red winter wheat'],
]);
const regions = /^(Northwest|North|Northeast|West|Central|East|Southwest|South|Southeast)$/;
const exact = (v, keys) => v && typeof v === 'object' && Object.keys(v).sort().join() === keys.split(' ').sort().join();
const price = v => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1000;
export function validateGrain(p) {
  if (!exact(p,'format sourceId sourceUrl captureSha256 reportDate retrievedAt unit rows') ||
      p.format !== 'kfm-kansas-grain-bids-v1' || p.sourceId !== GRAIN_SOURCE || p.sourceUrl !== GRAIN_URL ||
      typeof p.captureSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(p.captureSha256) || p.unit !== 'USD/bu' ||
      typeof p.reportDate !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(p.reportDate) || !Number.isFinite(Date.parse(p.reportDate)) ||
      new Date(p.reportDate).toISOString().slice(0,10) !== p.reportDate ||
      typeof p.retrievedAt !== 'string' || !Number.isFinite(Date.parse(p.retrievedAt)) ||
      new Date(p.retrievedAt).toISOString() !== p.retrievedAt || p.reportDate > p.retrievedAt.slice(0,10) ||
      !Array.isArray(p.rows) || !p.rows.length || p.rows.length > 36) fail('GRAIN_REPORT_INVALID');
  const seen = new Set();
  for (const row of p.rows) {
    const key = row?.crop + '/' + row?.region;
    if (!exact(row,'crop region low high average') || ![...crops.values()].includes(row.crop) ||
        typeof row.region !== 'string' || !regions.test(row.region) || ![row.low,row.average,row.high].every(price) ||
        row.low > row.average || row.average > row.high || seen.has(key)) fail('GRAIN_ROW_INVALID');
    seen.add(key);
  }
  return p;
}

// A coverage change requires a new review, even when the total count is unchanged.
// Keep this intake baseline out of validation of previously signed historical releases.
export function grainCoverageMatches(rows) {
  const expected = new Set();
  for (const crop of crops.values()) {
    for (const region of ['Northwest','Southwest','South','West','Central']) {
      if (crop !== 'Soybeans' || region !== 'Central') expected.add(crop + '/' + region);
    }
  }
  return rows.every(row => expected.delete(row.crop + '/' + row.region)) && expected.size === 0;
}

// AMS sometimes prints an empty cents row before a separate priced USD section.
// Require the complete adjacent sequence, including the matching priced Northwest row.
function cashLines(text) {
  const lines = text.split(/\r?\n/).map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
  const seen = new Set();
  for (let i = 0; i < lines.length; i++) {
    const wheat = lines[i] === 'US #1 Hard Red Winter Wheat (Bulk)';
    if ((!wheat && lines[i] !== 'US #2 Sorghum (Bulk)') || lines[i+1] !== 'Country Elevators - Conventional') continue;
    const header = unit => 'Region/Location Sale Type' + (wheat ? ' Protein' : '') +
      ' Basis (¢/Bu) Basis Change Price(' + unit + '/Bu) Price Change Average Year Ago Freight Delivery';
    if (lines[i+2] !== header('¢')) continue;
    const prefix = wheat ? 'Northwest Bid Ordinary ' : 'Northwest Bid ';
    if (seen.has(lines[i]) || lines[i+3] !== prefix + 'DLVD-T Current' ||
        lines[i+4] !== header('$') || !lines[i+5]?.startsWith(prefix) ||
        !lines[i+5].endsWith(' DLVD-T Current')) fail('GRAIN_LAYOUT_CHANGED');
    seen.add(lines[i]);
    lines[i+3] = '';
  }
  return lines;
}

export function parseGrainReport(text, captureSha256, retrievedAt) {
  const date = /^\s*Grain Report for (\d{1,2})\/(\d{1,2})\/(\d{4}) - Final\s*$/mi.exec(text);
  if (!date || text.split(/\r?\n/).filter(line => /grain report for/i.test(line)).length !== 1 || !/^\s*Kansas Daily Grain Bids\s*$/m.test(text) ||
      !text.includes('mymarketnews.ams.usda.gov/viewReport/2886')) fail('GRAIN_REPORT_IDENTITY');
  const rows = [];
  let crop = null, country = false, cashHeader = false;
  for (const line of cashLines(text)) {
    if (/\(Bulk\)$/.test(line) || /^US #/.test(line)) {
      crop = crops.get(line) ?? null; country = false; cashHeader = false;
    } else if (/ - (Conventional|Organic)$/.test(line)) {
      country = line === 'Country Elevators - Conventional'; cashHeader = false;
    } else if (line.startsWith('Region/Location')) {
      cashHeader = /Price\(\$\/Bu\).*Price Change.*Average.*Freight.*Delivery/.test(line);
    } else if (country && crop && /\bBid\b/.test(line)) {
      // Only current delivered-truck bids; other delivery periods and protein grades have different meanings.
      if (!/DLVD-T\s+Current$/.test(line)) continue;
      if (crop === 'Hard red winter wheat' && !/\bBid\s+Ordinary\b/.test(line)) continue;
      const region = line.split(/\s+/)[0];
      const fields = /(?:^|\s)(\d+\.\d{4})(?:-(\d+\.\d{4}))?\s+(?:UNCH|(?:UP|DN)\s+\d+\.\d{4}(?:-(?:(?:UP|DN)\s+\d+\.\d{4}|UNCH))?|UNCH-(?:UP|DN)\s+\d+\.\d{4})\s+(\d+\.\d{4})(?:\s+\d+\.\d{4})?\s+DLVD-T\s+Current$/.exec(line);
      if (!cashHeader || !regions.test(region) || !fields) fail('GRAIN_LAYOUT_CHANGED');
      rows.push({ crop, region, low:Number(fields[1]), high:Number(fields[2] ?? fields[1]), average:Number(fields[3]) });
    }
  }
  return validateGrain({ format:'kfm-kansas-grain-bids-v1', sourceId:GRAIN_SOURCE, sourceUrl:GRAIN_URL,
    reportDate:[date[3], date[1].padStart(2, '0'), date[2].padStart(2, '0')].join('-'), captureSha256, retrievedAt, unit:'USD/bu', rows });
}
