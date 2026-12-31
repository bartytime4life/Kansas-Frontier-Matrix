import { CROP_COLORS } from "../crop-colors.mjs";
import data from "./crops.json" with { type: "json" };

export type Measure = "harvested" | "production" | "yield" | "planted";
export type Crop = "wheat" | "corn" | "sorghum" | "soybeans";
type Series = Record<Measure, (number | null)[]>;

export const CROPS_SINCE_1866 = data as { source: { url: string; sha256: string; capturedAt: string }; years: [number, number]; crops: Record<Crop, Series> };
export const [FIRST_YEAR, LAST_YEAR] = CROPS_SINCE_1866.years;
export const DOWNLOAD = "/data/kansas-statewide-crops/v1/kansas_crops_since_1866.csv";
/** Same crop order as the Crops section of the county pages. */
export const CROPS: { id: Crop; label: string; color: string }[] = [
  { id: "wheat", label: "Wheat", color: CROP_COLORS.wheat }, { id: "corn", label: "Corn", color: CROP_COLORS.corn },
  { id: "sorghum", label: "Sorghum", color: CROP_COLORS.sorghum }, { id: "soybeans", label: "Soybeans", color: CROP_COLORS.soybeans },
];
export const MEASURES: { id: Measure; label: string; unit: string; high: string }[] = [
  { id: "harvested", label: "Acres harvested", unit: "acres", high: "largest" },
  { id: "production", label: "Bushels grown", unit: "bushels", high: "largest" },
  { id: "yield", label: "Yield", unit: "bushels an acre", high: "highest" },
  { id: "planted", label: "Acres planted", unit: "acres", high: "largest" },
];
export const WHEAT_HISTORY = "https://www.nass.usda.gov/sites/default/files/Statistics_by_State/Kansas/Publications/Cooperative_Projects/KS-wheat-history-26.pdf";
export const SAMPLING_HISTORY = "https://www.nass.usda.gov/sites/default/files/Education_and_Outreach/Reports%2C_Presentations_and_Conferences/Survey_Reports/Sampling%20Methods%20in%20Agriculture.pdf";

/** How the estimates were made, by the year each way of counting was in use (Bosecker, NASS, 1988). */
export const ERAS = [
  { from: 1866, label: "Local judgment", short: "Judgment" }, { from: 1922, label: "Farm reports", short: "Reports" }, { from: 1965, label: "Random samples", short: "Samples" },
] as const;

/** Years worth stopping at. tests/harvest-since-1866.test.mjs checks every figure and record named here. */
export const MOMENTS: { year: number; measure: Measure; title: string; text: string; wheatHistory?: true; story?: true }[] = [
  { year: 1874, measure: "yield", title: "The grasshopper year", text: "Corn made 10.5 bushels an acre, down from 23.5 the year before. Wheat made 13.7, close to the 14 of 1873.", story: true },
  { year: 1889, measure: "production", title: "A corn state", text: "259.8 million bushels of corn, more than eight times the wheat crop. Kansas did not grow a bigger corn crop until 1994." },
  { year: 1913, measure: "yield", title: "Three bushels an acre", text: "The lowest corn yield in the record. A year later wheat made 20 bushels an acre and covered more ground than corn." },
  { year: 1917, measure: "planted", title: "A lost wheat crop", text: "9.6 million acres of wheat were planted and 3.7 million were harvested. It was the last year Kansas harvested more corn than wheat, by acres.", wheatHistory: true },
  { year: 1931, measure: "production", title: "Plenty, at 33 cents", text: "251.9 million bushels of wheat, a record until 1947. The price averaged 33 cents a bushel, the lowest on record.", wheatHistory: true },
  { year: 1934, measure: "production", title: "Almost no corn", text: "894,000 bushels, the smallest corn crop in the record. Two years earlier it was 120 million." },
  { year: 1935, measure: "harvested", title: "Half the wheat was never cut", text: "13.5 million acres planted, 6.9 million harvested. In western Kansas much of the wheat was blown out by high winds or covered by drifting soil.", wheatHistory: true },
  { year: 1952, measure: "production", title: "The first 300 million", text: "307.6 million bushels of wheat, after the wet, damaged harvest of 1951 gave 126.1 million.", wheatHistory: true },
  { year: 1957, measure: "harvested", title: "Sorghum passes wheat", text: "The only year Kansas harvested more acres of grain sorghum than wheat. Drought and the federal Soil Bank had cut wheat planting sharply.", wheatHistory: true },
  { year: 1997, measure: "production", title: "The biggest wheat crop", text: "501.4 million bushels, still the record." },
  { year: 2023, measure: "production", title: "Drought again", text: "201.3 million bushels of wheat, the smallest crop since 1966. About 29% of the planted wheat was not harvested.", wheatHistory: true },
  { year: 2025, measure: "production", title: "The biggest corn crop", text: "935.3 million bushels, from fewer acres than Kansas gave to corn in 1889." },
];

export const cropValue = (crop: Crop, measure: Measure, year: number) => CROPS_SINCE_1866.crops[crop][measure][year - FIRST_YEAR] ?? null;

/** The first year a crop has a figure for this measure. */
export const startYear = (crop: Crop, measure: Measure) => FIRST_YEAR + CROPS_SINCE_1866.crops[crop][measure].findIndex(value => value !== null);

/** Place of a year among all years with a figure, 1 being the largest; equal years share a place. */
export function cropRank(crop: Crop, measure: Measure, year: number) {
  const value = cropValue(crop, measure, year);
  if (value === null) return null;
  const all = CROPS_SINCE_1866.crops[crop][measure].filter(item => item !== null);
  return { place: all.filter(item => item > value).length + 1, of: all.length };
}

/** A round axis top at or above the largest value shown, with its step. */
export function axis(crops: Crop[], measure: Measure) {
  const peak = Math.max(...crops.flatMap(crop => CROPS_SINCE_1866.crops[crop][measure].map(value => value ?? 0)));
  const power = 10 ** Math.floor(Math.log10(peak / 4)), step = [1, 2, 2.5, 5, 10].map(n => n * power).find(n => n * 5 >= peak)!;
  return { step, top: Math.ceil(peak / step) * step };
}

export function ordinal(n: number) {
  const tail = n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${tail}`;
}

/** Where each picture starts, and the words on it there. The test checks that each one is true. */
export const STANDOUT: Record<Measure, { year: number; crop: Crop; words: string }> = {
  harvested: { year: 1917, crop: "corn", words: "1917: corn leads wheat for the last time" },
  production: { year: 1997, crop: "wheat", words: "1997: the biggest wheat crop" },
  yield: { year: 1913, crop: "corn", words: "1913: three bushels of corn an acre" },
  planted: { year: 1917, crop: "wheat", words: "1917: most of this wheat was lost" },
};
