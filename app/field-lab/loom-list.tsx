"use client";

// Every dataset on the site, with the instrument that tests it or the reason none does.
import { useEffect, useRef } from "react";
import { EVERY_DATASET } from "./every-dataset.mjs";
import own from "./loom.module.css";

export function LoomList({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null); useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className={own.map} aria-label="Every dataset, and what tests it" onClose={onClose} onClick={event => { if (event.target === dialog.current) dialog.current?.close(); }}><div>
    <h2>Every dataset, and what tests it</h2><p>Some records can&rsquo;t support a fair test, and a few don&rsquo;t belong in a game. Each one says why.</p>
    {EVERY_DATASET.map(([title, rows]) => <section key={title}><h3>{title}</h3><table><thead className={own.quiet}><tr><th scope="col">Records</th><th scope="col">Why, or what tests it</th></tr></thead><tbody>{rows.map(row => <tr key={row.name}><th scope="row"><a href={row.page}>{row.name}</a></th><td>{row.tools && <b>{row.tools}. </b>}{row.note}</td></tr>)}</tbody></table></section>)}
    <div className={own.choose}><button type="button" className={own.use} onClick={() => dialog.current?.close()}>Close</button></div>
  </div></dialog>;
}
