// The last hour of radar on the same kind of line as the years: play it, or put a hand on it.
import { kansasTime } from "../arrive-model";
import type { useRadar } from "./use-radar";
import styles from "./model.module.css";

export function RadarTime({ radar: { times, at, time, running, play, choose, newest } }: { radar: ReturnType<typeof useRadar> }) {
  const say = (value: string) => kansasTime(Date.parse(value)), last = times.length - 1;
  if (last < 1 || !time) return null;
  return <div className={styles.time} data-hour><button type="button" className={styles.play} onClick={play} aria-label={running ? "Pause the radar" : "Play the last hour of radar"}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={running ? "M7 5h3.500v14H7zM13.500 5H17v14h-3.500z" : "M8 4.500v15l12-7.500z"} /></svg></button>
    <span className={styles.year} aria-hidden="true">{say(time)}</span>
    <label><span className={styles.hidden}>Time of the radar picture</span><input type="range" min={0} max={last} value={at} aria-valuetext={say(time)} onChange={event => choose(Number(event.target.value))} style={{ "--at": `${(at / last) * 100}%` } as React.CSSProperties} /><span className={styles.ends} aria-hidden="true"><i>{say(times[0])}</i><i>{say(times[last])}</i></span></label>
    <button type="button" disabled={newest} onClick={() => choose(last)}>Latest</button></div>;
}
