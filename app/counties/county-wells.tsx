import { figures } from "../arrive/figures";
import { LOOKS } from "../arrive/topics";
import { CountyChart } from "./county-charts";
import { CountyFold } from "./county-fold";
import styles from "./counties.module.css";

const NUMBER = new Intl.NumberFormat("en-US");

/** The well records behind the first screen's fact, year by year. */
export function CountyWellsSection({ fips, name }: { fips: string; name: string }) {
  const { years, by } = figures().tables.logs, own = by[fips], total = own.reduce<number>((sum, value) => sum + (value ?? 0), 0), first = years[0], last = years.at(-1)!;
  const most = Math.max(...own.map(value => value ?? 0)), busiest = years.filter((_, i) => own[i] === most);
  return <CountyFold id="county-wells" title="Water wells" gist={`${NUMBER.format(total)} ${total === 1 ? "record" : "records"} since ${first}`}>
    <p>The Kansas Geological Survey holds <strong>{NUMBER.format(total)}</strong> water well records in {name} from {first} to {last}.{most > 0 && <> The most in one year was {NUMBER.format(most)}, in {busiest.length > 1 ? `${busiest.slice(0, -1).join(", ")} and ${busiest.at(-1)}` : busiest[0]}.</>}</p>
    <CountyChart kind="stacked" format="count" labelEvery={5} height={200}
      label={`Bar chart of water well records in ${name} each year from ${first} to ${last}`}
      series={[{ key: "records", label: "Well records" }]}
      rows={years.map((year, i) => ({ x: String(year), values: [own[i]] }))} />
    <p className={styles.source}>A record is filed when a well is drilled, rebuilt or plugged, so one well can have several. Figures: <a href={LOOKS.logs.href}>{LOOKS.logs.source}</a>.</p>
  </CountyFold>;
}
