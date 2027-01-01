import { guideFrame, longDay } from "../county-guide-frame";
import { GuidePage, guideMetadata } from "../guide-page";
import data from "./wildlife.generated.json";
import { WildlifeOpening, type WildlifeCounty } from "./wildlife-opening";

export const metadata = guideMetadata("hunting-and-wildlife-areas");

export default async function Page({ searchParams }: { searchParams: Promise<{ county?: string | string[] }> }) {
  const frame = await guideFrame("hunting-and-wildlife-areas", searchParams);
  return <GuidePage slug="hunting-and-wildlife-areas" opening={<WildlifeOpening key={frame.start} frame={frame} tracts={data.tracts} acres={data.acres} areas={data.areas} figures={data.counties as Record<string, WildlifeCounty>} />}
    method={<p>The picture and counts are a copy of the Kansas Department of Wildlife and Parks&rsquo; public maps from {longDay(data.retrieved)}, with the walk-in tracts of the 2026&ndash;2027 season. The big map asks the department each time. A dot stands in the middle of its tract. A wildlife area counts in the county where the middle of each of its pieces lies, so a large one can count in two counties. Pieces the department&rsquo;s map leaves without a name are drawn but not counted.</p>} />;
}
