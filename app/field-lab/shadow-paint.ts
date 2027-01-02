// Draws the Shadow Stick: a stick on the prairie with the sun at its true height for the shadow shown, and then a dark
// Kansas with the visitor's line across it. Angles and lengths are true to each other. The grass and the sky are a picture.
import { paletteAt, type ArriveMap } from "../arrive-model";
import { chalk, write, type Box } from "./stage";
import { softEdge, sunHeight } from "./shadow-model";
import type { KitTown } from "./kit-store";

const rgb = (color: readonly number[], much = 1, alpha = 1) => `rgba(${color.map(part => Math.round(Math.min(1, part * much) * 255)).join(", ")}, ${alpha})`;
/** The longest shadow the picture has room for, as a share of the stick. */
export const ROOM = 2.5;
/** Where the stick stands, and how many pixels one stick length takes. */
export function standing({ width, top, bottom, phone }: { width: number; top: number; bottom: number; phone: boolean }) {
  const room = bottom - top, tight = room < 230, floor = bottom - (tight ? 34 : phone ? 84 : 78), tall = Math.max(24, Math.min((floor - top) * (tight ? 0.66 : phone ? 0.5 : 0.62), (width * (phone ? 0.94 : 0.8)) / (ROOM + 0.42))), span = tall * (ROOM + 0.42);
  return { floor, tall, foot: (width - span) / 2 + tall * 0.42 };
}
let blades: { width: number; board: HTMLCanvasElement } | null = null;
function grass(width: number) {
  if (blades?.width === width) return blades.board; const board = document.createElement("canvas"), pen = board.getContext("2d")!; board.width = width * 2; board.height = 120; pen.scale(2, 2); let seed = 7; const next = () => (seed = Math.imul(seed, 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < width * 1.5; i++) { const x = Math.abs(next()) * width, tall = 5 + Math.abs(next()) * 22, lean = next() * 8; pen.strokeStyle = `rgba(${20 + Math.abs(next()) * 30}, ${18 + Math.abs(next()) * 26}, ${12}, .9)`; pen.lineWidth = 1 + Math.abs(next()); pen.beginPath(); pen.moveTo(x, 60); pen.quadraticCurveTo(x, 60 - tall * 0.6, x + lean, 60 - tall); pen.stroke(); }
  blades = { width, board }; return board;
}
/** `shadow` and `stick` in the same unit. `mine` draws the visitor's guess in chalk beside a measured shadow. */
export function paintField(draw: CanvasRenderingContext2D, { width, height, top, bottom, phone }: { width: number; height: number; top: number; bottom: number; phone: boolean }, { stick, shadow, guess, measured }: { stick: number; shadow: number; guess: number | null; measured: boolean }) {
  const { floor, tall, foot } = standing({ width, top, bottom, phone }), high = sunHeight(stick, shadow), turn = high * Math.PI / 180, colors = paletteAt(high * 0.55), long = Math.min(ROOM, shadow / stick) * tall, tip = foot + long;
  const air = draw.createLinearGradient(0, 0, 0, floor); air.addColorStop(0, rgb(colors.top, 0.34)); air.addColorStop(0.55, rgb(colors.middle, 0.52)); air.addColorStop(1, rgb(colors.horizon, 0.86)); draw.fillStyle = air; draw.fillRect(0, 0, width, floor);
  // The sun stands on the line from the shadow's end through the stick's top, as far out as the picture allows.
  const reach = Math.min((foot - 26) / Math.cos(turn), (floor - tall - top - 24) / Math.max(0.05, Math.sin(turn))), far = Math.max(tall * 0.35, reach), sun = { x: foot - Math.cos(turn) * far, y: floor - tall - Math.sin(turn) * far };
  const bare = bottom - top < 96; if (!bare) { const glow = draw.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, tall * 2.1); glow.addColorStop(0, rgb(colors.sun, 1, 0.95)); glow.addColorStop(0.08, rgb(colors.sun, 1, 0.5)); glow.addColorStop(0.35, rgb(colors.sun, 1, 0.16)); glow.addColorStop(1, rgb(colors.sun, 1, 0)); draw.fillStyle = glow; draw.fillRect(0, 0, width, floor); draw.fillStyle = "#fffaf0"; draw.beginPath(); draw.arc(sun.x, sun.y, Math.max(9, tall * 0.07), 0, 7); draw.fill(); }
  // Low hills, then the ground in side view.
  draw.fillStyle = rgb(colors.below, 0.42); draw.beginPath(); draw.moveTo(0, floor); for (let x = 0; x <= width + 12; x += 12) draw.lineTo(x, floor - 15 - 7 * Math.sin(x / 170 + 1) - 4 * Math.sin(x / 61)); draw.lineTo(width, floor); draw.fill();
  const earth = draw.createLinearGradient(0, floor, 0, height); earth.addColorStop(0, "#8a6a3e"); earth.addColorStop(0.05, "#5c4427"); earth.addColorStop(0.35, "#2a1e12"); earth.addColorStop(1, "#0b0805"); draw.fillStyle = earth; draw.fillRect(0, floor, width, height - floor); draw.globalAlpha = 0.55; draw.drawImage(grass(Math.ceil(width)), 0, floor - 42, width, 60); draw.globalAlpha = 1;
  // With no room between the words and the steps, the prairie stands alone.
  if (bare) return { x: foot, y: floor, width: 0, height: 0, tip: foot, floor };
  // The shadow, with the soft edge a half-degree sun really gives it.
  const soft = softEdge(stick, shadow) / stick * tall, thick = Math.max(6, tall * 0.045), dark = draw.createLinearGradient(foot, 0, tip + soft / 2, 0), solid = Math.max(0, Math.min(1, (long - soft / 2) / (long + soft / 2))); dark.addColorStop(0, "rgba(10, 7, 12, .96)"); dark.addColorStop(solid, "rgba(10, 7, 12, .9)"); dark.addColorStop(1, "rgba(10, 7, 12, 0)");
  draw.fillStyle = dark; draw.fillRect(foot, floor - 1, long + soft / 2, thick); draw.save(); draw.setLineDash([2, 7]); draw.lineCap = "round"; draw.strokeStyle = "rgba(255, 246, 220, .82)"; draw.lineWidth = 2; draw.beginPath(); draw.moveTo(sun.x + Math.cos(turn) * tall * 0.14, sun.y + Math.sin(turn) * tall * 0.14); draw.lineTo(tip, floor); draw.stroke(); draw.restore();
  // The stick: white and red bands, each a tenth of its length, like a surveyor's pole.
  const wide = Math.max(6, tall * 0.036); for (let i = 0; i < 10; i++) { const bar = draw.createLinearGradient(foot - wide / 2, 0, foot + wide / 2, 0), red = i % 2 === 0; bar.addColorStop(0, red ? "#ff8a66" : "#ffffff"); bar.addColorStop(1, red ? "#8a2c1b" : "#b9ae9c"); draw.fillStyle = bar; draw.fillRect(foot - wide / 2, floor - tall + i * tall / 10, wide, tall / 10 + 0.5); }
  const size = phone ? 15 : 17; if (guess !== null && measured) { const at = foot + Math.min(ROOM, guess / stick) * tall; chalk(draw, [[foot, floor + thick + 11], [at, floor + thick + 11]], 3); write(draw, "My guess", Math.min(width - 8, at), floor + thick + 30, { size: 14, align: "right" }); }
  // The ruler on the ground ends where the hand holds it.
  const rule = floor + thick + 3; if (!measured) chalk(draw, [[foot, rule + 8], [tip, rule + 8]], 3); else { draw.strokeStyle = "#ffe3a6"; draw.lineWidth = 2; draw.beginPath(); draw.moveTo(foot, rule); draw.lineTo(tip, rule); draw.stroke(); }
  draw.fillStyle = "#fff6e0"; draw.shadowColor = "rgba(0, 0, 0, .6)"; draw.shadowBlur = 8; draw.beginPath(); draw.arc(tip, floor + thick / 2, 13, 0, 7); draw.fill(); draw.shadowBlur = 0; draw.strokeStyle = "#5c4427"; draw.lineWidth = 2; draw.beginPath(); for (const way of [-1, 1]) { draw.moveTo(tip + way * 3, floor + thick / 2 - 4); draw.lineTo(tip + way * 7, floor + thick / 2); draw.lineTo(tip + way * 3, floor + thick / 2 + 4); } draw.stroke();
  write(draw, "Stick", foot - wide - 6, floor - tall * 0.42, { size, align: "right", weight: 600 });
  return { x: foot, y: floor - 30, width: ROOM * tall, height: 66, tip, floor };
}

/** Kansas once, on its own board: dark land with a faint light at every town. */
let land: { width: number; hills: HTMLCanvasElement | null; board: HTMLCanvasElement } | null = null;
function darkKansas(map: ArriveMap, wide: number, hills: HTMLCanvasElement | null) {
  const width = Math.round(Math.min(2400, wide)); if (land?.width === width && land.hills === hills) return land.board; const board = document.createElement("canvas"), pen = board.getContext("2d")!, scale = width / map.width; board.width = width; board.height = Math.round(map.height * scale); pen.scale(scale, scale);
  for (const county of map.counties) { const shape = new Path2D(county.path); pen.fillStyle = "#1b2030"; pen.fill(shape); }
  if (hills) { pen.globalCompositeOperation = "source-atop"; pen.drawImage(hills, 0, 0, map.width, map.height); pen.globalCompositeOperation = "source-over"; } pen.strokeStyle = "rgba(120, 140, 190, .28)"; pen.lineWidth = 0.7; for (const county of map.counties) pen.stroke(new Path2D(county.path)); land = { width, hills, board }; return board;
}
export type Lay = Readonly<{ x: number; y: number; scale: number }>;
/** Where the map sits in the room it has. */
export const layMap = (map: ArriveMap, box: Box): Lay => { const scale = Math.min(box.width / map.width, box.height / map.height); return { scale, x: box.x + (box.width - map.width * scale) / 2, y: box.y + (box.height - map.height * scale) / 2 }; };
type Line = Readonly<{ /** The shape of the ground, once it has arrived. */ hills: HTMLCanvasElement | null; lat: number; off: number; each: readonly number[]; town: KitTown; /** How far the line has swept, from 0 at the south edge to 1 at its place. */ swept: number; /** How plainly the real place shows. */ known: number; phone: boolean; towns: readonly KitTown[]; label: string }>;
export function paintLine(draw: CanvasRenderingContext2D, size: { width: number; height: number }, map: ArriveMap, lay: Lay, { hills, lat, off, each, town, swept, known, phone, towns, label }: Line) {
  const { at } = map, { x, y, scale } = lay, px = (lon: number) => x + (at.x + (lon - at.lon) * at.perLon) * scale, free = (north: number) => y + (at.y + (at.lat - north) * at.perLat) * scale, south = 36.7;
  // A line far outside Kansas waits at the edge of the picture, and the words say how far it really is.
  const least = y - 26, most = y + map.height * scale + 26, py = (north: number) => Math.max(least, Math.min(most, free(north)));
  const bed = draw.createRadialGradient(size.width / 2, y + map.height * scale / 2, 0, size.width / 2, y + map.height * scale / 2, size.width * 0.7); bed.addColorStop(0, "#0d1322"); bed.addColorStop(1, "#05070d"); draw.fillStyle = bed; draw.fillRect(0, 0, size.width, size.height);
  draw.drawImage(darkKansas(map, map.width * scale * Math.min(2, devicePixelRatio || 1), hills), x, y, map.width * scale, map.height * scale);
  const now = south + (lat - south) * swept, line = py(now), left = Math.max(0, x - 40), right = Math.min(size.width, x + map.width * scale + 40);
  // How far off it could be, as a soft band around the line.
  if (swept >= 1) { const up = py(lat + off), down = py(lat - off), band = draw.createLinearGradient(0, up, 0, down); band.addColorStop(0, "rgba(244, 238, 224, 0)"); band.addColorStop(0.25, "rgba(244, 238, 224, .15)"); band.addColorStop(0.75, "rgba(244, 238, 224, .15)"); band.addColorStop(1, "rgba(244, 238, 224, 0)"); draw.globalAlpha = Math.min(1, known * 2); draw.fillStyle = band; draw.fillRect(left, up, right - left, down - up); draw.globalAlpha = 1; }
  // Towns light as the line passes over them, and stay lit when it stops on them.
  const near = 7 / 69; draw.globalCompositeOperation = "lighter"; for (const item of towns) { const gap = Math.abs(item.lat - now), lit = Math.max(0, 1 - gap / (swept < 1 ? 0.16 : near)), big = (0.9 + Math.min(4.2, Math.sqrt(item.people) / 70)) * (phone ? 0.72 : 1), tx = px(item.lon), ty = free(item.lat); draw.fillStyle = `rgba(255, ${196 + lit * 40}, ${112 + lit * 90}, ${0.26 + lit * 0.74})`; draw.beginPath(); draw.arc(tx, ty, big * (1 + lit * 0.9), 0, 7); draw.fill(); if (lit > 0.05) { const halo = draw.createRadialGradient(tx, ty, 0, tx, ty, big * 8); halo.addColorStop(0, `rgba(255, 206, 120, ${0.5 * lit})`); halo.addColorStop(1, "rgba(255, 206, 120, 0)"); draw.fillStyle = halo; draw.beginPath(); draw.arc(tx, ty, big * 8, 0, 7); draw.fill(); } } draw.globalCompositeOperation = "source-over";
  for (const value of swept >= 1 && each.length > 1 ? each : []) chalk(draw, [[left, py(value)], [right, py(value)]], 1.2); chalk(draw, [[left, line], [right, line]], phone ? 3.4 : 4.4);
  const taken: [number, number, number, number][] = [], put = (text: string, tx: number, ty: number, look: NonNullable<Parameters<typeof write>[4]>, must = false) => { const wide = text.length * (look.size ?? 15) * 0.55 + 10, from = look.align === "right" ? tx - wide : look.align === "center" ? tx - wide / 2 : tx, box: [number, number, number, number] = [from, ty - 18, from + wide, ty + 6]; if (!must && (from < 4 || from + wide > size.width - 4 || taken.some(other => box[0] < other[2] && other[0] < box[2] && box[1] < other[3] && other[1] < box[3]))) return; taken.push(box); write(draw, text, tx, ty, look); };
  if (known > 0) {
    draw.globalAlpha = known; const tx = px(town.lon), ty = free(town.lat), low = ty > line, side = tx > size.width * 0.6 ? "right" : "left" as const; draw.strokeStyle = "#ffdf9a"; draw.lineWidth = 3; draw.shadowColor = "rgba(255, 210, 130, .9)"; draw.shadowBlur = 14; draw.beginPath(); draw.arc(tx, ty, phone ? 9 : 12, 0, 7); draw.stroke(); if (Math.abs(ty - line) > 16) { draw.lineWidth = 1.5; draw.beginPath(); draw.moveTo(tx, ty + (low ? -12 : 12)); draw.lineTo(tx, line); draw.stroke(); } draw.shadowBlur = 0;
    put(town.name, tx + (side === "left" ? 18 : -18), ty + (low ? 20 : -8), { size: phone ? 15 : 18, weight: 700, color: "#ffe9b8", align: side, back: "rgba(7, 10, 18, .72)" }, true);
    put(label, left + (phone ? 8 : 50), line - 10, { size: phone ? 15 : 19, weight: 700, color: "#f7f0e0", back: "rgba(7, 10, 18, .72)" }, true);
    for (const item of [...towns].filter(item => item.id !== town.id && Math.abs(item.lat - lat) < near).sort((a, b) => b.people - a.people).slice(0, phone ? 5 : 14)) put(item.name, px(item.lon), free(item.lat) + (item.lat > lat ? -9 : 21), { size: phone ? 13 : 15, color: "#ffeccb", align: "center" }); draw.globalAlpha = 1;
  }
}
