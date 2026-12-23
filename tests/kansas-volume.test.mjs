import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { gzipSync } from "node:zlib";

async function moduleUrl(name, imports = {}) {
  let src = await readFile(new URL("../app/observatory/"+name+".ts", import.meta.url), "utf8");
  for (const [key, url] of Object.entries(imports)) src = src.replace("./"+key+".ts",url);
  return "data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(src)).toString("base64");
}
const bz = await moduleUrl("radar-bzip");
const {radarInflater} = await import(bz);
const {cases, overlaps, readKansas} = await import(await moduleUrl("kansas-volume", {
  "radar-bzip": bz, "level-two":await moduleUrl("level-two")
}));
const sites = [["KICT",37.654,-97.443],["KDDC",37.761,-99.969],["KGLD",39.367,-101.7],["KTWX",38.997,-96.232]]
  .map(([site,lat,lon])=>({site,lat,lon}));

// Two fictional rays, two sweeps. No observed radar bytes.
function fixture(s, epoch) {
  const bytes = Buffer.alloc(24 + 2 * 116);
  bytes.write("AR2V0006.001");
  bytes.writeUInt32BE(Math.floor(epoch/86400000)+1,12);
  bytes.writeUInt32BE(epoch%86400000,16);
  bytes.write(s.site,20);
  for(let i=0;i<2;i++){
    const r=24+i*116+28, t=epoch+i*1000;
    bytes.writeUInt16BE(52,r-16);
    bytes[r-13]=31;
    bytes.write(s.site,r);
    bytes.writeUInt32BE(t%86400000,r+4);
    bytes.writeUInt16BE(Math.floor(t/86400000)+1,r+8);
    bytes.writeFloatBE(90,r+12);
    bytes[r+21]=i?4:3;
    bytes[r+22]=i+1;
    bytes.writeFloatBE(i+.5,r+24);
    bytes.writeUInt16BE(2,r+30);
    bytes.writeUInt32BE(40,r+32);
    bytes.writeUInt32BE(56,r+36);
    bytes.write("RVOL",r+40);
    bytes.writeFloatBE(s.lat,r+48);
    bytes.writeFloatBE(s.lon,r+52);
    const b=r+56;
    bytes.write("DREF",b);
    bytes.writeUInt16BE(4,b+8);
    bytes.writeInt16BE(1000,b+10);
    bytes.writeInt16BE(250,b+12);
    bytes[b+19]=8;
    bytes.writeFloatBE(2,b+20);
    bytes.writeFloatBE(66,b+24);
    bytes.set([0,1,105,146],b+28);
  }
  return bytes;
}
const decode=(b,s,w)=>readKansas(new Blob([b]),s,w,new AbortController().signal);
for(const s of sites) test(s.site+" local volume and historical window",async()=>{
  const w=cases.find(x=>x.site===s.site), first=Date.parse(w.from);
  const b=fixture(s,first);
  for(const input of [b,gzipSync(b)]){
    const result=await decode(input,s,w);
    assert.equal(result.site,s.site);
    assert.equal(result.start,first);
    assert.equal(result.elapsed,1000);
    assert.deepEqual(result.elevations,[.5,1.5]);
    assert.equal(result.gates.length,12);
    assert.equal(result.gates[3],40);
    assert.equal(result.gates[11],1000);
    assert.equal(result.fingerprint.length,64);
  }
  await assert.rejects(decode(fixture(s,Date.parse(w.to)),s,w),/outside/);
});
test("UTC midnight, wrong station, invalid pointers and unfinished scans",async()=>{
  const s=sites[1], w=cases[1], first=Date.parse("2016-05-24T23:59:59Z");
  const b=fixture(s,first);
  assert.equal((await decode(b,s,w)).elapsed,1000);
  assert.equal(overlaps(w,"KICT",first,first+1000),false);
  await assert.rejects(decode(b,sites[0],w),/station/);
  await assert.rejects(decode(b.subarray(0,140),s,w),/Incomplete/);
  const corrupt=Buffer.from(b);
  corrupt.writeUInt32BE(900,52+36);
  await assert.rejects(decode(corrupt,s,w),/Incomplete/);
  b.writeFloatBE(0,52+48);
  await assert.rejects(decode(b,s,w),/Incomplete/);
});
test("bzip2 exact output, checksum, size and truncation",()=>{
  const inflate=radarInflater(), src=Buffer.from("QlpoOTFBWSZTWTpTyJsAD5+WACAACCgEACAAUGaATVRjapBlUg2qQZVINqkHC7kinChIHSnkTYA=","base64");
  const out=Buffer.alloc(10000);
  assert.equal(inflate(src,out),10000);
  assert.equal(out.toString(),"KICT!".repeat(2000));
  assert.throws(()=>inflate(src,out.subarray(0,9999)));
  assert.throws(()=>inflate(src.subarray(0,-1),out));
  src[10]^=1;
  assert.throws(()=>inflate(src,out));
});

test("opt-in local historical volumes match reviewed bytes and scan summaries", async () => {
  const samples = JSON.parse(await readFile(new URL("../app/observatory/storm-samples.json", import.meta.url), "utf8"));
  for (const sample of samples) {
    const site = sites.find(s => sample.url.includes("/"+s.site+"/"));
    const study = cases.find(c => c.site === site.site);
    assert.ok(overlaps(study, site.site, Date.parse(sample.start), Date.parse(sample.start)+sample.elapsed));
    if (!process.env.KFM_RADAR_SAMPLE_DIR) continue;
    const file = new Blob([await readFile(process.env.KFM_RADAR_SAMPLE_DIR+"/"+sample.url.split("/").at(-1))]);
    const v = await readKansas(file, site, study, new AbortController().signal, samples, sample.sha);
    assert.deepEqual([v.fingerprint, new Date(v.start).toISOString(), v.elapsed, v.elevations.length, v.gates.length/6],
      [sample.sha, sample.start, sample.elapsed, sample.sweeps, sample.gates]);
  }
});

test("only Topeka retains reflectivity beyond 80 km through 120 km inclusive", async () => {
  for (const s of sites) {
    const w = cases.find(c => c.site === s.site);
    const bytes = fixture(s, Date.parse(w.from));
    for (const ray of [52, 168]) {
      const block = ray + 56;
      bytes.writeInt16BE(30000, block + 10);
      bytes.writeInt16BE(30000, block + 12);
      bytes.set([146,0,146,146],block + 28);
    }
    const result = await decode(bytes,s,w);
    assert.equal(result.gates.length / 6, s.site === "KTWX" ? 6 : 2);
    for (const ray of [52, 168]) bytes.writeInt16BE(30001, ray + 56 + 10);
    assert.equal((await decode(bytes,s,w)).gates.length / 6, s.site === "KTWX" ? 4 : 2);
  }
});
