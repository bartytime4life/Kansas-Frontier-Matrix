// How a weather alert is drawn on the land, in 3D. The flat map uses the same colors.
export const NAMED = "#e08a3c", WARNED = "#ff4d3a";
export function drawSigns(sheet: HTMLCanvasElement, across: number, counties: readonly Path2D[], shapes: readonly Path2D[], state: Path2D) {
  const pen = sheet.getContext("2d")!, k = sheet.width / across; pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, sheet.width, sheet.height); pen.setTransform(k, 0, 0, k, 0, 0); pen.lineJoin = "round";
  pen.fillStyle = pen.strokeStyle = NAMED; pen.globalAlpha = 0.34; for (const county of counties) pen.fill(county);
  pen.globalAlpha = 0.4; pen.lineWidth = 0.9; for (const county of counties) pen.stroke(county);
  for (const shape of shapes) { pen.globalAlpha = 0.16; pen.fillStyle = WARNED; pen.fill(shape); pen.globalAlpha = 0.9; pen.strokeStyle = "#1a0d10"; pen.lineWidth = 5; pen.stroke(shape); pen.globalAlpha = 1; pen.strokeStyle = WARNED; pen.lineWidth = 2.8; pen.stroke(shape); }
  // Nothing is drawn past the state's edge, where there is no land.
  pen.globalAlpha = 1; pen.globalCompositeOperation = "destination-in"; pen.fill(state); pen.globalCompositeOperation = "source-over";
}
