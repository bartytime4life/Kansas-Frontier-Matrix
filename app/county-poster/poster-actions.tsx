"use client";

import { useState } from "react";
import styles from "./poster.module.css";

function save(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = href; link.download = name; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/** Draw the SVG onto a canvas in this browser. Nothing is sent anywhere. */
async function picture(svg: string, width: number, height: number) {
  const image = new Image(), href = URL.createObjectURL(new Blob([svg.replace(/width="[^"]+" height="[^"]+"/, `width="${width}" height="${height}"`)], { type: "image/svg+xml" }));
  try {
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = href; });
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    canvas.getContext("2d")!.drawImage(image, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("No picture")), "image/png"));
  } finally { URL.revokeObjectURL(href); }
}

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
