"use client";
import { useEffect } from "react";
import { datasetsAddress } from "./datasets-address.mjs";

/** The county menu. Choosing one shows its rows at once; without scripts the button beside it does. */
export function CountyChoice({ chosen, counties }: { chosen: string; counties: readonly { slug: string; name: string }[] }) {
  return <select id="data-county" name="county" key={chosen} defaultValue={chosen} onChange={event => event.currentTarget.form?.requestSubmit()}>
    <option value="">Every county</option>
    {counties.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
  </select>;
}

/** Sends a link to a place on the older, longer page to the same dataset here. */
export function OlderLinks() {
  useEffect(() => {
    const go = () => { const to = datasetsAddress(window.location.hash); if (to) window.location.replace(to); };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);
  return null;
}
