/** Single archived case. Check the exact compressed bytes before expanding or parsing. */
export const digest = "772e01b154a5c966982a6d0aa2fc78bc64f08a9b77165b74dc02d7aa5aa69275";
export const archive = "https://github.com/openradar/open-radar-data/blob/main/data/KTLX20130520_201643_V06.gz";
const wrongFile = "Choose the original KTLX20130520_201643_V06.gz file. Archive verification failed.";
const count = 571483;
export const start = Date.UTC(2013, 4, 20, 20, 16, 43);
export const utc = (ms: number) => new Date(start + ms).toISOString().slice(11, 23);
const rad = Math.PI / 180;

// Py-ART effective Earth approximation. Gate height relative to radar, distances in km.
export function gatePosition(range: number, azimuth: number, elevation: number) {
  const radius = 6371 * 4 / 3;
  const height = Math.sqrt(radius ** 2 + range ** 2 + 2 * range * radius * Math.sin(elevation * rad)) - radius;
  const arc = radius * Math.asin(range * Math.cos(elevation * rad) / (radius + height));
  return [arc * Math.sin(azimuth * rad), arc * Math.cos(azimuth * rad), height];
}

export async function readCase(file: Blob, signal: AbortSignal) {
  if (file.size !== 9548976) throw Error(wrongFile);
  const bytes = await file.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (Array.from(hash, b => b.toString(16).padStart(2, "0")).join("") !== digest) throw Error(wrongFile);
  signal.throwIfAborted();
  const raw = new Uint8Array(44897336);
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"), { signal }).getReader();
  let length = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    raw.set(chunk.value, length);
    length += chunk.value.length;
  }
  if (length !== raw.length) throw Error(wrongFile);
  const data = new DataView(raw.buffer);
  // East, north, height, reflectivity, sweep, milliseconds since start.
  const gates = new Float32Array(count * 6);
  const angles = new Float64Array(18), rays = new Uint16Array(18);
  let index = 0, offset = 24, elapsed = 0;
  while (offset < length) {
    if (raw[offset + 15] !== 31) { offset += 2432; continue; }
    const ray = offset + 28;
    offset += data.getUint16(offset + 12) * 2 + 12;
    if (raw[ray + 21] & 128) continue;
    const scan = raw[ray + 22], az = data.getFloat32(ray + 12), el = data.getFloat32(ray + 24);
    // Collection time starts four bytes after the site identifier.
    const time = (data.getUint16(ray + 8) - 1) * 86400000 + data.getUint32(ray + 4) - start;
    elapsed = Math.max(elapsed, time);
    for (let i = 0; i < data.getUint16(ray + 30); i++) {
      const block = ray + data.getUint32(ray + 32 + i * 4);
      if (data.getUint32(block) !== 0x44524546) continue; // DREF
      angles[scan] += el;
      rays[scan]++;
      const first = data.getInt16(block + 10), spacing = data.getInt16(block + 12);
      const scale = data.getFloat32(block + 20), bias = data.getFloat32(block + 24);
      for (let k = 0; k < data.getUint16(block + 8); k++) {
        const range = (first + k * spacing) / 1000;
        if (range > 80) break;
        const code = raw[block + 28 + k], dbz = (code - bias) / scale;
        if (range <= 0 || code < 2 || dbz < 20) continue;
        gates.set(gatePosition(range, az, el), index);
        gates[index + 3] = dbz;
        gates[index + 4] = scan;
        gates[index + 5] = time;
        index += 6;
      }
    }
    if (rays[scan] % 512 === 0 || rays[scan] === 1) {
      await new Promise(resolve => setTimeout(resolve, 0));
      signal.throwIfAborted();
    }
  }
  if (index !== gates.length || offset !== length || rays.slice(1).some(n => !n) || elapsed !== 247143) throw Error(wrongFile);
  return { gates, elapsed, elevations: Array.from(angles.slice(1), (sum, i) => sum / rays[i + 1]) };
}
export type Volume = Awaited<ReturnType<typeof readCase>> & { site?: string; start?: number; fingerprint?: string };
export const initial = { yaw: 335, elevation: 24, gain: 3, zoom: 1, threshold: 35, sweep: 0, slice: false, north: 8, clock: 247143 };
export type View = typeof initial;
// Rows are relative to the radar or simulation base. Preserve negative heights.
export const heightLabels = ["<0", "0–3", "3–6", "6–9", "9–12", "12–15", "15+"];
export const palette = ["#486bae","#288dd7","#2ccfa1","#3ab954","#c5d942","#f9d14c","#ff8b39","#f54443","#dd467c","#fda0ed","#fff1f8"];
const colors = palette.map(hex => parseInt(hex.slice(1), 16));

export const radarRangeKm = (site?: string) => site === "KTWX" ? 120 : 80;

/** Orthographic projection with a nearest-gate depth buffer shared by drawing and picking. */
export function renderer(ctx: CanvasRenderingContext2D) {
  const {width: w, height: h} = ctx.canvas;
  const hits = new Int32Array(w * h), depth = new Float32Array(w * h);
  return (gates: Float32Array, view: View, site = "KTLX", origin?: readonly [number, number]) => {
    const { yaw, elevation, gain, zoom, threshold, sweep, slice, north, clock } = view;
    const ca = Math.cos(yaw * rad), sa = Math.sin(yaw * rad);
    const cb = Math.cos(elevation * rad), sb = Math.sin(elevation * rad);
    const radius = radarRangeKm(site);
    const scale = Math.min(w, h) * zoom / (2.2 * radius), x0 = w / 2, y0 = h / 2 + h * .12 * cb;
    const project = (x: number, y: number) => [x0 + scale * (x * ca - y * sa), y0 - scale * (x * sa + y * ca) * sb] as const;
    ctx.fillStyle = "#06121e";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#32516b";
    for (let r = 20; r <= radius; r += 20) {
      ctx.beginPath();
      ctx.ellipse(x0, y0, r * scale, Math.max(.01, r * scale * sb), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (slice) for (const edge of [north - 2, north + 2]) {
      ctx.strokeStyle = "#efbc71";
      ctx.beginPath();
      ctx.moveTo(...project(-radius, edge));
      ctx.lineTo(...project(radius, edge));
      ctx.stroke();
    }
    const img = ctx.getImageData(0, 0, w, h);
    hits.fill(-1);
    depth.fill(-Infinity);
    // Count every retained gate once, before zoom, clipping or depth occlusion.
    const bins = new Uint32Array(colors.length);
    const byHeight = new Uint32Array(colors.length * heightLabels.length);
    let total = 0, peak: number | null = null, highest: number | null = null;
    const size = Math.min(5, Math.max(2, Math.round(scale * .4)));
    for (let i = 0; i < gates.length; i += 6) {
      const signal = gates[i + 3];
      if (signal < threshold || gates[i + 5] > clock || (sweep && gates[i + 4] !== sweep)) continue;
      const x = gates[i], y = gates[i + 1], z = gates[i + 2] * gain;
      if (slice && Math.abs(y - north) > 2) continue;
      total++;
      const bin = Math.min(colors.length - 1, Math.floor((signal - 20) / 5));
      bins[bin]++;
      const row = Math.max(0, Math.min(heightLabels.length - 1, 1 + Math.floor(gates[i + 2] / 3)));
      byHeight[row * colors.length + bin]++;
      if (peak === null || signal > peak) peak = signal;
      if (highest === null || gates[i + 2] > highest) highest = gates[i + 2];
      const along = x * sa + y * ca;
      const px = Math.round(x0 + scale * (x * ca - y * sa)), py = Math.round(y0 - scale * (along * sb + z * cb));
      if (px < 0 || px + size > w || py < 0 || py + size > h) continue;
      const near = z * sb - along * cb, color = colors[bin];
      for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
        const k = (py + dy) * w + px + dx;
        if (depth[k] >= near) continue;
        depth[k] = near;
        hits[k] = i;
        img.data[k * 4] = color >> 16;
        img.data[k * 4 + 1] = (color >> 8) & 255;
        img.data[k * 4 + 2] = color & 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    ctx.fillStyle = "#fff";
    ctx.font = "18px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(site, x0, y0 + 18);
    ctx.fillText("N", ...project(0, radius));
    if (origin) {
      const [x,y] = project(...origin);
      ctx.save();
      ctx.strokeStyle = "#ffc34f";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x-12,y); ctx.lineTo(x+12,y);
      ctx.moveTo(x,y-12); ctx.lineTo(x,y+12);
      ctx.stroke();
      ctx.restore();
    }
    return { total, hits, bins, byHeight, peak, highest };
  };
}
