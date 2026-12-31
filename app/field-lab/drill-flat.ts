// The Drill without 3D graphics: the same steps, drawn flat, with the same ground tiles, clock and hands. It answers the
// same calls as the 3D scene, so the page around it does not change.
import { inside } from "./place";
import { LONG_VIEW } from "./deep-model";
import { feetAfter, GROUNDS, layerAt, planRun, secondsTo, type DrillLog, type Run } from "./drill-model";
import { columnPainter } from "./column-paint";
import { radiusOf, windowOf } from "./drill-size";
import type { DrillScene, Inset, Layout, startDrill } from "./drill-scene";

/** Where the visitor was when the 3D graphics stopped, so the flat drill carries on from there. */
export type DrillMoment = Readonly<{ log: DrillLog; last: DrillLog | null; feet: number; table: "guess" | "last" | "alone" | null; /** The deep hole, when the visitor had gone on to it. */ far?: DrillLog | null; guessed?: number; inset: Inset | null }>;
type Options = Omit<Parameters<typeof startDrill>[0], "onLost"> & { from?: () => DrillMoment | null };
const clamp = (value: number) => Math.min(1, Math.max(0, value)), smooth = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x); }, mix = (a: number, b: number, t: number) => a + (b - a) * t;

export async function startFlatDrill({ host, map, ground, spots, cities, reduced, onPick, onFeet, onLayout, from: asked }: Options): Promise<DrillScene> {
  const canvas = document.createElement("canvas"), draw = canvas.getContext("2d")!; canvas.setAttribute("aria-hidden", "true"); host.appendChild(canvas);
  const wells = await fetch(spots).then(async response => response.ok ? new Uint8Array(await response.arrayBuffer()) : null).catch(() => null);
  // Kansas once, on its own canvas: a quiet land with gold where the logs are.
  const land = document.createElement("canvas"), soil = land.getContext("2d")!, sharp = 2; land.width = map.width * sharp; land.height = map.height * sharp; soil.scale(sharp, sharp);
  for (const county of map.counties) { const shape = new Path2D(county.path); soil.fillStyle = "#1d1710"; soil.fill(shape); soil.strokeStyle = "#3a2f20"; soil.lineWidth = 0.7; soil.stroke(shape); }
  wells?.forEach((count, i) => { if (!count) return; soil.fillStyle = `rgba(255, 196, 100, ${Math.min(1, 0.3 + 0.16 * Math.log2(1 + count))})`; soil.fillRect((i % ground.width) * ground.step - 0.5, Math.floor(i / ground.width) * ground.step - 0.5, 1.1, 1.1); });

  const { tileOf, column: paintColumn } = columnPainter(draw), column = (log: DrillLog, x: number, top: number, half: number, scale: number, reach: number) => paintColumn(log, x, top, half, scale, reach, height, chosen);

  let stage: Layout["stage"] = "map", aimed: { x: number; y: number } | null = null, now: DrillLog | null = null, last: DrillLog | null = null, run: Run = { seconds: 1, stops: [[0, 0]] }, ran = 0, feet = 0, lift = 0, held = false, beside: "guess" | "last" | "alone" = "guess", chosen: number | null = null, inset: Inset = { top: 80, right: 20, bottom: 120, left: 20 }, width = 1, height = 1, frame = 0, before = 0, disposed = false, far: DrillLog | null = null, long = LONG_VIEW, guessed = 0;
  /** The room miners dug, open to the front: its height is recorded, its width and pillars are a picture. */
  const dug = (x: number, top: number, half: number, scale: number) => {
    const layer = now?.layers.find(item => item.hollow); if (!layer || feet <= layer.top) return; const y = top + layer.top * scale, tall = (layer.bottom - layer.top) * scale, wide = Math.max(half * 3.3, tall * 0.62), slab = Math.max(3, half * 0.16), tone = (much: number) => `rgb(${layer.color.map(part => Math.round(part * 255 * much)).join(" ")})`;
    const solid = Math.max(half * 2.1, tall * 0.35), above = now!.layers[now!.layers.indexOf(layer) - 1] ?? layer; draw.fillStyle = `rgb(${above.color.map(part => Math.round(part * 110)).join(" ")})`; draw.fillRect(x - wide, y - solid, wide * 2, solid); draw.fillStyle = tone(0.14); draw.fillRect(x - wide, y, wide * 2, tall); draw.fillStyle = tone(0.5); for (const at of [-0.78, -0.4, 0.4, 0.78]) draw.fillRect(x + at * wide - Math.max(3, wide * 0.08), y, Math.max(6, wide * 0.16), tall); draw.fillStyle = tone(0.42); draw.fillRect(x - wide, y + tall, wide * 2, slab);
  };
  const paint = () => {
    const ratio = Math.min(2, devicePixelRatio || 1); draw.setTransform(ratio, 0, 0, ratio, 0, 0); draw.fillStyle = "#050403"; draw.fillRect(0, 0, width, height); const wide = Math.max(60, width - inset.left - inset.right), tall = Math.max(60, height - inset.top - inset.bottom), middle = inset.left + wide / 2;
    if (stage === "map" || !now) {
      const { zoom, x: left, y: top } = fit(); draw.drawImage(land, left, top, map.width * zoom, map.height * zoom); if (aimed) { draw.strokeStyle = "#fff3d6"; draw.lineWidth = 4; draw.beginPath(); draw.arc(left + aimed.x * zoom, top + aimed.y * zoom, 14, 0, 7); draw.stroke(); }
      onLayout({ stage: "map", feet, ring: null, ground: 0, yOf: () => 0, now: null, beside: null, settled: true, names: cities.map(([name, x, y]) => ({ name, x: left + x * zoom, y: top + y * zoom })) }); return;
    }
    if (stage === "deep" && far) {
      const ground = inset.top + 14, scale = (tall - 14) / (long * 1.02), half = Math.max(7, Math.min(long * 0.036 * scale, wide / 11)), x = middle + half * 2, aside = half * 4.2;
      const earth = draw.createLinearGradient(0, ground, 0, height); earth.addColorStop(0, "#2a2016"); earth.addColorStop(0.5, "#15100b"); earth.addColorStop(1, "#0d0a07"); draw.fillStyle = earth; draw.fillRect(0, ground, width, height - ground); draw.fillStyle = "#6a5338"; draw.fillRect(0, ground - 2, width, 2); column(now, x - aside, ground, half, scale, 1e9); column(far, x, ground, half, scale, feet);
      if (feet < far.depth) { draw.fillStyle = "#dfe5e9"; draw.fillRect(x - half * 1.25, ground + feet * scale - half * 0.5, half * 2.5, half * 0.5); draw.fillStyle = "#d8a24a"; for (let i = 0; i < 7; i++) draw.fillRect(x - half * 1.2 + (((i / 7 + ran * 0.4) % 1) * half * 2.3), ground + feet * scale - 1, half * 0.2, half * 0.16); }
      const line = (at: number, bottom: number) => ({ x: at, top: ground, bottom, half }); onLayout({ stage, feet, ring: line(x, ground + feet * scale), ground, yOf: depth => ground + depth * scale, now: line(x, ground + far.depth * scale), beside: line(x - aside, ground + now.depth * scale), names: [], settled: true }); return;
    }
    const rise = smooth(lift), compared = stage === "table" && beside === "last" && last ? last : null, tallest = Math.max(now.depth, compared?.depth ?? 0), r = Math.max(radiusOf(now.depth), compared ? radiusOf(compared.depth) : 0), view = Math.max(windowOf(now.depth), (r * 2.9 * tall) / wide), own = beside === "alone" ? now.layers.find(item => item.hollow) : undefined, cut = own ? own.bottom - own.top : 0, seen = own ? Math.max(cut * 1.75, r * 4.2, (Math.max(r * 7.6, cut * 1.7) * tall) / wide) : Math.max(tallest * 1.06, (r * 5.6 * tall) / wide), scale = tall / mix(view, seen, rise), begun = smooth(ran / 1.3), half = r * scale, apart = beside === "alone" ? 0 : Math.max(r * 3.4 * scale, compared ? 128 : 0);
    const x = mix(middle, middle + apart / 2, rise), bit = mix(inset.top + tall * mix(0.24, 0.7, begun), inset.top + tall * (own ? 0.8 : 1), rise), top = bit - feet * scale;
    if (lift < 0.5) { draw.strokeStyle = "rgba(241, 232, 212, .5)"; draw.lineWidth = 2; draw.beginPath(); draw.moveTo(0, top); draw.lineTo(width, top); draw.stroke(); } else if (!own) { draw.fillStyle = "#17120c"; draw.fillRect(0, bit, width, 2); }
    if (compared) column(compared, x - apart, bit - compared.depth * scale, half, scale, 1e9); dug(x, top, half, scale); column(now, x, top, half, scale, feet);
    if (lift < 0.2) { const steel = draw.createLinearGradient(x - half * 1.3, 0, x + half * 1.3, 0); steel.addColorStop(0, "#5a6066"); steel.addColorStop(0.3, "#dfe5e9"); steel.addColorStop(1, "#4a4f55"); draw.fillStyle = steel; draw.fillRect(x - half * 1.29, bit - half * 0.5, half * 2.58, half * 0.5); draw.fillRect(x - half * 1.22, 0, 3, Math.max(0, bit - half * 0.5)); draw.fillRect(x + half * 1.22 - 3, 0, 3, Math.max(0, bit - half * 0.5)); draw.fillStyle = "#d8a24a"; for (let i = 0; i < 9; i++) { const turn = (i / 9 + ran * 0.4) % 1; draw.fillRect(x - half * 1.24 + turn * half * 2.4, bit - 1, half * 0.16, half * 0.13); } }
    const spot = (at: number, high: number, low: number) => ({ x: at, top: high, bottom: low, half });
    onLayout({ stage, feet, ring: spot(x, bit - half * 0.5, bit), ground: top, yOf: depth => top + depth * scale, now: spot(x, top, top + now.depth * scale), beside: spot(x - apart, bit - (compared ?? now).depth * scale, bit), names: [], settled: lift === 0 || lift === 1 });
  };
  const tick = (time: number) => {
    frame = 0; if (disposed) return; const passed = before ? Math.min(0.1, (time - before) / 1000) : 1 / 60; before = time; let moving = false;
    if (stage === "hole" && now && held && feet < now.depth) { ran += passed; feet = Math.min(now.depth, feetAfter(run, ran)); moving = true; report(); }
    if (stage === "deep" && far) {
      if (held && feet < far.depth) { ran += passed; feet = Math.min(far.depth, feetAfter(run, ran)); moving = true; report(); }
      const goal = feet >= far.depth - 1e-6 ? Math.max(far.depth, guessed, 400) * 1.08 : Math.max(LONG_VIEW, feet * 1.06); long = reduced || Math.abs(goal - long) < 4 ? goal : long + (goal - long) * (1 - Math.exp(-3 * passed)); if (long !== goal) moving = true;
    }
    if (stage === "table" && lift < 1) { lift = reduced ? 1 : Math.min(1, lift + passed / 1.6); moving = lift < 1; }
    paint(); if (moving) frame = requestAnimationFrame(tick); else before = 0;
  };
  const report = () => { const log = stage === "deep" ? far! : now!, done = feet >= log.depth - 1e-6; if (done) { feet = log.depth; held = false; } onFeet(feet, layerAt(log.layers, Math.max(0, feet - 1e-6)), done); };
  const wake = () => { if (!frame && !disposed) frame = requestAnimationFrame(tick); };
  const size = () => { width = Math.max(1, host.clientWidth); height = Math.max(1, host.clientHeight); const ratio = Math.min(2, devicePixelRatio || 1); canvas.width = width * ratio; canvas.height = height * ratio; wake(); }, watch = new ResizeObserver(size);
  const fit = () => { const wide = width - inset.left - inset.right, tall = height - inset.top - inset.bottom, zoom = Math.min(wide / map.width, tall / map.height); return { zoom, x: inset.left + (wide - map.width * zoom) / 2, y: inset.top + (tall - map.height * zoom) / 2 }; };
  canvas.addEventListener("click", event => { if (stage !== "map") return; const box = canvas.getBoundingClientRect(), { zoom, x: left, y: top } = fit(), x = (event.clientX - box.left - left) / zoom, y = (event.clientY - box.top - top) / zoom; if (map.counties.some(county => inside(county.path, x, y))) onPick(x, y); });
  const from = asked?.();
  if (from) { now = from.log; last = from.last; run = planRun(now); if (from.inset) inset = from.inset; feet = from.table ? now.depth : Math.min(now.depth, from.feet); ran = secondsTo(run, feet); if (from.table) { stage = "table"; beside = from.table; lift = 1; } else stage = "hole"; if (from.far) { far = from.far; run = planRun(far); feet = Math.min(far.depth, from.feet); ran = secondsTo(run, feet); guessed = from.guessed ?? 0; stage = "deep"; } }
  size(); watch.observe(host);
  return {
    aim(spot) { aimed = spot; wake(); },
    async descend(log) { for (const layer of log.layers) if (GROUNDS.includes(layer.ground) && layer.words !== null) { tileOf(layer.ground, layer.color, layer.second, layer.secondColor); await new Promise(done => setTimeout(done)); } far = null; if (now) last = now; now = log; run = planRun(log); ran = feet = lift = 0; held = false; chosen = null; stage = "hole"; wake(); },
    hold(on) { if (stage === "hole" || stage === "deep") { held = on; before = 0; wake(); } },
    deepen(log) { far = log; run = planRun(log); ran = feet = guessed = 0; long = LONG_VIEW; held = false; chosen = null; stage = "deep"; wake(); return Promise.resolve(); },
    mark(next) { guessed = next; wake(); },
    step() { if ((stage !== "hole" && stage !== "deep") || !now) return; const next = run.stops.find(([, depth]) => depth > feet + 1e-6); if (next) { [ran, feet] = next; report(); wake(); } },
    table(what) { beside = what; if (stage !== "table") { stage = "table"; lift = 0; } wake(); }, choose(layer) { chosen = layer; wake(); }, map() { far = null; stage = "map"; aimed = null; held = false; wake(); }, inset(next) { inset = next; wake(); },
    dispose() { disposed = true; cancelAnimationFrame(frame); watch.disconnect(); canvas.remove(); },
  };
}
