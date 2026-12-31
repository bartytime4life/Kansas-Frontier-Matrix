"use client";

// The card for one kind of work: three pages to open and the tables that go with it. A county chosen on the land takes its place.
import { useEffect, useRef, useState } from "react";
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

export function RoleKit({ role, tables, focus, asks, onChange, onClose }: { role: Role; tables: readonly RoleTable[]; focus: boolean; asks: React.ReactNode; onChange: () => void; onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null), [taken] = useState(focus);
  useEffect(() => { if (taken) heading.current?.focus({ preventScroll: true }); }, [taken]);
  return <section className={`${styles.card} ${styles.kit}`} data-card data-kit aria-label={`Tools and data for ${role.many}`}>
    <button type="button" className={styles.close} onClick={onClose} aria-label="Close tools and data">×</button>
    <h2 ref={heading} tabIndex={-1}>For {role.many}</h2>
    <button type="button" className={styles.change} onClick={onChange}>Change work</button>
    <p className={styles.about}>{role.about}</p>
    {asks}
    <ul className={styles.open}>{role.open.map(({ href, name, why }) => <li key={href}><a href={href}><b>{name}</b><span>{why}</span></a></li>)}</ul>
    <h3>Tables to download</h3>
    <ul className={styles.data}>{role.data.flatMap(id => { const table = tables.find(item => item.id === id); return table ? [<li key={id}><a href={`/datasets?set=${id}`}>{table.title}</a></li>] : []; })}</ul>
    {role.limit && <p className={styles.said}>{role.limit}</p>}
  </section>;
}
