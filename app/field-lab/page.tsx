import type { Metadata } from "next";
import map from "../arrive/kansas.generated.json";
import type { ArriveMap } from "../arrive-model";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import ground from "../light-table/ground.generated.json";
import records from "../light-table/records.generated.json";
import type { DrillFiles } from "./drill";
import { FieldLab } from "./field-lab";
import { readLab } from "./lab-state.mjs";
import index from "./tiles.generated.json";
import { generalPreview } from "../share-pictures";

const title = "The Field Lab", description = "Seven hands-on tests of real Kansas records: what is underground, which rain makes the wheat, old pollen, earthquakes, rivers, tornadoes, and a question of your own. Guess first, then the records answer.";
const url = `${PUBLIC_SITE_ORIGIN}/field-lab`;
export const metadata: Metadata = { title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: url }, ...generalPreview({ title, description, url }) };
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Page({ searchParams }: Props) {
  const asked = Object.entries(await searchParams).filter((item): item is [string, string] => typeof item[1] === "string"), first = readLab(String(new URLSearchParams(asked)));
  const files = { map: map as unknown as ArriveMap, ground: ground.small, surface: records.hrefs.surface, index: index as unknown as DrillFiles["index"] };
  return <main><FieldLab first={first} files={files} /></main>;
}
