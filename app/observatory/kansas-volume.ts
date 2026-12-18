import { gatePosition, radarRangeKm } from "./level-two.ts";
import { radarInflater } from "./radar-bzip.ts";

// Review windows in UTC, deliberately wider than report times. They are not durations.
export const cases = [
  { site:"KICT", name:"Andover", from:"2022-04-30T01:00Z", to:"2022-04-30T01:45Z", source:"https://www.weather.gov/ict/event_20220430" },
  { site:"KDDC", name:"Dodge City outbreak", from:"2016-05-24T23:00Z", to:"2016-05-25T00:30Z", source:"https://www.weather.gov/ddc/24may2016severewx" },
  { site:"KGLD", name:"Sharon Springs", from:"2021-10-13T00:15Z", to:"2021-10-13T00:45Z", source:"https://www.weather.gov/gld/October122021SharonSpringsTornado" },
  { site:"KTWX", name:"Lawrence–Linwood", from:"2019-05-28T22:45Z", to:"2019-05-29T00:05Z", source:"https://www.weather.gov/eax/28May2019_Tornadoes" },
] as const;
export type RadarSite = { site:string; name:string; lat:number; lon:number };
export type WindowUTC = { site:string; from:string; to:string };

export function overlaps(window: WindowUTC, site:string, first:number, last:number) {
  return site === window.site && first <= last && first < Date.parse(window.to) && last >= Date.parse(window.from);
}

const limit = 96 * 1024 * 1024;
const invalid = "Incomplete or unsupported Level II volume.";
function requireValid(ok:boolean) {
  if (!ok) throw Error(invalid);
}
function siteAt(bytes: Uint8Array, offset: number) {
  return String.fromCharCode(...bytes.subarray(offset, offset + 4));
}
function stamp(day:number, ms:number) {
  requireValid(day > 13000 && ms < 86400000);
  return (day - 1) * 86400000 + ms;
}
const yieldFrame = () => new Promise(resolve => setTimeout(resolve, 0));

async function expand(bytes: Uint8Array, signal: AbortSignal) {
  if (bytes[0] === 31 && bytes[1] === 139) {
    const reader = new Blob([bytes.slice()]).stream().pipeThrough(new DecompressionStream("gzip"), {signal}).getReader();
    const data = new Uint8Array(limit);
    let n = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        requireValid(n + part.value.length <= limit);
        data.set(part.value, n);
        n += part.value.length;
      }
    } finally { await reader.cancel(); }
    bytes = data.subarray(0, n);
  }
  if (bytes[28] !== 66 || bytes[29] !== 90) return bytes;
  const inflate = radarInflater(), out = new Uint8Array(limit);
  out.set(bytes.subarray(0,24));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let n = 24, records = 0;
  for (let at = 24; at < bytes.length;) {
    signal.throwIfAborted();
    requireValid(at + 4 <= bytes.length && ++records <= 1024);
    const size = Math.abs(view.getInt32(at));
    at += 4;
    requireValid(size > 0 && size <= 4194304 && at + size <= bytes.length);
    n += inflate(bytes.subarray(at, at + size), out.subarray(n, n + 4194304));
    at += size;
    if (records % 4 === 0) await yieldFrame();
  }
  return out.subarray(0,n);
}

/** Local context only. Parse the station and scan times from bytes, never the filename.
 * NOAA Archive II ICD 2620010 and RDA/RPG ICD 2620002, message 31.
 */
export async function readKansas(file:Blob, station:RadarSite, window:WindowUTC | undefined, signal:AbortSignal,
  reviewed: readonly { sha:string; gates:number }[] = [], expectedSha?: string) {
  signal.throwIfAborted();
  requireValid(file.size >= 52 && file.size <= limit && cases.some(c => c.site === station.site));
  const input = new Uint8Array(await file.arrayBuffer());
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", input));
  const fingerprint = Array.from(hash, b => b.toString(16).padStart(2,"0")).join("");
  if (expectedSha !== undefined && fingerprint !== expectedSha) throw Error("Archive digest mismatch.");
  signal.throwIfAborted();
  const bytes = await expand(input, signal);
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  requireValid(bytes.length >= 52 && siteAt(bytes,0) === "AR2V");
  if (siteAt(bytes,20) !== station.site) throw Error("Archive station differs from the selected radar.");
  const header = stamp(data.getUint32(12), data.getUint32(16));
  const angles = new Float64Array(33), counts = new Uint16Array(33);
  // Only exact known bytes get an adjusted allocation. Local unknown files keep the original cap.
  const radius = radarRangeKm(station.site);
  const capacity = reviewed.find(s => s.sha === fingerprint)?.gates ?? 1500000;
  requireValid(Number.isSafeInteger(capacity) && capacity > 0 && capacity <= 1600000);
  const storage = new Float32Array(capacity * 6);
  let first = Infinity, last = -Infinity, offset = 24, index = 0, maxScan = 0, rays = 0;
  let finished = false, location = false;
  while (offset < bytes.length) {
    requireValid(offset + 28 <= bytes.length);
    const kind = bytes[offset + 15];
    if (kind !== 31) {
      requireValid([0,2,3,5,13,15,18,32].includes(kind));
      offset += 2432;
      continue;
    }
    const ray = offset + 28;
    offset += data.getUint16(offset + 12) * 2 + 12;
    requireValid(!finished && ray + 32 <= offset && offset <= bytes.length && siteAt(bytes,ray) === station.site);
    const status = bytes[ray + 21] & 127;
    requireValid((rays > 0 ? status !== 3 : status === 3) && bytes[ray + 16] === 0 && ++rays <= 20000);
    finished = status === 4;
    const time = stamp(data.getUint16(ray + 8), data.getUint32(ray + 4));
    if (first === Infinity) first = time;
    requireValid(time >= first && time - first <= 1200000 && Math.abs(header - first) <= 1200000);
    last = Math.max(last,time);
    const scan = bytes[ray + 22], az = data.getFloat32(ray + 12), el = data.getFloat32(ray + 24);
    const blocks = data.getUint16(ray + 30);
    requireValid(scan >= 1 && scan <= 32 && az >= 0 && az <= 360 && el >= -2 && el <= 90 &&
      blocks <= 16 && ray + 32 + blocks * 4 <= offset);
    maxScan = Math.max(maxScan,scan);
    angles[scan] += el;
    counts[scan]++;
    let seen = false;
    for (let i = 0; i < blocks; i++) {
      const block = ray + data.getUint32(ray + 32 + i * 4);
      requireValid(block >= ray + 32 + blocks * 4 && block + 4 <= offset);
      if (siteAt(bytes,block) === "RVOL") {
        requireValid(block + 16 <= offset && Math.abs(data.getFloat32(block + 8) - station.lat) < .05 &&
          Math.abs(data.getFloat32(block + 12) - station.lon) < .05);
        location = true;
      }
      if (siteAt(bytes,block) !== "DREF") continue;
      requireValid(!seen && block + 28 <= offset && bytes[block + 19] === 8);
      seen = true;
      const n = data.getUint16(block + 8), r0 = data.getInt16(block + 10), step = data.getInt16(block + 12);
      requireValid(n <= 4096 && block + 28 + n <= offset && step >= 100 && r0 >= -1000 &&
        data.getFloat32(block + 20) === 2 && data.getFloat32(block + 24) === 66);
      for (let k = 0; k < n; k++) {
        const range = (r0 + k * step) / 1000;
        if (range > radius) break;
        const dbz = (bytes[block + 28 + k] - 66) / 2;
        if (range <= 0 || dbz < 20) continue;
        if (index >= storage.length) throw Error("Volume exceeds the local sample limit.");
        storage.set(gatePosition(range,az,el),index);
        storage[index+3] = dbz;
        storage[index+4] = scan;
        storage[index+5] = time - first;
        index += 6;
      }
    }
    if (rays % 256 === 0) { await yieldFrame(); signal.throwIfAborted(); }
  }
  requireValid(offset === bytes.length && location && finished && last > first && counts.slice(1,maxScan+1).every(n => n > 0));
  if (window && !overlaps(window, station.site, first,last)) throw Error("The scan falls outside the selected UTC review window.");
  if (!index) throw Error(`No samples meet the 20 dBZ and ${radius} km filters.`);
  return { gates:storage.subarray(0,index), elapsed:last-first, site:station.site, start:first, fingerprint,
    elevations:Array.from(angles.slice(1,maxScan+1),(sum,i) => sum / counts[i+1]) };
}
