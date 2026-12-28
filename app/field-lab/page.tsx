import type { Metadata } from "next";
import map from "../arrive/kansas.generated.json";
import type { ArriveMap } from "../arrive-model";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import ground from "../light-table/ground.generated.json";
import records from "../light-table/records.generated.json";
import type { DrillFiles } from "./drill";
import { FieldLab } from "./field-lab";
import index from "./tiles.generated.json";

const title = "The Field Lab", description = "Drill into Kansas through a real driller's log, and find out which months of rain go with a good wheat harvest. Guess first, then the records answer.";
const url = `${PUBLIC_SITE_ORIGIN}/field-lab`;
export const metadata: Metadata = { title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: url }, openGraph: { title, description, url, type: "website", images: [{ url: `${PUBLIC_SITE_ORIGIN}/og-guided.png`, width: 1731, height: 909, alt: "Kansas Frontier Matrix map" }] } };
type Props = { searchParams: Promise<{ tool?: string | string[]; at?: string | string[] }> };

export default async function Page({ searchParams }: Props) {
  const { tool, at } = await searchParams, [lon, lat] = typeof at === "string" ? at.split(",").map(Number) : [], spot = Number.isFinite(lon) && Number.isFinite(lat) ? [lon, lat] as const : null;
  const files = { map: map as unknown as ArriveMap, ground: ground.small, surface: records.hrefs.surface, index: index as unknown as DrillFiles["index"] };
  return <main><FieldLab tool={tool === "rain" ? "rain" : "drill"} at={spot} files={files} /></main>;
}
