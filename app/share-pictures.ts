// The pictures in public/share, by county slug or page name. scripts/prepare-share-pictures.mjs draws them and writes the list.
import { FACT_GLOW, SHARE_SIZES, countyCard, type ShareSize } from "./county-poster";
import facts from "./county-arrival.generated.json";
import { COUNTY_PAGES } from "./county-pages";
import { PUBLIC_SITE_ORIGIN } from "./public-site-origin";
import list from "./share-pictures.generated.json";

export type SharePictures = Readonly<Record<ShareSize, string>>;
const files = list as Readonly<Record<string, Readonly<Record<ShareSize, string>>>>;
export const sharePictures = (name: string): SharePictures => ({ tall: `/share/${files[name].tall}`, wide: `/share/${files[name].wide}` });

type Fact = Readonly<{ name: string; kind: string; light: keyof typeof FACT_GLOW; show: string; unit: string; year: number | string | null; sentence: string; source: Readonly<{ label: string }> }>;
export const countyFact = (fips: string) => (facts.facts as unknown as Readonly<Record<string, Fact>>)[fips];

/** What a sent link shows: both tags, because a page without its own X tag would inherit the site's general picture. */
export function linkPreview({ title, description, url, picture, alt }: { title: string; description: string; url: string; picture: string; alt: string }) {
  const { width, height } = SHARE_SIZES.find(size => size.id === "wide")!, image = `${PUBLIC_SITE_ORIGIN}${sharePictures(picture).wide}`;
  return {
    openGraph: { title, description, url, type: "website" as const, images: [{ url: image, width, height, type: "image/jpeg", alt }] },
    twitter: { card: "summary_large_image" as const, title, description, images: [{ url: image, alt }] },
  };
}

/** For a page without a picture of its own: the front page's Kansas. */
export const generalPreview = (page: { title: string; description: string; url: string }) => linkPreview({ ...page, picture: "kansas", alt: "Kansas in 3D at night, with its rivers and one light for every 100 people in its towns." });

/** The same for a page about one county: its own picture and its own fact. `about` names the page when it isn't the county's own. */
export function countyPreview(slug: unknown, url: string, about?: string) {
  const county = COUNTY_PAGES.find(item => item.slug === slug);
  if (!county) return null;
  const fact = countyFact(county.fips), { sentence, figure, unit, source } = countyCard(fact), place = `${county.name}, Kansas`;
  return linkPreview({ title: about ? `${place}: ${about}` : place, description: sentence, url, picture: county.slug, alt: `The land of ${place}. ${sentence} ${figure} ${unit}. ${source.split(" Picture:")[0]}` });
}
