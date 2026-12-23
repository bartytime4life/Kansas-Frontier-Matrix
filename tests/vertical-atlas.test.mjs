import test from "node:test";
import assert from "node:assert/strict";
import { componentHarness, findNode } from "./component-harness.mjs";

test("the study keeps its clock and suppresses unavailable terrain and held wind", async () => {
  const h = await componentHarness("app/vertical-atlas.tsx", {
    "./vertical-atlas.css": {},
    "./daylight-layer": {
      currentKansasCalendarDay: () => "2026-12-18",
      kansasLocalDayInterval: day => ({startMs:Date.parse(day+"T06:00Z"),durationMs:86400000}),
      solarPositionAt: () => ({elevationDegrees:15,azimuthDegrees:165}),
    }
  });
  const props = {lat:38,lon:-98,at:Date.parse("2026-12-18T16:00Z"),profile:[],present:true,enabled:true,state:"READY",
    wind:{model:"Fixture",validTimeUtc:"fixture",samples:[{latitude:38,longitude:-98,speedMetersPerSecond:0,windToDegrees:0}]}};
  const render = () => h.render(h.exports.VerticalAtlas,props);
  const choose = name => findNode(render(),n=>n.type==="button" && n.props.children===name).props.onClick();
  const chart = () => findNode(render(),n=>n.type==="svg");
  const clock = () => findNode(render(),n=>n.type==="input");
  clock().props.onChange({target:{value:"367"}});
  choose("Space");
  assert.equal(clock().props.value,367);
  choose("Ground");
  assert.ok(!chart());
  props.profile=[{elevationMeters:0,distanceMiles:0}];
  assert.match(chart().props["aria-label"],/0.0 m/);
  choose("Air");
  assert.match(chart().props["aria-label"],/Calm/);
  props.present=false;
  assert.ok(!chart());
  props.present=true;
  props.state="ERROR";
  assert.ok(!chart());
  h.dispose();
});
