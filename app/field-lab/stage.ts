"use client";

// One full-screen drawing that wakes when something changes and sleeps when nothing moves. Shared by the lab's flat tools.
import { heapShape } from "./luck";
import { useCallback, useEffect, useRef } from "react";

export type Area = Readonly<{ width: number; height: number; /** Where the words above end. */ top: number; /** Where the controls below begin. */ bottom: number; phone: boolean }>;
/** Draws one frame and says whether anything is still moving. */
export type Paint = (draw: CanvasRenderingContext2D, area: Area, passed: number, quiet: boolean) => boolean;
export const isQuiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useStage(paint: Paint) {
  const board = useRef<HTMLCanvasElement>(null), head = useRef<HTMLElement>(null), foot = useRef<HTMLDivElement>(null), latest = useRef(paint), again = useRef<() => void>(() => undefined);
  useEffect(() => { latest.current = paint; again.current(); });
  useEffect(() => {
    const canvas = board.current!, draw = canvas.getContext("2d")!; let frame = 0, before = 0, gone = false;
    const tick = (time: number) => {
      frame = 0; if (gone) return; const passed = before ? Math.min(0.05, (time - before) / 1000) : 1 / 60; before = time;
      const width = canvas.clientWidth, height = canvas.clientHeight, ratio = Math.min(2, devicePixelRatio || 1), area: Area = { width, height, top: (head.current?.offsetTop ?? 0) + (head.current?.offsetHeight ?? 130), bottom: height - (foot.current?.offsetHeight ?? 200), phone: width < 760 };
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio); } draw.setTransform(ratio, 0, 0, ratio, 0, 0); draw.globalAlpha = 1; draw.clearRect(0, 0, width, height);
      if (latest.current(draw, area, passed, isQuiet())) frame = requestAnimationFrame(tick); else before = 0;
    };
    again.current = () => { if (!frame && !gone) frame = requestAnimationFrame(tick); }; const watch = new ResizeObserver(() => again.current()); for (const node of [canvas, head.current, foot.current]) if (node) watch.observe(node); again.current(); void document.fonts?.ready.then(() => again.current());
    return () => { gone = true; cancelAnimationFrame(frame); watch.disconnect(); };
  }, []);
  return { board, head, foot, wake: useCallback(() => again.current(), []) };
}
export type Box = Readonly<{ x: number; y: number; width: number; height: number }>;
/** Lays a real control over the part of the drawing it moves. */
export function place(node: HTMLElement | null, { x, y, width, height }: Box) { if (node) Object.assign(node.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` }); }
export const near = (from: number, to: number, speed: number, passed: number, quiet: boolean) => { if (quiet) return to; const next = from + (to - from) * (1 - Math.exp(-speed * passed)); return Math.abs(to - next) < 0.002 * Math.max(1, Math.abs(to)) ? to : next; };
/** Letters in the page's own typeface. */
export function write(draw: CanvasRenderingContext2D, text: string, x: number, y: number, { size = 15, weight = 500, color = "#e9e1d0", align = "left", back = "" }: { size?: number; weight?: number; color?: string; align?: CanvasTextAlign; back?: string } = {}) {
  draw.font = `${weight} ${size}px ${family()}`; draw.textAlign = align; draw.textBaseline = "alphabetic"; if (back) { const wide = draw.measureText(text).width, from = align === "center" ? x - wide / 2 : align === "right" ? x - wide : x; draw.fillStyle = back; draw.beginPath(); draw.roundRect(from - 6, y - size * 0.98, wide + 12, size * 1.38, 5); draw.fill(); } draw.fillStyle = color; draw.fillText(text, x, y);
}
let face = ""; const family = () => face ||= getComputedStyle(document.body).fontFamily || "sans-serif";
/** A chalk line: two rough passes, never clean, so it can't be taken for a record. */
export function chalk(draw: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], wide = 3) {
  draw.save(); draw.lineCap = "round"; draw.lineJoin = "round";
  for (const [shift, alpha, gap] of [[0, 0.92, [wide * 2.6, wide * 1.1, wide * 1.2, wide * 1.5]], [wide * 0.32, 0.5, [wide * 0.6, wide * 1.7]]] as const) { draw.strokeStyle = `rgba(244, 238, 224, ${alpha})`; draw.lineWidth = wide; draw.setLineDash([...gap]); draw.beginPath(); points.forEach(([x, y], i) => { const at = y + shift + Math.sin(x * 0.7 + i) * 0.5; if (i) draw.lineTo(x, at); else draw.moveTo(x, at); }); draw.stroke(); }
  draw.restore();
}
/** 2,000 wrong orders as grains that pile up where each one landed, with the line luck passes one time in 20. */
export function paintPile(draw: CanvasRenderingContext2D, { x, y, width, height }: Box, results: readonly number[], dropped: number, [r, g, b]: readonly [number, number, number]) {
  const { bins, across } = heapShape(results, width, height), most = new Array<number>(bins).fill(0); for (const value of results) most[Math.min(bins - 1, Math.floor(value * bins))]++;
  const cell = width / bins, size = cell / across, rows = Math.max(...most) / across, step = Math.min(size, (height * 0.8) / rows), stack = new Array<number>(bins).fill(0), floor = y + height;
  for (let i = 0; i < Math.min(results.length, dropped); i++) {
    const bin = Math.min(bins - 1, Math.floor(results[i] * bins)), at = stack[bin]++, rest = floor - (Math.floor(at / across) + 0.5) * step, age = Math.min(1, (dropped - i) / 90); draw.fillStyle = age < 1 ? "#ffffff" : `rgba(${r}, ${g}, ${b}, .85)`; draw.beginPath(); draw.arc(x + bin * cell + ((at % across) + 0.5) * size, y + (rest - y) * age * age, Math.max(0.9, Math.min(size, step * 1.3) * 0.44), 0, 7); draw.fill();
  }
}
