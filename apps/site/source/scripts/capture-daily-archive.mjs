#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { createHash } from "node:crypto";
/** Sequential, restart-safe daily runner. Hosted access stays in memory/stdin. */
import { pathToFileURL } from "node:url";
import { initializeArchiveAccess, readArchiveAccess } from "./archive-access.mjs";
const feeds = ["census-counties","usgs-streamflow","usgs-earthquakes","nws-alerts","noaa-hms-smoke","nasa-gibs-fire-points","nifc-fire-reports","raspberry-shake-stations","fema-disaster-declarations"];
const hostedOrigin = "https://kansas-frontier-matrix-explorer.blackbart-55.chatgpt.site";
const defaultLocalOrigin = "http://127.0.0.1:4173";
const localOrigin = /^http:\/\/127\.0\.0\.1:(?:[1-9][0-9]{3,4})$/;
// A separate archive capability reproducible by the existing cloud task from
// supported Sites service access, without saving a secret in its prompt/source.
export const hostedArchiveWorkerToken = token => createHash("sha256").update("kfm-daily-archive-worker/v1\0").update(token).digest("hex");

function archiveHeaders(workerToken, token = null) {
  if (typeof workerToken !== "string" || !/^[A-Za-z0-9_-]{43,128}$/.test(workerToken)) throw new Error("ARCHIVE_WORKER_ACCESS_REQUIRED");
  return { "X-KFM-Archive-Writer": "daily-v1", "Authorization": `Bearer ${workerToken}`, ...(token ? { "OAI-Sites-Authorization": `Bearer ${token}` } : {}) };
}

const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const archiveDay = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
const captureId = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
const terminal = ["ready", "empty", "partial"];
const statuses = ["running", ...terminal, "failed"];
const count = value => Number.isSafeInteger(value) && value >= 0;
function archiveStatus(value, expectedDay = null) {
  if (!record(value) || !archiveDay(value.day) || expectedDay !== null && value.day !== expectedDay ||
      !record(value.storage) || typeof value.storage.paused !== "boolean" || !count(value.storage.used) || !count(value.storage.budget) ||
      !Array.isArray(value.entries) || !value.entries.every(row => record(row) && captureId(row.id) && statuses.includes(row.status)) ||
      new Set(value.entries.map(row => row.id)).size !== value.entries.length) throw new Error("INVALID_STATUS");
  // Retain only the documented worker fields in the eventual run summary.
  return { day:value.day, storage:{ paused:value.storage.paused, used:value.storage.used, budget:value.storage.budget }, entries:value.entries.map(({id,status})=>({id,status})) };
}

async function readArchiveStatus(origin, headers, request, phase = "STATUS", day = null) {
  const code = `ARCHIVE_${phase}`;
  let response;
  try {
    response = await request(`${origin}/api/daily-archive?action=status${day === null ? "" : `&day=${day}`}`, { headers, redirect: "error", signal: AbortSignal.timeout(30000) });
  } catch {
    throw new Error(`${code}_REQUEST_FAILED`);
  }
  if (!response.ok) {
    await response.body?.cancel().catch(()=>{});
    if (phase === "STATUS" && origin !== hostedOrigin && [401, 403].includes(response.status)) throw new Error("ARCHIVE_WORKER_ACCESS_REJECTED");
    throw new Error(phase === "STATUS" ? `ARCHIVE_UNAVAILABLE_HTTP_${response.status}` : phase === "READBACK" ? `ARCHIVE_READBACK_HTTP_${response.status}` : "ARCHIVE_DAY_READBACK_FAILED");
  }
  try { return archiveStatus(await response.json(), day); }
  catch { throw new Error(`${code}_INVALID`); }
}

/** Confirm the running local archive accepts the worker credential without a capture. */
export async function checkDailyArchive(origin = defaultLocalOrigin, request = fetch, workerToken = null) {
  if (!localOrigin.test(origin)) throw new Error("UNSUPPORTED_ARCHIVE_ORIGIN");
  const status = await readArchiveStatus(origin, archiveHeaders(workerToken), request);
  return { outcome: status.storage.paused ? "paused" : "ready" };
}

export async function captureDaily(origin = defaultLocalOrigin, token = null, request = fetch, workerToken = null) {
  if (origin !== hostedOrigin && !localOrigin.test(origin)) throw new Error("UNSUPPORTED_ARCHIVE_ORIGIN");
  if (origin === hostedOrigin && !token) throw new Error("HOSTED_SERVICE_ACCESS_REQUIRED");
  if (origin !== hostedOrigin && token) throw new Error("DO_NOT_SEND_HOSTED_ACCESS_TO_LOCAL_RUNTIME");
  if (origin === hostedOrigin && workerToken === null && typeof token === "string") workerToken = hostedArchiveWorkerToken(token);
  const headers = archiveHeaders(workerToken, token);
  const results = [], acknowledged = new Map();
  // Read pause/budget first; failure cannot be mistaken for an empty archive.
  const before = await readArchiveStatus(origin, headers, request);
  if(before.storage.paused) return {outcome:"paused",results};
  for (const feed of feeds) {
    try {
      const response = await request(`${origin}/api/daily-archive?action=capture&feed=${feed}`, {method:"POST",headers,redirect:"error",signal:AbortSignal.timeout(180000)});
      if (!response.ok) { await response.body?.cancel().catch(()=>{}); results.push({feed,ok:false,status:response.status,error:`CAPTURE_HTTP_${response.status}`}); continue; }
      let value;
      try { value = await response.json(); } catch { throw new Error("INVALID_CAPTURE_RECEIPT"); }
      if (!record(value) || value.feed !== feed || !captureId(value.id) || !archiveDay(value.day) ||
          !["captured", "already-captured"].includes(value.outcome) ||
          (value.outcome === "captured" || value.status !== undefined) && !terminal.includes(value.status)) throw new Error("INVALID_CAPTURE_RECEIPT");
      const previous = acknowledged.get(value.id);
      if (previous) { previous.ok=false; previous.error="DUPLICATE_CAPTURE_RECEIPT"; throw new Error("DUPLICATE_CAPTURE_RECEIPT"); }
      const result = {feed,ok:true,status:response.status,outcome:value.outcome,id:value.id,day:value.day,captureStatus:value.status};
      acknowledged.set(value.id,result); results.push(result);
    } catch(error) { results.push({feed,ok:false,error:["INVALID_CAPTURE_RECEIPT","DUPLICATE_CAPTURE_RECEIPT"].includes(error?.message)?error.message:"CAPTURE_REQUEST_FAILED_OR_TIMED_OUT"}); }
  }
  const catalog = await readArchiveStatus(origin,headers,request,"READBACK");
  const verified = rows => new Map(rows.filter(row=>terminal.includes(row.status)).map(row=>[row.id,row]));
  const days = new Map([[catalog.day,verified(catalog.entries)]]);
  // A slow run may span midnight. Keep each readback bound to its exact day.
  for (const day of new Set(results.filter(result=>result.ok&&result.day!==catalog.day).map(result=>result.day))) {
    const status = await readArchiveStatus(origin,headers,request,"DAY_READBACK",day);
    days.set(day,verified(status.entries));
  }
  for (const result of results) if(result.ok) {
    const row = days.get(result.day)?.get(result.id);
    if (!row) { result.ok=false; result.error="CAPTURE_NOT_IN_DAY_READBACK"; }
    else if (result.captureStatus !== undefined && result.captureStatus !== row.status) { result.ok=false; result.error="CAPTURE_STATUS_READBACK_MISMATCH"; }
    else result.captureStatus=row.status;
  }
  return {outcome:results.every(result=>result.ok&&result.captureStatus!=="partial")?"complete":"incomplete",day:catalog.day,storage:catalog.storage,results};
}
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2);
    if (args.length === 1 && args[0] === "--init-access") {
      console.log(JSON.stringify({ outcome: initializeArchiveAccess() }));
    } else {
      const check = args[0] === "--check";
      if (check) args.shift();
      let origin = defaultLocalOrigin;
      let token = null;
      let workerToken = null;
      if (args.length === 2 && args[0] === "--origin") origin = args[1];
      else if (!check && args.length === 1 && args[0] === "--hosted-stdin") {
        origin=hostedOrigin;let input="";for await(const chunk of process.stdin){input+=chunk;if(input.length>4096)throw new Error("INPUT_LIMIT");}const access=JSON.parse(input);token=access.token;workerToken=access.workerToken;
        if(typeof token!=="string"||!token||/[\r\n]/.test(token))throw new Error("INVALID_SERVICE_ACCESS");
      } else if (args.length) throw new Error("USAGE");
      if (origin !== hostedOrigin) {
        if (!localOrigin.test(origin)) throw new Error("UNSUPPORTED_ARCHIVE_ORIGIN");
        const access = readArchiveAccess();
        if (!access) throw new Error("ARCHIVE_ACCESS_FILE_MISSING");
        workerToken = access.workerToken;
      }
      const result = check ? await checkDailyArchive(origin, fetch, workerToken) : await captureDaily(origin, token, fetch, workerToken);
      console.log(JSON.stringify(result));
      if (result.outcome === "incomplete") process.exitCode = result.results.every(item => item.ok) ? 2 : 1;
    }
  } catch(error) { console.error(JSON.stringify({outcome:"failed",reason:/^[A-Z][A-Z0-9_]{1,63}$/.test(error.message)?error.message:"DAILY_CAPTURE_FAILED"}));process.exitCode=1; }
}
