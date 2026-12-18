import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";

// Node 22.13 exposes explicit type stripping before enabling .ts imports by default.
const source = await readFile(new URL("../app/hazard-geometry.ts", import.meta.url), "utf8");
const { displacement, nearbyEvents, motionArrow, projectScene, rotationColumn, trackPoint } =
  await import("data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(source)).toString("base64"));

const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-6);
test("great circle distance, bearing and invalid coordinates", () => {
  close(displacement([0,0],[1,0]).km,111.19508023);
  close(displacement([179,0],[-179,0]).bearing,90);
  assert.equal(displacement([0,0],[0,0]).bearing,null);
  assert.equal(displacement([0,0],[181,0]),null);
});
test("replay follows the displayed Mercator segment", () => {
  const a=[-98,38], b=[-97,39];
  for(const i of [0,1]) trackPoint(a,b,i).forEach((v,k)=>close(v,[a,b][i][k]));
  const mid=trackPoint(a,b,.5);
  close(mid[0],-97.5);
  assert.ok(mid[1]>38.5 && mid[1]<39);
});
test("no invented tracks", () => {
  for(const end of [null,[1,1],[179,90],[-179,0],[NaN,1]]) assert.equal(trackPoint([1,1],end,.5),null);
  for(const t of [-1,NaN,2]) assert.equal(trackPoint([1,1],[2,2],t),null);
});
test("censored rotation heights never become exact spans", () => {
  for(const v of ["<1",">5","",null,undefined,"-1",1]) {
    assert.equal(rotationColumn(v,"2"),null);
    assert.equal(rotationColumn("0",v),null);
  }
  assert.equal(rotationColumn("1","0"),null);
  close(rotationColumn("0","10").top,3.048);
  close(rotationColumn("1","2").bottom,.3048);
});
test("reported motion is toward, scaled to ten minutes", () => {
  close(motionArrow(90,60).east,16.09344);
  close(motionArrow(180,60).north,-16.09344);
  for(const args of [[null,20],[90,null],[361,1],[1,0],[1,Infinity]]) assert.equal(motionArrow(...args),null);
});
test("projection keeps horizontal scale at nadir and height in profile", () => {
  close(projectScene(3,7,9,0,90,12).y,-7);
  close(projectScene(3,7,9,0,0,2).y,-18);
  close(projectScene(3,7,9,90,0,2).x,-7);
});
test("catalog window includes both boundaries and preserves unknown depth", () => {
  const event={id:"a",latitude:38,longitude:-98,time:"2020-01-08T00:00:00Z",depthKilometers:null,magnitude:3};
  const found=nearbyEvents(event,[event,...["01","15","16"].map(d=>({...event,id:d,time:"2020-01-"+d+"T00:00:00Z"})),
    {...event,id:"bad",time:"?"},{...event,id:"far",latitude:39}]);
  assert.deepEqual(found.map(r=>r.hours),[-168,168]);
  assert.equal(found[0].event.depthKilometers,null);
  assert.equal(nearbyEvents({...event,time:"?"},[]),null);
});
