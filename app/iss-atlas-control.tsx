"use client";

import { lazy, Suspense, useRef, useState } from "react";

const Preview = lazy(() => import("./iss-atlas-preview"));

export function IssAtlasControl() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" aria-haspopup="dialog" data-iss-launch="" onClick={() => {
      dialog.current?.showModal();
      setOpen(true);
    }}>ISS Atlas · modeled passes</button>
    <dialog className="iss-atlas" data-native-selects="" ref={dialog} aria-label="Kansas ISS Atlas" onClose={() => setOpen(false)}
      onKeyDownCapture={event => {
        // Escape belongs to this modal, not the underlying Explorer panel.
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.close();
      }}
      style={{width:"min(700px,94vw)", maxHeight:"90dvh", overflow:"auto", overscrollBehavior:"contain",
        margin:"auto", background:"#091925", color:"#e6f4ff", padding:16, border:"1px solid #437283", borderRadius:16}}>
      <button type="button" style={{float:"right",minHeight:44}} onClick={() => dialog.current?.close()}>Close</button>
      <h2>ISS Atlas</h2>
      <p role="status">HOLD · No released orbital model available.</p>
      {open && process.env.NODE_ENV === "development" && ["localhost","127.0.0.1","[::1]"].includes(location.hostname) &&
        <Suspense fallback={<p>Opening private replay…</p>}><Preview /></Suspense>}
    </dialog>
  </>;
}
