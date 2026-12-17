// Watersheds and stream gauges for the county pages: USGS Watershed Boundary Dataset HUC12 watersheds and the USGS
// stream gauges that report daily discharge. app/kansas-watersheds.generated.json is written by
// scripts/prepare-kansas-watersheds.mjs from data/kansas-watersheds-v1/, a copy of Kansas Frontier Matrix's
// watersheds release.
import table from "./kansas-watersheds.generated.json";

export type CountyGauge = { site: string; name: string; huc12: string; drainageSqMi: number | null; begin: string; end: string; reporting: boolean };
export type CountyWatershed = { huc12: string; name: string; areaSqKm: number; gauges: number };
type CountyWater = { gauges: CountyGauge[]; watersheds: CountyWatershed[] };

export const KANSAS_WATERSHEDS_SOURCE = table.source;
export const KANSAS_WATERSHEDS_DOWNLOADS = table.downloads;
export const KANSAS_WATERSHEDS_TOTALS = table.totals;
const BY_FIPS = table.counties as unknown as Record<string, CountyWater>;
export const countyWater = (fips: string): CountyWater | undefined => BY_FIPS[fips];

const WORDS: Record<string, string> = {
  R: "River", C: "Creek", CR: "Creek", CK: "Creek", NR: "near", AB: "above", BL: "below", AT: "at", TRIB: "Tributary",
  N: "North", S: "South", E: "East", W: "West", F: "Fork", FK: "Fork", NF: "North Fork", SF: "South Fork",
  RES: "Reservoir", DIV: "Diversion", DV: "Diversion", BLW: "below", ABV: "above", BTMS: "Bottoms", L: "Little", LTL: "Little", WB: "West Branch", EB: "East Branch", NB: "North Branch", SB: "South Branch", MF: "Middle Fork", NFK: "North Fork", SFK: "South Fork", CN: "Canal", DR: "Drain", TR: "Tributary", LK: "Lake", FT: "Fort", RD: "Road", AV: "Avenue", HWY: "Highway", AND: "and", OF: "of", NEAR: "near",
};
/** NWIS station names are capitalized and abbreviated ("KANSAS R AT TOPEKA, KS"); spell out the common words. */
export function readableStation(name: string) {
  return name.replace(/,\s*KS\.?$/i, "").split(/(\s+|-)/).map(part => {
    if (/^\s+$|^-$/.test(part) || part === "") return part;
    const [, word, tail] = part.match(/^(.*?)([.,]*)$/)!;
    if (word === "") return part;
    if (WORDS[word]) return WORDS[word] + tail.replace(".", "");
    if (/\d/.test(word)) return part;
    return word[0] + word.slice(1).toLowerCase() + tail;
  }).join("");
}

export const usgsStationHref = (site: string) => `https://waterdata.usgs.gov/monitoring-location/${site}/`;

/** "1917" from "1917-06-12"; the record runs to the last day NWIS listed. */
export const recordYear = (iso: string) => iso.slice(0, 4);
