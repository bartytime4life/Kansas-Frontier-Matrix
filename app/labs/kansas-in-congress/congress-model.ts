import data from "./congress.json" with { type: "json" };

export type Span = { id: string; name: string; seat: string; party: string; start: string; end: string; terms: number };
export type Congress = { capturedAt: string; members: number; terms: number; sourceHashes: string[]; spans: Span[] };
export type Lane = { seat: string; label: string; lanes: Span[][] };

export const CONGRESS = data as Congress;
export const SEATS: [string, string][] = [["senate-2", "Senate, seat 1"], ["senate-3", "Senate, seat 2"], ["delegate", "Territory delegate"], ["house-open", "House, no district given"],
  ...Array.from({ length: 8 }, (_, i): [string, string] => [`house-${i + 1}`, `House, district ${i + 1}`])];
export const seatLabel = (seat: string) => SEATS.find(([id]) => id === seat)![1];
/** The same seats, short enough to stand beside the picture on a phone. */
export const SHORT_SEATS: Record<string, string> = { "senate-2": "Senate 1", "senate-3": "Senate 2", delegate: "Delegate", "house-open": "No district" };
export const FIRST_YEAR = 1854, LAST_YEAR = 2026;
/** With no year in the address, the lab opens on the year when the Populists held the most seats. */
export const STANDOUT_YEAR = 1898;
export const PARTY_COLORS: Record<string, string> = { Republican: "#e76624", Democrat: "#338ced", Populist: "#00a888", "Ind. Republican": "#d28e05" };

/** Rows of the chart: one per seat, with extra lanes only where the source has members of one row overlapping. */
export function seatLanes(spans: Span[]): Lane[] {
  return SEATS.map(([seat, label]) => {
    const lanes: Span[][] = [];
    for (const span of spans.filter(item => item.seat === seat)) {
      const free = lanes.find(lane => lane.at(-1)!.end <= span.start);
      if (free) free.push(span); else lanes.push([span]);
    }
    return { seat, label, lanes };
  });
}

/** Everyone whose recorded service touches the calendar year, in chart order. */
export const servedIn = (spans: Span[], year: number) => spans.filter(span => span.start <= `${year}-12-31` && span.end >= `${year}-01-04`)
  .sort((a, b) => SEATS.findIndex(([id]) => id === a.seat) - SEATS.findIndex(([id]) => id === b.seat) || a.start.localeCompare(b.start));
export const matches = (span: Span, query: string) => query.trim().toLowerCase().split(/\s+/).every(word => span.name.toLowerCase().includes(word));
export const biographyUrl = (id: string) => `https://bioguide.congress.gov/search/bio/${id}`;
