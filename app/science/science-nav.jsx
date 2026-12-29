"use client";

import { useState } from "react";
import Link from "next/link";
import { SCIENCE_TOOLS, scienceSelectionPath, scienceHandoff, scienceDirectoryPath, serviceInquiryPath } from "./science-handoff.mjs";
import { compareAddress } from "../compare/compare-address.mjs";
import LabTools from "../labs/lab-tools.jsx";
import styles from "./science-nav.module.css";

/** @param {{ active: string, selection?: Record<string, unknown>, sourceHref?: string, sourceLabel?: string, extraLinks?: Array<{href: string, label: string}> }} props */
export default function ScienceNav({ active, selection = undefined, sourceHref = "", sourceLabel = "Source & methods ↓", extraLinks = [] }) {
  const [destination, setDestination] = useState(SCIENCE_TOOLS.some(tool => tool.id === active) ? active : "weather");
  const current = SCIENCE_TOOLS.find(tool => tool.id === active);
  let context = "";
  try { if (current && selection) context = scienceSelectionPath(active, selection); } catch { /* Do not carry an unsupported selector. */ }
  const next = scienceHandoff(active, destination, selection);
  const comparison = scienceHandoff(active, "comparison", selection);
  return <LabTools><details className={styles.more}><summary>Other tools, saving and sources</summary><nav className={styles.nav} aria-label="Science tools">
    <div className={styles.row}>
      <div className={styles.switcher}><label>Open another science tool<select aria-label="Science destination" value={destination} onChange={event => setDestination(event.target.value)} aria-describedby="science-handoff-note">{SCIENCE_TOOLS.map(tool => <option key={tool.id} value={tool.id}>{tool.label}</option>)}</select></label><Link className={styles.open} href={compareAddress(next.href)} aria-describedby="science-handoff-note">Open <span aria-hidden="true">↗</span></Link></div>
      <div className={styles.links}><Link href={compareAddress(comparison.href)} aria-current={active === "comparison" ? "page" : undefined}>Year comparison{current && selection && !comparison.locationCarried ? ' · choose area' : ''}</Link><Link className={styles.custom} href={active === "services" ? "#project-brief" : serviceInquiryPath(context)} aria-current={active === "services" ? "page" : undefined}>Request custom work <span aria-hidden="true">↗</span></Link></div>
    </div>
    <div className={styles.subrow}><div>{current && <Link href={compareAddress(context || current.path)} aria-current="page">{current.label} <span className={styles.current}>/ current</span></Link>}{current && selection && <Link href={scienceDirectoryPath(active, selection)}>Find another lab, keeping these choices</Link>}<Link href="/labs/notebook">Saved research ↗</Link>{current && <a href="#science-notebook">Save or reopen ↓</a>}{sourceHref && <a href={sourceHref}>{sourceLabel}</a>}{extraLinks.map(link => <Link key={link.href} href={link.href}>{link.label}</Link>)}</div><p id="science-handoff-note" role="status">{next.note}</p></div>
  </nav></details></LabTools>;
}
