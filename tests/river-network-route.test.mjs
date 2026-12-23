import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';
const transportJs = ts.transpileModule(await readFile('app/streamflow-transport.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const transportUrl = `data:text/javascript;base64,${Buffer.from(transportJs).toString('base64')}`;
const { decodeStreamflowTransport } = await import(transportUrl);
let js=ts.transpileModule(await readFile('app/api/hydrology/streamflow/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace('import { env } from "cloudflare:workers";', 'const env = { USGS_WATER_API_KEY: "test-key-only-not-a-real-key" };').replace('from "../../../streamflow-transport"', `from ${JSON.stringify(transportUrl)}`).replace('from "next/server"',`from ${JSON.stringify(pathToFileURL(path.resolve('node_modules/next/server.js')).href)}`);
let {GET}=await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const time=new Date(Date.now()-600000).toISOString();
const ids=Array.from({length:100},(_,i)=>`USGS-${String(6800000+i).padStart(8,'0')}`);
const observation=(id,value=10)=>({type:'Feature',id,geometry:{type:'Point',coordinates:[-98,38]},properties:{time_series_id:id,monitoring_location_id:id,parameter_code:'00060',statistic_id:'00011',time,value,unit_of_measure:'ft^3/s',approval_status:'Provisional',qualifier:null,last_modified:time}});
const metadata=id=>({type:'Feature',id,geometry:{type:'Point',coordinates:[-98,38]},properties:{id,agency_code:'USGS',monitoring_location_number:id.slice(5),monitoring_location_name:id,site_type_code:'ST',hydrologic_unit_code:null,county_name:null,drainage_area:null,contributing_drainage_area:null}});
const collection=(features,status=200)=>Response.json({type:'FeatureCollection',features,numberReturned:features.length,links:[],timeStamp:time},{status});
const request=()=>({nextUrl:new URL('https://local/api/hydrology/streamflow?mode=network&range=24h')});
async function run(failed=false){
 ({GET}=await import(`data:text/javascript;base64,${Buffer.from(js+`\n//${Math.random()}`).toString("base64")}`));
 const original=globalThis.fetch;const batches=[];
 globalThis.fetch=async (input,options)=>{
  assert.equal(options.headers["X-Api-Key"],"test-key-only-not-a-real-key");
  const url=new URL(input);
  if(url.pathname.includes('latest-continuous')){const [a,b]=url.searchParams.get('datetime').split('/');assert.equal(Date.parse(b)-Date.parse(a),30*86400000);return collection(ids.map(id=>observation(id)));}
  if(url.pathname.includes('monitoring-locations'))return collection(url.searchParams.get('monitoring_location_number').split(',').map(n=>metadata('USGS-'+n)));
  const requested=url.searchParams.get('monitoring_location_id').split(',');batches.push(requested);assert.ok(requested.length<=48);
  if(failed&&requested.includes(ids[50]))return new Response('',{status:503});
  return collection(requested.filter(id=>id!==ids[99]).map(id=>observation(id,id===ids[0]?0:10)));
 };
 try{const response=await GET(request());assert.equal(response.status,200);return{body:await response.json(),batches};}finally{globalThis.fetch=original;}
}
test('network retains more than 72 gauges, true zero and silent gauge metadata',async()=>{
 const{body,batches}=await run();assert.equal(body.stations.length,100);assert.equal(body.observations.length,99);assert.equal(batches.length,3);assert.equal(body.observations.find(o=>o.stationId===ids[0]).value,0);assert.equal(body.partial,true);assert.equal(body.truncated,false);assert.ok(body.stations.some(s=>s.stationId===ids[99]));
});
test('failed observation batch keeps its locations and healthy groups without invented readings',async()=>{
 const{body}=await run(true);assert.equal(body.stations.length,100);assert.equal(body.observations.length,51);assert.equal(body.partial,true);assert.equal(body.truncated,false);assert.equal(body.observations.some(o=>o.stationId===ids[50]),false);assert.match(body.limitation,/batches failed/);
});

test('provider rate limits are disclosed and repeated requests respect cooldown',async()=>{
 ({GET}=await import(`data:text/javascript;base64,${Buffer.from(js+"\n//cooldown").toString("base64")}`));
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async()=>{calls++;return new Response('',{status:429,headers:{'Retry-After':'600'}});};
 try {
  const first=await GET(request());assert.equal(first.status,429);
  assert.equal((await first.json()).code,'USGS_STREAMFLOW_RATE_LIMITED');
  assert.ok(Number(first.headers.get('Retry-After'))>=599);
  assert.equal((await GET(request())).status,429);assert.equal(calls,1);
 } finally {globalThis.fetch=original;}
});

test('network cache preserves original timestamps and avoids another provider fan-out',async()=>{
 const {body}=await run();const original=globalThis.fetch;
 globalThis.fetch=async()=>{throw new Error('cache must avoid upstream');};
 try{const response=await GET(request());assert.equal(response.headers.get('X-KFM-Network-Cache'),'HIT');assert.deepEqual(await response.json(),body);}finally{globalThis.fetch=original;}
});

test('compact and legacy cache variants retain the same complete capture without refetching', async () => {
 const { body } = await run(); const original = globalThis.fetch;
 globalThis.fetch = async () => { throw new Error('encoding must not cause provider fan-out'); };
 try {
  const compactRequest = { nextUrl: new URL(request().nextUrl + '&encoding=columns-v1') };
  const first = await GET(compactRequest), wire = await first.json();
  assert.equal(first.status, 200); assert.equal(first.headers.get('X-KFM-Network-Cache'), 'HIT');
  assert.deepEqual(decodeStreamflowTransport(wire), body);
  assert.deepEqual(await (await GET(compactRequest)).json(), wire);
  assert.deepEqual(await (await GET(request())).json(), body);
 } finally { globalThis.fetch = original; }
});

test('invalid, duplicate and station-mode encoding cannot alter provider query boundaries', async () => {
 const original = globalThis.fetch; let calls = 0;
 globalThis.fetch = async () => { calls++; throw new Error('invalid input must not fetch'); };
 try {
  for (const query of ['mode=network&range=24h&encoding=unknown', 'mode=network&range=24h&encoding=columns-v1&encoding=columns-v1', 'mode=station&range=24h&station=USGS-06864500&parameter=00060&encoding=columns-v1']) {
   assert.equal((await GET({ nextUrl: new URL('https://local/api/hydrology/streamflow?' + query) })).status, 400);
  }
  assert.equal(calls, 0);
 } finally { globalThis.fetch = original; }
});

let stationIdentitySequence = 0;
const stationRequest = () => ({ nextUrl: new URL(`https://local/api/hydrology/streamflow?mode=station&range=24h&station=${ids[0]}&parameter=00060`) });
async function stationIdentityRun(features, status=200, statusCollection='continuous') {
 const { GET: stationGet } = await import(`data:text/javascript;base64,${Buffer.from(js + `\n//station-identity-${stationIdentitySequence++}`).toString('base64')}`);
 const original = globalThis.fetch;
 globalThis.fetch = async (input, options) => {
  assert.equal(options.redirect, 'manual');
  const url = new URL(input);
  if (url.pathname.includes('monitoring-locations')) return collection([metadata(ids[0])], statusCollection === 'stations' ? status : 200);
  assert.equal(url.pathname, '/ogcapi/v1/collections/continuous/items');
  return collection(features, statusCollection === 'continuous' ? status : 200);
 };
 try {
  const response = await stationGet(stationRequest());
  return { status: response.status, body: await response.json() };
 } finally { globalThis.fetch = original; }
}
const withSeries = (feature, series, patch = {}) => ({
 ...feature,
 properties: { ...feature.properties, time_series_id: series, ...patch },
});
const assertSeriesRefused = result => {
 assert.equal(result.status, 502);
 assert.equal(result.body.code, 'USGS_STREAMFLOW_UNAVAILABLE');
 assert.equal(result.body.evidenceRole, 'EXTERNAL_CONTEXT_ONLY');
 assert.equal(result.body.interpolation, false);
 assert.equal(Object.hasOwn(result.body, 'observations'), false);
};

test('station refuses non-200 success statuses for metadata and observations', async () => {
 for (const statusCollection of ['stations', 'continuous']) {
  for (const status of [201, 206]) {
   const result = await stationIdentityRun([observation(ids[0])], status, statusCollection);
   assert.equal(result.status, 502, `${statusCollection} HTTP ${status} must not become a complete bundle`);
   assert.equal(result.body.code, 'USGS_STREAMFLOW_UNAVAILABLE');
   assert.equal(result.body.evidenceRole, 'EXTERNAL_CONTEXT_ONLY');
   assert.equal(Object.hasOwn(result.body, 'observations'), false);
  }
 }
});

test('station refuses different provider series at the same station and time in either input order', async () => {
 const first = withSeries(observation(ids[0], 10), 'series-a');
 const second = withSeries(observation(ids[0], 999), 'series-b', { last_modified: new Date(Date.parse(time) + 1000).toISOString() });
 for (const features of [[first, second], [second, first]]) assertSeriesRefused(await stationIdentityRun(features));
});

test('station refuses disjoint provider series rather than splicing them into one hydrograph', async () => {
 const first = withSeries(observation(ids[0], 10), 'series-a');
 const second = withSeries(observation(ids[0], 999), 'series-b', { time: new Date(Date.parse(time) + 1000).toISOString() });
 for (const features of [[first, second], [second, first]]) assertSeriesRefused(await stationIdentityRun(features));
});

test('station refuses mixed statistics within a claimed provider series', async () => {
 const first = withSeries(observation(ids[0], 10), 'series-a');
 const second = withSeries(observation(ids[0], 999), 'series-a', { statistic_id: '00003', time: new Date(Date.parse(time) + 1000).toISOString() });
 assertSeriesRefused(await stationIdentityRun([first, second]));
});

test('station refuses known and unknown statistics being combined within one series', async () => {
 const first = withSeries(observation(ids[0], 10), 'series-a');
 const second = withSeries(observation(ids[0], 999), 'series-a', { statistic_id: null, time: new Date(Date.parse(time) + 1000).toISOString() });
 assertSeriesRefused(await stationIdentityRun([first, second]));
});

test('one provider series retains explicit revisions, zero, null and quality fields', async () => {
 const first = withSeries(observation(ids[0], 10), 'series-a');
 const revised = withSeries(observation(ids[0], 0), 'series-a', { approval_status: 'Approved', qualifier: ['e'], last_modified: new Date(Date.parse(time) + 1000).toISOString() });
 const missing = withSeries(observation(ids[0], null), 'series-a', { time: new Date(Date.parse(time) + 2000).toISOString(), qualifier: null });
 for (const features of [[first, revised, missing], [missing, revised, first]]) {
  const result = await stationIdentityRun(features);
  assert.equal(result.status, 200);
  assert.equal(result.body.observations.length, 2);
  const [zero, empty] = result.body.observations;
  assert.equal(zero.value, 0);
  assert.equal(zero.approvalStatus, 'Approved');
  assert.deepEqual(zero.qualifier, ['e']);
  assert.deepEqual(zero.qualifiers, ['e']);
  assert.equal(zero.statisticId, '00011');
  assert.equal(zero.lastModified, revised.properties.last_modified);
  assert.equal(empty.value, null);
  assert.equal(empty.qualifier, null);
  assert.deepEqual(empty.qualifiers, []);
 }
});

test('an ambiguous network batch stays unavailable while separate healthy batches survive', async () => {
 const { GET: networkGet } = await import(`data:text/javascript;base64,${Buffer.from(js + '\n//ambiguous-network-series').toString('base64')}`);
 const original = globalThis.fetch;
 globalThis.fetch = async input => {
  const url = new URL(input);
  if (url.pathname.includes('latest-continuous')) return collection(ids.map(id => observation(id)));
  if (url.pathname.includes('monitoring-locations')) return collection(url.searchParams.get('monitoring_location_number').split(',').map(number => metadata('USGS-' + number)));
  const requested = url.searchParams.get('monitoring_location_id').split(',');
  const features = requested.map(id => observation(id));
  if (requested.includes(ids[50])) features.push(withSeries(observation(ids[50], 999), 'second-series'));
  return collection(features);
 };
 try {
  const response = await networkGet(request()), body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.stations.length, 100);
  assert.equal(body.observations.length, 52);
  assert.equal(body.observations.some(row => row.stationId === ids[50]), false);
  assert.equal(body.observations.find(row => row.stationId === ids[0]).value, 10);
  assert.equal(body.partial, true);
  assert.match(body.limitation, /batches failed/);
 } finally { globalThis.fetch = original; }
});

test('station refuses mixed units and conflicting newest revisions in either order', async () => {
 const original = observation(ids[0], 0);
 for (const patch of [{ unit_of_measure: 'm3/s' }, { value: null }, { approval_status: 'Approved' }, { qualifier: ['e'] }]) {
  const other = withSeries(original, ids[0], patch);
  for (const pair of [[original, other], [other, original]]) assertSeriesRefused(await stationIdentityRun(pair));
 }
 const newer = withSeries(original, ids[0], { value: 12, last_modified: new Date(Date.parse(time) + 1000).toISOString() });
 const conflict = observation(ids[0], 22);
 for (const rows of [[original, conflict, newer], [newer, original, conflict], [newer, newer]]) {
  const result = await stationIdentityRun(rows);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.observations.map(row => row.value), [12]);
 }
});
