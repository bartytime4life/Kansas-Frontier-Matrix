// Draws the Storm Counter: a storm sky with every recorded tornado hanging from the cloud under its decade, one small funnel
// each. The strongest hang highest, so leaving out the weak ones draws the bottom of the crowd back up into the cloud.
import { chalk, write, type Area, type Box } from "./stage";
import { countIn, type Decade, type Least } from "./storms-model";

export const RATING_COLORS = ["#a9c9bb", "#7fd3b0", "#f3d67e", "#ff9d57"] as const, STEEP = 1400, SCALES = [STEEP, 430, 205, 62] as const;
const RATED = [5, 4, 3, 2, 1, 0], colorOf = (rating: number) => rating === 6 ? "#77857f" : RATING_COLORS[Math.min(3, rating)];
let puff: HTMLCanvasElement | null = null;
function cloud() {
  if (puff) return puff; puff = document.createElement("canvas"); puff.width = 1200; puff.height = 290; const pen = puff.getContext("2d")!; let roll = 5; const dice = () => (roll = (roll * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 300; i++) { const x = dice() * 1200, deep = dice(), y = deep * 158, size = 34 + dice() * 60; const light = 30 + deep * 62 + dice() * 20; for (const at of [x - 1200, x, x + 1200]) { const blob = pen.createRadialGradient(at, y, 0, at, y + 5, size); blob.addColorStop(0, `rgba(${light * 0.86}, ${light * 1.06}, ${light}, .5)`); blob.addColorStop(1, `rgba(${light * 0.86}, ${light * 1.06}, ${light}, 0)`); pen.fillStyle = blob; pen.fillRect(at - size, y - size, size * 2, size * 2); } } return puff;
}
export function paintSky(draw: CanvasRenderingContext2D, { width, height, bottom }: Pick<Area, "width" | "height" | "bottom">, base: number, seconds: number) {
  const sky = draw.createLinearGradient(0, 0, 0, bottom); sky.addColorStop(0, "#0c1513"); sky.addColorStop(0.3, "#1b2e2a"); sky.addColorStop(0.72, "#3f5f50"); sky.addColorStop(1, "#8b9b6d"); draw.fillStyle = sky; draw.fillRect(0, 0, width, height);
  const tall = (base + 40) * 1.28, wide = Math.max(width, 900), slide = (seconds * 5) % wide; for (const at of [-slide, wide - slide]) draw.drawImage(cloud(), at, -26, wide + 1, tall); const shade = draw.createLinearGradient(0, 0, 0, base); shade.addColorStop(0, "rgba(7, 12, 11, .82)"); shade.addColorStop(0.75, "rgba(7, 12, 11, .3)"); shade.addColorStop(1, "rgba(7, 12, 11, 0)"); draw.fillStyle = shade; draw.fillRect(0, 0, width, base);
  draw.fillStyle = "#0a0f0c"; draw.beginPath(); draw.moveTo(0, bottom + 2); for (let x = 0; x <= width + 20; x += 20) draw.lineTo(x, bottom - 3 - Math.sin(x / 170) * 3 - Math.sin(x / 61) * 1.4); draw.lineTo(width, height); draw.lineTo(0, height); draw.fill();
}
const stamps = new Map<string, HTMLCanvasElement>();
/** One tornado: a funnel, wide where it leaves the cloud. */
function funnel(color: string, size: number) { const key = `${color}${size.toFixed(1)}`, had = stamps.get(key); if (had) return had; const made = document.createElement("canvas"), pen = made.getContext("2d")!; made.width = Math.ceil(size * 2) + 2; made.height = Math.ceil(size * 2.5) + 2; pen.scale(2, 2); pen.fillStyle = color; pen.beginPath(); pen.moveTo(size * 0.06, 0); pen.quadraticCurveTo(size * 0.4, size * 0.4, size * 0.46, size * 1.2); pen.lineTo(size * 0.56, size * 1.2); pen.quadraticCurveTo(size * 0.6, size * 0.4, size * 0.92, 0); pen.fill(); stamps.set(key, made); return made; }
export const columnOf = (box: Box, columns: number, at: number) => { const wide = box.width / columns; return { x: box.x + at * wide + wide * 0.1, width: wide * 0.8 }; };
export const countY = (box: Box, count: number) => box.y + count / STEEP * box.height;

export function paintDecades(draw: CanvasRenderingContext2D, box: Box, decades: readonly Decade[], { shown, least, lengths, steep, seconds, quiet, phone, between }: { /** 0 to 1 for each decade: how far it has come down. */ shown: readonly number[]; least: Least; /** How many hang now, while the count is changing. */ lengths: readonly number[]; /** How many tornadoes the full height stands for. */ steep: number; seconds: number; quiet: boolean; phone: boolean; /** Drawn over the columns and under their numbers. */ between?: () => void }) {
  const each = box.width / decades.length * 0.8; let across = 3; while (across < 30 && (steep / across) * (each / across) * 1.02 > box.height) across++; const size = each / across, rows = box.height / (steep / across), small = phone || box.height < 170;
  decades.forEach((decade, at) => {
    const { x } = columnOf(box, decades.length, at), order = [...RATED, 6].flatMap(rating => Array.from({ length: decade.ratings[rating] }, () => rating)), many = Math.round(lengths[at] * shown[at]);
    for (let i = 0; i < Math.min(many, order.length); i++) { const row = Math.floor(i / across), sway = quiet ? 0 : Math.sin(seconds * 0.9 + at * 1.3 + row * 0.028) * Math.min(row * rows, 340) * 0.013; draw.drawImage(funnel(colorOf(order[i]), size), x + (i % across) * size + sway, box.y + row * rows, size, Math.max(size * 1.2, rows * 1.02)); }
  });
  between?.(); decades.forEach((decade, at) => {
    const { x, width } = columnOf(box, decades.length, at), many = Math.round(lengths[at] * shown[at]);
    const label = { size: phone ? 13 : 16, weight: 700, color: "#f3f7ef", align: "center" as const }, middle = x + width / 2; if (shown[at] > 0.98) write(draw, countIn(decade, least).toLocaleString("en-US"), middle, box.y + Math.ceil(many / across) * rows + (small ? 17 : 25), { ...label, size: small ? 15 : 21, back: "rgba(14, 24, 20, .66)" });
    write(draw, decade.whole ? phone ? `’${decade.name.slice(2)}` : decade.name : phone ? "’20–25" : `${decade.from}–${String(decade.from + decade.years - 1).slice(2)}`, middle, box.y + box.height + (phone ? 20 : 25), label); if (!decade.whole && shown[at] > 0.98) write(draw, phone ? `${decade.years} yrs` : `${decade.years} years so far`, middle, box.y + box.height + (phone ? 36 : 44), { size: phone ? 12.5 : 14, color: "#dfe8d8", align: "center" });
  });
}
/** The guess: a chalk line from the count in the 1950s to where the visitor thinks the 2000s will hang. */
export function paintGuess(draw: CanvasRenderingContext2D, box: Box, columns: number, from: number, guess: number, held: boolean) {
  const a = columnOf(box, columns, 0), b = columnOf(box, columns, 5), ax = a.x + a.width + 4, bx = b.x + b.width / 2, ay = countY(box, from), by = countY(box, guess); chalk(draw, Array.from({ length: 24 }, (_, i): [number, number] => [ax + (bx - ax) * i / 23, ay + (by - ay) * i / 23]), 4); chalk(draw, [[b.x - 6, by], [bx, by], [b.x + b.width + 6, by]], 5);
  if (held) { draw.fillStyle = "#f4eee0"; draw.beginPath(); draw.arc(bx, by, 15, 0, 7); draw.fill(); draw.fillStyle = "#1c2b26"; for (const side of [-1, 1]) { draw.beginPath(); draw.moveTo(bx - 5, by + side * 3.5); draw.lineTo(bx + 5, by + side * 3.5); draw.lineTo(bx, by + side * 10); draw.fill(); } }
  // While it moves the number stays by the hand; afterwards it goes under the short columns, clear of the counts.
  const c = columnOf(box, columns, 3), tx = held ? bx - 2 : c.x, ty = held ? by : ay + (by - ay) * (tx - ax) / (bx - ax); write(draw, `My guess ${guess.toLocaleString("en-US")}`, tx, ty + (ty > box.y + box.height - 50 ? -24 : held ? 38 : 28), { size: 16, weight: 600, color: "#f4eee0", align: "center", back: "rgba(14, 24, 20, .8)" });
}
