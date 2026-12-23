// The rules of Which map is older? (/older-map). The pairs and their notes are in older-map-pairs.json, and
// scripts/prepare-older-map-images.py cuts the pictures from the USGS scans that the pairs name.
export type MapSheet = Readonly<{ sheet: string; year: number; scale: number; scan: number }>;
export type MapPair = Readonly<{
  id: string; place: string; county: string;
  /** Middle of the picture, and how many kilometers wide it is. Both maps show the same ground. */
  center: readonly [lon: number, lat: number]; km: number;
  older: MapSheet; newer: MapSheet; note: string;
}>;
export type Side = "A" | "B";

const SCANS = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/PDF/KS";
export const picture = (pair: MapPair, sheet: MapSheet) => `/older-map/${sheet.scan}-${pair.id}.webp`;
export const scanHref = ({ sheet, scan, year, scale }: MapSheet) => `${SCANS}/${scale}/KS_${encodeURIComponent(sheet)}_${scan}_${year}_${scale}_geo.pdf`;

/** Which side has the older map. It looks random but stays put, so a reload does not swap the maps. */
export const olderSide = (pair: MapPair): Side => (Math.floor(pair.older.scan / 2) + pair.newer.scan) % 2 ? "A" : "B";
export const sides = (pair: MapPair): Readonly<Record<Side, MapSheet>> => olderSide(pair) === "A" ? { A: pair.older, B: pair.newer } : { A: pair.newer, B: pair.older };

/** Whether each answered pair was right, by pair id, kept in this browser only. */
export type OlderMapLog = Readonly<Record<string, boolean>>;
export const STORAGE_KEY = "kfm-older-map-v1";
export function parseLog(raw: string | null, pairs: readonly MapPair[]): OlderMapLog {
  try {
    const value: unknown = JSON.parse(raw ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([id, right]) => typeof right === "boolean" && pairs.some(pair => pair.id === id)));
  } catch { return {}; }
}
export const nextPair = (log: OlderMapLog, pairs: readonly MapPair[]) => pairs.find(pair => !(pair.id in log)) ?? null;
export const score = (log: OlderMapLog) => ({ seen: Object.keys(log).length, right: Object.values(log).filter(Boolean).length });
