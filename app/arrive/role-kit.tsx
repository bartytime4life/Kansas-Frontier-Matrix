"use client";

// The card for one kind of work: three pages to open and the tables that go with it. A county chosen on the land takes its
// place, and that county's card opens this one again, with every page that can use the county set to it.
import { useEffect, useRef, useState } from "react";
import { withCounty, type LinkCounty } from "./role-links";
import { ROLES, type Role, type RoleAsk, type RoleTable } from "./roles";
import styles from "./model.module.css";

/** The kinds of work on the first screen. Where there is no room for eight buttons, one list holds them. */
export function RoleChoice({ onPick }: { onPick: (id: string) => void }) {
  return <div className={styles.roles}>
    <div role="group" aria-label="Kansas for your work">{ROLES.map(role => <button key={role.id} type="button" aria-label={role.name} onClick={() => onPick(role.id)}><span>{role.name}</span><span>{role.brief ?? role.name}</span></button>)}</div>
    <select aria-label="Kansas for your work" value="" onChange={event => { if (event.target.value) onPick(event.target.value); }}><option value="">Choose your work</option>{ROLES.map(role => <option key={role.id} value={role.id}>{role.name}</option>)}</select>
  </div>;
}

/** Questions to start with. They stand under the heading where there is room, and in the card on a phone. */
export function RoleAsks({ role, now, onAsk }: { role: Role; now: Readonly<{ topic: string | null; shown: string; year: number | null }>; onAsk: (ask: RoleAsk) => void }) {
  return <div className={styles.asks} role="group" aria-label="Questions to start with">{role.asks.map(ask => <button key={ask.words} type="button" aria-pressed={ask.topic === now.topic && ask.shown === now.shown && ask.year === now.year} onClick={() => onAsk(ask)}>{ask.words}</button>)}</div>;
}

/** The county the tools are for, with the figure its own card shows. */
export type KitCounty = LinkCounty & Readonly<{ name: string; figure: string }>;

export function RoleKit({ role, tables, here = null, focus, asks, onChange, onClose }: { role: Role; tables: readonly RoleTable[]; here?: KitCounty | null; focus: boolean; asks: React.ReactNode; onChange: () => void; onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null), [taken] = useState(focus);
  useEffect(() => { if (taken) heading.current?.focus({ preventScroll: true }); }, [taken]);
  return <section className={`${styles.card} ${styles.kit}`} data-card data-kit data-here={here ? true : undefined} aria-label={`Tools and data for ${role.many}${here ? ` in ${here.name}` : ""}`}>
    <button type="button" className={styles.close} onClick={onClose} aria-label={here ? `Close the tools and go back to ${here.name}` : "Close tools and data"}>×</button>
    <h2 ref={heading} tabIndex={-1}>For {role.many}{here && ` in ${here.name}`}</h2>
    {here ? <><p className={styles.about}>{here.figure}</p><button type="button" className={styles.change} onClick={onClose}>Back to {here.name}</button></>
      : <><button type="button" className={styles.change} onClick={onChange}>Change work</button><p className={styles.about}>{role.about}</p></>}
    {!here && asks}
    <ul className={styles.open}>{role.open.map(({ href, name, why }) => <li key={href}><a href={withCounty(href, here)}><b>{name}</b><span>{why}</span></a></li>)}</ul>
    {here && asks}
    <h3>Tables to download</h3>
    <ul className={styles.data}>{role.data.flatMap(id => { const table = tables.find(item => item.id === id); return table ? [<li key={id}><a href={withCounty(`/datasets?set=${id}`, here)}>{table.title}</a></li>] : []; })}</ul>
    {role.limit && <p className={styles.said}>{role.limit}</p>}
  </section>;
}
