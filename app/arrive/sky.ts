// The sun, moon and stars behind the opening's land, on their own flat canvas over the page's sky colors. Each stands at
// its real height and side for the moment shown. They are drawn when the moment changes, not on every frame.
import { altitudeOf, KANSAS_CENTRE, onSky, openingSky, starsOut, sunFrom, towards } from "../arrive-model";
import { moonIllumination, moonPosition } from "../moon";
import { earthFixedToLocal, equatorialToEarthFixed, equatorialVector, greenwichSiderealDegrees, starAppearance, starColor, transform3, type NightSkyCatalog } from "../night-sky";

const rgb = (color: readonly number[], force: number) => `rgba(${color.map(value => Math.round(Math.min(1, value) * 255)).join(", ")}, ${force})`;

export function skyCanvas(host: HTMLElement, onReady: () => void) {
  const canvas = document.createElement("canvas"), pen = canvas.getContext("2d")!; canvas.setAttribute("aria-hidden", "true"); host.append(canvas);
  let stars: NightSkyCatalog["stars"] | null = null, asked = false, gone = false;
  const ask = () => { if (asked) return; asked = true; void import("../night-sky-catalog.json").then(file => { if (!gone) { stars = (file.default as unknown as NightSkyCatalog).stars; onReady(); } }).catch(() => { /* The night is still a night without its stars. */ }); };
  return {
    canvas,
    /** `line` is how far down the horizon is, in pixels. */
    draw(ms: number, width: number, height: number, line: number, ratio: number) {
      const w = Math.round(width * ratio), h = Math.round(height * ratio); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      pen.setTransform(ratio, 0, 0, ratio, 0, 0); pen.clearRect(0, 0, width, height);
      const sun = sunFrom(ms), dark = starsOut(sun.altitude), at = (direction: readonly [number, number, number]) => { const [x, y] = onSky(direction); return [x * width, y * line] as const; };
      if (sun.altitude < -3) ask();
      if (stars && dark > 0.01) {
        const toFixed = equatorialToEarthFixed(greenwichSiderealDegrees(ms)), toLocal = earthFixedToLocal(KANSAS_CENTRE.lon, KANSAS_CENTRE.lat);
        for (let i = 0; i < stars.length / 4; i++) {
          const way = transform3(toLocal, transform3(toFixed, equatorialVector(stars[i * 4]!, stars[i * 4 + 1]!))); const side = Math.atan2(way[0], way[1]) / (Math.PI / 2); if (way[2] < 0.02 || Math.abs(side) > 1.1) continue; // the picture looks north, from due west to due east
          const { size, brightness } = starAppearance(stars[i * 4 + 2]!), x = (0.5 + 0.46 * side) * width, y = (1 - way[2]) * line; pen.globalAlpha = dark * Math.min(1, brightness * 1.1) * Math.min(1, way[2] * 4); pen.fillStyle = rgb(starColor(stars[i * 4 + 3]), 1); pen.beginPath(); pen.arc(x, y, Math.min(1.1, size * 0.28), 0, 7); pen.fill();
        }
        pen.globalAlpha = 1;
      }
      // The sun is drawn while it is low. Higher up it would stand behind the words, and the whole sky is bright then.
      const low = Math.max(0, Math.min(1, (sun.altitude + 3) / 3)) * Math.max(0, Math.min(1, (16 - sun.altitude) / 8)), small = Math.min(width, height * 1.2);
      if (low > 0) { const [x, y] = at(sun.direction), { sun: color } = openingSky(sun.altitude, sun.morning), reach = small * 0.34, glow = pen.createRadialGradient(x, y, 0, x, y, reach); for (const [stop, force] of [[0, 0.75], [0.07, 0.5], [0.25, 0.2], [0.6, 0.05], [1, 0]] as const) glow.addColorStop(stop, rgb(color, force * low)); pen.fillStyle = glow; pen.fillRect(x - reach, y - reach, reach * 2, reach * 2); pen.fillStyle = rgb([1, 0.95, 0.84], low); pen.beginPath(); pen.arc(x, y, small * 0.017, 0, 7); pen.fill(); }
      const moonAt = moonPosition(ms), toMoon = towards(moonAt.ra, moonAt.dec, ms, KANSAS_CENTRE.lon, KANSAS_CENTRE.lat);
      if (altitudeOf(toMoon) > 0) {
        const { fraction, waxing } = moonIllumination(ms), [x, y] = at(toMoon), r = small * 0.017; pen.globalAlpha = 0.3 + 0.7 * dark;
        if (dark > 0) { const halo = pen.createRadialGradient(x, y, r, x, y, r * 5); halo.addColorStop(0, `rgba(210, 222, 255, ${0.28 * fraction * dark})`); halo.addColorStop(1, "rgba(210, 222, 255, 0)"); pen.fillStyle = halo; pen.fillRect(x - r * 5, y - r * 5, r * 10, r * 10); pen.fillStyle = "rgba(150, 165, 200, 0.18)"; pen.beginPath(); pen.arc(x, y, r, 0, 7); pen.fill(); }
        pen.fillStyle = "#f4efe0"; pen.beginPath(); pen.arc(x, y, r, waxing ? -Math.PI / 2 : Math.PI / 2, waxing ? Math.PI / 2 : Math.PI * 1.5); pen.ellipse(x, y, Math.abs(1 - 2 * fraction) * r, r, 0, waxing ? Math.PI / 2 : -Math.PI / 2, waxing ? -Math.PI / 2 : Math.PI / 2, fraction < 0.5); pen.fill(); pen.globalAlpha = 1;
      }
    },
    dispose() { gone = true; canvas.remove(); },
  };
}
export type SkyCanvas = ReturnType<typeof skyCanvas>;
