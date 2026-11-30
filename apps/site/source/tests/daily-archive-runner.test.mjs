import assert from "node:assert/strict";
import test from "node:test";
import { captureDaily, checkDailyArchive } from "../scripts/capture-daily-archive.mjs";

const origin = "http://127.0.0.1:4173", worker = "w".repeat(43);
const day = "2026-11-29", earlier = "2026-11-28";
const storage = { paused: false, used: 100, budget: 2_000_000_000 };
const id = index => `00000000-0000-4000-8000-${String(index + 1).padStart(12,"0")}`;
function transport({ acknowledgement = value => value, status = value => value, dayFor = () => day, statusFor = () => "ready", responseStatus = 200 } = {}) {
  const rows = [], calls = []; let count = 0, reads = 0;
  const request = async (url, options) => {
    const query = new URL(url).searchParams; calls.push({ url, options });
    if (options.method === "POST") {
      const row = { id: id(count++), feed: query.get("feed"), day: dayFor(count - 1), status: statusFor(count - 1) };
      rows.push(row);
      return Response.json(acknowledgement({ ...row, outcome: "captured" }, count - 1), { status: responseStatus });
    }
    const requested = query.get("day") ?? day;
    const body = { day: requested, storage, entries: rows.filter(row => row.day === requested).map(({ id, status }) => ({ id, status })) };
    return Response.json(status(body, reads++, requested));
  };
  return { request, calls, rows };
}
const run = options => { const fixture = transport(options); return { ...fixture, result: captureDaily(origin, null, fixture.request, worker) }; };

test("runner accepts distinct feed receipts, empty captures and idempotent acknowledgements only after readback", async () => {
  const fixture = run({ statusFor: index => index === 2 ? "empty" : "ready", acknowledgement(value, index) {
    if (index === 1) return { ...value, outcome: "already-captured", status: undefined };
    return value;
  } });
  const result = await fixture.result;
  assert.equal(result.outcome, "complete"); assert.equal(result.results.length, 9);
  assert.equal(new Set(result.results.map(row => row.id)).size, 9);
  assert.equal(result.results[2].captureStatus,"empty");
  for (const call of fixture.calls) { assert.equal(call.options.redirect,"error"); assert.equal(call.options.headers.Authorization,`Bearer ${worker}`); }
});

test("runner rejects malformed initial status before starting any capture", async () => {
  for (const damage of [
    value => ({ ...value, day: "2026-02-30" }),
    value => ({ ...value, entries: [null] }),
    value => ({ ...value, entries: [{ id: id(0), status: "invented" }] }),
    value => ({ ...value, entries: [{ id: id(0), status: "ready" },{ id: id(0), status: "empty" }] }),
    value => ({ ...value, storage: { ...storage, used: -1 } }),
    value => ({ ...value, storage: { ...storage, budget: "unlimited" } }),
  ]) {
    const fixture = run({ status: damage });
    await assert.rejects(fixture.result, { message: "ARCHIVE_STATUS_INVALID" });
    assert.equal(fixture.calls.some(call => call.options.method === "POST"), false);
  }
});

test("runner rejects malformed and mismatched successful capture acknowledgements without replaying writes", async () => {
  for (const damage of [
    () => null,
    () => [],
    value => ({ ...value, id: undefined }),
    value => ({ ...value, feed: "unrequested-feed" }),
    value => ({ ...value, day: "2026-02-30" }),
    value => ({ ...value, outcome: "invented" }),
    value => ({ ...value, status: undefined }),
    value => ({ ...value, status: "running" }),
  ]) {
    const fixture = run({ acknowledgement: (value,index) => index === 0 ? damage(value) : value });
    const result = await fixture.result;
    assert.equal(result.outcome, "incomplete"); assert.equal(result.results[0].ok, false);
    assert.equal(result.results[0].error, "INVALID_CAPTURE_RECEIPT");
    assert.equal(fixture.calls.filter(call => call.options.method === "POST").length, 9, "each source gets one capture request, never an automatic replay");
  }
});

test("one capture ID cannot satisfy acknowledgements for nine different feeds", async () => {
  const fixture = run({ acknowledgement: value => ({ ...value, id: id(0) }) });
  const result = await fixture.result;
  assert.equal(result.outcome, "incomplete"); assert.ok(result.results.every(row => !row.ok));
  assert.equal(fixture.calls.filter(call => call.options.method === "POST").length, 9);
});

test("malformed final status produces a bounded readback failure rather than completion or raw parser errors", async () => {
  for (const damage of [
    value => ({ ...value, day: "2026-02-30" }),
    value => ({ ...value, entries: null }),
    value => ({ ...value, entries: [null] }),
    value => ({ ...value, entries: [...value.entries,value.entries[0]] }),
  ]) {
    const fixture = run({ status: (value,index) => index === 0 ? value : damage(value) });
    await assert.rejects(fixture.result, { message: "ARCHIVE_READBACK_INVALID" });
  }
});

test("cross-midnight receipt readback must echo the exact requested day", async () => {
  const fixture = run({ dayFor: index => index === 0 ? earlier : day, status(value,_index,requested) { return requested === earlier ? { ...value, day } : value; } });
  await assert.rejects(fixture.result, { message: "ARCHIVE_DAY_READBACK_INVALID" });
  assert.ok(fixture.calls.some(call => new URL(call.url).searchParams.get("day") === earlier));
});

test("an ID seen on another day cannot satisfy the capture day's readback", async () => {
  const fixture = run({ dayFor: index => index === 0 ? earlier : day, status(value,index,requested) {
    if (index === 1) return { ...value, entries: [...value.entries,{ id: id(0), status: "ready" }] };
    return requested === earlier ? { ...value, entries: [] } : value;
  } });
  const result = await fixture.result;
  assert.equal(result.outcome,"incomplete"); assert.equal(result.results[0].ok,false);
  assert.equal(result.results[0].error,"CAPTURE_NOT_IN_DAY_READBACK");
});

test("capture status contradictions cannot upgrade an acknowledged partial capture into complete coverage", async () => {
  const fixture = run({ acknowledgement: (value,index) => index === 0 ? { ...value, status:"partial" } : value });
  const result = await fixture.result;
  assert.equal(result.outcome,"incomplete"); assert.equal(result.results[0].ok,false);
  assert.equal(result.results[0].error,"CAPTURE_STATUS_READBACK_MISMATCH");
});

test("HTTP capture failures expose bounded codes instead of arbitrary response content", async () => {
  const fixture = run({ responseStatus:503, acknowledgement: () => ({ error:{private:"do not log this payload"} }) });
  const result = await fixture.result;
  assert.equal(result.outcome,"incomplete"); assert.ok(result.results.every(row=>row.error==="CAPTURE_HTTP_503"));
  assert.doesNotMatch(JSON.stringify(result),/private|do not log/);
});

test("local readiness rejects invalid UTC days without exposing status payloads", async () => {
  await assert.rejects(checkDailyArchive(origin, async()=>Response.json({day:"2026-02-30",storage,entries:[]}),worker),{message:"ARCHIVE_STATUS_INVALID"});
});


test("verified partial receipts remain incomplete while valid cross-day captures can complete", async () => {
 const partial=await run({statusFor:index=>index===0?"partial":"ready"}).result;
 assert.equal(partial.outcome,"incomplete");assert.ok(partial.results.every(row=>row.ok));assert.equal(partial.results[0].captureStatus,"partial");
 const overnight=await run({dayFor:index=>index===0?earlier:day}).result;
 assert.equal(overnight.outcome,"complete");assert.ok(overnight.results.every(row=>row.ok));
});


test("run summaries contain only documented storage fields even if status has extra content", async () => {
 const fixture=run({status:value=>({...value,private:"extra root field",storage:{...value.storage,private:"do not log"}})});
 const result=await fixture.result;assert.equal(result.outcome,"complete");assert.deepEqual(result.storage,storage);
 assert.doesNotMatch(JSON.stringify(result),/private|do not log|extra root/);
});
