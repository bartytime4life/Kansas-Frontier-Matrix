import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';

const python = code => execFileSync('python3', ['-c', `import importlib.util,json
s=importlib.util.spec_from_file_location('labs','scripts/prepare-labs-data.py');labs=importlib.util.module_from_spec(s);s.loader.exec_module(labs)
place=lambda code:{'properties':{'monitoring_location_number':code,'monitoring_location_name':'GAUGE '+code},'geometry':{'coordinates':[-96.5,39.2]}}
day=lambda date,value,approval='Approved',qualifier=None,unit='ft^3/s':{'properties':{'monitoring_location_id':'USGS-06887000','time':date,'value':value,'parameter_code':'00060','statistic_id':'00003','unit_of_measure':unit,'approval_status':approval,'qualifier':qualifier}}
${code}`], { encoding: 'utf8' });

test('USGS daily values keep missing days, zeros, approval and qualifiers, in date order', () => {
  const rows = JSON.parse(python(`print(json.dumps(labs.river_rows([place('06887000')],[day('2026-12-02',None,'Provisional',['ICE','ESTIMATED']),day('2026-12-01','0')])))`));
  assert.deepEqual(rows.map(r => [r.id, r.discharge, r.qualifiers]), [['06887000-2026-12-01', 0, 'A'], ['06887000-2026-12-02', null, 'P, ICE, ESTIMATED']]);
  assert.deepEqual([rows[0].name, rows[0].longitude, rows[0].latitude], ['GAUGE 06887000', -96.5, 39.2]);
});

test('an answer in another unit, an empty answer and an unfinished page are refused', () => {
  const refused = code => python(`try:\n ${code}\nexcept AssertionError: print('refused')`).trim();
  assert.equal(refused(`labs.river_rows([place('06887000')],[day('2026-12-01','1',unit='m^3/s')])`), 'refused');
  assert.equal(refused(`labs.usgs_page(json.dumps({'features':[],'links':[]}))`), 'refused');
  assert.equal(refused(`labs.usgs_page(json.dumps({'features':[1],'links':[{'rel':'next'}]}))`), 'refused');
});

test('the shipped river snapshot cites the service that replaces waterservices.usgs.gov', () => {
  const bundle = JSON.parse(readFileSync('public' + PUBLIC_LAB_SNAPSHOTS['river-memory'].path, 'utf8'));
  for (const { url } of [...bundle.sources, ...bundle.data.sourceSnapshots]) assert.equal(new URL(url).host, 'api.waterdata.usgs.gov');
});
