// County history for the county pages: dated boundaries (Newberry atlas) and census population 1860–2020.
// app/county-history.generated.json is written by scripts/prepare-county-history.mjs from data/county-history-v1/,
// a copy of Kansas Frontier Matrix's first released dataset.
import history from "./county-history.generated.json";

export type BoundaryVersion = { start: string; end: string; areaSqMi: number; change: string; citation: string; path: string; boundaryChanged: boolean };
export type DownloadFile = { href: string; sha256: string; bytes: number };
export type CountyHistory = { fips: string; created: string; downloads: { population: DownloadFile; boundaries: DownloadFile }; population: [year: number, people: number | null][]; versions: BoundaryVersion[] };

export const COUNTY_HISTORY_SOURCE = history.source;
export const COUNTY_HISTORY_BOX = history.box;
export const COUNTY_HISTORY_DOWNLOADS = history.downloads;
const BY_FIPS = new Map((history.counties as unknown as CountyHistory[]).map(county => [county.fips, county]));
export const countyHistory = (fips: string): CountyHistory | undefined => BY_FIPS.get(fips);

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "1867-02-26" → "February 26, 1867", without time zones. */
export function historyDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return `${MONTHS[month - 1]} ${day}, ${year}`;
}

/** The atlas writes county names in capitals; keep its words but use ordinary case for reading. */
export function readableChange(text: string) {
  return text.replace(/\b(Mc)?([A-Z]{2,})\b/g, (word, mc: string | undefined, rest: string) =>
    ["NCA"].includes(word) ? "non-county area" : (mc ?? "") + rest[0] + rest.slice(1).toLowerCase());
}

/** The census years with a count, and the largest count, for scaling a chart. */
export function populationSeries(county: CountyHistory) {
  const counted = county.population.filter((entry): entry is [number, number] => entry[1] !== null);
  return { counted, peak: counted.reduce((most, [year, people]) => people > most[1] ? [year, people] as [number, number] : most, counted[0]) };
}

/** How many times the lines moved, when today's lines were first drawn, and how many other recorded changes (renames,
 * spelling changes, re-creation with the same lines) left the boundary where it was. */
export function boundarySummary(county: CountyHistory) {
  const { versions } = county;
  const moves = versions.filter(version => version.boundaryChanged).length;
  let since = versions.length - 1;
  while (since > 0 && !versions[since].boundaryChanged) since--;
  return { moves, currentSince: versions[since].start, otherChanges: versions.length - 1 - moves };
}

/** A ready-to-paste citation for one county's files. */
export function historyCitation(name: string) {
  return `Kansas Frontier Matrix. “${name}, Kansas: county boundaries 1855–2000 and census population 1860–2020.” Kansas county history v1 (${history.source.release}), released December 17, 2026. https://kansasfrontiermatrix.com/data/county-history/v1/. Boundaries from the Atlas of Historical County Boundaries, The Newberry Library (CC BY-NC-SA 2.5).`;
}

/** "10,471 bytes" → "10 KB"; small files keep a decimal so they do not read as zero. */
export function fileSize(bytes: number) {
  if (bytes < 1000) return `${bytes} bytes`;
  const kb = bytes / 1000;
  return kb < 1000 ? `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB` : `${(kb / 1000).toFixed(1)} MB`;
}
