// The rules of Field notes (/field-notes). app/field-notes-pages.json lists the pages, public/field-notes holds the
// pictures and the outline of every line, and scripts/field-notes turns volunteers' files into training data.
export type FieldNotePage = Readonly<{
  id: string; volume: string; naId: number; object: string; image: string; side: "left" | "right";
  /** Where this page sits on the National Archives scan, in scan pixels. */
  box: readonly [number, number, number, number];
  /** Pixel space of the line outlines. */
  width: number; height: number; lines: number;
  /** Fixed before anyone typed. Pages in "test" are only ever used to measure errors. */
  set: "train" | "validation" | "test";
}>;
/** One line of writing as a program outlined it. Volunteers type the words. */
export type LineShape = Readonly<{ baseline: readonly (readonly [number, number])[]; boundary: readonly (readonly [number, number])[] }>;
export type PageWork = Readonly<{ lines: Readonly<Record<string, string>>; skipped: readonly number[]; sensitive: boolean }>;
export type FieldNoteLog = Readonly<{ writer: string; reader: string; pages: Readonly<Record<string, PageWork>> }>;

export const STORAGE_KEY = "kfm-field-notes-v1";
export const FILE_FORMAT = "kfm-field-notes-transcription";
export const MAX_LINE = 300;
export const EMPTY_WORK: PageWork = { lines: {}, skipped: [], sensitive: false };
export const EMPTY_LOG: FieldNoteLog = { writer: "", reader: "", pages: {} };

export const picture = (page: FieldNotePage) => `/field-notes/${page.id}.webp`;
export const shapes = (page: FieldNotePage) => `/field-notes/${page.id}.json`;
export const archiveHref = (page: FieldNotePage) => `https://catalog.archives.gov/id/${page.naId}?objectId=${page.object}`;

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const words = (value: unknown, limit: number) => typeof value === "string" ? value.slice(0, limit) : "";

/** Reads saved work and drops anything that does not belong to a listed page and line. */
export function parseLog(raw: string | null, pages: readonly FieldNotePage[]): FieldNoteLog {
  try {
    const value: unknown = JSON.parse(raw ?? "{}");
    if (!isRecord(value)) return EMPTY_LOG;
    const saved = isRecord(value.pages) ? value.pages : {}, kept: Record<string, PageWork> = {};
    for (const page of pages) {
      const work = saved[page.id];
      if (!isRecord(work)) continue;
      const onPage = (line: number) => Number.isInteger(line) && line >= 0 && line < page.lines;
      const lines = Object.fromEntries(Object.entries(isRecord(work.lines) ? work.lines : {}).filter(([line, text]) => onPage(Number(line)) && typeof text === "string" && text.trim()).map(([line, text]) => [String(Number(line)), words(text, MAX_LINE)]));
      const skipped = [...new Set(Array.isArray(work.skipped) ? work.skipped.filter((line): line is number => typeof line === "number" && onPage(line) && !(line in lines)) : [])].sort((a, b) => a - b);
      if (Object.keys(lines).length || skipped.length || work.sensitive === true) kept[page.id] = { lines, skipped, sensitive: work.sensitive === true };
    }
    return { writer: words(value.writer, 80), reader: words(value.reader, 40), pages: kept };
  } catch { return EMPTY_LOG; }
}

export const answered = (work: PageWork) => Object.keys(work.lines).length + work.skipped.length;
export const isDone = (page: FieldNotePage, work: PageWork | undefined) => !!work && answered(work) >= page.lines;
export const nextLine = (page: FieldNotePage, work: PageWork, from = -1) => {
  for (let step = 1; step <= page.lines; step++) { const line = (from + step) % page.lines; if (!(line in work.lines) && !work.skipped.includes(line)) return line; }
  return null;
};
export function typeLine(work: PageWork, line: number, text: string): PageWork {
  const lines = { ...work.lines };
  if (text.trim()) lines[line] = text.slice(0, MAX_LINE); else delete lines[line];
  return { ...work, lines, skipped: work.skipped.filter(item => item !== line) };
}
export function skipLine(work: PageWork, line: number): PageWork {
  const lines = { ...work.lines }; delete lines[line];
  return { ...work, lines, skipped: [...work.skipped.filter(item => item !== line), line].sort((a, b) => a - b) };
}

/** A page nobody on this device has started, chosen by a number from 0 up to 1 so that volunteers spread out. */
export function suggestPage(pages: readonly FieldNotePage[], log: FieldNoteLog, roll: number): FieldNotePage | null {
  const open = pages.filter(page => !log.pages[page.id]);
  return open[Math.min(open.length - 1, Math.floor(roll * open.length))] ?? null;
}

/** The file a volunteer sends in. Only finished pages go in it, and any page marked sensitive so that it can be held. */
export function workFile(pages: readonly FieldNotePage[], log: FieldNoteLog, savedAt: string) {
  return {
    format: FILE_FORMAT, version: 1, savedAt, reader: log.reader, credit: log.writer.trim() || null,
    typedBy: "a person reading the page image", dedication: "CC0-1.0",
    pages: pages.filter(page => isDone(page, log.pages[page.id]) || log.pages[page.id]?.sensitive).map(page => {
      const work = log.pages[page.id];
      return { id: page.id, object: page.object, lineCount: page.lines, sensitive: work.sensitive, skipped: work.skipped, lines: work.lines };
    }),
  };
}
