import type { Metadata } from "next";
import Link from "next/link";
import { COUNTY_HISTORY_SOURCE, countyHistory } from "../county-history";
import { COUNTY_PAGES } from "../county-pages";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import { kansasDay, puzzleNumber, shapeFrame, type GuessCounty } from "../kansas-guess";
import { KANSAS_MAP, mapCounty } from "../kansas-county-map";
import { countyPlaces } from "../kansas-places";
import { linkPreview } from "../share-pictures";
import explore from "../explore/explore.module.css";
import { GuessGame } from "./guess-game";

// The puzzle changes at midnight in Kansas, so the page is never stored as built.
export const dynamic = "force-dynamic";

const title = "Kansas Guess", description = "A daily puzzle: name the Kansas county from its census population line or its shape. Six guesses, and each miss tells you how far away you are and which way to go.";
const url = `${PUBLIC_SITE_ORIGIN}/kansas-guess`;
export const metadata: Metadata = {
  title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: url },
  ...linkPreview({ title, description, url, picture: "kansas-guess", alt: "A plain map of all 105 Kansas counties with a question mark. Which county is it? You get six guesses." }),
};

/** The city or place with the largest count in the latest census. */
function largestPlace(fips: string) {
  const counted = countyPlaces(fips).filter(place => place.latest?.[0] === 2020);
  return counted.length ? counted.reduce((most, place) => place.latest![1] > most.latest![1] ? place : most).name : null;
}

const COUNTIES: readonly GuessCounty[] = COUNTY_PAGES.flatMap(({ fips, name, slug, center }) => {
  const history = countyHistory(fips), drawn = mapCounty(fips);
  if (!history || !drawn) return [];
  const shape = history.versions.at(-1)!.path;
  return [{ fips, name, slug, center, path: drawn.path, label: drawn.label, shape, frame: shapeFrame(shape), people: history.population, created: history.created, largest: largestPlace(fips) }];
});

export default function Page() {
  const { boundaries, population } = COUNTY_HISTORY_SOURCE;
  const today = puzzleNumber(kansasDay(new Date().getTime()));
  return <main className={explore.page}>
    <header className={explore.header}><Link href="/">← Kansas map</Link><Link href="/counties">All 105 counties</Link></header>
    <GuessGame counties={COUNTIES} today={today} map={{ width: KANSAS_MAP.width, height: KANSAS_MAP.height }} url={url} />
    <article className={explore.article}>
      <h2>How it works</h2>
      <p>There is one new county each day, at midnight Central Time, and it is the same for everyone. The first clue is the county&rsquo;s population line one day and its shape the next. The other clue appears after two misses. The year the county was created and its largest city appear after four.</p>
      <p>Miles are measured between the middles of the two counties. Your guesses and streak are kept in this browser only and are not sent anywhere.</p>
      <p>For another game, try <Link href="/older-map">Which map is older?</Link></p>
      <h2>Where the clues come from</h2>
      <p>The line is the census count every ten years from 1860 to 2020, from the <a href={population.url}>{population.title}</a>, {population.publisher}. Each census counted the county as it was drawn that year, so an early rise or fall can come from a boundary change. A line that starts late means the source has no earlier count.</p>
      <p>Shapes are simplified from the <a href={boundaries.url}>{boundaries.title}</a>, {boundaries.publisher}, licensed <a href={boundaries.licenseUrl}>{boundaries.license}</a>.</p>
    </article>
  </main>;
}
