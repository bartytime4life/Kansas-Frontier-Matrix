"use client";
// Every bridge in the state's inventory as a dot, the ones from before 1950 in gold, and the count for one county.
import { LabPart } from "../../labs/lab-frame.jsx";
import { CountyGuide, Marks, type GuideFrame } from "../county-guide";
import styles from "../county-guide.module.css";

export type Bridges = Readonly<{ count: number; highway: number; old: number; undated: number; middle: number | null; first?: Readonly<{ name: string; year: number }>; long?: Readonly<{ name: string; feet: number }>; closed: number; posted: number }>;
const number = (value: number) => value.toLocaleString("en-US");

export function BridgesOpening({ frame, kansas, figures, asOf }: { frame: GuideFrame; kansas: Bridges; figures: Readonly<Record<string, Bridges>>; asOf: string }) {
  const order = Object.keys(figures).sort((a, b) => figures[b].count - figures[a].count || a.localeCompare(b)), names = new Map(frame.counties.map(county => [county.fips, county.name]));
  return <CountyGuide frame={frame} question="How old are the bridges near you?" label="Kansas counties, from the most bridges to the fewest" order={order} tell={fips => `${names.get(fips)}: ${number(figures[fips].count)} bridges`}
    note={<Marks items={[["#f0c25c", "Built before 1950", "dot"], ["#6f93b5", "Built later, or undated", "dot"]]} />} art={<image href="/explore/bridges.svg" width={frame.width} height={frame.height} />}
    say={county => { const { count, middle, old } = county ? figures[county.fips] : kansas; return <>{county?.name ?? "Kansas"} has <strong>{number(count)} bridges</strong>. Half were built in {middle} or earlier, and <strong>{number(old)}</strong> {old === 1 ? "dates" : "date"} from before 1950.</>; }}>
    {county => { const own = county ? figures[county.fips] : kansas, place = county?.name ?? "Kansas"; return <LabPart title={`${place} in figures`} hint="Oldest, longest and posted bridges"><div id="bridge-figures">
      <dl className={styles.figures}>{([["On state highways", number(own.highway)], ["On county and city roads", number(own.count - own.highway)], ["Built before 1950", number(own.old)], ["No year recorded", number(own.undated)], ["Oldest recorded year", own.first?.year ?? "Not recorded"], ["Longest", own.long ? `${number(own.long.feet)} feet` : "Not recorded"], ["Posted with a limit", number(own.posted)], ["Recorded closed", number(own.closed)]] as const).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      <div className={styles.words}><p>{own.first && <>The oldest recorded bridge crosses what the record calls &ldquo;{own.first.name}&rdquo;. </>}{own.long && <>The longest crosses &ldquo;{own.long.name}&rdquo;. </>}The list holds bridges longer than 20 feet. The names are the inventory&rsquo;s own short ones, as of {asOf}.</p><p>A bridge record is not a safety report. Age alone does not say how sound a bridge is, and a posted limit on the road always comes first.</p></div>
    </div></LabPart>; }}
  </CountyGuide>;
}
