// Draws the Microscope: a tube of mud, a bright round field with grains drifting across a hairline, and the count so far.
// The grains are drawings of each kind's usual shape. How many there are of each is the record.
import { chalk, write, type Box } from "./stage";
import type { CoreFile } from "./microscope-model";

const GRAIN = 200, made: HTMLCanvasElement[] = [];
export const KIND_COLORS = ["#a3195b", "#58752f", "#6a5a9c", "#b06a1c"] as const;
/** Grass: a smooth ball with one ringed pore. Trees: a pine grain with two air sacs. Sagebrush: three lobes. Others: a spiny ball. */
export function grain(kind: number): HTMLCanvasElement {
  if (made[kind]) return made[kind]; const board = document.createElement("canvas"), pen = board.getContext("2d")!; board.width = board.height = GRAIN; pen.translate(GRAIN / 2, GRAIN / 2);
  const body = (radius: number, light: string, main: string, dark: string, x = 0, y = 0) => { const shade = pen.createRadialGradient(x - radius * 0.34, y - radius * 0.38, radius * 0.08, x, y, radius); shade.addColorStop(0, light); shade.addColorStop(0.55, main); shade.addColorStop(0.92, dark); shade.addColorStop(1, dark); pen.fillStyle = shade; pen.beginPath(); pen.arc(x, y, radius, 0, 7); pen.fill(); };
  if (kind === 0) { body(80, "#ffb3d0", "#d33a7f", "#8c1049"); pen.strokeStyle = "#fbd3e2"; pen.lineWidth = 7; pen.beginPath(); pen.ellipse(24, -22, 17, 15, 0.6, 0, 7); pen.stroke(); pen.fillStyle = "#6d0b38"; pen.beginPath(); pen.ellipse(24, -22, 9, 8, 0.6, 0, 7); pen.fill(); }
  else if (kind === 1) { for (const side of [-1, 1]) { body(43, "#d8e2b4", "#8fa95c", "#4f682b", side * 50, 24); pen.strokeStyle = "rgba(60, 82, 30, .34)"; pen.lineWidth = 2.5; for (let i = 0; i < 6; i++) { pen.beginPath(); pen.arc(side * 50 + Math.cos(i) * 16, 24 + Math.sin(i * 1.7) * 16, 9, 0, 7); pen.stroke(); } } pen.save(); pen.scale(1.18, 0.86); body(52, "#eff3cb", "#a9bd6b", "#5c7431", 0, -20); pen.restore(); }
  else if (kind === 2) { for (let i = 0; i < 3; i++) { const turn = i * Math.PI * 2 / 3 - Math.PI / 2; body(45, "#ded6f5", "#9584c9", "#54468a", Math.cos(turn) * 33, Math.sin(turn) * 33); } pen.strokeStyle = "rgba(58, 46, 102, .75)"; pen.lineWidth = 6; pen.lineCap = "round"; for (let i = 0; i < 3; i++) { const turn = i * Math.PI * 2 / 3 + Math.PI / 6; pen.beginPath(); pen.moveTo(Math.cos(turn) * 10, Math.sin(turn) * 10); pen.lineTo(Math.cos(turn) * 44, Math.sin(turn) * 44); pen.stroke(); } }
  else { pen.fillStyle = "#9a5712"; for (let i = 0; i < 18; i++) { pen.save(); pen.rotate(i * Math.PI / 9); pen.beginPath(); pen.moveTo(-9, -58); pen.lineTo(0, -84); pen.lineTo(9, -58); pen.fill(); pen.restore(); } body(64, "#ffe2b0", "#dc9540", "#9a5712"); pen.fillStyle = "rgba(122, 66, 10, .72)"; for (let i = 0; i < 26; i++) { const far = Math.sqrt((i + 0.5) / 26) * 54, turn = i * 2.4; pen.beginPath(); pen.moveTo(Math.cos(turn) * far - 5, Math.sin(turn) * far + 4); pen.lineTo(Math.cos(turn) * far, Math.sin(turn) * far - 7); pen.lineTo(Math.cos(turn) * far + 5, Math.sin(turn) * far + 4); pen.fill(); } }
  made[kind] = board; return board;
}

/** A seat for every grain, evenly spread over the lens and handed out kind by kind around the clock. */
let sorted: { order: Uint8Array; seats: (readonly [far: number, turn: number, kind: number])[] } | null = null;
function seats(order: Uint8Array) {
  if (sorted?.order === order) return sorted.seats; const n = order.length, kinds = [...order].sort((a, b) => a - b), top = -Math.PI / 2, whole = Math.PI * 2;
  const spots = Array.from({ length: n }, (_, i) => [Math.sqrt((i + 0.5) / n), (i * 2.399963) % whole] as const).sort((a, b) => a[1] - b[1]); sorted = { order, seats: spots.map(([far, turn], i) => [far, turn + top, kinds[i]] as const) }; return sorted.seats;
}
export type Lens = Readonly<{ x: number; y: number; radius: number }>;
/** `seen` can stop between two grains, so the slide glides. */
export function paintLens(draw: CanvasRenderingContext2D, { x, y, radius }: Lens, order: Uint8Array, seen: number, out = 0) {
  const spill = draw.createRadialGradient(x, y, radius * 0.9, x, y, radius * 1.75); spill.addColorStop(0, "rgba(255, 224, 160, .2)"); spill.addColorStop(1, "rgba(255, 224, 160, 0)"); draw.fillStyle = spill; draw.beginPath(); draw.arc(x, y, radius * 1.75, 0, 7); draw.fill();
  draw.fillStyle = "#17130e"; draw.beginPath(); draw.arc(x, y, radius + 13, 0, 7); draw.fill(); draw.strokeStyle = "#4b4338"; draw.lineWidth = 2; draw.beginPath(); draw.arc(x, y, radius + 12, 0, 7); draw.stroke();
  draw.save(); draw.beginPath(); draw.arc(x, y, radius, 0, 7); draw.clip(); const lamp = draw.createRadialGradient(x, y, 0, x, y, radius); lamp.addColorStop(0, "#fffaf0"); lamp.addColorStop(0.7, "#fdeecb"); lamp.addColorStop(1, "#d9b77c"); draw.fillStyle = lamp; draw.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  const step = radius / 6.4, size = radius * 0.33, from = Math.max(0, Math.floor(seen - 8)), to = Math.min(order.length, Math.ceil(seen + 9));
  for (let i = from; i < to; i++) {
    const at = x + (i + 0.5 - seen) * step, chord = Math.sqrt(Math.max(0, 1 - ((at - x) / radius) ** 2)), up = ((i * 0.618034) % 1 - 0.5) * 2, down = y + up * radius * 0.74 * Math.max(0.5, chord), done = i + 0.5 < seen; draw.save(); draw.translate(at, down); draw.globalAlpha = (done ? 0.42 : 1) * (1 - out);
    draw.fillStyle = "rgba(92, 60, 20, .2)"; draw.beginPath(); draw.ellipse(size * 0.05, size * 0.09, size * 0.43, size * 0.4, 0, 0, 7); draw.fill(); draw.rotate(i * 2.4); draw.drawImage(grain(order[i]), -size / 2, -size / 2, size, size); draw.restore();
  }
  // Once all are counted the lens pulls back: every grain at once, sorted by kind, so each kind's slice is its share.
  if (out > 0) { const size2 = radius * 1.7 / Math.sqrt(order.length); draw.globalAlpha = Math.min(1, out * 1.6); seats(order).forEach(([far, turn, kind]) => { const reach = far * radius * 0.92 * (1.5 - out * 0.5); draw.drawImage(grain(kind), x + Math.cos(turn) * reach - size2 / 2, y + Math.sin(turn) * reach - size2 / 2, size2, size2); }); draw.globalAlpha = 1; }
  draw.globalAlpha = 1 - out; draw.strokeStyle = "rgba(38, 26, 14, .82)"; draw.lineWidth = 1.6; draw.beginPath(); draw.moveTo(x, y - radius); draw.lineTo(x, y + radius); draw.stroke(); draw.globalAlpha = 1;
  const rim = draw.createRadialGradient(x, y, radius * 0.8, x, y, radius); rim.addColorStop(0, "rgba(52, 30, 8, 0)"); rim.addColorStop(1, "rgba(52, 30, 8, .62)"); draw.fillStyle = rim; draw.fillRect(x - radius, y - radius, radius * 2, radius * 2); draw.restore();
}

let mud: HTMLCanvasElement | null = null;
function mudSkin() { if (mud) return mud; mud = document.createElement("canvas"); mud.width = 80; mud.height = 800; const pen = mud.getContext("2d")!; pen.fillStyle = "#6e6048"; pen.fillRect(0, 0, 80, 800); let roll = 7; const dice = () => (roll = (roll * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 2600; i++) { const light = dice(); pen.fillStyle = light > 0.5 ? `rgba(190, 172, 134, ${dice() * 0.22})` : `rgba(28, 21, 12, ${dice() * 0.3})`; pen.fillRect(dice() * 80, dice() * 800, 2 + dice() * 22, 1 + dice() * 2.4); } return mud; }
/** Where a depth sits on the tube. */
export const depthY = (file: CoreFile, box: Box, depth: number) => { const top = file.levels[0][0], low = file.levels.at(-1)![0]; return box.y + 12 + (depth - top) / (low - top) * (box.height - 24); };
export function paintCore(draw: CanvasRenderingContext2D, file: CoreFile, box: Box, depth: number, phone: boolean, named = true) {
  const gap = depthY(file, box, file.source.breakCm), { x, y, width, height } = box; draw.save(); draw.beginPath(); draw.roundRect(x, y, width, height, width / 2.6); draw.clip(); draw.drawImage(mudSkin(), 0, 0, 80, 800, x, y, width, height);
  const round = draw.createLinearGradient(x, 0, x + width, 0); round.addColorStop(0, "rgba(0, 0, 0, .66)"); round.addColorStop(0.36, "rgba(255, 238, 200, .13)"); round.addColorStop(1, "rgba(0, 0, 0, .7)"); draw.fillStyle = round; draw.fillRect(x, y, width, height);
  for (const [level] of file.levels) { draw.fillStyle = "rgba(255, 231, 180, .62)"; draw.fillRect(x + width * 0.3, depthY(file, box, level) - 0.6, width * 0.4, 1.2); } draw.restore();
  draw.fillStyle = "#0b0906"; draw.beginPath(); draw.moveTo(x - 2, gap - 3); for (let i = 0; i <= 6; i++) draw.lineTo(x - 2 + (width + 4) * i / 6, gap - 3 + (i % 2 ? 2.5 : -1)); for (let i = 6; i >= 0; i--) draw.lineTo(x - 2 + (width + 4) * i / 6, gap + 4 + (i % 2 ? 2.5 : -1)); draw.fill();
  if (!phone) write(draw, "Time missing here", x + width + 9, gap + 5, { size: 14, color: "#cfc3aa" });
  const at = depthY(file, box, depth); draw.fillStyle = "#ffe7ae"; draw.shadowColor = "rgba(255, 210, 120, .8)"; draw.shadowBlur = 12; draw.beginPath(); draw.roundRect(x - 5, at - 4, width + 10, 8, 4); draw.fill(); draw.shadowBlur = 0; if (named) write(draw, `${(depth / 100).toFixed(1)} m`, x + width + (phone ? 9 : 14), at + 5.5, { size: phone ? 14 : 16, weight: 700, color: "#ffe7ae", back: "rgba(11, 9, 6, .72)" });
}

export const TALL = 60; // The chart shows shares up to 60 percent; the first few grains can jump off its top.
export function paintCount(draw: CanvasRenderingContext2D, box: Box, { along, seen, guess, touched, crowd, crowdShown, trust, end }: { along: Float32Array; seen: number; guess: number; touched: boolean; crowd: readonly Float32Array[]; crowdShown: number; trust: number; end: number | null }) {
  const { x, y, width, height } = box, n = along.length, px = (count: number) => x + (count / n) * width, py = (share: number) => y + height - Math.min(share, TALL + 6) / TALL * height;
  for (const share of [0, 20, 40, 60]) { draw.fillStyle = "rgba(238, 224, 196, .16)"; draw.fillRect(x, py(share) - 0.5, width, 1); write(draw, `${share}%`, x - 8, py(share) + 5, { size: 14, color: "#bdb29b", align: "right" }); }
  draw.save(); draw.beginPath(); draw.rect(x - 2, y - 10, width + 14, height + 14); draw.clip();
  const line = (values: Float32Array, to: number) => { draw.beginPath(); for (let i = 0; i < to; i++) { if (i) draw.lineTo(px(i + 1), py(values[i])); else draw.moveTo(px(1), py(values[0])); } draw.stroke(); };
  draw.lineJoin = "round"; if (crowdShown > 0) { draw.strokeStyle = "rgba(255, 190, 214, .17)"; draw.lineWidth = 1; for (let i = 0; i < Math.min(crowd.length, crowdShown); i++) line(crowd[i], n); }
  if (seen > 0) { draw.strokeStyle = "#ff8fbb"; draw.lineWidth = 3.4; draw.shadowColor = "rgba(255, 90, 150, .7)"; draw.shadowBlur = 10; line(along, seen); draw.shadowBlur = 0; if (seen < n) { draw.fillStyle = "#fff0f6"; draw.beginPath(); draw.arc(px(seen), py(along[seen - 1]), 6, 0, 7); draw.fill(); } } draw.restore();
  chalk(draw, Array.from({ length: Math.ceil(width / 16) + 1 }, (_, i): [number, number] => [Math.min(x + width, x + i * 16), py(guess)]), 3.4); if (!seen) { draw.fillStyle = "#f4eee0"; draw.beginPath(); draw.arc(x + width / 2, py(guess), 13, 0, 7); draw.fill(); draw.fillStyle = "#2a251b"; for (const side of [-1, 1]) { draw.beginPath(); draw.moveTo(x + width / 2 - 4.5, py(guess) + side * 3); draw.lineTo(x + width / 2 + 4.5, py(guess) + side * 3); draw.lineTo(x + width / 2, py(guess) + side * 8.5); draw.fill(); } }
  const low = end !== null && Math.abs(py(guess) - py(end)) < 24 && guess < end; write(draw, touched || seen ? `My guess ${Math.round(guess)}%` : "Drag me", x + 6, py(guess) + (low ? 21 : -10), { size: 16, weight: 600, color: "#f4eee0", back: "rgba(11, 9, 6, .7)" });
  if (crowdShown >= crowd.length && crowd.length) { draw.strokeStyle = "#ffe7ae"; draw.lineWidth = 2; draw.setLineDash([3, 5]); draw.beginPath(); draw.moveTo(px(trust), y); draw.lineTo(px(trust), y + height); draw.stroke(); draw.setLineDash([]); const tight = width < 260; write(draw, tight ? `From ${trust}` : `Close from ${trust} on`, px(trust) + (trust > n * 0.55 ? -8 : 8), tight ? y + height - 6 : y + 14, { size: 15, weight: 600, color: "#ffe7ae", align: trust > n * 0.55 ? "right" : "left", back: "rgba(11, 9, 6, .7)" }); }
  write(draw, "0", x, y + height + 19, { size: 14, color: "#bdb29b" }); write(draw, `${n} grains counted`, x + width, y + height + 19, { size: 14, color: "#bdb29b", align: "right" });
}
