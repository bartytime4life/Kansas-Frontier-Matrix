"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { addressWith } from "./kept-in-address";

/** The county menu on a page that opens on one county. The choice goes into the address, so a link and Reload show the same county. */
export function CountyPick({ chosen, counties, any }: { chosen: string; counties: readonly { slug: string; name: string }[]; /** The words for no county, where a page can do without one. */ any?: string }) {
  const router = useRouter(), [waiting, start] = useTransition();
  return <label aria-busy={waiting || undefined}>County<select key={chosen} defaultValue={chosen} onChange={event => { const next = event.currentTarget.value; start(() => router.replace(addressWith(window.location.href, [["county", next || null]]), { scroll: false })); }}>
    {any && <option value="">{any}</option>}
    {counties.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
  </select></label>;
}
