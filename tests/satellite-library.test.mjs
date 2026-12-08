import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { deflateSync } from "node:zlib";
import ts from "typescript";

const compile = async (name, imports = {}) => {
  const source = await readFile(new URL(`../app/${name}.ts`, import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", js)(key => { if (!(key in imports)) throw new Error(`Unexpected import ${key}`); return imports[key]; }, mod, mod.exports);
  return mod.exports;
};
const catalog = JSON.parse(await readFile(new URL("../app/satellite-library-catalog.json", import.meta.url), "utf8"));
const model = await compile("satellite-library", { "./satellite-library-catalog.json": { default: catalog } });
const bounded = await compile("bounded-json");
const newServer = () => compile("satellite-library-server", { "./satellite-library": model, "./bounded-json": bounded });
const server = await newServer();
const fixture = await readFile(new URL("./fixtures/satellite-library-capabilities.xml", import.meta.url), "utf8");
const NOW = "2026-12-07T17:00:00.000Z";
const layer = model.satelliteLibraryLayer("VIIRS_NOAA20_CorrectedReflectance_TrueColor");
const xmlFor = (spec, values) => `<Capabilities><Layer><ows:Identifier>${spec.id}</ows:Identifier><Format>image/${spec.format}</Format><Dimension><ows:Identifier>Time</ows:Identifier>${values.map(v => `<Value>${v}</Value>`).join("")}</Dimension><TileMatrixSetLink><TileMatrixSet>${spec.matrixSet}</TileMatrixSet></TileMatrixSetLink></Layer></Capabilities>`;

test("curated library includes all 33 additions and eight discovery entries without duplicating existing L4", () => {
  assert.equal(model.SATELLITE_LIBRARY_LAYERS.length, 33);
  assert.equal(new Set(model.SATELLITE_LIBRARY_LAYERS.map(l => l.id)).size, 33);
  assert.equal(model.SATELLITE_DISCOVERY_SOURCES.length, 8);
  assert.equal(model.satelliteLibraryLayer("SMAP_L4_Analyzed_Root_Zone_Soil_Moisture"), undefined);
  for (const l of model.SATELLITE_LIBRARY_LAYERS) {
    assert.ok(l.title && l.cadence && l.sampling && l.limitation);
    assert.match(l.metadataUrl, /^https:\/\/gibs\.earthdata\.nasa\.gov\/layer-metadata\//);
    assert.match(l.matrixSet, new RegExp(`Level${l.maxZoom}$`));
  }
  assert.ok(model.SATELLITE_DISCOVERY_SOURCES.every(s => /pending/.test(s.status)));
  assert.equal(model.SATELLITE_LIBRARY_LAYERS.filter(l => l.archive).length, 2);
});

test("every captured provider layer yields a bounded explicit date list with its own identity", () => {
  for (const l of model.SATELLITE_LIBRARY_LAYERS) {
    let available;
    try { available = server.parseSatelliteAvailability(fixture, l, NOW); }
    catch (error) { error.message = `${l.id}: ${error.message}`; throw error; }
    assert.equal(model.isSatelliteAvailability(available, l.id), true, l.id);
    assert.ok(available.times.length <= 64);
    assert.ok(available.times.every(t => t <= NOW));
    assert.match(available.note, /coverage may be cloudy, incomplete or unavailable/);
  }
});

test("daily availability preserves gaps, omits future dates and retains leap days", () => {
  const xml = xmlFor(layer, ["2024-02-28/2024-03-01/P1D", "2026-12-05/2026-12-05/P1D", "2026-12-07/2026-12-09/P1D"]);
  const a = server.parseSatelliteAvailability(xml, layer, NOW);
  assert.deepEqual(a.times, ["2024-02-28T00:00:00.000Z","2024-02-29T00:00:00.000Z","2024-03-01T00:00:00.000Z","2026-12-05T00:00:00.000Z","2026-12-07T00:00:00.000Z"]);
  assert.equal(model.satelliteDefaultTime(layer,a.times,Date.parse(NOW)), "2026-12-05T00:00:00.000Z");
  assert.equal(model.isSatelliteAvailability({...a,times:[...a.times].reverse()},layer.id),false);
  assert.equal(model.isSatelliteAvailability({...a,checkedAt:"2026-12-07"},layer.id),false,"the catalog check is an exact instant, not a data day");
  assert.equal(model.isSatelliteAvailability({...a,checkedAt:"2026-12-06T00:00:00.000Z"},layer.id),false,"catalog observations cannot postdate their verification time");
});

test("subdaily scans and composite intervals are not expanded into invented daily observations", () => {
  const goes = model.satelliteLibraryLayer("GOES-East_ABI_Dust");
  const scans = server.parseSatelliteAvailability(xmlFor(goes,["2026-12-07T16:00:00Z/2026-12-07T17:10:00Z/PT10M"]),goes,NOW);
  assert.equal(scans.times.length,7);
  assert.equal(scans.latestTime,NOW);
  const ndvi=model.satelliteLibraryLayer("VIIRS_NOAA20_L3_NDVI_16Day");
  const composite=server.parseSatelliteAvailability(xmlFor(ndvi,["2026-10-01/2026-11-17/P8D"]),ndvi,NOW);
  assert.equal(composite.times.length,6);
  assert.equal(composite.times.at(-1),"2026-11-10T00:00:00.000Z");
  assert.match(model.satelliteTimeLabel(ndvi,composite.latestTime),/composite date/);
});

test("calendar periods keep month/year boundaries and historical products remain historical", () => {
  const grace=model.satelliteLibraryLayer("GRACE_Tellus_Liquid_Water_Equivalent_Thickness_Mascon_CRI");
  const a=server.parseSatelliteAvailability(xmlFor(grace,["2021-12-01/2022-03-01/P1M"]),grace,NOW);
  assert.deepEqual(a.times.map(t=>t.slice(0,10)),["2021-12-01","2022-01-01","2022-02-01","2022-03-01"]);
  const night=model.satelliteLibraryLayer("VIIRS_Black_Marble");
  const n=server.parseSatelliteAvailability(xmlFor(night,["2012-01-01/2012-01-01/P1Y","2016-01-01/2016-01-01/P1Y"]),night,NOW);
  assert.deepEqual(n.times.map(t=>t.slice(0,4)),["2012","2016"]);
  assert.match(model.satelliteTimeLabel(night,n.latestTime),/annual period/);
  const broken=xmlFor(grace,["2020-01-20/2020-01-10/P1M","2020-02-01/2022-12-01/P1M"]).replace("<Dimension>","<Dimension><Default>2022-07-01</Default>");
  const bounded=server.parseSatelliteAvailability(broken,grace,NOW);
  assert.equal(bounded.latestTime,"2022-07-01T00:00:00.000Z");
  assert.match(bounded.note,/Partial catalog: 1 invalid/);
});

test("malformed catalogs, impossible dates, zero intervals, and schema drift fail closed", () => {
  for (const values of [["2026-02-30/2026-03-02/P1D"],["2026-12-01/2026-12-07/P0D"],["2026-12-01/2026-12-07/latest"],["2026-12-07/2026-12-01/P1D"]]) {
    assert.throws(()=>server.parseSatelliteAvailability(xmlFor(layer,values),layer,NOW));
  }
  for (const xml of ["<Capabilities />", "<!DOCTYPE test>"+fixture, fixture.replaceAll(layer.matrixSet,"wrong-grid"), fixture.replaceAll("image/jpeg","image/png")]) {
    assert.throws(()=>server.parseSatelliteAvailability(xml,layer,NOW));
  }
  for (const invalid of ["2026-02-30","2026-01-01T25:00:00Z","today","2026-01-01T00:00:00+01:00"]) assert.equal(model.canonicalSatelliteTime(invalid),null);
});

test("request allowlist rejects URLs, duplicates, unknown arguments, bad times and zooms before fetch", () => {
  const base=`https://kfm.test/api/satellite-library/tile?layer=${layer.id}&time=2026-12-06T00%3A00%3A00.000Z&z=6&x=14&y=24`;
  assert.equal(server.satelliteTileRequest(base).layer.id,layer.id);
  for (const url of [base+"&url=https://example.test",base+"&layer="+layer.id,base.replace(layer.id,"__proto__"),base.replace("z=6","z=20"),base.replace("x=14","x=999"),base.replace("y=24","y=-1"),base.replace("2026-12-06T00%3A00%3A00.000Z","latest")]) assert.throws(()=>server.satelliteTileRequest(url));
  const url=server.satelliteProviderTileUrl(layer,"2026-12-06T00:00:00.000Z",6,14,24);
  assert.match(url,/\/2026-12-06\/GoogleMapsCompatible_Level9\/6\/24\/14\.jpeg$/);
  assert.throws(()=>model.satelliteTilePath("https://example.test","2026-12-06T00:00:00.000Z"));
});

// A small valid image fixture, generated here without a renderer dependency.
function png256() {
  const crc32 = data => { let c=0xffffffff;for(const b of data){c^=b;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;}return (c^0xffffffff)>>>0; };
  const chunk=(name,data)=>{const type=Buffer.from(name),size=Buffer.alloc(4),crc=Buffer.alloc(4);size.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([type,data])));return Buffer.concat([size,type,data,crc]);};
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(256,0);ihdr.writeUInt32BE(256,4);ihdr[8]=8;ihdr[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",ihdr),chunk("IDAT",deflateSync(Buffer.alloc(256*(256*4+1)))),chunk("IEND",Buffer.alloc(0))]);
}

test("tile proxy accepts only the selected provider identity and exact date; no snapped or undated fallback", async () => {
  const instance=await newServer(),original=globalThis.fetch;
  const spec=model.satelliteLibraryLayer("VIIRS_NOAA20_NDVI_8Day");
  const time="2026-12-06T00:00:00.000Z";let actual=time;let actualLayer=spec.id+"_v2.0_NRT";let requests=0;
  globalThis.fetch=async(url,options)=>{
    requests++;assert.equal(options.redirect,"manual");assert.ok(options.signal);
    if(url===instance.SATELLITE_CAPABILITIES_URL)return new Response(xmlFor(spec,["2026-12-06/2026-12-06/P1D"]),{headers:{"Content-Type":"application/xml"}});
    assert.match(url,/VIIRS_NOAA20_NDVI_8Day\/default\/2026-12-06\//);
    return new Response(png256(),{headers:{"Content-Type":"image/png",...(actual?{"Layer-Time-Actual":actual}:{}),"Layer-Identifier-Actual":actualLayer}});
  };
  try {
    const req={layer:spec,time,z:6,x:14,y:24};
    const tile=await instance.satelliteTile(req);assert.equal(tile.actualTime,time);assert.equal(tile.bytes.length>100,true);
    actual="2026-12-05T00:00:00Z";await assert.rejects(instance.satelliteTile(req),/no other observation/);
    actual=null;await assert.rejects(instance.satelliteTile(req),/no other observation/);
    actual=time;actualLayer="Another_Layer";await assert.rejects(instance.satelliteTile(req),/no other observation/);
    const before=requests;await assert.rejects(instance.satelliteTile({...req,time:"2026-12-05T00:00:00.000Z"}),/not in the checked/);assert.equal(requests,before);
  } finally {globalThis.fetch=original;}
});

test("shared capabilities request is cached and bounded failures can be retried", async () => {
  const instance=await newServer(),original=globalThis.fetch;let calls=0;
  globalThis.fetch=async()=>{calls++;return calls===1?new Response("<Capabilities/>",{headers:{"Content-Type":"text/html"}}):new Response(fixture,{headers:{"Content-Type":"application/xml"}});};
  try {
    await assert.rejects(instance.satelliteAvailability(layer));
    const [a,b]=await Promise.all([instance.satelliteAvailability(layer),instance.satelliteAvailability(model.SATELLITE_LIBRARY_LAYERS[0])]);
    assert.ok(a.times.length&&b.times.length);assert.equal(calls,2);
    await instance.satelliteAvailability(layer);assert.equal(calls,2);
  } finally {globalThis.fetch=original;}
});

test("manual checks share one renewal, retain real check times and respect the one-minute interval", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(NOW) });
  const instance = await newServer(), original = globalThis.fetch;
  let calls = 0, release;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 2) await new Promise(resolve => { release = resolve; });
    return new Response(xmlFor(layer, [calls === 1 ? "2026-12-05" : "2026-12-06"]), { headers: { "Content-Type": "application/xml" } });
  };
  try {
    const first = await instance.satelliteAvailability(layer);
    t.mock.timers.tick(59_999);
    const recent = await instance.satelliteAvailability(layer, true);
    assert.equal(calls, 1); assert.equal(recent.checkedAt, first.checkedAt);
    t.mock.timers.tick(1);
    const a = instance.satelliteAvailability(layer, true), b = instance.satelliteAvailability(layer, true);
    assert.equal(calls, 2);
    release();
    const [renewed, shared] = await Promise.all([a, b]);
    assert.equal(renewed.checkedAt, new Date().toISOString());
    assert.equal(shared.checkedAt, renewed.checkedAt);
    assert.equal(renewed.latestTime, "2026-12-06T00:00:00.000Z");
    t.mock.timers.tick(1);
    await instance.satelliteAvailability(layer, true); assert.equal(calls, 2);
    t.mock.timers.tick(599_999);
    await instance.satelliteAvailability(layer); assert.equal(calls, 3, "ordinary reads renew after ten minutes");
  } finally { globalThis.fetch = original; t.mock.timers.reset(); }
});

test("a failed manual renewal cannot advance the check time or trigger repeated immediate renewals", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(NOW) });
  const instance = await newServer(), original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => ++calls === 2 ? new Response("unavailable", { status: 503 })
    : new Response(xmlFor(layer, ["2026-12-06"]), { headers: { "Content-Type": "application/xml" } });
  try {
    const first = await instance.satelliteAvailability(layer);
    t.mock.timers.tick(60_000);
    await assert.rejects(instance.satelliteAvailability(layer, true), /unavailable/);
    const retained = await instance.satelliteAvailability(layer, true);
    assert.equal(retained.checkedAt, first.checkedAt); assert.equal(calls, 2);
    t.mock.timers.tick(60_000);
    const recovered = await instance.satelliteAvailability(layer, true);
    assert.equal(calls, 3); assert.equal(recovered.checkedAt, new Date().toISOString());
  } finally { globalThis.fetch = original; t.mock.timers.reset(); }
});

test("availability refresh accepts only its fixed flag and prevents intermediary caching of manual checks", async () => {
  const instance = await newServer(); let calls = 0, requestedRefresh;
  const route = await compile("api/satellite-library/availability/route", { "next/server": { NextResponse: { json: (v, o) => Response.json(v, o) } },
    "../../../satellite-library-server": { ...instance, satelliteAvailability: async (_layer, refresh) => {
      calls++; requestedRefresh = refresh; return instance.parseSatelliteAvailability(fixture, layer, NOW);
    } } });
  const url = "https://kfm.test" + model.satelliteAvailabilityPath(layer.id, true);
  assert.match(url, /&refresh=1$/);
  for (const invalid of [url.replace("refresh=1", "refresh=0"), url.replace("refresh=1", "refresh=true"), url + "&refresh=1", url + "&url=https://example.test"]) {
    assert.equal((await route.GET(new Request(invalid))).status, 400);
  }
  assert.equal(calls, 0);
  const checked = await route.GET(new Request(url));
  assert.equal(checked.status, 200); assert.equal(requestedRefresh, true);
  assert.equal(checked.headers.get("cache-control"), "no-store");
  assert.equal((await checked.json()).checkedAt, NOW);
});

test("oversized upstream catalog and non-image bytes never reach a map response", async () => {
  const instance=await newServer(),original=globalThis.fetch;
  globalThis.fetch=async()=>new Response("oversized",{headers:{"Content-Type":"application/xml","Content-Length":String(9*1024*1024)}});
  try {await assert.rejects(instance.satelliteAvailability(layer),/byte limit/);}finally{globalThis.fetch=original;}
  const png=model.satelliteLibraryLayer("VIIRS_NOAA20_NDVI_8Day");
  assert.throws(()=>server.validateSatelliteTile(new TextEncoder().encode("<svg>bad</svg>"),png));
  const wrong=png256();wrong.writeUInt32BE(512,16);assert.throws(()=>server.validateSatelliteTile(wrong,png));
});

test("API failures keep explicit status, no-store and nosniff; unknown layers cause no outbound call", async () => {
  const instance=await newServer();let calls=0;
  const route=await compile("api/satellite-library/availability/route",{"next/server":{NextResponse:{json:(v,o)=>Response.json(v,o)}},"../../../satellite-library-server":{...instance,satelliteAvailability:async()=>{calls++;throw new Error("private detail");}}});
  const bad=await route.GET(new Request("https://kfm.test/api/satellite-library/availability?layer=unknown"));assert.equal(bad.status,400);assert.equal(calls,0);
  const failed=await route.GET(new Request("https://kfm.test"+model.satelliteAvailabilityPath(layer.id)));assert.equal(failed.status,502);assert.equal(failed.headers.get("cache-control"),"no-store");assert.equal(failed.headers.get("x-content-type-options"),"nosniff");assert.doesNotMatch((await failed.json()).message,/private detail/);
});
