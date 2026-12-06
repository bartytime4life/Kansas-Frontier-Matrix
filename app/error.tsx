"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { QUALITY_STORAGE_KEY } from "./map-performance";

const noSubscription = () => () => {};

export default function ExplorerError({ error, reset }: { error: Error & { digest?: string }; reset?: () => void }) {
  useEffect(() => { console.error("KFM Explorer route failure", error); }, [error]);
  // This boundary wraps every route. Only the map's own rendering budget is lowered, and only from the map,
  // so a failure on a lab or reading page does not silently switch the Explorer to battery saver later.
  const onMap = useSyncExternalStore(noSubscription, () => window.location.pathname === "/", () => false);
  const retryEfficiently = () => {
    if (onMap) { try { window.localStorage.setItem(QUALITY_STORAGE_KEY, "efficient"); } catch { /* Retry still works without storage. */ } }
    if (reset) reset();
    else window.location.reload();
  };
  return <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24, background: "#061416", color: "#eff5ef", fontFamily: "system-ui, sans-serif" }}>
    <section role="alert" style={{ maxWidth: 620, border: "1px solid rgba(224,186,109,.45)", borderRadius: 18, padding: 28, background: "#0a2022" }}>
      <p style={{ color: "#e0ba6d", fontWeight: 800, letterSpacing: ".08em" }}>EXPLORER RECOVERY</p>
      <h1 style={{ margin: "8px 0 12px" }}>{onMap ? "The map workspace hit a client error" : "This page hit a client error"}</h1>
      <p style={{ color: "#b8cbc4", lineHeight: 1.6 }}>This recovery screen keeps the failure visible. {onMap ? "Retry with the lighter rendering budget." : "Retry the page or return to the map."} Data remains read-only and no missing value is inferred.</p>
      <button type="button" onClick={retryEfficiently} style={{ marginTop: 10, border: 0, borderRadius: 10, padding: "11px 16px", background: "#e0ba6d", color: "#102022", fontWeight: 800 }}>{onMap ? "Retry in battery saver" : "Retry page"}</button>
      {!onMap && <Link href="/" style={{ marginLeft: 14, color: "#e0ba6d", fontWeight: 800 }}>Go to the Kansas map</Link>}
    </section>
  </main>;
}
