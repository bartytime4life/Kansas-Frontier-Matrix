'use client';

// One dot for each record, stacked by year or by month. Touch a column, or use the arrow keys, to read its exact number.
import { useEffect, useRef, useState } from 'react';
import { dotShape } from './dot-columns-model.mjs';
import styles from './dot-columns.module.css';

const FONT = 'Inter, ui-sans-serif, system-ui, sans-serif';
/** columns: { key, label, short, count, shades: [[how many, color], …] from the ground up, dim }. */
export default function DotColumns({ columns, chosen, name, tell }) {
  const canvas = useRef(null), latest = useRef(null), seats = useRef({ left: 0, slot: 1 }), wake = useRef(() => {}), [spot, setSpot] = useState(null), [over, setOver] = useState(null);
  const at = Math.max(0, columns.findIndex(column => column.key === (over ?? spot ?? chosen))), here = columns[at];
  useEffect(() => { latest.current = { columns, at }; wake.current(); }, [columns, at]);
  useEffect(() => {
    const board = canvas.current, draw = board.getContext('2d'), quiet = matchMedia('(prefers-reduced-motion: reduce)').matches; let frame = 0, begun = 0, seen = null, gone = false;
    const paint = now => {
      frame = 0; if (gone) return; const { columns: rows, at: on } = latest.current, width = board.clientWidth, height = board.clientHeight; if (!width || !height) return;
      if (seen !== rows) { seen = rows; begun = now; } const grown = quiet ? 1 : Math.min(1, (now - begun) / 750), rise = 1 - (1 - grown) ** 3;
      const ratio = Math.min(2, devicePixelRatio || 1); if (board.width !== Math.round(width * ratio) || board.height !== Math.round(height * ratio)) { board.width = Math.round(width * ratio); board.height = Math.round(height * ratio); } draw.setTransform(ratio, 0, 0, ratio, 0, 0); draw.clearRect(0, 0, width, height);
      const slot = width / rows.length, wide = slot * (slot > 40 ? 0.8 : 0.88), top = 30, ground = height - 28, most = Math.max(1, ...rows.map(row => row.count)), { across, size } = dotShape(most, wide, ground - top); seats.current = { left: 0, slot };
      draw.fillStyle = '#66798d'; draw.fillRect(0, ground + 1, width, 1.5); draw.textAlign = 'center';
      rows.forEach((row, i) => {
        const x = (i + 0.5) * slot - (size * across) / 2, middle = (i + 0.5) * slot, faint = row.dim && i !== on; let placed = 0; draw.globalAlpha = faint ? 0.42 : 1;
        for (const [many, color] of row.shades) {
          const to = Math.min(placed + many, Math.round(row.count * rise)); draw.fillStyle = color;
          if (size < 1.4) { const low = Math.floor(placed / across) * size, high = Math.ceil(to / across) * size; draw.fillRect(x, ground - high, size * across, high - low); }
          else { draw.beginPath(); for (let k = placed; k < to; k++) { const px = x + (k % across + 0.5) * size, py = ground - (Math.floor(k / across) + 0.5) * size; if (size < 3.4) draw.rect(px - size * 0.41, py - size * 0.41, size * 0.82, size * 0.82); else { draw.moveTo(px + size * 0.44, py); draw.arc(px, py, size * 0.44, 0, 7); } } draw.fill(); }
          placed += many; if (placed >= row.count * rise) break;
        }
        draw.globalAlpha = 1; const high = Math.ceil(Math.round(row.count * rise) / across) * size, text = row.count.toLocaleString('en-US'), pixels = slot > 50 ? 16 : slot > 27 ? 14 : 12; draw.font = `${i === on ? 700 : 600} ${i === on ? pixels + 3 : pixels}px ${FONT}`; const room = draw.measureText(text).width;
        const nearOn = Math.abs(i - on) === 1 && slot < 40 && Math.abs(high - Math.ceil(Math.round(rows[on].count * rise) / across) * size) < 24; if (i === on || (room < slot - 1 && !nearOn)) { const px = Math.max(room / 2 + 2, Math.min(width - room / 2 - 2, middle)); draw.fillStyle = i === on ? '#ffe2a0' : '#c8d4df'; draw.fillText(text, px, ground - high - 8); }
        draw.font = `${i === on ? 700 : 500} ${slot > 50 ? 15 : slot > 27 ? 13.5 : 12.5}px ${FONT}`; const label = slot > 50 ? row.label : row.short, fits = draw.measureText(label).width < slot + 1; if (i === on || fits) { draw.fillStyle = i === on ? '#ffe2a0' : '#aebdcb'; draw.fillText(label, middle, ground + 20); }
      });
      if (grown < 1) frame = requestAnimationFrame(paint);
    };
    wake.current = () => { if (!frame && !gone) frame = requestAnimationFrame(paint); }; const watch = new ResizeObserver(() => wake.current()); watch.observe(board); wake.current();
    return () => { gone = true; cancelAnimationFrame(frame); watch.disconnect(); };
  }, []);
  const touch = event => { if (event.type === 'pointermove' && event.pointerType !== 'mouse' && !event.buttons) return; const box = event.currentTarget.getBoundingClientRect(), i = Math.floor((event.clientX - box.left) / seats.current.slot); if (!columns[i]) return; if (event.type === 'pointermove' && event.pointerType === 'mouse' && !event.buttons) setOver(columns[i].key); else { setOver(null); setSpot(columns[i].key); } };
  const keys = event => { const to = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1, Home: 0, End: columns.length - 1 }[event.key]; if (to === undefined) return; event.preventDefault(); setOver(null); setSpot(columns[Math.max(0, Math.min(columns.length - 1, to))].key); };
  return <><canvas ref={canvas} aria-hidden="true" /><div className={styles.touch} role="slider" tabIndex={0} aria-label={name} aria-valuemin={0} aria-valuemax={columns.length - 1} aria-valuenow={at} aria-valuetext={tell(here)} onPointerDown={touch} onPointerMove={touch} onPointerLeave={event => { if (event.pointerType === 'mouse') setOver(null); }} onKeyDown={keys} /></>;
}
