"use client";

import { useState } from "react";
import { picture, save } from "../save-picture";
import styles from "./poster.module.css";

export function PosterActions({ svg, file, width, height }: { svg: string; file: string; width: number; height: number }) {
  const [state, setState] = useState<"idle" | "busy" | "saved" | "failed">("idle");
  const savePicture = async () => {
    setState("busy");
    try { save(await picture(svg, width, height), `${file}.png`); setState("saved"); } catch { setState("failed"); }
  };
  return <div>
    <div className={styles.actions}>
      <button type="button" onClick={() => window.print()}>Print</button>
      <button type="button" onClick={savePicture} disabled={state === "busy"}>Save picture (PNG)</button>
      <button type="button" onClick={() => save(new Blob([svg], { type: "image/svg+xml" }), `${file}.svg`)}>Save for a print shop (SVG)</button>
    </div>
    <p className={styles.note} role="status">{state === "busy" ? "Making the picture…" : state === "saved" ? "Picture saved." : state === "failed" ? "This browser could not make the picture. Try Print, or save the SVG." : ""}</p>
  </div>;
}
