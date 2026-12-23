"use client";

import { useState } from "react";
import Link from "next/link";
import { dropPlace, isKept, keepPlace, MAX_KEPT, type PlaceKind } from "../my-places";
import { changePlaces, usePlaces } from "./use-places";
import styles from "./my-places.module.css";

/** Keeps a county or a river gauge in My places, or takes it out again. */
export function KeepButton({ kind, id, name, compact = false }: { kind: PlaceKind; id: string; name: string; compact?: boolean }) {
  const places = usePlaces(), [full, setFull] = useState(false);
  const kept = places !== undefined && isKept(places, kind, id);
  const toggle = () => setFull(!changePlaces(now => isKept(now, kind, id) ? dropPlace(now, kind, id) : keepPlace(now, kind, id)));
  return <span className={styles.keep}>
    <button type="button" aria-pressed={kept} aria-label={`Keep ${name} in My places`} disabled={places === undefined} onClick={toggle}><i aria-hidden="true">{kept ? "★" : "☆"}</i>{kept ? "Kept" : compact ? "Keep" : "Keep in My places"}</button>
    {kept && !compact && <Link href="/my-places">Open My places →</Link>}
    <span role="status">{full && !kept && <>My places holds {MAX_KEPT} {kind}. <Link href="/my-places">Remove one first</Link>.</>}</span>
  </span>;
}
