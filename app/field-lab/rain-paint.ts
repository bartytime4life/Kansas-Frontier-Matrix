// Draws the field: one plant for each harvest, as tall as its yield, under a streak of rain as long as that year's rain in
// the window. The rain always runs from driest to wettest, so the eye only has to ask whether the plants do the same.
import { heapShape } from "./luck";
import type { Crop, Study } from "./rain-model";

export type Field = Readonly<{ width: number; height: number; left: number; right: number; sky: number; rainEnd: number; ground: number; tall: number }>;
export type Plant = { x: number; high: number; rain: number; over: number; lit: number; lean: number };
const mixed = (a: readonly number[], b: readonly number[], t: number) => a.map((part, i) => Math.round(part + (b[i] - part) * t));
/** Rust below the usual harvest, wheat gold at it and pale gold above. */
export const plantColor = (over: number) => over < 0 ? mixed([232, 178, 76], [168, 74, 38], Math.min(1, -over * 1.25)) : mixed([232, 178, 76], [255, 226, 142], Math.min(1, over * 1.2));

/** A head of wheat, drawn once for each of seven colors and then stamped. */
const heads = new Map<string, HTMLCanvasElement>();
function head(shade: number): HTMLCanvasElement {
  const name = String(shade), had = heads.get(name); if (had) return had;
  const made = document.createElement("canvas"), pen = made.getContext("2d")!, color = plantColor(shade / 3), css = (alpha: number, dark = 1) => `rgba(${color.map(part => Math.round(part * dark)).join(", ")}, ${alpha})`; made.width = 128; made.height = 300; pen.translate(64, 0); pen.lineCap = "round";
  const haze = pen.createRadialGradient(0, 160, 4, 0, 160, 64); haze.addColorStop(0, css(0.2)); haze.addColorStop(1, css(0)); pen.save(); pen.translate(0, -160); pen.scale(1, 2); pen.translate(0, 0); pen.fillStyle = haze; pen.fillRect(-64, 60, 128, 200); pen.restore();
  pen.lineWidth = 1.6; for (let i = 0; i < 9; i++) for (const side of [-1, 1]) { const y = 126 + i * 17; pen.strokeStyle = css(0.6); pen.beginPath(); pen.moveTo(side * 9, y); pen.quadraticCurveTo(side * (18 + i * 0.8), y - 50, side * (15 + i * 2.6), y - 104 + i * 5); pen.stroke(); }
  for (let i = 0; i < 10; i++) for (const side of [-1, 1]) { const y = 112 + i * 17.4, size = 0.72 + 0.4 * Math.sin(((i + 1.4) / 11.4) * Math.PI); pen.save(); pen.translate(side * 11 * size, y); pen.rotate(side * 0.42); pen.scale(size, size); const seed = pen.createLinearGradient(-9, 0, 9, 0); seed.addColorStop(side < 0 ? 0 : 1, css(1, 0.62)); seed.addColorStop(side < 0 ? 0.75 : 0.25, css(1, 1.08)); pen.fillStyle = seed; pen.beginPath(); pen.ellipse(0, 0, 9.5, 17, 0, 0, 7); pen.fill(); pen.restore(); }
  pen.fillStyle = css(1, 1.04); pen.beginPath(); pen.ellipse(0, 102, 7, 15, 0, 0, 7); pen.fill(); heads.set(name, made); return made;
}
const ears = new Map<string, HTMLCanvasElement>();
function ear(shade: number): HTMLCanvasElement {
  const name = String(shade), had = ears.get(name); if (had) return had;
  const made = document.createElement("canvas"), pen = made.getContext("2d")!, color = plantColor(shade / 3), css = (dark: number) => `rgb(${color.map(part => Math.min(255, Math.round(part * dark))).join(", ")})`; made.width = 60; made.height = 150; pen.translate(30, 0);
  pen.save(); pen.beginPath(); pen.ellipse(0, 72, 20, 64, 0, 0, 7); pen.clip(); pen.fillStyle = css(0.5); pen.fillRect(-30, 0, 60, 150); for (let row = 0; row < 17; row++) for (let k = -3; k <= 3; k++) { pen.fillStyle = css(1.06 - Math.abs(k) * 0.16); pen.beginPath(); pen.ellipse(k * 6.6, 10 + row * 7.8, 3, 3.6, 0, 0, 7); pen.fill(); } pen.restore();
  for (const side of [-1, 1]) { pen.fillStyle = side < 0 ? "#5c7a34" : "#7c9a46"; pen.beginPath(); pen.moveTo(0, 148); pen.quadraticCurveTo(side * 34, 112, side * 20, 44); pen.quadraticCurveTo(side * 14, 100, 0, 148); pen.fill(); } ears.set(name, made); return made;
}

export function paintField(draw: CanvasRenderingContext2D, field: Field, plants: readonly Plant[], crop: Crop, { usual, rainShown, words }: Readonly<{ usual: number; rainShown: number; words: number }>) {
  const { width, left, right, sky, ground } = field, space = (right - left) / plants.length, wide = Math.min(crop === "wheat" ? 22 : 15, Math.max(crop === "wheat" ? 9 : 6, space * 1.5));
  const soil = draw.createLinearGradient(0, ground, 0, ground + 46); soil.addColorStop(0, "#3b2817"); soil.addColorStop(0.2, "#1d130b"); soil.addColorStop(1, "rgba(5, 4, 3, 0)"); draw.fillStyle = soil; draw.fillRect(0, ground, width, 46);
  // Rain: a streak for each year, brightest at its falling end.
  if (rainShown > 0) for (const plant of plants) {
    const long = plant.rain * rainShown; if (long < 1) continue; const streak = draw.createLinearGradient(0, sky, 0, sky + long), thick = Math.max(1.6, Math.min(5, space * 0.36)); streak.addColorStop(0, "rgba(52, 116, 168, .14)"); streak.addColorStop(1, `rgba(120, 206, 255, ${0.78 * plant.lit})`);
    draw.strokeStyle = streak; draw.lineWidth = thick; draw.lineCap = "round"; draw.beginPath(); draw.moveTo(plant.x, sky); draw.lineTo(plant.x, sky + long); draw.stroke(); draw.fillStyle = `rgba(196, 234, 255, ${plant.lit})`; draw.beginPath(); draw.arc(plant.x, sky + long, thick * 0.85, 0, 7); draw.fill();
  }
  for (const plant of plants) {
    const top = ground - plant.high, x = plant.x, bend = plant.lean * 10, [r, g, b] = plantColor(plant.over), shade = Math.max(-3, Math.min(3, Math.round(plant.over * 3))); draw.globalAlpha = plant.lit;
    if (crop === "wheat") {
      const big = wide * 1.9, tall = (big * 300) / 128, stem = draw.createLinearGradient(0, top, 0, ground); stem.addColorStop(0, `rgb(${r}, ${g}, ${b})`); stem.addColorStop(1, "#4d4a1f"); draw.strokeStyle = stem; draw.lineWidth = Math.max(1, wide * 0.1); draw.lineCap = "round"; draw.beginPath(); draw.moveTo(x, ground); draw.quadraticCurveTo(x, ground - plant.high * 0.5, x + bend, top + tall * 0.55); draw.stroke();
      if (space > 8) for (const [at, side] of [[0.3, 1], [0.46, -1]] as const) { const y = ground - plant.high * at; draw.strokeStyle = "rgba(142, 134, 58, .8)"; draw.lineWidth = wide * 0.13; draw.beginPath(); draw.moveTo(x, y); draw.quadraticCurveTo(x + side * wide * 0.5, y - wide * 1.5, x + side * wide * 1.0, y - wide * 0.7); draw.stroke(); }
      // The tip of the head, not of its beard, stands at the harvest's height.
      draw.save(); draw.translate(x + bend, top); draw.rotate(plant.lean * 0.5); draw.drawImage(head(shade), -big / 2, (-88 / 300) * tall, big, tall); draw.restore();
    } else {
      const stem = draw.createLinearGradient(0, top, 0, ground); stem.addColorStop(0, "#a5b257"); stem.addColorStop(1, "#3f5423"); draw.strokeStyle = stem; draw.lineWidth = Math.max(1.6, wide * 0.24); draw.beginPath(); draw.moveTo(x, ground); draw.lineTo(x + bend * 0.5, top); draw.stroke();
      for (let i = 0; i < 6; i++) { const y = ground - plant.high * (0.2 + i * 0.13), side = i % 2 ? 1 : -1, reach = wide * (1.25 - i * 0.09); draw.strokeStyle = i % 2 ? "rgba(118, 150, 62, .92)" : "rgba(84, 116, 46, .92)"; draw.lineWidth = Math.max(1, wide * 0.17); draw.beginPath(); draw.moveTo(x, y); draw.quadraticCurveTo(x + side * reach * 0.6, y - wide * 1.4, x + side * reach, y - wide * 0.2); draw.stroke(); }
      const size = wide * 0.95; draw.drawImage(ear(shade), x + wide * 0.02, ground - plant.high * 0.62, size, size * 2.5); draw.strokeStyle = `rgb(${r}, ${g}, ${b})`; draw.lineWidth = Math.max(1, wide * 0.09); for (const side of [-1, 0, 1]) { draw.beginPath(); draw.moveTo(x + bend * 0.5, top + wide * 0.8); draw.quadraticCurveTo(x + side * wide * 0.2, top + wide * 0.2, x + side * wide * 0.42, top); draw.stroke(); }
    }
  }
  draw.globalAlpha = 1;
  if (words > 0) { draw.strokeStyle = `rgba(244, 238, 226, ${0.62 * words})`; draw.lineWidth = 1.5; draw.setLineDash([3, 7]); draw.beginPath(); draw.moveTo(left - space / 2, ground - usual); draw.lineTo(right + space / 2, ground - usual); draw.stroke(); draw.setLineDash([]); }
}

/** The shuffles as grains that pile up where each one landed, and the real harvests' own grain. */
/** Where the line for the real years ends, with room above it for its name. */
export const luckTop = ({ sky, ground }: Pick<Field, "sky" | "ground">) => Math.max(sky + 24, sky + (ground - sky) * 0.13);
export function paintLuck(draw: CanvasRenderingContext2D, field: Field, results: readonly number[], dropped: number, real: number, realDown: number, crop: Crop) {
  const { left, right, ground, sky } = field, { bins, across } = heapShape(results, right - left, ground - sky), most = new Array<number>(bins).fill(0); for (const value of results) most[Math.min(bins - 1, Math.floor(value * bins))]++;
  const cell = (right - left) / bins, size = cell / across, rows = Math.max(...most) / across, step = Math.min(size, ((ground - sky) * 0.78) / rows), stack = new Array<number>(bins).fill(0);
  for (let i = 0; i < Math.min(results.length, dropped); i++) {
    const bin = Math.min(bins - 1, Math.floor(results[i] * bins)), at = stack[bin]++, x = left + bin * cell + ((at % across) + 0.5) * size, rest = ground - (Math.floor(at / across) + 0.5) * step, age = Math.min(1, (dropped - i) / 90), y = sky + (rest - sky) * age * age;
    draw.fillStyle = age < 1 ? "#fffaf0" : "rgba(226, 217, 198, .8)"; draw.beginPath(); draw.arc(x, y, Math.max(0.9, Math.min(size, step * 1.3) * 0.44), 0, 7); draw.fill();
  }
  if (realDown > 0) { const x = left + Math.abs(real) * (right - left), t = Math.min(1, realDown), y = sky + (ground - 46 - sky) * t * t; draw.strokeStyle = "#ffe08a"; draw.lineWidth = 3; draw.globalAlpha = t; draw.beginPath(); draw.moveTo(x, ground); draw.lineTo(x, luckTop(field)); draw.stroke(); draw.globalAlpha = 1; draw.save(); draw.translate(x, y); const fit = Math.min(1, (ground - sky) / 300); draw.scale(fit, fit); if (crop === "wheat") draw.drawImage(head(3), -26, -78, 52, 122); else draw.drawImage(ear(3), -18, -46, 36, 90); draw.restore(); }
}

/** The whole field standing still, for the fact card. */
export function stillField(found: Study, field: Field): { plants: Plant[]; usual: number } {
  const most = Math.max(...found.harvest), wettest = Math.max(...found.rain), space = (field.right - field.left) / found.order.length, seat = new Map(found.order.map((year, i) => [year, i]));
  return { usual: (found.usual / most) * field.tall, plants: found.harvest.map((harvest, year) => ({ x: field.left + (seat.get(year)! + 0.5) * space, high: (harvest / most) * field.tall, rain: Math.max(2, (Math.max(0, found.rain[year]) / wettest) * (field.rainEnd - field.sky)), over: (harvest - found.usual) / (found.usual * 0.3), lit: 1, lean: 0 })) };
}
