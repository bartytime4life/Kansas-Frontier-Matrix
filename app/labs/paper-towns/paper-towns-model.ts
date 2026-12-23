import data from "./paper-towns.json" with { type: "json" };

export type Evidence = "called-paper-town" | "planned" | "vacated";
export type Town = { name: string; counties: string[]; evidence: Evidence; year: number | null; note: string; postOffice: string; gnis: { id: string; name: string; latitude: number; longitude: number } | null };

export const TOWNS = (data as unknown as { towns: Town[] }).towns;
export const DOWNLOAD = "/data/kansas-paper-towns/v1/paper_towns.csv";
export const KINDS: Record<Evidence, { label: string; about: string }> = {
  "called-paper-town": { label: "Called a paper town", about: "The 1912 list itself calls it a paper town or a projected town." },
  planned: { label: "Planned", about: "Incorporated, chartered, platted or laid out. The list gives no year of vacating." },
  vacated: { label: "Vacated", about: "The list gives a year when the town was vacated, which means its plat was legally cancelled." },
};
export const RAMP = ["#1b5fb4", "#257de0", "#519ced", "#84b9f3", "#c4dffb"], NONE = "#1c2733";
export const EDGES = [2, 3, 4, 6], CLASS_LABELS = ["1", "2", "3", "4–5", "6 or more"];
export const shadeClass = (count: number) => count === 0 ? null : EDGES.filter(edge => count >= edge).length;
export const select = (kind: Evidence | "all", county: string | null) => TOWNS.filter(town => (kind === "all" || town.evidence === kind) && (county === null || (county === "" ? town.counties.length === 0 : town.counties.includes(county))));
export const yearText = (town: Town) => town.year === null || (town.evidence !== "vacated" && town.note.includes(String(town.year))) ? "" : town.evidence === "vacated" ? `Vacated ${town.year}` : `Planned ${town.year}`;
