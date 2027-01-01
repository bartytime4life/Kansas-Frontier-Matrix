// What a hand does to the land: turn it, tilt it, bring it closer and move it. Pure, so it can be tested on its own.
import type { Vec } from "./frame";

/** Radians turned and tilted, how many times larger, and how far moved on the screen, in pixels. */
export type Held = Readonly<{ turn: number; tilt: number; near: number; x: number; y: number }>;
export type Step = "left" | "right" | "closer" | "farther" | "whole";
export const STRAIGHT: Held = { turn: 0, tilt: 0, near: 1, x: 0, y: 0 };
/** The land is never closer than this, where its drawing is still sharp. */
export const NEAREST = 5;
/** The lowest and the highest the eye may stand, in radians above the ground: never under the land, and never straight over it. */
const LOW = 0.3, HIGH = 1.45;
const clamp = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));
const heightOf = (eye: Vec) => Math.atan2(eye[2], Math.hypot(eye[0], eye[1]));

/** Where the eye stands after the land has been turned. The distance to the middle of Kansas stays the same. */
export function turnedEye(eye: Vec, { turn, tilt }: Held): Vec {
  if (!turn && !tilt) return eye;
  const far = Math.hypot(...eye), up = clamp(heightOf(eye) + tilt, LOW, HIGH), round = Math.atan2(eye[1], eye[0]) + turn;
  return [Math.cos(round) * Math.cos(up) * far, Math.sin(round) * Math.cos(up) * far, Math.sin(up) * far];
}
/** Kept within reach: a tilt that still shows the land, and some of Kansas always in the middle of its space. Whole, it can't be moved at all. `width` and `height` are the state's own, as it is turned. */
export function keptIn(held: Held, eye: Vec, width: number, height: number, most = NEAREST): Held {
  const near = clamp(held.near, 1, most), wide = width * 0.42 * (near - 1), tall = height * 0.42 * (near - 1), own = heightOf(eye);
  return { turn: held.turn, tilt: clamp(held.tilt, LOW - own, HIGH - own), near, x: clamp(held.x, -wide, wide) + 0, y: clamp(held.y, -tall, tall) + 0 };
}
/** Closer or farther around one point, given from the middle of the land's box, so the place under the pointer stays there. */
export function zoomedAt(held: Held, times: number, x: number, y: number, most = NEAREST): Held {
  const near = clamp(held.near * times, 1, most), grown = near / held.near;
  return { ...held, near, x: x - (x - held.x) * grown, y: y - (y - held.y) * grown };
}
/** One press of a button. */
export function stepped(held: Held, step: Step, most = NEAREST): Held {
  if (step === "whole") return STRAIGHT;
  if (step === "left" || step === "right") return { ...held, turn: held.turn + (step === "left" ? 1 : -1) * (Math.PI / 6) };
  return zoomedAt(held, step === "closer" ? 1.5 : 1 / 1.5, 0, 0, most);
}
/** How much closer a county comes to fill its space, and never more than its finer drawing can bear. Sizes are on the screen, with the state whole. */
export const filling = (county: { width: number; height: number }, room: { width: number; height: number }) => clamp(Math.min((room.width * 0.84) / Math.max(1, county.width), (room.height * 0.84) / Math.max(1, county.height)), 1, 14);
export const held = (from: Held, to: Held, share: number): Held => { const part = (key: keyof Held) => from[key] + (to[key] - from[key]) * share; return { turn: part("turn"), tilt: part("tilt"), near: part("near"), x: part("x"), y: part("y") }; };
export const settled = (from: Held, to: Held) => Math.abs(from.turn - to.turn) < 1e-3 && Math.abs(from.tilt - to.tilt) < 1e-3 && Math.abs(from.near - to.near) < 1e-3 && Math.abs(from.x - to.x) < 0.3 && Math.abs(from.y - to.y) < 0.3;
export const isStraight = ({ turn, tilt, near }: Held) => Math.abs(Math.sin(turn / 2)) < 0.01 && Math.abs(tilt) < 0.01 && near < 1.01;
