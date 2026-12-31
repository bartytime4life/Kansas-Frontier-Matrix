'use client';

// Records over time, in one or two rows on the same ordinary scale. A date with no record is left empty and hatched.
// Touch a date, or use the arrow keys, to read it.
import { useEffect, useRef, useState } from 'react';
import { dateAfterKey, dateMarks, dateUnder } from './rows-over-time-model.mjs';
import styles from './rows-over-time.module.css';

const FONT = 'Inter, ui-sans-serif, system-ui, sans-serif';
/** For a line across the land, dates are the places along it and marks: { i, text } names some of them.
    rows: { name, items: ([from, to, color][] | null)[] }, one item for each date. solid: no gaps between dates, for one body such as the ground. lines: { at, label }.
 * @param {any} props */
export default function RowsOverTime({ dates, rows, min = 0, max, lines, marks = null, chosen, name, tell, onPick, solid = false }) {
  const canvas = useRef(null), latest = useRef(null), wake = useRef(() => {}), [spot, setSpot] = useState(null), [over, setOver] = useState(null);
  const seen = over ?? spot, found = seen === null ? -1 : dates.indexOf(seen), at = found < 0 ? Math.max(0, Math.min(dates.length - 1, chosen)) : found;
  useEffect(() => { latest.current = { dates, rows, min, max, lines, marks, at, solid }; wake.current(); });
  useEffect(() => {
    const board = canvas.current, draw = board.getContext('2d'); let frame = 0, gone = false;
    const paint = () => {
      frame = 0; if (gone) return; const now = latest.current, width = board.clientWidth, height = board.clientHeight; if (!width || !height || !now.dates.length) return;
      const ratio = Math.min(2, devicePixelRatio || 1); if (board.width !== Math.round(width * ratio) || board.height !== Math.round(height * ratio)) { board.width = Math.round(width * ratio); board.height = Math.round(height * ratio); } draw.setTransform(ratio, 0, 0, ratio, 0, 0); draw.clearRect(0, 0, width, height);
      const left = 0, right = width, slot = (right - left) / now.dates.length, bar = Math.max(1, slot > 6 && !now.solid ? slot * 0.84 : slot + 0.35), foot = 22, each = (height - foot) / now.rows.length;
      now.rows.forEach((row, r) => {
        const top = r * each + (row.name ? 26 : 9), ground = (r + 1) * each - 4, y = value => ground - ((value - now.min) / (now.max - now.min)) * (ground - top);
        draw.fillStyle = '#131e2a'; draw.fillRect(left, top, right - left, ground - top);
        row.items.forEach((item, i) => {
          const x = left + (i + 0.5) * slot - bar / 2;
          if (!item) { draw.fillStyle = '#2a3a4a'; for (let up = ground - 3; up > top; up -= 7) draw.fillRect(x, up, bar, 1.5); return; }
          for (const [from, to, color] of item) { if (to === from) continue; draw.fillStyle = color; draw.fillRect(x, y(to), bar, Math.max(1, y(from) - y(to))); }
        });
        draw.fillStyle = '#66798d'; draw.fillRect(left, ground, right - left, 1.2);
        draw.font = `600 12.5px ${FONT}`; draw.textBaseline = 'alphabetic';
        for (const line of now.lines) { const up = y(line.at); draw.fillStyle = 'rgba(214,226,238,.55)'; for (let x = left; x < right; x += 9) draw.fillRect(x, up, 5, 1); if (r) continue; const wide = draw.measureText(line.label).width; draw.fillStyle = 'rgba(15,23,34,.78)'; draw.fillRect(right - wide - 10, up + 2, wide + 8, 17); draw.fillStyle = '#d6e2ee'; draw.textAlign = 'right'; draw.fillText(line.label, right - 6, up + 15); }
        if (row.name) { draw.textAlign = 'left'; draw.font = `700 15px ${FONT}`; draw.fillStyle = '#e6edf5'; draw.fillText(row.name, left, top - 9); }
        const x = left + (now.at + 0.5) * slot; draw.fillStyle = '#ffe2a0'; draw.globalAlpha = 0.7; draw.fillRect(x - 0.5, top, 1, ground - top); draw.globalAlpha = 1; draw.beginPath(); draw.moveTo(x - 6, top - 7); draw.lineTo(x + 6, top - 7); draw.lineTo(x, top + 1); draw.fill();
      });
      draw.font = `500 13px ${FONT}`; draw.textAlign = 'left'; draw.fillStyle = '#aebdcb';
      let free = -1; for (const mark of now.marks ?? dateMarks(now.dates, width)) { const wide = draw.measureText(mark.text).width, x = left + mark.i * slot - (now.marks ? wide / 2 - slot / 2 : 0); if (x < free || x + wide >= right) continue; draw.fillText(mark.text, x, height - 5); free = now.marks ? x + wide + 12 : -1; }
    };
    wake.current = () => { if (!frame && !gone) frame = requestAnimationFrame(paint); }; const watch = new ResizeObserver(() => wake.current()); watch.observe(board); wake.current();
    return () => { gone = true; cancelAnimationFrame(frame); watch.disconnect(); };
  }, []);
  // `over` is only the mouse passing by. A chosen date stays when the mouse leaves.
  // Choosing a date is the page's to remember when it wants to; otherwise it is remembered here.
  const go = i => { setOver(null); setSpot(onPick ? null : dates[i]); onPick?.(i); };
  const touch = event => { if (event.type === 'pointermove' && event.pointerType !== 'mouse' && !event.buttons) return; const box = event.currentTarget.getBoundingClientRect(), i = dateUnder(event.clientX - box.left, box.width, dates.length); if (event.type === 'pointerdown') go(i); else setOver(dates[i]); };
  const keys = event => { const to = dateAfterKey(event.key, at, dates.length); if (to === null) return; event.preventDefault(); go(to); };
  return <div className={styles.rows}>
    <p className={styles.read} aria-hidden="true">{tell(at)}</p>
    <div className={styles.board}><canvas ref={canvas} aria-hidden="true" /><div className={styles.touch} role="slider" tabIndex={0} aria-label={name} aria-valuemin={1} aria-valuemax={dates.length} aria-valuenow={at + 1} aria-valuetext={tell(at)} onPointerDown={touch} onPointerMove={touch} onPointerUp={event => { if (event.pointerType !== 'mouse' && over) go(at); }} onPointerLeave={event => { if (event.pointerType === 'mouse') setOver(null); }} onKeyDown={keys} /></div>
  </div>;
}
