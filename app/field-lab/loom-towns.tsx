"use client";

// The spool that won't weave. Take the first digit of every census count of a Kansas town: is a 9 as likely as a 1?
import { useEffect, useRef, useState } from "react";
import data from "./loom.generated.json";
import { inHundred, townsFact, townsTable } from "./loom-facts";
import { dye } from "./loom-paint";
import { chalk, place, useStage, write, type Box } from "./stage";
import { Know } from "./tool-foot";
import styles from "./tool.module.css";
import own from "./loom.module.css";

const FILE = data.towns, ALL = FILE.digits.reduce((sum, count) => sum + count, 0), NOW = FILE.latest.reduce((sum, count) => sum + count, 0), SHARES = FILE.digits.map(count => count / ALL * 100), MOST = 50, LONG = 2.4;

/** Nine skeins on a beam, each as long as its share. */
function paintSkeins(draw: CanvasRenderingContext2D, { width, height }: { width: number; height: number }, box: Box, { shown, guess, phone }: { shown: number; guess: number | null; phone: boolean }) {
  draw.fillStyle = "#0e0a14"; draw.fillRect(0, 0, width, height); const lamp = draw.createRadialGradient(width / 2, box.y + box.height / 2, 20, width / 2, box.y + box.height / 2, Math.max(width * 0.6, box.height)); lamp.addColorStop(0, "#2a1e33"); lamp.addColorStop(1, "rgba(14, 10, 20, 0)"); draw.fillStyle = lamp; draw.fillRect(0, 0, width, height);
  const step = box.width / 9, wide = Math.min(step * 0.62, 66), strands = phone ? 7 : 13;
  SHARES.forEach((share, i) => {
    const x = box.x + step * (i + 0.5), part = Math.max(0, Math.min(1, shown * 1.8 - i * 0.1)), eased = 1 - (1 - part) ** 3, long = share / MOST * box.height * eased; write(draw, String(i + 1), x, box.y - 32, { size: phone ? 22 : 30, weight: 700, color: "#fff3de", align: "center" }); if (long < 2) return;
    draw.lineWidth = wide / strands * 0.78; draw.lineCap = "round"; for (let k = 0; k < strands; k++) { const at = x - wide / 2 + (k + 0.5) * wide / strands, end = box.y + long - Math.abs(k - (strands - 1) / 2) * 1.3; draw.strokeStyle = dye(1 - i / 8, k % 2 ? 0.95 : 0.72); draw.beginPath(); draw.moveTo(at, box.y); draw.bezierCurveTo(at, box.y + long * 0.4, at + Math.sin(k * 1.7) * 2, box.y + long * 0.7, at, end); draw.stroke(); }
    if (part >= 1) write(draw, String(Math.round(share)), x, box.y + long + (phone ? 24 : 32), { size: phone ? 17 : 23, weight: 700, color: "#fff3de", align: "center" });
  });
  const wood = draw.createLinearGradient(0, box.y - 22, 0, box.y); wood.addColorStop(0, "#5c3d25"); wood.addColorStop(0.35, "#b98755"); wood.addColorStop(1, "#4a2f1b"); draw.fillStyle = wood; draw.beginPath(); draw.roundRect(box.x - 10, box.y - 20, box.width + 20, 20, 5); draw.fill();
  if (guess !== null) { const y = box.y + guess / MOST * box.height, x = box.x + step * 0.5; chalk(draw, Array.from({ length: 9 }, (_, i) => [x - step * 0.46 + i * step * 0.92 / 8, y] as const), phone ? 3.5 : 5); if (!shown) write(draw, `${guess} in 100`, x + step * 0.6, y + 6, { size: phone ? 16 : 20, weight: 700, color: "#f4eee0" }); }
}

export function LoomTowns({ onBack }: { onBack: () => void }) {
  const [guess, setGuess] = useState(20), [phase, setPhase] = useState<"guess" | "drop" | "know">("guess"), hand = useRef({ at: 0, box: { x: 0, y: 0, width: 1, height: 1 } as Box }), grip = useRef<HTMLDivElement>(null), ones = inHundred(FILE.digits[0], ALL), nines = inHundred(FILE.digits[8], ALL);
  const { board, head, foot, wake } = useStage((draw, { width, height, top, bottom, phone }, passed, quiet) => {
    const now = hand.current, wide = Math.min(width - (phone ? 36 : 140), 900), box: Box = { x: (width - wide) / 2, y: top + (height < 560 ? 60 : phone ? 82 : 92), width: wide, height: Math.max(60, bottom - top - (height < 560 ? 66 : phone ? 96 : 112)) }; now.box = box;
    if (phase === "drop") { now.at = quiet ? 1 : Math.min(1, now.at + passed / LONG); if (now.at >= 1) setPhase("know"); }
    paintSkeins(draw, { width, height }, box, { shown: phase === "guess" ? 0 : phase === "know" ? 1 : now.at, guess, phone }); place(grip.current, box); return phase === "drop";
  });
  useEffect(() => { history.replaceState(null, "", `${location.pathname}?tool=loom&spool=towns`); }, []);
  const drag = (event: React.PointerEvent) => { if (phase !== "guess" || (event.type === "pointermove" && !event.buttons)) return; if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId); setGuess(Math.max(0, Math.min(MOST, Math.round((event.clientY - event.currentTarget.getBoundingClientRect().top) / hand.current.box.height * MOST)))); };
  const keys = (event: React.KeyboardEvent) => { const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[event.key]; if (!by || phase !== "guess") return; event.preventDefault(); setGuess(Math.max(0, Math.min(MOST, guess + by))); };
  const heading = phase === "guess" ? "How many towns start with 1?" : phase === "drop" ? "Sorting by first digit" : `${ones} in 100 start with 1`;
  const caption = phase === "guess" ? `Take ${ALL.toLocaleString("en-US")} census counts of Kansas towns and look at the first digit of each. Drag the chalk to how many in 100 are a 1.` : phase === "drop" ? "One skein for each digit." : `Only ${nines} in 100 start with 9. You guessed ${guess} for the 1s.`;
  return <div className={`${styles.tool} ${own.loom}`} data-seen={phase}>
    <canvas ref={board} className={styles.picture} aria-hidden="true" />
    <header ref={head} className={styles.head}><h1>{heading}</h1><p role="status">{caption}</p></header>
    <div ref={grip} className={styles.grip} data-still={phase !== "guess"} role="slider" tabIndex={phase === "guess" ? 0 : -1} aria-label="My guess: counts in 100 that start with 1" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={MOST} aria-valuenow={guess} aria-valuetext={`${guess} in 100`} aria-disabled={phase !== "guess"} onPointerDown={drag} onPointerMove={drag} onKeyDown={keys} />
    <div ref={foot} className={styles.foot}>
      <div className={styles.buttons}>
        {phase === "guess" && <><button type="button" onClick={onBack}>Back to the loom</button><button type="button" className={styles.main} onClick={() => { hand.current.at = 0; setPhase("drop"); wake(); }}>Sort them</button></>}
        {phase === "know" && <button type="button" className={styles.main} onClick={onBack}>Back to the loom</button>}
      </div>
      {phase === "know" && <Know sure={<>A town of 100 must double before its count stops starting with 1. A town of 900 needs only 100 more people to leave the 9s. So counts linger on the 1s.</>}
        take={{ fact: townsFact(FILE), state: { tool: "loom", spool: "towns" }, file: "kansas-town-first-digits", table: () => townsTable(FILE), art: draw => { paintSkeins(draw, { width: 1200, height: 700 }, { x: 100, y: 110, width: 1000, height: 820 }, { shown: 1, guess: null, phone: false }); draw.fillStyle = "#0a0806"; draw.fillRect(0, 700, 1200, 500); return { x: 60, y: 785, width: 1080, size: 0.96 }; } }}>
        <p>These are all the census counts of Kansas towns on this site from {FILE.first} to {FILE.last}, {ALL.toLocaleString("en-US")} of them, from {FILE.least} people to {FILE.most.toLocaleString("en-US")}. A count of zero has no first digit and is left out.</p>
        <p>In order from 1 to 9: {FILE.digits.map(count => count.toLocaleString("en-US")).join(", ")}. If each digit were as likely, each would start 11 in 100.</p>
        <p>One town is counted at many censuses, so we checked {FILE.last} alone: {inHundred(FILE.latest[0], NOW)} in 100 of its {NOW} counts start with 1, and {inHundred(FILE.latest[8], NOW)} with 9.</p>
        <p>The pattern is called Benford&rsquo;s law. It turns up in lists that grow by multiplying and run from small to very large. It can&rsquo;t go on the loom, because it isn&rsquo;t about one year or another.</p>
        <p>Source: U.S. Census Bureau, in <a href="/datasets">Kansas places</a>.</p>
      </Know>}
    </div>
  </div>;
}
