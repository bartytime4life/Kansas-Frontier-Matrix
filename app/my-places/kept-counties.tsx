"use client";

import Link from "next/link";
import { usePlaces } from "./use-places";
import styles from "./my-places.module.css";

/** The visitor's kept counties as quick links, or nothing when none are kept. */
export function KeptCounties({ counties, current, onPick }: { counties: readonly { fips: string; slug: string; name: string }[]; current?: string | null; onPick?: (slug: string) => void }) {
  const places = usePlaces();
  const kept = (places?.counties ?? []).flatMap(fips => counties.find(county => county.fips === fips) ?? []);
  if (!kept.length) return null;
  return <nav className={styles.quick} aria-label="My counties">
    <Link href="/my-places">My places</Link>
    <ul>{kept.map(county => <li key={county.fips}>{onPick
      ? <button type="button" aria-pressed={county.slug === current} onClick={() => onPick(county.slug)}>{county.name}</button>
      : <Link href={`/counties/${county.slug}`} prefetch={false}>{county.name}</Link>}</li>)}</ul>
  </nav>;
}
