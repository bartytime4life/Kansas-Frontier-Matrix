// The last beat of every tool: how sure we can be, what to take away, how it was worked out, and where to go next.
import { TakeAway, type Take } from "./fact-card";
import styles from "./tool.module.css";

export function Know({ sure, take, children }: { sure: React.ReactNode; take: Take; children: React.ReactNode }) {
  return <div className={styles.know}><p>{sure}</p><div className={styles.take}><TakeAway take={take} /><details><summary>Show the work</summary><div>{children}</div></details></div></div>;
}
