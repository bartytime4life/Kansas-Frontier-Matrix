import type { historyParagraphs } from "./history-reader-model";

type Passage = ReturnType<typeof historyParagraphs>[number];
/** `from` is the first passage that belongs to this part. Passages from `heading` up to `text` are its scanned heading, which the page shows as `title`. */
export type BookPart = Readonly<{ id: number; period: string; title: string; from: number; heading: number; text: number }>;

// The book's own chapter names, from its contents page, with the scanner's mistakes corrected. The text file never
// changes (its checksum is checked on every read), so passage numbers are safe to keep here.
const PERIODS: readonly (readonly [string, readonly (readonly [string, number, number, number?])[]])[] = [
  ["Before 1854", [
    ["Natural Kansas", 155, 157], ["Spanish exploration", 188, 190, 169], ["French exploration", 260, 262], ["American exploration", 291, 293],
    ["Some famous trails", 358, 360], ["The country set apart for the Indians", 406, 408, 401], ["Indian tribes and customs", 422, 424], ["Missions, trading posts and forts", 453, 455]]],
  ["Kansas Territory", [
    ["The Organic Act and the Kansas-Nebraska Bill", 529, 531, 519], ["Kansas Territory", 552, 554], ["Governor Reeder, 1854–1855", 617, 621], ["Governor Shannon, 1855–1856", 673, 677],
    ["Governor Geary, 1856–1857", 771, 774], ["Governor Walker, 1857–1858", 806, 808], ["Governor Denver, 1858", 850, 852], ["Governor Medary, 1858–1861", 919, 922]]],
  ["Statehood", [
    ["Governor Robinson, 1861–1863", 1064, 1068, 1052], ["Governor Carney, 1863–1865", 1137, 1140], ["Governor Crawford, 1865–1869", 1297, 1300], ["Governor Harvey, 1869–1873", 1400, 1402],
    ["Governor Osborn, 1873–1877", 1427, 1430], ["Governor Anthony, 1877–1879", 1469, 1472], ["Governor St. John, 1879–1883", 1494, 1498], ["Governor Glick, 1883–1885", 1540, 1543],
    ["Governor Martin, 1885–1889", 1593, 1596], ["Governor Humphrey, 1889–1893", 1646, 1652], ["Governor Lewelling, 1893–1895", 1741, 1744], ["Governor Morrill, 1895–1897", 1792, 1795],
    ["Governor Leedy, 1897–1899", 1823, 1826], ["Governor Stanley, 1899–1903", 1882, 1886], ["Governor Bailey, 1903–1905", 1956, 1959], ["Governor Hoch, 1905–1909", 1988, 1991],
    ["Governor Stubbs, 1909", 2036, 2038], ["Industrial Kansas", 2053, 2055], ["Educational institutions", 2084, 2086], ["Kansas literature and biographies", 2151, 2153]]],
  ["After the chapters", [["Appendix: counties, laws and officers", 2280, 2281], ["Index", 3708, 3709]]],
];
export const CHAPTERS = 36;
/** The covers, title page, preface and contents, as scanned. */
export const FRONT_ENDS = 154;
export const BOOK_PARTS: readonly BookPart[] = PERIODS.flatMap(([period, parts]) => parts.map(([title, heading, text, from = heading]) => ({ period, title, heading, text, from })))
  .map((part, index) => ({ id: index + 1, ...part }));
export const BOOK_PERIODS = PERIODS.map(([period]) => ({ period, parts: BOOK_PARTS.filter(part => part.period === period) }));
export const partName = (part: BookPart) => part.id <= CHAPTERS ? `Chapter ${part.id}. ${part.title}` : part.title;
export const partOf = (passage: number) => passage <= FRONT_ENDS ? undefined : BOOK_PARTS.findLast(part => part.from <= passage);
export const partNumber = (text: string) => /^\d{1,2}$/.test(text) && BOOK_PARTS.some(part => part.id === Number(text)) ? Number(text) : undefined;

const bareNumber = (text = "") => /^\W*\d{1,3}\W*$/.test(text);
/** A page number, the title printed along the top of each page, or a speck the scanner took for a mark. Never a line with small letters. */
export function pageFurniture(text: string, before?: string, after?: string) {
  const line = text.replace(/\s+/g, " ");
  if (!/[A-Za-z0-9]/.test(line) || bareNumber(line)) return true;
  if (/[a-z]/.test(line) || line.length > 45) return false;
  return /^.{0,12}HIS\S* ?\S* O[FPB] KANSAS\W*\w?$/.test(line) || /[A-Z].*[.,:]? ['§]?[\dI]{1,3}$/.test(line) || (!/\. /.test(line) && (bareNumber(before) || bareNumber(after)));
}

/** One part of the book as it reads, without its scanned heading. Chapters also leave out what was printed around the text. */
export function partPassages(rows: readonly Passage[], part: BookPart) {
  const end = BOOK_PARTS[part.id]?.from ?? rows.length + 1;
  return rows.slice(part.from - 1, end - 1).filter(row => (row.number < part.heading || row.number >= part.text)
    && (part.id > CHAPTERS || !pageFurniture(row.text, rows[row.number - 2]?.text, rows[row.number]?.text)));
}

/** Prose runs on, so a narrow screen breaks its lines and not the 1909 page. Verse and lists keep theirs. */
export const isProse = (text: string) => text.replace(/\s+/g, " ").length / text.split("\n").length > 42;
