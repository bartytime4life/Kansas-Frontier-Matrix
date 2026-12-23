// The drawing behind /county-poster: one SVG, used as the preview, the print and the download, so all three match.
// Nothing here is typed by hand: names, years and values come from the released county tables the page passes in.
import { TEMP_EDGES, TEMP_LABELS, divergingClass } from "./climate-scales";

export const DESIGNS = [
  { id: "climate", title: "Climate stripes", about: "One stripe a year, colored by how warm it was" },
  { id: "people", title: "Population", about: "Every census count from 1860 to 2020" },
  { id: "shape", title: "County shape", about: "The outline, and where it sits in Kansas" },
] as const;
export const SIZES = [
  { id: "poster", title: "Poster", about: "18 × 24 inches, or any 3 to 4 paper", width: 1800, height: 2400, inches: [18, 24], pixels: 3450 },
  { id: "postcard", title: "Postcard", about: "6 × 4 inches", width: 1800, height: 1200, inches: [6, 4], pixels: 3600 },
] as const;
export type DesignId = (typeof DESIGNS)[number]["id"];
export type SizeId = (typeof SIZES)[number]["id"];
/** An unknown or repeated value in the address falls back to the first choice. */
export const pickDesign = (value: unknown): DesignId => DESIGNS.find(item => item.id === value)?.id ?? "climate";
export const pickSize = (value: unknown): SizeId => SIZES.find(item => item.id === value)?.id ?? "poster";
export const posterHref = (slug: string, design: DesignId, size: SizeId) => `/county-poster?county=${slug}&design=${design}&size=${size}`;
export const posterFile = (slug: string, design: DesignId, size: SizeId) => `${slug}-county-kansas-${design}-${size}`;

/** The stripe classes of the county pages, recolored for paper: pale in the middle, dark at the ends. */
export const PAPER_TEMP_RAMP = ["#0b4a86", "#4f8fc4", "#b3d0e2", "#ded8ca", "#efb79c", "#d3624a", "#8c1a1f"] as const;

export type PosterCounty = Readonly<{
  name: string; created: string; areaSqMi: number; largest: string | null;
  climate: Readonly<{ first: number; last: number; departures: readonly number[]; baseline: string; recent: string; recentTemp: number; warming: number; edition: string; publisher: string }>;
  /** Census counts; null where the source has none. */
  people: readonly (readonly [year: number, people: number | null])[];
  peopleSource: string;
  shape: string; fips: string; boundarySource: string; license: string;
  map: Readonly<{ width: number; height: number; counties: readonly Readonly<{ fips: string; path: string }>[] }>;
}>;

const PAPER = "#f7f1e3", INK = "#1d2a36", SOFT = "#55616c", GOLD = "#9a6b16", RULE = "#cfc4ab";
const SERIF = "Georgia, 'Times New Roman', serif", SANS = "Helvetica, Arial, sans-serif";
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const r = (value: number) => Math.round(value * 10) / 10;
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type TextStyle = { size: number; fill?: string; font?: string; weight?: number; anchor?: "start" | "middle" | "end"; spacing?: number };
const text = (x: number, y: number, words: string, { size, fill = INK, font = SANS, weight = 400, anchor = "start", spacing = 0 }: TextStyle) =>
  `<text x="${r(x)}" y="${r(y)}" font-family="${font}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${spacing ? ` letter-spacing="${spacing}"` : ""}>${escape(words)}</text>`;

/** Break a sentence into lines that fit. Fonts differ between devices, so the width allowed for a letter is generous. */
export function wrap(words: string, width: number, size: number): string[] {
  const most = Math.floor(width / (size * 0.5)), lines: string[] = [];
  let line = "";
  for (const word of words.split(" ")) {
    if (line && line.length + 1 + word.length > most) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  return [...lines, line];
}
const paragraph = (x: number, y: number, lines: readonly string[], style: TextStyle, leading = 1.35) =>
  lines.map((line, i) => text(x, y + i * style.size * leading, line, style)).join("");

type Box = { x: number; y: number; width: number; height: number };

function pathBounds(path: string) {
  const points = path.match(/-?[\d.]+/g)!.map(Number), xs = points.filter((_, i) => i % 2 === 0), ys = points.filter((_, i) => i % 2 === 1);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

function stripes({ climate }: PosterCounty, box: Box, label: number) {
  const { first, last, departures } = climate, slot = box.width / departures.length, key = label * 0.8;
  // Each stripe runs slightly under the next, so no paper shows between them. The last stops at the edge.
  const bars = departures.map((value, i) => `<rect x="${r(box.x + i * slot)}" y="${box.y}" width="${r(i < departures.length - 1 ? slot + 1 : slot)}" height="${box.height}" fill="${PAPER_TEMP_RAMP[divergingClass(TEMP_EDGES, value)]}"/>`).join("");
  const years = Array.from({ length: last - first + 1 }, (_, i) => first + i).filter(year => year % 25 === 0);
  const axis = years.map(year => text(year === last ? box.x + box.width : box.x + (year - first + 0.5) * slot, box.y + box.height + label * 1.35, String(year), { size: label, fill: SOFT, anchor: year === last ? "end" : "middle" })).join("");
  const cell = box.width / PAPER_TEMP_RAMP.length, keyTop = box.y + box.height + label * 2.1;
  const swatches = PAPER_TEMP_RAMP.map((color, i) => {
    const [amount, side] = [TEMP_LABELS[i].replace(/ (or more )?(cooler|warmer)$/, (_, more) => more ? " or more" : ""), TEMP_LABELS[i].match(/cooler|warmer/)?.[0] ?? "of average"];
    return `<rect x="${r(box.x + i * cell)}" y="${r(keyTop)}" width="${r(cell)}" height="${key}" fill="${color}"/>${text(box.x + (i + 0.5) * cell, keyTop + key * 2.05, amount, { size: key, fill: SOFT, anchor: "middle" })}${text(box.x + (i + 0.5) * cell, keyTop + key * 3.15, side, { size: key, fill: SOFT, anchor: "middle" })}`;
  }).join("");
  return bars + axis + swatches;
}

function population({ people }: PosterCounty, box: Box, label: number) {
  const counted = people.filter((entry): entry is readonly [number, number] => entry[1] !== null);
  const first = people[0][0], last = people.at(-1)![0], peak = counted.reduce((most, entry) => entry[1] > most[1] ? entry : most), end = counted.at(-1)!;
  const top = box.y + label * 2, bottom = box.y + box.height;
  const x = (year: number) => box.x + label * 0.5 + (year - first) / (last - first) * (box.width - label);
  const y = (value: number) => bottom - value / peak[1] * (bottom - top);
  // A decade without a count breaks the line, so nothing is drawn where nothing was counted.
  const runs: (readonly [number, number])[][] = [[]];
  for (const [year, value] of people) { if (value === null) { if (runs.at(-1)!.length) runs.push([]); } else runs.at(-1)!.push([year, value]); }
  const lines = runs.filter(run => run.length).map(run => {
    const line = run.map(([year, value], i) => `${i ? "L" : "M"}${r(x(year))} ${r(y(value))}`).join("");
    return `<path d="${line}L${r(x(run.at(-1)![0]))} ${bottom}L${r(x(run[0][0]))} ${bottom}Z" fill="#e3c27a" fill-opacity=".55"/><path d="${line}" fill="none" stroke="${GOLD}" stroke-width="${r(label * 0.18)}" stroke-linejoin="round" stroke-linecap="round"/>`;
  }).join("");
  const dots = counted.map(([year, value]) => `<circle cx="${r(x(year))}" cy="${r(y(value))}" r="${r(label * 0.26)}" fill="${INK}"/>`).join("");
  const place = ([year, value]: readonly [number, number]) => {
    const at = x(year), words = `${whole.format(value)} in ${year}`, wide = words.length * label * 0.6;
    const left = Math.min(Math.max(at - wide / 2, box.x), box.x + box.width - wide), right = left + wide;
    // Sit above every dot the words would cross, not only this one.
    const highest = Math.min(...counted.filter(entry => x(entry[0]) > left - label && x(entry[0]) < right + label).map(entry => y(entry[1])));
    const anchor = left === box.x ? "start" as const : right === box.x + box.width ? "end" as const : "middle" as const;
    return { left, right, y: highest - label * 0.75, svg: text(anchor === "start" ? left : anchor === "end" ? right : at, highest - label * 0.75, words, { size: label, weight: 700, anchor }) };
  };
  // The caption always gives the latest count, so its own label is left out where it would touch the peak's.
  const most = place(peak), latest = place(end), touching = latest.left < most.right + label && most.left < latest.right + label && Math.abs(latest.y - most.y) < label * 1.3;
  const axis = people.filter(([year]) => year % 20 === 0).map(([year]) => text(x(year), bottom + label * 1.4, String(year), { size: label, fill: SOFT, anchor: year === first ? "start" : year === last ? "end" : "middle" })).join("");
  return `${lines}<line x1="${box.x}" x2="${box.x + box.width}" y1="${bottom}" y2="${bottom}" stroke="${INK}" stroke-width="3"/>${dots}${most.svg}${touching ? "" : latest.svg}${axis}`;
}

function outline({ shape, map, fips }: PosterCounty, large: Box, small: Box) {
  const { left, right, top, bottom } = pathBounds(shape), scale = Math.min(large.width / (right - left), large.height / (bottom - top));
  const dx = large.x + (large.width - (right - left) * scale) / 2 - left * scale, dy = large.y + (large.height - (bottom - top) * scale) / 2 - top * scale;
  const zoom = Math.min(small.width / map.width, small.height / map.height);
  return `<path d="${shape}" transform="translate(${r(dx)} ${r(dy)}) scale(${scale.toFixed(5)})" fill="#e3c27a" stroke="${INK}" stroke-width="${(7 / scale).toFixed(4)}" stroke-linejoin="round"/>`
    + `<g transform="translate(${r(small.x + (small.width - map.width * zoom) / 2)} ${r(small.y + (small.height - map.height * zoom) / 2)}) scale(${zoom.toFixed(5)})" stroke="${PAPER}" stroke-width="2.5" stroke-linejoin="round">${map.counties.map(county => `<path d="${county.path}" fill="${county.fips === fips ? GOLD : "#cdc6b6"}"/>`).join("")}</g>`;
}

const degrees = (value: number) => `${Math.abs(value).toFixed(1)} °F`;

/** The two or three plain sentences under the picture, and the source line. */
export function posterWords(county: PosterCounty, design: DesignId, made: string) {
  const { climate, name } = county, counted = county.people.filter(entry => entry[1] !== null) as [number, number][], end = counted.at(-1)!;
  const site = `Made ${made} at kansasfrontiermatrix.com/county-poster`;
  if (design === "climate") return {
    subtitle: `Yearly temperature, ${climate.first}–${climate.last}`,
    caption: `Each stripe is one year. Its color shows how much warmer or cooler that year was than the ${climate.baseline} average. ${climate.recent} averaged ${climate.recentTemp.toFixed(1)} °F, ${Math.abs(climate.warming) < 0.05 ? "the same as" : `${degrees(climate.warming)} ${climate.warming > 0 ? "warmer" : "cooler"} than`} ${climate.baseline}.`,
    source: `County estimates from weather station records: NOAA nClimDiv, ${climate.publisher}, ${climate.edition}. ${site}`,
  };
  if (design === "people") return {
    subtitle: `People counted at each census, ${counted[0][0]}–${end[0]}`,
    caption: `The ${end[0]} census counted ${whole.format(end[1])} people. Each dot is a count, made every ten years, and the line only joins the dots. Counties were counted as they were drawn that year, so early changes can come from moved boundaries.`,
    source: `U.S. Census counts, tabulated by ${county.peopleSource}. ${site}`,
  };
  return {
    subtitle: `Created ${county.created}`,
    caption: `About ${whole.format(county.areaSqMi)} square miles. The ${end[0]} census counted ${whole.format(end[1])} people in ${name}.${county.largest ? ` Its largest city was ${county.largest}.` : ""}`,
    source: `Simplified outline from the ${county.boundarySource}, ${county.license}: share with credit, not for sale. People: U.S. Census. ${site}`,
  };
}

/** The whole sheet as SVG text. */
export function posterSvg(county: PosterCounty, design: DesignId, size: SizeId, made: string): string {
  const { width, height, inches } = SIZES.find(item => item.id === size)!, tall = size === "poster";
  const margin = tall ? 130 : 90, inner = width - margin * 2, label = tall ? 38 : 34, fine = tall ? 26 : 25;
  const { subtitle, caption, source } = posterWords(county, design, made);
  const nameSize = Math.min(tall ? 190 : 124, Math.floor(inner / (county.name.length * 0.6)));
  const nameY = tall ? 400 : 238, subSize = tall ? 56 : 42, subY = nameY + subSize * 1.6;
  const captionSize = tall ? 42 : 32;
  const sourceLines = wrap(source, inner, fine), sourceTop = height - margin * 0.8 - (sourceLines.length - 1) * fine * 1.35;
  const captionLines = wrap(caption, inner, captionSize), captionTop = sourceTop - fine * 3 - (captionLines.length - 1) * captionSize * 1.35;
  const artTop = subY + (tall ? 90 : 48), under = design === "climate" ? label * 5 : design === "people" ? label * 1.6 : 0;
  const box: Box = { x: margin, y: artTop, width: inner, height: Math.floor(captionTop - captionSize * (tall ? 2.6 : 1.7) - under - artTop) };
  const art = design === "climate" ? stripes(county, box, label) : design === "people" ? population(county, box, label)
    : tall ? outline(county, { ...box, height: box.height * 0.64 }, { ...box, y: box.y + box.height * 0.7, height: box.height * 0.3 })
      : outline(county, { ...box, width: box.width * 0.44 }, { ...box, x: box.x + box.width * 0.5, width: box.width * 0.5 });
  const title = `${county.name}, Kansas: ${subtitle}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${inches[0]}in" height="${inches[1]}in" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escape(`${title}. ${caption}`)}">`
    + `<title>${escape(title)}</title><rect width="${width}" height="${height}" fill="${PAPER}"/>`
    + text(margin, nameY - nameSize - (tall ? 24 : 6), "KANSAS", { size: tall ? 50 : 36, fill: GOLD, weight: 700, spacing: tall ? 16 : 11 })
    + text(margin - nameSize * 0.03, nameY, county.name, { size: nameSize, font: SERIF, weight: 700 })
    + text(margin, subY, subtitle, { size: subSize, font: SERIF, fill: SOFT })
    + art + paragraph(margin, captionTop, captionLines, { size: captionSize })
    + `<line x1="${margin}" x2="${width - margin}" y1="${r(sourceTop - fine * 1.5)}" y2="${r(sourceTop - fine * 1.5)}" stroke="${RULE}" stroke-width="2"/>`
    + paragraph(margin, sourceTop, sourceLines, { size: fine, fill: SOFT }) + "</svg>";
}
