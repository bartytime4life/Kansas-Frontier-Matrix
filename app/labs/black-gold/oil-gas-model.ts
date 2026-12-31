import data from "./oil-gas.json" with { type: "json" };

export type Product = "oil" | "gas";
export type OilGas = {
  capturedAt: string; years: [number, number]; state: { years: [number, number]; oil: number[]; gas: number[] };
  editions: { edition: number; url: string; sha256: string }[];
  checks: { product: Product; year: number; edition: number; printedTotal: number; gap: number }[];
  oil: Record<string, (number | null)[]>; gas: Record<string, (number | null)[]>;
};

export const OIL_GAS = data as unknown as OilGas;
export const PRODUCTS = {
  oil: { label: "Oil", unit: "barrels", short: "barrels", edges: [50_000, 200_000, 500_000, 1_000_000, 2_000_000], labels: ["Under 50,000", "50,000–199,999", "200,000–499,999", "500,000–999,999", "1–2 million", "2 million or more"],
    ramp: ["#4d311f", "#744628", "#9d5d30", "#c97a3c", "#eba566", "#fddcb9"], line: "#eba566" },
  gas: { label: "Natural gas", unit: "thousand cubic feet", short: "mcf", edges: [100_000, 1_000_000, 5_000_000, 20_000_000, 50_000_000], labels: ["Under 100,000", "100,000–999,999", "1–5 million", "5–20 million", "20–50 million", "50 million or more"],
    ramp: ["#1d403c", "#255c55", "#2d7d72", "#3da394", "#6accbd", "#c3f0e8"], line: "#6accbd" },
} as const;

export const amount = (table: OilGas, product: Product, fips: string, year: number) => table[product][fips]?.[year - table.years[0]] ?? null;
/** Class on the map, or null when the county is not in that year's table or is listed with zero. */
export const shadeClass = (product: Product, value: number | null) => !value ? null : PRODUCTS[product].edges.filter(edge => value >= edge).length;
export const ranking = (table: OilGas, product: Product, year: number) => Object.keys(table[product])
  .map(fips => ({ fips, value: amount(table, product, fips, year) ?? 0 })).filter(row => row.value > 0).sort((a, b) => b.value - a.value);
export const editionFor = (table: OilGas, product: Product, year: number) => table.checks.find(row => row.product === product && row.year === year)!;
