// Towns and other places for the county pages: census-counted cities and CDPs, 1900–2020, and USGS historical towns
// and military posts. app/kansas-places.generated.json is written by scripts/prepare-kansas-places.mjs from
// data/kansas-places-v1/, a copy of Kansas Frontier Matrix's places release.
import places from "./kansas-places.generated.json";

export type PlaceKind = "city" | "CDP" | "historical town" | "military post";
export type CountyPlace = {
  name: string; kind: PlaceKind; status: string; first: number | null; last: number | null;
  latest: [year: number, people: number] | null; peak: [year: number, people: number] | null;
};

export const KANSAS_PLACES_SOURCE = places.source;
export const KANSAS_PLACES_DOWNLOADS = places.downloads;
export const KANSAS_PLACES_TOTAL = places.total;
const BY_FIPS = places.counties as unknown as Record<string, CountyPlace[]>;
export const countyPlaces = (fips: string): CountyPlace[] => BY_FIPS[fips] ?? [];

export const PLACE_KIND_LABELS: Record<PlaceKind, string> = {
  city: "City", CDP: "Census-designated place", "historical town": "Historical town", "military post": "Military post",
};

/** Places the census counted, and places USGS lists only as historical, kept apart because only the first have counts. */
export function splitPlaces(list: CountyPlace[]) {
  return { counted: list.filter(place => place.first !== null), historical: list.filter(place => place.first === null) };
}

/** "1910–2020", or one year when the census counted the place once. */
export function countedSpan(place: CountyPlace) {
  if (place.first === null || place.last === null) return "";
  return place.first === place.last ? String(place.first) : `${place.first}–${place.last}`;
}
