/** One traced building. "in1939" and "in2023" say what a person looking at each photo sees inside the 1920 outline. */
export type Reading = "building" | "part" | "open" | "unclear";
export type SanbornBuilding = { id: number; material: string; m2: number; in1939: Reading; in2023: Reading; points: string };
export type SanbornSheet = { width: number; height: number; nearestM: { cemetery: number; boardingSchool: number }; buildings: readonly SanbornBuilding[] };

export const LAYERS = [
  { year: 1920, name: "1920 map", alt: "Sanborn fire insurance map of central Garden City, March 1920" },
  { year: 1939, name: "1939 photo", alt: "Aerial photo of the same blocks, 1939" },
  { year: 2023, name: "2023 photo", alt: "Aerial photo of the same blocks, July 17, 2023" },
] as const;
export type LayerYear = (typeof LAYERS)[number]["year"];
export const picture = (year: LayerYear) => `/sanborn/garden-city-${year}.webp`;

export const READINGS: readonly { reading: Reading; label: string }[] = [
  { reading: "open", label: "No building there" },
  { reading: "part", label: "Building on part of it" },
  { reading: "building", label: "A building there" },
  { reading: "unclear", label: "Can't tell from the photo" },
];

export type Spot = { id: string; name: string; note: string; buildings: readonly number[] };
export const SPOTS: readonly Spot[] = [
  { id: "stone-hotel", name: "Stone Hotel", note: "The 1920 map names it and a building fills the outline in 1939. In 2023 it is a parking lot.", buildings: [28] },
  { id: "lumber-yards", name: "Dierks-Peters and McAllister lumber yards", note: "Most of the sheds' outlines still hold buildings in 1939. In 2023 the whole half block is parking.", buildings: [37, 38, 46, 52, 53, 54] },
  { id: "court-house", name: "Court house and stores", note: "In 1920 the court house shared this row with a grocery. A building covers all of it in 1939. In 2023 one stands on the north half and the south half is grass.", buildings: [82] },
  { id: "auto-repair", name: "Secondhand store and auto repair", note: "Buildings fill this corner in 1939. In 2023 it is bare ground with one small shed.", buildings: [75, 76, 77] },
  { id: "post-office", name: "Post office", note: "A building with the same outline stands here in all three.", buildings: [45] },
];

export function count(buildings: readonly SanbornBuilding[], key: "in1939" | "in2023", reading: Reading) {
  return buildings.filter(building => building[key] === reading).length;
}

/** The zoom and shift that put a spot in the middle of the frame, kept inside the picture. */
export function view(sheet: SanbornSheet, spot: Spot | null) {
  if (!spot) return { zoom: 1, left: 0, top: 0 };
  const corners = sheet.buildings.filter(building => spot.buildings.includes(building.id)).flatMap(building => building.points.split(" ").map(point => point.split(",").map(Number)));
  const xs = corners.map(([x]) => x), ys = corners.map(([, y]) => y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const zoom = Math.max(1, Math.min(4, .6 / Math.max((x1 - x0) / sheet.width, (y1 - y0) / sheet.height)));
  const shift = (middle: number, size: number) => Math.min(0, Math.max(100 - 100 * zoom, 50 - 100 * zoom * middle / size));
  return { zoom, left: shift((x0 + x1) / 2, sheet.width), top: shift((y0 + y1) / 2, sheet.height) };
}
