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
  shape: string; fips: string; boundarySource: string;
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
    source: `Simplified outline from the ${county.boundarySource}: free to use with this credit. People: U.S. Census. ${site}`,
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

// ---- Pictures to send ----
// The picture a texted or posted link shows, and the one the share button saves. scripts/prepare-share-pictures.mjs draws the
// county, journey and game pictures from these once, and a game result is drawn in the player's own browser.

export const SHARE_SIZES = [
  { id: "tall", title: "Tall", about: "for phones and posts", width: 1080, height: 1350 },
  { id: "wide", title: "Wide", about: "for messages and slides", width: 1200, height: 630 },
] as const;
export type ShareSize = (typeof SHARE_SIZES)[number]["id"];

const NIGHT = "#0a1118", SNOW = "#ffffff", MIST = "#c3ced8", LAMP = "#e5c887", SITE = "kansasfrontiermatrix.com";
/** The color of each kind of fact, as on the county page. */
export const FACT_GLOW = { people: "#ffb45c", crops: "#ffcf4a", water: "#6fd0ff", sky: "#ff9fa8", land: "#f6e6c4" } as const;
const ATLAS = "Newberry Library atlas";

export type ShareCard = Readonly<{
  title: string; under: string; sentence: string; figure?: string; unit?: string; glow: string; source: string;
  /** The address of a picture that fills the sheet. Without one the sheet is plain. */ photo?: string;
  /** What is drawn on a plain sheet, inside the space it is given. */ art?: (box: Box) => string;
}>;

/** One card, wide or tall: the words on the left or on top, the picture beside or under them, the source at the bottom. */
export function shareSvg(card: ShareCard, size: ShareSize): string {
  const { width, height } = SHARE_SIZES.find(item => item.id === size)!, tall = size === "tall", margin = tall ? 64 : 52;
  const room = tall ? width - margin * 2 : 500, titleSize = Math.min(tall ? 168 : 116, Math.floor(room / (card.title.length * 0.58)));
  const underSize = tall ? 46 : 34, wordSize = tall ? 48 : 36, figureSize = tall ? 84 : 62, unitSize = tall ? 34 : 25, fine = tall ? 22 : 16.5;
  const sentence = wrap(card.sentence, room, wordSize), source = wrap(card.source, tall ? room : width - margin * 2 - 300, fine);
  const titleY = margin + titleSize * 0.78, underY = titleY + underSize * 1.35, sentenceY = underY + wordSize * (tall ? 1.6 : 1.7), wordsEnd = sentenceY + (sentence.length - 1) * wordSize * 1.2;
  const unit = card.unit ? wrap(card.unit, room, unitSize) : [], figureY = wordsEnd + figureSize * 1.25, unitY = figureY + unitSize * 1.5;
  const sourceY = height - margin * 0.75 - (source.length - 1) * fine * 1.35, siteY = tall ? sourceY - fine * 1.35 - 14 : height - margin * 0.75;
  const words = card.figure ? unitY + (unit.length - 1) * unitSize * 1.2 : wordsEnd;
  const box: Box = tall ? { x: margin, y: words + 60, width: room, height: siteY - 90 - words - 60 } : { x: margin + room + 40, y: margin, width: width - margin * 2 - room - 40, height: sourceY - fine * 2 - margin * 1.4 };
  const shade = tall
    ? `<linearGradient id="top" x2="0" y2="1"><stop offset="0" stop-opacity=".9"/><stop offset=".34" stop-opacity=".66"/><stop offset=".56" stop-opacity="0"/></linearGradient>`
    : `<linearGradient id="top"><stop offset="0" stop-opacity=".9"/><stop offset=".34" stop-opacity=".72"/><stop offset=".58" stop-opacity="0"/></linearGradient>`;
  const label = [`${card.title} ${card.under}.`, card.sentence, card.figure && `${card.figure} ${card.unit}.`].filter(Boolean).join(" ");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escape(label)}"><rect width="${width}" height="${height}" fill="${card.photo ? "#000" : NIGHT}"/>`
    + (card.photo ? `<defs>${shade}<linearGradient id="low" x2="0" y2="1"><stop offset=".76" stop-opacity="0"/><stop offset=".93" stop-opacity=".88"/></linearGradient></defs><image href="${escape(card.photo)}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"/><rect width="${width}" height="${height}" fill="url(#top)"/><rect width="${width}" height="${height}" fill="url(#low)"/>` : "")
    + (card.art?.(box) ?? "")
    + text(margin - titleSize * 0.05, titleY, card.title, { size: titleSize, fill: SNOW, weight: 700, spacing: r(-titleSize * 0.035) })
    + text(margin, underY, card.under, { size: underSize, fill: MIST })
    + paragraph(margin, sentenceY, sentence, { size: wordSize, fill: SNOW, weight: 700 }, 1.2)
    + (card.figure ? text(margin, figureY, card.figure, { size: figureSize, fill: card.glow, weight: 700, spacing: r(-figureSize * 0.03) }) + paragraph(margin, unitY, unit, { size: unitSize, fill: SNOW }, 1.2) : "")
    + text(tall ? margin : width - margin, siteY, SITE, { size: tall ? 30 : 23, fill: LAMP, weight: 700, anchor: tall ? "start" : "end" })
    + paragraph(margin, sourceY, source, { size: fine, fill: MIST }) + "</svg>";
}

type ShareFact = Readonly<{ name: string; kind: string; light: keyof typeof FACT_GLOW; show: string; unit: string; year: number | string | null; sentence: string; source: Readonly<{ label: string }> }>;
/** A county's own card: its name, its one checked fact and where that comes from, over its own land. */
export const countyCard = (fact: ShareFact, photo?: string): ShareCard => ({
  title: fact.name, under: "County, Kansas", sentence: fact.sentence, figure: fact.show, unit: fact.unit, glow: FACT_GLOW[fact.light], photo,
  source: `Source: ${fact.source.label}${fact.kind === "rank" && fact.year ? `, ${fact.year}` : ""}. Picture: land heights from USGS, town lights from the 2020 census, outline from the ${ATLAS}.`,
});

type StateMap = Readonly<{ width: number; height: number; counties: readonly Readonly<{ path: string }>[] }>;
/** The daily puzzle's own card. Every county is drawn alike, so it can't point at an answer. */
export const guessCard = (map: StateMap): ShareCard => ({
  title: "Kansas Guess", under: "The daily county puzzle", sentence: "Which county is it? You get six guesses.", glow: LAMP, source: `County lines: ${ATLAS}.`,
  art: box => {
    const zoom = Math.min(box.width / map.width, box.height / map.height), x = box.x + (box.width - map.width * zoom) / 2, y = box.y + (box.height - map.height * zoom) / 2, mark = map.height * zoom * 0.8;
    return `<g transform="translate(${r(x)} ${r(y)}) scale(${zoom.toFixed(4)})" fill="#274058" stroke="#56708a" stroke-width="2" stroke-linejoin="round">${map.counties.map(county => `<path d="${county.path}"/>`).join("")}</g>${text(x + map.width * zoom / 2, y + map.height * zoom / 2 + mark * 0.36, "?", { size: r(mark), fill: LAMP, weight: 700, anchor: "middle" })}`;
  },
});

/** One finished puzzle. `marks` holds a compass bearing in degrees for each miss and null for the right county. Neither the county
 * nor any guess is named or placed, so the picture can be sent to someone who hasn't played. */
export function guessResultCard(number: number, marks: readonly (number | null)[], most: number): ShareCard {
  const right = marks.includes(null);
  return {
    title: "Kansas Guess", under: `Puzzle no. ${number}`, sentence: right ? `Solved in ${marks.length} of ${most} guesses.` : `Not solved in ${most} guesses.`, glow: LAMP,
    source: "An arrow points from a wrong guess toward the county. The county is not named here.",
    art: box => {
      const across = 3, gap = 20, cell = Math.min((box.width - gap * (across - 1)) / across, (box.height - gap) / 2), left = box.x + (box.width - cell * across - gap * (across - 1)) / 2, top = box.y + (box.height - cell * 2 - gap) / 2;
      return Array.from({ length: most }, (_, i) => {
        const x = left + (i % across) * (cell + gap), y = top + Math.floor(i / across) * (cell + gap), mark = marks[i], middle = `translate(${r(x + cell / 2)} ${r(y + cell / 2)})`, unit = (cell / 100).toFixed(4);
        const sign = mark === undefined ? "" : mark === null ? `<path transform="${middle} scale(${unit})" d="M-24 2L-7 20L26 -18" fill="none" stroke="${NIGHT}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`
          : `<path transform="${middle} rotate(${mark}) scale(${unit})" d="M0 28V-26M-20 -7L0 -28L20 -7" fill="none" stroke="${SNOW}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`;
        return `<rect x="${r(x)}" y="${r(y)}" width="${r(cell)}" height="${r(cell)}" rx="${r(cell * 0.12)}" fill="${mark === undefined ? "none" : mark === null ? LAMP : "#2f5a7d"}"${mark === undefined ? ` stroke="#3a4c5e" stroke-width="3"` : ""}/>${sign}`;
      }).join("");
    },
  };
}

/** Two maps of one place, lettered as in the game. It carries no year, so it asks the question without answering it. */
export const olderMapCard = (a: string, b: string): ShareCard => ({
  title: "Which map is older?", under: "Two old maps, one place", sentence: "Pick the older one, then see what changed.", glow: LAMP, source: "Maps: U.S. Geological Survey, Historical Topographic Map Collection.",
  art: box => {
    const gap = 20, cell = Math.min((box.width - gap) / 2, box.height), top = box.y + (box.height - cell) / 2, left = box.x + (box.width - cell * 2 - gap) / 2;
    return [a, b].map((href, i) => { const x = left + i * (cell + gap); return `<image href="${escape(href)}" x="${r(x)}" y="${r(top)}" width="${r(cell)}" height="${r(cell)}"/><rect x="${r(x)}" y="${r(top)}" width="${r(cell * 0.26)}" height="${r(cell * 0.26)}" fill="${NIGHT}"/>${text(x + cell * 0.13, top + cell * 0.195, "AB"[i], { size: r(cell * 0.18), fill: LAMP, weight: 700, anchor: "middle" })}`; }).join("");
  },
});

/** A player's score so far: one square for each pair, filled when it was right. It names no place and no year. */
export const olderMapScoreCard = (answers: readonly boolean[], pairs: number): ShareCard => ({
  title: "Which map is older?", under: "Two old maps, one place", sentence: `I got ${answers.filter(Boolean).length} of ${answers.length} right.`, glow: LAMP, source: `Each square is one pair of maps, ${pairs} in all. Gold is right, blue is wrong, and an outline is not played yet.`,
  art: box => {
    const across = 8, rows = Math.ceil(pairs / across), step = Math.min(box.width / across, box.height / rows), cell = step * 0.82, left = box.x + (box.width - step * across + step - cell) / 2, top = box.y + (box.height - step * rows + step - cell) / 2;
    return Array.from({ length: pairs }, (_, i) => `<rect x="${r(left + (i % across) * step)}" y="${r(top + Math.floor(i / across) * step)}" width="${r(cell)}" height="${r(cell)}" rx="${r(cell * 0.16)}" ${answers[i] === undefined ? `fill="none" stroke="#3a4c5e" stroke-width="3"` : `fill="${answers[i] ? LAMP : "#2f5a7d"}"`}/>`).join("");
  },
});

export const journeyCard = (photo?: string): ShareCard => ({
  title: "Kansas journey", under: "The whole story, in 3D", sentence: "Pick your county and follow it through history.", glow: LAMP, photo,
  source: "Taller columns had more people in 1930. Source: U.S. Census, tabulated in the Kansas Statistical Abstract. County lines: " + ATLAS + ".",
});

const LAND_CREDIT = `Picture: land heights from USGS, town lights from the 2020 census, outline from the ${ATLAS}.`;
/** The front page's card, and the one for every page without a picture of its own. */
export const kansasCard = (photo?: string): ShareCard => ({
  title: "Kansas", under: "Frontier Matrix", sentence: "Find your county, then see its weather, water, farms and history.", glow: LAMP, photo, source: LAND_CREDIT,
});
export const lightTableCard = (photo?: string): ShareCard => ({
  title: "Light Table", under: "Kansas comes apart in 3D", sentence: "Lift the land to see the wells and earthquakes underneath.", glow: LAMP, photo, source: LAND_CREDIT,
});
export const throughTimeCard = (photo?: string): ShareCard => ({
  title: "Through time", under: "Kansas since 1855", sentence: "Drag the years and watch all 105 counties change.", glow: LAMP, photo,
  source: `Taller means warmer: 2012 against each county’s own 1901–2000 average. Source: NOAA nClimDiv. Land heights from USGS, outline from the ${ATLAS}.`,
});
/** The pages drawn from their own 3D view, by the name of their picture. */
export const PAGE_CARDS = { kansas: kansasCard, "light-table": lightTableCard, "kansas-through-time": throughTimeCard } as const;
