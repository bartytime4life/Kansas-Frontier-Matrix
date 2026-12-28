// What every instrument's fact card and CSV share.
export type Fact = Readonly<{ sentence: string; sure: string; source: string }>;
/** Text a spreadsheet could run as a formula is kept as plain text. */
const cell = (value: string | number | null) => typeof value === "number" ? String(value) : `"${(/^\s*[=+@\-]/.test(value ?? "") ? "'" : "") + (value ?? "").replaceAll('"', '""')}"`;
export const table = (rows: readonly (readonly (string | number | null)[])[]) => `${rows.map(row => row.map(cell).join(",")).join("\r\n")}\r\n`;
export const words = (sentence: string) => sentence.split(/\s+/).length;
