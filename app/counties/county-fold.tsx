import type { ReactNode } from "react";
import styles from "./counties.module.css";

/** One section of a county page: its name and one figure in view, the rest a tap away. Printing and the browser's own
    page search still reach all of it (see county-sections.tsx). */
export function CountyFold({ id, title, gist, children }: { id: string; title: ReactNode; gist: ReactNode; children: ReactNode }) {
  return <section aria-labelledby={id} className={styles.fold}>
    <details data-county-section>
      <summary><h3 id={id}>{title}</h3><span>{gist}</span></summary>
      <div className={styles.foldBody}>{children}</div>
    </details>
  </section>;
}

/** One of the six topics of a county page. Its sections are inside, each closed until it is wanted. */
export function CountyTopic({ id, title, holds, children }: { id: string; title: string; /** What is inside, in plain words. */ holds: string; children: ReactNode }) {
  return <section aria-labelledby={`county-topic-${id}`} className={styles.topic}>
    <details data-county-section data-county-topic={id}>
      <summary><h2 id={`county-topic-${id}`}>{title}</h2><span>{holds}</span></summary>
      <div className={styles.topicBody}>{children}</div>
    </details>
  </section>;
}
