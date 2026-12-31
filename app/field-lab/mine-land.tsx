// A mine nobody recorded a depth for: a slab of land seen from above at a slant, with the mine's outline lying on it, or a
// small mark where only a point is known. Nothing under the ground is drawn except the words that say it is not recorded.
import { plainFeet } from "./drill-model";
import type { Mine, NearMine } from "./mine-model";
import styles from "./field-lab.module.css";

type Flat = Exclude<NearMine, { kind: "built" }>;
const WIDE = 1000, TALL = 640, MIDDLE = 262, LEAN = 0.5;
/** Feet to picture: the outline fills about two thirds of the slab, and the land leans back by half. */
export function landScale(near: Flat) {
  if (near.kind === "mark") return { scale: 0.09, ruler: 2000 };
  const points = near.rings.flat(), across = Math.max(400, ...points.map(([x]) => Math.abs(x) * 2)), along = Math.max(400, ...points.map(([, y]) => Math.abs(y) * 2)), scale = Math.min(620 / across, 260 / (along * LEAN));
  return { scale, ruler: [100, 200, 500, 1000, 2000, 5000].reduce((best, feet) => Math.abs(feet * scale - 170) < Math.abs(best * scale - 170) ? feet : best) };
}
export const landPath = (near: Flat) => near.kind === "mark" ? "" : near.rings.map(ring => `M${ring.map(([x, y]) => `${(WIDE / 2 + x * landScale(near).scale).toFixed(1)} ${(MIDDLE + y * landScale(near).scale * LEAN).toFixed(1)}`).join("L")}Z`).join("");
export const LAND = { top: "M150 60H850L985 465H15Z", front: "M15 465H985V507H15Z" };
const rulerWords = (feet: number) => `${feet.toLocaleString("en-US")} feet`;

export function MineLand({ near }: { near: Flat }) {
  const { scale, ruler } = landScale(near), long = ruler * scale;
  return <svg className={styles.land} viewBox={`0 0 ${WIDE} ${TALL}`} role="img" aria-label={near.kind === "outline" ? "The outline of an old coal mine, lying on the land. Its depth is not recorded." : "A small mark on the land where the state's list puts a pit or mine. Its shape and depth are not recorded."}>
    <defs>
      <linearGradient id="land-top" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stopColor="#4a3a27" /><stop offset="1" stopColor="#7a6040" /></linearGradient>
      <pattern id="land-dug" width="13" height="13" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><path d="M0 0V13" stroke="#f4eee0" strokeWidth="2.2" strokeOpacity=".55" /></pattern>
      <filter id="land-soil" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".018 .05" numOctaves="4" seed="4" result="grain" /><feColorMatrix in="grain" values="0 0 0 0 .08  0 0 0 0 .055  0 0 0 0 .03  .9 .9 0 0 -.62" /><feComposite in2="SourceGraphic" operator="in" /></filter>
    </defs>
    <path d={LAND.front} fill="#3a2c1c" /><path d={LAND.top} fill="url(#land-top)" /><path d={LAND.top} filter="url(#land-soil)" /><path d="M15 465H985" stroke="#a88b61" strokeWidth="2.5" />
    {near.kind === "outline" ? <><path d={landPath(near)} fill="#17120d" fillRule="evenodd" /><path d={landPath(near)} fill="url(#land-dug)" fillRule="evenodd" stroke="#f4eee0" strokeWidth="3.5" strokeLinejoin="round" /></>
      : <g><ellipse cx={WIDE / 2} cy={MIDDLE} rx="34" ry="17" fill="#17120d" stroke="#f4eee0" strokeWidth="4" /><ellipse cx={WIDE / 2} cy={MIDDLE + 4} rx="18" ry="7" fill="#2b2117" /></g>}
    {near.kind === "outline" && <g className={styles.ruled}><path d={`M${WIDE / 2 - long / 2} 440v-9M${WIDE / 2 - long / 2} 440h${long}v-9`} fill="none" stroke="#f4eee0" strokeWidth="3" /><text x={WIDE / 2} y="424" textAnchor="middle">{rulerWords(ruler)}</text></g>}
    <path d={`M${WIDE / 2} 520V560`} stroke="#cfc5b1" strokeWidth="3" strokeDasharray="7 7" /><text className={styles.unknown} x={WIDE / 2} y="600" textAnchor="middle">Depth not recorded</text>
  </svg>;
}
/** The same land on a fact card. */
export function paintLand(draw: CanvasRenderingContext2D, near: Flat) {
  draw.translate(40, 0); draw.scale(1.12, 1.12); draw.fillStyle = "#3a2c1c"; draw.fill(new Path2D(LAND.front)); draw.fillStyle = "#6a5338"; draw.fill(new Path2D(LAND.top)); draw.fillStyle = "#17120d"; draw.strokeStyle = "#f4eee0"; draw.lineWidth = 4;
  if (near.kind === "outline") { const shape = new Path2D(landPath(near)); draw.fill(shape, "evenodd"); draw.stroke(shape); } else { draw.beginPath(); draw.ellipse(WIDE / 2, MIDDLE, 40, 20, 0, 0, 7); draw.fill(); draw.stroke(); }
}
/** A mine for the fact card: the shaft, a break to say the rest of the way is not drawn, and the room the miners left. */
export function paintMine(draw: CanvasRenderingContext2D, { id, log, room: [top, bottom] }: Mine) {
  const wall = log.layers.at(-1)!.color, tone = (much: number) => `rgb(${wall.map(part => Math.round(part * 255 * much)).join(" ")})`, left = 60, right = 400, middle = (left + right) / 2, roof = 640, floor = 1000, deep = plainFeet(id === "salt" ? top : bottom);
  draw.fillStyle = "#1c140d"; draw.fillRect(left, 150, right - left, floor + 70 - 150); draw.fillStyle = "#8a7350"; draw.fillRect(left, 146, right - left, 4);
  const glow = draw.createRadialGradient(middle, roof + 90, 10, middle, roof + 90, 330); glow.addColorStop(0, tone(1)); glow.addColorStop(1, tone(0.22)); draw.fillStyle = glow; draw.fillRect(left, roof, right - left, floor - roof);
  draw.fillStyle = tone(0.5); for (const [x, wide] of [[left, 26], [right - 26, 26], [left + 78, 40], [right - 118, 40]] as const) draw.fillRect(x, roof, wide, floor - roof - (wide === 40 ? 46 : 0));
  draw.fillStyle = "#5c5957"; draw.fillRect(middle - 34, 150, 68, roof - 150); draw.fillStyle = "#050403"; draw.beginPath(); for (const y of [385, 415]) { draw.moveTo(middle - 60, y + 14); draw.lineTo(middle - 15, y - 14); draw.lineTo(middle + 15, y + 14); draw.lineTo(middle + 60, y - 14); } draw.strokeStyle = "#f4eee0"; draw.lineWidth = 5; draw.stroke();
  draw.fillStyle = "#fff8ea"; draw.textAlign = "center"; draw.font = `700 34px ${getComputedStyle(document.body).fontFamily}`; draw.fillText("Ground", middle, 128); draw.fillText(deep, middle, floor + 48); draw.textAlign = "left";
}
