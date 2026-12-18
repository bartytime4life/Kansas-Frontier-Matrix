// Private workstation task. Never place the state directory in the web tree.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile, realpath, rename, rm } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const source = "https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON";
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const hour = 3600000;
export function parseOrbit(bytes, now) {
  if (!bytes.length || bytes.length > 16384) throw Error("Invalid GP size");
  const rows = JSON.parse(bytes.toString());
  if (!Array.isArray(rows) || rows.length !== 1) throw Error("Expected one GP record");
  const r = rows[0];
  if (r?.NORAD_CAT_ID !== 25544 || r.OBJECT_ID !== "1998-067A" || r.CLASSIFICATION_TYPE !== "U"
    || r.EPHEMERIS_TYPE !== 0 || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}$/.test(r.EPOCH))
    throw Error("Unexpected ISS identity or epoch");
  const epoch = Date.parse(r.EPOCH + "Z");
  if (!Number.isFinite(now) || !Number.isFinite(epoch) || new Date(epoch).toISOString().slice(0,23) !== r.EPOCH.slice(0,23)
    || epoch > now || now - epoch > 48 * hour) throw Error("Invalid or stale epoch");
  for (const [key, lo, hi] of [
    ["MEAN_MOTION",14,17], ["ECCENTRICITY",0,0.1], ["INCLINATION",50,53],
    ["RA_OF_ASC_NODE",0,360], ["ARG_OF_PERICENTER",0,360], ["MEAN_ANOMALY",0,360],
    ["BSTAR",-1,1], ["MEAN_MOTION_DOT",-1,1], ["MEAN_MOTION_DDOT",-1,1],
  ]) if (!Number.isFinite(r[key]) || r[key]<lo || r[key]>=hi) throw Error("Invalid "+key);
  return r;
}

export async function model(orbit, places, epoch, S) {
  const { summarizeIssPasses } = await import("../app/iss-pass.ts");
  const { solarPositionAt } = await import("../app/daylight-layer.ts");
  const sat = S.json2satrec(orbit), rad = Math.PI / 180;
  const grid = [];
  for (let i=0; i<86400; i++) {
    const date = new Date(epoch+i*1000);
    const p = S.propagate(sat,date)?.position;
    if (!p || !Number.isFinite(p.x+p.y+p.z)) throw Error("Propagation failed");
    // UT1 approximated by UTC. Approximate Earth-Sun distance in km.
    const gm = S.gstime(date), spa = solarPositionAt(date,0,0,{deltaUt1:0});
    const a = spa.subsolarLongitudeDegrees*rad+gm, b = spa.declinationDegrees*rad;
    const m = (357.52911+0.98560028*(S.jday(date)-2451545))*rad;
    const r = 149597870.7*(1.00014-0.01671*Math.cos(m)-0.00014*Math.cos(2*m));
    const sun = {x:r*Math.cos(a)*Math.cos(b), y:r*Math.sin(a)*Math.cos(b), z:r*Math.sin(b)};
    const x=sun.x-p.x, y=sun.y-p.y, z=sun.z-p.z;
    const back = (p.x*x+p.y*y+p.z*z)/Math.hypot(x,y,z);
    const lit = back>=0 || p.x*p.x+p.y*p.y+p.z*p.z-back*back>6378.137**2;
    grid.push([S.eciToEcf(p,gm), S.eciToEcf(sun,gm), lit]);
  }
  const replay = {};
  for (const [name,[lon,lat]] of Object.entries(places)) {
    const site = {longitude:lon*rad, latitude:lat*rad, height:0};
    const samples = grid.map(([p,sun,sunlit],i) => {
      const obs = S.ecfToLookAngles(site,p);
      return {utcMs:epoch+i*1000, elevationDeg:obs.elevation/rad, az:obs.azimuth/rad,
        km:obs.rangeSat, solarElevationDeg:S.ecfToLookAngles(site,sun).elevation/rad, sunlit};
    });
    const sec = ms => (ms-epoch)/1000;
    replay[name] = summarizeIssPasses(samples).map(pass => {
      const a=sec(pass.firstMs), b=sec(pass.lastMs);
      return {a,b,j:sec(pass.peakMs),lit:pass.lighting.map(w=>[sec(w.firstMs),sec(w.lastMs)]),
        track:samples.slice(a,b+1).map(s=>[Math.round(s.elevationDeg*100),Math.round(s.az*100),
          Math.round(s.km),Math.round(s.solarElevationDeg*100),Number(s.sunlit)])};
    });
  }
  return {epoch,places,replay};
}

export async function refresh(root, get=fetch, now=Date.now()) {
  if (!root || !isAbsolute(root)) throw Error("Supply an absolute private directory");
  root = await realpath(root);
  const rel = relative(fileURLToPath(new URL("../",import.meta.url)),root);
  if (!rel.startsWith(".."+sep)) throw Error("State must be outside the checkout");
  const file = name => join(root,name);
  await mkdir(file(".iss-lock"));
  const receipt = {source,now,status:"HOLD",model:"SGP4 satellite.js 6.0.1 / UTC / spherical shadow v1"};
  try {
    const last = await readFile(file("attempt"),"utf8").catch(e=>{if(e.code!=="ENOENT") throw e;return null});
    if (last!==null && (!/^\d+$/.test(last) || now-Number(last)<6*hour)) return "deferred";
    const sites = await readFile(file("places.json"));
    receipt.sites = digest(sites);
    if (receipt.sites!=="df232e7755e10f67d9a57344abbb50babec0df90aa9ff7bdea9a9319ff5210e6") throw Error("Unknown observer set");
    const require = createRequire(file("package.json"));
    if (require("satellite.js/package.json").version!=="6.0.1") throw Error("Wrong SGP4 version");
    await writeFile(file("attempt"),String(now));
    const response = await get(source,{signal:AbortSignal.timeout(20000),redirect:"error"});
    if (response.status!==200) throw Error("GP HTTP "+response.status);
    let raw = Buffer.alloc(0);
    for await (const part of response.body) {
      if (raw.length+part.length>16384) throw Error("Oversized GP");
      raw=Buffer.concat([raw,part]);
    }
    receipt.sha256 = digest(raw);
    await mkdir(file("raw"),{recursive:true});
    await writeFile(file("raw/"+now+".json"),raw,{flag:"wx"});
    const orbit = parseOrbit(raw,now);
    receipt.orbit = orbit.EPOCH;
    const previous = await readFile(file("latest.json"),"utf8").then(JSON.parse).catch(e=>{if(e.code!=="ENOENT") throw e;return null});
    if (previous && (previous.orbit>orbit.EPOCH || (previous.orbit===orbit.EPOCH && previous.sha256!==receipt.sha256)))
      throw Error("Regressed or conflicting epoch");
    const data = await model(orbit,JSON.parse(sites),Math.floor(now/1000)*1000,require("satellite.js"));
    const body = JSON.stringify({...data,...receipt});
    receipt.output = digest(body);
    await writeFile(file(now+".atlas.json"),body,{flag:"wx"});
    await writeFile(file(now+".receipt.json"),JSON.stringify(receipt),{flag:"wx"});
    await writeFile(file("next.tmp"),JSON.stringify(receipt));
    await rename(file("next.tmp"),file("latest.json"));
    return receipt;
  } catch (e) {
    await writeFile(file(now+".error.json"),JSON.stringify({...receipt,error:e.message}),{flag:"wx"});
    throw e;
  } finally { await rm(file(".iss-lock"),{recursive:true}); }
}
// Re-check the mounted volume on every unattended attempt. A directory
// left behind after an unmount must never become a fallback output root.
export async function devState(root, label = path => execFileSync("findmnt",
  ["--noheadings","--raw","--output","LABEL","--target",path],{encoding:"utf8"}).trim()) {
  if (!root || !isAbsolute(root)) throw Error("Supply an absolute DATA14TB directory");
  const resolved = await realpath(root);
  if (resolved!==root || label(resolved)!=="DATA14TB") throw Error("Expected a real DATA14TB directory");
  return resolved;
}

export async function watch(run, sleep) {
  for (;;) {
    console.log(await run());
    await sleep(6*hour);
  }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const run = async () => refresh(await devState(process.argv[2]));
  if (process.argv[3]==="--watch") await watch(run,ms=>new Promise(resolve=>setTimeout(resolve,ms)));
  else console.log(await run());
}
