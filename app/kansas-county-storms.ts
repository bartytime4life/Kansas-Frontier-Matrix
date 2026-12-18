// Storm history for the county pages: NOAA Storm Events records since 1950 and FEMA disaster declarations.
// app/kansas-county-storms.generated.json is written by scripts/prepare-kansas-county-storms.mjs from
// data/kansas-county-storms-v1/, a copy of Kansas Frontier Matrix's county storm history release.
import table from "./kansas-county-storms.generated.json";

export type StormColumn = "tornado" | "hail" | "thunderstorm_wind" | "flood" | "winter" | "other";
export type StormDecade = { decade: number; counts: Record<StormColumn, number>; deaths: number };
export type NotableStorm = { eventId: number; date: string; type: string; magnitude: string; deaths: number; injuries: number; damageProperty: number | null; damageCrops: number | null };
export type Declaration = { id: string; number: number; type: string; date: string; incident: string; title: string };
export type CountyStorms = {
  events: number; groups: Record<string, number>; deaths: number; injuries: number; damageProperty: number; damageCrops: number;
  strongestTornado: { rating: string; date: string; eventId: number } | null; deadliestYear: number | null;
  decades: StormDecade[]; notable: NotableStorm[]; declarations: Declaration[];
};

export const KANSAS_STORMS_SOURCE = table.source;
export const KANSAS_STORMS_DOWNLOADS = table.downloads;
export const KANSAS_STORMS_TOTALS = table.totals;
const BY_FIPS = table.counties as unknown as Record<string, CountyStorms>;
export const countyStorms = (fips: string): CountyStorms | undefined => BY_FIPS[fips];

export const STORM_COLUMN_LABELS: [StormColumn, string][] = [
  ["tornado", "Tornado"], ["hail", "Hail"], ["thunderstorm_wind", "Thunderstorm wind"], ["flood", "Flood"], ["winter", "Winter"], ["other", "Other"],
];
/** Groups NOAA did not record before 1996; their cells show a dash for earlier decades. */
export const LATE_COLUMNS = new Set<StormColumn>(["flood", "winter", "other"]);

export const stormEventHref = (eventId: number) => `https://www.ncei.noaa.gov/stormevents/eventdetails.jsp?id=${eventId}`;
export const declarationHref = (declaration: Declaration) => `https://www.fema.gov/disaster/${declaration.number}`;

const DECLARATION_TYPES: Record<string, string> = { DR: "major disaster", EM: "emergency", FM: "fire management" };
export const declarationKind = (type: string) => DECLARATION_TYPES[type] ?? type;

/** "WINTER STORMS AND FLOODING" → "Winter storms and flooding". */
export const sentenceCase = (title: string) => (title.charAt(0) + title.slice(1).toLowerCase()).replace(/covid-19/gi, "COVID-19");

/** Whole dollars a reader can scan: "$250 million", "$1.3 billion", "$45,000". */
export function damage(usd: number) {
  if (usd >= 1e9) return `$${(usd / 1e9).toFixed(1).replace(/\.0$/, "")} billion`;
  if (usd >= 1e6) return `$${(usd / 1e6).toFixed(usd >= 1e7 ? 0 : 1).replace(/\.0$/, "")} million`;
  return `$${new Intl.NumberFormat("en-US").format(usd)}`;
}

const plural = (n: number, one: string, many: string) => `${new Intl.NumberFormat("en-US").format(n)} ${n === 1 ? one : many}`;
/** "16 deaths, 450 injuries" / "1 injury" / "" */
export function casualties(deaths: number, injuries: number) {
  return [deaths > 0 && plural(deaths, "death", "deaths"), injuries > 0 && plural(injuries, "injury", "injuries")].filter(Boolean).join(", ");
}
