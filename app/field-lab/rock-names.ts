// The rock names the Drill knows, from the top of Kansas to the bottom, each in a few plain words. The words follow the
// Kansas Geological Survey's own guide to the rocks of Kansas (Bulletin 189, 1968). A color only tells one name from the
// next: most records say where a rock starts and nothing about how it looked.
import type { Rgb } from "./drill-model";

export const NAMES_GUIDE = "https://www.kgs.ku.edu/Publications/Bulletins/189/index.html";
export type RockName = Readonly<{ name: string; plain: string; color: Rgb; salt?: true }>;
const rgb = (hex: string): Rgb => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255) as unknown as Rgb;
export const ROCKS: Readonly<Record<string, RockName>> = {
  niobrara: { name: "Niobrara Chalk", plain: "Soft chalk and shale from an old sea.", color: rgb("#b9ab84") },
  greenhorn: { name: "Greenhorn Limestone", plain: "Thin beds of chalky limestone and shale.", color: rgb("#8f8a76") },
  dakota: { name: "Dakota", plain: "Clay, shale and sandstone.", color: rgb("#a8794a") },
  blaine: { name: "Blaine", plain: "Beds of gypsum with red shale between them.", color: rgb("#a86d58") },
  cedar: { name: "Cedar Hills Sandstone", plain: "Red sandstone and siltstone.", color: rgb("#94503a") },
  stone: { name: "Stone Corral", plain: "A hard bed of dolomite and anhydrite. Anhydrite is gypsum with no water in it.", color: rgb("#b5b0a4") },
  salt: { name: "Hutchinson Salt", plain: "The thick salt under central Kansas. Mines at Hutchinson dig into it.", color: rgb("#dfe3e6"), salt: true },
  chase: { name: "Chase", plain: "Thick limestones with flint, and shale between. They make the Flint Hills.", color: rgb("#8f866c") },
  council: { name: "Council Grove", plain: "Thin limestones and shales, one after another.", color: rgb("#6f7368") },
  wabaunsee: { name: "Wabaunsee", plain: "Mostly shale, with thin limestones.", color: rgb("#57636a") },
  topeka: { name: "Topeka Limestone", plain: "Limestone with some shale.", color: rgb("#a39a80") },
  heebner: { name: "Heebner Shale", plain: "A thin shale, black in the middle.", color: rgb("#3f4850") },
  lansing: { name: "Lansing", plain: "Limestones with shale between them.", color: rgb("#91896f") },
  marmaton: { name: "Marmaton", plain: "Limestone and shale.", color: rgb("#6c6f66") },
  cherokee: { name: "Cherokee", plain: "Sandstone and shale. Kansas’s most important coal beds are in it.", color: rgb("#4c5358") },
  morrow: { name: "Morrow", plain: "Old rock found only in southwest Kansas.", color: rgb("#8d6f52") },
  mississippian: { name: "Mississippian", plain: "Limestone and dolomite, often with flint.", color: rgb("#a08c69") },
  chattanooga: { name: "Shale and limestone under the Mississippian", plain: "Older shale and limestone. Records call it Kinderhook, Chattanooga or Woodford.", color: rgb("#4a4d57") },
  viola: { name: "Viola Limestone", plain: "Limestone and dolomite with some flint.", color: rgb("#8a8b7b") },
  simpson: { name: "Simpson", plain: "Old rock that includes the St. Peter Sandstone.", color: rgb("#9b8458") },
  arbuckle: { name: "Arbuckle", plain: "Very old dolomite, a hard cousin of limestone.", color: rgb("#7d7466") },
  reagan: { name: "Reagan Sandstone", plain: "Coarse sandstone, the first layer over the oldest rock.", color: rgb("#a56f47") },
  basement: { name: "The oldest rock", plain: "Granite and other hard rock under everything else, more than a billion years old.", color: rgb("#8c5a50") },
};
export const COAL_PLAIN = "A named bed of coal.";
/** A packed name: one of the rocks above, or "coal:Mulky" for one coal bed. */
export function rockName(key: string): RockName & Readonly<{ coal?: true }> {
  if (key.startsWith("coal:")) return { name: `Coal (${key.slice(5)} bed)`, plain: COAL_PLAIN, color: rgb("#26272a"), coal: true };
  return ROCKS[key] ?? { name: key, plain: "", color: rgb("#6b6862") };
}
