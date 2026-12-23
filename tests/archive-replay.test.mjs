import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { createHash } from "node:crypto";

const read = path => readFile(new URL("../app/" + path, import.meta.url), "utf8");
const url = text => "data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(text)).toString("base64");
const obs = file => read("observatory/" + file + ".ts");
const rows = JSON.parse(await read("observatory/storm-samples.json"));
const radar = url((await obs("kansas-volume"))
  .replace("./level-two.ts", url(await obs("level-two")))
  .replace("./radar-bzip.ts", url(await obs("radar-bzip"))));
const { cases } = await import(radar);
const { ArchiveMissing, eligibleScans, retrieveScan } = await import(url((await obs("archive-replay")).replace("./kansas-volume.ts", radar)));
const fixture = new Uint8Array([1, 3, 5, 7]);
const sha = createHash("sha256").update(fixture).digest("hex");
const manifest = [...rows, {...rows[0], bytes:fixture.length, sha}];
const route = (await read("api/event-atlas/radar-volume/route.ts"))
  .replace('import samples from "../../../observatory/storm-samples.json";', "const samples = " + JSON.stringify(manifest) + ";")
  .replace("../upstream", url(await read("api/event-atlas/upstream.ts")));
const { GET } = await import(url(route));
const request = query => new Request("https://example.org/api/event-atlas/radar-volume?" + query);

test("only matching station windows yield scans, in UTC order", () => {
  const selected = cases.flatMap(w => {
    const scans = eligibleScans([...rows].reverse(),w.site,w);
    assert.ok(scans.length >= 3);
    assert.deepEqual(scans.map(r=>r.start),scans.map(r=>r.start).sort());
    assert.equal(eligibleScans(rows,w.site).length,0);
    assert.equal(eligibleScans(rows,w.site,{...w,from:"2020-01-01T00:00Z",to:"2020-01-02T00:00Z"}).length,0);
    return scans;
  });
  assert.equal(new Set(selected).size,rows.length);
  assert.equal(eligibleScans(rows,"KICT",cases[1]).length,0);
});

test("route rejects unknown or extra parameters without upstream requests",async t=>{
  const spy=t.mock.method(globalThis,"fetch",async()=>new Response(null,{status:502}));
  for(const q of ["","sha=unknown","sha="+sha+"&extra=1","sha="+sha+"&sha="+sha]){
    assert.equal((await GET(request(q))).status,404);
  }
  assert.equal(spy.mock.callCount(),0);
});

test("fixed origin, digest check, no partial or redirected bytes",async t=>{
  const run=()=>GET(request("sha="+sha));
  let next=new Response(fixture);
  t.mock.method(globalThis,"fetch",async (target,opts)=>{
    assert.equal(target.href,rows[0].url);
    assert.equal(opts.redirect,"manual");
    return next;
  });
  const response=await run();
  assert.equal(response.status,200);
  assert.match(response.headers.get("cache-control"),/no-store/);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()),fixture);
  for(const bad of [new Response(new Uint8Array(1)),new Response(new Uint8Array(4)),new Response(new Uint8Array(5)),Response.redirect("https://example.org/")]){
    next=bad;
    const rejected=await run();
    assert.equal(rejected.status,502);
    assert.equal(rejected.body,null);
  }
});

test("client stops on corrupt or oversized content before decoding",async t=>{
  const station={site:"KDDC",lat:37.761,lon:-99.969};
  const row={...rows[0],sha,bytes:52};
  let length=52;
  t.mock.method(globalThis,"fetch",async (path,opts)=>{
    assert.equal(path,"/api/event-atlas/radar-volume?sha="+sha);
    assert.equal(opts.credentials,"omit");
    return new Response(new Uint8Array(length),{headers:{"Content-Type":"application/octet-stream"}});
  });
  const run=()=>retrieveScan(row,station,cases[1],new AbortController().signal,()=>{});
  await assert.rejects(run(),/digest mismatch/);
  length=51;
  await assert.rejects(run(),/Incomplete transfer/);
  length=53;
  await assert.rejects(run(),RangeError);
});

test("Lawrence–Linwood scans bracket both county reports through UTC midnight", () => {
  const scans = eligibleScans(rows, "KTWX", cases.find(c => c.site === "KTWX"));
  assert.equal(scans.length, 10);
  const end = row => Date.parse(row.start) + row.elapsed;
  for (const time of ["2019-05-28T23:05Z", "2019-05-28T23:32Z", "2019-05-29T00:00Z"]) {
    assert.ok(scans.some(s => Date.parse(s.start) <= Date.parse(time) && end(s) >= Date.parse(time)));
  }
  for (let i = 1; i < scans.length; i++) {
    const gap = Date.parse(scans[i].start) - end(scans[i - 1]);
    assert.ok(gap > 0 && gap < 15000);
  }
});

test("a hosted HTML 404 stops playback without trying another origin", async t => {
  const scan = rows.find(s => s.url.includes("/KTWX/"));
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    new Response("<html>missing</html>", {status:404, headers:{"Content-Type":"text/html"}}));
  await assert.rejects(retrieveScan(scan, {site:"KTWX"}, cases.find(c => c.site === "KTWX"),
    new AbortController().signal, () => assert.fail("unexpected progress")), ArchiveMissing);
  assert.equal(fetch.mock.callCount(), 1);
});
