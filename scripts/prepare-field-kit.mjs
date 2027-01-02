// Packs what the Field Kit carries outdoors, so it works with no signal: where each Kansas town is, and the outline of the
// world's land as seen from above the Pacific, with Kansas on the sunlit edge.
// node scripts/prepare-field-kit.mjs [land-110m.json from the world-atlas package, only to redraw the land]
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const json = async path => JSON.parse(await readFile(path, 'utf8')), OUT = 'app/field-lab/kit.generated.json';
/** Kansas sits on the right-hand edge, so a noon sun is on the right. */
export const MIDDLE = -98.5 - 90;

/** Every town on the Light Table, with the county whose outline it is inside. */
export async function kitTowns() {
  const map = await json('app/arrive/kansas.generated.json'), { hrefs } = await json('app/light-table/records.generated.json'), surface = await json(`public${hrefs.surface}`), { at } = map;
  const rings = map.counties.map(county => ({ fips: county.fips, rings: [...county.path.matchAll(/M([^MZ]+)/g)].map(([, text]) => { const n = text.match(/-?\d+(\.\d+)?/g).map(Number); return Array.from({ length: n.length / 2 }, (_, i) => [n[i * 2], n[i * 2 + 1]]); }) }));
  const holds = (ring, x, y) => { let odd = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, ay] = ring[i], [bx, by] = ring[j]; if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) odd = !odd; } return odd; };
  return surface.towns.map(([lon, lat, people, name, id]) => {
    const x = at.x + (lon - at.lon) * at.perLon, y = at.y + (at.lat - lat) * at.perLat, home = rings.find(county => county.rings.some(ring => holds(ring, x, y)))
      ?? rings.map(county => ({ ...county, far: Math.min(...county.rings.flat().map(([a, b]) => Math.hypot(a - x, b - y))) })).sort((a, b) => a.far - b.far)[0];
    return [id, name, home.fips, lon, lat, people];
  });
}
/** Land as flat outlines on a globe of radius 1,000, seen from far above the equator. Where an outline goes behind the globe, it follows the edge instead. */
function landPath({ arcs, transform, objects }) {
  const lines = arcs.map(arc => { let x = 0, y = 0; return arc.map(([dx, dy]) => [(x += dx) * transform.scale[0] + transform.translate[0], (y += dy) * transform.scale[1] + transform.translate[1]]); });
  const walk = index => index < 0 ? [...lines[~index]].reverse() : lines[index], out = [];
  for (const shape of objects.land.geometries) for (const polygon of shape.type === 'MultiPolygon' ? shape.arcs : [shape.arcs]) for (const ring of polygon) {
    const spots = ring.flatMap((index, i) => walk(index).slice(i ? 1 : 0)), seen = []; let front = 0;
    spots.forEach(([lon, lat], i) => {
      // Long straight edges, as along Antarctica, are walked in small steps so they follow the globe. So are the short hops over the date line.
      const [lon0, lat0] = spots[Math.max(0, i - 1)], across = ((lon - lon0 + 540) % 360) - 180, steps = Math.max(1, Math.ceil(Math.hypot(across, lat - lat0) / 4));
      for (let s = 1; s <= steps; s++) { const a = (lat0 + (lat - lat0) * s / steps) * Math.PI / 180, o = (lon0 + across * s / steps - MIDDLE) * Math.PI / 180; if (Math.cos(a) * Math.cos(o) >= 0) { front++; seen.push([Math.cos(a) * Math.sin(o), -Math.sin(a)]); } else if (seen.at(-1)) seen.push(null); }
    });
    if (front < 3) continue; const whole = [], n = seen.length, first = seen.findIndex((item, i) => item && !seen[(i + n - 1) % n]), ordered = first > 0 ? [...seen.slice(first), ...seen.slice(0, first)] : seen;
    ordered.forEach((item, i) => {
      if (item) { whole.push(item); return; } if (ordered[i - 1] === null) return; const from = whole.at(-1), to = ordered.slice(i).find(Boolean) ?? ordered[0], a = Math.atan2(from[1], from[0]), turn = ((Math.atan2(to[1], to[0]) - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI, steps = Math.ceil(Math.abs(turn) / 0.04);
      for (let s = 0; s <= steps; s++) whole.push([Math.cos(a + turn * s / Math.max(1, steps)), Math.sin(a + turn * s / Math.max(1, steps))]);
    });
    const spelled = whole.map(([x, y]) => `${Math.round(x * 1000)} ${Math.round(y * 1000)}`).filter((item, i, list) => item !== list[i - 1]); if (spelled.length > 3) out.push(`M${spelled.join('L')}Z`);
  }
  return out.join('');
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const towns = await kitTowns(), land = process.argv[2] ? landPath(await json(process.argv[2])) : (await json(OUT)).land, text = `${JSON.stringify({ towns, land })}\n`;
  await writeFile(OUT, text);
  // The notebook uses these to say when the records behind a kept result have changed.
  const sources = await json('app/field-lab/sources.generated.json'), print = value => createHash('sha256').update(value).digest('hex');
  await writeFile('app/field-lab/sources.generated.json', `${JSON.stringify({ ...sources, shadow: print(JSON.stringify(towns)), stars: print(await readFile('app/night-sky-catalog.json')) })}\n`);
  console.log(`${towns.length} towns, ${land.length} letters of land`);
}
