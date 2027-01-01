import drawing from "../../arrive/kansas.generated.json";
import { guideFrame } from "../county-guide-frame";
import { GuidePage, guideMetadata } from "../guide-page";
import { DroughtOpening } from "./drought-opening";
import type { Week } from "./dryness";
import saved from "./saved.generated.json";

export const metadata = guideMetadata("drought-and-water");

const SAVED: Week = { date: saved.date, data: saved.data as unknown as Week["data"], kansas: saved.kansas };

/** The big map with this same weekly drought map on, where the guide's own link shows the outlook for the season. */
const weekly = (href: string) => href.replace(/ctx=[^&]*/, "topic=agriculture&drought=newest");

export default async function Page({ searchParams }: { searchParams: Promise<{ county?: string | string[] }> }) {
  const guide = await guideFrame("drought-and-water", searchParams), frame = { ...guide, big: weekly(guide.big), counties: guide.counties.map(county => ({ ...county, map: weekly(county.map) })) };
  return <GuidePage slug="drought-and-water" opening={<DroughtOpening key={frame.start} frame={frame} at={drawing.at} saved={SAVED} />}
    method={<p>The picture is the <a href="https://droughtmonitor.unl.edu/">U.S. Drought Monitor</a>, by the National Drought Mitigation Center, the Department of Agriculture and NOAA. A new map comes out each Thursday for the Tuesday before. The shares are measured here on that map, so they can differ a little from the official tables. The link at the end of this page opens a map of something else: the outlook for the months ahead, river gauges and the High Plains aquifer.</p>} />;
}
