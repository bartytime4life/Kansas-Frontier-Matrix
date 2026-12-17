// Links to historic newspapers for a county. KFM copies no pages: every entry is a link
// to the library that holds the paper, built from the county name and a decade.

export const CHRONICLING_AMERICA_LAST_YEAR = 1963;
export const KSHS_NEWSPAPER_DATABASE = "https://www.kansashistory.gov/p/newspapers-in-kansas/11528";
export const KSHS_DIGITAL_NEWSPAPERS = "https://www.kansashistory.gov/p/kansas-digital-newspaper-program/16126";
const CHRONICLING_AMERICA = "https://www.loc.gov/collections/chronicling-america/";

export type NewspaperLinks = {
  county: string;
  decades: { label: string; href: string }[];
  titles: string;
  kshsDatabase: string;
  kshsDigital: string;
};

/** "Sedgwick County" -> "Sedgwick"; the library catalogs list counties without the word County. */
export const countyShortName = (name: string) => name.replace(/\s+County$/i, "").trim();

/** Chronicling America's county facet is the lowercase name with letters only. */
export const chroniclingCounty = (name: string) => countyShortName(name).toLowerCase().replace(/[^a-z]/g, "");

const chronicling = (params: Record<string, string>) =>
  `${CHRONICLING_AMERICA}?${Object.entries(params).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join("&")}`;

export function newspaperLinks(name: string, createdIso: string): NewspaperLinks {
  const facet = `location_state:kansas|location_county:${chroniclingCounty(name)}`;
  const created = Number(createdIso.slice(0, 4));
  const decades: NewspaperLinks["decades"] = [];
  for (let start = Math.floor(created / 10) * 10; start <= CHRONICLING_AMERICA_LAST_YEAR; start += 10) {
    const from = Math.max(start, created), to = Math.min(start + 9, CHRONICLING_AMERICA_LAST_YEAR);
    decades.push({ label: `${start}s`, href: chronicling({ dl: "page", fa: facet, dates: `${from}/${to}` }) });
  }
  return {
    county: countyShortName(name),
    decades,
    titles: chronicling({ dl: "title", fa: facet }),
    kshsDatabase: KSHS_NEWSPAPER_DATABASE,
    kshsDigital: KSHS_DIGITAL_NEWSPAPERS,
  };
}
