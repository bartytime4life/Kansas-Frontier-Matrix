// The counties and river gauges a visitor keeps, for /my-places. The list stays in the visitor's browser and is never sent anywhere.

export const STORAGE_KEY = "kfm-my-places-v1";
/** Where the Explorer map keeps its saved views (WORKSPACE_STORAGE_KEY in app/page.tsx). This page only reads their names. */
export const MAP_VIEWS_KEY = "kfm-map-workspaces-v1";
export const MAP_VIEWS_HREF = "/?mapui=open&maptab=places";
export const MAX_KEPT = 12;

export type PlaceKind = "counties" | "rivers";
/** Counties by five-digit FIPS code and rivers by USGS gauge number, each in the visitor's own order. */
export type MyPlaces = Readonly<Record<PlaceKind, readonly string[]>>;
export const NO_PLACES: MyPlaces = { counties: [], rivers: [] };

const ID: Record<PlaceKind, RegExp> = { counties: /^20\d{3}$/, rivers: /^\d{8,15}$/ };
const row = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const list = (value: unknown, kind: PlaceKind) => Array.isArray(value)
  ? [...new Set(value.filter((id): id is string => typeof id === "string" && ID[kind].test(id)))].slice(0, MAX_KEPT) : [];

/** Reads a stored list. Anything damaged is left out, and the rest is kept. */
export function parsePlaces(raw: string | null): MyPlaces {
  try {
    const value: unknown = JSON.parse(raw ?? "null");
    return row(value) ? { counties: list(value.counties, "counties"), rivers: list(value.rivers, "rivers") } : NO_PLACES;
  } catch { return NO_PLACES; }
}

export const isKept = (places: MyPlaces, kind: PlaceKind, id: string) => places[kind].includes(id);
/** Adds a place at the end, or at `index` to undo a removal. Null when the list is full or the id is not one. */
export function keepPlace(places: MyPlaces, kind: PlaceKind, id: string, index = places[kind].length): MyPlaces | null {
  if (isKept(places, kind, id)) return places;
  if (places[kind].length >= MAX_KEPT || !ID[kind].test(id)) return null;
  const next = [...places[kind]];
  next.splice(index, 0, id);
  return { ...places, [kind]: next };
}
export const dropPlace = (places: MyPlaces, kind: PlaceKind, id: string): MyPlaces => ({ ...places, [kind]: places[kind].filter(entry => entry !== id) });
export function movePlace(places: MyPlaces, kind: PlaceKind, id: string, step: -1 | 1): MyPlaces {
  const next = [...places[kind]], from = next.indexOf(id), to = from + step;
  if (from < 0 || to < 0 || to >= next.length) return places;
  [next[from], next[to]] = [next[to], next[from]];
  return { ...places, [kind]: next };
}

/** Names of the map views saved in the Explorer. Nothing else is read from them, and nothing is changed. */
export function mapViewNames(raw: string | null): string[] {
  try {
    const value: unknown = JSON.parse(raw ?? "null");
    return Array.isArray(value) ? value.flatMap(view => row(view) && typeof view.name === "string" && view.name.trim() ? [view.name.trim().slice(0, 50)] : []).slice(0, 12) : [];
  } catch { return []; }
}
