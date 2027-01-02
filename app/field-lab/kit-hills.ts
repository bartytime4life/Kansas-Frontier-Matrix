// The shape of Kansas by moonlight: the Light Table's own ground file, with a low light from the southeast. For looks only.
import type { DrillFiles } from "./drill";
import { lightAt, unpackHeights } from "../light-table-ground";

export type Ground = DrillFiles["ground"];
let made: Promise<HTMLCanvasElement> | null = null;
export const loadHills = (ground: Ground) => made ??= draw(ground).catch(error => { made = null; throw error; });
async function draw({ href, width, height, step }: Ground) {
  const response = await fetch(href); if (!response.ok) throw new Error("No ground");
  const grid = { x: 0, y: 0, step, width, height, feet: unpackHeights(new Uint8Array(await response.arrayBuffer()), width, height) }, board = document.createElement("canvas"), pen = board.getContext("2d")!; board.width = width; board.height = height; const image = pen.createImageData(width, height);
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) { const lit = Math.max(0, Math.min(1.5, lightAt(grid, x, y, 0.03))), high = grid.feet[y * width + x] / 4039; image.data[i] = 12 + lit * (62 + high * 40); image.data[i + 1] = 17 + lit * (80 + high * 40); image.data[i + 2] = 32 + lit * 118; image.data[i + 3] = 255; }
  pen.putImageData(image, 0, 0); return board;
}
