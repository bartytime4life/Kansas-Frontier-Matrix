// What the colors of NOAA's radar picture stand for. The scale is NOAA's own (the legend of "weather_radar_base_reflectivity"),
// in dBZ, the strength of the echo. Below 15, an echo can be light snow or drizzle, but also birds, dust, or rain that dries up on the way down.
const SCALE: readonly (readonly [dbz: number, color: number])[] = [[6, 0x599494], [8, 0x3bb1b1], [9, 0x1dcece], [10, 0x00ecec], [11, 0x00d9ee], [13, 0x00c6f1], [14, 0x00b3f3], [15, 0x01a0f6], [16, 0x0078f6], [18, 0x0050f6], [20, 0x0000f6], [21, 0x003fb8], [23, 0x007f7b], [24, 0x00bf3d], [25, 0x00ff00], [30, 0x00c800], [35, 0x009000], [36, 0x3fab00], [38, 0x7fc700], [39, 0xbfe300], [40, 0xffff00], [45, 0xe7c000], [50, 0xff9000], [53, 0xff4800], [55, 0xff0000], [60, 0xdc0000], [65, 0xc00000], [68, 0xdf007f], [70, 0xff00ff], [73, 0xcc2ae4], [75, 0x9955c9], [78, 0x4fa1d4], [79, 0x2ac7da], [80, 0x05ede0], [81, 0xffffff]];
export const RAIN_FROM = 15;
/** The strength that a color of the picture stands for: the nearest one on the scale. */
export const strengthOf = (red: number, green: number, blue: number) => SCALE.reduce((best, [dbz, color]) => { const far = (red - (color >> 16)) ** 2 + (green - ((color >> 8) & 255)) ** 2 + (blue - (color & 255)) ** 2; return far < best.far ? { far, dbz } : best; }, { far: Infinity, dbz: 0 }).dbz;
/** The parts of the land with rain or snow, and with any echo at all. `data` is a picture already cut to the land, `land` the land's own number of points. */
export function echoes(data: Uint8ClampedArray, land: number): { rain: number; any: number } {
  const known = new Map<number, boolean>(); let rain = 0, any = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue; any++; const color = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]; let wet = known.get(color);
    if (wet === undefined) known.set(color, wet = strengthOf(data[i], data[i + 1], data[i + 2]) >= RAIN_FROM); if (wet) rain++;
  }
  // A few lone points are noise, not weather.
  const part = (many: number) => land && many / land > 0.0002 ? Math.min(1, many / land) : 0; return { rain: part(rain), any: part(any) };
}
/** NOAA's colors from light to heavy, for the legend. */
export const RAIN = ["#00ecec", "#01a0f6", "#0000f6", "#00ff00", "#009000", "#ffff00", "#ff9000", "#ff0000", "#c00000"] as const;
export const RAIN_ENDS = "Radar, faint to heavy";
