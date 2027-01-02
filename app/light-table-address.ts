// The address of one view of the Light Table: how far it is pulled apart, the layer in front, the place, the year and the
// angle. Anything missing or wrong in an address is left at its usual value, so an old or cut link still opens the page.
import { LAYER_IDS, type LayerId } from "./light-table-model";
import { FIRST_YEAR, LAST_YEAR } from "./light-table-years";

/** How the visitor has turned the model: degrees around, degrees up, and 1 for the usual distance. */
export type Angle = Readonly<{ yaw: number; tilt: number; near: number }>;
export type Place = Readonly<{ county: string }> | Readonly<{ lon: number; lat: number }>;
export type SharedView = Readonly<{ open: number; layer: LayerId | null; place: Place | null; year: number | null; angle: Angle }>;

export const USUAL: Angle = { yaw: 0, tilt: 0, near: 1 };
const numbers = (text: string | null, count: number) => { const parts = text?.split(",").map(part => part.trim() === "" ? NaN : Number(part)) ?? []; return parts.length === count && parts.every(Number.isFinite) ? parts : null; };
const between = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value)), to = (value: number, places: number) => String(Number(value.toFixed(places)));

export function viewAddress({ open, layer, place, year, angle }: SharedView): string {
  const query = new URLSearchParams();
  // The years lift the ground by themselves and show no single place or layer.
  if (year !== null) query.set("year", String(year));
  else {
    if (open > 0.005) query.set("open", to(open, 2));
    if (layer) query.set("layer", layer);
    if (place) { if ("county" in place) query.set("county", place.county); else query.set("at", `${to(place.lon, 3)},${to(place.lat, 3)}`); }
  }
  const yaw = ((angle.yaw + 180) % 360 + 360) % 360 - 180;
  if (Math.abs(yaw) > 0.5 || Math.abs(angle.tilt) > 0.5 || Math.abs(angle.near - 1) > 0.01) query.set("view", [to(yaw, 0), to(angle.tilt, 0), to(angle.near, 2)].join(","));
  const text = query.toString().replaceAll("%2C", ","); return text && `?${text}`;
}

/** Null when the address asks for nothing, so the page opens as usual. */
export function readView(search: string, counties: ReadonlySet<string>): SharedView | null {
  const query = new URLSearchParams(search), asked = Number(query.get("year") ?? NaN), year = Number.isInteger(asked) && asked >= FIRST_YEAR && asked <= LAST_YEAR ? asked : null;
  const [open] = numbers(query.get("open"), 1) ?? [0], layer = LAYER_IDS.find(id => id === query.get("layer")) ?? null, county = query.get("county"), at = numbers(query.get("at"), 2), view = numbers(query.get("view"), 3);
  const place: Place | null = county && counties.has(county) ? { county } : at ? { lon: at[0], lat: at[1] } : null;
  const angle = view ? { yaw: between(view[0], -180, 180), tilt: between(view[1], -70, 70), near: between(view[2], 0.25, 1.6) } : USUAL;
  const found = year !== null ? { open: 0, layer: null, place: null, year, angle } : { open: between(open, 0, 1), layer, place, year, angle };
  return found.year !== null || found.open || found.layer || found.place || view ? found : null;
}
