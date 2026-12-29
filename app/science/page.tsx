import type { Metadata } from "next";
import Link from "next/link";
import climate from "../labs/heat-and-rain/snapshot-manifest.json";
import drought from "../labs/county-drought/snapshot-manifest.json";
import soil from "../labs/soil-profile/snapshot-manifest.json";
import air from "../labs/daily-air-quality/snapshot-manifest.json";
import sunlight from "../labs/sunlight-and-sky/snapshot-manifest.json";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import { OFFICIAL_CONTEXT_SOURCES } from "../live-context";
import { SOURCE_DOWNLOADS } from "../source-downloads";
import { SCIENCE_EVENTS } from "../science-events";
import { discoverySources, readDiscoveryState } from "../research/discovery";
import ResearchSources from "../research/workspace";
import { atlasScienceDirectory } from "./atlas-directory.mjs";
import { nativeScienceDirectory } from "./science-directory.mjs";
import { labsPart } from "./labs-address.mjs";
import LabsFront, { LabParts } from "./labs-front";
import LabCharts from "./charts.jsx";
import OpenSection from "./open-section";
import ScienceDataCoverage from "./science-data-coverage";
import ScienceLauncher from "./science-launcher";
import styles from "./labs.module.css";

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const readAddress = async (search: Search["searchParams"]) => new URLSearchParams(Object.entries(await search).filter((item): item is [string, string] => typeof item[1] === "string"));

export async function generateMetadata({ searchParams }: Search): Promise<Metadata> {
  const part = labsPart(await readAddress(searchParams));
  return { title: `${part ? `${part.title} · Labs` : "Labs"} · Kansas Frontier Matrix`, description: "Real questions about Kansas, answered with records: weather, tornadoes, rivers, earthquakes, fires, crops, oil and old towns.",
    alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/science` } };
}

function EveryLab() {
  const manifests = { climate, drought, soil, air, sunlight };
  return <>
    <ScienceLauncher entries={atlasScienceDirectory(nativeScienceDirectory(manifests))} />
    <details className={styles.coverage}><summary>Which years and places each lab covers</summary><ScienceDataCoverage manifests={manifests} /></details>
  </>;
}
function MapSources({ params }: { params: URLSearchParams }) {
  const sources = discoverySources(OFFICIAL_CONTEXT_SOURCES, SOURCE_DOWNLOADS);
  return <ResearchSources sources={sources} instruments={SCIENCE_EVENTS} initialState={readDiscoveryState(params, sources)} />;
}

export default async function LabsPage({ searchParams }: Search) {
  const params = await readAddress(searchParams), part = labsPart(params);
  return <main className={`kfm-look kfm-paper ${styles.page}`} data-labs={part?.id ?? "front"}>
    <OpenSection open={part?.id ?? null} />
    <header className={`kfm-start ${styles.start}`}><h1>{part ? "All labs" : "Labs"}</h1><p>{part ? "Everything beyond the main eight, in three lists." : "Pick a question about Kansas and see what the records say."}</p></header>
    {part ? <>
      <LabParts open={part.id} />
      <div className={styles.part}>{part.id === "all" ? <EveryLab /> : part.id === "charts" ? <LabCharts /> : <MapSources params={params} />}</div>
      <p><Link className={styles.back} href="/science" prefetch={false}>Back to the main labs</Link></p>
    </> : <LabsFront />}
  </main>;
}
