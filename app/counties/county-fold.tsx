import type { ReactNode } from "react";
import styles from "./counties.module.css";

/** One section of a county page: its name and one figure in view, the rest a tap away. Printing and the browser's own
    page search still reach all of it (see county-sections.tsx). */
export function CountyFold({ id, title, gist, children }: { id: string; title: ReactNode; gist: ReactNode; children: ReactNode }) {
  return <section aria-labelledby={id} className={styles.fold}>
    <details data-county-section>
      <summary><h2 id={id}>{title}</h2><span>{gist}</span></summary>
      <div className={styles.foldBody}>{children}</div>
    </details>
  </section>;
}
