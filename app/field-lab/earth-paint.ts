// Draws how two shadows give the size of the Earth, the way Eratosthenes did it: two sticks under the same sun, their lines
// carried down to the middle of the Earth, and the slice between them laid around the circle until it closes.
import { chalk, write } from "./stage";

const RAD = Math.PI / 180, SIDE = 1100;
let globe: HTMLCanvasElement | null = null;
/** The Earth at a Kansas noon, seen from above the Pacific: the sun is on the right and Kansas is at that edge. */
function earth(land: string, sunNorth: number) {
  if (globe?.dataset.sun === sunNorth.toFixed(1)) return globe; const board = document.createElement("canvas"), pen = board.getContext("2d")!, r = SIDE / 2 - 20; board.width = board.height = SIDE; board.dataset.sun = sunNorth.toFixed(1); pen.translate(SIDE / 2, SIDE / 2);
  pen.beginPath(); pen.arc(0, 0, r, 0, 7); pen.clip(); const sea = pen.createRadialGradient(r * 0.5, -r * 0.2, 0, 0, 0, r); sea.addColorStop(0, "#49b4e6"); sea.addColorStop(0.6, "#2076ad"); sea.addColorStop(1, "#124a78"); pen.fillStyle = sea; pen.fillRect(-r, -r, r * 2, r * 2);
  pen.save(); pen.scale(r / 1000, r / 1000); const shape = new Path2D(land); pen.fillStyle = "#8fae5c"; pen.fill(shape, "evenodd"); pen.strokeStyle = "rgba(214, 226, 170, .55)"; pen.lineWidth = 2.4; pen.stroke(shape); pen.restore();
  pen.save(); pen.rotate(-sunNorth * RAD); const night = pen.createLinearGradient(-r, 0, r, 0); night.addColorStop(0, "rgba(3, 7, 20, .84)"); night.addColorStop(0.46, "rgba(3, 7, 20, .7)"); night.addColorStop(0.58, "rgba(3, 7, 20, .22)"); night.addColorStop(0.8, "rgba(2, 5, 14, 0)"); pen.fillStyle = night; pen.fillRect(-r * 1.5, -r * 1.5, r * 3, r * 3); pen.restore(); globe = board; return board;
}
export type EarthShow = Readonly<{ land: string; /** Real latitudes, south first. */ latitudes: readonly [number, number]; names: readonly [string, string]; /** The angle the two shadows gave. */ angle: number; sunNorth: number; around: number; miles: number; seconds: number; phone: boolean; quiet: boolean }>;
/** How long each part lasts, in seconds: the two sticks, going down to the middle, and laying the slices around. */
export const PARTS = { sticks: 3.4, down: 3.2, around: 6.2, end: 1.4 } as const;
export const SHOW = PARTS.sticks + PARTS.down + PARTS.around + PARTS.end;
const clamp = (t: number) => Math.min(1, Math.max(0, t)), ease = (t: number) => { const x = clamp(t); return x * x * x * (x * (x * 6 - 15) + 10); };
/** The miles laid down so far. */
export const laid = (around: number, seconds: number) => around * ease((seconds - PARTS.sticks - PARTS.down) / PARTS.around);

export function paintEarth(draw: CanvasRenderingContext2D, { width, height, top, bottom }: { width: number; height: number; top: number; bottom: number }, { land, latitudes: [south, north], names, angle, sunNorth, around, miles, seconds, phone, quiet }: EarthShow) {
  const room = Math.min(width * 0.84, bottom - top - 44) / 2, middle = { x: width / 2, y: (top + bottom) / 2 }, zoom = quiet ? 1 : ease((seconds - PARTS.sticks) / PARTS.down), mid = (south + north) / 2;
  // Close in, the two sticks stand three fifths of the screen apart. The view then falls back until the whole Earth is in it.
  const close = width * (phone ? 0.58 : 0.46) / ((north - south) * RAD), r = Math.exp(Math.log(close) + (Math.log(room) - Math.log(close)) * zoom), tilt = (90 - mid) * RAD * (1 - zoom), spot = (lat: number, far = 1): [number, number] => { const a = lat * RAD; return [Math.cos(a) * far, -Math.sin(a) * far]; };
  const pin = spot(mid), look = [pin[0] * (1 - zoom), pin[1] * (1 - zoom)], sin = Math.sin(-tilt), cos = Math.cos(-tilt), ground = middle.y + (bottom - top) * 0.2 * (1 - zoom), at = ([x, y]: readonly [number, number]): [number, number] => { const a = x - look[0], b = y - look[1]; return [middle.x + (a * cos - b * sin) * r, ground + (a * sin + b * cos) * r]; };
  const space = draw.createLinearGradient(0, 0, 0, height); space.addColorStop(0, "#04060d"); space.addColorStop(1, "#070b16"); draw.fillStyle = space; draw.fillRect(0, 0, width, height); const core = at([0, 0]);
  // Sunlight, straight across. The sun is so far away that its rays arrive side by side.
  const ray = [-Math.cos(sunNorth * RAD), Math.sin(sunNorth * RAD)] as const, turned = Math.atan2(ray[0] * sin + ray[1] * cos, ray[0] * cos - ray[1] * sin), fade = 1 - zoom * 0.55; draw.save(); draw.translate(middle.x, ground); draw.rotate(turned); const long = Math.hypot(width, height); draw.strokeStyle = `rgba(255, 214, 130, ${0.2 * fade})`; draw.lineWidth = 2; for (let y = -long; y <= long; y += phone ? 34 : 46) { draw.beginPath(); draw.moveTo(-long, y); draw.lineTo(long, y); draw.stroke(); } draw.restore();
  const done = quiet ? 1 : laid(1, seconds), slices = 360 / angle, filled = done * 360, picture = earth(land, sunNorth), cover = r * SIDE / (SIDE - 40);
  const disk = (alpha: number) => { draw.save(); draw.globalAlpha = alpha; draw.translate(core[0], core[1]); draw.rotate(-tilt); draw.drawImage(picture, -cover, -cover, cover * 2, cover * 2); draw.restore(); };
  if (zoom < 0.999 && r > 4000) { const soil = draw.createLinearGradient(0, ground, 0, height); soil.addColorStop(0, "#5c4427"); soil.addColorStop(0.12, "#2e2115"); soil.addColorStop(1, "#0c0906"); draw.fillStyle = soil; draw.beginPath(); draw.arc(core[0], core[1], r, 0, 7); draw.fill(); }
  else { draw.fillStyle = "#0a1120"; draw.beginPath(); draw.arc(core[0], core[1], r, 0, 7); draw.fill(); disk(0.16); draw.strokeStyle = "rgba(150, 190, 230, .35)"; draw.lineWidth = 1.5; draw.beginPath(); draw.arc(core[0], core[1], r, 0, 7); draw.stroke(); }
  const start = -north * RAD - tilt; // The slices go around from Kansas, over the pole and back.
  if (done > 0) {
    draw.save(); draw.beginPath(); draw.moveTo(...core); draw.arc(core[0], core[1], r * 1.02, -south * RAD - tilt - filled * RAD, -south * RAD - tilt); draw.closePath(); draw.clip(); disk(1); draw.restore(); if (done < 1) { draw.strokeStyle = "rgba(255, 244, 214, .5)"; draw.lineWidth = 1; for (let i = 0; i <= done * slices; i++) { const turn = -south * RAD - tilt - i * angle * RAD; draw.beginPath(); draw.moveTo(...core); draw.lineTo(core[0] + Math.cos(turn) * r, core[1] + Math.sin(turn) * r); draw.stroke(); } }
    const rim = draw.createRadialGradient(core[0], core[1], r * 0.98, core[0], core[1], r * 1.1); rim.addColorStop(0, `rgba(120, 190, 255, ${0.42 * done})`); rim.addColorStop(1, "rgba(120, 190, 255, 0)"); if (done > 0.97) { draw.fillStyle = rim; draw.beginPath(); draw.arc(core[0], core[1], r * 1.1, 0, 7); draw.moveTo(core[0] + r * 0.985, core[1]); draw.arc(core[0], core[1], r * 0.985, 0, 7); draw.fill("evenodd"); }
  }
  // Each stick's line, carried straight down to the middle of the Earth.
  const reach = clamp((seconds - PARTS.sticks * 0.7) / (PARTS.sticks * 0.3 + PARTS.down * 0.9)), gone = quiet ? 0 : 1 - clamp((done - 0.9) * 10); if (gone > 0) for (const lat of [south, north]) { const [a, b] = [at(spot(lat)), at(spot(lat, 1 - reach))]; draw.globalAlpha = gone; draw.strokeStyle = "#fff3d2"; draw.lineWidth = 2.5; draw.beginPath(); draw.moveTo(...a); draw.lineTo(...b); draw.stroke(); draw.globalAlpha = 1; }
  // Sticks and their shadows while they are close enough to see. They are drawn far too tall, and the page says so.
  const show = 1 - clamp(zoom * 3.2); if (show > 0) {
    const tall = Math.min(phone ? 96 : 150, (ground - top) * 0.55) / r; draw.globalAlpha = show; for (const [i, lat] of [south, north].entries()) {
      const a = lat * RAD, foot = spot(lat), tip = spot(lat, 1 + tall), lean = lat - sunNorth, shade = tall * Math.tan(lean * RAD), end: [number, number] = [foot[0] - Math.sin(a) * shade, foot[1] - Math.cos(a) * shade], [fx, fy] = at(foot), [tx, ty] = at(tip), [ex, ey] = at(end);
      draw.strokeStyle = "rgba(6, 4, 8, .95)"; draw.lineWidth = 8; draw.lineCap = "butt"; draw.beginPath(); draw.moveTo(fx, fy + 3); draw.lineTo(ex, ey + 3); draw.stroke(); draw.strokeStyle = "#ffd98a"; draw.lineWidth = 2.5; draw.beginPath(); draw.moveTo(tx - (ex - tx) * 1.5, ty - (ey - ty) * 1.5); draw.lineTo(ex, ey); draw.stroke(); draw.strokeStyle = "#ff8a66"; draw.lineWidth = 8; draw.beginPath(); draw.moveTo(fx, fy); draw.lineTo(tx, ty); draw.stroke(); draw.strokeStyle = "#fff"; draw.setLineDash([8, 8]); draw.stroke(); draw.setLineDash([]);
      write(draw, names[i], fx, fy + 34, { size: phone ? 16 : 20, weight: 700, color: "#ffe9b8", align: "center", back: "#3a2a1a" });
    } const [sx, sy] = at(spot(south)), [nx] = at(spot(north)); chalk(draw, [[sx, sy + 52], [nx, sy + 52]], 2.4); write(draw, `${Math.round(miles)} miles`, (sx + nx) / 2, sy + 76, { size: phone ? 16 : 19, weight: 600, align: "center" }); draw.globalAlpha = 1;
  }
  if (zoom > 0.75 && done < 0.9) { const turn = (start - south * RAD - tilt) / 2; draw.globalAlpha = clamp((zoom - 0.75) * 5) * (1 - clamp((done - 0.75) * 7)); write(draw, `${angle.toFixed(1)}°`, core[0] + Math.cos(turn) * r * 0.42, core[1] + Math.sin(turn) * r * 0.42 - (phone ? 26 : 34), { size: phone ? 20 : 26, weight: 700, color: "#fff3d2", align: "center", back: "rgba(4, 6, 13, .7)" }); write(draw, `${Math.round(miles)} miles`, Math.min(width - 8, core[0] + Math.cos(turn) * r * 1.06), core[1] + Math.sin(turn) * r * 1.06 - 6, { size: phone ? 15 : 19, weight: 700, color: "#ffe9b8", align: phone ? "right" : "left" }); draw.globalAlpha = 1; }
  // At the end, the visitor's Earth in chalk around the real one, both at the same scale.
  const last = quiet ? 1 : ease((seconds - PARTS.sticks - PARTS.down - PARTS.around + 0.2) / PARTS.end); if (last > 0) { const mine = r * around / 24_860, ring: [number, number][] = Array.from({ length: 181 }, (_, i) => [core[0] + Math.cos(i * 2 * RAD) * mine, core[1] + Math.sin(i * 2 * RAD) * mine]); draw.globalAlpha = last; chalk(draw, ring, 4); draw.globalAlpha = 1; }
}
