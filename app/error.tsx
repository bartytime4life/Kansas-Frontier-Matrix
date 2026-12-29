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
  return <main className="kfm-look" style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24 }}>
    <section role="alert" className="kfm-card" style={{ maxWidth: 620 }}>
      <h1>{onMap ? "The map stopped working" : "This page stopped working"}</h1>
      <p>Something went wrong in your browser. Nothing you saved is lost. {onMap ? "Try again with simpler drawing, which is easier on your device." : "Try again, or go to the map."}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 18 }}>
        <button type="button" className="kfm-main" onClick={retryEfficiently}>{onMap ? "Try again with simpler drawing" : "Try again"}</button>
        {!onMap && <Link href="/kansas" className="kfm-button">Go to the map</Link>}
      </div>
    </section>
  </main>;
}
