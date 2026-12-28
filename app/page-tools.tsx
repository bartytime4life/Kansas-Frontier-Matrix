import type { ReactNode } from "react";
import styles from "./page-tools.module.css";

/** A page's own links and buttons, in one row below its title. */
export function PageTools({ children }: { children: ReactNode }) {
  return <nav className={`kfm-own ${styles.tools}`} aria-label="On this page">{children}</nav>;
}
