// Draws the Loom: two wooden beams, and one dyed thread for every year on record. A thread leaves the left beam at its place
// among one thing's highs and lows, and meets the right beam at its place among the other's.
import { chalk, write, type Box } from "./stage";
import type { Guess, Thread } from "./loom-model";

const DYES = [[84, 118, 230], [52, 186, 184], [245, 205, 98], [255, 112, 82]] as const;
/** Indigo for the lowest, madder red for the highest. */
export function dye(place: number, alpha = 1) { const at = Math.max(0, Math.min(2.999, place * 3)), i = Math.floor(at), t = at - i, [a, b] = [DYES[i], DYES[i + 1]]; return `rgba(${a.map((value, k) => Math.round(value + (b[k] - value) * t)).join(", ")}, ${alpha})`; }
const REACH = 0.44;
/** Where a thread is, a share `t` of the way along its curve. */
export function along(box: Box, from: number, to: number, t: number): [number, number] {
  const y = (place: number) => box.y + (1 - place) * box.height, s = 1 - t, a = box.x, b = box.x + box.width * REACH, c = box.x + box.width * (1 - REACH), d = box.x + box.width;
  return [s ** 3 * a + 3 * s * s * t * b + 3 * s * t * t * c + t ** 3 * d, (s ** 3 + 3 * s * s * t) * y(from) + (3 * s * t * t + t ** 3) * y(to)];
}
function strand(draw: CanvasRenderingContext2D, box: Box, from: number, to: number, share: number) {
  draw.beginPath(); draw.moveTo(...along(box, from, to, 0)); const steps = Math.max(1, Math.ceil(26 * share)); for (let i = 1; i <= steps; i++) draw.lineTo(...along(box, from, to, share * i / steps));
}
/** The guess, in chalk: side by side, crossing over, or every which way. */
export const CHALKED: Readonly<Record<Guess, readonly (readonly [number, number])[]>> = { together: [[0.84, 0.84], [0.5, 0.5], [0.16, 0.16]], opposite: [[0.84, 0.16], [0.5, 0.5], [0.16, 0.84]], none: [[0.86, 0.42], [0.62, 0.9], [0.36, 0.1], [0.12, 0.62]] };

export function paintLoom(draw: CanvasRenderingContext2D, { width, height }: { width: number; height: number }, box: Box, { threads, woven, guess, names, spot, phone, waiting = false }: { threads: readonly Thread[]; /** How many threads have left the shuttle, with a fraction for the one on its way. */ woven: number; guess: Guess | null; names: readonly [string, string]; spot: Thread | null; phone: boolean; /** Before the weaving: undyed ends hang on the right beam. */ waiting?: boolean }) {
  draw.fillStyle = "#0e0a14"; draw.fillRect(0, 0, width, height); const lamp = draw.createRadialGradient(width / 2, box.y + box.height * 0.42, 20, width / 2, box.y + box.height * 0.5, Math.max(width * 0.62, box.height)); lamp.addColorStop(0, "#2a1e33"); lamp.addColorStop(1, "rgba(14, 10, 20, 0)"); draw.fillStyle = lamp; draw.fillRect(0, 0, width, height);
  const TAIL = 14, thick = Math.max(1.5, Math.min(phone ? 2.4 : 3.4, box.height / threads.length * 0.62)); draw.lineCap = "round"; draw.lineJoin = "round";
  threads.forEach((thread, i) => {
    const share = Math.max(0, Math.min(1, (woven - i) / TAIL)), dim = spot && spot !== thread ? 0.2 : 1;
    // Before it is woven a thread waits, wound on the left beam.
    if (share <= 0) { strand(draw, box, thread.aPlace, thread.aPlace, 0.035); draw.strokeStyle = dye(thread.aPlace, 0.85); draw.lineWidth = thick; draw.stroke(); return; }
    strand(draw, box, thread.aPlace, thread.bPlace, share); draw.strokeStyle = dye(thread.aPlace, 0.16 * dim); draw.lineWidth = thick * 3.6; draw.stroke(); draw.strokeStyle = dye(thread.aPlace, 0.92 * dim); draw.lineWidth = spot === thread ? thick * 1.8 : thick; draw.stroke();
    if (share < 1) { const [x, y] = along(box, thread.aPlace, thread.bPlace, share); draw.fillStyle = "#fff6e6"; draw.beginPath(); draw.arc(x, y, thick * 1.5, 0, 7); draw.fill(); }
  });
  if (waiting) { draw.strokeStyle = "rgba(214, 200, 216, .42)"; draw.lineWidth = thick; for (const { bPlace } of threads) { const [x, y] = along(box, bPlace, bPlace, 1); draw.beginPath(); draw.moveTo(x, y); draw.lineTo(x - box.width * 0.035, y); draw.stroke(); } }
  if (guess) for (const [from, to] of CHALKED[guess]) chalk(draw, Array.from({ length: 25 }, (_, i) => along(box, from, to, i / 24)), phone ? 3 : 4);
  const beam = phone ? 11 : 17; for (const x of [box.x - beam, box.x + box.width]) { const wood = draw.createLinearGradient(x, 0, x + beam, 0); wood.addColorStop(0, "#5c3d25"); wood.addColorStop(0.35, "#b98755"); wood.addColorStop(1, "#4a2f1b"); draw.fillStyle = wood; draw.beginPath(); draw.roundRect(x, box.y - 12, beam, box.height + 24, 4); draw.fill(); }
  const size = phone ? 14.5 : 18, low = box.y + box.height + (phone ? 26 : 36), high = box.y - (phone ? 20 : 24), left = box.x - beam, right = box.x + box.width + beam;
  for (const [text, x, align] of [[names[0], left, "left"], [names[1], right, "right"]] as const) { write(draw, `Most ${text}`, x, high, { size, weight: 700, color: "#fff3de", align }); write(draw, `Least ${text}`, x, low, { size, weight: 600, color: "#cfc3d6", align }); }
}
