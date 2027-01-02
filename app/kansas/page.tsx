import type { Metadata } from "next";
import { borders, figures, historyStories } from "../arrive/figures";
import { Model } from "../arrive/model";
import { fromAddress } from "../arrive/model-address";
import { roleTables } from "../arrive/roles";
import { sceneAt } from "../arrive-model";
import { COUNTY_PAGES } from "../county-pages";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import averages from "../journey/ground.generated.json";
import ground from "../light-table/ground.generated.json";
import records from "../light-table/records.generated.json";
import { DATASET_GROUPS } from "../dataset-downloads";
import { countyFact, countyPreview, generalPreview } from "../share-pictures";
import { trapEntrance } from "../../server/trap-trail.mjs";

// The model. "/" is answered with this page too (server/opening-view.mjs). The still picture matches the light in Kansas
// at the moment of the visit, so the page is never prebuilt.
export const dynamic = "force-dynamic";
const title = "Kansas Frontier Matrix", description = "Kansas on one solid map. Find a county or town, choose weather, water, farms, people, ground or history, and move through the years the records cover.";
type Search = Promise<Record<string, string | string[] | undefined>>;
const words = (asked: Awaited<Search>) => new URLSearchParams(Object.entries(asked).flatMap(([name, value]) => typeof value === "string" ? [[name, value]] : [])).toString();
export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const { place } = await searchParams;
  return {
    title, description, alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/` },
    ...generalPreview({ title, description, url: PUBLIC_SITE_ORIGIN }),
    ...countyPreview(place, `${PUBLIC_SITE_ORIGIN}/kansas?place=${place}`),
  };
}

/** A button pressed before the model's code has arrived is kept, so the model can answer it (app/arrive/model.tsx). */
const EARLY = `window.kfmKeep=event=>{window.kfmEarly=event.target.closest("main button")??window.kfmEarly};addEventListener("click",kfmKeep,true)`;
/** Only what the card says. */
const standout = (fips: string) => { const { show, unit, sentence, kind, year, source } = countyFact(fips); return { show, unit, sentence, kind, year, source }; };
const COUNTIES = COUNTY_PAGES.map(({ fips, name, slug }) => ({ fips, name, slug })), TABLES = roleTables(DATASET_GROUPS), moment = () => Date.now();
export default async function Page({ searchParams }: { searchParams: Search }) {
  const first = fromAddress(words(await searchParams), COUNTIES), { tables, edition } = figures(), now = moment(), picture = `/arrive/${sceneAt(now)}`, entrance = trapEntrance();
  return <main>
    <script dangerouslySetInnerHTML={{ __html: EARLY }} />
    {/* The picture is asked for before the scripts, so it is never behind them. */}
    <link rel="preload" as="image" type="image/avif" href={`${picture}-tall.avif`} media="(max-aspect-ratio: 4/5)" fetchPriority="high" /><link rel="preload" as="image" type="image/avif" href={`${picture}-wide.avif`} media="not all and (max-aspect-ratio: 4/5)" fetchPriority="high" />
    <Model standout={first.picked ? standout(first.picked) : null} startedAt={now} first={first} edition={edition} counties={COUNTIES} ground={ground.small} riversHref={records.hrefs.rivers} feet={averages.counties} roleTables={TABLES}
    loaded={{ tables: tables[first.shown] ? { [first.shown]: tables[first.shown] } : {}, eras: first.topic === "history" ? borders() : null, stories: first.topic === "history" ? historyStories() : null }} />
    {/* Seen by no visitor, and not there at all until the owner sets a trail (docs/trap-trail.md). */}
    {entrance && <a href={entrance} rel="nofollow" aria-hidden="true" tabIndex={-1} hidden style={{ display: "none" }}>Staff</a>}</main>;
}
