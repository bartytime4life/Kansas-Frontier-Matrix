import { COUNTY_PAGES, countyPath } from "../../county-pages";
import { KANSAS_MAP } from "../../kansas-county-map";
import { guideMapHref, landingGuide } from "../../landing-guides";
import { GuidePage, guideMetadata } from "../guide-page";
import type { Trail } from "./trails";
import data from "./trails.generated.json";
import { TrailsOpening } from "./trails-opening";

export const metadata = guideMetadata("frontier-trails");

const SHAPES = KANSAS_MAP.counties.map(({ fips, name, path }) => ({ fips, name, path })), LINKS = Object.fromEntries(COUNTY_PAGES.map(county => [county.fips, countyPath(county)]));

export default function Page() {
  return <GuidePage slug="frontier-trails" opening={<TrailsOpening shapes={SHAPES} width={KANSAS_MAP.width} height={KANSAS_MAP.height} trails={data.trails as Trail[]} towns={data.towns as { name: string; at: [number, number] }[]} links={LINKS} big={guideMapHref(landingGuide("frontier-trails")!)} />}
    method={<p>The lines are a copy of the National Park Service&rsquo;s own trail lines from {data.retrieved}, thinned a little for this picture. They are approximate. The Santa Fe, Oregon, California and Pony Express trails were named by Congress. The two cattle trails are routes the Park Service studied, and are not official trails. The branch to Ellsworth is drawn with the Chisholm Trail. A county counts when a line runs through it for more than about a mile. The towns are today&rsquo;s, to help you find your place.</p>} />;
}
