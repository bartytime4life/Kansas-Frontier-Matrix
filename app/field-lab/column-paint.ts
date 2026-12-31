// One log as a flat column, in the driller's colors and the same ground tiles as the 3D one. The version without 3D and the
// fact card both draw with it.
import type { DrillLog, Ground, Rgb } from "./drill-model";
import { groundTile, TILE } from "./ground-texture";

export function columnPainter(draw: CanvasRenderingContext2D) {
  const tiles = new Map<string, HTMLCanvasElement>(), cells = new Map<Ground, Uint8Array>();
  /** One layer's tile in its own color, lit from the left, with a second material in patches when two were named. */
  const tileOf = (first: Ground, color: Rgb, second: Ground | null, other: Rgb) => {
    const name = `${first}${color}${second}${other}`, had = tiles.get(name); if (had) return had;
    const read = (kind: Ground) => { let cell = cells.get(kind); if (!cell) cells.set(kind, cell = groundTile(kind)); return cell; }, a = read(first), b = second ? read(second) : a, made = document.createElement("canvas"); made.width = made.height = TILE; const pen = made.getContext("2d")!, picture = pen.createImageData(TILE, TILE);
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const at = (y * TILE + x) * 4, swap = second !== null && a[at + 3] > 135, from = swap ? b : a, tint = swap ? other : color, right = (y * TILE + ((x + 2) % TILE)) * 4, light = (0.42 + (from[at] / 255) * 1.05) * (1 + (from[at + 1] - from[right + 1]) / 150); for (let k = 0; k < 3; k++) picture.data[at + k] = Math.min(255, tint[k] * 255 * light); picture.data[at + 3] = 255; }
    pen.putImageData(picture, 0, 0); tiles.set(name, made); return made;
  };
  const column = (log: DrillLog, x: number, top: number, half: number, scale: number, reach: number, height: number, chosen: number | null) => {
    for (const [i, layer] of log.layers.entries()) {
      if (layer.top >= reach) break; const y = top + layer.top * scale, tall = (Math.min(reach, layer.bottom) - layer.top) * scale; if (y > height || y + tall < 0) continue;
      draw.save(); draw.beginPath(); draw.rect(x - half, y, half * 2, tall + 0.6); draw.clip();
      if (layer.hollow) { draw.fillStyle = "#2a2118"; draw.fillRect(x - half, y, half * 2, Math.max(3, tall)); draw.fillStyle = `rgb(${layer.color.map(part => Math.round(part * 200)).join(" ")})`; for (const at of [-0.7, 0.55]) draw.fillRect(x + at * half, y, half * 0.16, tall); }
      else if (layer.words === null) { draw.fillStyle = "#0c0a08"; draw.fillRect(x - half, y, half * 2, tall); }
      else if (layer.bare) { const own = `rgb(${layer.color.map(part => Math.round(part * 255)).join(" ")})`; if (layer.open) { const fade = draw.createLinearGradient(0, y + log.depth * scale * 0.012, 0, y + log.depth * scale * 0.075); fade.addColorStop(0, own); fade.addColorStop(1, "rgb(92 89 87)"); draw.fillStyle = fade; } else draw.fillStyle = own; draw.fillRect(x - half, y, half * 2, tall + 1); draw.fillStyle = "rgba(0, 0, 0, .5)"; if (i) draw.fillRect(x - half, y, half * 2, 1.4); }
      else { const fill = draw.createPattern(tileOf(layer.ground, layer.color, layer.second, layer.secondColor), "repeat")!, zoom = Math.max(0.35, (half * 2) / TILE); fill.setTransform(new DOMMatrix([zoom, 0, 0, zoom, x - half, top])); draw.fillStyle = fill; draw.fillRect(x - half, y, half * 2, tall + 1); draw.fillStyle = "rgba(0, 0, 0, .45)"; draw.fillRect(x - half, y, half * 2, 1.4); if (chosen !== null && chosen !== i) { draw.fillStyle = "rgba(5, 4, 3, .66)"; draw.fillRect(x - half, y, half * 2, tall + 1); } }
      draw.restore();
    }
    const round = draw.createLinearGradient(x - half, 0, x + half, 0); for (const [at, dark] of [[0, 0.62], [0.24, 0], [0.5, 0.08], [0.86, 0.62], [1, 0.8]] as const) round.addColorStop(at, `rgba(5, 4, 3, ${dark})`); draw.fillStyle = round; draw.fillRect(x - half, top, half * 2, Math.min(reach, log.depth) * scale + 0.6);
  };
  return { tileOf, column };
}
