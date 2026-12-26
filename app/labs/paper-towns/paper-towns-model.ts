import data from "./paper-towns.json" with { type: "json" };

export type Evidence = "called-paper-town" | "planned" | "vacated";
export type Office = { id: string; name: string; match: "found" | "unsure"; opened: string; closed: string; note: string };
export type OfficeCheck = "found" | "none" | "unsure" | "not-checked";
export type Town = { name: string; counties: string[]; evidence: Evidence; year: number | null; note: string; postOffice: string; offices: Office[]; gnis: { id: string; name: string; latitude: number; longitude: number } | null };

export const TOWNS = (data as unknown as { towns: Town[] }).towns;
export const DOWNLOAD = "/data/kansas-paper-towns/v1/paper_towns.csv";
export const KINDS: Record<Evidence, { label: string; about: string }> = {
  "called-paper-town": { label: "Called a paper town", about: "The 1912 list itself calls it a paper town or a projected town." },
  planned: { label: "Planned", about: "Incorporated, chartered, platted or laid out. The list gives no year of vacating." },
  vacated: { label: "Vacated", about: "The list gives a year when the town was vacated, which means its plat was legally cancelled." },
};
export const OFFICE_CHECKS: Record<OfficeCheck, { label: string; about: string }> = {
  found: { label: "Had a post office", about: "The post office list has an office of this name in this county, at a time that fits." },
  none: { label: "No post office found", about: "The post office list has no office of this name in this county. The town may have used another name, or another town’s office." },
  unsure: { label: "Not certain", about: "There is an office of the same or a similar name in this county, but it may have served a different place." },
  "not-checked": { label: "Not checked", about: "The 1912 list gives no usable county, so a match on the name alone would mean little." },
};
export const RAMP = ["#1b5fb4", "#257de0", "#519ced", "#84b9f3", "#c4dffb"], NONE = "#1c2733";
export const EDGES = [2, 3, 4, 6], CLASS_LABELS = ["1", "2", "3", "4–5", "6 or more"];
export const shadeClass = (count: number) => count === 0 ? null : EDGES.filter(edge => count >= edge).length;
export const officeCheck = (town: Town): OfficeCheck => town.counties.length === 0 ? "not-checked" : town.offices.length === 0 ? "none" : town.offices[0].match;
const titled = (name: string) => name.toLowerCase().replace(/\b[a-z]/g, letter => letter.toUpperCase());
export const officeText = (town: Town) => {
  const check = officeCheck(town);
  if (check === "none") return "None found";
  if (check === "not-checked") return "Not checked";
  const years = town.offices.map(office => `${town.name === titled(office.name) ? "" : `${titled(office.name)}, `}${!office.closed ? `opened ${office.opened}` : office.opened === office.closed ? office.opened : `${office.opened}–${office.closed}`}`).join("; "), notes = town.offices.map(office => office.note).filter(Boolean).join(". ");
  return `${check === "unsure" ? "Not certain: " : ""}${years}${notes ? `. ${notes}` : ""}`;
};
export const select = (kind: Evidence | "all", county: string | null, office: OfficeCheck | "all" = "all") => TOWNS.filter(town => (kind === "all" || town.evidence === kind) && (office === "all" || officeCheck(town) === office) && (county === null || (county === "" ? town.counties.length === 0 : town.counties.includes(county))));
export const yearText = (town: Town) => town.year === null || (town.evidence !== "vacated" && town.note.includes(String(town.year))) ? "" : town.evidence === "vacated" ? `Vacated ${town.year}` : `Planned ${town.year}`;
