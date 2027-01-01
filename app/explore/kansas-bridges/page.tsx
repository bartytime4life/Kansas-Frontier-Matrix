import { guideFrame, longDay } from "../county-guide-frame";
import { GuidePage, guideMetadata } from "../guide-page";
import data from "./bridges.generated.json";
import { BridgesOpening, type Bridges } from "./bridges-opening";

export const metadata = guideMetadata("kansas-bridges");

export default async function Page({ searchParams }: { searchParams: Promise<{ county?: string | string[] }> }) {
  const frame = await guideFrame("kansas-bridges", searchParams), asOf = longDay(data.retrieved);
  return <GuidePage slug="kansas-bridges" opening={<BridgesOpening key={frame.start} frame={frame} kansas={data.kansas} figures={data.counties as Record<string, Bridges>} asOf={asOf} />}
    method={<p>The dots and counts are a copy of the Kansas Department of Transportation&rsquo;s public bridge records from {asOf}. The big map asks the department each day. A bridge counts in the county its recorded point falls in, so one on a county line is counted once. Dots on the same spot are drawn once.</p>} />;
}
