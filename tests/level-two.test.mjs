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

test("a gate near the Linwood track end fits the Topeka view at default zoom", () => {
  const draw = simulation();
  const values = new Float32Array([113,9,2,40,1,1000]);
  const view = {...initial, elevation:90, yaw:0};
  assert.ok(draw(values,view,"KTWX").hits.includes(0));
  assert.ok(!draw(values,view,"KICT").hits.includes(0));
});
