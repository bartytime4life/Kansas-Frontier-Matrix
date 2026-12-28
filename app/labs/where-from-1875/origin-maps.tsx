"use client";
import { anyText, useKept } from "../../kept-in-address";
import styles from "../history-timelines/timelines.module.css";
import { WhereBornMap } from "./where-born-map";
import { WhereFromMap } from "./where-from-map";

export function OriginMaps(size: { width: number; height: number; links: Record<string, string> }) {
  const [year, setYear] = useKept<1875 | 1880>("census", 1875, text => text === "1880" ? 1880 : undefined);
  const [picked, setPicked] = useKept<string | null>("county", null, anyText(40));
  const map = { ...size, picked, setPicked };
  return <div className={styles.stage}>
    <div className={styles.segmented} role="group" aria-label="Census" style={{ justifySelf: "start" }}>
      <button type="button" aria-pressed={year === 1875} onClick={() => setYear(1875)}>1875: came from</button>
      <button type="button" aria-pressed={year === 1880} onClick={() => setYear(1880)}>1880: born in</button>
    </div>
    {year === 1875 ? <WhereFromMap {...map} /> : <WhereBornMap {...map} />}
  </div>;
}
