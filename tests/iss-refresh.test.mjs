import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { devState, parseOrbit, refresh, watch } from "../scripts/iss-refresh.mjs";

const record = {
  EPOCH:"2026-01-01T00:00:00.000000", NORAD_CAT_ID:25544, OBJECT_ID:"1998-067A",
  CLASSIFICATION_TYPE:"U", EPHEMERIS_TYPE:0, MEAN_MOTION:15.5, ECCENTRICITY:0.001,
  INCLINATION:51.6, RA_OF_ASC_NODE:30, ARG_OF_PERICENTER:40, MEAN_ANOMALY:10,
  BSTAR:0, MEAN_MOTION_DOT:0, MEAN_MOTION_DDOT:0,
};
const now = Date.UTC(2026,0,1);
const bytes = patch => Buffer.from(JSON.stringify([{...record,...patch}]));

test("GP identity and freshness are mandatory",()=>{
  assert.deepEqual(parseOrbit(bytes(),now),record);
  for (const patch of [{NORAD_CAT_ID:1},{OBJECT_ID:"other"},{EPOCH:"2026-02-30T00:00:00.000000"},
    {ECCENTRICITY:-1},{INCLINATION:"51.6"},{MEAN_MOTION:null},{BSTAR:undefined}])
    assert.throws(()=>parseOrbit(bytes(patch),now));
  for (const offset of [-1,48*3600000+1]) assert.throws(()=>parseOrbit(bytes(),now+offset));
  for (const raw of ["[]","{}","[{},{}]","<html>",Buffer.alloc(16385)]) assert.throws(()=>parseOrbit(raw,now));
});

test("defer early attempts and retain the previous candidate on input failure",async t=>{
  const root=await mkdtemp(join(tmpdir(),"iss-test-"));
  t.after(()=>rm(root,{recursive:true}));
  await writeFile(join(root,"attempt"),String(now));
  await writeFile(join(root,"latest.json"),"previous");
  await writeFile(join(root,"places.json"),"{}");
  const get=()=>assert.fail("network reached");
  assert.equal(await refresh(root,get,now+1),"deferred");
  await assert.rejects(refresh(root,get,now+21600000),/observer/);
  assert.equal(await readFile(join(root,"latest.json"),"utf8"),"previous");
});

test("watch waits six hours after success and stops on error",async()=>{
  let calls=0;
  await assert.rejects(watch(async()=>{if (++calls===2) throw Error("offline");return "deferred"},
    async ms=>assert.equal(ms,21600000)),/offline/);
  assert.equal(calls,2);
});

test("Dev CLI requires the actual DATA14TB volume before any staging",async()=>{
  const directory=process.cwd();
  assert.equal(await devState(directory,()=>"DATA14TB"),directory);
  await assert.rejects(devState(directory,()=>"SSD"),/DATA14TB/);
  await assert.rejects(devState(directory,()=>""),/DATA14TB/);
  await assert.rejects(devState("DATA14TB",()=>"DATA14TB"),/absolute/);
});
