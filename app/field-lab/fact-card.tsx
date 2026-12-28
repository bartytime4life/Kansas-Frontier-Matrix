"use client";

// One result to keep: a sentence with its source, drawn as a picture, copied as text or kept in the notebook on this
// device. "Take the data" saves exactly the rows behind it. Nothing is sent anywhere.
import { useEffect, useRef, useState } from "react";
import { save } from "../save-picture";
import type { Fact } from "./lab-facts";
import { labSearch } from "./lab-state.mjs";
import sources from "./sources.generated.json";
import styles from "./fact-card.module.css";

type LabState = Parameters<typeof labSearch>[0];
export type Take = Readonly<{ fact: Fact; state: LabState; file: string; table: () => string; /** Draws the result into a square of 1,200 and says where the words may go. */ art: (draw: CanvasRenderingContext2D) => { x: number; y: number; width: number; size: number } }>;
const SIZE = 1200;

function paintCard(canvas: HTMLCanvasElement, { fact, art }: Take) {
  const draw = canvas.getContext("2d")!, family = getComputedStyle(document.body).fontFamily || "sans-serif"; draw.setTransform(1, 0, 0, 1, 0, 0); draw.fillStyle = "#0a0806"; draw.fillRect(0, 0, SIZE, SIZE);
  draw.save(); const { x, y, width, size } = art(draw); draw.restore(); draw.textBaseline = "alphabetic";
  const write = (text: string, top: number, tall: number, weight: number, color: string, gap: number) => {
    draw.font = `${weight} ${tall}px ${family}`; draw.fillStyle = color; let line = "", at = top;
    for (const word of text.split(" ")) { const next = line ? `${line} ${word}` : word; if (line && draw.measureText(next).width > width) { draw.fillText(line, x, at); at += tall * gap; line = word; } else line = next; } draw.fillText(line, x, at); return at;
  };
  let at = write(fact.sentence, y, 58 * size, 700, "#fff8ea", 1.2); at = write(fact.sure, at + 74 * size, 29 * size, 500, "#ddd3c0", 1.42); write(fact.source, at + 58 * size, 25 * size, 500, "#b9ae99", 1.4); write("kansasfrontiermatrix.com/field-lab", SIZE - 64, 27, 600, "#ffd98a", 1);
}

export function TakeAway({ take }: { take: Take }) {
  const dialog = useRef<HTMLDialogElement>(null), canvas = useRef<HTMLCanvasElement>(null), [open, setOpen] = useState(false), [said, setSaid] = useState("");
  const link = () => `${location.origin}${location.pathname}${labSearch(take.state)}`;
  useEffect(() => { if (!open) return; dialog.current?.showModal(); let live = true; const paint = () => { if (live && canvas.current) paintCard(canvas.current, take); }; paint(); void document.fonts?.ready.then(paint); return () => { live = false; }; }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- the card keeps the result it was opened with
  const copy = async (text: string, done: string) => { try { await navigator.clipboard.writeText(text); setSaid(done); } catch { setSaid("This browser would not copy. Select the words above instead."); } };
  const picture = () => canvas.current!.toBlob(blob => { if (blob) { save(blob, `${take.file}.png`); setSaid("Picture saved."); } else setSaid("This browser could not make the picture."); }, "image/png");
  const keep = async () => {
    try { const { saveLocalInvestigation } = await import("../labs/notebook.mjs"); saveLocalInvestigation({ workspace: "field-lab", title: take.fact.sentence.slice(0, 120), notes: `${take.fact.sentence}\n${take.fact.sure}\n${take.fact.source}`, state: take.state, sourceBindings: take.state.tool === "drill" ? { "field-lab-logs": sources.drill } : { "field-lab-rain": sources.rain } }); setSaid("Kept in your notebook, on this device only."); }
    catch (error) { setSaid(error instanceof Error ? error.message : "This browser could not keep it."); }
  };
  return <>
    <button type="button" className={styles.link} onClick={() => { setSaid(""); setOpen(true); }}>Fact card</button>
    <button type="button" className={styles.link} onClick={() => save(new Blob([take.table()], { type: "text/csv;charset=utf-8" }), `${take.file}.csv`)}>Take the data</button>
    {open && <dialog ref={dialog} className={styles.card} aria-label="Fact card" onClose={() => setOpen(false)} onClick={event => { if (event.target === dialog.current) dialog.current?.close(); }}>
      <div className={styles.inside}>
        <canvas ref={canvas} width={SIZE} height={SIZE} role="img" aria-label={`${take.fact.sentence} ${take.fact.sure} ${take.fact.source}`} />
        <div className={styles.actions}>
          <button type="button" className={styles.main} onClick={picture}>Save picture</button>
          <button type="button" onClick={() => copy(`${take.fact.sentence}\n${take.fact.source}\n${link()}`, "Fact copied, with its source and link.")}>Copy fact</button>
          <button type="button" onClick={() => copy(link(), "Link copied. It opens the same test, with the answer hidden.")}>Copy link</button>
          <button type="button" onClick={keep}>Keep in notebook</button>
          <button type="button" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <p role="status">{said}{said.startsWith("Kept") && <> <a href="/labs/notebook">Open it</a></>}</p>
      </div>
    </dialog>}
  </>;
}
