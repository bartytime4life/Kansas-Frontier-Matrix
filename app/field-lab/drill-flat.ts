// The Drill without 3D graphics: the same steps, drawn flat, with the same ground tiles, clock and hands. It answers the
// same calls as the 3D scene, so the page around it does not change.
import { inside } from "./place";
import { feetAfter, GROUNDS, layerAt, planRun, type DrillLog, type Ground, type Rgb, type Run } from "./drill-model";
import { groundTile, TILE } from "./ground-texture";
import { radiusOf, windowOf } from "./drill-size";
import type { DrillScene, Inset, Layout, startDrill } from "./drill-scene";

type Options = Omit<Parameters<typeof startDrill>[0], "onLost">;
const clamp = (value: number) => Math.min(1, Math.max(0, value)), smooth = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x); }, mix = (a: number, b: number, t: number) => a + (b - a) * t;

export async function startFlatDrill({ host, map, ground, spots, cities, reduced, onPick, onFeet, onLayout }: Options): Promise<DrillScene> {
  const canvas = document.createElement("canvas"), draw = canvas.getContext("2d")!; canvas.setAttribute("aria-hidden", "true"); host.appendChild(canvas);
  const wells = await fetch(spots).then(async response => response.ok ? new Uint8Array(await response.arrayBuffer()) : null).catch(() => null);
  // Kansas once, on its own canvas: a quiet land with gold where the logs are.
  const land = document.createElement("canvas"), soil = land.getContext("2d")!, sharp = 2; land.width = map.width * sharp; land.height = map.height * sharp; soil.scale(sharp, sharp);
  for (const county of map.counties) { const shape = new Path2D(county.path); soil.fillStyle = "#1d1710"; soil.fill(shape); soil.strokeStyle = "#3a2f20"; soil.lineWidth = 0.7; soil.stroke(shape); }
  wells?.forEach((count, i) => { if (!count) return; soil.fillStyle = `rgba(255, 196, 100, ${Math.min(1, 0.3 + 0.16 * Math.log2(1 + count))})`; soil.fillRect((i % ground.width) * ground.step - 0.5, Math.floor(i / ground.width) * ground.step - 0.5, 1.1, 1.1); });

  const tiles = new Map<string, HTMLCanvasElement>(), cells = new Map<Ground, Uint8Array>();
  /** One layer's tile in its own color, lit from the left, with a second material in patches when two were named. */
  const tileOf = (first: Ground, color: Rgb, second: Ground | null, other: Rgb) => {
    const name = `${first}${color}${second}${other}`, had = tiles.get(name); if (had) return had;
    const read = (kind: Ground) => { let cell = cells.get(kind); if (!cell) cells.set(kind, cell = groundTile(kind)); return cell; }, a = read(first), b = second ? read(second) : a, made = document.createElement("canvas"); made.width = made.height = TILE; const pen = made.getContext("2d")!, picture = pen.createImageData(TILE, TILE);
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const at = (y * TILE + x) * 4, swap = second !== null && a[at + 3] > 135, from = swap ? b : a, tint = swap ? other : color, right = (y * TILE + ((x + 2) % TILE)) * 4, light = (0.42 + (from[at] / 255) * 1.05) * (1 + (from[at + 1] - from[right + 1]) / 150); for (let k = 0; k < 3; k++) picture.data[at + k] = Math.min(255, tint[k] * 255 * light); picture.data[at + 3] = 255; }
    pen.putImageData(picture, 0, 0); tiles.set(name, made); return made;
  };

  let stage: Layout["stage"] = "map", aimed: { x: number; y: number } | null = null, now: DrillLog | null = null, last: DrillLog | null = null, run: Run = { seconds: 1, stops: [[0, 0]] }, ran = 0, feet = 0, lift = 0, held = false, beside: "guess" | "last" = "guess", chosen: number | null = null, inset: Inset = { top: 80, right: 20, bottom: 120, left: 20 }, width = 1, height = 1, frame = 0, before = 0, disposed = false;
  const column = (log: DrillLog, x: number, top: number, half: number, scale: number, reach: number) => {
    for (const [i, layer] of log.layers.entries()) {
      if (layer.top >= reach) break; const y = top + layer.top * scale, tall = (Math.min(reach, layer.bottom) - layer.top) * scale; if (y > height || y + tall < 0) continue;
      draw.save(); draw.beginPath(); draw.rect(x - half, y, half * 2, tall + 0.6); draw.clip();
      if (layer.words === null) { draw.fillStyle = "#0c0a08"; draw.fillRect(x - half, y, half * 2, tall); }
      else { const fill = draw.createPattern(tileOf(layer.ground, layer.color, layer.second, layer.secondColor), "repeat")!, zoom = Math.max(0.35, (half * 2) / TILE); fill.setTransform(new DOMMatrix([zoom, 0, 0, zoom, x - half, top])); draw.fillStyle = fill; draw.fillRect(x - half, y, half * 2, tall + 1); draw.fillStyle = "rgba(0, 0, 0, .45)"; draw.fillRect(x - half, y, half * 2, 1.4); if (chosen !== null && chosen !== i) { draw.fillStyle = "rgba(5, 4, 3, .66)"; draw.fillRect(x - half, y, half * 2, tall + 1); } }
      draw.restore();
    }
    const round = draw.createLinearGradient(x - half, 0, x + half, 0); for (const [at, dark] of [[0, 0.62], [0.24, 0], [0.5, 0.08], [0.86, 0.62], [1, 0.8]] as const) round.addColorStop(at, `rgba(5, 4, 3, ${dark})`); draw.fillStyle = round; draw.fillRect(x - half, top, half * 2, Math.min(reach, log.depth) * scale + 0.6);
  };
  const paint = () => {
    const ratio = Math.min(2, devicePixelRatio || 1); draw.setTransform(ratio, 0, 0, ratio, 0, 0); draw.fillStyle = "#050403"; draw.fillRect(0, 0, width, height); const wide = Math.max(60, width - inset.left - inset.right), tall = Math.max(60, height - inset.top - inset.bottom), middle = inset.left + wide / 2;
    if (stage === "map" || !now) {
      const { zoom, x: left, y: top } = fit(); draw.drawImage(land, left, top, map.width * zoom, map.height * zoom); if (aimed) { draw.strokeStyle = "#fff3d6"; draw.lineWidth = 4; draw.beginPath(); draw.arc(left + aimed.x * zoom, top + aimed.y * zoom, 14, 0, 7); draw.stroke(); }
      onLayout({ stage: "map", feet, ring: null, ground: 0, yOf: () => 0, now: null, beside: null, settled: true, names: cities.map(([name, x, y]) => ({ name, x: left + x * zoom, y: top + y * zoom })) }); return;
    }
    const rise = smooth(lift), compared = stage === "table" && beside === "last" && last ? last : null, tallest = Math.max(now.depth, compared?.depth ?? 0), r = Math.max(radiusOf(now.depth), compared ? radiusOf(compared.depth) : 0), view = Math.max(windowOf(now.depth), (r * 2.9 * tall) / wide), seen = Math.max(tallest * 1.06, (r * 5.6 * tall) / wide), scale = tall / mix(view, seen, rise), begun = smooth(ran / 1.3), half = r * scale, apart = Math.max(r * 3.4 * scale, compared ? 128 : 0);
    const x = mix(middle, middle + apart / 2, rise), bit = mix(inset.top + tall * mix(0.24, 0.7, begun), inset.top + tall, rise), top = bit - feet * scale;
    if (lift < 0.5) { draw.strokeStyle = "rgba(241, 232, 212, .5)"; draw.lineWidth = 2; draw.beginPath(); draw.moveTo(0, top); draw.lineTo(width, top); draw.stroke(); } else { draw.fillStyle = "#17120c"; draw.fillRect(0, bit, width, 2); }
    if (compared) column(compared, x - apart, bit - compared.depth * scale, half, scale, 1e9); column(now, x, top, half, scale, feet);
    if (lift < 0.2) { const steel = draw.createLinearGradient(x - half * 1.3, 0, x + half * 1.3, 0); steel.addColorStop(0, "#5a6066"); steel.addColorStop(0.3, "#dfe5e9"); steel.addColorStop(1, "#4a4f55"); draw.fillStyle = steel; draw.fillRect(x - half * 1.29, bit - half * 0.5, half * 2.58, half * 0.5); draw.fillRect(x - half * 1.22, 0, 3, Math.max(0, bit - half * 0.5)); draw.fillRect(x + half * 1.22 - 3, 0, 3, Math.max(0, bit - half * 0.5)); draw.fillStyle = "#d8a24a"; for (let i = 0; i < 9; i++) { const turn = (i / 9 + ran * 0.4) % 1; draw.fillRect(x - half * 1.24 + turn * half * 2.4, bit - 1, half * 0.16, half * 0.13); } }
    const spot = (at: number, high: number, low: number) => ({ x: at, top: high, bottom: low, half });
    onLayout({ stage, feet, ring: spot(x, bit - half * 0.5, bit), ground: top, yOf: depth => top + depth * scale, now: spot(x, top, top + now.depth * scale), beside: spot(x - apart, bit - (compared ?? now).depth * scale, bit), names: [], settled: lift === 0 || lift === 1 });
  };
  const tick = (time: number) => {
    frame = 0; if (disposed) return; const passed = before ? Math.min(0.1, (time - before) / 1000) : 1 / 60; before = time; let moving = false;
    if (stage === "hole" && now && held && feet < now.depth) { ran += passed; feet = Math.min(now.depth, feetAfter(run, ran)); moving = true; report(); }
    if (stage === "table" && lift < 1) { lift = reduced ? 1 : Math.min(1, lift + passed / 1.6); moving = lift < 1; }
    paint(); if (moving) frame = requestAnimationFrame(tick); else before = 0;
  };
  const report = () => { const done = feet >= now!.depth - 1e-6; if (done) { feet = now!.depth; held = false; } onFeet(feet, layerAt(now!.layers, Math.max(0, feet - 1e-6)), done); };
  const wake = () => { if (!frame && !disposed) frame = requestAnimationFrame(tick); };
  const size = () => { width = Math.max(1, host.clientWidth); height = Math.max(1, host.clientHeight); const ratio = Math.min(2, devicePixelRatio || 1); canvas.width = width * ratio; canvas.height = height * ratio; wake(); }, watch = new ResizeObserver(size);
  const fit = () => { const wide = width - inset.left - inset.right, tall = height - inset.top - inset.bottom, zoom = Math.min(wide / map.width, tall / map.height); return { zoom, x: inset.left + (wide - map.width * zoom) / 2, y: inset.top + (tall - map.height * zoom) / 2 }; };
  canvas.addEventListener("click", event => { if (stage !== "map") return; const box = canvas.getBoundingClientRect(), { zoom, x: left, y: top } = fit(), x = (event.clientX - box.left - left) / zoom, y = (event.clientY - box.top - top) / zoom; if (map.counties.some(county => inside(county.path, x, y))) onPick(x, y); });
  size(); watch.observe(host);
  return {
    aim(spot) { aimed = spot; wake(); },
    async descend(log) { for (const layer of log.layers) if (GROUNDS.includes(layer.ground) && layer.words !== null) { tileOf(layer.ground, layer.color, layer.second, layer.secondColor); await new Promise(done => setTimeout(done)); } if (now) last = now; now = log; run = planRun(log); ran = feet = lift = 0; held = false; chosen = null; stage = "hole"; wake(); },
    hold(on) { if (stage === "hole") { held = on; before = 0; wake(); } },
    step() { if (stage !== "hole" || !now) return; const next = run.stops.find(([, depth]) => depth > feet + 1e-6); if (next) { [ran, feet] = next; report(); wake(); } },
    table(what) { beside = what; if (stage !== "table") { stage = "table"; lift = 0; } wake(); }, choose(layer) { chosen = layer; wake(); }, map() { stage = "map"; aimed = null; held = false; wake(); }, inset(next) { inset = next; wake(); },
    dispose() { disposed = true; cancelAnimationFrame(frame); watch.disconnect(); canvas.remove(); },
  };
}
