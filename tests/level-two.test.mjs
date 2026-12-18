import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";

const source = await readFile(new URL("../app/observatory/level-two.ts", import.meta.url), "utf8");
const { gatePosition, initial, readCase, renderer, utc } =
  await import("data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(source)).toString("base64"));

test("a different file of the same size fails before decompression", async () => {
  const signal = new AbortController().signal;
  await assert.rejects(readCase(new Blob([]), signal), /verification failed/);
  await assert.rejects(readCase(new Blob([new Uint8Array(9548976)]), signal), /verification failed/);
});

test("beam height and azimuth follow local east and north", () => {
  const [x,y,z] = gatePosition(80,90,0);
  assert.ok(x > 79.99 && x < 80 && Math.abs(y) < 1e-9);
  assert.ok(z > .376 && z < .377);
  assert.equal(gatePosition(10,0,90)[2],10);
  assert.equal(utc(247143),"20:20:50.143");
});

function simulation() {
  const noop = () => {};
  return renderer({canvas:{width:176,height:176}, fillRect:noop, beginPath:noop, ellipse:noop, stroke:noop,
    moveTo:noop, lineTo:noop, getImageData:()=>({data:new Uint8ClampedArray(176*176*4)}), putImageData:noop, fillText:noop});
}
test("overhead picking returns the higher gate even when weaker and drawn first", () => {
  const draw = simulation();
  const values = new Float32Array([0,0,7,35,2,900,0,0,1,55,1,500]);
  const view = {...initial, elevation:90};
  assert.equal(draw(values,view).hits[88*176+88],0);
  assert.equal(draw(values,{...view,clock:899}).hits[88*176+88],6);
  assert.equal(draw(values,{...view,threshold:56}).hits[88*176+88],-1);
});
test("filters include the slice edges and never mutate samples", () => {
  const draw = simulation();
  const values = new Float32Array([1,6,1,35,1,200,1,10,2,43,2,500,1,10.1,3,45,2,501]);
  const original = values.slice();
  assert.equal(draw(values,{...initial,slice:true}).total,2);
  assert.equal(draw(values,{...initial,sweep:2,clock:500}).total,1);
  assert.equal(draw(values,{...initial,gain:8,yaw:241,elevation:0}).total,3);
  assert.deepEqual(values,original);
});

test("filtered histogram counts offscreen and occluded samples and retains actual heights", () => {
  const draw = simulation();
  const gates = new Float32Array([
    0,0,7,35,1,100, 0,0,2,39.5,1,150, 0,0,4,40,1,200,
    75,0,9,70,2,300, 75,0,1,77.5,2,400, 0,5,15,20,1,500
  ]);
  const result = draw(gates,{...initial,zoom:5,gain:8});
  assert.deepEqual([...result.bins],[0,0,0,2,1,0,0,0,0,0,2]);
  assert.equal(result.peak,77.5);
  assert.equal(result.highest,9);
  assert.equal(result.total,5);
  const cut = draw(gates,{...initial,clock:160,threshold:36,sweep:1});
  assert.equal(cut.total,1);
  assert.equal(cut.peak,39.5);
  assert.equal(cut.highest,2);
  const empty = draw(gates,{...initial,slice:true,north:30});
  assert.equal(empty.peak,null);
  assert.equal(empty.highest,null);
  assert.equal(empty.bins.some(Boolean),false);
});
