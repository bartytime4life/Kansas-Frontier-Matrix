import Link from "next/link";
import { LabMark, type MarkId } from "./lab-mark";
import { LAB_PARTS } from "./labs-address.mjs";
import styles from "./labs.module.css";

// The eight best labs, each as the question it answers. `shows` says what its small picture is.
export const BEST_LABS: readonly { id: MarkId; name: string; question: string; shows: string; source: string }[] = [
  { id: "weather-twin", name: "Weather twin", question: "Which past year had weather most like this one?", shows: "Kansas’s average temperature each year, blue for cold and red for warm", source: "NOAA" },
  { id: "tornado-season", name: "Tornado season", question: "When do tornadoes come to Kansas?", shows: "Tornadoes reported in each month, 1950–2025", source: "NOAA" },
  { id: "river-flow", name: "River flow", question: "How often does a river run high or low?", shows: "The Big Blue River near Manhattan, average flow each year", source: "USGS" },
  { id: "earthquakes", name: "Earthquakes", question: "When did earthquakes peak around Kansas?", shows: "Earthquakes recorded each year, magnitude 1 and up", source: "USGS" },
  { id: "flint-hills-fires", name: "Flint Hills fires", question: "Where does the prairie burn each spring?", shows: "Acres seen burned each spring", source: "USGS" },
  { id: "harvest-since-1866", name: "Kansas crops since 1866", question: "How did Kansas go from corn to wheat?", shows: "Acres harvested: wheat in gold, corn in green", source: "USDA" },
  { id: "black-gold", name: "Oil and gas", question: "Which counties pump the most oil and gas?", shows: "Barrels of oil pumped in Kansas each year", source: "Kansas Geological Survey" },
  { id: "ghost-towns", name: "Boom and ghost towns", question: "Which Douglas County towns came and went?", shows: "Post offices opened there in each ten years", source: "US Post Offices, Blevins and Helbock" },
];

/** The three parts under "All labs", with the open one marked. */
export function LabParts({ open }: { open?: string }) {
  return <nav className={`kfm-own ${styles.parts}`} aria-label="All labs">{LAB_PARTS.map(({ id, title, about }) =>
    <Link key={id} href={`/science?show=${id}`} prefetch={false} aria-current={id === open ? "page" : undefined}><b>{title}</b><span>{about}</span></Link>)}</nav>;
}

export default function LabsFront() {
  return <>
    <Link href="/field-lab" prefetch={false} className={`kfm-own ${styles.field}`}>
      <picture><img src="/field-lab/drill.webp" srcSet="/field-lab/drill-small.webp 640w, /field-lab/drill.webp 1000w" sizes="(max-width: 700px) 100vw, 420px" width={1000} height={1000} alt="" /></picture>
      <span><strong>Guess first. Then real records answer.</strong><span>The Field Lab has seven hands-on tests: drill into the ground, count tornadoes, or ask your own question.</span><b>Open the Field Lab</b></span>
    </Link>
    <h2 id="best-labs">Eight questions to start with</h2>
    <ul className={`kfm-own ${styles.best}`} aria-labelledby="best-labs">{BEST_LABS.map(({ id, name, question, shows, source }) => <li key={id}>
      <Link href={`/labs/${id}`} prefetch={false}><LabMark id={id} look={styles} /><strong>{question}</strong><b>{name}</b><small>Picture: {shows}. {source}.</small></Link>
    </li>)}</ul>
    <h2 id="all-labs">All labs</h2>
    <LabParts />
    <p className={styles.next}>Next: <Link href="/compare" prefetch={false}>Compare two places</Link><Link href="/labs/notebook" prefetch={false}>Your notebook</Link><Link href="/science/services" prefetch={false}>Ask for custom work</Link></p>
  </>;
}
