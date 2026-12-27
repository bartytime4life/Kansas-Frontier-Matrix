// The server's half of a county's arrival: which fact, whose figures, and which files the 3D will need.
import data from "../county-arrival.generated.json";
import ground from "../light-table/ground.generated.json";
import records from "../light-table/records.generated.json";
import { COUNTY_PAGES } from "../county-pages";
import { Arrival, type Beside } from "./arrival";
import { columnHeights, FIRST_VISIT, type CountyFact, type Figure } from "./arrival-model";

const facts = data.facts as unknown as Record<string, CountyFact>, figures = data.figures as unknown as Record<string, Figure>;

export function CountyArrival({ fips }: { fips: string }) {
  const fact = facts[fips], page = COUNTY_PAGES.find(item => item.fips === fips)!, figure = fact.figure ? figures[fact.figure] : null, own = data.counties.indexOf(fips);
  const [hash, x, y, width, height] = ground.counties[fips as keyof typeof ground.counties] as [string, number, number, number, number];
  let beside: Beside[] = [], ahead: string | null = null, scale = "";
  if (figure) {
    // The county next to this one in the ranking, and the one after that, stand named in the line-up.
    const ranked = data.counties.map((id, i) => ({ id, value: figure.values[i] })).filter((item): item is { id: string; value: number } => item.value !== null).sort((a, b) => fact.end === "low" ? a.value - b.value : b.value - a.value);
    const at = ranked.findIndex(item => item.id === fips), near = [at - 1, at + 1, at + 2].filter(i => i >= 0 && i < ranked.length).slice(0, 2);
    const digits = fact.show.includes(".") ? fact.show.split(".")[1].replace(/\D/g, "").length : 0, tail = fact.show.replace(/^[\d.,\s-]+/, "");
    beside = near.map(i => { const other = COUNTY_PAGES.find(item => item.fips === ranked[i].id)!; return { fips: other.fips, name: other.name.replace(/ County$/, ""), slug: other.slug, show: ranked[i].value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }) + tail }; });
    ahead = beside[0]?.fips ?? null;
    const { floor, step } = columnHeights(figure.values, own, fact.end ?? "high");
    scale = [`Each line is ${step.toLocaleString("en-US")} more.`, floor ? `The columns start at ${floor.toLocaleString("en-US")}.` : "", fact.figure === "people" ? `Each light is ${fact.end === "low" ? 20 : 100} people.` : ""].filter(Boolean).join(" ");
  }
  return <>
    <Arrival key={fips} fips={fips} name={fact.name} slug={page.slug} fact={fact} caption={figure?.caption ?? `Watch the borders move. ${fact.name}’s never did.`} scale={scale} beside={beside} ahead={ahead} order={figure ? data.counties : []} values={figure?.values ?? null}
      files={{ surface: records.hrefs.surface, rivers: records.hrefs.rivers, state: ground.small, county: { href: `/data/light-table/ground/${fips}-${hash}.bin`, step: ground.countyStep, width, height, x, y } }} />
    <script dangerouslySetInnerHTML={{ __html: FIRST_VISIT(fips) }} />
  </>;
}
