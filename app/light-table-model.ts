// The Light Table: which layers Kansas pulls apart into, how high each one floats, what the plumb line says at each, and
// the scale each is drawn at. Pure functions, shared by the page, the 3D scene, the flat drawing and the tests.
import { drawn, type ArriveMap } from "./arrive-model";
import { LAND_STRETCH } from "./light-table-ground";

export type Town = readonly [lon: number, lat: number, people: number, name: string, gnis: string];
export type Well = readonly [lon: number, lat: number, feet: number, site: string];
export type Quake = readonly [lon: number, lat: number, km: number, magnitude: number, date: string, id: string];
export type Surface = Readonly<{ format: string; census: number; uncounted: number; towns: readonly Town[] }>;
export type Below = Readonly<{ format: string; winter: number; years: readonly [number, number]; wells: readonly Well[]; quakes: readonly Quake[] }>;

export type Rivers = Readonly<{ format: string; retrieved: string; rivers: readonly Readonly<{ name: string; order: number; lines: readonly (readonly (readonly [lon: number, lat: number])[])[] }>[] }>;

/** From the top of the stack to the bottom, the order they come apart in. */
export const LAYER_IDS = ["people", "land", "water", "deep"] as const;
export type LayerId = typeof LAYER_IDS[number];
export const LAYER_NAMES: Record<LayerId, string> = { people: "People", land: "Land", water: "Water", deep: "Deep" };

/** The drawing is 1,000 units wide and one unit is this many kilometers of Kansas, from its own latitude scale. */
export const kmPerUnit = ({ at }: Pick<ArriveMap, "at">) => 110.95 / at.perLat;
/** How many times taller than life each layer is drawn in 3D, and in the flat drawing, which shows no hills. */
export const STRETCH = { land: LAND_STRETCH, water: 1330, deep: 8.5 } as const, FLAT_STRETCH = { water: 600, deep: 6 } as const;
const KM_PER_FOOT = 0.0003048;
/** Drawing units from the ground down to the water. A well whose water stands above the ground has no thread. */
export const threadLength = (map: Pick<ArriveMap, "at">, feet: number, stretch: number = STRETCH.water) => (Math.max(0, feet) * KM_PER_FOOT * stretch) / kmPerUnit(map);
export const quakeDepth = (map: Pick<ArriveMap, "at">, km: number, stretch: number = STRETCH.deep) => (Math.max(0, km) * stretch) / kmPerUnit(map);

/** In 3D the ground rises over the visitor, carrying its towns and the wells that hang from it. The earthquakes stay down. */
export const LIFT = 105;
export function liftOf(open: number) { const t = Math.max(0, Math.min(1, (open - 0.12) / 0.68)); return LIFT * t * t * (3 - 2 * t); }
/** In the flat drawing the layers part one after another, from the top down. */
export function lifted(layer: LayerId, open: number) {
  const t = Math.max(0, Math.min(1, open * 1.45 - LAYER_IDS.indexOf(layer) * 0.15));
  return t * t * (3 - 2 * t);
}

export const MILES = 25;
const KM_PER_MILE = 1.609344;
export const milesBetween = (lonA: number, latA: number, lonB: number, latB: number) => {
  const half = Math.PI / 360, a = Math.sin((latB - latA) * half) ** 2 + Math.cos(latA * half * 2) * Math.cos(latB * half * 2) * Math.sin((lonB - lonA) * half) ** 2;
  return (2 * 6371.0088 * Math.asin(Math.sqrt(a))) / KM_PER_MILE;
};
/** The closest record to a spot, with its distance, however far away. */
export function nearest(records: readonly (readonly [number, number, ...unknown[]])[], lon: number, lat: number): { index: number; miles: number } | null {
  let index = -1, miles = Infinity;
  for (let i = 0; i < records.length; i++) {
    // A quick look at latitude first: a degree is about 69 miles.
    if (Math.abs(records[i][1] - lat) * 68 > miles) continue;
    const far = milesBetween(lon, lat, records[i][0], records[i][1]);
    if (far < miles) { miles = far; index = i; }
  }
  return index < 0 ? null : { index, miles };
}

/** Drawing coordinates back to longitude and latitude. */
export const undrawn = ({ at }: Pick<ArriveMap, "at">, x: number, y: number): [number, number] => [at.lon + (x - at.x) / at.perLon, at.lat - (y - at.y) / at.perLat];
export { drawn };

const number = (value: number) => value.toLocaleString("en-US");
const away = (miles: number) => miles < 0.5 ? "right here" : miles < 1.5 ? "1 mile away" : `${Math.round(miles)} miles away`;
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" });
export const day = (iso: string) => DAY.format(new Date(`${iso}T00:00:00Z`));
export type Finding = Readonly<{ layer: LayerId; big: string; small: string; note?: string; index: number | null; link: { href: string; label: string } | null }>;

/** What the plumb line meets on its way down at one spot. A record farther than 25 miles is not offered as this place's. */
export function findings({ surface, below, feet, lon, lat, chosen }: { surface: Surface; below: Below; feet: number; lon: number; lat: number; chosen?: { layer: LayerId; index: number } | null }): Finding[] {
  const at = (layer: LayerId, records: readonly (readonly [number, number, ...unknown[]])[]) =>
    chosen?.layer === layer ? { index: chosen.index, miles: milesBetween(lon, lat, records[chosen.index][0], records[chosen.index][1]) } : nearest(records, lon, lat);
  const town = at("people", surface.towns), well = at("water", below.wells), quake = at("deep", below.quakes), out: Finding[] = [];
  if (town) {
    const [, , people, name] = surface.towns[town.index];
    out.push({ layer: "people", index: town.index, big: name, small: `${number(people)} ${people === 1 ? "person" : "people"} in the ${surface.census} census, ${away(town.miles)}`, link: { href: "/datasets", label: "Census counts" } });
  }
  out.push({ layer: "land", index: null, big: `${number(Math.round(feet / 10) * 10)} feet`, small: "above the sea, about", link: { href: "https://www.usgs.gov/3d-elevation-program", label: "USGS elevation" } });
  if (well && well.miles <= MILES) {
    const [, , depth, site] = below.wells[well.index];
    out.push({ layer: "water", index: well.index, big: depth < 0 ? "Water at the surface" : `${number(Math.round(depth))} feet to water`, small: `in the ${chosen?.layer === "water" ? "well you touched" : "nearest measured well"}, winter ${below.winter}, ${away(well.miles)}`,
      ...(depth < 0 ? { note: "Water stood above the ground in this well." } : {}), link: { href: `https://geohydro.kgs.ku.edu/geohydro/wizard/wizardwelldetail.cfm?usgs_id=${site.slice(site.indexOf("-") + 1)}`, label: "State well record" } });
  } else out.push({ layer: "water", index: null, big: "Dark here", small: `No well within ${MILES} miles was measured in winter ${below.winter}.`, link: null });
  if (quake && quake.miles <= MILES) {
    const [, , km, magnitude, date, id] = below.quakes[quake.index];
    out.push({ layer: "deep", index: quake.index, big: `Magnitude ${magnitude.toFixed(1)}`, small: `earthquake on ${day(date)}, listed ${km} km down, ${away(quake.miles)}`,
      ...(km === 5 ? { note: "Exactly 5 km is often a depth that was assigned, not measured." } : {}), link: { href: `https://earthquake.usgs.gov/earthquakes/eventpage/${id}`, label: "USGS earthquake record" } });
  } else out.push({ layer: "deep", index: null, big: "Dark here", small: `No earthquake recorded within ${MILES} miles, ${below.years[0]} to ${below.years[1]}.`, link: null });
  return out;
}

export type Counts = Readonly<{ census: number; winter: number; years: readonly number[]; towns: number; wells: number; quakes: number; winters: readonly number[] }>;
/** One sentence on what a layer's light is and one on its scale. */
export function layerWords(layer: LayerId, counts: Counts, flat = false): string {
  const { water, deep } = flat ? FLAT_STRETCH : STRETCH;
  switch (layer) {
    case "people": return `${number(counts.towns)} towns and places, with one light for every 100 people the ${counts.census} census counted.`;
    case "land": return flat ? "Every county, colored by its average height." : `The measured shape of the ground, drawn about ${STRETCH.land} times taller than life.`;
    case "water": return `${number(counts.wells)} wells measured in winter ${counts.winter}. Each thread is the depth to water, drawn about ${number(water)} times deeper than life.`;
    case "deep": return `${number(counts.quakes)} recorded earthquakes, ${counts.years[0]} to ${counts.years[1]}, larger where stronger. Depth is drawn about ${deep} times deeper than life. Rings mark depths of exactly 5 km, which are often assigned.`;
  }
}
