// The years in 3D: towns that rise and fall at each census, and threads that follow each well's water winter by winter.
import type { ArriveMap } from "../arrive-model";
import { lights, threads } from "../ground-of-light";
import { drawn, threadLength } from "../light-table-model";
import { censusOf, depthIn, secondsAt, yearAt, type Years } from "../light-table-years";

type Three = typeof import("three");
const ease = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };

export function yearsOfLight({ THREE, map, years, ground, pixel }: { THREE: Three; map: ArriveMap; years: Years; ground: (x: number, y: number) => number; pixel: { value: number } }) {
  const { towns, wells } = years, cx = map.width / 2, cy = map.height / 2, group = new THREE.Group();
  const people = lights(THREE, towns.places.length, pixel), townSpots = towns.places.map(([lon, lat]) => { const [x, y] = drawn(map, lon, lat); return [x - cx, cy - y, ground(x, y)] as const; }), most = towns.places.map(([, , , counts]) => Math.max(0, ...counts.map(count => count ?? 0)));
  const beamOf: number[] = [], beamAt: number[] = [], beamTint: number[] = [];
  townSpots.forEach(([x, y, z], i) => { people.array("position").set([x, y, z + 1.6], i * 3); for (const side of most[i] > 20000 ? [-0.5, -0.25, 0, 0.25, 0.5] : most[i] > 2500 ? [-0.15, 0.15] : [0]) { beamOf.push(i); beamAt.push(x + side, y, z, x + side, y, z); beamTint.push(0, 0, 0, 0, 0, 0); } });
  const beams = threads(THREE, beamAt, beamTint);
  const wellSpots = wells.wells.map(([lon, lat]) => { const [x, y] = drawn(map, lon, lat); return [x - cx, cy - y, ground(x, y)] as const; }), squares = new Map<string, number>(), square = (x: number, y: number) => `${Math.floor(x / 16)},${Math.floor(y / 16)}`;
  for (const [x, y] of wellSpots) squares.set(square(x, y), (squares.get(square(x, y)) ?? 0) + 1);
  // Crowded wells are each a little dimmer, so they stay separate threads.
  const force = wellSpots.map(([x, y]) => Math.min(1, 3.4 / Math.sqrt(squares.get(square(x, y))!)));
  const ends = lights(THREE, wellSpots.length, pixel), hanging = threads(THREE, wellSpots.flatMap(([x, y, z]) => [x, y, z, x, y, z]), new Float32Array(wellSpots.length * 6));
  wellSpots.forEach(([x, y, z], i) => { ends.array("position").set([x, y, z], i * 3); ends.array("size")[i] = 1.8; });
  group.add(people.points, beams.lines, ends.points, hanging.lines);
  let drawnYear = -1;
  return {
    group,
    /** Shows the moment `seconds` into the play, with the ground lifted this high. A year chosen or paused on shows its census whole; while the years play, each census grows into the next. */
    show(seconds: number, lift: number, settled: boolean) {
      const year = yearAt(seconds), at = censusOf(towns, year), since = seconds - secondsAt(towns.years[at]), grown = settled ? 1 : ease(since / 0.7), flash = since < 0 || settled ? 0 : Math.exp(-since * 4);
      const position = beams.lines.geometry.attributes.position, tint = beams.lines.geometry.attributes.tint, size = people.array("size"), color = people.array("tint"), now = towns.places.map(([, , , counts], i) => { const to = counts[at] ?? 0, from = at > towns.years.indexOf(1910) ? counts[at - 1] ?? 0 : 0; return [Math.sqrt(from) + (Math.sqrt(to) - Math.sqrt(from)) * grown, to > from * 1.02 ? flash : 0, i] as const; });
      for (const [root, spark, i] of now) { size[i] = root ? (2.2 + root / 42) * (1 + spark * 1.3) : 0; const force_ = root ? 1 + spark * 2.2 : 0; color[i * 3] = 1.5 * force_; color[i * 3 + 1] = 0.98 * force_; color[i * 3 + 2] = 0.42 * force_; }
      beamOf.forEach((i, n) => { const [root, spark] = now[i], on = root ? 1 + spark * 1.6 : 0; position.setZ(n * 2 + 1, townSpots[i][2] + (root ? root * 0.26 + 1.5 : 0)); tint.setXYZ(n * 2, 1.3 * on, 0.78 * on, 0.3 * on); });
      position.needsUpdate = tint.needsUpdate = true; for (const name of ["size", "tint"]) people.points.geometry.attributes[name].needsUpdate = true;
      const show = lift > 4; ends.points.visible = hanging.lines.visible = show;
      const moment = Math.min(wells.last + 0.999, year); if (show && moment !== drawnYear) {
        drawnYear = moment; const winter = Math.max(wells.first, Math.floor(moment)), into = ease((moment - winter) * 1.3), line = hanging.lines.geometry.attributes.position, glow = hanging.lines.geometry.attributes.tint, spot = ends.array("position"), end = ends.array("tint");
        wells.wells.forEach((well, i) => {
          const before = winter > wells.first ? depthIn(well, wells.first, winter - 1) : null, after = depthIn(well, wells.first, winter), on = (before === null ? 0 : 1 - into) + (after === null ? 0 : into), feet = before === null ? after ?? 0 : after === null ? before : before + (after - before) * into, bottom = wellSpots[i][2] - threadLength(map, feet), bright = on * force[i];
          line.setZ(i * 2 + 1, bottom); glow.setXYZ(i * 2, 0.02 * bright, 0.06 * bright, 0.09 * bright); glow.setXYZ(i * 2 + 1, 0.12 * bright, 0.5 * bright, 0.8 * bright); spot[i * 3 + 2] = bottom; end[i * 3] = 0.4 * bright; end[i * 3 + 1] = 1.1 * bright; end[i * 3 + 2] = 1.6 * bright;
        });
        line.needsUpdate = glow.needsUpdate = true; for (const name of ["position", "tint"]) ends.points.geometry.attributes[name].needsUpdate = true;
      }
      const past = year > wells.last + 1 ? 0.45 : 1; for (const item of [people, beams, ends, hanging]) item.material.uniforms.lift.value = lift; ends.material.uniforms.dim.value = hanging.material.uniforms.dim.value = past;
    },
    dispose: () => { for (const item of [people, beams, ends, hanging]) item.dispose(); },
  };
}
export type YearsOfLight = ReturnType<typeof yearsOfLight>;
