// The server's half of a county's arrival: which fact, whose figures, and which files the 3D will need.
import data from "../county-arrival.generated.json";
import ground from "../light-table/ground.generated.json";
import records from "../light-table/records.generated.json";
import { COUNTY_PAGES, countyPath } from "../county-pages";
import { countyCard } from "../county-poster";
import { PUBLIC_SITE_ORIGIN } from "../public-site-origin";
import { sharePictures } from "../share-pictures";
import { Arrival, type Beside } from "./arrival";
import { CountyFirstFacts } from "./county-first-facts";
import { StillFact } from "./still-fact";
import { columnHeights, FIRST_VISIT, shownLike, type CountyFact, type Figure } from "./arrival-model";

const facts = data.facts as unknown as Record<string, CountyFact>, figures = data.figures as unknown as Record<string, Figure>;

export function CountyArrival({ fips }: { fips: string }) {
  const fact = facts[fips], page = COUNTY_PAGES.find(item => item.fips === fips)!, figure = fact.figure ? figures[fact.figure] : null, own = data.counties.indexOf(fips);
  const [hash, x, y, width, height] = ground.counties[fips as keyof typeof ground.counties] as [string, number, number, number, number];
  let beside: Beside[] = [], ahead: string | null = null, scale = "";
  if (figure) {
    // The county next to this one in the ranking, and the one after that, stand named in the line-up.
    const ranked = data.counties.map((id, i) => ({ id, value: figure.values[i] })).filter((item): item is { id: string; value: number } => item.value !== null).sort((a, b) => fact.end === "low" ? a.value - b.value : b.value - a.value);
    const at = ranked.findIndex(item => item.id === fips), near = [at - 1, at + 1, at + 2].filter(i => i >= 0 && i < ranked.length).slice(0, 2);
    beside = near.map(i => { const other = COUNTY_PAGES.find(item => item.fips === ranked[i].id)!; return { fips: other.fips, name: other.name.replace(/ County$/, ""), slug: other.slug, show: shownLike(fact.show, ranked[i].value) }; });
    ahead = beside[0]?.fips ?? null;
    const { floor } = columnHeights(figure.values, own, fact.end ?? "high");
    scale = [floor ? `The columns start at ${floor.toLocaleString("en-US")}.` : "", `Gold lights are towns, one for every 100 people, spread around each town.`].filter(Boolean).join(" ");
  }
  const caption = fact.kind === "river" ? "Wider means more water that year." : fact.kind === "first" ? "Each light is one person." : /never moved/.test(fact.sentence) ? `Watch the borders move. ${fact.name}’s never did.` : `Watch ${fact.name} County change shape.`;
  if (fact.kind === "river") scale = `Measured at one gauge, ${fact.from}–${fact.from! + fact.flows!.length - 1}. Years it missed are left out.`;
  if (fact.kind === "first") scale = "Where a light stands is not a record. The census counted people by county.";
  return <>
    <Arrival key={fips} fips={fips} name={fact.name} slug={page.slug} fact={fact} caption={figure?.caption ?? caption} scale={scale} beside={beside} ahead={ahead} share={{ pictures: sharePictures(page.slug), url: `${PUBLIC_SITE_ORIGIN}${countyPath(page)}`, source: countyCard(fact).source }} facts={<CountyFirstFacts fips={fips} name={page.name} headline={fact.figure ?? fact.kind} />} center={page.center} still={<StillFact fips={fips} fact={fact} figure={figure} counties={data.counties} beside={beside[0]} />} order={figure ? data.counties : []} values={figure?.values ?? null}
      files={{ surface: records.hrefs.surface, rivers: records.hrefs.rivers, state: ground.small, county: { href: `/data/light-table/ground/${fips}-${hash}.bin`, step: ground.countyStep, width, height, x, y } }} />
    <script dangerouslySetInnerHTML={{ __html: FIRST_VISIT(fips) }} />
  </>;
}
